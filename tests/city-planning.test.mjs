import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agriculturalLand, busRoute, cityPoint, districtAreas, districtAt, districts, openLand, places, planPoint, riverBridges,
  riverEast, riverWest, roadSegments, routeBetween } from '../src/world-data.js'
import { createSimulation } from '../src/simulation.js'
import { agriculturalHectares, districtPlan, mapAreaKm2 } from '../src/city-planning.js'
import { availableUtility, utilityConnection, utilityFault } from '../src/utility-network.js'
import { foodProducers, runFoodProduction } from '../src/food-chain.js'

test('city districts occupy connected land and ship through common roads', () => {
  assert.equal(Object.keys(districts).length, 21)
  assert(mapAreaKm2 > 6)
  assert(Object.values(places).filter(place => place.urbanExtension && place.beds).length > 170)
  for (const zone of Object.values(districts)) {
    assert.equal(districtAt(zone.x, zone.z), zone.id)
    assert(districtAreas.some(plot => plot.id === zone.id && plot.outline.length > 4))
  }
  assert(Object.values(places).every(place => districtAt(place.x, place.z) === place.district))
  assert(['woodland', 'quarry', 'park', 'reserved'].every(use => openLand.some(plot => plot.use === use)))
  assert(Object.values(agriculturalHectares).every(area => area > 55))
  const route = routeBetween('orchard_west', 'food_depot', 'car')
  assert(route.distance > 240)
  assert(route.points.length > 4)
  const bridge = riverBridges.map(z => roadSegments.find(road => road.axis === 'x' && road.from.z === z && road.from.x < riverWest(z) && road.to.x > riverEast(z)).id)
  assert(bridge.every(id => Number.isFinite(routeBetween('school', 'freight_hub', 'car', new Set([id])).distance)))
  assert.equal(routeBetween('school', 'freight_hub', 'car', new Set(bridge)).distance, Infinity)
  assert(!busRoute.available(new Set(bridge)))
  for (const [from, to] of [['south_east', 'harbor_stop'], ['harbor_stop', 'south_east'], ['east', 'north_vegetable_stop'], ['south_west', 'south_poultry_stop']]) {
    const trip = busRoute.trip(from, to, 525)
    assert(trip.arriveAt > trip.boardAt && trip.bus < busRoute.busCount)
    assert.equal(busRoute.positionAt(trip.boardAt + 0.0001, trip.bus).stopId, from)
  }
})

test('farmland produces through local labor, limited land and actual inputs and ships by road', () => {
  const town = createSimulation()
  const { state } = town
  const food = state.urban.food
  for (const [site, plot] of Object.entries(agriculturalLand)) {
    assert(plot.hectares > 9)
    assert(plot.outline.every(point => districtAt(point.x, point.z) === places[site].district))
    assert(utilityConnection('water', site, state) && utilityConnection('power', site, state))
    assert(Number.isFinite(town.routeDistance(site, 'market', 'car')) && town.routeDistance(site, 'market', 'car') > 650)
  }
  const grain = state.residents.find(person => person.work === 'north_granary_farm')
  const stockBefore = availableUtility(state, 'water', grain.work)
  const harvest = runFoodProduction(state, grain, 70)
  assert(harvest > 0 && availableUtility(state, 'water', grain.work) < stockBefore)
  assert(harvest <= foodProducers[grain.work].dailyYield)
  const dairy = state.residents.find(person => person.work === 'south_grazing_farm')
  food.sites[dairy.work].batches = []
  assert.equal(runFoodProduction(state, dairy, 70), 0)
  town.command('era-begin', 35)
  for (let day = 0; day < 35; day++) town.command('era-step', 1)
  for (const id of ['north_granary_farm', 'north_market_farm', 'north_fruit_farm']) {
    const receipt = food.sites[id].lastShipment
    assert(receipt?.driverId && receipt.meters > 590 && receipt.checkId, id)
  }
  const ranchReceipt = food.sites.south_grazing_farm.lastShipment
  assert.equal(ranchReceipt?.to, 'processing_south')
  assert(ranchReceipt.goods.dairy > 0)
})

test('the same saved residents and facilities move with the city layout', () => {
  const town = createSimulation()
  assert.equal(town.state.residents.length, 500)
  const saved = structuredClone(town.snapshot())
  const exterior = 'north_granary_farm'
  delete saved.world.urban.assets[exterior]
  delete saved.world.urban.food.sites[exterior]
  delete saved.world.urban.infrastructure.river.sewers.grainbelt
  const historic = saved.world.residents.find(person => person.home === 'south_residence')
  const point = places.south_residence.entrance
  Object.assign(historic, planPoint(point), { location: 'south_residence', destination: 'south_residence', mode: 'idle', trip: null, action: null })
  delete saved.world.layout
  saved.version = 16
  const city = createSimulation(14573, saved)
  const resident = city.resident(historic.id)
  assert.deepEqual({ x: resident.x, z: resident.z }, cityPoint(historic))
  assert.equal(city.state.time, town.state.time)
  assert.equal(city.state.urban.budget, town.state.urban.budget)
  assert.equal(city.population().total, town.population().total)
  assert(city.state.urban.assets[exterior].active && city.state.urban.food.sites[exterior])
  assert(city.state.urban.infrastructure.river.sewers.grainbelt.spare > 0)
  const port = districtPlan(city.state, 'port')
  assert(port.area > 4000 && port.inboundWorkers > 0 && port.people === 0)
  const outage = utilityFault(city.state, 'water', 'pastures')
  assert(outage.lots.includes('coldstore_south'))
  assert(outage.lots.every(id => places[id].district === 'pastures'))
})
