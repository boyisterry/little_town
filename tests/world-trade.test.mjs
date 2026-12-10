import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { createHarbor, harborClosure, harborSupply, runHarborShift, setHarborSupply, submitImportManifest, upgradeHarbor } from '../src/harbor.js'
import { harborImports, harborId, outsideAccount, outsideReserve } from '../src/port-data.js'
import { createSimulation } from '../src/simulation.js'
import { createUrban } from '../src/town-systems.js'
import { industryStock, receiveIndustryGoods, useGoods } from '../src/urban-industry.js'
import { refillNetwork } from '../src/utility-network.js'
import { places } from '../src/world-data.js'

const oil = 'crude_oil'
const ore = 'noble_concentrate'
const customs = '海关检验员'
const loader = '码头装卸员'
const fixture = (time = 600) => ({ time, urban: { ...createUrban(time, () => 0.5), harbor: createHarbor(time) } })
const json = value => JSON.parse(JSON.stringify(value))
const supply = (state, item, time = state.time) => harborSupply(state.urban.harbor, time)[item]
const shift = (state, role, time = state.time) => {
  const worker = state.residents ? state.residents.find(person => person.work === harborId && person.kind === 'worker' && person.role === role)
    : { id: role, name: role, work: harborId, kind: 'worker', role }
  assert(worker, `${role} is staffed`)
  runHarborShift(state, Object.assign(worker, { location: harborId, mode: 'idle', ...places[harborId].entrance }), 30, time)
}

test('only listed, stocked cargo sails and refill depends on elapsed simulated minutes', () => {
  const state = fixture()
  const { harbor, finance } = state.urban
  assert.equal(submitImportManifest(state, 'grain', 8), false)
  assert.equal(harbor.refused, 1)
  assert.equal(state.urban.quality.recent[0].passed, false)
  assert.equal(harbor.order, null)

  assert(setHarborSupply(state, oil, { daily: 1 }))
  assert.equal(setHarborSupply(state, oil, { daily: Infinity }), false)
  assert(submitImportManifest(state, oil, 32, state.time, 0.67))
  const { id, eta } = harbor.order
  assert.equal(supply(state, oil).stock, 4)
  assert.equal(supply(state, oil).inTransit, 32)
  assert.equal(submitImportManifest(state, oil, 1), false)
  assert.equal(harbor.number, 1)
  shift(state, customs, eta)
  assert.equal(harbor.recent[0].id, id)
  assert.equal(harbor.recent[0].cargoOutcome, 'quarantined')
  assert.equal(supply(state, oil, eta).inTransit, 0)
  assert.equal(supply(state, oil, eta).stock, 4 + (eta - state.time) / DAY)
  assert.equal(industryStock(state, harborId, oil), 0)
  assert.equal(finance.ledger.totals['港口进口付款'], undefined)

  for (let i = 0; i < 150; i++) assert.equal(submitImportManifest(state, oil, 8, eta), false)
  assert.equal(harbor.number, 1)
  const before = structuredClone(harbor)
  assert.equal(supply(state, oil, state.time + DAY * 100).stock, 48)
  assert.deepEqual(harbor, before)
  assert(submitImportManifest(state, oil, 8, state.time + DAY * 4))
  assert.equal(supply(state, oil, state.time + DAY * 4).stock, 0)
})

test('suspension differs from slow depletion; a more urgent but unavailable oil cargo does not block ore', () => {
  const state = fixture()
  const { harbor } = state.urban
  receiveIndustryGoods(state, harborImports[ore].buyer, ore, 4)
  assert(setHarborSupply(state, oil, { suspended: true }))
  state.time += DAY * 3
  assert.equal(supply(state, oil).stock, 36)
  assert.equal(submitImportManifest(state, oil, 32), false)
  assert(setHarborSupply(state, oil, { suspended: false, daily: 0 }))
  assert(submitImportManifest(state, oil, 32, state.time, 0.67))
  state.time = harbor.order.eta
  shift(state, customs)
  assert.equal(supply(state, oil).stock, 4)
  assert.equal(supply(state, oil).suspended, false)
  shift(state, loader)
  assert.equal(harbor.order.item, ore)
  assert.equal(supply(state, ore).inTransit, harborImports[ore].cargo)
})

