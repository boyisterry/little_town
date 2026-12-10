import test from 'node:test'
import assert from 'node:assert/strict'
import { medicalPrograms } from '../src/care-data.js'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { careContext, careOffers, careTransition, createHealthcare, finishCare, initHealthcare, inpatientBeds, treatmentProgram } from '../src/healthcare.js'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'

const time = 600
const clinic = 'clinic_south'
const pharmacy = 'pharmacy_south'
const sites = Object.fromEntries(Object.keys(medicalPrograms).map(program => [program, []]))
sites.primary = sites.prenatal = [{ id: clinic }]
sites.pharmacy = [{ id: pharmacy }, { id: 'pharmacy_west' }]
sites.maternity = [{ id: 'hospital' }]
sites.emergency = [{ id: 'hospital' }]
sites.rehab = [{ id: 'clinic_east' }]
sites.testing = [{ id: 'lab_central' }]
const complete = (medical, program, health, details = {}) => careTransition({ medical, program, health,
  place: sites[program][0].id, time, minutes: medicalPrograms[program].duration, injury: 0, ...details })
const offers = (resident, projected) => careOffers(resident, projected, { sites, medical: resident.medical }, () => true)
const programs = (resident, projected) => offers(resident, projected).map(option => option.medicalProgram)

function patient() {
  const person = { id: 'patient', name: 'Patient', kind: 'worker', age: 40, needs: { health: 67 }, exposure: { injury: 0 } }
  initHealthcare(person)
  return person
}

test('projected care opens a prescription and projected dispensing clears only that branch', () => {
  const person = patient()
  Object.freeze(person.medical)
  assert.deepEqual(programs(person, { time, needs: person.needs }), ['primary'])
  const visit = complete(person.medical, 'primary', person.needs.health)
  assert.equal(visit.medical.nextCheck, time + 200)
  assert.equal(visit.medical.order.program, 'pharmacy')
  assert.equal(visit.medical.order.expires, time + 7 * DAY)
  assert.equal(visit.medical.order.trigger, undefined)
  const next = { time, needs: { health: person.needs.health + visit.healing }, medical: visit.medical }
  assert.deepEqual(offers(person, next).map(option => option.destination), [pharmacy, 'pharmacy_west'])
  assert.deepEqual(programs(person, { ...next, medical: person.medical }), [])
  assert.deepEqual(programs(person, { ...next, time: time + 199, needs: person.needs }), ['pharmacy', 'pharmacy'])
  assert(programs(person, { ...next, time: time + 200, needs: person.needs }).includes('primary'))

  Object.freeze(visit.medical.order)
  Object.freeze(visit.medical)
  const filledAt = time + 20
  const filled = complete(visit.medical, 'pharmacy', next.needs.health, { time: filledAt })
  assert.equal(filled.medical.order, null)
  assert.equal(filled.medical.nextCheck, filledAt + 135)
  assert.deepEqual(programs(person, { ...next, time: filledAt, medical: filled.medical }), [])
  assert.equal(visit.medical.order.program, 'pharmacy')
  assert.equal(person.medical.order, null)
  assert.equal(person.medical.nextCheck, 0)
  assert.equal(complete(person.medical, 'pharmacy', next.needs.health), null)
  assert.equal(complete(visit.medical, 'pharmacy', next.needs.health, { time: visit.medical.order.expires }), null)
})

test('orders use pre-treatment health and resolve a testing order on either side of the review threshold', () => {
  const medical = patient().medical
  assert.equal(complete(medical, 'primary', 75).next.program, 'pharmacy')
  assert.equal(complete(medical, 'primary', 76).next, null)
  const ordered = complete(medical, 'primary', 62)
  assert(62 + ordered.healing >= 76)
  assert.equal(ordered.next.program, 'testing')
  const reviewed = complete(ordered.medical, 'testing', 73, { time: time + 30 })
  assert.equal(reviewed.medical.lastTest.needsReview, true)
  assert.equal(reviewed.medical.order.program, 'specialist')
  const cleared = complete(ordered.medical, 'testing', 74, { time: time + 30 })
  assert.equal(cleared.medical.lastTest.needsReview, false)
  assert.equal(cleared.medical.order, null)
  assert.equal(ordered.medical.lastTest, undefined)
})

