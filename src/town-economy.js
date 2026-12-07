import { districts, places } from './world-data.js'
import { DAY_MINUTES } from './demographic-rates.js'
import { availableUtility, drawUtility, generationConnection } from './utility-network.js'
import { fiberWorksites, foodProcessors, foodVolume, foodStorageCapacity, foodWorksites, foodWorkStatus, runFiberProduction, runFoodProduction } from './food-chain.js'
import { availableStock, resources, withdraw } from './town-materials.js'
import { factories, industrialDemand, industryStock, isIndustryWork, runIndustry, useGoods } from './urban-industry.js'
import { chargeRoom, generationRate, powerPlants, powerPotential, registerGeneration, riverCapacity, storageLimits, treatWastewater } from './urban-utilities.js'
import { healthSites } from './care-data.js'
import { logSiteActivity } from './town-land-use.js'
import { certifyOutput, packLots } from './quality-control.js'
import { runHarborShift } from './harbor.js'
import { runServerShift } from './digital-services.js'
import { harborId } from './port-data.js'

export { availableStock, resources, returnStock, withdraw } from './town-materials.js'

const makeTotals = (value) => Object.fromEntries(Object.entries(resources).map(([id, resource]) => [id, value(resource)]))
export const productionSites = ['solar_west', 'wind_ridge', 'hydro_river', 'river_intake', 'well_north', 'waterworks', 'wastewater_plant',
  'waste_sort', 'biogas_plant', 'server_room', harborId, ...foodWorksites, ...fiberWorksites, 'forestry_west', 'quarry_west', 'workshop_east', ...Object.keys(factories),
  'landfill_east', 'transit_depot', 'data_exchange']
const rawAtWorkshop = new Set(['ore', 'stone', 'timber'])
const waterRate = 1.58
const priorityMaintenance = new Set(['market', 'meal', 'logistics'])
const outputs = {
  solar_west: ['power'], waterworks: ['water'],
  forestry_west: ['timber'], quarry_west: ['stone', 'ore'],
  workshop_east: ['concrete', 'steel', 'pipes', 'fixtures'],
}
const label = { solar_west: '运行光伏电站', waterworks: '抽水与净化', forestry_west: '采伐与林地管护',
  quarry_west: '采选石料和矿料', workshop_east: '加工建筑材料' }

export function createEconomy() {
  return {
    stock: makeTotals(resource => resource.reserve),
    produced: makeTotals(() => 0), consumed: makeTotals(() => 0),
    lastProduction: {}, lastMaintenance: {}, forest: 360, deposit: 220000,
    security: Object.fromEntries(Object.keys(districts).map(id => [id, { total: 0, last: null }])),
  }
}

function produce(state, person, id, rate, minutes, inputs = {}, reserveLimit = Infinity) {
  const economy = state.urban.economy
  const utility = kind => kind === 'power' || kind === 'water'
  const at = person.work
  let amount = Math.min(rate * minutes, resources[id].capacity - economy.stock[id], reserveLimit)
  for (const [source, ratio] of Object.entries(inputs)) {
    const input = utility(source) ? availableUtility(state, source, at)
      : at === 'workshop_east' && rawAtWorkshop.has(source) ? industryStock(state, at, source) : economy.stock[source]
    amount = Math.min(amount, input / ratio)
  }
  if (amount <= 0) return 0
  for (const [source, ratio] of Object.entries(inputs)) {
    if (utility(source)) drawUtility(state, source, at, amount * ratio)
    else if (at === 'workshop_east' && rawAtWorkshop.has(source)) useGoods(state, at, source, amount * ratio)
    else withdraw(state, source, amount * ratio)
  }
  if (!utility(id)) {
    const lot = certifyOutput(state, person, id, amount, at === 'workshop_east' ? 'production' : 'raw')
    if (!lot) return amount
    packLots(state, at, id, [lot])
  }
  economy.stock[id] += amount
  economy.produced[id] += amount
  logSiteActivity(state, at, amount / rate)
  const day = Math.floor(state.time / DAY_MINUTES)
  const previously = economy.lastProduction[id]
  economy.lastProduction[id] = {
    residentId: person.id, name: person.name, placeId: person.work, day, time: state.time,
    amount: (previously?.day === day ? previously.amount : 0) + amount,
    intervalAmount: (previously?.time === state.time ? previously.intervalAmount ?? 0 : 0) + amount,
    summarized: Boolean(state.era),
  }
  return amount
}

const workshopRecipes = {
  concrete: [0.048, { stone: 0.7, water: 0.35, power: 0.23 }],
  steel: [0.035, { ore: 0.76, power: 0.55 }],
  pipes: [0.031, { steel: 0.45, power: 0.28 }],
  fixtures: [0.025, { steel: 0.38, timber: 0.32, power: 0.44 }],
}

