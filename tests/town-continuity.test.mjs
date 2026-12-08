import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY_MINUTES as DAY, YEAR_DAYS, INITIAL_POPULATION, RETIREMENT_AGE } from '../src/demographic-rates.js'
import { createSimulation } from '../src/simulation.js'
import { marketPostings } from '../src/career-market.js'
import { foodAmount, runDailyFoodFreight, runFoodProduction } from '../src/food-chain.js'
import { circulationTotal, continuityReserve, workingCapitalPolicy } from '../src/town-finance.js'
import { claimIndustry, deliverIndustry, industryStock, loadIndustry } from '../src/urban-industry.js'
import { planningOffers, refreshPlanning, repairSupply } from '../src/town-systems.js'
import { availableUtility } from '../src/utility-network.js'
import { places } from '../src/world-data.js'

const at = (person, id) => Object.assign(person, { location: id, mode: 'idle', ...places[id].entrance })

test('a verified continuity invoice can draw a capped treasury working-capital loan after the mutual line is exhausted', () => {
  const { state } = createSimulation()
  const { urban } = state
  const ledger = urban.finance.ledger
  const worker = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  urban.industry.claims = {}
  urban.food.claims = {}
  ledger.accounts.materials = 0
  ledger.debt.materials = workingCapitalPolicy.mutualLimit
  urban.industry.stock.quarry_west.ore = 12
  urban.industry.stock.workshop_east.ore = 0
  const route = 'ore:quarry_west:workshop_east'
  urban.budget = continuityReserve
  assert.equal(claimIndustry(state, worker, { industryRoute: route }), null)
  urban.budget += 70
  const balance = urban.budget
  const total = circulationTotal(state)
  assert(claimIndustry(state, worker, { industryRoute: route }))
  at(worker, 'quarry_west')
  assert(loadIndustry(state, worker))
  assert.equal(urban.budget, balance)
  assert.equal(ledger.guarantees.materials, undefined)
  assert.equal(deliverIndustry({ state }, worker), false)
  at(worker, 'workshop_east')
  assert(deliverIndustry({ state }, worker))
  assert(ledger.guarantees.materials > 0)
  assert.equal(ledger.lastByKind['保供周转借款'].fromAccount, 'treasury')
  assert.equal(ledger.lastByKind['保供周转借款'].place, 'workshop_east')
  assert(industryStock(state, 'workshop_east', 'ore') > 0)
  assert(urban.budget < balance && urban.budget >= continuityReserve)
  assert.equal(circulationTotal(state), total)
})

test('technicians can pick up locally produced parts and restart water and power when the designated depots are below one kit', () => {
  const town = createSimulation()
  const { state } = town
  const { urban } = state
  const balance = circulationTotal(state)
  for (const id of ['waterworks', 'construction', 'battery_hub', 'substation_east', 'substation_south']) {
    Object.assign(urban.industry.stock[id], { pipes: 0.6, fixtures: 0.6 })
  }
  Object.assign(urban.industry.stock.workshop_east, { pipes: 4, fixtures: 4 })
  const lossOfWater = town.command('incident', { type: 'pipe', edge: 'water-main-north' })
  const lossOfPower = town.command('incident', { type: 'power', edge: 'power-generator-solar_west' })
  assert(lossOfWater && lossOfPower)
  assert.equal(repairSupply(state, lossOfWater).source, 'workshop_east')
  assert.equal(repairSupply(state, lossOfPower).source, 'workshop_east')
  urban.economy.stock.power = urban.economy.stock.water = 0
  for (const backup of Object.values(urban.infrastructure.grid.backups)) backup.stock = 0
  urban.weather.until = state.time + 6 * DAY
  assert(town.command('era-begin', 5))
  town.command('era-step', 5)
  for (const incident of [lossOfWater, lossOfPower]) {
    const report = urban.archive.find(item => item.id === incident.id)
    assert(report?.partProof?.source === 'workshop_east')
    assert(Object.keys(report.laborBy).length > 0)
    assert.equal(urban.network.lines[incident.networkEdge].fault, false)
  }
  assert(urban.economy.produced.power > 0 && urban.economy.produced.water > 0)
  assert(availableUtility(state, 'water', 'north_school') > 0)
  assert(availableUtility(state, 'power', 'north_school') > 0)
  assert.equal(circulationTotal(state), balance)
})