test('specialty visits require their own valid order and old saved leaves preserve their meaning', () => {
  const medical = patient().medical
  assert.equal(treatmentProgram({ id: 'health/maternal/clinic_south/normal' }, clinic), 'prenatal')
  assert.equal(treatmentProgram({ id: 'health/follow-up/hospital/brief' }, 'hospital'), 'specialist')
  for (const program of ['inpatient', 'specialist']) {
    const visit = { medical, time, program, injury: 30, health: 45, place: 'hospital', minutes: 30 }
    assert.equal(careTransition(visit), null)
    assert.equal(careTransition({ ...visit, medical: { ...medical, order: { program: 'testing', expires: time + 10 } } }), null)
    assert(careTransition({ ...visit, medical: { ...medical, order: { program, expires: time + 10 } } }))
  }
})

test('care menus use projected screening cooldown and injury', () => {
  const person = patient()
  person.pregnancy = {}
  const screened = complete(person.medical, 'prenatal', 67)
  assert.equal(screened.medical.nextScreen, time + 14 * DAY)
  const next = { time: screened.medical.nextScreen - 1, needs: { health: 80 }, medical: screened.medical }
  assert.deepEqual(programs(person, next), [])
  assert.deepEqual(programs(person, { ...next, time: next.time + 1 }), ['prenatal', 'maternity'])

  person.exposure.injury = 24
  const rehab = complete(person.medical, 'rehab', 67, { injury: person.exposure.injury })
  assert(programs(person, { time, needs: person.needs }).includes('emergency'))
  assert(!programs(person, { ...next, time, medical: rehab.medical, injury: rehab.injury }).includes('emergency'))
  assert.equal(person.exposure.injury, 24)
})

test('live completion shares the transition and alone attributes referrals and consumes stock', () => {
  const person = patient()
  const doctor = { id: 'doctor', name: 'Doctor', kind: 'worker', work: clinic, role: '全科医生', plan: { id: 'd1' } }
  const dispenser = { id: 'dispenser', name: 'Dispenser', kind: 'worker', work: pharmacy, role: '药师' }
  const healthcare = createHealthcare()
  const stock = { medicines: 0 }
  const state = { time, urban: { healthcare, industry: { stock: { [pharmacy]: stock } }, quality: { lots: {} } } }
  const visits = []
  const context = { state, lookup: id => [doctor, dispenser].find(person => person.id === id),
    record: (...args) => visits.push(args) }
  const expected = complete(person.medical, 'primary', person.needs.health, { staff: doctor })
  const checkup = finishCare(context, person, clinic, 'primary', doctor.id, medicalPrograms.primary.duration)
  assert.equal(checkup.health, expected.healing)
  assert.deepEqual(person.medical.order, expected.medical.order)
  assert.equal(person.medical.order.trigger.actorId, doctor.id)
  assert.equal(person.medical.order.trigger.decisionId, doctor.plan.id)
  assert.equal(person.medical.nextCheck, expected.medical.nextCheck)
  assert.equal(healthcare.prescriptions, 1)
  assert.equal(healthcare.visits[0], person.medical.last)

  state.time += 20
  const fill = () => finishCare(context, person, pharmacy, 'pharmacy', dispenser.id, medicalPrograms.pharmacy.duration)
  assert.equal(fill(), null)
  assert.equal(healthcare.filled, 0)
  assert.equal(person.medical.order.program, 'pharmacy')
  assert.equal(person.medical.nextCheck, expected.medical.nextCheck)
  stock.medicines = medicalPrograms.pharmacy.dose
  assert(fill())
  assert.equal(stock.medicines, 0)
  assert.equal(healthcare.filled, 1)
  assert.equal(person.medical.order, null)
  assert.equal(visits.length, 2)
})

