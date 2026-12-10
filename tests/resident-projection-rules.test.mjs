import test from 'node:test'
import assert from 'node:assert/strict'
import { sharedCandidates } from '../src/decision-library.js'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { careDuty, projectSchoolHandoff, schoolDay } from '../src/family-care.js'
import { pantryOwner, projectFoodPortion } from '../src/food-chain.js'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'

function menuEntry(id, kind, requirement, destination, durations) {
  return {
    tag: destination === 'home' ? 'home' : 'meal',
    requirement,
    variants: Object.entries(durations).map(([style, duration]) => ({
      id: `${id}-${style}`, kind, destination, style, duration,
    })),
  }
}

test('projected continuation filters before the quota and returns one representative duration', () => {
  const meals = Array.from({ length: 20 }, (_, index) =>
    menuEntry(`meal-${index}`, 'meal', 'hungry', `eatery-${index}`, { brief: 16, normal: 29 }))
  const leisure = menuEntry('leisure', 'leisure', 'day', 'home', { brief: 20, normal: 36, extended: 58 })
  const profile = {
    resident: { age: 30, home: 'home', mood: { stress: 65, value: 55 } },
    interests: new Set(),
    menu: [...meals, leisure],
  }
  const projected = { time: 540, location: 'home', stress: 10, needs: { energy: 100, hunger: 95, fulfillment: 60 } }
  const before = structuredClone({ profile, projected })
  const isOpen = () => true

  const unfiltered = sharedCandidates(profile, projected, isOpen, true)
  assert.equal(unfiltered.length, 18)
  assert(unfiltered.every(option => option.kind === 'meal'), 'meals fill the continuation quota without canUse')

  const eligible = sharedCandidates(profile, projected, isOpen, true, option => option.kind !== 'meal')
  assert.deepEqual(eligible.map(({ id, style, duration }) => ({ id, style, duration })), [
    { id: 'leisure-extended', style: 'extended', duration: 58 },
  ])
  assert(unfiltered.every(option => option.motive > eligible[0].motive), 'the surviving option has lower motivation')
  assert.deepEqual({ profile, projected }, before)
})

test('projected school handoffs change duties only on their own branch', () => {
  const home = 'home02'
  const campus = 'school'
  const child = {
    id: 'pupil', age: 8, kind: 'student', home, work: campus, location: home,
    mode: 'idle', onRoad: false, activityKind: 'leisure', activityUntil: DAY + 600,
    schoolCare: Object.freeze({ phase: 'home', claim: 'guardian', retryAt: 0 }),
  }
  const liveBefore = structuredClone(child)
  Object.freeze(child)
  const hours = schoolDay(child, DAY)
  assert(hours, 'the fixture needs a weekday school session')
  const dropAt = hours.admission + 10
  const drop = { escortStage: 'drop', escortSchool: campus, escortSafeReturn: true }
  assert.deepEqual(careDuty(child, dropAt), {
    kind: 'drop', child, place: campus, ready: hours.admission, due: hours.lastAdmission,
  })

  const atSchool = projectSchoolHandoff(child, drop, dropAt, true)
  assert.equal(atSchool.location, campus)
  assert.deepEqual(atSchool.schoolCare, { phase: 'school', claim: null, retryAt: 0, school: campus, drop: { time: dropAt } })
  const atSchoolBefore = structuredClone(atSchool)
  Object.freeze(atSchool.schoolCare.drop)
  Object.freeze(atSchool.schoolCare)
  Object.freeze(atSchool)
  assert.deepEqual(careDuty(atSchool, dropAt), {
    kind: 'pickup', child: atSchool, place: campus, ready: hours.release, due: hours.pickupBy,
  }, 'admission replaces the drop duty with a pickup')

  const pickupAt = hours.release + 15
  const pickup = { ...drop, escortStage: 'pickup' }
  const pickedUp = projectSchoolHandoff(atSchool, pickup, pickupAt, true)
  assert.equal(pickedUp.location, home)
  assert.deepEqual(pickedUp.schoolCare, { ...atSchool.schoolCare, phase: 'home', homeAt: pickupAt })
  assert.equal(careDuty(pickedUp, pickupAt), null)

  const stranded = projectSchoolHandoff(atSchool, { ...pickup, escortSafeReturn: false }, pickupAt, true)
  assert.equal(stranded.location, campus)
  assert.deepEqual(stranded.schoolCare, { ...atSchool.schoolCare, phase: 'stranded' })
  assert.deepEqual(careDuty(stranded, pickupAt), {
    kind: 'recover', child: stranded, place: campus, ready: pickupAt, due: pickupAt + 30,
  })
  const recoveryAt = pickupAt + 10
  const recovered = projectSchoolHandoff(stranded, { ...pickup, escortStage: 'recover' }, recoveryAt, true)
  assert.equal(recovered.location, home)
  assert.deepEqual(recovered.schoolCare, { ...atSchool.schoolCare, phase: 'home', homeAt: recoveryAt })
  assert.equal(careDuty(stranded, recoveryAt)?.kind, 'recover', 'recovery only resolves its own branch')

  const refusedAt = dropAt + 20
  const refused = projectSchoolHandoff(child, drop, refusedAt, false)
  assert.equal(refused.location, home)
  assert.equal(refused.activityUntil, refusedAt)
  assert.deepEqual(refused.schoolCare, { phase: 'home', claim: null, retryAt: refusedAt + 12 })
  assert.equal(careDuty(refused, refusedAt + 12)?.kind, 'drop')

  assert.equal(careDuty(child, dropAt)?.kind, 'drop')
  assert.deepEqual(child, liveBefore)
  assert.deepEqual(atSchool, atSchoolBefore)
})

