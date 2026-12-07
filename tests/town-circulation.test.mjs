import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'
import { runFiberProduction } from '../src/food-chain.js'
import { buyHouseholdGood, claimIndustry, deliverIndustry, industryStock, loadIndustry, runIndustry } from '../src/urban-industry.js'
import { circulationTotal, continuityReserve } from '../src/town-finance.js'
import { closeLandUseDay, fileNuisanceComplaint, logSiteActivity, nightWorkRestricted, nuisanceComplaint, zoningCheck } from '../src/town-land-use.js'
import { runProduction } from '../src/town-economy.js'
import { refreshPlanning } from '../src/town-systems.js'
import { DAY_MINUTES } from '../src/demographic-rates.js'

const put = (person, id) => Object.assign(person, { location: id, mode: 'idle', ...places[id].entrance })
const employee = (state, place) => state.residents.find(person => person.kind === 'worker' && person.work === place)
const contextFor = state => ({ state, record() {} })

test('local fiber needs named production and freight before a guardian can buy finished clothes', () => {
  const { state } = createSimulation()
  const { industry, finance } = state.urban
  const { stock } = industry
  const context = contextFor(state)
  const opening = circulationTotal(state)
  const courier = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  industry.claims = {}
  state.urban.food.claims = {}
  const transfer = (item, from, to) => {
    assert(claimIndustry(state, courier, { industryRoute: `${item}:${from}:${to}` }))
    put(courier, from)
    assert(loadIndustry(state, courier))
    assert.equal(deliverIndustry(context, courier), false)
    put(courier, to)
    assert(deliverIndustry(context, courier))
    assert.equal(industry.deliveryRecords[`${item}:${from}:${to}`].residentId, courier.id)
  }

  Object.assign(stock.spinning_mill, { flax: 0, wool: 0, reclaimed_fiber: 0, yarn: 0 })
  Object.assign(stock.weaving_mill, { yarn: 0, fabric: 0 })
  Object.assign(stock.garment_factory, { fabric: 0, clothing: 0 })
  stock.freight_hub.clothing = 0
  stock.market.clothing = 0
  runIndustry(state, employee(state, 'spinning_mill'), 110, 515)
  assert.equal(industryStock(state, 'spinning_mill', 'yarn'), 0)
  runFiberProduction(state, employee(state, 'flax_farm'), 140)
  transfer('flax', 'flax_farm', 'spinning_mill')
  runIndustry(state, employee(state, 'spinning_mill'), 190, 515)
  transfer('yarn', 'spinning_mill', 'weaving_mill')
  runIndustry(state, employee(state, 'weaving_mill'), 140, 515)
  transfer('fabric', 'weaving_mill', 'garment_factory')
  runIndustry(state, employee(state, 'garment_factory'), 160, 515)
  transfer('clothing', 'garment_factory', 'freight_hub')
  transfer('clothing', 'freight_hub', 'market')

  const buyer = state.residents.find(person => person.age >= 18 && person.children.length && person.career.savings >= 4)
  const child = state.residents.find(person => person.id === buyer.children[0])
  child.provisions.clothing = 0.09
  const before = buyer.career.savings
  const shelf = industryStock(state, 'market', 'clothing')
  put(buyer, 'market')
  const bought = buyHouseholdGood(state, buyer, 'market', 'clothing', child)
  assert(bought > 0.8)
  assert.equal(child.provisions.clothing, 1)
  assert(buyer.career.savings < before)
  assert.equal(industryStock(state, 'market', 'clothing'), shelf - bought)
  assert(industryStock(state, 'market', 'textiles') > 0)
  assert(industry.recentProduction['garment_factory:clothing'].inputs.fabric > 0)
  assert.equal(finance.ledger.lastByKind['居民购买'].recipientId, child.id)
  assert.equal(finance.ledger.lastByKind['居民购买'].residentId, buyer.id)
  assert.equal(circulationTotal(state), opening)
})

