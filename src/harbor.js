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
const invoiceGrace = DAY * 2
const importBerthGrace = DAY * 7
const returnVoyage = 960

const validImport = (item, units) => Object.hasOwn(harborImports, item) && Number.isFinite(units)
  && units > 0 && units <= harborImports[item].capacity

export function createHarbor(time) {
  const at = Number.isFinite(time) ? time : null
  const items = Object.fromEntries(restricted.map(item => {
    const { opening, daily } = harborImports[item].supplier
    return [item, { stock: opening, stockedAt: at, daily, suspended: false }]
  }))
  return { order: null, recent: [], number: 0, imported: {}, exported: {}, refused: 0, invoiceWaits: 0, lastClosedAt: null,
    nextExportAt: 0, nextRequestAt: 0, supply: { at, items, inbound: null, returns: [] } }
}

// A legacy ship already sailed; reserve it out of opening stock (sized for any legal old manifest).
// Do not backfill past production, rerun checks, or book any money when loading a save.
export function upgradeHarbor(harbor, time) {
  if (harbor?.supply) return harbor
  const defaults = createHarbor(time)
  const upgraded = { ...defaults, ...harbor, supply: defaults.supply }
  const order = upgraded.order
  if (order?.direction === 'import' && validImport(order.item, order.units)) {
    upgraded.supply.items[order.item].stock -= order.units
    upgraded.supply.inbound = { id: order.id, item: order.item, units: order.units }
  }
  return upgraded
}

function liveHarbor(state, time) {
  const { harbor } = state.urban
  const upgraded = upgradeHarbor(harbor, time)
  if (!harbor) state.urban.harbor = upgraded
  else if (upgraded !== harbor) Object.assign(harbor, upgraded)
  return state.urban.harbor
}

// stock is materialized only at stock movements and changes of supply policy, not per shift.
function stockAt(item, supplier, time) {
  if (supplier.suspended || !supplier.daily || supplier.stockedAt == null) return supplier.stock
  const produced = Math.max(0, time - supplier.stockedAt) / DAY * supplier.daily
  return Math.min(harborImports[item].supplier.capacity, supplier.stock + produced)
}

function overdueImport(harbor, time) {
  const { order, supply } = harbor
  if (order?.direction !== 'import') return null
  const awaitingPayment = order.waitingSince != null
  const deadline = awaitingPayment ? order.waitingSince + invoiceGrace : order.eta + importBerthGrace
  if (!(time >= deadline)) return null
  // Old voyages may already be overdue when the external inventory is first established.
  return { closed: Math.max(deadline, supply.at ?? time), phase: awaitingPayment ? '贸易款逾期，船舶离泊' : '进口船单逾期，原船返航' }
}

function returnedSupply(supply, time, recordReturn) {
  if (!supply.returns.length) return supply
  let items = supply.items
  const pending = []
  for (const cargo of supply.returns) {
    if (cargo.returnAt > time) { pending.push(cargo); continue }
    const { item, returnAt, units } = cargo
    const supplier = items[item]
    const stock = stockAt(item, supplier, returnAt)
    const returnedUnits = Math.min(units, harborImports[item].supplier.capacity - stock)
    if (items === supply.items) items = { ...items }
    items[item] = { ...supplier, stock: stock + returnedUnits, stockedAt: returnAt }
    recordReturn?.(cargo, returnedUnits)
  }
  return items === supply.items ? supply : { ...supply, items, returns: pending }
}

// Pure read: show elapsed production and scheduled returns without altering a save or booking cargo.
export function harborSupply(harbor, time) {
  const upgraded = upgradeHarbor(harbor, time)
  const { order, supply } = upgraded
  const at = Number.isFinite(time) ? Math.max(supply.at ?? time, time) : supply.at ?? 0
  const expiry = overdueImport(upgraded, at)
  const due = expiry && hasInboundCargo(upgraded, order)
    ? { ...supply, inbound: null, returns: [...supply.returns, { ...supply.inbound, returnAt: expiry.closed + returnVoyage }] }
    : supply
  const projected = returnedSupply(due, at)
  return Object.fromEntries(restricted.map(item => {
    const supplier = projected.items[item]
    return [item, { capacity: harborImports[item].supplier.capacity, stock: stockAt(item, supplier, at),
      daily: supplier.daily, suspended: supplier.suspended,
      inTransit: projected.inbound?.item === item ? projected.inbound.units : 0,
      returning: projected.returns.reduce((units, cargo) => units + (cargo.item === item ? cargo.units : 0), 0) }]
  }))
}

