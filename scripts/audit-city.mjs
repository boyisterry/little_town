import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { DAY_MINUTES as DAY, INITIAL_POPULATION, RETIREMENT_AGE, YEAR_DAYS } from '../src/demographic-rates.js'
import { agriculturalLand, busRoute, districtAt, districts, openLand, places, riverBridges, riverEast, riverWest, roadSegments, routeBetween } from '../src/world-data.js'
import { agriculturalHectares, mapAreaKm2 } from '../src/city-planning.js'
import { circulationTotal } from '../src/town-finance.js'
import { foodDemand, foodTypes } from '../src/food-chain.js'
import { networkDistricts, utilityConnection } from '../src/utility-network.js'
import { zoningCheck } from '../src/town-land-use.js'
import { harborImports } from '../src/port-data.js'
import { resources } from '../src/town-materials.js'
import { goods, wastePoints } from '../src/urban-industry.js'
import { riverCapacity, siteBatteries } from '../src/urban-utilities.js'
import { watershedCapacity } from '../src/watershed.js'

const usage = 'Usage: node scripts/audit-city.mjs [seed] [years] (default: 14573 5)'
const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(usage)
  process.exit(0)
}
const seed = Number(args[0] ?? 14573)
const years = Number(args[1] ?? 5)
if (!Number.isInteger(seed) || !Number.isInteger(years) || years < 1 || years > 50) {
  console.error(`Seed must be an integer and years must be an integer from 1 to 50.\n${usage}`)
  process.exit(2)
}
const city = createSimulation(seed)
const { state } = city
const { urban } = state
const opening = circulationTotal(state)
const firstMinute = state.time
const days = years * YEAR_DAYS
const errors = {}
const checks = new Set()
const observations = {}
const sum = values => values.reduce((total, value) => total + value, 0)
const round = value => Math.round(value * 100) / 100
const samples = Object.fromEntries(['mealsBelow84', 'wageArrears', 'noWater', 'noPower', 'noWaterHeadroom', 'noPowerHeadroom'].map(key => [key, 0]))
const workforce = Object.fromEntries(['fire_station', 'hospital', 'lab_central', 'nursery_north', 'waterworks', 'food_depot',
  'garment_factory', 'tech_factory', 'songxi_port', 'server_room', 'waste_sort', ...Object.keys(agriculturalLand)].map(id => [id, 0]))
const annual = []
const repaired = {}
const service = Object.fromEntries(['water', 'power'].map(kind => [kind, { residentDays: 0, lowSupplyResidentDays: 0, below90: 0, byDistrict: {} }]))
const farmOutput = id => sum(Object.values(urban.food.sites[id].totalOutput))
let previousFarms = Object.fromEntries(Object.keys(agriculturalLand).map(id => [id, 0]))
let previousTotals = {}
let projects = 0
let food = 0
let meals = 0
let previousDemand = 0
let previousMeals = 0
let lowest = 1
let worstMealDay = null
let latestProof = 0
let peakWageArrears = 0

function check(label, passed, day, details = {}) {
  checks.add(label)
  observations[label] = (observations[label] ?? 0) + 1
  if (passed) return
  const issue = errors[label] ??= { count: 0, examples: [] }
  issue.count++
  if (issue.examples.length < 3) issue.examples.push({ day, ...details })
}

function waterAccounts() {
  const { economy, infrastructure: { river } } = urban
  const basin = river.watershed
  const privateWater = sum(state.residents.map(({ provisions }) => provisions.water + provisions.homeWater))
  // Closing stock, capacity, cumulative inlet and outlet. Recycling is an
  // internal transfer, and river bypass never enters the intake pool.
  return {
    intake: [basin.reach, watershedCapacity.reach, basin.upstream - basin.bypassed, basin.released + basin.reachOverflow + river.pumped],
    soil: [basin.infiltration, watershedCapacity.infiltration, basin.infiltrationIn, basin.seeped + basin.infiltrationOverflow],
    aquifer: [river.well, riverCapacity.well, basin.aquiferIn + basin.seeped, basin.wellPumped + basin.aquiferOverflow],
    wetland: [river.stormwater, riverCapacity.stormwater, basin.stormIn, river.stormDrained + basin.stormOverflow],
    raw: [river.raw, riverCapacity.raw, river.pumped + basin.wellPumped, economy.produced.water + river.potableLoss],
    potable: [economy.stock.water, resources.water.capacity, economy.produced.water, economy.consumed.water],
    privateAndEndUse: [privateWater, Infinity, economy.consumed.water + river.reused, river.endUse + river.storedDiscarded],
    drainageSplit: [0, 0, river.endUse + river.storedDiscarded, river.dissipated + river.sewerCollected + river.overflow],
    sewage: [river.sewage, riverCapacity.sewage, river.sewerCollected, river.treated],
    reclaimed: [river.reclaimed, riverCapacity.reclaimed, river.treated - river.treatmentLoss - river.returned, river.reused],
  }
}

