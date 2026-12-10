import { agriculturalLand, drivingMinutes, places, routeBetween } from './world-data.js'
import { DAY_MINUTES as DAY, YEAR_DAYS } from './demographic-rates.js'
import { availableStock, reservedProjectMaterials, resources, returnStock, withdraw } from './town-materials.js'
import { availableUtility, drawUtility } from './utility-network.js'
import { availableReclaimed, riverCapacity, useReclaimed } from './urban-utilities.js'
import { healthSites, medicalPrograms, medicalWarehouse } from './care-data.js'
import { essentialPurchaseCapacity, householdPurchase, recordConsignment, settleConsignment, settleWholesale, wholesaleCapacity } from './town-finance.js'
import { logSiteActivity, nightWorkRestricted } from './town-land-use.js'
import { harborId, harborImports } from './port-data.js'
import { certifyOutput, inspect, packLots, splitLots, withdrawLots } from './quality-control.js'
import { growthEvent } from './resident-development.js'

export const goods = {
  ...resources,
  essentials: { name: '卫生纸品与包装', unit: '箱' },
  feed: { name: '养殖饲料', unit: '批' },
  reclaimed_water: { name: '再生水', unit: '水量' },
  paper_recovery: { name: '回收纸品', unit: '批' },
  paper_pulp: { name: '再生纸浆', unit: '批' },
  furniture: { name: '家具与家用器具', unit: '套' },
  toys: { name: '儿童玩具', unit: '套' },
  flax: { name: '亚麻纤维', unit: '批' },
  wool: { name: '羊毛', unit: '批' },
  yarn: { name: '纱线', unit: '批' },
  fabric: { name: '整理布料', unit: '匹' },
  textiles: { name: '回收旧衣', unit: '批' },
  reclaimed_fiber: { name: '再生纤维', unit: '批' },
  clothing: { name: '成衣', unit: '套' },
  parts: { name: '机械备件', unit: '批' },
  circuits: { name: '控制器', unit: '批' },
  crude_oil: { name: harborImports.crude_oil.name, unit: '批' },
  noble_concentrate: { name: harborImports.noble_concentrate.name, unit: '批' },
  polymer: { name: '绝缘聚合物', unit: '批' },
  metal_precise: { name: '精炼贵金属触点材料', unit: '批' },
  precision_modules: { name: '精密电子模块', unit: '件' },
  firmware: { name: '经测试的控制固件载板', unit: '份' },
  compute: { name: '机房计算工时', unit: '批' },
  vehicles: { name: '整车', unit: '辆' },
  medkits: { name: '医用与检验耗材', unit: '箱' },
  pharma_inputs: { name: '医药辅料', unit: '批' },
  medicines: { name: '基本药品', unit: '份' },
  devices: { name: '医疗器械', unit: '批' },
  organics: { name: '分收有机物', unit: '批' },
  compost: { name: '腐熟堆肥', unit: '批' },
  clinical_waste: { name: '医疗废物', unit: '批' },
  refuse: { name: '待分拣垃圾', unit: '批' },
  scrap: { name: '回收原料', unit: '批' },
  residue: { name: '残余废物', unit: '批' },
}
export const factories = {
  daily_factory: { good: 'essentials', rate: 0.060, materials: { timber: 0.47 }, supplement: 'paper_pulp', power: 0.42, water: 0.21 },
  machine_works: { good: 'parts', rate: 0.047, materials: { steel: 0.72 }, power: 0.65, water: 0.23 },
  tech_factory: { good: 'circuits', rate: 0.024, materials: { steel: 0.32, parts: 0.31 }, power: 0.90, water: 0.16 },
  vehicle_factory: { good: 'vehicles', rate: 0.010, materials: { steel: 2.1, parts: 1.35, circuits: 1.05 }, power: 1.8, water: 0.21 },
  medical_factory: { good: 'medkits', rate: 0.034, materials: { essentials: 0.43, pharma_inputs: 0.14 }, power: 0.80, water: 0.32, clean: true },
  materials_plant: { good: 'pharma_inputs', rate: 0.040, materials: { timber: 0.47, essentials: 0.16 }, power: 0.53, water: 0.35, clean: true },
  pharma_plant: { good: 'medicines', rate: 0.040, materials: { pharma_inputs: 0.53, essentials: 0.24 }, power: 0.72, water: 0.48, clean: true },
  device_plant: { good: 'devices', rate: 0.028, materials: { steel: 0.49, parts: 0.52, circuits: 0.41 }, power: 0.92, water: 0.18 },
  spinning_mill: { good: 'yarn', rate: 0.045, materials: {}, fiber: ['flax', 'wool', 'reclaimed_fiber'], power: 0.49, water: 0.17 },
  weaving_mill: { good: 'fabric', rate: 0.046, materials: { yarn: 0.90, essentials: 0.055 }, power: 0.61, water: 0.34 },
  garment_factory: { good: 'clothing', rate: 0.049, materials: { fabric: 0.72, yarn: 0.095 }, power: 0.34, water: 0.10 },
  furniture_works: { good: 'furniture', rate: 0.030, materials: { timber: 0.64, parts: 0.11 }, power: 0.43, water: 0.15 },
  polymer_works: { good: 'polymer', rate: 0.020, materials: { crude_oil: 0.89 }, power: 0.86, water: 0.34 },
  metal_refinery: { good: 'metal_precise', rate: 0.016, materials: { noble_concentrate: 1.24 }, power: 1.04, water: 0.39 },
  precision_works: { good: 'precision_modules', rate: 0.025, materials: { metal_precise: 0.34, polymer: 0.43, circuits: 0.44 }, power: 0.86, water: 0.22 },
  tech_company: { good: 'firmware', rate: 0.028, materials: { precision_modules: 0.24 }, compute: 0.72, power: 0.42, water: 0.12 },
}
const toyRecipe = { good: 'toys', rate: 0.028, materials: { timber: 0.46, fabric: 0.18 }, power: 0.24, water: 0.10 }
export const logisticsHub = 'freight_hub'
export const landfillCapacity = state => 120000 + (state.urban.assets.landfill_east.level - 1) * 56000
const suburbMarkets = Object.values(places).filter(place => place.urbanExtension && place.service === 'market').map(place => place.id)
export const goodsMarkets = ['market', 'market_west', 'market_north', 'shops_east', 'market_south', 'city_mall', ...suburbMarkets]
export const wastePoints = {
  center: 'market', west: 'market_west', north: 'market_north', east: 'shops_east', south: 'city_mall',
  ridge: 'forestry_west', cropland: 'food_depot', pastures: 'coldstore_south', watershed: 'food_depot',
  industry: 'freight_hub', recovery: 'waste_sort', technology: 'freight_hub', port: 'songxi_port',
  westborough: 'westborough_6_market', northborough: 'northborough_6_market', eastborough: 'eastborough_6_market',
  southborough: 'southborough_6_market', grainbelt: 'north_granary_farm', rangeland: 'south_livestock_farm',
  greenbelt: 'north_protected_park', estuarypark: 'estuary_city_park',
}
const wasteSites = new Set([...Object.values(wastePoints), ...Object.keys(agriculturalLand)])
const fleetSize = 12
const maxCargo = 28
const epsilon = 0.001
const criticalPackaging = new Set(['food_processor', 'processing_south'])
const essentialMaintenanceServices = new Set(['energy', 'water', 'food', 'meal', 'market', 'logistics',
  'health', 'pharmacy', 'diagnostics', 'nursery', 'school', 'repair', 'order', 'rescue', 'civic'])