function advanceSupply(harbor, time) {
  const { supply, order } = harbor
  if (!Number.isFinite(time) || (supply.at != null && time < supply.at)) return false
  if (supply.at == null) for (const supplier of Object.values(supply.items)) supplier.stockedAt = time

  // Expire and turn back overdue vessels even if the quay is physically closed.
  const expiry = overdueImport(harbor, time)
  if (expiry) {
    harbor.nextRequestAt = expiry.closed + 360
    finishOrder(harbor, order, expiry.closed, false, { phase: expiry.phase }, 'returning')
  }
  harbor.supply = returnedSupply(supply, time, (cargo, returnedUnits) => {
    const receipt = harbor.recent.find(row => row.id === cargo.id)
    if (receipt) Object.assign(receipt, { cargoOutcome: 'returned', returnedUnits, overflowUnits: cargo.units - returnedUnits })
  })
  harbor.supply.at = time
  return true
}

// Suspended blocks new sailings and production; zero daily production still lets existing stock sail.
export function setHarborSupply(state, item, { daily, suspended } = {}, time = state.time) {
  if (!Number.isFinite(time) || !Object.hasOwn(harborImports, item) || (daily !== undefined && (!Number.isFinite(daily) || daily < 0))
    || (suspended !== undefined && typeof suspended !== 'boolean')) return false
  const harbor = liveHarbor(state, time)
  if (!advanceSupply(harbor, time)) return false
  const supplier = harbor.supply.items[item]
  Object.assign(supplier, { stock: stockAt(item, supplier, time), stockedAt: time,
    daily: daily ?? supplier.daily, suspended: suspended ?? supplier.suspended })
  return true
}

export function harborClosure(state) {
  if (state.urban.weather.severity >= 0.78) return '恶劣天气停航'
  if (!state.urban.assets[harborId].active) return '码头关闭'
  if (availableUtility(state, 'power', harborId) < 0.04) return '岸电不足'
  return ''
}

export function submitImportManifest(state, item, units, time = state.time, quality = 0.9) {
  if (!Number.isFinite(time)) return false
  const harbor = liveHarbor(state, time)
  if (!validImport(item, units)) {
    harbor.refused++
    inspect(state, 'border', { place: harborId, item, units: Number.isFinite(units) && units > 0 ? units : 0,
      passed: false, reason: '不在特殊原料清单内，或申报数量超出泊位上限', time })
    return false
  }
  return advanceSupply(harbor, time) && dispatchImport(harbor, item, units, time, quality)
}

function startOrder(harbor, direction, item, units, time, quality = 1) {
  const number = ++harbor.number
  harbor.order = { id: `SG-${String(number).padStart(4, '0')}`, vessel: vessels[(number - 1) % vessels.length], direction,
    item, units, quality, opened: time, eta: time + (direction === 'import' ? 740 : 450) + (number % 4) * 110, phase: '驶向河口', handling: 0 }
  return harbor.order
}

function canDispatch(harbor, item, units, time) {
  const supplier = harbor.supply.items[item]
  return !supplier.suspended && stockAt(item, supplier, time) >= units
}

function dispatchImport(harbor, item, units, time, quality) {
  if (harbor.order || harbor.supply.inbound || !canDispatch(harbor, item, units, time)) return false
  const supplier = harbor.supply.items[item]
  supplier.stock = stockAt(item, supplier, time) - units
  supplier.stockedAt = time
  const order = startOrder(harbor, 'import', item, units, time, Number.isFinite(quality) ? quality : null)
  harbor.supply.inbound = { id: order.id, item, units }
  return true
}

function requestNext(state, harbor, time) {
  if (harbor.order || time < harbor.nextRequestAt) return
  const needs = restricted.map(item => {
    const spec = harborImports[item]
    const supply = industryStock(state, harborId, item) + industryStock(state, spec.buyer, item)
    return { item, spec, priority: 1 - supply / spec.target }
  }).filter(entry => entry.priority > 0.15).sort((a, b) => b.priority - a.priority)
  const foreignFunds = state.urban.finance.ledger.accounts[outsideAccount]
  if (time >= harbor.nextExportAt && (needs[0]?.priority ?? 0) < 0.72) {
    for (const [item, exportSpec] of Object.entries(harborExports)) {
      const spendableCents = Math.round((foreignFunds - outsideReserve) * 100)
      const units = Math.min(exportSpec.maximum, industryStock(state, harborId, item), Math.floor(spendableCents / Math.round(exportSpec.price * 100)))
      if (!(units >= exportSpec.minimum)) continue
      startOrder(harbor, 'export', item, Math.floor(units), time)
      harbor.nextExportAt = time + DAY * 14
      return
    }
  }
  const next = needs.find(({ item, spec }) => canDispatch(harbor, item, spec.cargo, time))
  if (next) {
    const grade = (harbor.number + 1) % 13 === 11 ? 0.69 : 0.83 + ((harbor.number + 1) % 9) * 0.012
    dispatchImport(harbor, next.item, next.spec.cargo, time, grade)
  }
}

