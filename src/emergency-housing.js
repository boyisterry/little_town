import { places } from './world-data.js'
import { availableUtility } from './utility-network.js'
import { DAY_MINUTES } from './demographic-rates.js'
import { escortAge, guardiansOf } from './family-care.js'
import { minimumHomeCondition } from './population-policy.js'

const homes = Object.values(places).filter(place => place.beds)
export function habitableHome(state, id) {
  const asset = state.urban.assets[id]
  return asset?.active && !asset.fireDamage && asset.condition >= minimumHomeCondition
}

export function safeEmergencyHome(state, id) {
  return habitableHome(state, id) && availableUtility(state, 'water', id) >= 0.10 && availableUtility(state, 'power', id) >= 0.10
}

export function registerFireDisplacement(state, incident) {
  for (const resident of state.residents) {
    if (resident.home !== incident.place) continue
    resident.evacuation = { incidentId: incident.id, origin: incident.place, since: state.time, placedAt: null }
  }
}

function sameDisplacement(person, pending, returning) {
  const other = person?.evacuation
  return other && other.incidentId === pending.incidentId && other.origin === pending.origin && (other.placedAt != null) === returning
}

function closeTogether(adult, child) {
  return adult.location === child.location && Math.hypot(adult.x - child.x, adult.z - child.z) <= 8
}

function leavesAnotherGuardian(context, adult, companions) {
  // Registering a new home must not sever the last co-resident guardianship of a child left behind.
  return adult.children.map(context.lookup).every(child => {
    if (!child || child.age >= escortAge || companions.includes(child)) return true
    const guardians = guardiansOf(child, context.lookup)
    return !guardians.includes(adult) || guardians.some(guardian => guardian !== adult
      && (guardian.trip?.option ?? guardian.action)?.kind !== 'evacuation')
  })
}

export function liveEvacuationCompanions(context, adult) {
  const pending = adult.evacuation
  if (!pending || pending.following || adult.age < escortAge) return null
  const children = adult.children.map(context.lookup).filter(child => child?.age < escortAge
    && sameDisplacement(child, pending, pending.placedAt != null) && !child.evacuation.following
    && guardiansOf(child, context.lookup).includes(adult) && child.mode === 'idle' && !child.trip
    && !child.schoolCare?.claim && !['school', 'walking'].includes(child.schoolCare?.phase) && closeTogether(adult, child))
  return leavesAnotherGuardian(context, adult, children) ? children : null
}

export function evacuationOffers(context, person, from, summarized = false) {
  const { state, lookup, routeDistance } = context
  const pending = person.evacuation
  if (!pending || person.age < escortAge || pending.following) return []
  const returning = pending.placedAt != null
  const companions = summarized ? person.children.map(lookup).filter(child => child?.age < escortAge
    && child.home === person.home && child.evacuation?.incidentId === pending.incidentId && child.evacuation.origin === pending.origin
    && !child.evacuation.following) : liveEvacuationCompanions(context, person)
  if (!companions) return []
  const members = [person, ...companions]
  const occupied = {}
  for (const other of state.residents) occupied[other.home] = (occupied[other.home] ?? 0) + 1
  return (returning ? [places[pending.origin]] : homes)
    .filter(place => place.id !== person.home && safeEmergencyHome(state, place.id) && state.urban.assets[place.id].capacity - (occupied[place.id] ?? 0) >= members.length)
    .map(place => ({ place, meters: routeDistance(from, place.id) }))
    .filter(({ meters }) => meters <= (person.car ? 350 : 250))
    .sort((a, b) => a.meters - b.meters).slice(0, 2).map(({ place, meters }) => ({
      id: `evacuation-${returning ? 'return' : 'shelter'}:${place.id}`, kind: 'evacuation', nodeId: 'incident-avoid',
      destination: place.id, incidentId: pending.incidentId, returning, meters, companions: members.slice(1).map(child => child.id),
      label: returning ? `验收后返回${place.name}` : `前往${place.name}临时安置`,
      duration: 12, bonus: returning ? 61 : 115, source: returning ? '原住处已检查完毕并恢复水电' : '火灾后需要安全床位、水电和通行路线',
    }))
}