test('only local births add to the opening population through long-term simulation and reload', () => {
  const town = createSimulation()
  const foundingIds = new Set(town.state.residents.map(person => person.id))
  const parent = town.state.residents.find(person => person.sex === '女' && person.age >= 20 && person.age < 40 && person.partnerId)
  parent.pregnancy = { dueDay: 1, partnerId: parent.partnerId }
  assert(town.command('era-begin', 126))
  for (let i = 0; i < 3; i++) town.command('era-step', 42)
  town.command('era-end')
  const restored = createSimulation(14573, town.snapshot())
  const report = restored.population()
  assert(report.births > 0)
  assert.equal(report.arrivals, 0)
  assert.equal(report.total, INITIAL_POPULATION + report.births - report.deaths)
  assert.equal(report.naturalChange, report.births - report.deaths)
  assert(restored.state.residents.filter(person => !foundingIds.has(person.id))
    .every(person => person.development.origin === 'birth' && person.age === 0))
})

test('legacy arrival totals remain historical when a version-14 town advances', () => {
  const town = createSimulation()
  const snapshot = structuredClone(town.snapshot())
  snapshot.version = 14
  snapshot.world.demography.arrivals = 1
  snapshot.world.demography.deaths = 1
  snapshot.world.urban.populationPolicy = { days: [], gap: 0, recovery: true, admitted: 1, blocked: 0, reviewed: { day: 0 } }
  const restored = createSimulation(14573, snapshot)
  assert.equal(restored.state.residents.length, town.state.residents.length)
  assert.equal(restored.state.urban.populationPolicy.admitted, undefined)
  assert(restored.command('era-begin', 18))
  restored.command('era-step', 18)
  assert.equal(restored.population().arrivals, 1)
})

test('feed, maintenance parts and actual drivers have staffing priority when the local chain lacks them', () => {
  const { state } = createSimulation()
  for (const person of state.residents) {
    if (person.work === 'freight_hub') person.role = '货运调度员'
    if (['feed_mill', 'machine_works'].includes(person.work)) Object.assign(person, { work: null, kind: 'adult' })
  }
  const postings = marketPostings(state)
  const driver = postings.find(row => row.place === 'freight_hub' && /货运司机/.test(row.role))
  assert(driver?.priority >= 1.7 && driver.hours > 0)
  assert(postings.some(row => row.place === 'feed_mill' && row.priority > 1))
  assert(postings.some(row => row.place === 'machine_works' && row.priority > 1))
})

test('food dispatch uses a reachable shipment within the current driver shift and records the new position', () => {
  const town = createSimulation()
  const { state } = town
  assert(town.command('era-begin', 1))
  const driver = state.residents.find(person => person.work === 'food_depot' && /货运司机/.test(person.role))
  const destination = 'market'
  state.urban.food.sites[destination].batches = []
  const budgets = new Map([[driver.id, 97]])
  const positions = new Map([[driver.id, 'food_depot']])
  const distance = (from, to) => from === 'food_depot' && to === destination ? 24 : from === to ? 0 : Infinity
  runDailyFoodFreight({ state }, [driver], budgets, distance, 515, 1, positions)
  const arrival = state.urban.food.receipts[0]
  assert.equal(arrival?.from, 'food_depot')
  assert.equal(arrival.to, destination)
  assert.equal(arrival.driverId, driver.id)
  assert.equal(positions.get(driver.id), destination)
  assert(foodAmount(state, destination) > 0 && budgets.get(driver.id) < 97)
})

test('a licensed warehouse driver can cover a vital shipment while the industrial crew is short', () => {
  const town = createSimulation()
  assert(town.command('era-begin', 1))
  const { state } = town
  const { urban } = state
  const driver = state.residents.find(person => person.work === 'food_depot' && /货运司机/.test(person.role))
  urban.industry.stock.machine_works.parts = 10
  urban.industry.stock.workshop_east.parts = 0
  const option = { industryRoute: 'parts:machine_works:workshop_east' }
  assert.equal(claimIndustry(state, driver, option), null)
  for (const person of state.residents) {
    if (['freight_hub', 'medical_store'].includes(person.work)) person.role = '货运调度员'
  }
  const balance = circulationTotal(state)
  assert(claimIndustry(state, driver, option)?.reserve)
  at(driver, 'machine_works')
  assert(loadIndustry(state, driver))
  at(driver, 'workshop_east')
  assert(deliverIndustry({ state }, driver))
  const arrival = urban.industry.receipts[0]
  assert(arrival.reserve && arrival.residentId === driver.id && arrival.amount > 0)
  assert.equal(claimIndustry(state, driver, option), null)
  assert.equal(circulationTotal(state), balance)
})