test('legacy and JSON-restored live manifests keep inspection, debit, money and cargo exactly once', () => {
  const town = createSimulation()
  const { state } = town
  const { harbor } = state.urban
  harbor.nextRequestAt = state.time + DAY * 10
  assert(submitImportManifest(state, oil, 8))
  const { eta, id } = harbor.order
  state.time = eta
  town.command('weather', 'storm')
  shift(state, customs)
  assert.equal(harbor.order.phase, '外河口候泊')
  assert.equal(supply(state, oil).inTransit, 8)
  assert.equal(state.urban.finance.ledger.totals['港口进口付款'], undefined)
  town.command('weather', 'clear')
  refillNetwork(state, 60)
  shift(state, customs)
  const { check } = harbor.order
  const legacy = json(town.snapshot())
  const oldHarbor = legacy.world.urban.harbor
  delete oldHarbor.supply
  const oldCopy = structuredClone(oldHarbor)
  const upgraded = upgradeHarbor(oldHarbor, state.time)
  assert.deepEqual(oldHarbor, oldCopy)
  assert.equal(upgraded.order.check, check)
  assert.equal(upgraded.supply.items[oil].stock, 28)
  assert.deepEqual(upgradeHarbor(upgraded, state.time + DAY), upgraded)

  const restored = createSimulation(14573, legacy)
  const resumed = restored.state
  assert.equal(supply(resumed, oil).inTransit, 8)
  assert(setHarborSupply(resumed, oil, { daily: 0 }))
  const power = resumed.urban.economy.stock.power
  resumed.urban.economy.stock.power = 0
  shift(resumed, loader)
  assert.equal(harborClosure(resumed), '岸电不足')
  assert.equal(industryStock(resumed, harborId, oil), 0)
  assert.equal(resumed.urban.finance.ledger.totals['港口关税'], undefined)
  resumed.urban.economy.stock.power = power
  const reloaded = createSimulation(14573, json(restored.snapshot()))
  shift(reloaded.state, loader)
  const settled = createSimulation(14573, json(reloaded.snapshot())).state
  for (const role of [customs, loader, loader]) shift(settled, role)
  const { harbor: result, finance, quality } = settled.urban
  assert.equal(result.recent[0].check, check)
  assert.equal(result.recent[0].id, id)
  assert.equal(result.recent[0].cargoOutcome, 'received')
  assert.equal(result.recent.filter(row => row.id === id).length, 1)
  assert.equal(supply(settled, oil).stock, 28)
  assert.equal(supply(settled, oil).inTransit, 0)
  assert.equal(industryStock(settled, harborId, oil), 8)
  assert.equal(industryStock(settled, harborImports[oil].buyer, oil), 0)
  assert.equal(finance.ledger.totals['港口进口付款'].count, 1)
  assert.equal(finance.ledger.totals['港口关税'].count, 1)
  assert.equal(quality.checks.border.released, 1)
})

test('an unpaid vessel turns around while closed and its cargo is restocked only once on return', () => {
  let state = fixture()
  const { harbor, finance } = state.urban
  finance.ledger.accounts.freight = 0
  assert(setHarborSupply(state, oil, { daily: 0 }))
  assert(submitImportManifest(state, oil, 8))
  state.time = harbor.order.eta
  shift(state, customs)
  shift(state, loader)
  shift(state, loader)
  assert.equal(harbor.invoiceWaits, 1)
  assert.equal(harbor.order.phase, '等待贸易款')
  state.urban.weather.severity = 0.86
  state.time += DAY * 2
  assert.equal(supply(state, oil).returning, 8)
  assert.equal(harbor.recent.length, 0, 'looking at the timeout does not commit it')
  shift(state, loader)
  const receipt = harbor.recent[0]
  assert.equal(receipt.cargoOutcome, 'returning')
  assert.match(receipt.phase, /逾期/)
  assert.equal(supply(state, oil).stock, 28)
  assert.equal(supply(state, oil).inTransit, 0)
  assert.equal(supply(state, oil, receipt.returnAt - 1).returning, 8)

  state = json(state)
  state.time = receipt.returnAt
  shift(state, loader)
  shift(state, loader)
  const result = state.urban.harbor.recent[0]
  assert.equal(result.cargoOutcome, 'returned')
  assert.equal(result.returnedUnits, 8)
  assert.equal(result.overflowUnits, 0)
  assert.equal(supply(state, oil).stock, 36)
  assert.equal(supply(state, oil).returning, 0)
  assert.equal(industryStock(state, harborId, oil), 0)
  assert.equal(state.urban.finance.ledger.totals['港口进口付款'], undefined)
})

test('a long closure expires an uninspected manifest and cannot overflow the supplier warehouse', () => {
  const state = fixture()
  const { harbor } = state.urban
  assert(submitImportManifest(state, oil, 8))
  state.urban.weather.severity = 0.86
  state.time = harbor.order.eta + DAY * 9
  const projected = supply(state, oil)
  assert.equal(projected.stock, 48)
  assert.equal(projected.returning, 0)
  assert(harbor.order, 'projecting elapsed time is a read-only operation')
  shift(state, customs)
  assert.equal(harbor.order, null)
  assert.equal(harbor.recent[0].overflowUnits, 8)
  assert.equal(harbor.recent[0].returnedUnits, 0)
  assert.deepEqual(supply(state, oil), projected)
  assert.equal(industryStock(state, harborId, oil), 0)
})

test('firmware export still requires the local minimum, foreign reserve and an actual loading shift', () => {
  const state = fixture()
  const { harbor, finance } = state.urban
  const accounts = finance.ledger.accounts
  for (const [item, spec] of Object.entries(harborImports)) receiveIndustryGoods(state, spec.buyer, item, spec.target)
  accounts[outsideAccount] = outsideReserve + 13.6
  receiveIndustryGoods(state, harborId, 'firmware', 3)
  shift(state, customs)
  assert.equal(harbor.order, null)
  receiveIndustryGoods(state, harborId, 'firmware', 3)
  accounts[outsideAccount] = outsideReserve + 13.59
  shift(state, customs)
  assert.equal(harbor.order, null)
  accounts[outsideAccount] = outsideReserve + 13.6
  shift(state, customs)
  assert.equal(harbor.order.direction, 'export')
  assert.equal(harbor.order.units, 4)
  state.time = harbor.order.eta
  shift(state, loader)
  assert.equal(finance.ledger.totals['港口出口回款'], undefined)
  shift(state, customs)
  shift(state, loader)
  assert.equal(industryStock(state, harborId, 'firmware'), 2)
  assert.equal(accounts[outsideAccount], outsideReserve)
  assert.equal(finance.ledger.totals['港口出口回款'].count, 1)
  accounts[outsideAccount] += 100
  receiveIndustryGoods(state, harborId, 'firmware', 4)
  shift(state, loader)
  assert.equal(harbor.order, null, 'the export cooldown applies even with stock and money')
})
