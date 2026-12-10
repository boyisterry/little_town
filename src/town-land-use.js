import { districts, places, riverEast, riverWest } from './world-data.js'
import { DAY_MINUTES as DAY } from './demographic-rates.js'

const sensitive = Object.values(places).filter(place => place.beds || ['school', 'health', 'care', 'nursery'].includes(place.service))
const industryRadius = { factory: 48, processing: 30, wind: 53, water: 34, hydro: 34, sewage: 43, port: 65, quarry: 48 }
const distances = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export function industrialLandUse(place) {
  if (place.type === 'factory') return place.service === 'food' ? 'processing' : 'factory'
  if (place.service === 'mining') return 'quarry'
  if (place.type === 'utility' && place.service === 'water') return 'water'
  if (['wind', 'hydro', 'sewage', 'port'].includes(place.type)) return place.type
  return null
}

export function zoningCheck(state, id, kind) {
  const place = places[id]
  const active = sensitive.filter(site => site.id !== id && state.urban.assets[site.id].active)
  const nearest = active.reduce((best, site) => !best || distances(place, site) < distances(place, best) ? site : best, null)
  const distance = nearest ? distances(place, nearest) : Infinity
  const radius = industryRadius[kind] ?? 0
  const riverDistance = Math.min(Math.abs(place.x - riverWest(place.z)), Math.abs(place.x - riverEast(place.z)))
  const reasons = []
  if (distance < radius) reasons.push('与住宅、学校或医疗用地的缓冲带不足')
  if (kind === 'factory' && !['industry', 'technology', 'port'].includes(place.district)) reasons.push('制造业需要产业用地')
  if (place.landUse === 'port_industry' && place.district !== 'port') reasons.push('临港原料加工需要码头隔离区')
  if (kind === 'quarry' && place.district !== 'ridge') reasons.push('采掘需要登记的林矿用地')
  if (['factory', 'processing', 'quarry'].includes(kind) && place.district === 'watershed') reasons.push('上游取水区保留为水源缓冲用地')
  if (kind === 'wind' && !(['ridge', 'open_plain'].includes(place.landUse) && place.windExposure >= 1)) reasons.push('缺少开阔的高地或平原及足够风资源')
  if (kind === 'water' && (place.z > -100 || riverDistance > 40)) reasons.push('净水设施应靠近上游取水系统')
  if (kind === 'hydro' && riverDistance > 27) reasons.push('小水电站需要沿河取水和回水')
  if (kind === 'sewage' && (place.z < 80 || riverDistance > 43)) reasons.push('污水处理应布置在下游并靠近尾水排放点')
  if (kind === 'port' && (place.z < 175 || riverDistance > 69)) reasons.push('货运港口需要下游河口、岸线和进港道路')
  return { allowed: !reasons.length, reasons, radius, distance, nearest: nearest?.id }
}

const industryParcels = Object.values(places).map(site => ({ site, kind: industrialLandUse(site) })).filter(({ kind }) => kind)

export function residentialSiteAllowed(state, place) {
  return districts[place.district].housing
    && industryParcels.every(({ site, kind }) => !state.urban.assets[site.id].active || distances(site, place) >= industryRadius[kind])
}

export function createLandUse() {
  return { activity: {}, readings: {}, protections: {}, restrictions: {}, complaints: {}, petitions: [] }
}

function siteImpact(id) {
  const place = places[id]
  if (place.type === 'wind') return { noise: 0.40, air: 0, radius: 81 }
  if (id === 'quarry_west') return { noise: 1.25, air: 0.80, radius: 135 }
  if (id === 'workshop_east' || id === 'waste_sort') return { noise: 1.22, air: 1.03, radius: 104 }
  if (place.type === 'factory') return { noise: 0.72, air: 0.38, radius: 90 }
  if (place.service === 'logistics') return { noise: 0.64, air: 0.15, radius: 63 }
}

