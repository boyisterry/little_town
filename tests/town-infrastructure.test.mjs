import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { places, riverEast, routeBetween } from '../src/world-data.js'
import { availableUtility, drawUtility, refillNetwork, substations, utilityConnection, utilityFault, utilityStatus } from '../src/utility-network.js'
import { harborClosure, runHarborShift, submitImportManifest } from '../src/harbor.js'
import { outsideOpening } from '../src/port-data.js'
import { buyHouseholdGood, claimIndustry, deliverIndustry, industryStock, loadIndustry, runIndustry } from '../src/urban-industry.js'
import { buyFood, claimFoodDelivery, deliverFood, loadFood, mealContents, pantryAmount, putFoodAway } from '../src/food-chain.js'
import { circulationTotal } from '../src/town-finance.js'
import { runServerShift } from '../src/digital-services.js'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'

const put = (person, id) => Object.assign(person, { location: id, mode: 'idle', ...places[id].entrance })
const worker = (state, place, match = /./) => state.residents.find(person => person.kind === 'worker' && person.work === place && match.test(person.role))

test('a storm, missing inspector and a failed sample all keep imports outside the town stock', () => {
  const town = createSimulation()
  const { state } = town
  const { harbor, finance, industry } = state.urban
  const inspector = worker(state, 'songxi_port', /海关/)
  const loader = worker(state, 'songxi_port', /装卸/)
  const idealDockTime = time => Math.ceil(time / DAY) * DAY + 600
  put(inspector, 'songxi_port')
  put(loader, 'songxi_port')
  assert.equal(submitImportManifest(state, 'grain', 8), false)
  assert.equal(harbor.refused, 1)
  assert.equal(harbor.order, null)
  assert(submitImportManifest(state, 'crude_oil', 8, state.time, 0.67))
  state.time = idealDockTime(harbor.order.eta)
  town.command('weather', 'storm')
  assert.equal(harborClosure(state), '恶劣天气停航')
  runHarborShift(state, inspector, 80)
  runHarborShift(state, loader, 80)
  assert.equal(harbor.order.phase, '外河口候泊')
  const initialCash = circulationTotal(state)
  town.command('weather', 'clear')
  runHarborShift(state, loader, 80)
  assert.equal(harbor.order.phase, '靠泊待验')
  assert.equal(industryStock(state, 'songxi_port', 'crude_oil'), 0)
  runHarborShift(state, inspector, 80)
  assert.equal(harbor.refused, 2)
  assert.equal(harbor.recent[0].completed, false)
  assert.equal(finance.ledger.totals['港口进口付款'], undefined)

  assert(submitImportManifest(state, 'crude_oil', 8))
  state.time = idealDockTime(harbor.order.eta)
  refillNetwork(state, 60)
  put(inspector, inspector.home)
  runHarborShift(state, inspector, 30)
  assert.equal(harbor.order.inspector, undefined)
  put(inspector, 'songxi_port')
  runHarborShift(state, inspector, 30)
  assert.equal(industryStock(state, 'songxi_port', 'crude_oil'), 0)
  const id = harbor.order.id
  runHarborShift(state, loader, 30)
  assert.equal(harbor.recent[0].phase, '放行入仓')
  assert.equal(harbor.recent[0].inspector, inspector.name)
  assert.equal(harbor.recent[0].signedBy, loader.name)
  assert.equal(finance.ledger.lastByKind['港口进口付款'].manifestId, id)
  assert(finance.ledger.lastByKind['港口关税'].paid > 0)
  assert.equal(industryStock(state, 'polymer_works', 'crude_oil'), 0)

  const driver = worker(state, 'freight_hub', /货运司机/)
  industry.claims = {}
  state.urban.food.claims = {}
  const route = 'crude_oil:songxi_port:polymer_works'
  assert(claimIndustry(state, driver, { industryRoute: route }))
  put(driver, 'songxi_port')
  assert(loadIndustry(state, driver))
  assert.equal(deliverIndustry({ state }, driver), false)
  put(driver, 'polymer_works')
  assert(deliverIndustry({ state }, driver))
  assert(industry.deliveryRecords[route].batches.includes(id))
  assert(industryStock(state, 'polymer_works', 'crude_oil') > 0)
  const operator = worker(state, 'polymer_works')
  state.urban.assets.polymer_works.condition = 24
  runIndustry(state, operator, 65, 600)
  assert.equal(industryStock(state, 'polymer_works', 'polymer'), 0)
  assert(state.urban.quality.quarantine.polymer_works.polymer > 0)
  state.urban.assets.polymer_works.condition = 88
  runIndustry(state, operator, 65, 600)
  assert(industryStock(state, 'polymer_works', 'polymer') > 0)
  assert(state.urban.quality.latest['production:polymer_works:polymer:true'].batches.includes(id))
  assert.equal(circulationTotal(state), initialCash)
})