const essentialMaintenancePlants = new Set(['machine_works', 'daily_factory', 'feed_mill', 'food_processor', 'processing_south', 'waste_sort'])
const consignmentGoods = new Set(['essentials', 'clothing', 'furniture'])
const continuityInputs = {
  workshop_east: ['ore', 'stone', 'timber', 'parts'], machine_works: ['steel', 'scrap'],
  daily_factory: ['timber', 'paper_pulp'], medical_store: ['medicines', 'medkits', 'devices', 'parts'],
  materials_plant: ['timber', 'essentials'], pharma_plant: ['pharma_inputs', 'essentials'],
  medical_factory: ['essentials', 'pharma_inputs'], device_plant: ['steel', 'parts', 'circuits'],
  tech_factory: ['steel', 'parts'], spinning_mill: ['flax', 'wool', 'reclaimed_fiber'], weaving_mill: ['yarn', 'essentials'], garment_factory: ['fabric', 'yarn'],
  construction: ['pipes', 'fixtures'], waterworks: ['pipes'], battery_hub: ['fixtures'],
  substation_east: ['fixtures'], substation_south: ['fixtures'],
}
const newTechGoods = new Set(['crude_oil', 'noble_concentrate', 'polymer', 'metal_precise', 'precision_modules', 'firmware'])
const ungraded = new Set(['refuse', 'residue', 'organics', 'clinical_waste', 'compost', 'textiles', 'paper_recovery'])
const routes = []
const inventoryLimits = {}
const maintenanceSites = Object.values(places).filter(place => !place.beds && (!place.planned || place.service === 'nursery') && place.id !== 'workshop_east'
  && ['energy', 'water', 'food', 'industry', 'technology', 'logistics', 'health', 'diagnostics', 'school', 'market', 'transport', 'rescue',
    'sanitation', 'meal', 'nursery', 'library', 'pharmacy', 'telecom', 'care'].includes(place.service))

function connect(from, to, item, target, weight) {
  if (from === to) return
  const id = `${item}:${from}:${to}`
  const energy = 0.22 + routeBetween(from, to, 'car').distance * 0.0031
  const previous = routes.find(route => route.id === id)
  if (previous) {
    previous.target = Math.max(previous.target, target)
    previous.weight = Math.max(previous.weight, weight)
  } else routes.push({ from, to, item, target, weight, energy, id })
  inventoryLimits[to] ??= {}
  inventoryLimits[to][item] = Math.max(inventoryLimits[to][item] ?? 0, target * 1.3)
}

connect('quarry_west', 'workshop_east', 'ore', 24, 82)
connect('quarry_west', 'workshop_east', 'stone', 18, 70)
connect('forestry_west', 'workshop_east', 'timber', 12, 76)
connect('forestry_west', 'daily_factory', 'timber', 26, 85)
connect('waste_sort', 'daily_factory', 'paper_pulp', 18, 76)
for (const site of ['machine_works', 'tech_factory', 'vehicle_factory', 'device_plant']) connect('workshop_east', site, 'steel', 14, 62)
connect('waste_sort', 'machine_works', 'scrap', 13, 58)
connect('machine_works', 'tech_factory', 'parts', 12, 60)
connect('machine_works', 'vehicle_factory', 'parts', 12, 63)
connect('machine_works', 'workshop_east', 'parts', 10, 71)
connect('tech_factory', 'vehicle_factory', 'circuits', 8, 59)
connect('tech_factory', 'data_exchange', 'circuits', 6, 54)
connect('daily_factory', 'medical_factory', 'essentials', 11, 65)
connect('forestry_west', 'materials_plant', 'timber', 13, 66)
connect('daily_factory', 'materials_plant', 'essentials', 7, 66)
connect('daily_factory', 'pharma_plant', 'essentials', 10, 72)
connect('daily_factory', 'food_processor', 'essentials', 12, 75)
connect('daily_factory', 'processing_south', 'essentials', 13, 75)
connect('materials_plant', 'pharma_plant', 'pharma_inputs', 22, 82)
connect('materials_plant', 'medical_factory', 'pharma_inputs', 8, 91)
connect('machine_works', 'device_plant', 'parts', 12, 71)
connect('tech_factory', 'device_plant', 'circuits', 12, 72)
connect('daily_factory', logisticsHub, 'essentials', 55, 82)
for (const [from, item, target] of [['vehicle_factory', 'vehicles', 12], ['machine_works', 'parts', 20]]) connect(from, logisticsHub, item, target, 64)
for (const market of goodsMarkets) {
  connect(logisticsHub, market, 'essentials', 21, 79)
  connect(market, 'waste_sort', 'paper_recovery', 15, 57)
}
for (const market of ['market_north', 'shops_east']) connect('daily_factory', market, 'essentials', 12, 81)
connect('flax_farm', 'spinning_mill', 'flax', 24, 83)
connect('wool_ranch', 'spinning_mill', 'wool', 16, 82)
connect('waste_sort', 'spinning_mill', 'reclaimed_fiber', 13, 74)
connect('spinning_mill', 'weaving_mill', 'yarn', 22, 85)
connect('spinning_mill', 'garment_factory', 'yarn', 8, 72)
connect('daily_factory', 'weaving_mill', 'essentials', 8, 72)
connect('weaving_mill', 'garment_factory', 'fabric', 21, 85)
connect('forestry_west', 'furniture_works', 'timber', 13, 62)
connect('machine_works', 'furniture_works', 'parts', 7, 61)
connect('weaving_mill', 'furniture_works', 'fabric', 3.2, 59)
connect('furniture_works', logisticsHub, 'toys', 5.5, 69)
for (const [from, good, target] of [['garment_factory', 'clothing', 36], ['furniture_works', 'furniture', 22]]) connect(from, logisticsHub, good, target, 78)
for (const market of goodsMarkets) {
  connect(logisticsHub, market, 'clothing', 10, 76)
  connect(logisticsHub, market, 'furniture', 7, 62)
  connect('garment_factory', market, 'clothing', 10, 71)
  connect('furniture_works', market, 'furniture', 7, 58)
  connect(logisticsHub, market, 'toys', 2.3, 64)
  connect(market, 'waste_sort', 'textiles', 16, 67)
}
for (const place of maintenanceSites) connect('machine_works', place.id, 'parts', place.jobs >= 10 ? 5 : 3.6, 49)
for (const id of ['flax_farm', 'wool_ranch', 'construction', 'quarry_west', 'forestry_west', 'workshop_east', 'townhall', 'order_station']) connect('machine_works', id, 'parts', 4.8, 58)
connect('waste_sort', 'flax_farm', 'compost', 7, 65)
for (const id of ['waterworks', 'construction']) connect('workshop_east', id, 'pipes', 11, 93)
for (const id of ['battery_hub', 'construction']) connect('workshop_east', id, 'fixtures', 11, 93)
for (const [source, item, target] of [['medical_factory', 'medkits', 31], ['pharma_plant', 'medicines', 32],
  ['device_plant', 'devices', 17], ['machine_works', 'parts', 14]]) connect(source, medicalWarehouse, item, target, 86)
