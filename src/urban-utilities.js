import { districts, places, routeBetween } from './world-data.js'
import { DAY_MINUTES } from './demographic-rates.js'
import { advanceWatershed, createWatershed } from './watershed.js'

export const storageLimits = { charge: 11, discharge: 12, efficiency: 0.94, reserve: 90, lifeSafety: 36 }
export const riverCapacity = { raw: 1350, well: 420, sewage: 790, reclaimed: 320, gas: 360, stormwater: 260 }
export const criticalPowerSites = new Set([
  'hospital', 'clinic_west', 'clinic_east', 'waterworks', 'river_intake', 'well_north', 'wastewater_plant',
  'fire_station', 'data_exchange', 'food_depot', 'townhall', 'battery_hub', 'transit_depot',
  'coldstore_south', 'food_processor', 'clinic_north', 'clinic_south', 'lab_central', 'medical_store',
  'clinic_west', 'clinic_east', 'restaurant', 'diner_south', 'wind_ridge', 'hydro_river',
])
export const powerPlants = { solar_west: 0.84, hydro_river: 0.80, biogas_plant: 0.82, wind_ridge: 0.96 }
const lifeSafetyPower = new Set(['hospital', 'fire_station', 'river_intake', 'well_north', 'waterworks', 'wastewater_plant'])
export const siteBatteries = {
  hospital: { capacity: 28, rate: 0.20 }, waterworks: { capacity: 50, rate: 0.42 },
  fire_station: { capacity: 16, rate: 0.12 }, data_exchange: { capacity: 13, rate: 0.11 },
  server_room: { capacity: 26, rate: 0.16 },
  coldstore_south: { capacity: 16, rate: 0.11 }, lab_central: { capacity: 12, rate: 0.10 },
}
export const heatCapacity = 260
const solarWeather = { clear: 1, clouds: 0.58, rain: 0.35, storm: 0.12, heat: 0.83, snow: 0.24 }
const windWeather = { clear: 0.42, clouds: 0.56, rain: 0.72, storm: 0.27, heat: 0.27, snow: 0.83 }
const discretionaryLoads = new Set(['vehicle_factory', 'car_dealer', 'tech_factory', 'furniture_works', 'weaving_mill', 'server_room',
  'tech_company', 'precision_works', 'polymer_works', 'metal_refinery'])
const drainageRates = { center: 1.4, north: 1.7, west: 2.6, east: 2.1, south: 2.1, watershed: 0.95, industry: 2.4,
  westborough: 2.1, northborough: 2, eastborough: 2.1, southborough: 1.8, grainbelt: 0.45, rangeland: 1.2,
  greenbelt: 0.35, estuarypark: 0.4 }
const reuseRoute = { id: 'reclaimed', kind: 'reuse', rate: 0.9, from: 'wastewater_plant', to: 'tech_factory',
  points: routeBetween('wastewater_plant', 'tech_factory').points }
export const sewerRoutes = [...Object.entries(drainageRates).map(([id, rate]) => ({
  id, kind: 'sewer', rate,
  points: routeBetween(districts[id], places.wastewater_plant.roadAccess).points,
})), reuseRoute]

export function createInfrastructure(time) {
  return {
    grid: { chargeLeft: storageLimits.charge * 14, dischargeLeft: storageLimits.discharge * 14, losses: 0, delivered: 0, meters: {},
      backups: Object.fromEntries(Object.entries(siteBatteries).map(([id, spec]) => [id, { stock: spec.capacity * 0.69, spare: spec.rate * 14, used: 0 }])) },
    river: { raw: 490, well: 305, sewage: 105, reclaimed: 31, gas: 50, stormwater: 0,
      flow: 0.8, turbidity: 0.15, pumped: 0, treated: 0, returned: 0, overflow: 0, reused: 0, stormDrained: 0,
      endUse: 0, storedDiscarded: 0, dissipated: 0, sewerCollected: 0, potableLoss: 0, treatmentLoss: 0,
      watershed: createWatershed(time),
      sewers: Object.fromEntries(sewerRoutes.map(line => [line.id, { spare: line.rate * 14, moved: 0 }])) },
    heat: { stock: 0, delivered: 0 },
  }
}

// Network throughput and catchment storage are separate: network refills can also
// be requested explicitly (e.g. tests) without fabricating elapsed natural time.
export function refillInfrastructure(state, minutes) {
  const { grid, river, heat } = state.urban.infrastructure
  grid.chargeLeft = Math.min(storageLimits.charge * Math.max(minutes, 14), grid.chargeLeft + storageLimits.charge * minutes)
  grid.dischargeLeft = Math.min(storageLimits.discharge * Math.max(minutes, 14), grid.dischargeLeft + storageLimits.discharge * minutes)
  for (const [id, spec] of Object.entries(siteBatteries)) {
    const unit = grid.backups[id]
    unit.spare = Math.min(spec.rate * Math.max(minutes, 14), unit.spare + spec.rate * minutes)
  }
  heat.stock = Math.max(0, heat.stock - minutes * 0.028)
  for (const line of sewerRoutes) {
    const sewer = river.sewers[line.id]
    if (sewer.fault) continue
    sewer.spare = Math.min(line.rate * Math.max(minutes, 14), sewer.spare + line.rate * minutes)
  }
}

export function settleWatershed(state, from, to, weather = state.urban.weather) {
  advanceWatershed(state.urban.infrastructure.river, riverCapacity, from, to, weather)
}