const geometry = Object.fromEntries(sensitive.filter(place => place.beds).map(home => [home.id,
  Object.values(places).flatMap(place => {
    const impact = siteImpact(place.id)
    const length = distances(home, place)
    if (!impact || length >= impact.radius) return []
    return [{ site: place.id, weight: 1 - length / impact.radius, east: (home.x - place.x) / Math.max(1, length), impact }]
  })]))

export function logSiteActivity(state, id, minutes, at = state.time) {
  if (!siteImpact(id) || minutes <= 0) return
  const { activity } = state.urban.landUse
  const hours = at % DAY / 60
  activity[id] = (activity[id] ?? 0) + minutes * (hours >= 20 || hours <= 6 ? 1.47 : 1)
}

export function nuisanceAt(state, home) {
  return state.urban.landUse.readings[home]
}

export function nightWorkRestricted(state, place, time) {
  const hour = time % DAY / 60
  return state.urban.landUse.restrictions[place] > time && (hour < 7 || hour >= 19.5)
}

export function closeLandUseDay(state) {
  const land = state.urban.landUse
  const day = Math.floor(state.time / DAY)
  const wind = Math.cos(day / 23) * 0.38 + 0.47
  for (const [home, nearby] of Object.entries(geometry)) {
    let noise = 0
    let air = 0
    let source = null
    let strongest = 0
    for (const link of nearby) {
      const work = Math.min(1.4, (land.activity[link.site] ?? 0) / 660)
      const factor = work * link.weight * (land.protections[link.site] ?? 1)
      const n = link.impact.noise * factor * 0.70
      const a = link.impact.air * factor * (0.22 + Math.max(0, link.east * wind)) * (1 - state.urban.weather.severity * 0.42)
      noise += n
      air += a
      if (n + a > strongest) {
        source = link.site
        strongest = n + a
      }
    }
    const previous = land.readings[home]
    const value = Math.min(1.4, (previous?.value ?? 0) * 0.48 + (noise + air) * 0.52)
    land.readings[home] = { day, value, noise, air, source: source ?? previous?.source ?? null,
      sustained: value >= 0.35 ? (previous?.sustained ?? 0) + 1 : 0 }
  }
  land.activity = {}
}

export function nuisanceComplaint(state, resident) {
  const reading = nuisanceAt(state, resident.home)
  return resident.age >= 16 && !(resident.nextNuisanceComplaint > state.time) && reading?.sustained >= 2 && reading.source ? reading : null
}

export function fileNuisanceComplaint(context, resident, summarized = false) {
  const { state, record } = context
  const reading = nuisanceComplaint(state, resident)
  const hall = places.townhall
  if (!reading || (!summarized && (resident.mode !== 'idle' || resident.location !== hall.id
    || distances(resident, hall) > Math.max(hall.width, hall.depth) / 2 + 7))) return false
  const land = state.urban.landUse
  const target = reading.source
  resident.nextNuisanceComplaint = state.time + DAY * 23
  const file = (land.complaints[target] ??= []).filter(entry => state.time - entry.time < DAY * 16 && entry.residentId !== resident.id)
  file.push({ residentId: resident.id, name: resident.name, home: resident.home, time: state.time, score: reading.value })
  land.complaints[target] = file
  if (file.length >= 4 && !(land.restrictions[target] > state.time)) {
    land.restrictions[target] = state.time + DAY * 35
    const petition = { place: target, time: state.time, residents: file.slice(-8), status: '夜间作业受限', summarized }
    land.petitions.unshift(petition)
    if (land.petitions.length > 28) land.petitions.pop()
    record('town', `${file.length} 位居民联名反映${places[target].name}扰民`, '镇务要求减少夜间作业，规划组将检查隔声、除尘和装卸时段。',
      file.slice(-8).map(entry => entry.residentId))
  } else if (!summarized) record('town', `${resident.name}提交扰民意见`, `反映${places[target].name}的噪声或扬尘。`, [resident.id])
  return true
}
