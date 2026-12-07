import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'
import { bagAmount, buyFood, claimFoodDelivery, closeDietDay, deliverFood, foodAmount, loadFood, mealContents, pantryAmount, putFoodAway } from '../src/food-chain.js'
import { availableUtility, drawUtility, networkDistricts, utilityStatus } from '../src/utility-network.js'
import { addRepairLabor, loadRepairPart, operational, resolveCompletedIncidents } from '../src/town-systems.js'

const put = (resident, place) => Object.assign(resident, { location: place, mode: 'idle', ...places[place].entrance })

test('harvest inventory moves only through verified load, delivery and resident purchase', () => {
  const town = createSimulation()
  const { state } = town
  const food = state.urban.food
  food.claims = {}
  const context = { state, record() {} }
  const driver = state.residents.find(person => person.work === 'food_depot' && !person.siteTask)
  const publicStock = state.urban.economy.stock.food
  const beforeFarm = foodAmount(state, 'farm_north')
  const beforeDepot = foodAmount(state, 'food_depot')
  assert(claimFoodDelivery(state, driver, { destination: 'farm_north', foodTo: 'food_depot' }))
  put(driver, 'townhall')
  assert.equal(loadFood(state, driver), null)
  put(driver, 'farm_north')
  const load = loadFood(state, driver).cargo.reduce((sum, item) => sum + item.units, 0)
  assert(load > 20)
  assert(Math.abs(foodAmount(state, 'farm_north') - (beforeFarm - load)) < 0.00001)
  assert.equal(foodAmount(state, 'food_depot'), beforeDepot)
  assert.equal(deliverFood(context, driver), false)
  put(driver, 'food_depot')
  assert(deliverFood(context, driver))
  assert.equal(deliverFood(context, driver), false)
  assert(Math.abs(foodAmount(state, 'food_depot') - beforeDepot - load) < 0.00001)
  assert.equal(state.urban.economy.stock.food, publicStock)

  const market = 'market_north'
  const beforeMarket = foodAmount(state, market)
  assert(claimFoodDelivery(state, driver, { destination: 'food_depot', foodTo: market }))
  assert(loadFood(state, driver).cargo.length)
  put(driver, market)
  assert(deliverFood(context, driver))
  assert(foodAmount(state, market) > beforeMarket)
  const resident = town.resident('jia')
  const beforePantry = pantryAmount(resident, state.time)
  const beforeMoney = resident.career.savings
  const retailer = foodAmount(state, market)
  put(resident, resident.home)
  assert.equal(buyFood(state, resident, market), 0)
  put(resident, market)
  const bought = buyFood(state, resident, market)
  assert(bought > 1)
  assert(resident.career.savings < beforeMoney)
  assert(Math.abs(foodAmount(state, market) - (retailer - bought)) < 0.00001)
  assert.equal(pantryAmount(resident, state.time), beforePantry)
  assert(Math.abs(bagAmount(resident, state.time) - bought) < 0.00001)
  assert.equal(putFoodAway(state, resident), 0)
  put(resident, resident.home)
  assert(putFoodAway(state, resident) > 0)
  assert(Math.abs(pantryAmount(resident, state.time) - (beforePantry + bought)) < 0.00001)
  assert.equal(resident.provisions.lastPurchase.place, market)
})

