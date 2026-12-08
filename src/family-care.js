import { DAY_MINUTES as DAY } from './demographic-rates.js'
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

export function schoolDay(person, time, campus = person.work) {
  const school = places[campus]
  const nursery = school?.service === 'nursery'
  if (nursery ? person.age < 3 || person.age >= 6 : school?.service !== 'school'
    || person.kind !== 'student' || person.age < (school.minStudyAge ?? 6)) return null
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
    const hours = schoolDay(child, care.drop.time, care.school)
    return { kind: 'pickup', child, place: care.school, ready: hours?.release ?? time, due: hours?.pickupBy ?? time }
  }
  const hours = schoolDay(child, time)
  if (!hours || time >= hours.lastAdmission || care?.drop?.time >= Math.floor(time / DAY) * DAY
    || child.location !== child.home || child.mode !== 'idle') return null
  return { kind: 'drop', child, place: child.work, ready: hours.admission, due: hours.lastAdmission }
}
