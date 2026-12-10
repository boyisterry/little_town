import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { announceIncident, createUrban, resolveCompletedIncidents } from '../src/town-systems.js'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { accountHouseholds, availableUtility, drawKitchenPower, drawUtility, refillNetwork, reserveHouseholdPower, utilityStatus } from '../src/utility-network.js'
import { availableReclaimed, riverCapacity, settleWatershed, storageLimits } from '../src/urban-utilities.js'
import { watershedCapacity } from '../src/watershed.js'
import { runProduction } from '../src/town-economy.js'
import { availableFoodAmount, buyFood, cancelFoodDelivery, claimFoodDelivery, combinePantry, closeDietDay, collectWater, deliverFood, disposeProvisions,
  foodProducers, loadFood, maintainHydration, mealContents, putFoodAway, runFoodProduction } from '../src/food-chain.js'
import { factoryBlockers, industryStock, runIndustry, wastePoints } from '../src/urban-industry.js'
import { places } from '../src/world-data.js'

const close = (actual, expected, field) => assert(Math.abs(actual - expected) < 1e-6,
  `${field ?? 'balance'}: ${actual} != ${expected}`)
const storm = { kind: 'storm', severity: 0.86 }
const fixture = (time = 515) => ({ time, urban: createUrban(time, () => 0.5) })
const riverOf = state => state.urban.infrastructure.river
const workerAt = work => ({ id: `worker-${work}`, name: '在岗人员', work, kind: 'worker', education: 60 })
const run = (state, site, minutes = 20) => runProduction(state, workerAt(site), minutes, state.time % DAY, {})
const at = (person, location) => Object.assign(person, { location, mode: 'idle', ...places[location].entrance })
const grain = (units, expires) => ({ group: 'grain', units, expires })

function compareBasin(actual, expected) {
  for (const key of Object.keys(expected.watershed)) close(actual.watershed[key], expected.watershed[key], key)
  for (const key of ['well', 'stormwater', 'stormDrained', 'flow', 'turbidity']) close(actual[key], expected[key], key)
}

function checkCatchment(open, river) {
  const b = river.watershed
  close(open.watershed.reach + b.upstream, b.bypassed + b.released + b.reachOverflow + river.pumped + b.reach, 'reach')
  close(open.watershed.infiltration + b.infiltrationIn, b.seeped + b.infiltrationOverflow + b.infiltration, 'subsurface')
  close(open.well + b.aquiferIn + b.seeped, b.aquiferOverflow + b.wellPumped + river.well, 'aquifer')
  close(open.stormwater + b.stormIn, river.stormDrained + b.stormOverflow + river.stormwater, 'stormwater')
}

test('storm runoff and recharge balance under subdivision, cursor overlap and a subsequent drought', () => {
  const time = 92 * DAY - 220
  const bulk = fixture(time), ticks = fixture(time)
  const open = structuredClone(riverOf(bulk))
  const end = time + DAY
  settleWatershed(bulk, time, end, storm)
  for (let t = time; t < end; t++) settleWatershed(ticks, t, t + 1, storm)
  const river = riverOf(bulk), b = river.watershed
  compareBasin(riverOf(ticks), river)
  checkCatchment(open, river)
  assert.equal(river.raw, open.raw)
  assert.equal(b.reach, watershedCapacity.reach)
  assert.equal(b.infiltration, watershedCapacity.infiltration)
  assert.equal(river.stormwater, riverCapacity.stormwater)
  assert(b.bypassed > b.upstream * 0.9 && b.reachOverflow > 0 && b.aquiferOverflow > 0 && b.stormOverflow > 0)
  const wet = structuredClone(river)
  settleWatershed(bulk, time, end, storm)
  assert.deepEqual(river, wet)
  const heat = { kind: 'heat', severity: 0.8 }
  const dryUntil = end + 8 * DAY
  settleWatershed(bulk, time, dryUntil, heat)
  settleWatershed(ticks, end, dryUntil, heat)
  compareBasin(riverOf(ticks), river)
  checkCatchment(open, river)
  assert.equal(b.reach, 0)
  assert.equal(b.infiltration, 0)
  assert.equal(river.stormwater, 0)
  close(b.stormIn, wet.watershed.stormIn)
  assert(river.flow > 0, 'downstream flow is not the potable intake pool')
})