test('appropriate sites pass planning and named residents can trigger restrictions and funded mitigation', () => {
  const { state } = createSimulation()
  assert.equal(zoningCheck(state, 'plaza', 'factory').allowed, false)
  assert.equal(zoningCheck(state, 'plaza', 'wind').allowed, false)
  assert.equal(zoningCheck(state, 'workshop_east', 'factory').allowed, true)
  assert.equal(zoningCheck(state, 'wind_ridge', 'wind').allowed, true)
  assert.equal(zoningCheck(state, 'waterworks', 'water').allowed, true)
  assert.equal(zoningCheck(state, 'hydro_river', 'hydro').allowed, true)
  runProduction(state, employee(state, 'wind_ridge'), 70, 180, {})
  assert(state.urban.infrastructure.grid.meters.wind_ridge.total > 0)

  for (let day = 0; day < 5; day++) {
    state.time += DAY_MINUTES
    logSiteActivity(state, 'quarry_west', 1600, Math.floor(state.time / DAY_MINUTES) * DAY_MINUTES + 1270)
    closeLandUseDay(state)
  }
  const affected = state.residents.filter(person => nuisanceComplaint(state, person)?.source === 'quarry_west').slice(0, 4)
  assert.equal(affected.length, 4)
  put(affected[0], affected[0].home)
  assert.equal(fileNuisanceComplaint(contextFor(state), affected[0]), false)
  for (const person of affected) {
    put(person, 'townhall')
    assert(fileNuisanceComplaint(contextFor(state), person))
  }
  assert.deepEqual(state.urban.landUse.petitions[0].residents.map(person => person.residentId), affected.map(person => person.id))
  assert(nightWorkRestricted(state, 'quarry_west', Math.floor(state.time / DAY_MINUTES) * DAY_MINUTES + 1210))
  refreshPlanning(state)
  assert(state.urban.planning.proposals.some(plan => plan.place === 'quarry_west' && plan.landMitigation && plan.funds > 0))
})

test('critical packaging draws municipal funds only when a driver signs the delivery', () => {
  const { state } = createSimulation()
  const { urban } = state
  const { industry, finance } = urban
  const driver = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  industry.claims = {}
  urban.food.claims = {}
  finance.ledger.accounts.food = 0
  finance.ledger.debt.food = 105
  urban.budget = continuityReserve + 300
  industry.stock.food_processor.essentials = 0
  industry.stock.daily_factory.essentials = 9
  const opening = circulationTotal(state)
  const budget = urban.budget
  const route = 'essentials:daily_factory:food_processor'
  assert(claimIndustry(state, driver, { industryRoute: route }))
  put(driver, 'daily_factory')
  assert(loadIndustry(state, driver))
  assert.equal(deliverIndustry(contextFor(state), driver), false)
  assert.equal(urban.budget, budget)
  put(driver, 'food_processor')
  assert(deliverIndustry(contextFor(state), driver))
  assert.equal(industryStock(state, 'food_processor', 'essentials'), 4)
  assert.equal(industry.deliveryRecords[route].publicPurchase, true)
  assert.equal(finance.ledger.lastByKind['保供物料采购'].fromAccount, 'treasury')
  assert(urban.budget < budget)
  assert.equal(circulationTotal(state), opening)
})

test('a farm with worn equipment can receive funded spare parts without a speculative loan at dispatch', () => {
  const { state } = createSimulation()
  const { urban } = state
  const { industry, finance } = urban
  const driver = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  industry.claims = {}
  urban.food.claims = {}
  finance.ledger.accounts.food = 0
  finance.ledger.debt.food = 105
  urban.assets.farm_north.condition = 39
  industry.stock.farm_north.parts = 0
  industry.stock.machine_works.parts = 6
  const route = 'parts:machine_works:farm_north'
  urban.budget = continuityReserve
  assert.equal(claimIndustry(state, driver, { industryRoute: route }), null)
  urban.budget += 50
  const funds = urban.budget
  const opening = circulationTotal(state)
  assert(claimIndustry(state, driver, { industryRoute: route }))
  assert.equal(urban.budget, funds)
  assert.equal(finance.ledger.debt.food, 105)
  put(driver, 'machine_works')
  assert(loadIndustry(state, driver))
  put(driver, 'farm_north')
  assert(deliverIndustry(contextFor(state), driver))
  assert.equal(industry.deliveryRecords[route].publicPurchase, true)
  assert.equal(finance.ledger.lastByKind['保供物料采购'].place, 'farm_north')
  assert(urban.budget < funds)
  assert.equal(circulationTotal(state), opening)

  const worker = employee(state, 'farm_north')
  const delivered = industryStock(state, 'farm_north', 'parts')
  runProduction(state, worker, 90, 720, {})
  assert(urban.assets.farm_north.condition > 39)
  assert(industryStock(state, 'farm_north', 'parts') < delivered)
  assert.equal(urban.economy.lastMaintenance.farm_north.residentId, worker.id)
})