test('ordinary simulated shifts bring two named workers to the quay and release the first shipment', () => {
  const town = createSimulation()
  const port = town.state.urban.harbor
  for (let step = 0; step < 12 && !port.recent.some(row => row.completed); step++) town.command('advance', 180)
  const receipt = port.recent.find(row => row.completed)
  assert(receipt)
  assert.equal(receipt.direction, 'import')
  assert.notEqual(receipt.inspector, receipt.signedBy)
  assert(town.state.residents.some(person => person.name === receipt.inspector && person.work === 'songxi_port'))
  assert(town.state.residents.some(person => person.name === receipt.signedBy && person.work === 'songxi_port'))
  assert(port.imported[receipt.item] > 0)
})

test('server loads switch to a second transformer and finite UPS, and inadequate cooling halts jobs', () => {
  const { state } = createSimulation()
  const id = 'server_room'
  const primary = substations.substation_east.id
  const backup = substations.substation_south.id
  assert(utilityConnection('power', id).lineIds.includes(primary))
  assert.equal(utilityFault(state, 'power', 'industry', primary).place.id, 'substation_east')
  assert.equal(utilityStatus(state, 'power', id), 'backup')
  assert(drawUtility(state, 'power', id, 1) > 0)
  assert(state.urban.network.lines[backup].flow > 0)
  utilityFault(state, 'power', 'industry', backup)
  assert.equal(utilityStatus(state, 'power', id), 'island')
  const cell = state.urban.infrastructure.grid.backups[id]
  const stored = cell.stock
  assert(drawUtility(state, 'power', id, 1) > 0)
  assert(cell.stock < stored)
  cell.stock = 0
  assert.equal(availableUtility(state, 'power', id), 0)
  state.urban.network.lines[primary].fault = false
  refillNetwork(state, 100)

  const tech = worker(state, id)
  put(tech, id)
  const water = utilityConnection('water', id).lineIds.at(-1)
  utilityFault(state, 'water', 'industry', water)
  state.urban.digital.temperature = 37.8
  runServerShift(state, tech, 90, state.time)
  assert.equal(state.urban.digital.last.water, 0)
  assert.equal(state.urban.digital.compute, 0)
  state.urban.network.lines[water].fault = false
  refillNetwork(state, 500)
  runServerShift(state, tech, 400, state.time)
  assert(state.urban.digital.compute > 0)
  assert(state.urban.digital.last.water > 0)
  assert.equal(state.urban.digital.last.residentId, tech.id)
})

test('a resident buys fresh food, carries it home and uses home water and electricity to cook', () => {
  const town = createSimulation()
  const { state } = town
  const person = town.resident('bo')
  person.provisions.pantry = []
  const market = 'market_north'
  put(person, market)
  const cash = person.career.savings
  const bought = buyFood(state, person, market)
  assert(bought > 0)
  assert.equal(person.provisions.lastPurchase.place, market)
  assert(person.provisions.lastPurchase.checkId)
  assert(person.career.savings < cash)
  assert.equal(putFoodAway(state, person), 0)
  put(person, person.home)
  assert.equal(putFoodAway(state, person), bought)
  const power = state.urban.economy.stock.power
  const cooked = mealContents(state, person, person, person.home, 0.55)
  assert(cooked > 0)
  assert(pantryAmount(person, state.time) < bought && state.urban.economy.stock.power < power)
  assert.equal(state.urban.food.homeCooked, cooked)
  assert.equal(state.urban.food.marketBaskets, 1)
  assert.equal(state.urban.food.dineOut, 0)
})