test('live and era modes meter the same isolated catchment before the next weather is assigned', () => {
  const live = createSimulation(14573)
  // Align with the live civic step, and remove intervening withdrawals for this comparison.
  live.command('advance', 1)
  const start = live.state.time
  live.command('weather', 'storm')
  live.state.urban.weather.until = start + DAY
  for (const id of ['river_intake', 'well_north']) live.state.urban.assets[id].active = false
  for (const key of ['nextTrafficAt', 'nextPipeAt', 'nextPowerAt', 'nextFireAt']) live.state.urban[key] = start + 7 * DAY
  const era = createSimulation(14573, structuredClone(live.snapshot()))
  const expected = fixture(start)
  expected.urban.infrastructure.river = structuredClone(riverOf(live.state))
  settleWatershed(expected, start, start + DAY, live.state.urban.weather)
  live.command('advance', DAY)
  assert(era.command('era-begin', 2))
  era.command('era-step', 1)
  assert.equal(live.state.time, start + DAY)
  assert.equal(era.state.time, start + DAY)
  assert(era.state.urban.weather.until > start + DAY)
  compareBasin(riverOf(live.state), riverOf(expected))
  compareBasin(riverOf(era.state), riverOf(expected))
  // Same-version reload resumes at the saved cursor, not the beginning of the storm/day.
  const saved = structuredClone(era.snapshot())
  const resumed = createSimulation(14573, saved)
  assert.equal(resumed.state.era, null)
  compareBasin(riverOf(resumed.state), riverOf(era.state))
  const before = structuredClone(riverOf(resumed.state))
  settleWatershed(expected, start + DAY, start + DAY + 1, resumed.state.urban.weather)
  resumed.command('advance', 1)
  compareBasin(riverOf(resumed.state), riverOf(expected))
  assert(riverOf(resumed.state).watershed.upstream - before.watershed.upstream < 600)

  // Old saves keep legacy water stocks and counters; only unrecorded fields start now.
  const legacy = structuredClone(saved)
  legacy.version = 16
  const old = riverOf(legacy.world)
  delete old.watershed
  delete old.treatmentLoss
  old.raw = 89
  old.well = 21
  old.pumped = 24
  const restored = createSimulation(14573, legacy)
  const river = riverOf(restored.state)
  assert.equal(river.raw, 89)
  assert.equal(river.well, 21)
  assert.equal(river.pumped, 24)
  assert.equal(river.treatmentLoss, 0)
  assert.equal(river.watershed.integratedThrough, restored.state.time)
  assert.equal(river.watershed.upstream, 0)
})

test('pumping and purification need deliverable electricity, source water and tank headroom', () => {
  const state = fixture()
  const { economy, infrastructure } = state.urban
  const { river, grid } = infrastructure
  economy.stock.power = 0
  grid.backups.waterworks.stock = 0
  river.raw = 3
  river.watershed.reach = 4
  river.well = 2
  const water = economy.stock.water
  for (const site of ['river_intake', 'well_north', 'waterworks', 'wastewater_plant']) run(state, site)
  assert.equal(river.raw, 3)
  assert.equal(river.watershed.reach, 4)
  assert.equal(river.well, 2)
  assert.equal(economy.stock.water, water)
  assert.equal(river.treated, 0)
  run(state, 'hydro_river')
  assert(grid.meters.hydro_river.total > economy.stock.power && economy.stock.power > 0)
  assert.equal(river.watershed.reach, 4)

  river.raw = riverCapacity.raw - 0.5
  run(state, 'river_intake')
  close(riverCapacity.raw - 0.5 + river.pumped, river.raw)
  close(river.pumped, 0.5)
  close(river.watershed.reach, 3.5)
  run(state, 'river_intake')
  close(river.pumped, 0.5)

  river.raw = 0
  run(state, 'well_north')
  close(river.watershed.wellPumped, 2)
  close(river.well, 0)
  close(river.raw, 2)
  run(state, 'waterworks')
  close(river.raw, 0)
  close(economy.stock.water - water, 2 * 0.94)
  close(river.potableLoss, 2 * 0.06)

  const sewage = river.sewage, reclaimed = river.reclaimed
  run(state, 'wastewater_plant')
  assert(river.treated > 0)
  close(sewage - river.sewage, river.treated)
  close(river.reclaimed - reclaimed + river.returned + river.treatmentLoss, river.treated)
})

