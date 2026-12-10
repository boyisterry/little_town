import { agriculturalLand, drivingMinutes, places, routeBetween } from './world-data.js'
import { calendarAt, DAY_MINUTES as DAY } from './demographic-rates.js'
import { setMood } from './population.js'
import { availableUtility, cookingPowerPerPortion, drawDispersedWater, drawKitchenPower, drawUtility, kitchenPower, transferWater, waterPoints } from './utility-network.js'
import { discardStoredWater, returnWater } from './urban-utilities.js'
import { addFoodWaste, industryStock, recordIndustrialProduction, useGoods } from './urban-industry.js'
import { householdPurchase, recordConsignment, settleConsignment, settleWholesale, wholesaleCapacity } from './town-finance.js'
import { inspect } from './quality-control.js'
import { guardiansOf } from './family-care.js'
import { addGrowthExperience } from './resident-development.js'

export const foodTypes = {
  grain: { name: '谷物', days: 19, price: 0.046, weight: 0.31, nutrition: 'staple' },
  vegetable: { name: '蔬菜', days: 5, price: 0.062, weight: 0.20, nutrition: 'vegetable', fresh: true },
  legume: { name: '豆类', days: 15, price: 0.059, weight: 0.10, nutrition: 'protein' },
  fruit: { name: '水果', days: 7, price: 0.079, weight: 0.12, nutrition: 'fruit', fresh: true },
  pork: { name: '猪肉', days: 4, price: 0.089, weight: 0.05, nutrition: 'protein', fresh: true },
  beef: { name: '牛肉', days: 4, price: 0.104, weight: 0.04, nutrition: 'protein', fresh: true },
  poultry: { name: '禽肉', days: 4, price: 0.087, weight: 0.045, nutrition: 'protein', fresh: true },
  fish: { name: '鱼类', days: 3, price: 0.094, weight: 0.045, nutrition: 'protein', fresh: true },
  egg: { name: '蛋类', days: 8, price: 0.076, weight: 0.035, nutrition: 'protein', fresh: true },
  dairy: { name: '乳品', days: 4, price: 0.081, weight: 0.055, nutrition: 'dairy', fresh: true },
}
export const foodSupplies = { ...foodTypes, feed: { name: '饲料', days: 24 } }
const coreProducers = {
  farm_north: { output: { grain: 0.77, legume: 0.23 }, rate: 0.78, water: 0.38, storage: 350 },
  orchard_west: { output: { fruit: 1 }, rate: 0.37, water: 0.37, storage: 205 },
  greenhouse_north: { output: { vegetable: 1 }, rate: 0.46, water: 0.25, power: 0.16, storage: 255 },
  poultry_south: { output: { poultry: 0.57, egg: 0.43 }, rate: 0.25, water: 0.21, power: 0.09, feed: 0.31, storage: 130 },
  pig_farm: { output: { pork: 1 }, rate: 0.22, water: 0.24, power: 0.10, feed: 0.42, storage: 120 },
  dairy_south: { output: { dairy: 0.77, beef: 0.23 }, rate: 0.29, water: 0.27, power: 0.12, feed: 0.39, storage: 155 },
  fishery_river: { output: { fish: 1 }, rate: 0.27, water: 0.31, power: 0.22, feed: 0.28, storage: 135 },
}
export const agriculturalCooperatives = {
  grain: 'farm_north', vegetable: 'greenhouse_north', fruit: 'orchard_west', dairy: 'dairy_south', pork: 'pig_farm', poultry: 'poultry_south',
}
const landYield = { grain: 26, vegetable: 36, fruit: 24, dairy: 12, pork: 24, poultry: 29 }
export const foodProducers = { ...coreProducers, ...Object.fromEntries(Object.entries(agriculturalLand).map(([id, land]) => {
  const template = coreProducers[agriculturalCooperatives[land.use]]
  return [id, { ...template, rate: template.rate * 1.45, storage: template.storage * 1.4, land: land.use,
    dailyYield: land.hectares * landYield[land.use] }]
})) }
export const foodWarehouses = Object.values(places).filter(place => place.foodWarehouse).map(place => place.id)
export const foodProcessors = ['feed_mill', 'processing_south', 'food_processor']
export const foodWorksites = [...Object.keys(foodProducers), ...foodProcessors]
export const foodInspectionFloor = id => foodProducers[id] ? 28 : foodProcessors.includes(id) ? 34 : 0
export const fiberWorksites = ['flax_farm', 'wool_ranch']
export const maxFoodPrice = Math.max(...Object.values(foodTypes).map(type => type.price))
const groups = Object.keys(foodTypes)
const farm = 'farm_north'
const depot = 'food_depot'
const coldstore = 'coldstore_south'
const mill = 'feed_mill'
const processor = 'food_processor'
const southProcessor = 'processing_south'
const rationProcessors = [processor, southProcessor]
const rationLimit = 75
const fleet = Array.from({ length: 11 }, (_, index) => `food-${index + 1}`)
export const foodRetailers = Object.values(places).filter(place => ['market', 'meal'].includes(place.service))
export const foodMarkets = foodRetailers.filter(place => place.service === 'market')
export const foodEateries = foodRetailers.filter(place => place.service === 'meal')
export const produceMarkets = foodMarkets.filter(place => place.produceMarket)
const batchSize = 86
const basketSize = 2.9
const minimumLoad = 12
const tiny = 0.00001
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const warehouseSize = { ...Object.fromEntries(Object.entries(foodProducers).map(([id, spec]) => [id, spec.storage])), wool_ranch: 70,
  [depot]: 490, [coldstore]: 430, [mill]: 240, [processor]: 205, [southProcessor]: 285 }
const storeSize = (id, state) => (warehouseSize[id] ?? (places[id].service === 'meal' ? 44 : 81) + places[id].capacity * 1.05)
  * (1 + ((state?.urban.assets[id]?.level ?? 1) - 1) * 0.22)
export const foodStorageCapacity = storeSize
const unitsOf = (batches, now) => batches.reduce((sum, batch) => sum + (batch.expires > now ? batch.units : 0), 0)
const atSite = (person, id) => person.mode === 'idle' && person.location === id
  && Math.hypot(person.x - places[id].x, person.z - places[id].z) < Math.max(places[id].width, places[id].depth) / 2 + 8

function makeBatches(amount, time, season = '春') {
  const weights = groups.map(id => foodTypes[id].weight * (id === 'fruit' && season === '冬' ? 0.36
    : id === 'vegetable' && season === '冬' ? 0.75 : id === 'fruit' && season === '夏' ? 1.32 : 1))
  const normal = weights.reduce((sum, weight) => sum + weight, 0)
  return groups.map((group, index) => ({ group, units: amount * weights[index] / normal,
    expires: (Math.floor(time / DAY) + foodTypes[group].days) * DAY }))
}

function storeBatches(stock, batches) {
  for (const batch of batches) {
    if (batch.units <= tiny) continue
    const existing = stock.find(item => item.group === batch.group && item.expires === batch.expires && item.origin === batch.origin
      && Boolean(item.raw) === Boolean(batch.raw) && Boolean(item.prepared) === Boolean(batch.prepared) && item.consignmentSource === batch.consignmentSource)
    if (existing) existing.units += batch.units
    else stock.push({ ...batch })
  }
}