test('a projected meal excludes expired and uncooked lots without spending the live pantry', () => {
  const person = { id: 'resident', interests: [] }
  const stock = Object.freeze([
    Object.freeze({ group: 'fruit', units: 0.4, expires: 501 }),
    Object.freeze({ group: 'vegetable', units: 0.2, expires: 610 }),
    Object.freeze({ group: 'grain', units: 0.6, expires: 680 }),
    Object.freeze({ group: 'dairy', raw: true, units: 0.4, expires: 680 }),
  ])
  const fresh = projectFoodPortion(stock, 0.34, 502, person, true)
  assert.equal(fresh.quantity, 0.2)
  assert.deepEqual(fresh.portions.map(batch => batch.group), ['vegetable'])
  assert.equal(projectFoodPortion(fresh.stock, 0.34, 520, person, true).quantity, 0)
  assert.equal(projectFoodPortion(fresh.stock, 0.34, 520, person).quantity, 0.34)
  assert.equal(projectFoodPortion(stock, 0.34, 502, person, true).quantity, 0.2)
})

test('a live decision loses its fresh meal when the only usable lot will expire before eating', () => {
  const seed = 14573
  let subject
  let menu
  const town = createSimulation(seed, null, { inspectDecision: (person, summary) => {
    if (person === subject) menu = summary
  } })
  const { state } = town
  subject = state.residents.find(person => person.age >= 23 && person.age < 60 && person.children.length === 0)
  for (const person of state.residents) Object.assign(person, { action: null, trip: null, mode: 'idle', activityKind: 'rest',
    activityUntil: state.time + 200, chatUntil: 0, contactAt: state.time + 200 })
  Object.assign(subject, places[subject.home].entrance, { location: subject.home, destination: subject.home, parkPath: null, onRoad: false })
  state.urban.economy.stock.power = 0
  const pantry = pantryOwner(subject, id => town.resident(id)).provisions.pantry

  function evaluate(shelfLife) {
    const expires = state.time + shelfLife
    pantry.splice(0, pantry.length, { group: 'fruit', units: 1, expires }, { group: 'grain', units: 1, expires: expires + 50 })
    subject.action = null
    subject.trip = null
    subject.mode = 'idle'
    subject.location = subject.home
    subject.activityUntil = state.time
    subject.needs.hunger = 96
    town.command('advance', 1)
    assert.equal(pantry[0].units, 1)
    assert.equal(pantry[1].units, 1)
    const row = menu.options.find(option => option.id === 'home-meal')
    assert(row)
    return { row, trace: subject.plan.options.find(option => option.id === row.id) }
  }

  const usable = evaluate(70)
  assert(usable.row.probability > 0 && usable.trace.forecast.meal > 0.3)
  const expiring = evaluate(4)
  assert.equal(expiring.row.probability, 0)
  assert.equal(expiring.trace.forecast.meal, 0)
  assert.match(expiring.trace.forecast.risk, /用餐时可用的食材/)
})