test('reserve stock is not an industrial supply, and reclaimed water needs its mapped live line', () => {
  const state = fixture()
  const { economy, infrastructure, industry, assets } = state.urban
  const { river } = infrastructure
  economy.stock.water = 100
  refillNetwork(state, 120)
  assert(availableUtility(state, 'water', 'townhall') > 0)
  assert.equal(utilityStatus(state, 'water', 'machine_works'), 'reserve')
  assert.equal(drawUtility(state, 'water', 'machine_works', 1), 0)
  assert.equal(availableReclaimed(state, 'machine_works'), 0)
  assert(factoryBlockers(state, 'machine_works').includes('water'))
  runIndustry(state, workerAt('machine_works'), 120, 600)
  assert.equal(river.reused, 0)
  assert.equal(industry.produced.machine_works, undefined)

  const site = 'tech_factory'
  const reclaimed = river.reclaimed
  assert(availableReclaimed(state, site) > 0)
  assets.wastewater_plant.active = false
  assert.equal(availableReclaimed(state, site), 0)
  assets.wastewater_plant.active = true
  const line = river.sewers.reclaimed
  line.fault = true
  runIndustry(state, workerAt(site), 120, 600)
  assert.equal(industry.produced[site], undefined)
  assert.equal(river.reclaimed, reclaimed)
  line.fault = false
  runIndustry(state, workerAt(site), 120, 600)
  assert(Object.values(industry.produced[site]).some(units => units > 0))
  assert(river.reused > 0)
  close(reclaimed - river.reclaimed, river.reused)
  close(line.moved, river.reused)
  close(economy.stock.water, 100)
})

test('a completed pipe repair reopens a path without refilling an empty source', () => {
  const state = { ...fixture(), residents: [] }
  const notes = [], record = (...args) => notes.push(args)
  const context = { state, record, random: () => 0.5 }
  const edge = 'water-local-grainbelt', site = 'north_granary_farm'
  const event = announceIncident(context, 'pipe', { edge })
  assert.equal(event?.networkEdge, edge)
  state.urban.economy.stock.water = 0
  assert.equal(utilityStatus(state, 'water', site), 'fault')
  event.labor = event.goal
  event.laborBy = { worker: event.goal }
  event.partsUsed = true
  resolveCompletedIncidents(context)
  assert.equal(state.urban.network.lines[edge].fault, false)
  assert.equal(utilityStatus(state, 'water', site), 'empty')
  assert.equal(drawUtility(state, 'water', site, 1), 0)
  assert.match(notes.at(-1)[2], /取决于源站库存/)
  state.urban.economy.stock.water = 100
  assert.equal(utilityStatus(state, 'water', site), 'ok')
})

test('a capped power reserve shares residential service while keeping a life-safety balance', () => {
  const state = fixture(55 * DAY + 515)
  const homes = ['home02', 'home03']
  state.residents = Array.from({ length: 500 }, (_, index) => ({ home: homes[index % homes.length], mode: 'idle' }))
  refillNetwork(state, DAY)
  state.urban.economy.stock.power = 70
  reserveHouseholdPower(state, DAY)
  assert.equal(drawUtility(state, 'power', 'car_dealer', 5), 0)
  assert.equal(drawUtility(state, 'power', 'hospital', 1), 1)
  accountHouseholds(state, DAY)
  const [first, second] = homes.map(home => state.urban.network.loads.power[home])
  assert(first > 0 && first < 1)
  close(first, second)
  close(state.urban.economy.stock.power, storageLimits.lifeSafety)
  close(state.urban.infrastructure.grid.delivered, 70 - storageLimits.lifeSafety)
  assert.equal(drawUtility(state, 'power', 'hospital', 1), 1)

  state.urban.weather = { kind: 'snow', severity: 0.65 }
  state.urban.economy.stock.power = 178
  refillNetwork(state, DAY)
  reserveHouseholdPower(state, DAY)
  accountHouseholds(state, DAY)
  assert.equal(drawUtility(state, 'power', homes[0], 1), 0)
  assert.equal(drawKitchenPower(state, homes[0], 1), 1)
  assert(state.urban.economy.stock.power >= storageLimits.lifeSafety)
})

