import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation } from '../src/simulation.js'
import { busRoute, districts, places, riverBridges, riverEast, riverWest, roadSegments, routeBetween } from '../src/world-data.js'
import { addFoodWaste, addSolidWaste, driveState, drivingEnergy, industryStock, vehicleChargeCapacity, wastePoints } from '../src/urban-industry.js'
import { addRepairLabor, canTakeRepairShift, loadRepairPart, repairSupply } from '../src/town-systems.js'
import { availableUtility } from '../src/utility-network.js'
import { circulationTotal, operatingAccount, settleHouseholdServices, transferEstate } from '../src/town-finance.js'
import { maintainFacility, runProduction } from '../src/town-economy.js'
import { marketPostings } from '../src/career-market.js'
import { foodInspectionFloor, runFoodProduction } from '../src/food-chain.js'
import { DAY_MINUTES } from '../src/demographic-rates.js'

test('live boarding debits a full ticket before carrying a rider', () => {
  const city = createSimulation()
  const { state } = city
  const [poor, paid] = state.residents.filter(person => person.age > 22 && person.age < 60).slice(0, 2)
  for (const person of state.residents) Object.assign(person, { action: null, trip: null, mode: 'idle', activityKind: 'rest',
    activityUntil: state.time + 200, chatUntil: 0, contactAt: state.time + 200 })
  const [departureStop, , arrivalStop] = busRoute.lines[0].stops
  const journey = busRoute.trip(departureStop.id, arrivalStop.id, state.busClock)
  state.busClock = journey.boardAt
  for (const [person, savings] of [[poor, 0.02], [paid, 0.03]]) {
    person.career.savings = savings
    const option = { id: 'rest', kind: 'rest', destination: person.home, duration: 25, effects: { energy: 6 } }
    Object.assign(person, { x: departureStop.x, z: departureStop.z, action: null, mode: 'waiting', onRoad: false,
      trip: { option, phase: 'first', departureStop, arrivalStop, journey: { ...journey } } })
  }
  const before = circulationTotal(state)
  city.command('advance', 1)
  assert.equal(poor.mode, 'walk')
  assert.equal(poor.trip.phase, 'direct')
  assert.equal(poor.career.savings, 0.02)
  assert.equal(paid.mode, 'bus')
  assert.equal(paid.career.savings, 0)
  assert.equal(state.urban.finance.ledger.totals['乘车付费'].amount, 0.03)
  assert.equal(circulationTotal(state), before)
})

test('a measured outlying farm commute charges at home and spends electricity for the round trip', () => {
  const town = createSimulation()
  const { state } = town
  const farm = 'south_poultry_farm'
  const worker = state.residents.find(person => person.work === farm)
  const car = driveState(worker)
  worker.car = true
  car.charge = 0
  car.travelled = 0
  assert.equal(availableUtility(state, 'power', worker.home), 0)
  assert(town.command('era-begin', 12))
  town.command('era-step', 1)
  assert.equal(car.lastCharge, undefined)
  assert.equal(car.travelled, 0)

  worker.home = 'block24'
  const distance = routeBetween(worker.home, farm, 'car').distance
  assert(distance > 650 && Number.isFinite(distance))
  assert(availableUtility(state, 'power', worker.home) > vehicleChargeCapacity)
  assert(drivingEnergy(distance * 2) < vehicleChargeCapacity)
  for (let day = 0; day < 8 && !car.travelled; day++) town.command('era-step', 1)
  assert.equal(car.travelled, distance * 2)
  assert.equal(car.lastCharge.place, worker.home)
  assert(car.lastCharge.kwh > 0)
  assert(Math.abs(car.charge - (vehicleChargeCapacity - drivingEnergy(distance * 2))) < 0.00001)
  assert(state.urban.industry.services.carCharging >= car.lastCharge.kwh)
})

test('every district can collect waste and older saves retain orphaned waste for treatment', () => {
  const city = createSimulation()
  const { state } = city
  assert.deepEqual(Object.keys(wastePoints).sort(), Object.keys(districts).sort())
  const housing = Object.values(places).find(lot => lot.urbanExtension && lot.beds && lot.district === 'westborough')
  state.residents[0].home = housing.id
  addSolidWaste(state, 1440)
  assert(industryStock(state, wastePoints.westborough, 'refuse') > 0)
  const farm = 'north_fruit_farm'
  addFoodWaste(state, farm, 20)
  assert(Math.abs(industryStock(state, farm, 'organics') - 0.9) < 0.000001)
  assert(!state.urban.industry.stock.undefined)

  const saved = structuredClone(city.snapshot())
  saved.world.urban.industry.stock.undefined = { refuse: 3, organics: 2 }
  const restored = createSimulation(14573, saved)
  assert(!restored.state.urban.industry.stock.undefined)
  assert.equal(industryStock(restored.state, 'waste_sort', 'organics'), 2)
  assert.equal(industryStock(restored.state, 'waste_sort', 'refuse'), 3)
})