export function sourceRequirements(state, id) {
  const inputs = id === 'food' ? ['water'] : id === 'water' ? ['power'] : Object.keys(workshopRecipes[id]?.[1] ?? {})
  const blocked = inputs.filter(input => (input === 'water' || input === 'power'
    ? availableUtility(state, input, resources[id].source)
    : rawAtWorkshop.has(input) ? industryStock(state, resources[id].source, input) : availableStock(state, input)) < 0.15)
  return { inputs, blocked }
}

export function maintainFacility(state, person, minutes) {
  const economy = state.urban.economy
  const facility = state.urban.assets[person.work]
  if (!facility?.active || !(person.kind === 'worker' || person.kind === 'owner')) return minutes
  const priority = productionSites.includes(person.work) || priorityMaintenance.has(places[person.work].service)
  const usableParts = industryStock(state, person.work, 'parts')
  const maintenanceRate = 0.0025
  const upkeep = Math.max(0, Math.min((priority ? 82 : 74) - facility.condition,
    minutes * (priority ? 0.13 : 0.05) * maintenanceRate, usableParts / 0.26))
  if (upkeep > 0) {
    const units = useGoods(state, person.work, 'parts', upkeep * 0.26)
    facility.condition += upkeep
    economy.lastMaintenance[person.work] = { residentId: person.id, name: person.name, time: state.time, units, item: 'parts', summarized: Boolean(state.era) }
  }
  return minutes - upkeep / maintenanceRate
}

export function runProduction(state, person, minutes, minuteOfDay, materialDemand) {
  const economy = state.urban.economy
  const productiveMinutes = maintainFacility(state, person, minutes) * (0.49 + state.urban.assets[person.work].condition * 0.0051)
  const weather = state.urban.weather
  const outdoors = Math.max(0, 1 - weather.severity * 0.77)
  const at = person.work
  const river = state.urban.infrastructure.river
  const time = state.era ? Math.floor(state.time / DAY_MINUTES) * DAY_MINUTES + minuteOfDay : state.time
  if (at === harborId) return runHarborShift(state, person, productiveMinutes, time)
  if (at === 'server_room') return runServerShift(state, person, productiveMinutes, time)
  if (foodWorksites.includes(at)) {
    runFoodProduction(state, person, productiveMinutes)
    return
  }
  if (fiberWorksites.includes(at)) {
    runFiberProduction(state, person, productiveMinutes)
    return
  }
  if (isIndustryWork(at)) {
    runIndustry(state, person, productiveMinutes, minuteOfDay)
    return
  }
  if (powerPlants[at]) {
    const line = generationConnection(state, at)
    if (line.fault) return
    const limit = Math.min(line.spare * storageLimits.efficiency, chargeRoom(state), at === 'biogas_plant' ? river.gas * 1.1 : Infinity)
    const amount = produce(state, person, 'power', powerPotential(state, at, minuteOfDay) * storageLimits.efficiency,
      productiveMinutes, {}, limit)
    if (amount > 0) {
      if (at === 'biogas_plant') river.gas -= amount / 1.1
      registerGeneration(state, at, amount)
      line.spare -= amount / storageLimits.efficiency
      line.flow += amount / storageLimits.efficiency
    }
    return
  }
  switch (at) {
    case 'river_intake': {
      const amount = Math.min(riverCapacity.raw - river.raw, 3.35 * river.flow * (1 - river.turbidity * 0.34) * productiveMinutes,
        availableUtility(state, 'power', at) / 0.045)
      drawUtility(state, 'power', at, amount * 0.045)
      river.raw += amount
      river.pumped += amount
      break
    }
    case 'well_north': {
      if (river.raw > 420 && weather.severity < 0.62) break
      const amount = Math.min(riverCapacity.raw - river.raw, river.well, productiveMinutes * 0.74, availableUtility(state, 'power', at) / 0.12)
      drawUtility(state, 'power', at, amount * 0.12)
      river.well -= amount
      river.raw += amount
      break
    }
    case 'waterworks': {
      const amount = produce(state, person, 'water', waterRate * (1 - river.turbidity * 0.30), productiveMinutes,
        { power: 0.20 + river.turbidity * 0.045 }, river.raw * 0.94)
      river.raw -= amount / 0.94
      break
    }
    case 'wastewater_plant': {
      const amount = Math.min(river.sewage, productiveMinutes * 1.10, availableUtility(state, 'power', at) / 0.08)
      drawUtility(state, 'power', at, amount * 0.08)
      treatWastewater(state, amount)
      break
    }
    case 'forestry_west':
      economy.forest -= produce(state, person, 'timber', 0.048 * outdoors, productiveMinutes, {}, economy.forest)
      break
    case 'quarry_west':
      economy.deposit -= produce(state, person, 'stone', 0.061 * outdoors, productiveMinutes, {}, economy.deposit)
      economy.deposit -= produce(state, person, 'ore', 0.035 * outdoors, productiveMinutes, {}, economy.deposit)
      break
    case 'workshop_east':
      if (economy.stock.fixtures < 24 && availableUtility(state, 'power', at) > 0.15) {
        const limit = Math.min(industryStock(state, at, 'parts'), availableUtility(state, 'power', at) / 0.24)
        const fixed = produce(state, person, 'fixtures', 0.021, productiveMinutes, { power: 0.24 }, limit)
        useGoods(state, at, 'parts', fixed)
      }
      for (const [id, [rate, inputs]] of Object.entries(workshopRecipes)) {
        const target = Math.min(resources[id].capacity, 8 + (materialDemand[id] ?? 0) * 1.25 + industrialDemand(state, id))
        if (economy.stock[id] < target) produce(state, person, id, rate, productiveMinutes, inputs, target - economy.stock[id])
      }
      break
  }
}

