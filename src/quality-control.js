import { DAY_MINUTES as DAY } from './demographic-rates.js'

export const inspectionStages = { raw: '原料验收', production: '出厂检验', dispatch: '装车核验', arrival: '到货复验', retail: '销售核验', border: '入港查验' }

export function createQualityControl() {
  return { sequence: 0, checks: {}, latest: {}, recent: [], lots: {}, quarantine: {} }
}

export function inspect(state, stage, { place, item, units, person, passed = true, reason, sources = [], batches = [], time = state.time }) {
  const control = state.urban.quality
  const tally = control.checks[stage] ??= { released: 0, rejected: 0, units: 0 }
  tally[passed ? 'released' : 'rejected']++
  tally.units += units
  const day = Math.floor(time / DAY)
  const key = `${stage}:${place}:${item}:${passed}`
  let row = control.latest[key]
  if (row?.day !== day || stage === 'border') {
    row = { id: `Q${++control.sequence}`, place, item, stage, units: 0, day, passed, personId: person?.id, name: person?.name,
      reason, sources: [], batches: [], time }
    control.latest[key] = row
    control.recent.unshift(row)
    if (control.recent.length > 190) control.recent.pop()
  }
  row.units += units
  row.time = time
  row.personId = person?.id
  row.name = person?.name
  row.reason = reason
  row.sources = [...new Set([...row.sources, ...sources])].slice(0, 8)
  row.batches = [...new Set([...row.batches, ...batches])].slice(0, 8)
  return row
}

export function packLots(state, place, item, lots) {
  const inventory = state.urban.quality.lots[place] ??= {}
  const shelf = inventory[item] ??= []
  for (const lot of lots) {
    if (lot.units < 0.000001) continue
    const previous = shelf.find(entry => entry.id === lot.id && entry.consignmentSource === lot.consignmentSource)
    if (previous) {
      previous.units += lot.units
      previous.sources = [...new Set([...previous.sources, ...lot.sources])].slice(0, 8)
    } else shelf.push({ ...lot })
  }
  if (shelf.length > 20) {
    const old = shelf.splice(0, shelf.length - 19)
    const groups = new Map()
    for (const lot of old) {
      const group = groups.get(lot.consignmentSource) ?? { id: `合批-${place}-${item}`, units: 0, sources: [], consignmentSource: lot.consignmentSource }
      group.units += lot.units
      group.sources = [...new Set([...group.sources, ...lot.sources])].slice(0, 8)
      groups.set(lot.consignmentSource, group)
    }
    shelf.unshift(...groups.values())
  }
}

export function splitLots(lots, units) {
  const selected = []
  for (const lot of lots) {
    const count = Math.min(units, lot.units)
    if (count <= 0) break
    selected.push({ ...lot, units: count })
    units -= count
    lot.units -= count
  }
  while (lots[0]?.units < 0.000001) lots.shift()
  return selected
}

export function withdrawLots(state, place, item, units) {
  const shelf = state.urban.quality.lots[place]?.[item] ?? []
  const packed = splitLots(shelf, units)
  const unknown = units - packed.reduce((sum, lot) => sum + lot.units, 0)
  if (unknown > 0.000001) packed.push({ id: `存量-${place}-${item}`, units: unknown, sources: [place] })
  return packed
}

const specialized = new Set(['medkits', 'medicines', 'devices', 'precision_modules', 'firmware', 'metal_precise'])

export function certifyOutput(state, worker, item, units, stage = 'production', inputs = []) {
  const place = worker.work
  const floor = specialized.has(item) ? 43 : 32
  const passed = state.urban.assets[place].condition >= floor
  const result = inspect(state, stage, { place, item, units, person: worker, passed,
    reason: passed ? '完成工序并通过设备状态检查' : '设备状态低于检验线，货物隔离',
    sources: [...new Set(inputs.flatMap(lot => lot.sources))], batches: inputs.map(lot => lot.id) })
  if (!passed) {
    const quarantine = state.urban.quality.quarantine[place] ??= {}
    quarantine[item] = (quarantine[item] ?? 0) + units
    return null
  }
  return { id: result.id, units, sources: [...new Set([place, ...result.sources])] }
}