export function createFoodChain(amount, time) {
  const sites = Object.fromEntries([...foodWorksites, 'wool_ranch', ...foodWarehouses, ...foodRetailers.map(place => place.id)]
    .map(id => [id, { batches: [], sold: 0, received: 0, sales: 0, used: 0, lost: 0, totalOutput: {}, last: null }]))
  const retail = foodRetailers.filter(place => !place.planned && !place.urbanExtension)
  const capacity = retail.reduce((sum, place) => sum + storeSize(place.id), 0)
  const primary = Math.min(storeSize(farm), amount * 0.22)
  const middle = Math.min(storeSize(depot), amount * 0.27)
  const south = Math.min(storeSize(coldstore), amount * 0.13)
  if (primary > tiny) sites[farm].batches = outputBatches(foodProducers[farm].output, primary, time)
  if (middle > tiny) sites[depot].batches = makeBatches(middle, time)
  if (south > tiny) sites[coldstore].batches = makeBatches(south, time)
  if (amount > tiny) {
    sites[mill].batches = outputBatches({ feed: 1 }, 44, time)
    sites.wool_ranch.batches = outputBatches({ feed: 1 }, 14, time)
    for (const [id, spec] of Object.entries(foodProducers)) if (spec.feed) sites[id].batches = outputBatches({ feed: 1 }, 12, time)
    for (const place of retail) sites[place.id].batches = makeBatches((amount - primary - middle - south) * storeSize(place.id) / capacity, time)
  }
  return { sites, claims: {}, receipts: [], spoilage: 0, householdSpoilage: 0, householdDiscarded: 0,
    purchases: 0, delivered: 0, meals: 0, fed: 0, processed: 0,
    retailDelivered: {}, homeCooked: 0, homeFresh: 0, dineOut: 0, marketBaskets: 0, day: null, lastDay: null }
}

export function upgradeFoodChain(food, time) {
  for (const [id, site] of Object.entries(createFoodChain(0, time).sites)) {
    food.sites[id] ??= site
    food.sites[id].totalOutput ??= {}
  }
  food.householdSpoilage ??= 0
  food.householdDiscarded ??= 0
  food.meals ??= 0
  food.fed ??= 0
  food.processed ??= 0
  food.retailDelivered ??= {}
  food.homeCooked ??= 0
  food.homeFresh ??= 0
  food.dineOut ??= 0
  food.marketBaskets ??= 0
  return food
}

export function initProvisions(person, time, opening = false) {
  person.provisions ??= {
    pantry: opening && person.age >= 6 ? makeBatches(0.78 + (person.traits.caution ?? 0) * 0.62, time) : [],
    bag: [],
    water: opening ? 0.23 : 0, thirst: 18, portions: Object.fromEntries(groups.map(id => [id, 0])),
    dietScore: 0.6, lastMeal: null, lastPurchase: null, lastWater: null, powerRestUntil: 0,
  }
  person.provisions.bag ??= []
  person.provisions.homeWater ??= opening ? 0.23 : 0
  for (const group of groups) person.provisions.portions[group] ??= 0
  person.provisions.essentials ??= opening && person.age >= 12 ? 0.38 : 0
  person.provisions.clothing ??= opening ? 0.55 + (person.traits.caution ?? 0.4) * 0.36 : 0.35
  person.provisions.furniture ??= opening ? 0.58 : 0.26
}

export function pantryOwner(person, lookup) {
  const adult = person.age < 18 ? guardiansOf(person, lookup)[0] ?? person : person
  const partner = lookup(adult.partnerId)
  return partner?.home === adult.home && partner.partnerId === adult.id && partner.id < adult.id ? partner : adult
}

export function householdFoodMembers(person, lookup) {
  const owner = pantryOwner(person, lookup)
  const partner = lookup(owner.partnerId)
  const adults = partner?.home === owner.home && partner.partnerId === owner.id ? [owner, partner] : [owner]
  const children = new Set(adults.flatMap(adult => adult.children))
  return [...adults, ...[...children].map(lookup).filter(child => child?.age < 18 && pantryOwner(child, lookup) === owner)]
}

export const foodTarget = members => Math.min(5.45, 0.8 + members.reduce((sum, person) => sum + (person.age < 6 ? 0.48 : person.age < 12 ? 0.62 : 0.77), 0))

export function combinePantry(person, owner, time, state) {
  if (person === owner || person.home !== owner.home) return
  expireHouseholdBatches(state, person.home, person.provisions.pantry, time)
  storeBatches(owner.provisions.pantry, person.provisions.pantry)
  person.provisions.pantry.length = 0
  owner.provisions.homeWater += person.provisions.homeWater
  person.provisions.homeWater = 0
}

export const pantryAmount = (owner, time) => unitsOf(owner.provisions.pantry, time)
export const bagAmount = (owner, time) => unitsOf(owner.provisions.bag, time)
export const packedAmount = (person, time) => unitsOf(person.provisions.packedLunch ?? [], time)
export const freshAmount = (batches, time) => batches.reduce((sum, batch) =>
  sum + (batch.expires > time && freshReady(batch) ? batch.units : 0), 0)
export const freshStockAt = (state, place) => freshAmount(state.urban.food.sites[place]?.batches ?? [], state.time)
const mealPower = cookingPowerPerPortion
const mealWater = 0.035
export const hasCookingSupply = (power, water, reserve = 0) => power >= mealPower && water + reserve >= mealWater
export const cookingLimit = (power, water, reserve = 0) => Math.min(power / mealPower, (water + reserve) / mealWater)
export const reserveWaterForCooking = (portion, water) => Math.max(0, mealWater * portion - water)
export const availableFoodAmount = (batches, time, freshOnly = false, profile) => {
  let total = 0
  const accepts = foodFilter(freshOnly, profile)
  for (const batch of batches) if (batch.expires > time && accepts(batch)) total += batch.units
  return total
}
export const portionsNeedingCooking = (batches, time) => matchingStock(batches, time, batch => !batch.prepared)
export const foodVolume = (state, place) => unitsOf(state.urban.food.sites[place]?.batches ?? [], state.time)
export const foodAmount = (state, place) => {
  let total = 0
  for (const batch of state.urban.food.sites[place]?.batches ?? []) if (batch.expires > state.time && batch.group !== 'feed') total += batch.units
  return total
}

export function foodBreakdown(batches, time, readyOnly = false) {
  const grouped = Object.fromEntries(groups.map(id => [id, 0]))
  for (const part of batches) if (part.expires > time && (!readyOnly || (!part.raw && part.group !== 'feed'))) {
    grouped[part.group] = (grouped[part.group] ?? 0) + part.units
  }
  return grouped
}

export function foodStockAt(state, place) {
  return foodBreakdown(state.urban.food.sites[place]?.batches ?? [], state.time)
}

function outputBatches(mix, units, time, raw = false) {
  return Object.entries(mix).map(([group, share]) => ({ group, units: units * share, raw,
    expires: (Math.floor(time / DAY) + (raw ? 3 : foodSupplies[group].days)) * DAY }))
}