test('a live ward counts existing admissions before prioritizing a new patient and rejects an expired order', () => {
  const town = createSimulation()
  const { state } = town
  const ward = 'hospital'
  const capacity = inpatientBeds(state, ward)
  const [doctor, urgent, expired, ...occupants] = state.residents.filter(person => person.age >= 23 && person.age < 60).slice(0, capacity + 3)
  assert.equal(occupants.length, capacity)
  for (const person of state.residents) Object.assign(person, { action: null, trip: null, mode: 'idle', activityKind: 'rest',
    activityUntil: state.time + 200, chatUntil: 0, contactAt: state.time + 200 })
  for (const person of [doctor, urgent, expired, ...occupants]) Object.assign(person, places[ward].entrance,
    { location: ward, destination: ward, onRoad: false })
  town.command('advance', 1)

  Object.assign(doctor, { kind: 'worker', role: '住院医师', work: ward, activityKind: 'work', activityStarted: state.time,
    action: { kind: 'work', destination: ward } })
  for (const person of [urgent, expired, ...occupants]) {
    const end = person === expired ? state.time + 1 : state.time + 180
    Object.assign(person, { activityKind: 'health', activityStarted: state.time, servedMinutes: 0, medicalVisit: null,
      action: { id: `medical:inpatient:${ward}`, kind: 'health', medicalProgram: 'inpatient', destination: ward, duration: 100, effects: {} },
      medical: { ...person.medical, order: { program: 'inpatient', expires: end } } })
    person.needs.health = 95
    person.exposure.injury = 0
  }
  for (const person of occupants) person.medicalVisit = { program: 'inpatient', staffId: doctor.id }
  urgent.needs.health = 4
  urgent.exposure.injury = 95
  const facility = state.urban.healthcare.facilities[ward]
  const worked = facility.hours
  town.command('advance', 1)
  assert.equal(facility.beds, capacity)
  assert(facility.hours > worked)
  assert.equal(urgent.medicalVisit, null)
  assert.equal(expired.servedMinutes, 0)
  assert.equal(expired.medicalVisit, null)

  occupants[0].action = null
  occupants[0].activityKind = 'rest'
  town.command('advance', 1)
  assert.equal(facility.beds, capacity)
  assert.equal(urgent.medicalVisit?.staffId, doctor.id)
})

test('a distant referral needs a reachable and open route before its order expires', () => {
  const town = createSimulation()
  const { state } = town
  const resident = town.state.residents.find(person => person.age >= 23 && person.age < 60)
  const projected = { time, needs: { health: 86 }, medical: { ...resident.medical, order: null } }
  const contextAt = distance => careContext(state, resident, (_from, to) => to === 'lab_central' ? distance : 0, () => true,
    length => length / 1.7)
  const lab = contextAt(350)
  assert.equal(lab.sites.testing[0]?.local, false)
  const testedAt = context => careOffers(resident, projected, context, () => true).some(option => option.medicalProgram === 'testing')
  assert(!testedAt(lab))
  projected.medical.order = { program: 'testing', expires: time + 210 }
  assert(!testedAt(lab))
  projected.medical.order.expires = time + 260
  assert(testedAt(lab))
  assert(!testedAt(contextAt(Infinity)))
  const visitEnd = time + 230
  assert(!careOffers(resident, projected, lab, (_place, at) => at < visitEnd).some(option => option.medicalProgram === 'testing'))
})