connect(logisticsHub, medicalWarehouse, 'medkits', 21, 77)
for (const [id, site] of Object.entries(healthSites)) {
  const has = field => site.programs.some(program => medicalPrograms[program][field])
  if (has('kit')) connect(medicalWarehouse, id, 'medkits', id === 'hospital' ? 18 : 8, 91)
  if (has('dose') || has('medicine')) connect(medicalWarehouse, id, 'medicines', id === 'hospital' ? 15 : 9, 93)
  if (has('kit')) connect('medical_factory', id, 'medkits', id === 'hospital' ? 10 : 4, 78)
  if (has('dose') || has('medicine')) connect('pharma_plant', id, 'medicines', id === 'hospital' ? 8 : 4, 78)
  if (has('equipment')) {
    connect(medicalWarehouse, id, 'devices', id === 'hospital' ? 6 : 3, 83)
    connect(medicalWarehouse, id, 'parts', 5, 76)
  }
  if (has('kit')) connect(id, 'waste_sort', 'clinical_waste', 16, 83)
}
connect(logisticsHub, 'transit_depot', 'vehicles', 7, 52)
connect(logisticsHub, 'transit_depot', 'parts', 13, 74)
connect(logisticsHub, 'car_dealer', 'vehicles', 6, 58)
connect(logisticsHub, 'car_dealer', 'parts', 5, 51)
connect('car_dealer', 'machine_works', 'scrap', 14, 68)
for (const site of wasteSites) {
  connect(site, 'waste_sort', 'refuse', 55, 61)
  connect(site, 'waste_sort', 'organics', 27, 66)
}
for (const site of ['farm_north', 'greenhouse_north', 'orchard_west']) connect('waste_sort', site, 'compost', 9, 69)
for (const plot of Object.values(agriculturalLand).filter(land => ['grain', 'vegetable', 'fruit'].includes(land.use))) {
  connect('waste_sort', plot.site, 'compost', Math.min(18, 8 + plot.hectares * 0.24), 63)
}
connect('waste_sort', 'landfill_east', 'residue', 105, 61)
for (const [item, config] of Object.entries(harborImports)) connect(harborId, config.buyer, item, config.target, 79)
connect('polymer_works', 'precision_works', 'polymer', 12, 78)
connect('metal_refinery', 'precision_works', 'metal_precise', 9, 80)
connect('tech_factory', 'precision_works', 'circuits', 9, 67)
connect('precision_works', 'tech_company', 'precision_modules', 9, 79)
connect('precision_works', 'server_room', 'precision_modules', 6, 82)
connect('tech_factory', 'server_room', 'circuits', 7, 74)
connect('tech_company', 'server_room', 'firmware', 8, 80)
connect('tech_company', harborId, 'firmware', 13, 65)
for (const id of ['substation_east', 'substation_south']) connect('workshop_east', id, 'fixtures', 7, 71)

export function createIndustry() {
  const stock = Object.fromEntries([...new Set(routes.flatMap(route => [route.from, route.to]))].map(id => [id, {}]))
  for (const { to, item, target } of routes) {
    if (!places[to].urbanExtension && !newTechGoods.has(item) && !ungraded.has(item) && !['reclaimed_fiber', 'paper_pulp', 'toys'].includes(item)) {
      stock[to][item] = Math.max(stock[to][item] ?? 0, item === 'vehicles' ? Math.floor(target * 0.27) : target * 0.27)
    }
  }
  for (const [id, recipe] of Object.entries(factories)) stock[id][recipe.good] = recipe.good === 'vehicles' || newTechGoods.has(recipe.good) ? 0 : 3
  return {
    stock, claims: {}, receipts: [], produced: {}, moved: {}, disposed: 0, cityWaste: 0, assembly: 0, research: 0,
    services: { transit: 77, connectedAt: null, lastService: null, replacements: 0, privateSales: 0 }, peopleSupplied: 0,
    productionRecords: [], recentProduction: {}, deliveryRecords: {}, retail: {}, blockedInvoices: 0,
  }
}

function materialAtSource(place, item) {
  return ['ore', 'stone', 'timber', 'steel', 'concrete', 'pipes', 'fixtures'].includes(item) && goods[item].source === place
}

export function industryStock(state, place, item) {
  if (materialAtSource(place, item)) return availableStock(state, item)
  return state.urban.industry.stock[place]?.[item] ?? 0
}

function takeGoods(state, place, item, amount, trace = false) {
  const requested = Math.max(0, Math.min(amount, industryStock(state, place, item)))
  if (requested <= 0) return { units: 0, lots: [] }
  const units = materialAtSource(place, item) ? withdraw(state, item, requested) : requested
  if (!materialAtSource(place, item)) state.urban.industry.stock[place][item] -= units
  const lots = !ungraded.has(item) && (trace || state.urban.quality.lots[place]?.[item]) ? withdrawLots(state, place, item, units) : []
  return { units, lots }
}

export function useGoods(state, place, item, amount) {
  return takeGoods(state, place, item, amount).units
}

export function takeIndustryGoods(state, place, item, amount) {
  return takeGoods(state, place, item, amount, true)
}

export function receiveIndustryGoods(state, place, item, amount, lots = []) {
  if (materialAtSource(place, item)) {
    const returned = returnStock(state, item, amount)
    if (lots.length) packLots(state, place, item, splitLots(lots, returned))
    return
  }
  const site = state.urban.industry.stock[place] ??= {}
  site[item] = (site[item] ?? 0) + amount
  if (lots.length) packLots(state, place, item, lots)
}
const store = receiveIndustryGoods

function produced(state, place, item, amount, lots) {
  if (amount <= epsilon) return
  store(state, place, item, amount, lots)
  const totals = state.urban.industry.produced[place] ??= {}
  totals[item] = (totals[item] ?? 0) + amount
}

export function recordIndustrialProduction(state, worker, item, amount, materials = {}, inputLots = []) {
  if (amount <= epsilon) return 0
  const industry = state.urban.industry
  const place = worker.work
  const stage = ['flax', 'wool', 'reclaimed_fiber', 'paper_pulp'].includes(item) ? 'raw' : 'production'
  const lot = certifyOutput(state, worker, item, amount, stage, inputLots)
  if (!lot) return 0
  produced(state, place, item, amount, [lot])
  logSiteActivity(state, place, amount / (factories[place]?.rate ?? 0.07))
  const day = Math.floor(state.time / DAY)
  const key = place + ':' + item
  let row = industry.recentProduction[key]
  if (row?.day !== day) {
    row = { place, item, amount: 0, day, time: state.time, inputs: {}, staff: {} }
    industry.recentProduction[key] = row
    industry.productionRecords.unshift(row)
    if (industry.productionRecords.length > 160) industry.productionRecords.pop()
  }
  row.amount += amount
  row.time = state.time
  row.staff[worker.id] = { name: worker.name, amount: (row.staff[worker.id]?.amount ?? 0) + amount }
  for (const [input, count] of Object.entries(materials)) row.inputs[input] = (row.inputs[input] ?? 0) + count
  row.lotId = lot.id
  row.sources = lot.sources
  return amount
}