function auditBalances(label, before, after, day) {
  const failures = {}
  const tolerance = 0.0001
  for (const [name, [stock, capacity, received, sent]] of Object.entries(after)) {
    const [opening, , receivedBefore, sentBefore] = before[name]
    const residual = stock - opening - (received - receivedBefore) + (sent - sentBefore)
    if (!(stock >= -tolerance && stock <= capacity + tolerance && Math.abs(residual) < tolerance)) failures[name] = { stock, residual }
  }
  check(label, !Object.keys(failures).length, day, { failures })
}

function powerAccounts() {
  const { economy, infrastructure: { grid } } = urban
  return {
    storage: [economy.stock.power, resources.power.capacity, economy.produced.power, economy.consumed.power],
    generation: [0, 0, sum(Object.values(grid.meters).map(meter => meter.total)), economy.produced.power + grid.losses],
    transmission: [0, 0, grid.delivered, economy.consumed.power],
    ...Object.fromEntries(Object.entries(grid.backups).map(([id, unit]) => [id,
      [unit.stock, siteBatteries[id].capacity, unit.charged ?? 0, unit.used]])),
  }
}

const cargoRoutes = [['coldstore_south', 'market'], ['polymer_works', 'precision_works'], ['quarry_west', 'workshop_east'],
  ['north_granary_farm', 'food_depot'], ['south_grazing_farm', 'processing_south'], ['south_poultry_farm', 'processing_south']]
  .map(([from, to]) => ({ from, to, meters: round(routeBetween(from, to, 'car').distance) }))
check('one mapped city with actual use boundaries', Object.values(places).every(place => districtAt(place.x, place.z) === place.district)
  && Object.keys(districts).length === 21 && mapAreaKm2 > 6 && state.residents.length === INITIAL_POPULATION, 0)
check('forests, parks, extraction and reserve parcels', ['woodland', 'quarry', 'park', 'reserved'].every(use => openLand.some(plot => plot.use === use)), 0)
check('land availability and suburban bus service', Object.values(agriculturalHectares).every(area => area >= 55)
  && Object.values(agriculturalLand).every(plot => plot.outline.every(point => districtAt(point.x, point.z) === places[plot.site].district))
  && busRoute.stops.length === 34, 0)
check('all districts have a mapped waste collection point', Object.keys(districts).every(id => places[wastePoints[id]]
  && Number.isFinite(routeBetween(wastePoints[id], 'waste_sort', 'car').distance)), 0)
check('new agricultural and built-up sites have limited network connections', Object.values(places).filter(site => site.urbanExtension && !site.planned)
  .every(site => ['water', 'power'].every(kind => utilityConnection(kind, site.id, state)?.lineIds.length)), 0)
check('industrial and protective zoning', !zoningCheck(state, 'plaza', 'factory').allowed && ['quarry_west', 'waterworks', 'wind_ridge', 'songxi_port', 'wastewater_plant']
  .every((site, i) => zoningCheck(state, site, ['quarry', 'water', 'wind', 'port', 'sewage'][i]).allowed), 0)
const bridges = riverBridges.map(z => roadSegments.find(road => road.axis === 'x' && road.from.z === z && road.from.x < riverWest(z) && road.to.x > riverEast(z))?.id)
check('each bridge is a fallback for cross-river road freight', bridges.every(Boolean) && bridges.every(id =>
  Number.isFinite(routeBetween('school', 'freight_hub', 'car', new Set([id])).distance))
  && routeBetween('school', 'freight_hub', 'car', new Set(bridges)).distance === Infinity, 0)
check('cross-district haulage uses finite distances on shared roads', cargoRoutes.every(route => Number.isFinite(route.meters) && route.meters >= 55
  && places[route.from].district !== places[route.to].district), 0)