async function startChildVisit() {
  const town = createSimulation(14573)
  const { state } = town
  const child = town.resident('zhou')
  const guardian = town.resident('he')
  const hospital = 'hospital'
  const staff = state.residents.find(person => person !== guardian && person.age >= 23 && person.age < 55)
  const backup = state.residents.find(person => person !== staff && person !== guardian && person.age >= 23 && person.age < 55)
  for (const person of state.residents) Object.assign(person, { action: null, trip: null, mode: 'idle', activityKind: 'rest',
    onRoad: false, parkPath: null, activityUntil: state.time + 700, chatUntil: 0, contactAt: state.time + 700 })
  for (const [person, site] of [[child, child.home], [guardian, child.home], [backup, child.home], [staff, hospital]]) {
    Object.assign(person, places[site].entrance, { location: site, destination: site })
  }
  backup.home = child.home
  child.schoolCare = { claim: null, phase: 'home' }
  child.parents.push(backup.id)
  if (!guardian.children.includes(child.id)) guardian.children.push(child.id)
  backup.children.push(child.id)
  Object.assign(staff, { kind: 'worker', work: hospital, role: '急诊医生', activityKind: 'work',
    activityStarted: state.time, action: { id: 'work', kind: 'work', destination: hospital, effects: {} } })
  child.needs.health = 28
  child.exposure.injury = 29
  guardian.activityUntil = state.time
  let offer
  const id = `care-escort:${child.id}:medical:emergency:${hospital}`
  const unregister = town.models.registerAdapter('guardian-fixture', ({ context }) => {
    offer = context.options.find(option => option.id === id)
    return { actionId: offer?.id }
  })
  town.models.bind(guardian.id, { provider: 'guardian-fixture', model: 'valid-choice' })
  town.command('pause', false)
  const start = state.time
  while (state.time === start) town.step(0.1)
  await new Promise(resolve => setImmediate(resolve))
  town.command('advance', 1)
  unregister()
  assert(offer?.localProbability > 0)
  assert.equal(guardian.plan.chosenId, id)
  assert.equal(child.healthTrip?.guardian, guardian.id)
  assert(child.healthTrip.pickedAt != null && guardian.trip?.option.careStage === 'outbound')
  return { town, state, child, guardian, staff, backup, hospital }
}

test('a guardian takes a child to a staffed facility and brings the child home after loading a mid-trip save', async () => {
  const fixture = await startChildVisit()
  const restored = createSimulation(14573, JSON.parse(JSON.stringify(fixture.town.snapshot())))
  const child = restored.resident(fixture.child.id)
  const guardian = restored.resident(fixture.guardian.id)
  const backup = restored.resident(fixture.backup.id)
  backup.activityUntil = restored.state.time
  restored.command('advance', 1)
  assert.equal(child.healthTrip.guardian, guardian.id)
  assert(!backup.plan.options.some(option => option.id.startsWith(`care-escort:${child.id}:`)))
  for (let minute = 0; !child.medical.lastEscort && minute < 280; minute++) {
    restored.command('advance', 1)
    assert(Math.hypot(child.x - guardian.x, child.z - guardian.z) < 1)
  }
  const visit = child.medical.last
  const trip = child.medical.lastEscort
  assert(visit && trip)
  assert.equal(visit.guardianId, guardian.id)
  assert.equal(visit.residentId, fixture.staff.id)
  assert.equal(visit.place, fixture.hospital)
  assert(trip.pickedAt < trip.arrivedAt && trip.arrivedAt < trip.treatedAt && trip.treatedAt < trip.returnedAt)
  assert.equal(child.location, child.home)
  assert.equal(child.healthTrip, null)
  assert.equal(guardian.plan.status, 'completed')
})

test('a clinic closure during an escorted journey preserves supervision and records no treatment', async () => {
  const { town, state, child, guardian, hospital } = await startChildVisit()
  state.urban.assets[hospital].active = false
  for (let minute = 0; !child.medical.lastEscort && minute < 260; minute++) town.command('advance', 1)
  assert(child.medical.lastEscort?.returnedAt != null)
  assert.equal(child.medical.lastEscort.treatedAt, undefined)
  assert.equal(child.medical.last, null)
  assert.equal(child.location, child.home)
  assert.equal(guardian.plan.status, 'interrupted')
})