test('packaged emergency portions require real production, paid delivery and a household purchase', () => {
  const town = createSimulation()
  const { state } = town
  const { economy, food } = state.urban
  const plant = 'processing_south'
  const market = 'market'
  const person = town.resident('bo')
  const driver = state.residents.find(worker => worker.work === 'food_depot' && /货运司机/.test(worker.role))
  assert(driver)
  const producer = workerAt(plant)
  for (const resident of state.residents) cancelFoodDelivery(state, resident)
  economy.stock.food -= food.sites[market].batches.reduce((sum, batch) => sum + batch.units, 0)
  food.sites[market].batches = []
  state.urban.industry.stock[plant] ??= {}
  state.urban.industry.stock[plant].essentials = 3
  food.sites[plant].batches.push({ group: 'grain', units: 24, expires: state.time + DAY * 5, origin: 'farm_north' })
  economy.stock.food += 24
  const water = economy.stock.water
  economy.stock.water = 0
  assert.equal(runFoodProduction(state, producer, 240), 0)
  assert.equal(food.prepared, undefined)
  economy.stock.water = water
  refillNetwork(state, 240)
  const made = runFoodProduction(state, producer, 240)
  assert(made > 8 && food.prepared >= made)
  assert(state.urban.industry.stock[plant].essentials < 3)
  assert(economy.stock.water < water)
  const claim = claimFoodDelivery(state, driver, { destination: plant, foodTo: market, foodKind: 'prepared' })
  assert(claim?.kind === 'prepared')
  assert(loadFood(state, driver, true))
  assert(deliverFood({ state }, driver, true))
  assert.equal(food.receipts[0].driverId, driver.id)
  assert(food.receipts[0].prepared > 0)
  const outstanding = person.career.savings
  person.provisions.pantry = []
  person.provisions.bag = []
  const bought = buyFood(state, person, market, true, 0.8, person, true, 'sealed')
  close(person.provisions.lastPurchase.prepared, bought)
  assert(person.career.savings < outstanding)
  close(putFoodAway(state, person, true), bought)
  economy.stock.power = 0
  economy.stock.water = 0
  close(mealContents(state, person, person, person.home, bought, true, person, true, 'sealed'), bought)
  close(food.preparedMeals, bought)
  assert.equal(availableFoodAmount(person.provisions.pantry, state.time, true, 'sealed'), 0)
  assert.equal(economy.stock.power + economy.stock.water, 0)
})

test('a collected reserve is billed once and enters wastewater only on use or disposal', () => {
  const town = createSimulation(14573)
  const { state } = town
  const person = town.resident('bo')
  const { economy, finance, network } = state.urban
  const river = riverOf(state), before = { ...river }, opening = economy.stock.water
  const site = 'townhall'
  Object.assign(person.provisions, { pantry: [], bag: [], packedLunch: [], water: 0, homeWater: 0, thirst: 40 })
  at(person, site)
  const stored = collectWater(state, person, site)
  assert(stored > 0)
  close(person.provisions.water, stored)
  close(opening - economy.stock.water, stored)
  close(finance.ledger.usage[site].water, stored)
  assert.equal(river.sewage, before.sewage)
  assert.equal(river.endUse, before.endUse)
  network.loads.water[site] = 0
  maintainHydration(state, person, 100)
  const drank = stored - person.provisions.water
  assert(drank > 0 && river.sewage > before.sewage)
  close(river.endUse - before.endUse, drank)
  const left = person.provisions.water
  river.sewers[places[site].drainage].fault = true
  disposeProvisions(state, person)
  assert.equal(person.provisions.water, 0)
  close(river.storedDiscarded - before.storedDiscarded, left)
  close(river.overflow - before.overflow, left)
  close(river.endUse + river.storedDiscarded, river.sewerCollected + river.dissipated + river.overflow)
  close(finance.ledger.usage[site].water, stored)
  close(opening - economy.stock.water, stored)
})