function recordOutput(state, worker, batches) {
  const place = worker.work
  const site = state.urban.food.sites[place]
  const stage = foodProducers[place] ? 'raw' : 'production'
  const passed = state.urban.assets[place].condition >= foodInspectionFloor(place)
  for (const batch of batches) {
    const result = inspect(state, stage, { place, item: batch.group, units: batch.units, person: worker, passed,
      reason: passed ? '核对食品来源、工序与保质时间' : '加工或储存设施状态低于检验线',
      sources: batch.origin ? [batch.origin] : [], batches: batch.lot ? [batch.lot] : [] })
    batch.origin ??= place
    batch.lot = result.id
  }
  if (!passed) {
    addFoodWaste(state, place, unitsOf(batches, state.time))
    return 0
  }
  storeBatches(site.batches, batches)
  for (const batch of batches) site.totalOutput[batch.group] = (site.totalOutput[batch.group] ?? 0) + batch.units
  const types = Object.fromEntries(batches.map(batch => [batch.group, batch.units]))
  if (site.last?.time === state.time && site.last.residentId === worker.id) {
    for (const batch of batches) site.last.types[batch.group] = (site.last.types[batch.group] ?? 0) + batch.units
  } else site.last = { residentId: worker.id, name: worker.name, time: state.time, types }
  return unitsOf(batches, state.time)
}

const feedOnly = item => item.group === 'feed'
const feedGrains = item => !item.prepared && (item.group === 'grain' || item.group === 'legume')
const rawAnimal = item => Boolean(item.raw)
const retailReady = item => !item.raw && item.group !== 'feed'
const sealedReady = item => retailReady(item) && Boolean(item.prepared)
const produceOnly = item => item.group === 'fruit' || item.group === 'vegetable'
const freshReady = item => retailReady(item) && (item.prepared || produceOnly(item) || item.group === 'dairy')
const foodProfiles = { staple: feedGrains, produce: produceOnly, protein: item => ['legume', 'pork', 'beef', 'poultry', 'fish', 'egg', 'dairy'].includes(item.group), sealed: sealedReady }
function foodFilter(freshOnly, profile) {
  const ready = freshOnly ? freshReady : retailReady
  const accepts = foodProfiles[profile]
  return accepts ? item => ready(item) && accepts(item) : ready
}
const matchingStock = (batches, time, accepts) => unitsOf(batches.filter(accepts), time)

function prepareRations(state, worker, minutes, site) {
  const { work: id } = worker
  const time = state.time
  const rate = 0.34
  const yieldRate = 0.92
  const amount = Math.min(minutes * rate, matchingStock(site.batches, time, feedGrains),
    availableUtility(state, 'water', id) / 0.19, availableUtility(state, 'power', id) / 0.25,
    industryStock(state, id, 'essentials') / 0.022, (rationLimit - matchingStock(site.batches, time, sealedReady)) / yieldRate)
  if (amount <= tiny) return null
  const input = takeBatches(site.batches, amount, time, 'grain', feedGrains)
  drawUtility(state, 'water', id, amount * 0.19)
  drawUtility(state, 'power', id, amount * 0.25)
  useGoods(state, id, 'essentials', amount * 0.022)
  const accepted = recordOutput(state, worker, input.map(batch => ({ ...batch, units: batch.units * yieldRate,
    prepared: true, raw: false, expires: time + DAY * 14 })))
  accountFood(state, amount - accepted)
  addFoodWaste(state, id, amount * (1 - yieldRate))
  state.urban.food.prepared = (state.urban.food.prepared ?? 0) + accepted
  state.urban.food.processed += amount
  return { time: amount / rate, units: accepted }
}

export function runFiberProduction(state, worker, minutes) {
  const place = worker.work
  const fleece = place === 'wool_ranch'
  const product = fleece ? 'wool' : 'flax'
  const wool = state.urban.food.sites.wool_ranch
  const time = state.time
  const weather = state.urban.weather
  const winter = calendarAt(time).season === '冬'
  const feed = fleece ? matchingStock(wool.batches, time, feedOnly) : Infinity
  const water = fleece ? 0.34 : 0.52
  const output = Math.min(minutes * (fleece ? 0.058 : 0.145 * (winter ? 0.31 : 1) * (1 - weather.severity * 0.56)),
    Math.max(0, 70 - industryStock(state, place, product)), availableUtility(state, 'water', place) / water, feed / 0.51)
  if (output <= tiny) return
  if (fleece) drawUtility(state, 'water', place, water * output)
  else drawDispersedWater(state, place, water * output)
  const inputs = { water: water * output }
  if (fleece) {
    const fed = takeBatches(wool.batches, output * 0.51, time, 'feed', feedOnly)
    inputs.feed = unitsOf(fed, time)
    state.urban.food.fed += inputs.feed
    addFoodWaste(state, place, output * 0.29)
  } else {
    const compost = useGoods(state, place, 'compost', output * 0.055)
    if (compost > tiny) inputs.compost = compost
  }
  recordIndustrialProduction(state, worker, product, output, inputs)
}

export function foodWorkStatus(state, id) {
  const spec = foodProducers[id]
  const site = state.urban.food.sites[id]
  if (!site) return { needs: [], output: [] }
  const needs = []
  if (state.urban.assets[id].condition < foodInspectionFloor(id)) needs.push('设备检修与复验')
  if (availableUtility(state, 'water', id) < 0.04) needs.push('净水')
  if ((spec?.power || foodProcessors.includes(id)) && availableUtility(state, 'power', id) < 0.04) needs.push('电力')
  if (spec?.feed && matchingStock(site.batches, state.time, feedOnly) < 0.05) needs.push('饲料')
  if (id === mill && matchingStock(site.batches, state.time, feedGrains) < 0.05) needs.push('谷物与豆类原料')
  if (id === processor || id === southProcessor) {
    if (matchingStock(site.batches, state.time, rawAnimal) < 0.05) needs.push(id === processor ? '鲜鱼原料' : '肉蛋乳原料')
    if (industryStock(state, id, 'essentials') < 0.03) needs.push('清洁包材')
  }
  return { needs, output: spec ? Object.keys(spec.output) : id === mill ? ['feed'] : id === processor ? ['fish'] : ['pork', 'beef', 'poultry', 'egg', 'dairy'] }
}

