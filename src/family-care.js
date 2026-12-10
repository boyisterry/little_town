import { DAY_MINUTES as DAY, RETIREMENT_AGE } from './demographic-rates.js'
import { places } from './world-data.js'

export const escortAge = 12
export const nurserySites = Object.values(places).filter(place => place.service === 'nursery')
export const nurseryTravelLimit = 105

export function nurseryCapacity(state, id, staff) {
  return Math.min(state.urban.assets[id].capacity, staff * 6)
}

export function guardiansOf(child, lookup) {
  return child.parents.map(lookup).filter(adult => adult?.age >= 18 && adult.home === child.home)
}

export function canTeach(person) {
  const service = places[person.work]?.service
  return person.age >= 18 && (service === 'nursery' ? /照护师|托育助理/.test(person.role)
    : service === 'school' && /教师|教学助理/.test(person.role))
}

export function schoolEligible(place, age) {
  return place?.service === 'school' && age >= (place.minStudyAge ?? 6)
}

// Registration needs a reachable teacher on the roster. Actual teaching still requires a delivered shift.
export function schoolTeacherAvailable(context, person, day) {
  return person.age < RETIREMENT_AGE && ['worker', 'owner'].includes(person.kind) && canTeach(person)
    && person.needs.health >= 38 && !(person.medicalLeaveDay > day)
    && Number.isFinite(context.routeDistance(person.home, person.work))
}

export function hasSchoolHandoff(person) {
  return Boolean(person.schoolCare?.claim) || ['walking', 'school', 'stranded'].includes(person.schoolCare?.phase)
}

export function canAttendCampus(person, campus) {
  return person.schoolCare?.phase === 'school' ? person.schoolCare.school === campus
    : person.age >= escortAge && !hasSchoolHandoff(person)
}

export function schoolDay(person, time, campus = person.work) {
  if (campus !== person.work) return null
  const school = places[campus]
  if (school?.service === 'nursery' ? person.age < 3 || person.age >= 6
    : person.kind !== 'student' || !schoolEligible(school, person.age)) return null
  return campusHours(school, time)
}

function campusHours(school, time) {
  if (!school) return null
  const nursery = school.service === 'nursery'
  const day = Math.floor(time / DAY)
  if (day % 7 >= 5) return null
  const start = day * DAY
  return {
    admission: start + Math.max(school.hours[0] * 60, nursery ? 440 : 455),
    lastAdmission: start + (nursery ? 630 : 610),
    release: start + (nursery ? 930 : 960),
    pickupBy: start + Math.min(school.hours[1] * 60 - 8, nursery ? 1050 : 1040),
  }
}

export function careDuty(child, time) {
  if (child.age >= escortAge && !['school', 'walking', 'stranded'].includes(child.schoolCare?.phase)) return null
  const care = child.schoolCare
  if (care?.phase === 'walking') return null
  if (care?.phase === 'stranded') return { kind: 'recover', child, place: child.location, ready: time, due: time + 30 }
  if (care?.phase === 'school') {
    const hours = care.drop && campusHours(places[care.school], care.drop.time)
    return { kind: 'pickup', child, place: care.school, ready: hours?.release ?? time, due: hours?.pickupBy ?? time }
  }
  const hours = schoolDay(child, time)
  if (!hours || time >= hours.lastAdmission || care?.drop?.time >= Math.floor(time / DAY) * DAY
    || child.location !== child.home || child.mode !== 'idle') return null
  return { kind: 'drop', child, place: child.work, ready: hours.admission, due: hours.lastAdmission }
}

// Only the planning branch receives this handoff. No staff, attendance or live household claim is invented.
export function projectSchoolHandoff(child, option, time, admitted) {
  if (!admitted && option.escortStage !== 'drop') return child
  const campus = admitted && option.escortStage === 'drop'
  const stranded = admitted && option.escortSafeReturn === false
  const schoolCare = { ...child.schoolCare, phase: campus ? 'school' : stranded ? 'stranded' : 'home',
    claim: null, retryAt: admitted ? 0 : time + 12 }
  if (campus) {
    schoolCare.school = option.escortSchool
    schoolCare.drop = { time }
  } else if (admitted && !stranded) {
    schoolCare.homeAt = time
  }
  return { ...child, schoolCare, location: campus || stranded ? option.escortSchool : child.home,
    mode: 'idle', onRoad: false, activityKind: 'idle', activityUntil: time }
}
