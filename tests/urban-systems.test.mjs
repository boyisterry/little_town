import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation } from '../src/simulation.js'
import { cityPoint, places, riverConnections, riverEast, riverWest, routeBetween } from '../src/world-data.js'
import { drawUtility, refillNetwork, utilityStatus } from '../src/utility-network.js'
import { runProduction } from '../src/town-economy.js'
import { claimIndustry, deliverIndustry, industryOffers, industryStock, loadIndustry } from '../src/urban-industry.js'

test('riverfront plants follow flow direction and open bridges route shipments', () => {
  assert(riverConnections.intake.z < places.waterworks.z)
  assert(places.waterworks.z < places.wastewater_plant.z)
  assert(places.waterworks.x < riverWest(places.waterworks.z))
  assert(places.wastewater_plant.x > riverEast(places.wastewater_plant.z))
  assert(places.workshop_east.x > riverEast(places.workshop_east.z))
  const north = 'x:-77:104'
  const south = 'x:87:104'
  for (const closure of [north, south]) {
    const route = routeBetween('hospital', 'freight_hub', 'car', new Set([closure]))
    assert(Number.isFinite(route.distance))
    const bridgeZ = closure === north ? 87 : -77
    assert(route.points.some(point => point.x >= 104 && point.x <= 145 && Math.abs(point.z - bridgeZ) < 3))
  }
  const detour = routeBetween('hospital', 'freight_hub', 'car', new Set([north, south]))
  const newBridge = cityPoint({ x: 120, z: 227 })
  assert(detour.points.some(point => point.x > newBridge.x && Math.abs(point.z - newBridge.z) < 2))
  assert.equal(routeBetween('hospital', 'freight_hub', 'car', new Set([north, south, 'x:227:82'])).distance, Infinity)
})

test('a critical site can use both a tie feeder and a finite local battery', () => {
  const town = createSimulation()
  const { state } = town
  town.command('incident', { type: 'power', edge: 'power-main-center' })
  assert.equal(utilityStatus(state, 'power', 'hospital'), 'backup')
  town.command('incident', { type: 'power', edge: 'power-tie-south-spine' })
  town.command('incident', { type: 'power', edge: 'power-critical-hospital' })
  assert.equal(utilityStatus(state, 'power', 'hospital'), 'island')
  const backup = state.urban.infrastructure.grid.backups.hospital
  const central = state.urban.economy.stock.power
  const opening = backup.stock
  assert.equal(drawUtility(state, 'power', 'hospital', 0.8), 0.8)
  assert.equal(state.urban.economy.stock.power, central)
  assert(Math.abs(backup.stock - (opening - 0.8)) < 0.00001)
  refillNetwork(state, 400)
  drawUtility(state, 'power', 'hospital', 300)
  assert.equal(backup.stock, 0)
  assert.equal(utilityStatus(state, 'power', 'hospital'), 'fault')
})

test('clean water requires pumped raw water and wastewater needs a staffed treatment shift', () => {
  const { state } = createSimulation()
  const river = state.urban.infrastructure.river
  const worker = id => state.residents.find(person => person.work === id && person.kind === 'worker')
  river.raw = 0
  const opening = state.urban.economy.stock.water
  runProduction(state, worker('waterworks'), 12, 633, {})
  assert.equal(state.urban.economy.stock.water, opening)
  runProduction(state, worker('river_intake'), 12, 633, {})
  assert(river.raw > 0)
  runProduction(state, worker('waterworks'), 12, 633, {})
  assert(state.urban.economy.stock.water > opening)
  const sewage = river.sewage
  assert(drawUtility(state, 'water', 'hospital', 0.8) > 0)
  assert(river.sewage > sewage)
  runProduction(state, worker('wastewater_plant'), 12, 633, {})
  assert(river.sewage < sewage)
  assert(river.returned > 0 && river.treated > 0)
})

test('hydro and biogas keep producing during an extended storm with solar unavailable', () => {
  const town = createSimulation()
  const { state } = town
  town.command('weather', 'storm')
  state.urban.weather.until = state.time + 12 * 1440
  town.command('incident', { type: 'power', edge: 'power-generator-solar_west' })
  for (const person of state.residents) if (person.work === 'solar_west') person.medicalLeaveDay = 30
  town.command('era-begin', 10)
  town.command('era-step', 10)
  town.command('era-end')
  const { infrastructure, economy } = state.urban
  assert.equal(infrastructure.grid.meters.solar_west, undefined)
  assert(infrastructure.grid.meters.hydro_river.total > 0 && infrastructure.grid.meters.biogas_plant.total > 0)
  assert(economy.stock.power > 0 && economy.stock.water > 170)
  assert.equal(utilityStatus(state, 'power', 'hospital'), 'ok')
  economy.stock.power = 65
  assert.equal(utilityStatus(state, 'power', 'home01'), 'reserve')
  assert.equal(utilityStatus(state, 'power', 'hospital'), 'ok')
  assert(infrastructure.river.treated > 0)
})

test('industrial shipments load and sign at different sites and the local factories deliver distinct goods', () => {
  const town = createSimulation()
  const { state } = town
  state.urban.industry.claims = {}
  const driver = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  const [offer] = industryOffers(state, driver)
  const task = claimIndustry(state, driver, offer)
  assert(task)
  const put = id => Object.assign(driver, { mode: 'idle', location: id, ...places[id].entrance })
  const opening = industryStock(state, task.to, task.item)
  put(task.to)
  assert.equal(loadIndustry(state, driver), null)
  put(task.from)
  assert(loadIndustry(state, driver))
  assert.equal(deliverIndustry({ state }, driver), false)
  put(task.to)
  assert(deliverIndustry({ state }, driver))
  assert(industryStock(state, task.to, task.item) > opening)
  assert.equal(state.urban.industry.receipts[0].residentId, driver.id)
  assert.equal(deliverIndustry({ state }, driver), false)

  town.command('era-begin', 60)
  while (state.era.done < 60) town.command('era-step', 30)
  town.command('era-end')
  const { moved, produced, research } = state.urban.industry
  for (const item of ['essentials', 'parts', 'circuits', 'vehicles', 'medkits', 'refuse', 'scrap']) assert(moved[item] > 0, item)
  assert(produced.vehicle_factory.vehicles > 0 && Number.isInteger(produced.vehicle_factory.vehicles))
  assert(research > 0)
})