export function runFoodProduction(state, worker, minutes) {
  const id = worker.work
  const site = state.urban.food.sites[id]
  if (!site || !state.urban.assets[id]?.active || minutes <= 0) return 0
  const { food, economy, weather } = state.urban
  const time = state.time
  const spec = foodProducers[id]
  const room = Math.max(0, storeSize(id, state) - foodVolume(state, id))
  const water = availableUtility(state, 'water', id)
  const power = availableUtility(state, 'power', id)
  if (spec) {
    const season = calendarAt(time).season
    const irrigated = !spec.feed
    const outdoors = irrigated && id !== 'greenhouse_north' && spec.land !== 'vegetable'
    const seasonRate = season === '冬' ? (id === 'orchard_west' || spec.land === 'fruit' ? 0.20 : outdoors ? 0.58 : 0.89)
      : season === '秋' && outdoors ? 1.15 : 1
    const amended = !spec.feed && industryStock(state, id, 'compost') > 0.04
    const day = Math.floor(time / DAY)
    const harvested = site.harvest?.day === day ? site.harvest.units : 0
    const weatherRate = outdoors ? Math.max(0, 1 - weather.severity * 0.71) : 1
    const landCapacity = spec.dailyYield ? spec.dailyYield * seasonRate * weatherRate - harvested : Infinity
    const amount = Math.min(minutes * spec.rate * seasonRate * weatherRate
        * (amended ? 1.16 : 1), room, water / spec.water, spec.power ? power / spec.power : Infinity,
      spec.feed ? matchingStock(site.batches, time, feedOnly) / spec.feed : Infinity, landCapacity)
    if (amount <= tiny) return 0
    if (irrigated) drawDispersedWater(state, id, amount * spec.water)
    else drawUtility(state, 'water', id, amount * spec.water)
    if (spec.power) drawUtility(state, 'power', id, amount * spec.power)
    if (spec.feed) {
      const fed = takeBatches(site.batches, amount * spec.feed, time, 'feed', feedOnly)
      food.fed += unitsOf(fed, time)
      addFoodWaste(state, id, amount * 0.17)
    }
    if (amended) useGoods(state, id, 'compost', amount * 0.014)
    // The plot produced the crop even if inspection keeps it out of the market.
    if (spec.dailyYield) site.harvest = { day, units: harvested + amount }
    const accepted = recordOutput(state, worker, outputBatches(spec.output, amount, time, Boolean(spec.feed)))
    if (accepted <= tiny) return 0
    economy.stock.food += accepted
    economy.produced.food += accepted
    const previous = economy.lastProduction.food
    economy.lastProduction.food = { residentId: worker.id, name: worker.name, placeId: id, day, time,
      amount: accepted + (previous?.day === day ? previous.amount : 0), summarized: Boolean(state.era) }
    return accepted
  }
  if (!foodProcessors.includes(id)) return 0
  const rations = rationProcessors.includes(id) ? prepareRations(state, worker, minutes * 0.5, site) : null
  const feed = id === mill
  const accepts = feed ? feedGrains : rawAnimal
  const rate = feed ? 0.56 : 0.47
  const yieldRate = feed ? 0.88 : 0.93
  const amount = Math.min((minutes - (rations?.time ?? 0)) * rate, matchingStock(site.batches, time, accepts),
    availableUtility(state, 'water', id) / 0.18, availableUtility(state, 'power', id) / 0.19,
    feed ? 150 - matchingStock(site.batches, time, feedOnly) : industryStock(state, id, 'essentials') / 0.015)
  if (amount <= tiny) return rations?.units ?? 0
  const input = takeBatches(site.batches, amount, time, 'grain', accepts)
  drawUtility(state, 'water', id, amount * 0.18)
  drawUtility(state, 'power', id, amount * 0.19)
  if (!feed) useGoods(state, id, 'essentials', amount * 0.015)
  const accepted = recordOutput(state, worker, feed ? outputBatches({ feed: 1 }, amount * yieldRate, time)
    : input.map(item => ({ group: item.group, units: item.units * yieldRate, raw: false, origin: item.origin, lot: item.lot,
      expires: Math.min(item.expires + DAY, (Math.floor(time / DAY) + foodTypes[item.group].days) * DAY) })))
  accountFood(state, feed ? amount : amount - accepted)
  if (!feed) addFoodWaste(state, id, amount * (1 - yieldRate))
  food.processed += amount
  return accepted + (rations?.units ?? 0)
}

function accountFood(state, amount) {
  state.urban.economy.stock.food = Math.max(0, state.urban.economy.stock.food - amount)
  state.urban.economy.consumed.food += amount
}

function purge(batches, time) {
  let expired = 0
  for (let index = batches.length - 1; index >= 0; index--) {
    if (batches[index].expires > time) continue
    expired += batches[index].units
    batches.splice(index, 1)
  }
  return expired
}

function expireHouseholdBatches(state, place, batches, time) {
  const expired = purge(batches, time)
  if (state && expired > 0) {
    state.urban.food.householdSpoilage += expired
    addFoodWaste(state, place, expired)
  }
}

function carriedAt(state, person) {
  return !state?.era && person.mode === 'idle' && places[person.location] ? person.location : person.home
}

export function disposeProvisions(state, person) {
  const { provisions } = person
  const discard = (place, batches) => {
    expireHouseholdBatches(state, place, batches, state.time)
    const portions = unitsOf(batches, state.time)
    state.urban.food.householdDiscarded += portions
    addFoodWaste(state, place, portions)
    batches.length = 0
  }
  const at = carriedAt(state, person)
  discard(person.home, provisions.pantry)
  discard(at, provisions.bag)
  if (provisions.packedLunch) discard(at, provisions.packedLunch)
  discardStoredWater(state, person.home, provisions.homeWater)
  discardStoredWater(state, at, provisions.water)
  provisions.homeWater = provisions.water = 0
}

export function checkFoodStorage(state, minutes) {
  const { food } = state.urban
  let lost = 0
  let edibleLost = 0
  for (const [id, site] of Object.entries(food.sites)) {
    const chilled = matchingStock(site.batches, state.time, batch => foodTypes[batch.group]?.fresh)
    const demand = chilled > 0.1 ? minutes * (0.0032 + chilled * 0.000048) : 0
    const cooling = demand > tiny ? drawUtility(state, 'power', id, demand) / demand : 1
    if (cooling < 0.85) for (const batch of site.batches) {
      if (foodTypes[batch.group]?.fresh) batch.expires -= minutes * (1 - cooling) * (batch.raw || ['fish', 'dairy'].includes(batch.group) ? 3.5 : 1.7)
    }
    const feedLost = site.batches.reduce((sum, batch) => sum + (feedOnly(batch) && batch.expires <= state.time ? batch.units : 0), 0)
    const expired = purge(site.batches, state.time)
    site.lost += expired
    lost += expired
    edibleLost += expired - feedLost
    if (expired > 0) addFoodWaste(state, id, expired)
  }
  for (const claim of Object.values(food.claims)) if (claim.cargo) {
    const expired = purge(claim.cargo, state.time)
    lost += expired
    if (claim.kind !== 'feed') edibleLost += expired
    if (expired > 0) addFoodWaste(state, claim.to, expired)
  }
  food.spoilage += lost
  if (edibleLost > tiny) accountFood(state, edibleLost)
}

function takeBatches(stock, amount, time, preferred = 'grain', accepts = retailReady) {
  const existing = stock.filter(item => item.expires > time && accepts(item))
    .sort((a, b) => a.expires - b.expires)
  const ordered = [...new Set(existing.map(item => item.group))].sort((a, b) => Number(b === preferred) - Number(a === preferred))
  const taken = []
  let remaining = amount
  const perGroup = amount / Math.max(1, ordered.length)
  const take = (item, limit) => {
    const units = Math.min(item.units, limit, remaining)
    if (units <= tiny) return 0
    item.units -= units
    remaining -= units
    taken.push({ ...item, units })
    return units
  }
  for (const group of ordered) {
    let quota = perGroup * (group === preferred ? 1.18 : 0.97)
    for (const item of existing) if (item.group === group && quota > tiny) quota -= take(item, quota)
  }
  for (const item of existing) if (remaining > tiny) take(item, remaining)
  for (let index = stock.length - 1; index >= 0; index--) if (stock[index].units <= tiny) stock.splice(index, 1)
  return taken
}

export function projectFoodPortion(stock, amount, time, person, freshOnly = false, profile) {
  if (!(amount > tiny)) return { stock, portions: [], quantity: 0 }
  const available = stock.filter(batch => batch.expires > time).map(batch => ({ ...batch }))
  const portions = takeBatches(available, amount, time, preferredFood(person), foodFilter(freshOnly, profile))
  return { stock: available, portions, quantity: unitsOf(portions, time) }
}