export function factoryBlockers(state, place) {
  const recipe = factories[place]
  if (!recipe) return []
  const inputs = Object.keys(recipe.materials).filter(item => industryStock(state, place, item) < 0.05)
  if (recipe.fiber && recipe.fiber.every(item => industryStock(state, place, item) < 0.05)) inputs.push('flax')
  if (recipe.compute && availableCompute(state) < 0.05) inputs.push('compute')
  if (availableUtility(state, 'power', place) < 0.04) inputs.push('power')
  const reuse = recipe.clean ? 0 : availableReclaimed(state, place)
  if (availableUtility(state, 'water', place) + reuse < 0.04) inputs.push('water')
  return inputs
}

export function recoverLegacyWaste(state) {
  const { stock } = state.urban.industry
  const stranded = stock.undefined
  if (!stranded) return
  for (const [item, amount] of Object.entries(stranded)) {
    if (Object.hasOwn(goods, item) && Number.isFinite(amount) && amount > 0) store(state, 'waste_sort', item, amount)
  }
  delete stock.undefined
}

function collectWaste(state, site, item, amount) {
  const capacity = item === 'refuse' ? 58 : 35
  const stored = state.urban.assets[site].active ? Math.min(amount, Math.max(0, capacity - industryStock(state, site, item))) : 0
  if (stored > 0) store(state, site, item, stored)
  state.urban.industry.cityWaste += amount - stored
}

export function addSolidWaste(state, minutes) {
  const { industry, infrastructure } = state.urban
  const rate = 0.000031 * minutes
  const loads = {}
  for (const person of state.residents) {
    const site = wastePoints[places[person.home].district]
    loads[site] = (loads[site] ?? 0) + rate
  }
  for (const [site, amount] of Object.entries(loads)) collectWaste(state, site, 'refuse', amount)
  if (infrastructure.river.stormwater > 225) industry.cityWaste += minutes * 0.0008
}

export function addFoodWaste(state, place, portions) {
  if (portions <= 0) return
  const site = wasteSites.has(place) ? place : wastePoints[places[place].district]
  collectWaste(state, site, 'organics', portions * 0.045)
}

export function addMedicalWaste(state, place, amount) {
  if (amount > 0) store(state, place, 'clinical_waste', amount)
}

export function isIndustryWork(place) {
  return Boolean(factories[place]) || ['waste_sort', 'landfill_east', 'transit_depot', 'data_exchange', 'car_dealer'].includes(place)
}

function availableCompute(state) {
  return state.urban.assets.data_exchange.active && availableUtility(state, 'power', 'data_exchange') >= 0.02 ? state.urban.digital.compute : 0
}

export function runIndustry(state, person, minutes, minuteOfDay) {
  const at = person.work
  const industry = state.urban.industry
  const makeToys = at === 'furniture_works' && industryStock(state, at, 'toys') < 5
    && industryStock(state, at, 'fabric') > 0.15 && industryStock(state, at, 'timber') > 0.28
  const recipe = makeToys ? toyRecipe : factories[at]
  if (recipe) {
    const materials = { ...recipe.materials }
    if (recipe.fiber) {
      const fiber = recipe.fiber.slice().sort((a, b) => industryStock(state, at, b) - industryStock(state, at, a))[0]
      materials[fiber] = 0.93
    }
    if (recipe.supplement) {
      const replacement = Math.min(materials.timber * 0.72, industryStock(state, at, recipe.supplement) / Math.max(1, minutes * recipe.rate))
      if (replacement > epsilon) {
        materials[recipe.supplement] = replacement
        materials.timber -= replacement
      }
    }
    if (at === 'machine_works' && industryStock(state, at, 'scrap') > 0.2) {
      const recycled = Math.min(industryStock(state, at, 'scrap') / Math.max(1, minutes * recipe.rate), materials.steel * 0.72)
      materials.scrap = recycled
      materials.steel -= recycled
    }
    const reuse = recipe.clean ? 0 : availableReclaimed(state, at)
    const storeLimit = makeToys ? 5 : at === 'vehicle_factory' ? 26 : at === 'device_plant' ? 14 : newTechGoods.has(recipe.good) ? 28 : 64
    const process = at === 'tech_factory' || at === 'machine_works' || at === 'vehicle_factory' ? 1 + Math.min(0.17, industry.research / 2500) : 1
    const unfinished = at === 'vehicle_factory' ? industry.assembly : 0
    const upgraded = (state.urban.assets[at].level - 1) * 0.075
    let amount = Math.min(recipe.rate * (process + upgraded) * minutes, storeLimit * (1 + upgraded) - industryStock(state, at, recipe.good) - unfinished,
      availableUtility(state, 'power', at) / recipe.power, (availableUtility(state, 'water', at) + reuse) / recipe.water,
      recipe.compute ? availableCompute(state) / recipe.compute : Infinity)
    for (const [item, required] of Object.entries(materials)) amount = Math.min(amount, industryStock(state, at, item) / required)
    if (amount <= epsilon) return
    const inputLots = Object.entries(materials).flatMap(([item, required]) => takeGoods(state, at, item, required * amount, true).lots)
    drawUtility(state, 'power', at, amount * recipe.power)
    const reclaimed = reuse > 0 ? useReclaimed(state, at, amount * recipe.water) : 0
    drawUtility(state, 'water', at, amount * recipe.water - reclaimed)
    const inputs = Object.fromEntries(Object.entries(materials).map(([item, n]) => [item, n * amount]))
    if (recipe.compute) {
      inputs.compute = amount * recipe.compute
      state.urban.digital.compute -= inputs.compute
      state.urban.digital.used += inputs.compute
    }
    inputs.power = amount * recipe.power
    const fresh = amount * recipe.water - reclaimed
    if (fresh > epsilon) inputs.water = fresh
    if (reclaimed > epsilon) inputs.reclaimed_water = reclaimed
    if (at === 'vehicle_factory') {
      const complete = Math.floor(unfinished + amount + 0.0000001)
      industry.assembly = Math.max(0, unfinished + amount - complete)
      recordIndustrialProduction(state, person, recipe.good, complete, inputs, inputLots)
    } else {
      const certified = recordIndustrialProduction(state, person, recipe.good, amount, inputs, inputLots)
      if (['tech_factory', 'tech_company'].includes(at)) industry.research = Math.min(425, industry.research + certified * (0.20 + person.education / 200))
    }
  } else if (at === 'waste_sort') {
    const paper = Math.min(minutes * 0.045, industryStock(state, at, 'paper_recovery'), availableUtility(state, 'power', at) / 0.24,
      availableUtility(state, 'water', at) / 0.11, Math.max(0, 38 - industryStock(state, at, 'paper_pulp')) / 0.67)
    if (paper > epsilon) {
      useGoods(state, at, 'paper_recovery', paper)
      drawUtility(state, 'power', at, paper * 0.24)
      drawUtility(state, 'water', at, paper * 0.11)
      recordIndustrialProduction(state, person, 'paper_pulp', paper * 0.67, { paper_recovery: paper })
      produced(state, at, 'residue', paper * 0.33)
    }
    const textiles = Math.min(minutes * 0.052, industryStock(state, at, 'textiles'), availableUtility(state, 'power', at) / 0.31,
      Math.max(0, 45 - industryStock(state, at, 'reclaimed_fiber')) / 0.70)
    if (textiles > epsilon) {
      useGoods(state, at, 'textiles', textiles)
      drawUtility(state, 'power', at, textiles * 0.31)
      recordIndustrialProduction(state, person, 'reclaimed_fiber', textiles * 0.70, { textiles })
      produced(state, at, 'residue', textiles * 0.30)
    }
    const clinical = Math.min(minutes * 0.036, industryStock(state, at, 'clinical_waste'), availableUtility(state, 'power', at) / 0.62,
      availableUtility(state, 'water', at) / 0.18, Math.max(0, 112 - industryStock(state, at, 'residue')))
    if (clinical > epsilon) {
      useGoods(state, at, 'clinical_waste', clinical)
      drawUtility(state, 'power', at, clinical * 0.62)
      drawUtility(state, 'water', at, clinical * 0.18)
      produced(state, at, 'residue', clinical * 0.86)
      industry.clinicalTreated = (industry.clinicalTreated ?? 0) + clinical
    }
    const river = state.urban.infrastructure.river
    const organics = Math.min(minutes * 0.11, industryStock(state, at, 'organics'), availableUtility(state, 'power', at) / 0.29,
      (Math.max(0, 42 - industryStock(state, at, 'compost'))) / 0.54)
    if (organics > epsilon) {
      useGoods(state, at, 'organics', organics)
      drawUtility(state, 'power', at, organics * 0.29)
      produced(state, at, 'compost', organics * 0.54)
      river.gas = Math.min(riverCapacity.gas, river.gas + organics * 0.78)
    }
    const amount = Math.min(minutes * 0.10, industryStock(state, at, 'refuse'), availableUtility(state, 'power', at) / 0.23,
      (110 - industryStock(state, at, 'residue')) / 0.29)
    if (amount <= epsilon) return
    useGoods(state, at, 'refuse', amount)
    drawUtility(state, 'power', at, amount * 0.23)
    const recycled = Math.min(amount * 0.38, Math.max(0, 60 - industryStock(state, at, 'scrap')))
    const organic = Math.min(amount * 0.33, (riverCapacity.gas - river.gas) / 1.8)
    produced(state, at, 'scrap', recycled)
    river.gas += organic * 1.8
    produced(state, at, 'residue', amount - recycled - organic)
  } else if (at === 'landfill_east') {
    industry.disposed += useGoods(state, at, 'residue', Math.min(minutes * 0.085, Math.max(0, landfillCapacity(state) - industry.disposed)))
  } else if (at === 'transit_depot') {
    const service = Math.min(minutes * 0.022, Math.max(0, 95 - industry.services.transit),
      industryStock(state, at, 'parts') * 8, availableUtility(state, 'power', at) * 7)
    if (service > epsilon) {
      useGoods(state, at, 'parts', service / 8)
      drawUtility(state, 'power', at, service / 7)
      industry.services.transit += service
      industry.services.lastService = { residentId: person.id, name: person.name, time: state.time }
    }
    if (industry.services.transit < 47 && industryStock(state, at, 'vehicles') >= 1 && availableUtility(state, 'power', at) > 0.5) {
      useGoods(state, at, 'vehicles', 1)
      industry.services.transit = Math.min(91, industry.services.transit + 30)
      industry.services.replacements++
    }
  } else if (at === 'data_exchange') {
    const load = minutes * 0.009
    const received = drawUtility(state, 'power', at, load)
    if (received >= load * 0.7 && useGoods(state, at, 'circuits', minutes * 0.00021) > 0) {
      industry.services.connectedAt = Math.floor(state.time / DAY) * DAY + (state.era ? minuteOfDay : state.time % DAY)
    }
  }
}

