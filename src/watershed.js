import { calendarAt, DAY_MINUTES as DAY } from './demographic-rates.js'

// Water quantities use the same 0.1 m³ unit as the utility network.
export const watershedCapacity = { reach: 2600, infiltration: 340 }
const referenceFlow = 420
const seasonalFlow = { 春: 0.96, 夏: 0.96, 秋: 0.78, 冬: 0.61 }
const captureRate = { clear: 2.05, clouds: 2.05, rain: 3.15, storm: 5.3, heat: 0.08, snow: 0.8 }

export function createWatershed(time) {
  return {
    integratedThrough: time, reach: 1160, infiltration: 72,
    upstream: 0, bypassed: 0, released: 0, reachOverflow: 0,
    infiltrationIn: 0, seeped: 0, infiltrationOverflow: 0,
    aquiferIn: 0, aquiferOverflow: 0, wellPumped: 0,
    stormIn: 0, stormOverflow: 0,
  }
}

// Exact balance for constant rates: discharge can use contemporaneous inflow.
// With no intervening withdrawals, subdividing a span cannot change its balance.
function balance(opening, capacity, inflow, outletLimit) {
  const out = Math.min(opening + inflow, outletLimit)
  const remaining = opening + inflow - out
  return { out, stock: Math.min(capacity, remaining), overflow: Math.max(0, remaining - capacity) }
}

function settleSpan(river, capacity, weather, season, minutes) {
  const basin = river.watershed
  const wet = weather.kind === 'rain' || weather.kind === 'storm'
  const upstream = referenceFlow * Math.min(1.28, seasonalFlow[season] + (wet ? 0.37 : -0.13) * weather.severity)
  // Protect the river's through-flow first. Only the diverted share enters the
  // intake pool; hydro uses downstream flow, not a second draw of the pool.
  const captured = Math.min(Math.max(0, upstream - referenceFlow * 0.55), captureRate[weather.kind])
  const bypass = upstream - captured
  const release = 0.34
  const reach = balance(basin.reach, watershedCapacity.reach, captured * minutes, release * minutes)
  basin.reach = reach.stock
  basin.upstream += upstream * minutes
  basin.bypassed += bypass * minutes
  basin.released += reach.out
  basin.reachOverflow += reach.overflow
  river.flow = (bypass + (reach.stock > 0 ? release : Math.min(release, captured))
    + (reach.stock === watershedCapacity.reach ? Math.max(0, captured - release) : 0)) / referenceFlow
  river.turbidity = weather.kind === 'storm' ? 0.82 : weather.kind === 'rain' ? 0.43 : 0.12

  const infiltration = (weather.kind === 'storm' ? 0.32 : wet ? 0.15 : 0) * minutes
  const subsurface = balance(basin.infiltration, watershedCapacity.infiltration, infiltration, 0.055 * minutes)
  basin.infiltration = subsurface.stock
  basin.infiltrationIn += infiltration
  basin.seeped += subsurface.out
  basin.infiltrationOverflow += subsurface.overflow
  const aquiferBoundary = (weather.kind === 'heat' ? 0.024 : season === '冬' ? 0.08 : 0.11) * minutes
  const aquifer = balance(river.well, capacity.well, aquiferBoundary + subsurface.out, 0)
  river.well = aquifer.stock
  basin.aquiferIn += aquiferBoundary
  basin.aquiferOverflow += aquifer.overflow

  // The town's wetland is downstream of the intake, not a second upstream source.
  const storm = (weather.kind === 'storm' ? 0.48 : wet ? 0.11 : 0) * minutes
  const pond = balance(river.stormwater, capacity.stormwater, storm, (weather.kind === 'storm' ? 0.13 : 0.28) * minutes)
  river.stormwater = pond.stock
  river.stormDrained += pond.out
  basin.stormIn += storm
  basin.stormOverflow += pond.overflow
}

export function advanceWatershed(river, capacity, from, to, weather) {
  const basin = river.watershed
  let cursor = Math.max(from, basin.integratedThrough ?? from)
  while (cursor < to) {
    const end = Math.min(to, (Math.floor(cursor / DAY) + 1) * DAY)
    settleSpan(river, capacity, weather, calendarAt(cursor).season, end - cursor)
    basin.integratedThrough = end
    cursor = end
  }
}