const batchPrice = item => foodTypes[item.group].price + (item.prepared ? 0.028 : 0)
export const basketPrice = basket => basket.reduce((sum, item) => sum + batchPrice(item) * item.units, 0)

export function foodSupplyAlert(state) {
  const { food } = state.urban
  return food.shortageDays >= 1 || (food.recentFulfillment ?? 1) < 0.92
}

const recoveryStaff = { farm_north: 3, greenhouse_north: 2, orchard_west: 1, feed_mill: 1, food_depot: 1, coldstore_south: 1 }

export function foodRecoveryStaff(state, place) {
  const food = state.urban.food
  const shortfall = food.recoveryUntil > state.time
  if (places[place]?.agriculture) {
    const latest = food.sites[place]?.last?.time ?? 0
    const stalled = state.time - latest >= DAY * 18
    return 1 + Number(shortfall || stalled)
  }
  return shortfall ? recoveryStaff[place] ?? 0 : 0
}

function driverCanWork(state, person) {
  if (person.age < 18 || person.age >= 60 || person.kind !== 'worker' || person.siteTask
    || state.urban.industry.claims[person.id]) return false
  if (person.work === 'medical_store') return false
  if (person.work === 'freight_hub') {
    return (state.urban.food.shortageDays >= 2 || foodSupplyAlert(state))
      && (person.career.skills?.driving ?? 0) >= 18 && /货运司机/.test(person.role)
  }
  return /货运司机|采购员/.test(person.role)
}

const cargoFilter = { retail: retailReady, grain: feedGrains, raw: rawAnimal, feed: feedOnly, prepared: sealedReady }
const directGrowers = Object.keys(foodProducers).filter(id => !foodProducers[id].feed)
const farmRoutes = Object.entries(foodProducers).flatMap(([from, spec]) => spec.feed
  ? [{ from, to: from === 'fishery_river' ? processor : southProcessor, kind: 'raw' }, { from: mill, to: from, kind: 'feed' }]
  : foodWarehouses.map(to => ({ from, to, kind: 'retail' })))
const coldRoutes = [...farmRoutes, ...directGrowers.filter(from => foodProducers[from].output.grain)
  .flatMap(from => [mill, ...rationProcessors].map(to => ({ from, to, kind: 'grain' }))),
  { from: mill, to: 'wool_ranch', kind: 'feed' },
  ...foodWarehouses.flatMap(to => [processor, southProcessor].map(from => ({ from, to, kind: 'retail' })))]

function shipments(state, time, retailStaff) {
  if (time % DAY < 330 || time % DAY > 1200) return []
  const { food, assets } = state.urban
  const alert = foodSupplyAlert(state)
  const readyDemand = alert || state.urban.weather.severity >= 0.64
  const claims = Object.values(food.claims)
  if (claims.length >= fleet.length) return []
  const stocks = new Map()
  const stock = (id, kind) => {
    const key = `${id}/${kind ?? ''}`
    if (!stocks.has(key)) stocks.set(key, kind ? matchingStock(food.sites[id].batches, state.time, cargoFilter[kind]) : foodVolume(state, id))
    return stocks.get(key)
  }
  const waiting = id => claims.filter(claim => claim.to === id).reduce((sum, claim) => sum + claim.units, 0)
  const listed = []
  const add = (from, to, kind, priority) => {
    const loading = kind === 'feed' || kind === 'grain' ? 0.26 : 0.54
    if (!assets[from].active || !assets[to].active || availableUtility(state, 'power', from) < loading) return
    const count = claims.filter(claim => claim.from === from && !claim.cargo)
      .reduce((sum, claim) => sum + claim.units, 0)
    const target = kind === 'feed' ? 57 : kind === 'grain' ? to === mill ? 101 : 48 : kind === 'raw' ? 158
      : kind === 'prepared' ? readyDemand ? 40 : 19 : storeSize(to, state)
    const counted = kind === 'retail' ? stock(to) : stock(to, kind)
    const units = Math.min(kind === 'feed' ? 48 : batchSize, stock(from, kind) - count, target - counted - waiting(to), storeSize(to, state) - stock(to) - waiting(to))
    const market = ['retail', 'prepared'].includes(kind) && places[to].service === 'market'
    const minimum = market && alert && counted < target * 0.27 ? 5 : kind === 'retail' ? minimumLoad : 6
    if (units < minimum) return
    const guaranteed = alert && market && counted + waiting(to) < target * 0.45
    const payable = wholesaleCapacity(state, from, to, 'food', units, undefined, true, guaranteed)
    const consignment = market && counted + payable < target * 0.45
    const order = consignment ? units : payable
    if (order < minimum) return
    listed.push({ from, to, kind, units: order, priority, loading, guaranteed })
  }
  const needsFeed = stock(mill, 'feed') < 18
  for (const { from, to, kind } of coldRoutes) {
    if (kind === 'feed' && places[to].agriculture && !state.residents.some(person => person.work === to && person.age < 60)) continue
    const incoming = waiting(to)
    if (kind === 'feed') add(from, to, kind, (to === 'wool_ranch' ? 127 : 162) - stock(to, 'feed') * 1.55 - incoming * 0.83)
    else if (kind === 'grain') add(from, to, kind, (to === mill ? needsFeed ? 163 : 119 : alert ? 190 : 141)
      - stock(to, 'grain') * 0.59 - incoming * 0.42)
    else if (kind === 'raw') {
      const expiring = food.sites[from].batches.reduce((sum, batch) => sum
        + (rawAnimal(batch) && batch.expires > time && batch.expires - time < DAY * 2 ? batch.units : 0), 0)
      const urgency = Math.min(32, expiring * 1.7)
      add(from, to, kind, 121 + Math.min(23, stock(from, 'raw') * 0.24) + urgency - stock(to, 'raw') * 0.31 - incoming * 0.27)
    } else if (stock(to) + incoming < storeSize(to, state) * 0.77) {
      const perishable = Number(from !== farm) * 14
      add(from, to, kind, 125 + perishable - stock(to) * 0.16 - incoming * 0.19)
    }
  }
  for (const place of foodRetailers) {
    if (retailStaff && !retailStaff.has(place.id)) continue
    if (place.urbanExtension && !retailStaff && !(state.services[place.id]?.staff > 0)) continue
    if (place.service === 'meal' && (assets[place.id].condition < 30
      || availableUtility(state, 'power', place.id) < 0.025 || availableUtility(state, 'water', place.id) < 0.025)) continue
    const load = (stock(place.id) + waiting(place.id)) / storeSize(place.id, state)
    if (place.service === 'market' && place.sheltered) for (const plant of rationProcessors) {
      add(plant, place.id, 'prepared', (readyDemand ? 225 : 142) - stock(place.id, 'prepared') * 1.5 - waiting(place.id))
    }
    if (load >= 0.69) continue
    const market = place.service === 'market'
    const urgent = alert && market ? Math.max(0, 0.46 - load) * 180 : 0
    for (const warehouse of foodWarehouses) add(warehouse, place.id, 'retail', 114 - load * 83 + (market ? 49 : 14) + urgent
      - Math.hypot(places[warehouse].x - place.x, places[warehouse].z - place.z) * 0.12)
    if (market && alert && load < 0.46) {
      for (const grower of directGrowers) {
        const distance = Math.hypot(places[grower].x - place.x, places[grower].z - place.z)
        add(grower, place.id, 'retail', 145 - load * 82 + urgent - distance * 0.12)
      }
    }
  }
  return listed
}

