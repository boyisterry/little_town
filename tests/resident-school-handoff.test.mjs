import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY_MINUTES as DAY, YEAR_DAYS } from '../src/demographic-rates.js'
import { createSimulation } from '../src/simulation.js'
import { places, riverBridges, riverEast, riverWest, roadSegments } from '../src/world-data.js'

const seed = 14573
const save = town => structuredClone(town.snapshot())
const restore = checkpoint => createSimulation(seed, checkpoint)
const opening = save(createSimulation(seed))
const minute = town => town.command('advance', 1)
const enrollment = pupil => pupil.timeline.filter(({ title }) => ['入学', '升学', '转学', '复学'].includes(title))

// Skip clock time, not the live update at the seam under test.
function cutTo(town, time) {
  town.state.time = town.state.busClock = town.state.urban.infrastructure.river.watershed.integratedThrough = time
  town.state.urban.weather.until = time + 2 * DAY
  for (const { development } of town.state.residents) {
    development.settledAt = time
    development.lastDay = Math.floor(time / DAY)
  }
}

function at(town, person, place) {
  Object.assign(person, places[place].entrance, {
    location: place, destination: place, mode: 'idle', trip: null, action: null, onRoad: false, parkPath: null,
    activityKind: 'idle', activityUntil: town.state.time, chatUntil: 0,
  })
}

function quietTownAt(time) {
  const town = restore(opening)
  cutTo(town, time)
  // Keep the town's actual households, rosters and occupied seats, without replaying
  // hundreds of unrelated opening-minute plans after a synthetic clock jump.
  for (const person of town.state.residents) {
    at(town, person, person.home)
    person.activityUntil = time + 2 * DAY
    if (person.schoolCare) person.schoolCare = { phase: 'home' }
  }
  return town
}

function turnAtMidnight(pupil, age) {
  pupil.age = age - 1
  pupil.birthDay = 1 - age * YEAR_DAYS
}

test('turning twelve does not transfer or release a pupil from a school handoff', () => {
  const original = quietTownAt(DAY - 1)
  const childId = 'r79'
  const adultId = 'r271'
  const originalPupil = original.resident(childId)
  const oldCampus = 'north_school'
  const newCampus = 'west_school'
  assert.equal(originalPupil.work, oldCampus)
  turnAtMidnight(originalPupil, 12)
  at(original, originalPupil, originalPupil.home)
  // Use the saved state of a commissioned local campus, with the seeded teachers still on its roster.
  const project = original.state.urban.projects.find(item => item.place === newCampus)
  Object.assign(project, { status: 'complete', progress: 1, completedAt: original.state.time })
  Object.assign(original.state.urban.assets[newCampus], { active: true, condition: 97 })
  assert(original.routeDistance(originalPupil.home, newCampus) + 15 < original.routeDistance(originalPupil.home, oldCampus))
  // No guardian is able to start collection until after we observe the birthday boundary.
  for (const id of originalPupil.parents) {
    const adult = original.resident(id)
    at(original, adult, adult.home)
    adult.medicalLeaveDay = 2
  }
  const checkpoint = save(original)

  const free = restore(checkpoint)
  minute(free)
  assert.equal(free.resident(childId).age, 12)
  assert.equal(free.resident(childId).work, newCampus)
  assert.deepEqual(enrollment(free.resident(childId)).map(entry => entry.title), ['转学'])

  for (const phase of ['school', 'stranded']) {
    // Save again with the pupil in custody so presence and handoff indexes are rebuilt from the same state.
    const branch = restore(checkpoint)
    const waiting = branch.resident(childId)
    at(branch, waiting, oldCampus)
    const drop = { time: 510, adultId, staffId: 'r124' }
    waiting.schoolCare = { phase, school: oldCampus, drop, claim: null }
    const town = restore(save(branch))
    const pupil = town.resident(childId)
    minute(town)
    assert.equal(pupil.age, 12)
    assert.equal(pupil.schoolCare.phase, phase)
    assert.deepEqual(pupil.schoolCare.drop, drop)
    assert.equal(pupil.work, oldCampus)
    assert.deepEqual(enrollment(pupil), [])
    assert.equal(pupil.location, oldCampus)
    assert.equal(pupil.mode, 'idle')
    assert.equal(pupil.trip, null)
    assert.equal(pupil.plan.time, DAY)
    assert(pupil.plan.options.length > 0 && pupil.plan.options.every(option => option.place === oldCampus))

    // Start at the gate, but let the guardian choose and execute the overdue pickup/recovery.
    const adult = town.resident(adultId)
    at(town, adult, oldCampus)
    adult.medicalLeaveDay = 0
    for (let i = 0; i < 8 && pupil.schoolCare.phase !== 'walking'; i++) minute(town)
    assert.equal(pupil.schoolCare.phase, 'walking')
    assert.equal(pupil.schoolCare.claim, adultId)
    assert.equal(pupil.schoolCare.pickup.adultId, adultId)
    assert.equal(pupil.schoolCare.pickup.school, oldCampus)
    assert(pupil.schoolCare.pickup.time > DAY)
    for (let i = 0; i < 100 && pupil.schoolCare.phase === 'walking'; i++) {
      assert.equal(pupil.work, oldCampus)
      assert.equal(pupil.schoolCare.homeAt, undefined)
      assert.equal(pupil.trip, null)
      assert(Math.hypot(pupil.x - adult.x, pupil.z - adult.z) < 1)
      minute(town)
    }
    assert.equal(pupil.schoolCare.phase, 'home')
    assert.equal(pupil.schoolCare.claim, null)
    assert(pupil.schoolCare.homeAt > pupil.schoolCare.pickup.time)
    assert.equal(pupil.location, pupil.home)
    assert.equal(adult.location, pupil.home)
    assert.equal(pupil.work, oldCampus)

    cutTo(town, 2 * DAY - 1)
    minute(town)
    assert.equal(pupil.work, newCampus)
    assert.deepEqual(enrollment(pupil).map(({ title, time }) => [title, time]), [['转学', 2 * DAY]])
  }
})