assert(city.command('era-begin', days))
let openingWater = waterAccounts()
let openingPower = powerAccounts()
for (let day = 1; day <= days; day++) {
  const demand = foodDemand(state)
  const homes = new Map()
  for (const person of state.residents) homes.set(person.home, (homes.get(person.home) ?? 0) + 1)
  city.command('era-step', 1)
  const { residents, demography } = state
  check('shared calendar settles every day once', state.time === firstMinute + DAY * day && state.era.done === day, day)
  check('cash reconciles across households, treasury, producers and harbor', circulationTotal(state) === opening, day)
  check('only local births add population', !demography.arrivals && residents.length === INITIAL_POPULATION + demography.births - demography.deaths, day)
  check('retirement and rolling death reports', state.deathReports.length === Math.min(demography.deaths, 100)
    && residents.every(person => person.age < RETIREMENT_AGE || person.kind === 'retired' && !person.work), day)
  check('valid households and emotion records', residents.every(person => places[person.home]?.beds > 0
    && Number.isFinite(person.mood.value) && Number.isFinite(person.mood.stress)), day)
  check('finite nonnegative inventories and cash', [...Object.values(urban.economy.stock), ...Object.values(urban.finance.ledger.accounts), urban.budget]
    .every(amount => Number.isFinite(amount) && amount >= -0.00001), day)
  check('unique occupants and recorded work sites', new Set(residents.map(person => person.id)).size === residents.length
    && residents.every(person => !person.work || places[person.work]?.jobs), day)
  check('all stored industrial goods have a real facility, item and positive stock', Object.entries(urban.industry.stock).every(([id, inventory]) => places[id]
    && Object.entries(inventory).every(([item, amount]) => Object.hasOwn(goods, item) && Number.isFinite(amount) && amount >= -0.00001)), day)
  let physicalFood = 0
  let validFood = true
  let sealedFood = 0
  let validSealed = true
  for (const batch of [...Object.values(urban.food.sites).flatMap(site => site.batches), ...Object.values(urban.food.claims).flatMap(claim => claim.cargo ?? [])]) {
    validFood &&= Number.isFinite(batch.units) && batch.units >= 0
    if (batch.group !== 'feed') physicalFood += batch.units
    if (batch.prepared) {
      sealedFood += batch.units
      validSealed &&= !batch.raw && (batch.group === 'grain' || batch.group === 'legume') && batch.origin && batch.lot
    }
  }
  check('food inventory matches physical site and cargo batches', validFood && Math.abs(physicalFood - urban.economy.stock.food) < 0.0001,
    day, { physical: round(physicalFood), recorded: round(urban.economy.stock.food) })
  const badProvisions = residents.find(({ provisions }) => !(Number.isFinite(provisions.homeWater) && provisions.homeWater >= 0
    && provisions.water >= 0 && provisions.water <= 1.25 + 0.0001)
    || [provisions.pantry, provisions.bag, provisions.packedLunch ?? []].some(stock => stock.some(batch =>
      !Object.hasOwn(foodTypes, batch.group) || !Number.isFinite(batch.units) || batch.units < 0 || !(batch.expires > state.time))))
  check('private provisions are finite and expired batches leave household stock at day close', !badProvisions, day, { resident: badProvisions?.id })
  const privateSealed = sum(residents.flatMap(person => [person.provisions.pantry, person.provisions.bag, person.provisions.packedLunch ?? []])
    .flatMap(batches => batches.filter(batch => batch.prepared).map(batch => batch.units)))
  check('sealed food comes from inspected production and is consumed from actual stock', validSealed
    && sealedFood + privateSealed + (urban.food.preparedMeals ?? 0) <= (urban.food.prepared ?? 0) + 0.0001, day)
  check('children who receive clinical care have a documented accompanying guardian',
    urban.healthcare.visits.every(visit => !(visit.patientAge < 12) || Boolean(visit.guardianId)), day)
  const closingWater = waterAccounts()
  auditBalances('each water compartment reconciles its daily stock, transfers and losses', openingWater, closingWater, day)
  const closingPower = powerAccounts()
  auditBalances('generation, grid storage and facility batteries reconcile with metered energy', openingPower, closingPower, day)
  check('the watershed cursor settles the same elapsed calendar as the city', urban.infrastructure.river.watershed.integratedThrough === state.time, day)
  openingWater = closingWater
  openingPower = closingPower
  const book = urban.finance.ledger
  check('resident wage claims reconcile and estate balances stay payable', Object.entries(book.wagesDue).every(([id, amount]) =>
    amount >= 0 && Math.abs(amount - sum(Object.values(book.wageClaims[id] ?? {}).map(claim => claim.amount))) < 0.001)
    && Object.values(book.estateWages ?? {}).every(claim => Number.isFinite(claim.amount) && claim.amount > 0), day)
  check('port admits only designated special inputs', Object.keys(urban.harbor.imported).every(item => Object.hasOwn(harborImports, item)), day)
  const { order, supply: { items, inbound, returns } } = urban.harbor
  const cargo = inbound ? [inbound, ...returns] : returns
  check('port supplier stock is bounded and each voyage has at most one cargo reservation',
    Object.entries(harborImports).every(([id, spec]) => items[id]?.stock >= 0 && items[id].stock <= spec.supplier.capacity)
      && (order?.direction === 'import' ? inbound?.id === order.id && inbound.item === order.item && inbound.units === order.units : !inbound)
      && new Set(cargo.map(lot => lot.id)).size === cargo.length
      && cargo.every(lot => Object.hasOwn(harborImports, lot.item) && lot.units > 0 && lot.units <= harborImports[lot.item].capacity), day)

  for (const person of residents) {
    const contract = person.career.contract
    if (contract?.startedAt !== state.time) continue
    const application = urban.labor.applications[contract.applicationId]
    check('a job requires review and acceptance before starting', application?.reviewerId
      && application.reviewedAt <= application.acceptedAt && application.acceptedAt < contract.startedAt, day, { id: person.id })
  }
  for (const project of urban.projects.filter(row => row.completedAt === state.time)) {
    const { contributors, stages } = project.work
    check('construction commissioning requires workers and delivered materials', Object.values(contributors).some(row => row.minutes + row.summarized > 0)
      && stages.every(stage => stage.labor >= stage.goal - 0.00001 && Object.entries(stage.materials)
        .every(([item, units]) => (stage.received[item] ?? 0) >= units - 0.00001)), day, { site: project.place })
    projects++
  }
  for (const incident of urban.archive.filter(row => row.resolved === state.time)) {
    check('emergency work has workers, parts or fire water', Object.keys(incident.laborBy ?? {}).length > 0
      && (!incident.networkEdge || incident.partsUsed) && (incident.type !== 'fire' || incident.waterUsed > 0), day, { incident: incident.id })
    repaired[incident.type] = (repaired[incident.type] ?? 0) + 1
  }
  for (const receipt of urban.food.receipts) {
    if (receipt.time <= latestProof) break
    check('food delivery links real lots with a verified driver and intake', receipt.driverId && receipt.checkId && places[receipt.from]
      && places[receipt.to] && receipt.units > 0, day)
  }
  latestProof = urban.food.receipts[0]?.time ?? latestProof

  const ratio = demand ? urban.food.lastDay.meals / demand : 1
  samples.mealsBelow84 += Number(ratio < 0.84)
  const wagesDue = sum(Object.values(book.wagesDue)) + sum(Object.values(book.estateWages ?? {}).map(claim => claim.amount))
  samples.wageArrears += Number(wagesDue > 0)
  peakWageArrears = Math.max(peakWageArrears, wagesDue)
  for (const [kind, offKey, headroomKey] of [['water', 'noWater', 'noWaterHeadroom'], ['power', 'noPower', 'noPowerHeadroom']]) {
    samples[offKey] += Number(![...homes.keys()].some(id => urban.network.loads[kind][id] > 0))
    samples[headroomKey] += Number(!networkDistricts(state, kind).some(row => row.served > 0))
  }
  for (const [kind, entry] of Object.entries(service)) {
    let missing = 0, sampled = 0
    for (const [id, people] of homes) {
      const district = entry.byDistrict[places[id].district] ??= { residentDays: 0, lowSupplyResidentDays: 0 }
      const low = (urban.network.loads[kind][id] ?? 0) < 0.75 ? people : 0
      sampled += people
      missing += low
      district.residentDays += people
      district.lowSupplyResidentDays += low
    }
    entry.residentDays += sampled
    entry.lowSupplyResidentDays += missing
    if (sampled > 0 && missing / sampled > 0.10) entry.below90++
  }
  if (ratio < lowest) {
    lowest = ratio
    worstMealDay = { day, weather: urban.weather.kind, stock: round(urban.economy.stock.food), cooked: round(urban.food.lastDay.homeCooked),
      ready: round(urban.food.lastDay.homeFresh), restaurant: round(urban.food.lastDay.dineOut) }
  }
  food += demand
  meals += urban.food.lastDay.meals
  const assigned = new Set(residents.filter(person => ['worker', 'owner'].includes(person.kind)).map(person => person.work))
  for (const id of Object.keys(workforce)) if (!assigned.has(id)) workforce[id]++
  if (day % YEAR_DAYS !== 0) continue
  const totals = { medicine: urban.industry.produced.pharma_plant?.medicines ?? 0, medkits: urban.industry.produced.medical_factory?.medkits ?? 0,
    clothing: urban.industry.retail.clothing?.units ?? 0, circuits: urban.industry.produced.tech_factory?.circuits ?? 0,
    visits: sum(Object.values(urban.healthcare.facilities).map(site => site.completed)), tests: urban.healthcare.tested ?? 0,
    escortedVisits: urban.healthcare.escortedVisits ?? 0, sealedFoods: urban.food.prepared ?? 0, sealedMeals: urban.food.preparedMeals ?? 0,
    wasteCollected: (urban.industry.moved.refuse ?? 0) + (urban.industry.moved.organics ?? 0), landfill: urban.industry.disposed,
    ships: (book.totals['港口进口付款']?.count ?? 0) + (book.totals['港口出口回款']?.count ?? 0), projects }
  const farms = Object.fromEntries(Object.keys(agriculturalLand).map(id => {
    const output = farmOutput(id)
    const sent = urban.food.sites[id].lastShipment?.time >= state.time - YEAR_DAYS * DAY
    return [id, { produced: round(output - previousFarms[id]), shipped: Boolean(sent) }]
  }))
  previousFarms = Object.fromEntries(Object.keys(agriculturalLand).map(id => [id, farmOutput(id)]))
  const year = { year: day / YEAR_DAYS, people: residents.length, retired: residents.filter(person => person.age >= RETIREMENT_AGE).length,
    occupiedDistricts: new Set(residents.map(person => places[person.home].district)).size,
    mealCoverage: round((meals - previousMeals) / (food - previousDemand) * 100),
    childcareSeats: sum(urban.populationPolicy.care.sites.map(site => site.seats)),
    ...Object.fromEntries(Object.entries(totals).map(([id, total]) => [id, round(total - (previousTotals[id] ?? 0))])), farms }
  previousTotals = totals
  previousMeals = meals
  previousDemand = food
  annual.push(year)
  console.log(JSON.stringify(year))
}
city.command('era-end')
const report = city.population()
const agriculture = Object.fromEntries(Object.entries(agriculturalLand).map(([id, plot]) => {
  const site = urban.food.sites[id]
  const receipt = site.lastShipment
  return [id, { hectares: round(plot.hectares), produced: round(sum(Object.values(site.totalOutput))),
    lastShipment: receipt && { to: receipt.to, meters: round(receipt.meters), carriedBy: receipt.driverId } }]
}))
check('new farms work and send out signed loads', Object.values(agriculture).every(site => site.produced > 0
  && site.lastShipment?.carriedBy && Number.isFinite(site.lastShipment.meters) && site.lastShipment.meters > 500), days)