export function checkInEvacuees(context, adult, option, companions, summarized = false) {
  const { state, milestone } = context
  const moved = [adult, ...companions].filter(person => person.evacuation?.incidentId === option.incidentId && person.home !== option.destination)
  if (!moved.includes(adult) || !safeEmergencyHome(state, option.destination)) return 0
  if (!summarized) {
    const pending = adult.evacuation
    if (adult.age < escortAge || pending.following || !places[option.destination]?.beds || adult.location !== option.destination
      || adult.mode !== 'idle' || adult.onRoad || (pending.placedAt != null) !== option.returning
      || option.returning && option.destination !== pending.origin
      || !option.returning && option.destination === pending.origin
      || moved.length !== option.companions.length + 1 || new Set(companions).size !== option.companions.length
      || !companions.every(child => option.companions.includes(child.id) && child.age < escortAge && child.mode === 'idle'
        && !child.trip && !child.onRoad && !child.schoolCare?.claim && !['school', 'walking'].includes(child.schoolCare?.phase)
        && child.evacuation?.following === adult.id && sameDisplacement(child, pending, option.returning)
        && guardiansOf(child, context.lookup).includes(adult) && closeTogether(adult, child))
      || !leavesAnotherGuardian(context, adult, companions)) return 0
  }
  const occupied = state.residents.filter(person => person.home === option.destination).length
  if (occupied + moved.length > state.urban.assets[option.destination].capacity) return 0
  for (const person of moved) {
    const pending = person.evacuation
    person.home = option.destination
    person.schoolCare = null
    if (option.returning) delete person.evacuation
    else person.evacuation = { ...pending, following: null, placedAt: state.time, assistedBy: adult.id }
    milestone(person, option.returning ? '火灾后返家' : '火灾临时安置',
      `到达${places[option.destination].name}，核对了空床位和可用水电。`)
  }
  const incident = [...state.urban.incidents, ...state.urban.archive].find(item => item.id === option.incidentId)
  if (incident) {
    const record = { residentId: adult.id, name: adult.name, members: moved.map(person => person.id), place: option.destination,
      time: state.time, returning: option.returning, summarized, meters: option.meters }
    incident.shelterLog ??= []
    incident.shelterLog.push(record)
  }
  return moved.length
}

export function settleDailyEvacuation(context) {
  const { state, lookup, routeDistance } = context
  const day = Math.floor(state.time / DAY_MINUTES)
  const time = new Map()
  const evacuating = state.residents.filter(person => person.evacuation)
  for (const person of evacuating) {
    const [option] = evacuationOffers(context, person, person.home, true)
    if (!option) continue
    const companions = option.companions.map(lookup).filter(Boolean)
    if (!checkInEvacuees(context, person, option, companions, true)) continue
    time.set(person.id, 12 + option.meters / 2.2)
  }
  for (const child of evacuating) {
    if (child.age >= escortAge || !child.evacuation || child.evacuation.placedAt != null || guardiansOf(child, lookup).length) continue
    const guardian = state.residents.find(person => person.age >= 18 && person.home !== child.home && person.children.includes(child.id)
      && safeEmergencyHome(state, person.home) && routeDistance(child.home, person.home) < 160)
    if (!guardian || guardian.medicalLeaveDay > day || time.has(guardian.id)) continue
    const destination = guardian.home
    if (state.residents.filter(person => person.home === destination).length >= state.urban.assets[destination].capacity) continue
    const minutes = 20 + routeDistance(child.home, destination) / 1.2
    child.home = destination
    child.schoolCare = null
    child.evacuation.placedAt = state.time
    child.evacuation.assistedBy = guardian.id
    context.milestone(child, '监护人接至临时住处', `${guardian.name}接到${places[destination].name}。`)
    time.set(guardian.id, minutes)
  }
  return time
}