export function industrialDemand(state, item) {
  return routes.filter(route => route.from === 'workshop_east' && route.item === item)
    .reduce((sum, route) => sum + Math.max(0, route.target - industryStock(state, route.to, route.item)), 0)
}

const canDriveIndustrial = person => person.age >= 18 && person.age < 60 && person.kind === 'worker' && /货运司机/.test(person.role)
const regularDriver = person => canDriveIndustrial(person) && [logisticsHub, medicalWarehouse].includes(person.work)
const reserveGoods = new Set(['ore', 'steel', 'timber', 'parts', 'pipes', 'fixtures', 'essentials', 'medkits', 'medicines', 'pharma_inputs',
  'flax', 'wool', 'reclaimed_fiber', 'yarn', 'fabric', 'clothing', 'circuits'])

function reserveDriver(state, person, time) {
  if (!canDriveIndustrial(person) || !places[person.work]?.foodWarehouse || person.needs.health < 38 || (person.career.skills?.driving ?? 0) < 18
    || person.career.lastReserveFreightDay === Math.floor(time / DAY)) return false
  return state.residents.filter(other => regularDriver(other) && other.needs.health >= 38
    && !(other.medicalLeaveDay > Math.floor(time / DAY))).length < 2
}

function qualifies(state, person, time) {
  return !person.siteTask && !(person.medicalLeaveDay > Math.floor(time / DAY))
    && (regularDriver(person) || reserveDriver(state, person, time))
}

const driversRoutes = (state, person, time) => shipments(state, time)
  .filter(route => regularDriver(person) || reserveGoods.has(route.item))
const atSite = (person, id) => person.mode === 'idle' && person.location === id
  && Math.hypot(person.x - places[id].x, person.z - places[id].z) < Math.max(places[id].width, places[id].depth) / 2 + 8

function essentialMaintenance(place) {
  return essentialMaintenanceServices.has(places[place].service) || essentialMaintenancePlants.has(place)
}

function continuityOrder(state, item, place, stocked) {
  if (item === 'essentials' && criticalPackaging.has(place)) return stocked < 3
  if (item === 'parts' && essentialMaintenance(place)) return stocked < 1.5 && state.urban.assets[place].condition < 67
  if (continuityInputs[place]?.includes(item)) return stocked < 3
  return ['medicines', 'medkits'].includes(item) && Boolean(healthSites[place]) && stocked < 1.5
}

function publicOrder(state, from, to, item, stocked, units, ordinary) {
  if (ordinary >= 1 || !continuityOrder(state, item, to, stocked)) return 0
  const emergency = item === 'essentials' && criticalPackaging.has(to)
    || item === 'parts' && state.urban.assets[to].condition < 55
    || ['pipes', 'fixtures', 'medicines', 'medkits'].includes(item)
  return emergency ? essentialPurchaseCapacity(state, from, to, item, Math.min(4, units)) : 0
}