test('fresh food can reach a market on consignment and the grower and carrier are paid from the sale', () => {
  const town = createSimulation()
  const { state } = town
  const { food, finance } = state.urban
  const driver = worker(state, 'food_depot', /货运司机/)
  const market = 'market_north'
  food.sites[market].batches = []
  food.claims = {}
  finance.ledger.accounts.shops = 0
  finance.ledger.debt.shops = 105
  const opening = circulationTotal(state)
  assert(claimFoodDelivery(state, driver, { destination: 'food_depot', foodTo: market }))
  put(driver, 'food_depot')
  assert(loadFood(state, driver))
  assert.equal(deliverFood({ state, record() {} }, driver), false)
  put(driver, market)
  assert(deliverFood({ state, record() {} }, driver))
  assert.equal(finance.ledger.accounts.shops, 0)
  assert.equal(finance.ledger.lastByKind['食品代销签收'].residentId, driver.id)
  const shopper = town.resident('bo')
  put(shopper, market)
  assert(buyFood(state, shopper, market) > 0)
  assert(finance.ledger.lastByKind['食品代销回款'].paid > 0)
  assert(finance.ledger.lastByKind['冷链配送分账'].paid > 0)
  assert(finance.ledger.accounts.shops > 0)
  assert.equal(circulationTotal(state), opening)
})

test('farm inventory reaches the food warehouse even when the carrier cannot prepay for it', () => {
  const town = createSimulation()
  const { state } = town
  const { food, finance } = state.urban
  const driver = worker(state, 'food_depot', /货运司机/)
  food.sites.food_depot.batches = []
  food.claims = {}
  finance.ledger.accounts.freight = 0
  finance.ledger.debt.freight = 105
  const opening = circulationTotal(state)
  assert(claimFoodDelivery(state, driver, { destination: 'farm_north', foodTo: 'food_depot' }))
  put(driver, 'farm_north')
  assert(loadFood(state, driver))
  assert.equal(deliverFood({ state, record() {} }, driver), false)
  put(driver, 'food_depot')
  assert(deliverFood({ state, record() {} }, driver))
  assert(food.receipts[0].units > 0)
  assert.equal(finance.ledger.lastByKind['合作社内部划拨'].residentId, driver.id)
  assert.equal(finance.ledger.accounts.freight, 0)
  assert.equal(circulationTotal(state), opening)
})

test('essential household stock leaves the warehouse even when a store temporarily cannot prepay', () => {
  const town = createSimulation()
  const { state } = town
  const { industry, finance } = state.urban
  const driver = worker(state, 'freight_hub', /货运司机/)
  finance.ledger.accounts.shops = 0
  finance.ledger.debt.shops = 105
  industry.stock.market.essentials = 0
  industry.stock.freight_hub.essentials = 12
  industry.claims = {}
  state.urban.food.claims = {}
  const opening = circulationTotal(state)
  const route = 'essentials:freight_hub:market'
  assert(claimIndustry(state, driver, { industryRoute: route }))
  put(driver, 'freight_hub')
  assert(loadIndustry(state, driver))
  put(driver, 'market')
  assert(deliverIndustry({ state }, driver))
  assert.equal(industry.deliveryRecords[route].consigned, 12)
  assert.equal(finance.ledger.accounts.shops, 0)
  const buyer = town.resident('bo')
  buyer.provisions.essentials = 0
  put(buyer, 'market')
  assert.equal(buyHouseholdGood(state, buyer, 'market', 'essentials'), 1)
  assert(finance.ledger.lastByKind['日用品代销回款'].paid > 0)
  assert.equal(circulationTotal(state), opening)
})

test('old town saves gain the new facilities and preserve the municipal balance and residents', () => {
  const town = createSimulation()
  const snapshot = structuredClone(town.snapshot())
  snapshot.version = 9
  const saved = snapshot.world
  delete saved.urban.harbor
  delete saved.urban.digital
  delete saved.urban.quality
  for (const id of ['server_room', 'songxi_port', 'substation_east', 'substation_south']) delete saved.urban.assets[id]
  for (const bank of Object.values(substations)) delete saved.urban.network.lines[bank.id]
  delete saved.urban.finance.ledger.accounts.external
  saved.urban.finance.ledger.opening -= outsideOpening
  const restored = createSimulation(14573, snapshot)
  assert.equal(restored.state.urban.budget, saved.urban.budget)
  assert.equal(restored.state.residents.length, saved.residents.length)
  assert.equal(restored.state.urban.harbor.order, null)
  assert.equal(circulationTotal(restored.state), restored.state.urban.finance.ledger.opening)
  assert(restored.state.urban.network.lines[substations.substation_east.id])
  assert(places.songxi_port.x > riverEast(places.songxi_port.z))
  assert(routeBetween('songxi_port', 'polymer_works', 'car').distance > 10)
})