test('a food shortage redirects a verified farm lot and finite working capital to a staffed market', () => {
  const town = createSimulation()
  assert(town.command('era-begin', 1))
  const { state } = town
  const { urban } = state
  const ledger = urban.finance.ledger
  const from = 'farm_north'
  const to = 'market_north'
  const farmer = state.residents.find(person => person.work === from)
  const driver = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  urban.food.sites[from].batches = []
  urban.food.sites[to].batches = []
  urban.food.shortageDays = 3
  assert(runFoodProduction(state, farmer, 120) > 25)
  const stock = foodAmount(state, from)
  urban.budget += continuityReserve
  ledger.accounts.shops = 0
  ledger.debt.shops = workingCapitalPolicy.mutualLimit
  const total = circulationTotal(state)
  const budgets = new Map([[driver.id, 180]])
  const positions = new Map([[driver.id, from]])
  const distance = (a, b) => a === b ? 0 : a === from && b === to ? 30 : Infinity

  runDailyFoodFreight({ state }, [driver], budgets, distance, 725, 1, positions, new Set())
  assert.equal(foodAmount(state, from), stock)
  assert.equal(ledger.guarantees.shops, undefined)

  runDailyFoodFreight({ state }, [driver], budgets, distance, 725, 1, positions, new Set([to]))
  const receipt = urban.food.receipts[0]
  assert.equal(receipt.from, from)
  assert.equal(receipt.to, to)
  assert.equal(receipt.driverId, driver.id)
  assert(receipt.checkId && receipt.goods.grain > 0)
  assert.equal(foodAmount(state, to), receipt.units)
  assert.equal(urban.food.directToMarket, receipt.units)
  assert(ledger.guarantees.shops > 0 && ledger.guarantees.shops <= workingCapitalPolicy.dailyGuarantee)
  assert.equal(ledger.lastByKind['保供周转借款'].place, to)
  assert.equal(circulationTotal(state), total)
})

test('an employee and an owner leave paid work on the sixtieth birthday and keep property records', () => {
  const town = createSimulation()
  const { state } = town
  const [employee, owner] = state.residents.filter(person => person.kind === 'worker').slice(0, 2)
  const shop = owner.work
  state.urban.assets[shop].ownerId = owner.id
  owner.kind = 'owner'
  for (const person of [employee, owner]) {
    person.age = RETIREMENT_AGE - 1
    person.birthDay = 1 - RETIREMENT_AGE * YEAR_DAYS
  }
  const total = circulationTotal(state)
  assert(town.command('era-begin', 1))
  town.command('era-step', 1)
  for (const person of [employee, owner]) {
    assert.equal(person.age, RETIREMENT_AGE)
    assert.equal(person.kind, 'retired')
    assert.equal(person.work, null)
    assert.equal(person.career.lastPay, undefined)
    assert(person.career.history.some(row => row.type === '到龄退休'))
  }
  assert.equal(state.urban.assets[shop].ownerId, owner.id)
  assert.equal(circulationTotal(state), total)
})

test('a flexible factory shift preserves feasible on-site minutes after a long commute', () => {
  const town = createSimulation()
  const worker = town.resident('r244')
  assert.equal(worker.work, 'garment_factory')
  worker.career.flexible = true
  assert(town.command('era-begin', 3))
  town.command('era-step', 3)
  assert(worker.career.tenureDays > 0)
  assert.equal(worker.career.lastPay.place, 'garment_factory')
  assert(worker.career.lastPay.minutes >= 48)
})

test('a planner can survey a reachable project after the first three proposals are beyond their shift', () => {
  const town = createSimulation()
  const { state } = town
  const planner = town.resident('chun')
  const proposals = ['home01', 'home02', 'home03', 'home04']
  state.urban.planning.proposals = proposals.map(place => ({ place, kind: 'home-repair', score: 60 }))
  assert.equal(planningOffers(state, planner).length, 3)
  assert.equal(planningOffers(state, planner, place => place === planner.home)[0]?.destination, planner.home)
})

test('residential repairs use surveyed plans and delivered materials to restore existing housing capacity', () => {
  const town = createSimulation()
  const { state } = town
  const balance = circulationTotal(state)
  const site = 'south_residence'
  for (const [id, asset] of Object.entries(state.urban.assets)) {
    if (asset.active && places[id].beds) asset.condition = 75
  }
  const housing = state.urban.assets[site]
  const capacity = housing.capacity
  housing.condition = 22
  refreshPlanning(state)
  assert(state.urban.planning.proposals.some(plan => plan.place === site && plan.kind === 'home-repair'))
  assert(town.command('era-begin', 168))
  for (let i = 0; i < 4; i++) town.command('era-step', 42)
  const repair = state.urban.projects.find(project => project.place === site && project.kind === 'home-repair')
  assert.equal(repair?.status, 'complete')
  assert(repair.planning.survey.residentId && repair.planning.approval.residentId)
  assert(Object.keys(repair.work.contributors).length > 0)
  for (const material of ['timber', 'concrete', 'pipes', 'fixtures']) {
    assert(repair.work.receipts.some(row => row.type === 'delivery' && row.material === material && row.residentId && row.checkId))
  }
  assert(housing.condition >= 60)
  assert.equal(housing.capacity, capacity)
  assert.equal(circulationTotal(state), balance)
})