function shortagePriority(state, route, stocked) {
  const { to, from, item } = route
  if ((item === 'medkits' || item === 'medicines') && healthSites[to]) {
    const reserve = item === 'medkits' ? 1.5 : 0.9
    return stocked < reserve && (from === medicalWarehouse || industryStock(state, medicalWarehouse, item) < reserve)
      ? (to === 'hospital' ? 55 : 32) * (1 - stocked / reserve) : 0
  }
  const need = continuityInputs[to]?.includes(item) && stocked < 2
  if (need && (factories[to]?.good === 'circuits' || factories[to]?.good === 'medkits' || ['fabric', 'yarn', 'clothing'].includes(factories[to]?.good))) {
    return 27 * (1 - stocked / 2)
  }
  return item === 'clothing' && goodsMarkets.includes(to) && stocked < 1 ? 28 * (1 - stocked) : 0
}

function shipments(state, time) {
  if (time % DAY < 340 || time % DAY > 1260) return []
  const { industry, assets } = state.urban
  const claims = Object.values(industry.claims)
  if (claims.length >= fleetSize) return []
  const toysOut = goodsMarkets.every(id => industryStock(state, id, 'toys') < 0.16)
  const projectOrders = reservedProjectMaterials(state)
  const suburbanStaff = new Set(state.residents.filter(person => places[person.work]?.urbanExtension && ['worker', 'owner'].includes(person.kind))
    .map(person => person.work))
  return routes.flatMap(route => {
    const { from, to, item, target, weight } = route
    if (!assets[from]?.active || !assets[to]?.active || availableUtility(state, 'power', from) < route.energy
      || nightWorkRestricted(state, from, time) || nightWorkRestricted(state, to, time)) return []
    if (places[to].urbanExtension && !suburbanStaff.has(to)) return []
    const balance = industryStock(state, to, item)
    const reserved = claims.filter(claim => claim.from === from && claim.item === item && !claim.cargo)
      .reduce((sum, claim) => sum + claim.units, 0)
    const incoming = claims.filter(claim => claim.to === to && claim.item === item)
      .reduce((sum, claim) => sum + claim.units, 0)
    const localReserve = to === harborId && item === 'firmware' ? 6 : 0
    const forProjects = resources[item]?.source === from ? projectOrders[item] ?? 0 : 0
    const stock = industryStock(state, from, item) - reserved - localReserve - forProjects
    const destinationLimit = to === 'landfill_east' ? Math.min(target, landfillCapacity(state) - industry.disposed) : target
    const room = destinationLimit - balance - incoming
    const restockToys = item === 'toys' && goodsMarkets.includes(to) && balance < 0.3
    const toyMaterials = to === 'furniture_works' && (item === 'fabric' || item === 'timber') && balance < 0.36
      && industryStock(state, to, 'toys') < 0.5
    const units = Math.min(maxCargo, stock, room, item === 'vehicles' ? 3 : toyMaterials && toysOut ? 3 : Infinity)
    if (units < (item === 'vehicles' ? 1 : item === 'refuse' || item === 'residue' ? 2 : restockToys && toysOut ? 0.55 : 1.4)) return []
    const guaranteedOrder = continuityOrder(state, item, to, balance)
    const payable = wholesaleCapacity(state, from, to, item, units, undefined, true, guaranteedOrder)
    const canConsign = consignmentGoods.has(item) && goodsMarkets.includes(to) && balance < 3
    if (payable < (item === 'vehicles' ? 1 : epsilon) && !canConsign && !publicOrder(state, from, to, item, balance, units, payable)) return []
    const maintenanceUrgency = item === 'parts' && balance + incoming < 1.4 && essentialMaintenance(to)
      ? Math.max(0, 65 - assets[to].condition) * 2.2 : 0
    const packagingUrgency = item === 'essentials' && criticalPackaging.has(to) && balance + incoming < 0.7 ? 52 : 0
    return [{ ...route, units: item === 'vehicles' ? Math.floor(units) : units,
      priority: weight + (item === 'refuse' ? Math.min(25, stock) : Math.min(32, 32 * room / target))
        + (item === 'essentials' && goodsMarkets.includes(to) && balance < 1 ? 16 : 0)
        + (guaranteedOrder ? 13 : 0) + (canConsign && balance < 0.8 ? 8 : 0)
        + (restockToys ? toysOut ? 35 : 9 : 0) + (toyMaterials && toysOut ? 27 : 0)
        + (item === 'parts' && assets[to].condition < 63 ? 22 : 0) + maintenanceUrgency + packagingUrgency
        + shortagePriority(state, route, balance + incoming) }]
  })
}

export function industryOffers(state, person, time = state.time) {
  if (!qualifies(state, person, time) || state.urban.industry.claims[person.id] || state.urban.food.claims[person.id]) return []
  return driversRoutes(state, person, time).sort((a, b) => {
    const effective = route => route.priority - Math.hypot(places[route.from].x - person.x, places[route.from].z - person.z) * 0.09
    return effective(b) - effective(a)
  }).slice(0, 3).map(route => ({
    id: 'industry-haul:' + route.id, industryRoute: route.id, nodeId: 'industry-haul', destination: route.from,
    label: `从${places[route.from].name}装运${goods[route.item].name}`, duration: 12, bonus: 56 + route.priority * 0.38,
    source: `${places[route.to].name}补货工单`,
  }))
}

export function claimIndustry(state, person, option, time = state.time) {
  const { claims } = state.urban.industry
  if (!qualifies(state, person, time) || claims[person.id] || state.urban.food.claims[person.id]) return null
  const route = driversRoutes(state, person, time).find(item => item.id === option.industryRoute)
  if (!route) return null
  const trucks = new Set(Object.values(claims).map(claim => claim.truck))
  let truck = 1
  while (trucks.has('industry-' + truck)) truck++
  return claims[person.id] = { ...route, truck: 'industry-' + truck, cargo: 0, reserve: !regularDriver(person) }
}

export function loadIndustry(state, person, summarized = false, time = state.time) {
  const claim = state.urban.industry.claims[person.id]
  if (!claim || claim.cargo || (!summarized && !atSite(person, claim.from))
    || availableUtility(state, 'power', claim.from) < claim.energy || nightWorkRestricted(state, claim.from, time)) return null
  const cargo = takeGoods(state, claim.from, claim.item, claim.units, true)
  claim.cargo = cargo.units
  claim.lots = cargo.lots
  if (claim.cargo <= epsilon) return null
  drawUtility(state, 'power', claim.from, claim.energy)
  if (!ungraded.has(claim.item)) inspect(state, 'dispatch', { place: claim.from, item: claim.item, units: claim.cargo, person,
    time, reason: '核对货物、可用库存及装车供电', batches: cargo.lots.map(lot => lot.id), sources: cargo.lots.flatMap(lot => lot.sources) })
  return claim
}

