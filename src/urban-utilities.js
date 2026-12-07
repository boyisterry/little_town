import { districts, places, routeBetween } from './world-data.js'
import { calendarAt, DAY_MINUTES } from './demographic-rates.js'

export const storageLimits = { charge: 11, discharge: 12, efficiency: 0.94, reserve: 90 }
export const riverCapacity = { raw: 1350, well: 420, sewage: 790, reclaimed: 320, gas: 360, stormwater: 260 }
export const criticalPowerSites = new Set([
  'hospital', 'clinic_west', 'clinic_east', 'waterworks', 'river_intake', 'well_north', 'wastewater_plant',
  'fire_station', 'data_exchange', 'food_depot', 'townhall', 'battery_hub', 'transit_depot',
  'coldstore_south', 'food_processor', 'clinic_north', 'clinic_south', 'lab_central', 'medical_store',
  'clinic_west', 'clinic_east', 'restaurant', 'diner_south', 'wind_ridge', 'hydro_river',
])
export const powerPlants = { solar_west: 0.84, hydro_river: 0.80, biogas_plant: 0.82, wind_ridge: 0.96 }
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
const criticalPumps = new Set(['river_intake', 'waterworks', 'well_north', 'wastewater_plant'])
const drainageRates = { center: 1.4, north: 1.7, west: 2.6, east: 2.1, south: 2.1, watershed: 0.95, industry: 2.4 }
export const sewerRoutes = Object.values(districts).map(district => ({
  id: district.id, kind: 'sewer', rate: drainageRates[district.id],
  points: routeBetween(district, places.wastewater_plant.roadAccess).points,
}))
sewerRoutes.push({ id: 'reclaimed', kind: 'reuse', rate: 0.9,
  points: routeBetween('wastewater_plant', 'tech_factory').points })

export function createInfrastructure() {
  return {
    grid: { chargeLeft: storageLimits.charge * 14, dischargeLeft: storageLimits.discharge * 14, losses: 0, delivered: 0, meters: {},
      backups: Object.fromEntries(Object.entries(siteBatteries).map(([id, spec]) => [id, { stock: spec.capacity * 0.69, spare: spec.rate * 14, used: 0 }])) },
    river: { raw: 490, well: 305, sewage: 105, reclaimed: 31, gas: 50, stormwater: 0,
      flow: 0.8, turbidity: 0.15, pumped: 0, treated: 0, returned: 0, overflow: 0, reused: 0, stormDrained: 0,
      sewers: Object.fromEntries(sewerRoutes.map(line => [line.id, { spare: line.rate * 14, moved: 0 }])) },
    heat: { stock: 0, delivered: 0 },
  }
}

export function refillInfrastructure(state, minutes) {
  const { grid, river, heat } = state.urban.infrastructure
  grid.chargeLeft = Math.min(storageLimits.charge * Math.max(minutes, 14), grid.chargeLeft + storageLimits.charge * minutes)
  grid.dischargeLeft = Math.min(storageLimits.discharge * Math.max(minutes, 14), grid.dischargeLeft + storageLimits.discharge * minutes)
  for (const [id, spec] of Object.entries(siteBatteries)) {
    const unit = grid.backups[id]
    unit.spare = Math.min(spec.rate * Math.max(minutes, 14), unit.spare + spec.rate * minutes)
  }
  heat.stock = Math.max(0, heat.stock - minutes * 0.028)
  const weather = state.urban.weather
  const season = calendarAt(state.time).season
  river.flow = Math.min(1.28, (season === '冬' ? 0.61 : season === '秋' ? 0.78 : 0.96)
    + (['rain', 'storm'].includes(weather.kind) ? weather.severity * 0.37 : -weather.severity * 0.13))
  river.turbidity = weather.kind === 'storm' ? 0.82 : weather.kind === 'rain' ? 0.43 : 0.12
  river.well = Math.min(riverCapacity.well, river.well + minutes * (weather.kind === 'heat' ? 0.06 : 0.16))
  for (const line of sewerRoutes) {
    const sewer = river.sewers[line.id]
    sewer.spare = Math.min(line.rate * Math.max(minutes, 14), sewer.spare + line.rate * minutes)
  }
  const runoff = weather.kind === 'storm' ? 0.48 : weather.kind === 'rain' ? 0.11 : 0
  const drained = Math.min(river.stormwater, (weather.kind === 'storm' ? 0.13 : 0.28) * minutes)
  river.stormDrained += drained
  river.stormwater = Math.min(riverCapacity.stormwater, river.stormwater - drained + runoff * minutes)
}

export function deliverablePower(state, place) {
  const { stock } = state.urban.economy
  const { grid } = state.urban.infrastructure
  const protectedReserve = criticalPowerSites.has(place) ? 0 : discretionaryLoads.has(place) ? storageLimits.reserve + 92 : storageLimits.reserve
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

export function returnWater(state, place, amount) {
  if (criticalPumps.has(place) || place === 'farm_north') return
  const river = state.urban.infrastructure.river
  const district = places[place].district
  const sewer = river.sewers[district]
  const used = amount * (district === 'industry' ? 0.59 : 0.73)
  const captured = Math.min(used, riverCapacity.sewage - river.sewage, sewer.spare)
  sewer.spare -= captured
  sewer.moved += captured
  river.sewage += captured
  river.overflow += used - captured
}

export function treatWastewater(state, amount) {
  const river = state.urban.infrastructure.river
  river.sewage -= amount
  river.treated += amount
  const reuse = Math.min(amount * 0.43, riverCapacity.reclaimed - river.reclaimed)
  river.reclaimed += reuse
  river.returned += amount * 0.95 - reuse
  river.gas = Math.min(riverCapacity.gas, river.gas + amount * 0.24)
}

export function availableReclaimed(state) {
  const { river } = state.urban.infrastructure
  return Math.min(river.reclaimed, river.sewers.reclaimed.spare)
}

export function useReclaimed(state, place, amount) {
  const river = state.urban.infrastructure.river
  const used = Math.min(amount, availableReclaimed(state))
  river.reclaimed -= used
  river.reused += used
  river.sewers.reclaimed.spare -= used
  river.sewers.reclaimed.moved += used
  returnWater(state, place, used)
  return used
}