test('a follow-up shift finishes the distant agricultural water main without drawing a second kit', () => {
  const city = createSimulation(47903)
  const { state } = city
  assert(city.command('era-begin', 7))
  city.command('incident', { type: 'pipe', edge: 'water-local-grainbelt' })
  const incident = state.urban.incidents.find(row => row.networkEdge === 'water-local-grainbelt')
  const farmer = 'north_granary_farm'
  assert.equal(availableUtility(state, 'water', farmer), 0)
  const crew = state.residents.find(person => canTakeRepairShift(state, person, incident))
  const supply = repairSupply(state, incident, crew.home)
  assert(supply && supply.minutes > 20)
  assert(loadRepairPart({ state }, crew, incident, supply.source, true))
  assert.equal(addRepairLabor({ state }, incident.id, crew, 42, true), 42)
  const proof = structuredClone(incident.partProof)
  for (let day = 0; day < 7 && state.urban.incidents.includes(incident); day++) city.command('era-step', 1)
  const repaired = state.urban.archive.find(row => row.id === incident.id)
  assert(repaired?.resolved && repaired.labor >= repaired.goal)
  assert.deepEqual(repaired.partProof, proof)
  assert.equal(state.urban.network.lines[incident.networkEdge].fault, false)
  assert(state.urban.network.lines[incident.networkEdge].lastRepair.availableMinutes > 600)
  assert(availableUtility(state, 'water', farmer) > 0)
  city.command('era-step', 1)
  assert(availableUtility(state, 'water', farmer) > 0)
})

test('aging facilities spend more of the real shift on maintenance when they have parts', () => {
  const { state } = createSimulation()
  const worker = state.residents.find(person => person.work === 'north_granary_farm')
  const asset = state.urban.assets[worker.work]
  const stock = (state.urban.industry.stock[worker.work] ??= {})
  stock.parts = 0
  asset.condition = 44
  assert.equal(maintainFacility(state, worker, 180), 180)
  assert.equal(asset.condition, 44)
  stock.parts = 1
  assert(maintainFacility(state, worker, 180) < 137)
  assert(asset.condition > 44 && stock.parts < 1)
  assert.equal(state.urban.economy.lastMaintenance[worker.work].residentId, worker.id)
})

test('a farm below the inspection line spends work and parts on repairs before resuming output', () => {
  const { state } = createSimulation()
  const farm = 'south_poultry_farm'
  const worker = state.residents.find(person => person.work === farm)
  assert(worker)
  const asset = state.urban.assets[farm]
  const stock = state.urban.industry.stock[farm] ??= {}
  const inspection = foodInspectionFloor(farm)
  asset.condition = inspection - 0.2
  stock.parts = 0
  const { economy, food } = state.urban
  const water = economy.stock.water
  const fed = food.fed
  runProduction(state, worker, 120, 720, {})
  assert.equal(food.sites[farm].last, null)
  assert.equal(economy.stock.water, water)
  assert.equal(food.fed, fed)

  stock.parts = 2
  runProduction(state, worker, 120, 720, {})
  assert(asset.condition > inspection)
  assert(stock.parts < 2)
  assert.equal(economy.lastMaintenance[farm].residentId, worker.id)
  assert.equal(food.sites[farm].last, null)
  for (let shift = 0; shift < 6; shift++) runProduction(state, worker, 240, 720, {})
  assert(food.sites[farm].last.types.poultry > 0)
  assert(food.fed > fed)
})

test('a stalled outlying farm opens a priority post even with someone on the payroll', () => {
  const { state } = createSimulation()
  const site = 'north_fruit_farm'
  const worker = state.residents.find(person => person.work === site)
  const priority = () => marketPostings(state).find(job => job.place === site).priority
  assert(worker && priority() < 1)
  state.time += 19 * DAY_MINUTES
  assert(priority() > 1.5)
  assert(runFoodProduction(state, worker, 35) > 0)
  assert(priority() < 1)
})

test('a repair crew cannot collect a kit trapped on the far side of three closed bridges', () => {
  const { state } = createSimulation()
  for (const id of ['construction', 'waterworks', 'battery_hub', 'substation_east', 'substation_south']) {
    const stock = (state.urban.industry.stock[id] ??= {})
    stock.pipes = 0
  }
  state.urban.economy.stock.pipes = 8
  const fault = { place: 'north_granary_farm', x: places.north_granary_farm.x, z: places.north_granary_farm.z,
    type: 'pipe', networkEdge: 'water-local-grainbelt' }
  assert.equal(repairSupply(state, fault, 'home06')?.source, 'workshop_east')
  state.urban.blocked = riverBridges.map(z => roadSegments.find(road => road.axis === 'x' && road.from.z === z
    && road.from.x < riverWest(z) && road.to.x > riverEast(z)).id)
  assert.equal(repairSupply(state, fault, 'home06'), null)
})

test('a deceased worker’s wage claim remains due until the employer pays the estate', () => {
  const { state } = createSimulation()
  const person = state.residents.find(resident => resident.work === 'farm_north')
  const heir = state.residents.find(resident => resident !== person && resident.age > 18)
  const book = state.urban.finance.ledger
  const amount = 5
  const place = person.work
  book.wagesDue[person.id] = amount
  book.wageClaims[person.id] = { [place]: { amount, business: false } }
  const starting = circulationTotal(state)
  transferEstate(state, person, heir)
  assert.equal(book.wagesDue[person.id], undefined)
  assert.equal(Object.values(book.estateWages)[0].amount, amount)
  assert.equal(circulationTotal(state), starting)

  const account = operatingAccount(place, state)
  const before = book.accounts[account]
  settleHouseholdServices(state)
  assert.equal(book.accounts[account], before - amount)
  const receipt = book.lastByKind['补发原单位工资']
  assert.equal(receipt.residentId, heir.id)
  assert.equal(receipt.paid, 4)
  assert.equal(receipt.tax, 1)
  assert.deepEqual(book.estateWages, {})
  assert.equal(circulationTotal(state), starting)
})