export function deliverIndustry(context, person, summarized = false, time = context.state.time) {
  const { state } = context
  const industry = state.urban.industry
  const claim = industry.claims[person.id]
  if (!claim?.cargo || (!summarized && !atSite(person, claim.to)) || nightWorkRestricted(state, claim.to, time)) return false
  const stocked = industryStock(state, claim.to, claim.item)
  const room = inventoryLimits[claim.to][claim.item] - stocked
  const requested = Math.min(claim.cargo, Math.max(0, room))
  const ordinary = wholesaleCapacity(state, claim.from, claim.to, claim.item, requested, undefined, true)
  const townOrder = publicOrder(state, claim.from, claim.to, claim.item, stocked, requested, ordinary)
  const publicPurchase = townOrder > epsilon
  const payable = publicPurchase ? townOrder : wholesaleCapacity(state, claim.from, claim.to, claim.item, requested, undefined, false,
    continuityOrder(state, claim.item, claim.to, stocked))
  const paidUnits = claim.item === 'vehicles' ? Math.floor(payable) : payable
  const consigned = consignmentGoods.has(claim.item) && goodsMarkets.includes(claim.to) && stocked + paidUnits < 3
    ? Math.min(12, requested - paidUnits) : 0
  const amount = paidUnits + consigned
  if (amount <= epsilon) {
    if (room > epsilon) industry.blockedInvoices++
    if (!ungraded.has(claim.item)) inspect(state, 'arrival', { place: claim.to, item: claim.item, units: claim.cargo, person,
      time, passed: false, reason: room > epsilon ? '结算资金不足，退回原仓' : '收货仓满，退回原仓', sources: [claim.from] })
    return false
  }
  const lots = splitLots(claim.lots ?? [], paidUnits)
  if (consigned > epsilon) {
    const deferred = splitLots(claim.lots ?? [], consigned)
    if (!deferred.length) deferred.push({ id: `存量-${claim.from}-${claim.item}`, units: consigned, sources: [claim.from] })
    for (const lot of deferred) lot.consignmentSource = claim.from
    lots.push(...deferred)
    recordConsignment(state, claim.from, claim.to, claim.item, consigned, person)
  }
  store(state, claim.to, claim.item, amount, lots)
  if (paidUnits > epsilon) settleWholesale(state, claim.from, claim.to, claim.item, paidUnits, person, publicPurchase ? 'treasury' : undefined)
  claim.cargo -= amount
  industry.moved[claim.item] = (industry.moved[claim.item] ?? 0) + amount
  const check = !ungraded.has(claim.item) && inspect(state, 'arrival', { place: claim.to, item: claim.item, units: amount, person,
    time, reason: '到场复核、签收并结算', batches: lots.map(lot => lot.id), sources: [claim.from, ...lots.flatMap(lot => lot.sources)] })
  const receipt = { residentId: person.id, name: person.name, from: claim.from, to: claim.to, item: claim.item, amount, time, summarized,
    publicPurchase, consigned, reserve: Boolean(claim.reserve), checkId: check?.id, batches: check ? lots.map(lot => lot.id) : [] }
  if (claim.reserve) person.career.lastReserveFreightDay = Math.floor(time / DAY)
  industry.receipts.unshift(receipt)
  industry.deliveryRecords[claim.id] = receipt
  logSiteActivity(state, claim.from, 9, time)
  logSiteActivity(state, claim.to, 7, time)
  if (industry.receipts.length > 28) industry.receipts.pop()
  cancelIndustry(state, person)
  return true
}

export function cancelIndustry(state, person, lost = false) {
  const claims = state.urban.industry.claims
  const claim = claims[person.id]
  if (!claim) return
  if (claim.cargo && !lost) store(state, claim.from, claim.item, claim.cargo, claim.lots)
  delete claims[person.id]
}

export function runDailyIndustryFreight(context, workers, budgets, routeDistance, time, positions) {
  const { state } = context
  const drivers = workers.filter(person => qualifies(state, person, time) && !state.urban.food.claims[person.id] && (budgets.get(person.id) ?? 0) > 45)
    .sort((a, b) => Number(regularDriver(b)) - Number(regularDriver(a)))
  if (!drivers.length) return
  const blocked = new Set(state.urban.blocked)
  for (const person of drivers) {
    const origin = positions.get(person.id) ?? person.home
    const route = driversRoutes(state, person, time).map(candidate => {
      const { from, to } = candidate
      const travel = places[from].urbanExtension || places[to].urbanExtension
        ? drivingMinutes(routeBetween(origin, from, 'car', blocked), 4.6) + drivingMinutes(routeBetween(from, to, 'car', blocked), 6.2)
        : routeDistance(origin, from, 'car') / 4.6 + routeDistance(from, to, 'car') / 6.2
      return { ...candidate, travel: travel + 22 }
    }).filter(candidate => candidate.travel <= budgets.get(person.id))
      .sort((a, b) => b.priority - a.priority - (b.travel - a.travel) * 0.24)[0]
    if (!route || !claimIndustry(state, person, { industryRoute: route.id }, time)) continue
    if (loadIndustry(state, person, true, time)) {
      deliverIndustry(context, person, true, time)
      budgets.set(person.id, budgets.get(person.id) - route.travel)
      positions.set(person.id, route.to)
      person.workAttendance += route.travel
    }
    cancelIndustry(state, person)
  }
}

export function buyEssentials(state, person, place) {
  return buyHouseholdGood(state, person, place, 'essentials')
}

export const householdGoods = {
  essentials: { label: '卫生纸品与日用耗材', price: 0.96, wear: 0.035, reorder: 0.18 },
  clothing: { label: '换季衣物', price: 2.75, wear: 0.010, reorder: 0.22 },
  furniture: { label: '家用器具', price: 4.20, wear: 0.0032, reorder: 0.18 },
  toys: { label: '儿童玩具', price: 3.60, wear: 0.004, reorder: 0.15, maxAge: 11 },
}

export function householdGoodQuantity(state, person, place, item, recipient, savings = person.career.savings) {
  const spec = householdGoods[item]
  if (!spec || !recipient || !goodsMarkets.includes(place) || savings < spec.price * 0.15) return 0
  if (item === 'toys' && (person.age < 18 || recipient.age > spec.maxAge || person.home !== recipient.home
    || !recipient.parents.includes(person.id) || person.provisions.carriedToys?.some(parcel => parcel.recipientId === recipient.id))) return 0
  return Math.min(Math.max(0, 1 - (recipient.provisions[item] ?? 0)), savings / spec.price, industryStock(state, place, item))
}

export function buyHouseholdGood(state, person, place, item, recipient = person, carriesHome = false) {
  const needed = householdGoodQuantity(state, person, place, item, recipient)
  if (needed <= epsilon) return 0
  const spec = householdGoods[item]
  const balance = recipient.provisions[item] ?? 0
  const sale = takeGoods(state, place, item, needed, true)
  const amount = sale.units
  if (amount <= epsilon) return 0
  const paid = householdPurchase(state, person, place, amount * spec.price, item, amount, recipient.id)
  const deferred = {}
  for (const lot of sale.lots) if (lot.consignmentSource) deferred[lot.consignmentSource] = (deferred[lot.consignmentSource] ?? 0) + lot.units
  for (const [origin, units] of Object.entries(deferred)) settleConsignment(state, person, place, origin, item, paid * units / amount, units)
  if (item !== 'toys' || !carriesHome) recipient.provisions[item] = balance + amount
  const recent = recipient.provisions.householdPurchases ??= {}
  if (item === 'clothing' && (recent[item] || balance > 0) && balance <= spec.reorder) {
    const textile = Math.min(amount * 0.59, Math.max(0, 24 - industryStock(state, place, 'textiles')))
    store(state, place, 'textiles', textile)
  }
  recent[item] = { time: state.time, place, amount, paid, residentId: person.id, name: person.name, recipientId: recipient.id }
  if (item === 'toys') {
    if (carriesHome) (person.provisions.carriedToys ??= []).push(recent[item])
    else recordToyArrival(state, person, recipient, recent[item])
  }
  const check = inspect(state, 'retail', { place, item, units: amount, person, reason: '核对可售库存及实际付款',
    batches: sale.lots.map(lot => lot.id), sources: sale.lots.flatMap(lot => lot.sources) })
  recent[item].checkId = check.id
  if (item === 'essentials') {
    recipient.provisions.lastEssentials = recent[item]
    state.urban.industry.peopleSupplied += amount
    store(state, place, 'paper_recovery', Math.min(amount * 0.32, Math.max(0, 22 - industryStock(state, place, 'paper_recovery'))))
  }
  const purchased = state.urban.industry.retail[item] ??= { units: 0, occasions: 0, revenue: 0 }
  purchased.units += amount
  purchased.occasions++
  purchased.revenue += paid
  purchased.last = recent[item]
  return amount
}