test('a household can cook using partial network delivery together with stored water', () => {
  const town = createSimulation(14573)
  const { state } = town
  const person = town.resident('bo')
  const place = person.home
  at(person, place)
  const { economy, finance } = state.urban
  const river = riverOf(state), used = river.endUse, billed = finance.ledger.usage[place]?.water ?? 0
  person.provisions.pantry = [grain(2, state.time + DAY)]
  person.provisions.water = 0
  person.provisions.homeWater = 0.016
  economy.stock.water = 0.020
  assert(availableUtility(state, 'power', place) >= 0.028)
  close(mealContents(state, person, person, place, 2), 0.036 / 0.035)
  close(river.endUse - used, 0.036)
  close(finance.ledger.usage[place].water - billed, 0.020)
  close(economy.stock.water, 0)
  close(person.provisions.homeWater, 0)
})

test('private food expiry, shared household stocks and disposal stay separate from commercial waste', () => {
  const town = createSimulation(14573)
  const { state } = town
  const person = town.resident('bo')
  const home = person.home
  const owner = { home, provisions: { pantry: [grain(1, state.time + DAY)], homeWater: 0.17 } }
  const bin = wastePoints[places[home].district]
  const organics = industryStock(state, bin, 'organics')
  const commercial = state.urban.food.spoilage
  at(person, home)
  Object.assign(person.provisions, { pantry: [grain(3, state.time), grain(2, state.time + DAY)],
    bag: [grain(4, state.time)], packedLunch: [grain(5, state.time)], homeWater: 0.28, water: 0.13 })
  closeDietDay(person, state.time, state)
  assert.equal(state.urban.food.householdSpoilage, 12)
  close(industryStock(state, bin, 'organics') - organics, 12 * 0.045)
  const elsewhere = { ...owner, home: 'townhall' }
  combinePantry(person, elsewhere, state.time, state)
  assert.equal(person.provisions.pantry[0].units, 2)
  combinePantry(person, owner, state.time, state)
  assert.equal(owner.provisions.pantry.reduce((n, batch) => n + batch.units, 0), 3)
  close(owner.provisions.homeWater, 0.45)
  assert.equal(person.provisions.homeWater, 0)
  assert.equal(riverOf(state).storedDiscarded, 0)
  person.provisions.bag = [grain(1, state.time + DAY)]
  disposeProvisions(state, person)
  assert.equal(state.urban.food.householdDiscarded, 1)
  assert.equal(state.urban.food.spoilage, commercial)
  close(industryStock(state, bin, 'organics') - organics, 13 * 0.045)
  close(riverOf(state).storedDiscarded, 0.13)
})

test('an inspected-out harvest spends remaining plot yield, irrigation and disposal capacity', () => {
  const state = fixture()
  const { food, economy, assets } = state.urban
  const place = 'north_granary_farm'
  const plot = food.sites[place], farmer = workerAt(place)
  const bin = wastePoints[places[place].district]
  const organics = industryStock(state, bin, 'organics')
  const commercial = economy.stock.food
  // Start near the plot limit, so the test needs neither excess utility nor warehouse space.
  plot.harvest = { day: 0, units: foodProducers[place].dailyYield - 2 }
  assets[place].condition = 26
  assert.equal(runFoodProduction(state, farmer, 8), 0)
  close(plot.harvest.units, foodProducers[place].dailyYield)
  close(economy.stock.food, commercial)
  close(riverOf(state).dissipated, 2 * foodProducers[place].water)
  close(industryStock(state, bin, 'organics') - organics, 2 * 0.045)
  assets[place].condition = 90
  assert.equal(runFoodProduction(state, farmer, 8), 0)
  state.time += DAY
  assert(runFoodProduction(state, farmer, 8) > 0)
})