export function utilityOutput(state, kind, place = kind === 'water' ? 'waterworks' : 'solar_west') {
  if (kind === 'power') {
    return {
      rated: places[place].jobs * (powerPlants[place] ?? 0), current: generationRate(state, place),
      summarized: Boolean(state.urban.infrastructure.grid.meters[place]?.summarized),
    }
  }
  const meter = state.urban.economy.lastProduction[kind]
  const recent = meter?.time === state.time
  return {
    rated: places[place].jobs * waterRate,
    current: recent ? meter.intervalAmount / (meter.summarized ? DAY_MINUTES : 1) : 0,
    summarized: recent && meter.summarized,
  }
}

export function productionShift(state, workplace) {
  if (workplace === harborId) {
    const order = state.urban.harbor.order
    return { label: '处理船单与港务交接', bonus: order ? 126 : 102, source: order ? `${order.vessel}的查验与装卸班次` : '港口备货和进港值班' }
  }
  if (workplace === 'server_room') return { label: '巡检机柜、冷却与不间断电源', bonus: 30, source: '机房运行和计算任务' }
  if (fiberWorksites.includes(workplace)) return { label: workplace === 'flax_farm' ? '收割和梳理亚麻纤维' : '喂养羊群并分拣羊毛', bonus: 28, source: '纺织原料供给班次' }
  if (healthSites[workplace]) {
    const waiting = state.urban.healthcare.facilities[workplace].waiting
    return { label: '值班接诊与服务', bonus: waiting ? 27 + Math.min(24, waiting * 3) : 17, source: waiting ? '现场有人等候服务' : '当班医疗服务' }
  }
  if (foodWorksites.includes(workplace)) {
    const { needs } = foodWorkStatus(state, workplace)
    const short = foodVolume(state, workplace) < foodStorageCapacity(workplace, state) * 0.57
    return { label: workplace === 'feed_mill' ? '加工养殖饲料' : foodProcessors.includes(workplace) ? '完成当班食品加工' : '进行田间或养殖班次',
      bonus: needs.length ? 6 : short ? 44 : 13, source: needs.length ? `当前待补 ${needs.join('、')}` : '本地食品生产计划' }
  }
  if (powerPlants[workplace] || ['river_intake', 'well_north', 'wastewater_plant'].includes(workplace)) {
    const water = !powerPlants[workplace]
    const short = water ? state.urban.economy.stock.water < 180 : state.urban.economy.stock.power < 410
    return { label: workplace === 'river_intake' ? '运行取水泵' : workplace === 'well_north' ? '检查应急供水' : '运行设备',
      bonus: short ? 59 : 22, source: short ? '源站库存偏低' : '基础设施值班' }
  }
  if (isIndustryWork(workplace)) return { label: '执行生产与检修班次', bonus: 22, source: '在岗生产计划' }
  if (!outputs[workplace]) return null
  const shortages = outputs[workplace].filter(id => availableStock(state, id) < (resources[id].minimum ?? 5))
  const essential = ['solar_west', 'waterworks'].includes(workplace)
  return { label: label[workplace], bonus: shortages.length ? essential ? 60 : 35 : 13,
    source: shortages.length ? `${shortages.map(id => resources[id].name).join('、')}库存偏低` : '本地生产班次' }
}

export function patrol(state, resident, district, minutes) {
  if (minutes <= 0 || resident.work !== 'order_station') return
  const station = state.urban.economy.security[district]
  station.total += minutes
  station.last = { id: resident.id, name: resident.name, time: state.time }
}

export function securityCondition(state, id) {
  const last = state.urban.economy.security[id].last
  return last && state.time - last.time < 240 ? 1 : last && state.time - last.time < 1000 ? 0.68 : 0.42
}