function recordToyArrival(state, adult, child, parcel) {
  parcel.deliveredAt = state.time
  parcel.trigger = { type: 'toy-home-delivery', time: state.time, actorId: adult.id, actorName: adult.name, place: child.home,
    actorAction: `从${places[parcel.place].name}买玩具并带回家`, decisionId: state.era ? null : adult.plan?.id ?? null }
  const receipts = [child.provisions.householdPurchases?.toys, state.urban.industry.retail.toys?.last]
  for (const receipt of receipts) {
    if (receipt?.time === parcel.time && receipt.residentId === parcel.residentId && receipt.recipientId === parcel.recipientId) {
      receipt.deliveredAt = parcel.deliveredAt
      receipt.trigger = parcel.trigger
    }
  }
  growthEvent(child, state.time, '收到家用玩具', `${adult.name}从${places[parcel.place].name}购入并带回家 ${parcel.amount.toFixed(2)} 套`,
    adult.id, parcel.amount)
}

export function deliverHouseholdToys(state, adult, lookup, summarized = false) {
  if (!adult.provisions.carriedToys?.length || !summarized && (adult.mode !== 'idle' || adult.location !== adult.home)) return 0
  let delivered = 0
  adult.provisions.carriedToys = adult.provisions.carriedToys.filter(parcel => {
    const child = lookup(parcel.recipientId)
    if (child && child.home !== adult.home) return true
    if (child) {
      child.provisions.toys = (child.provisions.toys ?? 0) + parcel.amount
      recordToyArrival(state, adult, child, parcel)
      delivered += parcel.amount
    }
    return false
  })
  return delivered
}

export const vehiclePrice = 126
export const vehicleServicePrice = 2.45
export const vehicleDealer = 'car_dealer'
export const vehicleChargeCapacity = 1.24
export const drivingEnergy = meters => meters * 0.00019
const vehicleWearPerMeter = 0.000000032
const vehicleLifetimeMeters = 200_000_000

export function driveState(person) {
  return person.electricCar ??= { charge: 0.88, condition: 0.87, travelled: 0 }
}

function vehicleLife(state, person) {
  const drive = driveState(person)
  const age = state.time - (drive.deliveredAt ?? person.career.lastCar ?? 0)
  return Math.max(age / (13 * YEAR_DAYS * DAY), drive.travelled / vehicleLifetimeMeters)
}

export const vehicleNeedsReplacement = (state, person) => Boolean(person.car) && vehicleLife(state, person) >= 1
export const roadworthyCar = (state, person) => Boolean(person.car) && driveState(person).condition > 0.39 && vehicleLife(state, person) < 1.45

export function chargeCar(state, person, location) {
  if (!person.car) return 0
  const drive = driveState(person)
  const used = drawUtility(state, 'power', location, Math.max(0, vehicleChargeCapacity - drive.charge))
  if (used > 0) {
    drive.charge += used
    drive.lastCharge = { place: location, time: state.time, kwh: used }
    state.urban.industry.services.carCharging = (state.urban.industry.services.carCharging ?? 0) + used
  }
  return used
}

export function driveCar(person, distance) {
  const drive = driveState(person)
  drive.charge = Math.max(0, drive.charge - drivingEnergy(distance))
  drive.travelled += distance
  drive.condition = Math.max(0.38, drive.condition - distance * vehicleWearPerMeter)
}

export function serviceCar(state, person) {
  if (!person.car || person.career.savings < vehicleServicePrice || industryStock(state, vehicleDealer, 'parts') < 0.29
    || availableUtility(state, 'power', vehicleDealer) < 0.13 || vehicleLife(state, person) >= 1.45) return false
  const drive = driveState(person)
  useGoods(state, vehicleDealer, 'parts', 0.29)
  drawUtility(state, 'power', vehicleDealer, 0.13)
  const paid = householdPurchase(state, person, vehicleDealer, vehicleServicePrice, '汽车检修', 1)
  drive.condition = 0.94
  drive.lastService = { time: state.time, place: vehicleDealer, paid, parts: 0.29 }
  state.urban.industry.services.privateServices = (state.urban.industry.services.privateServices ?? 0) + 1
  return true
}

export function powerTransit(state, minutes, buses) {
  const service = state.urban.industry.services
  if (minutes <= 0) return service.traction ?? 1
  const demand = minutes * buses * 0.004
  const reserve = service.battery ?? 12
  const supply = drawUtility(state, 'power', 'transit_depot', demand + Math.min(minutes * 0.008, 16 - reserve))
  const covered = Math.min(demand, supply + reserve)
  service.battery = Math.min(16, Math.max(0, reserve + supply - covered))
  service.traction = demand ? covered / demand : 1
  service.transit = Math.max(24, service.transit - minutes * service.traction * 0.00089)
  service.busEnergy = (service.busEnergy ?? 0) + covered
  return service.traction
}

export function vehicleInStock(state, person, savings = person.career.savings) {
  return (!person.car || vehicleNeedsReplacement(state, person)) && person.kind === 'worker' && person.age >= 23 && person.age < 65
    && savings >= vehiclePrice + 42 && state.urban.assets[vehicleDealer].active
    && industryStock(state, vehicleDealer, 'vehicles') >= 1
}

export function sellVehicle(state, person, space) {
  if (!space || !vehicleInStock(state, person) || availableUtility(state, 'power', vehicleDealer) < 0.018) return false
  const replacement = person.car
  useGoods(state, vehicleDealer, 'vehicles', 1)
  householdPurchase(state, person, vehicleDealer, vehiclePrice, 'vehicles', 1)
  person.car = true
  person.electricCar = { charge: 0.88, condition: 0.96, travelled: 0, deliveredAt: state.time }
  person.parking = space
  person.career.lastCar = state.time
  state.urban.industry.services.privateSales++
  if (replacement) {
    store(state, vehicleDealer, 'scrap', 1.8)
    state.urban.industry.services.privateReplacements = (state.urban.industry.services.privateReplacements ?? 0) + 1
  }
  return true
}

export function communicationOnline(state) {
  const time = state.urban.industry.services.connectedAt
  return time != null && Math.abs(state.time - time) < (state.era ? 1440 : 260)
    && availableUtility(state, 'power', 'data_exchange') >= 0.02
}