export function foodDeliveryOffers(state, person, time = state.time) {
  if (!driverCanWork(state, person) || state.urban.food.claims[person.id] || person.medicalLeaveDay > Math.floor(time / DAY)) return []
  return shipments(state, time).sort((a, b) => {
    const penalty = route => Math.hypot(places[route.from].x - person.x, places[route.from].z - person.z) * 0.16
    return b.priority - a.priority + penalty(a) - penalty(b)
  }).slice(0, 2).map(route => ({
    id: `food-haul:${route.from}:${route.to}${route.kind === 'prepared' ? ':prepared' : ''}`,
    nodeId: 'food-haul', destination: route.from, foodTo: route.to, foodKind: route.kind,
    label: `从${places[route.from].name}装运${({ feed: '饲料', raw: '肉乳水产原料', grain: '粮豆原料', retail: '食材', prepared: '密封即食餐' })[route.kind]}到${places[route.to].name}`,
    duration: 14, bonus: 47 + route.priority * 0.48, source: route.kind === 'feed' ? '养殖场饲料补货工单' : '本地食品配送工单',
  }))
}

export function claimFoodDelivery(state, person, option, time = state.time, retailStaff) {
  if (!driverCanWork(state, person) || state.urban.food.claims[person.id] || person.medicalLeaveDay > Math.floor(time / DAY)) return null
  const route = shipments(state, time, retailStaff).find(item => item.from === option.destination && item.to === option.foodTo
    && (!option.foodKind || item.kind === option.foodKind))
  if (!route) return null
  const used = new Set(Object.values(state.urban.food.claims).map(item => item.truck))
  const claim = { ...route, truck: fleet.find(id => !used.has(id)), cargo: null, time: state.time }
  state.urban.food.claims[person.id] = claim
  return claim
}

export function loadFood(state, person, summarized = false) {
  const { food } = state.urban
  const claim = food.claims[person.id]
  if (!claim || claim.cargo || (!summarized && !atSite(person, claim.from)) || availableUtility(state, 'power', claim.from) < (claim.loading ?? 0.54)) return null
  const batches = takeBatches(food.sites[claim.from].batches, claim.units, state.time, claim.kind === 'feed' ? 'feed' : 'grain', cargoFilter[claim.kind] ?? retailReady)
  if (!batches.length) return null
  drawUtility(state, 'power', claim.from, claim.loading ?? 0.54)
  claim.cargo = batches
  inspect(state, 'dispatch', { place: claim.from, item: claim.kind === 'feed' ? 'feed' : 'food', units: unitsOf(batches, state.time), person,
    reason: '冷链装车并核对保质时间', sources: [claim.from, ...batches.map(batch => batch.origin).filter(Boolean)],
    batches: batches.map(batch => batch.lot).filter(Boolean) })
  return claim
}

export function deliverFood(context, person, summarized = false) {
  const { state, record } = context
  const { food } = state.urban
  const claim = food.claims[person.id]
  if (!claim?.cargo || (!summarized && !atSite(person, claim.to))) return false
  delete food.claims[person.id]
  const room = Math.max(0, storeSize(claim.to, state) - foodVolume(state, claim.to))
  const expired = claim.cargo.filter(batch => batch.expires <= state.time).reduce((sum, batch) => sum + batch.units, 0)
  if (expired > tiny) inspect(state, 'arrival', { place: claim.to, item: 'food', units: expired, person, passed: false,
    reason: '超过保质时间，分流为废物', sources: [claim.from] })
  const accepts = cargoFilter[claim.kind] ?? retailReady
  const quoted = wholesaleCapacity(state, claim.from, claim.to, 'food', Math.min(room, unitsOf(claim.cargo, state.time)),
    undefined, false, claim.guaranteed)
  const prepaid = takeBatches(claim.cargo, quoted, state.time, 'grain', accepts)
  const paidUnits = unitsOf(prepaid, state.time)
  const localMarket = ['retail', 'prepared'].includes(claim.kind) && places[claim.to].service === 'market'
  const deferred = localMarket && foodVolume(state, claim.to) + paidUnits < storeSize(claim.to, state) * 0.45
    ? takeBatches(claim.cargo, room - paidUnits, state.time, 'grain', accepts) : []
  for (const batch of deferred) batch.consignmentSource = claim.from
  const accepted = [...prepaid, ...deferred]
  const units = unitsOf(accepted, state.time)
  storeBatches(food.sites[claim.to].batches, accepted)
  const back = takeBatches(claim.cargo, Math.max(0, storeSize(claim.from, state) - foodVolume(state, claim.from)), state.time, 'grain', cargoFilter[claim.kind] ?? retailReady)
  storeBatches(food.sites[claim.from].batches, back)
  discardCargo(state, claim)
  if (units <= tiny) return false
  if (paidUnits > tiny) settleWholesale(state, claim.from, claim.to, 'food', paidUnits, person)
  if (deferred.length) recordConsignment(state, claim.from, claim.to, 'food', unitsOf(deferred, state.time), person)
  food.delivered += units
  food.sites[claim.to].received += units
  const check = inspect(state, 'arrival', { place: claim.to, item: claim.kind === 'feed' ? 'feed' : 'food', units, person,
    reason: '查验到货保质时间与收货数量', sources: [claim.from, ...accepted.map(batch => batch.origin).filter(Boolean)],
    batches: accepted.map(batch => batch.lot).filter(Boolean) })
  const receipt = { driverId: person.id, name: person.name, from: claim.from, to: claim.to, units, checkId: check.id, consigned: units - paidUnits,
    kind: claim.kind, goods: foodBreakdown(accepted, state.time), prepared: matchingStock(accepted, state.time, sealedReady), time: state.time, summarized,
    meters: routeBetween(claim.from, claim.to, 'car', new Set(state.urban.blocked)).distance }
  if (places[claim.from].agriculture) food.sites[claim.from].lastShipment = receipt
  if (['market', 'meal'].includes(places[claim.to].service)) {
    food.preparedDelivered = (food.preparedDelivered ?? 0) + receipt.prepared
    for (const [group, volume] of Object.entries(receipt.goods)) {
      if (volume > tiny) food.retailDelivered[group] = (food.retailDelivered[group] ?? 0) + volume
    }
  }
  if (localMarket && directGrowers.includes(claim.from)) {
    food.directToMarket = (food.directToMarket ?? 0) + units
  }
  food.receipts.unshift(receipt)
  if (food.receipts.length > 36) food.receipts.pop()
  if (!summarized) record('supply', `${person.name}送达食品`,
    `${places[claim.from].name} → ${places[claim.to].name}，${Math.round(units)} 份入库。`, [person.id], { foodReceipt: receipt })
  return true
}

export function cancelFoodDelivery(state, person, lost = false) {
  const food = state.urban.food
  const claim = food.claims[person.id]
  if (!claim) return
  delete food.claims[person.id]
  if (!claim.cargo) return
  const back = lost ? [] : takeBatches(claim.cargo, Math.max(0, storeSize(claim.from, state) - foodVolume(state, claim.from)), state.time, 'grain',
    cargoFilter[claim.kind] ?? retailReady)
  storeBatches(food.sites[claim.from].batches, back)
  discardCargo(state, claim)
}