const result = { seed, years, checks: [...checks], observations, errors, samples, service, workforce, projects, repaired, cargoRoutes,
  agriculture,
  population: { total: report.total, births: report.births, deaths: report.deaths, marriages: report.marriages, arrivals: report.arrivals },
  moneyDrift: round(circulationTotal(state) - opening), mealCoverage: round(meals / food * 100),
  worstDailyMealCoverage: round(lowest * 100), worstMealDay, peakWageArrears: round(peakWageArrears),
  unpaidAtEnd: Object.entries(urban.finance.ledger.wageClaims).flatMap(([, claims]) => Object.entries(claims))
    .reduce((totals, [place, claim]) => { totals[place] = round((totals[place] ?? 0) + claim.amount); return totals }, {}),
  foodGroups: Object.keys(foodTypes).filter(id => urban.food.retailDelivered[id] > 0),
  childcareSeats: sum(urban.populationPolicy.care.sites.map(site => site.seats)),
  emergencyFood: { produced: round(urban.food.prepared ?? 0), delivered: round(urban.food.preparedDelivered ?? 0), eaten: round(urban.food.preparedMeals ?? 0) },
  economy: { prescriptions: urban.healthcare.prescriptions, filled: urban.healthcare.filled, tests: urban.healthcare.tested,
    escortedVisits: urban.healthcare.escortedVisits ?? 0,
    taxes: urban.finance.ledger.totals['代扣税款']?.amount ?? 0, imports: urban.harbor.imported,
    clearance: urban.harbor.recent.filter(entry => entry.completed).length, disposedWaste: round(urban.industry.disposed),
    pumped: round(urban.infrastructure.river.pumped), treated: round(urban.infrastructure.river.treated),
    powerSources: Object.keys(urban.infrastructure.grid.meters),
    industryFlows: Object.keys(urban.industry.moved).filter(item => urban.industry.moved[item] > 0) },
  annual }
console.log(JSON.stringify(result))
if (Object.keys(errors).length) process.exitCode = 1