test('branch faults isolate served addresses, respect capacity and require actual repair', () => {
  const town = createSimulation()
  const { state } = town
  assert(networkDistricts(state, 'water').some(row => row.connected < row.total))
  const eastService = 'care_east'
  const office = 'townhall'
  assert.equal(utilityStatus(state, 'water', eastService), 'ok')
  assert.equal(utilityStatus(state, 'power', office), 'ok')
  const incident = town.command('incident', { type: 'pipe', district: 'east' })
  assert(incident.affectedLots.includes(eastService))
  assert(!incident.affectedLots.includes(office))
  assert.equal(availableUtility(state, 'water', eastService), 0)
  assert.equal(utilityStatus(state, 'power', eastService), 'ok')
  assert.equal(utilityStatus(state, 'water', office), 'ok')
  assert.equal(operational(state, eastService), false)
  const worker = state.residents.find(person => person.work === 'waterworks')
  const context = { state, record() {} }
  put(worker, 'waterworks')
  assert(loadRepairPart(context, worker, incident, 'waterworks'))
  worker.action = { effect: 'repair' }
  assert.equal(addRepairLabor(context, incident.id, worker, incident.goal), 0)
  Object.assign(worker, { x: incident.x, z: incident.z })
  assert.equal(addRepairLabor(context, incident.id, worker, incident.goal), incident.goal)
  resolveCompletedIncidents(context)
  assert.equal(state.urban.network.lines[incident.networkEdge].lastRepair.crew[0].id, worker.id)
  assert.equal(state.urban.network.lines[incident.networkEdge].lastRepair.supplied.source, 'waterworks')
  assert.equal(utilityStatus(state, 'water', eastService), 'ok')
  const source = state.urban.economy.stock.water
  const used = drawUtility(state, 'water', eastService, source * 2)
  assert(used > 0 && used < source)
  assert.equal(utilityStatus(state, 'water', eastService), 'limited')
  assert(availableUtility(state, 'water', 'waterworks') > 0)

  const power = town.command('incident', { type: 'power', edge: 'power-main-center' })
  assert(power.affectedDistricts.includes('north'))
  assert.equal(utilityStatus(state, 'power', office), 'backup')
  assert.equal(utilityStatus(state, 'power', 'waterworks'), 'ok')
})

test('residents consider reachable alternatives when local utilities go down', () => {
  const town = createSimulation()
  const { state } = town
  const outage = town.command('incident', { type: 'pipe', district: 'east' })
  town.command('incident', { type: 'power', district: 'east' })
  const affected = state.residents.filter(person => outage.affectedLots.includes(person.home) && person.age >= 18)
  assert(affected.length > 5)
  for (const person of affected) {
    person.provisions.water = 0
    person.provisions.thirst = 63
    if (!person.trip) person.activityUntil = state.time
  }
  let seenWater = false
  let seenPower = false
  for (let index = 0; index < 14; index++) {
    town.command('advance', 10)
    seenWater ||= affected.some(person => person.plan.facts?.some(([label, value]) => label === '住处供给' && value.includes('水 线路故障'))
      && person.plan.options.some(option => option.nodeId === 'utility-water' && !outage.affectedLots.includes(option.place)
        && option.facts.some(fact => fact.key === '取水点当前可用余量')))
    seenPower ||= affected.some(person => person.plan.options.some(option => option.nodeId === 'utility-power'
      && option.facts.some(fact => fact.key === '设施当前可用余量')))
  }
  assert(seenWater && seenPower)
  assert(affected.some(person => person.provisions.lastWater && !outage.affectedLots.includes(person.provisions.lastWater.place)))
})

test('balanced recent meals improve health and mood compared to equal portions of only grains', () => {
  const town = createSimulation()
  const { state } = town
  state.time += 4320
  const one = town.resident('jia')
  const two = town.resident('wen')
  const expires = state.time + 1440
  for (const person of [one, two]) {
    put(person, person.home)
    person.needs.health = 70
    person.mood.value = 57
  }
  one.provisions.pantry = ['grain', 'fruit', 'vegetable', 'legume'].map(group => ({ group, units: 0.35, expires }))
  two.provisions.pantry = [{ group: 'grain', units: 1.40, expires }]
  assert(Math.abs(mealContents(state, one, one, one.home, 1.2) - 1.2) < 0.00001)
  assert(Math.abs(mealContents(state, two, two, two.home, 1.2) - 1.2) < 0.00001)
  closeDietDay(one, state.time)
  closeDietDay(two, state.time)
  assert.equal(one.provisions.lastMeal.goods.length, 4)
  assert.equal(two.provisions.lastMeal.goods.length, 1)
  assert(one.provisions.dietScore > two.provisions.dietScore)
  assert(one.needs.health > two.needs.health)
  assert(one.mood.value > two.mood.value)
})

test('legacy pooled stock is spread across food stores without minting public food', () => {
  const town = createSimulation()
  const save = structuredClone(town.snapshot())
  save.version = 4
  delete save.world.urban.food
  delete save.world.urban.network
  for (const person of save.world.residents) delete person.provisions
  const restored = createSimulation(14573, save)
  const { state } = restored
  assert.equal(state.residents.length, 500)
  const restoredStock = Object.keys(state.urban.food.sites).reduce((sum, id) => sum + foodAmount(state, id), 0)
  assert(Math.abs(restoredStock - save.world.urban.economy.stock.food) < 0.00001)
  assert.equal(utilityStatus(state, 'power', 'townhall'), 'ok')
})