function discardCargo(state, claim) {
  const discarded = claim.cargo.reduce((sum, item) => sum + item.units, 0)
  if (discarded <= tiny) return
  if (claim.kind !== 'feed') accountFood(state, discarded)
  state.urban.food.spoilage += discarded
  addFoodWaste(state, claim.to, discarded)
}

export function runDailyFoodFreight(context, workers, budgets, distance, time, rounds = 2, positions = new Map(), retailStaff) {
  const { state } = context
  const drivers = workers.filter(person => driverCanWork(state, person)).sort((a, b) =>
    Number(b.work === depot) - Number(a.work === depot) || b.traits.ambition - a.traits.ambition)
  for (let round = 0; round < rounds; round++) {
    let any = false
    for (const person of drivers) {
      const available = budgets.get(person.id) ?? 0
      if (available < 37) continue
      const origin = positions.get(person.id) ?? person.home
      const blocked = new Set(state.urban.blocked)
      const weather = state.urban.weather.speed
      const [choice] = shipments(state, time, retailStaff).flatMap(route => {
        const longDistance = places[route.from].urbanExtension || places[route.to].urbanExtension
        const toPickup = distance(origin, route.from, longDistance ? 'car' : 'walk')
        const toReceiver = distance(route.from, route.to, 'car')
        if (!Number.isFinite(toPickup + toReceiver)) return []
        const drive = (from, to, length, speed) => drivingMinutes({ distance: length,
          arterial: Math.min(length, routeBetween(from, to, 'car', blocked).arterial) }, speed, weather)
        const approach = longDistance ? drive(origin, route.from, toPickup, 6.2) : toPickup / 2.35
        const travel = 25 + approach + drive(route.from, route.to, toReceiver, 4.15)
        return travel <= available ? [{ route, travel }] : []
      })
        .sort((a, b) => b.route.priority - a.route.priority - (b.travel - a.travel) * 0.24)
      if (!choice || !claimFoodDelivery(state, person, { destination: choice.route.from, foodTo: choice.route.to, foodKind: choice.route.kind }, time, retailStaff)) continue
      if (loadFood(state, person, true) && deliverFood(context, person, true)) {
        budgets.set(person.id, available - choice.travel)
        positions.set(person.id, choice.route.to)
        person.workAttendance += choice.travel
        any = true
      }
      cancelFoodDelivery(state, person)
    }
    if (!any) break
  }
}