test('a staffed lesson minute requires both the assigned and supervised campus, before release', () => {
  const release = 16 * 60
  const original = quietTownAt(release - 1)
  const pupil = original.resident('r35')
  assert.equal(pupil.age, 12)
  const campus = pupil.work
  const teacher = original.resident('he')
  at(original, pupil, campus)
  at(original, teacher, campus)
  pupil.schoolCare = { phase: 'school', school: campus, drop: { time: 530, adultId: pupil.parents[0], staffId: teacher.id } }
  for (const [person, kind] of [[pupil, 'study'], [teacher, 'work']]) {
    // Leave the actions running across release; verify delivery, not just the decision menu.
    Object.assign(person, {
      action: { id: kind, kind, destination: campus }, activityKind: kind,
      activityStarted: release - 20, activityUntil: release + 10, workAttendance: 0, servedMinutes: 0,
    })
  }
  const checkpoint = save(original)
  const valid = restore(checkpoint)
  const attending = valid.resident(pupil.id)
  const credit = student => [student.workAttendance, student.servedMinutes]
  minute(valid)
  assert.deepEqual(credit(attending), [1, 1])
  minute(valid)
  assert.deepEqual(credit(attending), [1, 1], 'the interval starting at release is not a lesson')

  for (const [reason, vary] of [
    ['wrong assignment', student => { student.work = 'north_school' }],
    ['wrong supervised campus', student => { student.schoolCare.school = 'north_school' }],
    ['stranded, not supervised instruction', student => { student.schoolCare.phase = 'stranded' }],
  ]) {
    const variant = structuredClone(checkpoint)
    vary(variant.world.residents.find(person => person.id === pupil.id))
    const town = restore(variant)
    minute(town)
    assert.deepEqual(credit(town.resident(pupil.id)), [0, 0], reason)
  }
})

test('primary enrollment waits for a qualified, reachable campus with a free seat', () => {
  const original = quietTownAt(DAY - 1)
  const child = original.resident('r55')
  turnAtMidnight(child, 6)
  at(original, child, child.home)
  const nearest = 'school'
  const full = 'north_school'
  const acrossRiver = 'eastborough_4_school'
  for (const person of original.state.residents.filter(person => person.work === nearest && person.kind === 'worker')) {
    person.role = '校务员'
  }
  // Give the distant school a teacher who can still reach it, unlike the applicant.
  const eastTeacher = original.resident('r202')
  Object.assign(eastTeacher, { home: 'eastborough_1_a', work: acrossRiver, role: '教学助理' })
  at(original, eastTeacher, eastTeacher.home)
  original.state.urban.assets[full].capacity = original.state.residents.filter(person => person.kind === 'student' && person.work === full).length
  assert(Number.isFinite(original.routeDistance(child.home, acrossRiver)))
  original.state.urban.blocked = roadSegments.filter(road => road.axis === 'x' && riverBridges.includes(road.from.z)
    && road.from.x < riverWest(road.from.z) && road.to.x > riverEast(road.from.z)).map(road => road.id)
  original.state.urban.revision++
  assert.equal(original.routeDistance(child.home, acrossRiver), Infinity)
  assert(Number.isFinite(original.routeDistance(eastTeacher.home, acrossRiver)))
  assert(original.routeDistance(child.home, nearest) < original.routeDistance(child.home, full))

  const checkpoint = save(original)
  const held = restore(checkpoint)
  held.state.urban.assets[full].capacity++
  const supervised = held.resident(child.id)
  const nursery = supervised.work
  at(held, supervised, nursery)
  supervised.schoolCare = { phase: 'school', school: nursery, drop: { time: 510, adultId: supervised.parents[0] } }
  for (const id of supervised.parents) held.resident(id).medicalLeaveDay = 2
  minute(held)
  assert.equal(supervised.age, 6)
  assert.equal(supervised.schoolCare.phase, 'school')
  assert.equal(supervised.work, nursery, 'an open seat does not replace an active nursery handoff')
  assert.deepEqual(enrollment(supervised), [])

  const town = restore(checkpoint)
  const pupil = town.resident(child.id)
  minute(town)
  assert.equal(pupil.age, 6)
  assert.equal(pupil.work, null)
  assert.deepEqual(enrollment(pupil), [])
  assert(pupil.timeline.some(entry => entry.title === '进入小学年龄' && entry.time === DAY))

  cutTo(town, 2 * DAY - 1)
  town.state.urban.assets[full].capacity++
  const retry = save(town)
  const closer = restore(retry)
  closer.resident('he').role = '小学教师'
  minute(closer)
  assert.equal(closer.resident(child.id).work, nearest, 'prefer the nearer campus once it has a qualified teacher')

  const pending = restore(retry)
  const displaced = pending.resident(child.id)
  // Being at the registered address is not the same as completing an emergency check-in.
  const evacuation = { incidentId: 'fixture-fire', origin: 'block17', since: DAY, placedAt: null }
  displaced.evacuation = evacuation
  assert.equal(displaced.location, displaced.home)
  minute(pending)
  assert.equal(displaced.work, null)
  assert.deepEqual(enrollment(displaced), [])

  pupil.evacuation = { ...evacuation, placedAt: town.state.time }
  minute(town)
  assert.equal(pupil.work, full, 'retry after check-in when the reachable, staffed campus has a seat')
  assert.deepEqual(enrollment(pupil).map(({ title, time }) => [title, time]), [['入学', 2 * DAY]])
})