function hasInboundCargo(harbor, order) {
  const cargo = harbor.supply.inbound
  return cargo?.id === order.id && cargo.item === order.item && cargo.units === order.units
}

function finishOrder(harbor, order, time, completed, proof, cargoOutcome) {
  const receipt = { ...order, ...proof, completed, closed: time }
  if (order.direction === 'import' && hasInboundCargo(harbor, order)) {
    const cargo = harbor.supply.inbound
    harbor.supply.inbound = null
    receipt.cargoOutcome = cargoOutcome
    if (cargoOutcome === 'returning') {
      receipt.returnAt = time + returnVoyage
      harbor.supply.returns.push({ ...cargo, returnAt: receipt.returnAt })
    }
  }
  harbor.recent.unshift(receipt)
  if (harbor.recent.length > 40) harbor.recent.pop()
  harbor.order = null
}

export function runHarborShift(state, worker, minutes, time = state.time) {
  if (worker.work !== harborId || worker.kind !== 'worker' || !Number.isFinite(minutes) || minutes <= 0) return
  const port = places[harborId]
  if (!state.era && (worker.location !== harborId || worker.mode !== 'idle'
    || Math.hypot(worker.x - port.x, worker.z - port.z) > 22)) return
  const harbor = liveHarbor(state, time)
  if (!advanceSupply(harbor, time)) return
  const closed = harborClosure(state)
  if (closed) {
    harbor.lastClosedAt = time
    if (harbor.order?.eta <= time) harbor.order.phase = harbor.order.inspector ? '已查验，待复航装卸' : '外河口候泊'
    return
  }
  requestNext(state, harbor, time)
  const order = harbor.order
  if (!order || order.eta > time) return
  const incoming = order.direction === 'import'
  const spec = incoming ? harborImports[order.item] : harborExports[order.item]
  if (incoming && (!spec || !hasInboundCargo(harbor, order))) {
    finishOrder(harbor, order, time, false, { phase: '缺少有效外埠货单，未放行' })
    return
  }
  order.phase = order.inspector ? '已查验，等待装卸' : '靠泊待验'
  if (!order.inspector) {
    if (!worker.role.includes('海关')) return
    const passed = !!spec && (!incoming || Number.isFinite(order.quality) && order.quality >= spec.grade && order.quality <= 1)
    const result = inspect(state, 'border', { place: harborId, item: order.item, units: order.units, person: worker,
      time, passed, reason: passed ? '申报清单与抽样等级均通过' : '抽样等级不足，整批原船退运', batches: [order.id] })
    if (!passed) {
      harbor.refused++
      // The rejected lot leaves the trade system sealed, not as sellable supplier stock.
      finishOrder(harbor, order, time, false, { phase: result.reason, inspector: worker.name, check: result.id }, 'quarantined')
      return
    }
    order.inspector = worker.name
    order.check = result.id
  }
  if (!worker.role.includes('装卸')) return
  const available = incoming ? spec.capacity - industryStock(state, harborId, order.item) : industryStock(state, harborId, order.item)
  if (available + 0.000001 < order.units) { order.phase = '仓容或待装库存不足'; return }
  order.handling = Math.min(timeAtDock, order.handling + minutes)
  const energy = 0.28 + order.units * 0.09
  if (order.handling < 12 || availableUtility(state, 'power', harborId) < energy) { order.phase = '装卸准备中'; return }
  const payment = bookHarborCargo(state, order, order.units, worker, spec.price)
  if (!payment) {
    if (order.waitingSince == null) {
      harbor.invoiceWaits++
      order.waitingSince = time
    }
    order.phase = '等待贸易款'
    if (!incoming && time - order.waitingSince > invoiceGrace) {
      harbor.nextRequestAt = time + 360
      finishOrder(harbor, order, time, false, { phase: '贸易款逾期，船舶离泊' })
    }
    return
  }
  drawUtility(state, 'power', harborId, energy)
  logSiteActivity(state, harborId, order.handling, time)
  if (incoming) {
    receiveIndustryGoods(state, harborId, order.item, order.units, [{ id: order.id, units: order.units, sources: [harborId] }])
    harbor.imported[order.item] = (harbor.imported[order.item] ?? 0) + order.units
  } else {
    useGoods(state, harborId, order.item, order.units)
    harbor.exported[order.item] = (harbor.exported[order.item] ?? 0) + order.units
  }
  finishOrder(harbor, order, time, true, { phase: incoming ? '放行入仓' : '已装船出口', signedBy: worker.name, ...payment }, 'received')
}