export function preferredFood(person) {
  return person.interests.includes('烘焙') ? 'grain' : person.interests.includes('园艺') ? 'vegetable'
    : groups[[...person.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % groups.length]
}

export function buyFood(state, person, place, summarized = false, amount = basketSize, owner = person, freshOnly = false, profile) {
  const site = state.urban.food.sites[place]
  if (!site || places[place].service !== 'market' || !state.urban.assets[place].active
    || (!summarized && !atSite(person, place)) || person.age < 6) return 0
  const money = person.career.savings
  const remainingRoom = Math.max(0, 6.3 - pantryAmount(owner, state.time) - bagAmount(person, state.time))
  const basket = takeBatches(site.batches, Math.min(remainingRoom, amount, money / maxFoodPrice),
    state.time, preferredFood(person), foodFilter(freshOnly, profile))
  const quantity = unitsOf(basket, state.time)
  if (quantity <= tiny) return 0
  const basketValue = basketPrice(basket)
  const cost = householdPurchase(state, person, place, basketValue, '食材', quantity)
  const consignments = {}
  for (const item of basket) if (item.consignmentSource) {
    const due = consignments[item.consignmentSource] ??= { value: 0, units: 0 }
    due.units += item.units
    due.value += item.units * batchPrice(item)
  }
  for (const [origin, due] of Object.entries(consignments)) settleConsignment(state, person, place, origin, 'food', cost * due.value / basketValue, due.units)
  storeBatches(person.provisions.bag, basket)
  site.sold += quantity
  site.sales += cost
  state.urban.food.purchases++
  if (places[place].produceMarket) state.urban.food.marketBaskets++
  const check = inspect(state, 'retail', { place, item: 'food', units: quantity, person,
    reason: '按可售食材和保质时间结账', sources: basket.map(batch => batch.origin).filter(Boolean), batches: basket.map(batch => batch.lot).filter(Boolean) })
  accountFood(state, quantity)
  person.provisions.lastPurchase = { place, quantity, cost, time: state.time, summarized, checkId: check.id, goods: foodBreakdown(basket, state.time),
    prepared: matchingStock(basket, state.time, sealedReady) }
  return quantity
}

export function putFoodAway(state, person, summarized = false, owner = person) {
  if (!summarized && !atSite(person, person.home)) return 0
  const bag = person.provisions.bag
  expireHouseholdBatches(state, person.home, bag, state.time)
  const delivered = unitsOf(bag, state.time)
  storeBatches(owner.provisions.pantry, bag)
  bag.length = 0
  return delivered
}

export function putWaterAway(person, owner) {
  const amount = Math.min(Math.max(0, person.provisions.water - 0.2), Math.max(0, 2.5 - owner.provisions.homeWater))
  person.provisions.water -= amount
  owner.provisions.homeWater += amount
  return amount
}

function cookPortion(state, place, portion, person, owner) {
  drawKitchenPower(state, place, mealPower * portion)
  const used = drawUtility(state, 'water', place, mealWater * portion)
  if (place !== person.home) return
  const missing = reserveWaterForCooking(portion, used)
  const reserve = Math.min(missing, owner.provisions.homeWater)
  const carried = Math.min(missing - reserve, person.provisions.water)
  owner.provisions.homeWater -= reserve
  person.provisions.water -= carried
  returnWater(state, place, reserve + carried)
}

export const schoolLunchUseBy = time => Math.floor(time / DAY) * DAY + 975

export function packLunch(state, adult, child, owner) {
  const useBy = schoolLunchUseBy(state.time)
  if (!atSite(adult, child.home) || state.time >= useBy || packedAmount(child, state.time) > 0.04) return 0
  const power = kitchenPower(state, child.home)
  const water = availableUtility(state, 'water', child.home)
  const stored = owner.provisions.homeWater + adult.provisions.water
  const cooked = hasCookingSupply(power, water, stored)
  const amount = child.age < 6 ? 0.23 : 0.31
  const feasible = cooked ? Math.min(amount, cookingLimit(power, water, stored)) : amount
  const box = takeBatches(owner.provisions.pantry, feasible, state.time, preferredFood(child), cooked ? retailReady : freshReady)
  const portion = unitsOf(box, state.time)
  if (portion <= tiny) return 0
  if (cooked) cookPortion(state, child.home, portionsNeedingCooking(box, state.time), adult, owner)
  const lunch = child.provisions.packedLunch ??= []
  expireHouseholdBatches(state, child.home, lunch, state.time)
  storeBatches(lunch, box.map(item => ({ ...item, expires: Math.min(item.expires, useBy) })))
  return portion
}

function recordMeal(state, person, place, meal, portion, mealType, summarized) {
  addGrowthExperience(person, 'meals', portion)
  const types = foodBreakdown(meal, state.time)
  const variety = groups.filter(id => types[id] >= Math.max(0.004, portion * 0.047))
  state.urban.food.meals += portion
  state.urban.food.preparedMeals = (state.urban.food.preparedMeals ?? 0) + matchingStock(meal, state.time, sealedReady)
  state.urban.food[mealType] = (state.urban.food[mealType] ?? 0) + portion
  for (const id of variety) person.provisions.portions[id] += types[id]
  person.provisions.lastMeal = { place, time: state.time, goods: variety, amount: portion, mealType }
  if (variety.length >= 3) setMood(person, 1.4 + (variety.includes(preferredFood(person)) ? 0.6 : 0), -1.6,
    '吃到了' + variety.map(id => foodTypes[id].name).join('、'))
  else if (!summarized || person.mood.stress < 67) setMood(person, -0.6, 0.8, '这餐食物比较单一')
}

export function eatPackedLunch(state, person, place, amount) {
  if (!atSite(person, place) || packedAmount(person, state.time) <= tiny) return 0
  const meal = takeBatches(person.provisions.packedLunch, amount, state.time, preferredFood(person))
  const portion = unitsOf(meal, state.time)
  if (portion > tiny) recordMeal(state, person, place, meal, portion, 'packedLunch', false)
  return portion
}

export function mealContents(state, person, owner, place, amount, summarized = false, payer = person, freshOnly = false, profile) {
  if (!summarized && !atSite(person, place)) return 0
  const now = state.time
  const home = place === person.home
  const site = state.urban.food.sites[place]
  if (!home && (!site || places[place].service !== 'meal' || !state.urban.assets[place].active)) return 0
  const power = kitchenPower(state, place)
  const water = availableUtility(state, 'water', place)
  const stored = home ? owner.provisions.homeWater + person.provisions.water : 0
  const cooked = !freshOnly && hasCookingSupply(power, water, stored)
  if (!home && !cooked) return 0
  const pantry = home ? owner.provisions.pantry : site.batches
  const affordable = home ? amount : Math.min(amount, payer.career.savings / 0.11)
  const feasible = cooked ? Math.min(affordable, cookingLimit(power, water, stored)) : affordable
  const meal = takeBatches(pantry, feasible, now, preferredFood(person), foodFilter(!cooked, profile))
  const portion = unitsOf(meal, now)
  if (portion <= tiny) return 0
  const heated = cooked ? portionsNeedingCooking(meal, now) : 0
  if (heated > tiny) cookPortion(state, place, heated, person, owner)
  if (!home) {
    const cost = householdPurchase(state, payer, place, portion * 0.11, '餐费', portion)
    site.sales += cost
    site.used += portion
    accountFood(state, portion)
  }
  const mealType = home ? heated > tiny ? 'homeCooked' : 'homeFresh' : 'dineOut'
  recordMeal(state, person, place, meal, portion, mealType, summarized)
  return portion
}

export function collectWater(state, person, place, summarized = false) {
  if (!waterPoints.includes(place) || !state.urban.assets[place].active || (!summarized && !atSite(person, place))) return 0
  const amount = transferWater(state, place, Math.max(0, 1.25 - person.provisions.water))
  if (amount <= 0) return 0
  person.provisions.water += amount
  person.provisions.lastWater = { place, amount, time: state.time }
  setMood(person, 3, -7, `从${places[place].name}取到了饮用水`)
  return amount
}

export function maintainHydration(state, person, minutes, owner = person, place = person.location) {
  if ((state.urban.network.loads.water[place] ?? 0) > 0.55) {
    person.provisions.thirst = Math.max(0, person.provisions.thirst - minutes * 0.13)
    return
  }
  person.provisions.thirst = Math.min(100, person.provisions.thirst + minutes * 0.083)
  if (person.provisions.thirst > 23) {
    const need = minutes * 0.00065
    const carried = Math.min(person.provisions.water, need)
    const stored = place === person.home ? Math.min(owner.provisions.homeWater, need - carried) : 0
    person.provisions.water -= carried
    owner.provisions.homeWater -= stored
    const use = carried + stored
    returnWater(state, place, use, !place)
    person.provisions.thirst = Math.max(0, person.provisions.thirst - use * 235)
  }
  if (person.provisions.thirst > 75) person.needs.health = Math.max(0, person.needs.health - minutes * 0.004)
}

export function closeDietDay(person, time, state) {
  const { provisions } = person
  const intake = { staple: 0, vegetable: 0, fruit: 0, protein: 0, dairy: 0 }
  for (const group of groups) intake[foodTypes[group].nutrition] += provisions.portions[group] ?? 0
  const balance = (Math.min(1, intake.staple / 0.21) + Math.min(1, intake.vegetable / 0.20)
    + Math.min(1, intake.fruit / 0.13) + Math.min(1, (intake.protein + intake.dairy * 0.55) / 0.23)) / 4
  const enough = Math.min(1, Object.values(intake).reduce((sum, units) => sum + units, 0) / (person.age < 12 ? 0.9 : 1.28))
  provisions.dietScore = 0.53 * provisions.dietScore + 0.47 * (balance * 0.68 + enough * 0.32)
  if (time >= DAY * 2) {
    person.needs.health = clamp(person.needs.health + (provisions.dietScore - 0.57) * 0.76, 0, 100)
    if (provisions.dietScore < 0.48) setMood(person, -1.4, 1.7, '最近吃到的食物种类偏少')
  }
  for (const id of groups) provisions.portions[id] *= 0.63
  const at = carriedAt(state, person)
  expireHouseholdBatches(state, person.home, provisions.pantry, time)
  expireHouseholdBatches(state, at, provisions.bag, time)
  if (provisions.packedLunch) expireHouseholdBatches(state, at, provisions.packedLunch, time)
}

export function foodDemand(state) {
  return state.residents.reduce((total, person) => total + (person.age < 6 ? 0.54 : person.age < 12 ? 0.72 : 0.96), 0)
}

function foodCounters({ food, economy }) {
  return { harvest: economy.produced.food, meals: food.meals, spoilage: food.spoilage, delivered: food.delivered,
    householdSpoilage: food.householdSpoilage, householdDiscarded: food.householdDiscarded,
    homeCooked: food.homeCooked, homeFresh: food.homeFresh, packedLunch: food.packedLunch ?? 0, dineOut: food.dineOut,
    marketBaskets: food.marketBaskets, prepared: food.prepared ?? 0, preparedMeals: food.preparedMeals ?? 0 }
}

// A partial live day isn't a second daily fulfillment sample. Keep its cumulative totals.
export function startFoodDay(state) {
  state.urban.food.day = foodCounters(state.urban)
}

export function closeFoodDay(state) {
  const { food } = state.urban
  const totals = foodCounters(state.urban)
  food.lastDay = Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value - (food.day?.[key] ?? 0)]))
  food.lastDay.time = state.time
  const demand = foodDemand(state)
  const fulfillment = demand > 0 ? Math.min(1, food.lastDay.meals / demand) : 1
  if (food.day) food.recentFulfillment = (food.recentFulfillment ?? 1) * 0.88 + fulfillment * 0.12
  food.shortageDays = food.day && fulfillment < 0.84 ? (food.shortageDays ?? 0) + 1 : 0
  if (food.shortageDays >= 2 || (food.recentFulfillment ?? 1) < 0.91) food.recoveryUntil = state.time + DAY * 90
  food.day = totals
}

export function retailCatchment(state, distance, open) {
  const stocked = foodMarkets.filter(place => open(place.id) && foodAmount(state, place.id) >= 0.5)
  const households = new Map()
  for (const person of state.residents) {
    if (!households.has(person.home)) households.set(person.home, stocked.some(place => distance(person.home, place.id) <= 72))
  }
  return state.residents.filter(person => households.get(person.home)).length
}
