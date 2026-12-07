import { places } from './world-data.js'
import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { availableUtility, drawUtility } from './utility-network.js'
import { bookHarborCargo } from './town-finance.js'
import { harborExports, harborId, harborImports, outsideAccount, outsideReserve } from './port-data.js'
import { industryStock, receiveIndustryGoods, useGoods } from './urban-industry.js'
import { inspect } from './quality-control.js'
import { logSiteActivity } from './town-land-use.js'

const vessels = ['松潮号', '青舟号', '北辰号', '晓湾号']
const restricted = Object.keys(harborImports)
const timeAtDock = 140

export function createHarbor() {
  return { order: null, recent: [], number: 0, imported: {}, exported: {}, refused: 0, invoiceWaits: 0, lastClosedAt: null, nextExportAt: 0, nextRequestAt: 0 }
}

export function harborClosure(state) {
  if (state.urban.weather.severity >= 0.78) return '恶劣天气停航'
  if (!state.urban.assets[harborId].active) return '码头关闭'
  if (availableUtility(state, 'power', harborId) < 0.04) return '岸电不足'
  return ''
}

export function submitImportManifest(state, item, units, time = state.time, quality = 0.9) {
  const harbor = state.urban.harbor
  const valid = Object.hasOwn(harborImports, item) && Number.isFinite(units) && units > 0 && units <= harborImports[item].capacity
  if (!valid) {
    harbor.refused++
    inspect(state, 'border', { place: harborId, item, units: Number.isFinite(units) && units > 0 ? units : 0,
      passed: false, reason: '不在特殊原料清单内，或申报数量超出泊位上限', time })
    return false
  }
  if (harbor.order) return false
  startOrder(harbor, 'import', item, units, time, quality)
  return true
}

function startOrder(harbor, direction, item, units, time, quality = 1) {
  const number = ++harbor.number
  harbor.order = { id: `SG-${String(number).padStart(4, '0')}`, vessel: vessels[(number - 1) % vessels.length], direction,
    item, units, quality, opened: time, eta: time + (direction === 'import' ? 740 : 450) + (number % 4) * 110, phase: '驶向河口', handling: 0 }
}

function requestNext(state, time) {
  const harbor = state.urban.harbor
  if (harbor.order || time < harbor.nextRequestAt) return
  const needs = restricted.map(item => {
    const spec = harborImports[item]
    const supply = industryStock(state, harborId, item) + industryStock(state, spec.buyer, item)
    return { item, spec, priority: 1 - supply / spec.target }
  }).filter(entry => entry.priority > 0.15).sort((a, b) => b.priority - a.priority)
  const next = needs[0]
  const foreignFunds = state.urban.finance.ledger.accounts[outsideAccount]
  if (time >= harbor.nextExportAt && (next?.priority ?? 0) < 0.72) {
    for (const [item, exportSpec] of Object.entries(harborExports)) {
      const units = Math.min(exportSpec.maximum, industryStock(state, harborId, item), Math.floor((foreignFunds - outsideReserve) / exportSpec.price))
      if (units < exportSpec.minimum) continue
      startOrder(harbor, 'export', item, Math.floor(units), time)
      harbor.nextExportAt = time + DAY * 14
      return
    }
  }
  if (next) {
    const grade = (harbor.number + 1) % 13 === 11 ? 0.69 : 0.83 + ((harbor.number + 1) % 9) * 0.012
    submitImportManifest(state, next.item, next.spec.cargo, time, grade)
  }
}

function finishOrder(state, order, time, completed, proof = {}) {
  const harbor = state.urban.harbor
  harbor.recent.unshift({ ...order, ...proof, completed, closed: time })
  if (harbor.recent.length > 40) harbor.recent.pop()
  harbor.order = null
}

export function runHarborShift(state, worker, minutes, time = state.time) {
  if (worker.work !== harborId || worker.kind !== 'worker' || minutes <= 0) return
  const port = places[harborId]
  if (!state.era && (worker.location !== harborId || worker.mode !== 'idle'
    || Math.hypot(worker.x - port.x, worker.z - port.z) > 22)) return
  const harbor = state.urban.harbor
  const closed = harborClosure(state)
  if (closed) {
    harbor.lastClosedAt = time
    if (harbor.order?.eta <= time) harbor.order.phase = harbor.order.inspector ? '已查验，待复航装卸' : '外河口候泊'
    return
  }
  requestNext(state, time)
  const order = harbor.order
  if (!order || order.eta > time) return
  const incoming = order.direction === 'import'
  const spec = incoming ? harborImports[order.item] : harborExports[order.item]
  order.phase = order.inspector ? '已查验，等待装卸' : '靠泊待验'
  if (!order.inspector) {
    if (!worker.role.includes('海关')) return
    const passed = !!spec && (!incoming || Number.isFinite(order.quality) && order.quality >= spec.grade && order.quality <= 1)
    const result = inspect(state, 'border', { place: harborId, item: order.item, units: order.units, person: worker,
      time, passed, reason: passed ? '申报清单与抽样等级均通过' : '抽样等级不足，整批原船退运', batches: [order.id] })
    if (!passed) {
      harbor.refused++
      finishOrder(state, order, time, false, { phase: result.reason, inspector: worker.name, check: result.id })
      return
    }
    order.inspector = worker.name
    order.check = result.id
  }
  if (!worker.role.includes('装卸')) return
  const available = incoming ? spec.capacity - industryStock(state, harborId, order.item) : industryStock(state, harborId, order.item)
  if (available + 0.000001 < order.units) { order.phase = '仓容或待装库存不足'; return }
  order.handling += minutes
  const energy = 0.28 + order.units * 0.09
  if (order.handling < 12 || availableUtility(state, 'power', harborId) < energy) { order.phase = '装卸准备中'; return }
  const payment = bookHarborCargo(state, order, order.units, worker, spec.price)
  if (!payment) {
    if (order.waitingSince == null) {
      harbor.invoiceWaits++
      order.waitingSince = time
    }
    order.phase = '等待贸易款'
    if (time - order.waitingSince > DAY * 2) {
      harbor.nextRequestAt = time + 360
      finishOrder(state, order, time, false, { phase: '贸易款逾期，船舶离泊' })
    }
    return
  }
  drawUtility(state, 'power', harborId, energy)
  logSiteActivity(state, harborId, Math.min(timeAtDock, order.handling), time)
  if (incoming) {
    receiveIndustryGoods(state, harborId, order.item, order.units, [{ id: order.id, units: order.units, sources: [harborId] }])
    harbor.imported[order.item] = (harbor.imported[order.item] ?? 0) + order.units
  } else {
    useGoods(state, harborId, order.item, order.units)
    harbor.exported[order.item] = (harbor.exported[order.item] ?? 0) + order.units
  }
  finishOrder(state, order, time, true, { phase: incoming ? '放行入仓' : '已装船出口', signedBy: worker.name, ...payment })
}