export function deliverablePower(state, place, household = false) {
  const { stock } = state.urban.economy
  const { grid } = state.urban.infrastructure
  const baseReserve = criticalPowerSites.has(place) ? 0 : discretionaryLoads.has(place) ? storageLimits.reserve + 92 : storageLimits.reserve
  const domesticReserve = grid.householdReserve > 0 ? storageLimits.lifeSafety + grid.householdReserve : 0
  const protectedReserve = household ? storageLimits.lifeSafety : lifeSafetyPower.has(place) ? 0 : Math.max(baseReserve, domesticReserve)
  return Math.max(0, Math.min(stock.power - protectedReserve, grid.dischargeLeft))
}

export function registerPowerUse(state, amount) {
  const { grid } = state.urban.infrastructure
  grid.dischargeLeft -= amount
  grid.delivered += amount
}

export function chargeRoom(state) {
  return state.urban.infrastructure.grid.chargeLeft * storageLimits.efficiency
}

export function registerGeneration(state, place, kwhStored) {
  const { grid } = state.urban.infrastructure
  const generated = kwhStored / storageLimits.efficiency
  grid.chargeLeft -= generated
  grid.losses += generated - kwhStored
  const previous = grid.meters[place]
  grid.meters[place] = {
    time: state.time, interval: (previous?.time === state.time ? previous.interval : 0) + generated,
    total: (previous?.total ?? 0) + generated, summarized: Boolean(state.era),
  }
  if (place === 'biogas_plant') {
    const heat = state.urban.infrastructure.heat
    heat.stock = Math.min(heatCapacity, heat.stock + generated * 0.74)
  }
}

export function availableBackup(state, place) {
  const local = state.urban.infrastructure.grid.backups[place]
  return local ? Math.min(local.stock, local.spare) : 0
}

export function dischargeBackup(state, place, amount) {
  const supplement = Math.min(amount, availableBackup(state, place))
  if (supplement <= 0) return 0
  const unit = state.urban.infrastructure.grid.backups[place]
  unit.stock -= supplement
  unit.spare -= supplement
  unit.used += supplement
  return supplement
}

export function supplyHeat(state, place, quantity) {
  const target = places[place]
  if (!['east', 'south', 'industry'].includes(target.district)
    || Math.hypot(target.x - 93, target.z - 87) > 78) return 0
  const heat = state.urban.infrastructure.heat
  const used = Math.min(heat.stock, quantity)
  heat.stock -= used
  heat.delivered += used
  return used
}

export function generationRate(state, place) {
  const meter = state.urban.infrastructure.grid.meters[place]
  if (meter?.time !== state.time) return 0
  return meter.interval / (meter.summarized ? DAY_MINUTES : 1)
}

export function powerPotential(state, place, minuteOfDay) {
  const { river } = state.urban.infrastructure
  const rated = powerPlants[place]
  if (place === 'solar_west') return rated * Math.max(0, Math.sin((minuteOfDay - 350) * Math.PI / 760)) * solarWeather[state.urban.weather.kind]
  if (place === 'hydro_river') return rated * Math.min(1, river.flow)
  if (place === 'wind_ridge') {
    const wind = windWeather[state.urban.weather.kind] * places[place].windExposure
      * (0.86 + 0.14 * Math.cos(state.time / 2200 + minuteOfDay / 210))
    return rated * Math.min(1, wind)
  }
  return rated
}

// Record final use, not a movement into a household container. The unreturned
// share (evaporation, products, irrigation, etc.) leaves this modeled system.
export function returnWater(state, place, amount, dissipative = false) {
  if (!(amount > 0)) return
  const river = state.urban.infrastructure.river
  const district = places[place]?.drainage
  river.endUse += amount
  drainWater(river, district, amount, dissipative ? 0 : amount * (district === 'industry' ? 0.59 : 0.73))
}

export function discardStoredWater(state, place, amount) {
  if (!(amount > 0)) return
  const river = state.urban.infrastructure.river
  river.storedDiscarded += amount
  drainWater(river, places[place]?.drainage, amount, amount)
}

function drainWater(river, district, amount, wastewater) {
  const sewer = river.sewers[district]
  const captured = sewer && !sewer.fault ? Math.max(0, Math.min(wastewater, riverCapacity.sewage - river.sewage, sewer.spare)) : 0
  if (captured > 0) {
    sewer.spare -= captured
    sewer.moved += captured
    river.sewage += captured
  }
  river.dissipated += amount - wastewater
  river.sewerCollected += captured
  river.overflow += wastewater - captured
}

export function treatWastewater(state, amount) {
  const river = state.urban.infrastructure.river
  const treated = Math.min(river.sewage, Math.max(0, amount))
  river.sewage -= treated
  river.treated += treated
  const reuse = Math.min(treated * 0.43, riverCapacity.reclaimed - river.reclaimed)
  river.reclaimed += reuse
  river.returned += treated * 0.95 - reuse
  river.treatmentLoss += treated * 0.05
  river.gas = Math.min(riverCapacity.gas, river.gas + treated * 0.24)
}

export function availableReclaimed(state, place) {
  if (place !== reuseRoute.to || !state.urban.assets[reuseRoute.from]?.active || !state.urban.assets[place]?.active) return 0
  const { river } = state.urban.infrastructure
  const line = river.sewers[reuseRoute.id]
  return line && !line.fault ? Math.min(river.reclaimed, line.spare) : 0
}

export function useReclaimed(state, place, amount) {
  const used = Math.min(amount, availableReclaimed(state, place))
  if (!(used > 0)) return 0
  const river = state.urban.infrastructure.river
  river.reclaimed -= used
  river.reused += used
  river.sewers[reuseRoute.id].spare -= used
  river.sewers[reuseRoute.id].moved += used
  returnWater(state, place, used)
  return used
}
