import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY_MINUTES as DAY, YEAR_DAYS } from '../src/demographic-rates.js'
import { createSimulation } from '../src/simulation.js'

const seed = 14573
const campus = 'south_school'
const basinOf = town => town.state.urban.infrastructure.river.watershed

function nearMidnight(day) {
  const town = createSimulation(seed)
  // Start the observation window near midnight without replaying unrelated live shifts.
  const time = (day + 1) * DAY - 2
  town.state.time = town.state.busClock = basinOf(town).integratedThrough = time
  town.state.urban.weather.until = time + 2 * DAY
  for (const { development } of town.state.residents) {
    development.startedAt = development.observedAt = development.settledAt = time
    development.lastDay = day
  }
  return town
}

function enroll(town, id, creditDays) {
  const student = town.resident(id)
  assert.equal(student.age, 22)
  Object.assign(student, { kind: 'student', work: campus, role: '高等职业学员', action: null })
  student.development.program = { place: campus, startedAt: town.state.time - 620 * DAY, creditDays }
  student.career.nextReviewAt = town.state.time + 3 * DAY
  return student
}

function deliver(person, minutes) {
  // Model minutes already delivered, with no current work/study action adding to them.
  person.action = null
  person.workAttendance = minutes
}

function assertWages(person, place, minutes, time) {
  const pay = person.career.lastPay
  assert(pay?.gross > 0, `${person.id} should receive wages for delivered work`)
  assert.equal(pay.place, place)
  assert.equal(pay.minutes, minutes)
  assert.equal(pay.time, time)
}

test('day-1 stage changes settle the old role in live and era modes', async t => {
  const live = nearMidnight(0)
  const worker = live.resident('r108')
  const graduate = enroll(live, 'r174', 219)
  const short = enroll(live, 'r188', 219)
  worker.birthDay = 1 - 60 * YEAR_DAYS
  graduate.birthDay = short.birthDay = 1 - 23 * YEAR_DAYS
  live.command('advance', 1)
  const source = live.state.time
  assert.equal(source, DAY - 1)
  assert.equal(worker.age, 59)
  const employer = worker.work
  const priorWorkDays = worker.career.days
  const graduateEducation = graduate.education
  const shortEducation = short.education
  deliver(worker, 60)
  worker.development.daily.practice = 30
  deliver(graduate, 62)
  deliver(short, 47)

  const era = createSimulation(seed, structuredClone(live.snapshot()))
  live.command('advance', 1)
  assert(era.command('era-begin', 1))
  era.command('era-step', 1)

  for (const [mode, town, transitionAt, settleAt] of [
    ['live midnight', live, DAY, DAY],
    ['live to era', era, source + DAY, source],
  ]) {
    await t.test(`${mode}: work and practice belong to the retiring worker's adult stage`, () => {
      const retired = town.resident(worker.id)
      assert.equal(retired.age, 60)
      assert.equal(retired.kind, 'retired')
      assert.equal(retired.work, null)
      assert.equal(retired.career.retiredAt, transitionAt)
      assertWages(retired, employer, 60, settleAt)
      assert.equal(retired.career.lastWorkedDay, 0)
      assert.equal(retired.career.days, priorWorkDays + 1)
      assert.equal(retired.workAttendance, 0)

      const { stage, transitions, observations, daily } = retired.development
      assert.equal(stage, 'later')
      const [archive] = transitions
      assert.equal(archive?.from, 'adult')
      assert.equal(archive.to, 'later')
      assert.equal(archive.time, transitionAt)
      assert.equal(archive.observations.practice, 30)
      assert.equal(observations.practice ?? 0, 0)
      assert.equal(daily.practice, 0)
    })

    await t.test(`${mode}: attendance determines completion before the age-23 exit`, () => {
      const qualified = town.resident(graduate.id)
      const belowThreshold = town.resident(short.id)
      for (const [student, minutes] of [[qualified, 62], [belowThreshold, 47]]) {
        assert.equal(student.age, 23)
        assert.equal(student.kind, 'adult')
        assert.equal(student.work, null)
        assert.equal(student.workAttendance, 0)
        const { stage, transitions } = student.development
        assert.equal(stage, 'adult')
        assert.equal(transitions[0]?.from, 'transition')
        assert.equal(transitions[0].observations.school, minutes)
      }
      assert.equal(qualified.development.program.creditDays, 220)
      assert.equal(qualified.development.program.completedAt, settleAt)
      assert.equal(qualified.development.program.leftAt ?? null, null)
      assert.equal(qualified.development.lastStudyDay, 0)
      assert.equal(qualified.education, graduateEducation + 0.11)
      assert.equal(belowThreshold.development.program.creditDays, 219)
      assert.equal(belowThreshold.development.program.completedAt ?? null, null)
      assert.equal(belowThreshold.development.program.leftAt, transitionAt)
      assert.equal(belowThreshold.education, shortEducation)
    })
  }
})

function progression(town) {
  const { time, busClock } = town.state
  const { integratedThrough, upstream } = basinOf(town)
  return { time, busClock, integratedThrough, upstream, censusDays: town.population().fertility.days }
}

test('a Friday live segment settles on Friday before one Saturday era day', () => {
  const friday = 4
  const town = nearMidnight(friday)
  const worker = town.resident('r108')
  const student = enroll(town, 'r174', 72)
  // Retirement on Saturday keeps the Friday wage receipt from being replaced by a new shift.
  worker.birthDay = friday + 1 - 60 * YEAR_DAYS
  const openingUpstream = basinOf(town).upstream
  town.command('advance', 1)
  const before = progression(town)
  const upstreamPerMinute = before.upstream - openingUpstream
  assert(upstreamPerMinute > 0)
  const employer = worker.work
  deliver(worker, 60)
  deliver(student, 62)

  assert(town.command('era-begin', 1))
  town.command('era-step', 0)
  assert.equal(town.state.era.done, 0)
  assert.deepEqual(progression(town), before)
  assert.equal(worker.workAttendance, 60)
  assert.equal(worker.career.lastPay, undefined)
  assert.equal(student.workAttendance, 62)
  assert.equal(student.development.program.creditDays, 72)

  town.command('era-step', 1)
  const after = progression(town)
  assert.equal(town.state.era.done, 1)
  assert.equal(Math.floor(before.time / DAY), friday)
  assert.equal(Math.floor(after.time / DAY), friday + 1)
  assert.equal(after.time, before.time + DAY)
  assert.equal(after.busClock, before.busClock + DAY)
  assert.equal(after.integratedThrough, after.time)
  assert(Math.abs(after.upstream - before.upstream - upstreamPerMinute * DAY) < 1e-6)
  assert.equal(after.censusDays, before.censusDays + 1)

  assertWages(worker, employer, 60, before.time)
  assert.equal(worker.career.lastWorkedDay, friday)
  assert.equal(student.kind, 'student')
  assert.equal(student.work, campus)
  assert.equal(student.development.lastStudyDay, friday)
  assert.equal(student.development.program.creditDays, 73)
  assert.equal(student.development.observations.school, 62, 'Friday attendance was not replayed as a Saturday class')
  assert.equal(student.development.observations.practice ?? 0, 0, 'no new Saturday lesson practice')
  assert.equal(student.workAttendance, 0)
})

test('resuming live on an era weekday settles minutes without another school or seniority day', () => {
  const town = nearMidnight(0)
  const student = enroll(town, 'r174', 72)
  const worker = town.resident('r108')
  const employer = worker.work
  const priorWorkDays = worker.career.days
  town.command('advance', 1)
  assert(town.command('era-begin', 1))
  town.command('era-step', 1)
  assert.equal(town.state.time, 2 * DAY - 1)
  assert.equal(student.development.program.creditDays, 73, 'the era day delivered a class')
  assert.equal(student.development.lastStudyDay, 1)
  assert.equal(worker.career.days, priorWorkDays + 1, 'the era day delivered a shift')
  assert.equal(worker.career.lastWorkedDay, 1)
  const { school } = student.development.observations
  const education = student.education
  const tenure = worker.career.tenureDays

  town.command('era-end')
  deliver(student, 62)
  deliver(worker, 60)
  town.command('advance', 1)
  assert.equal(town.state.time, 2 * DAY)
  assert.equal(student.development.observations.school, school + 62, 'live lesson minutes were still observed')
  assert.equal(student.development.program.creditDays, 73)
  assert.equal(student.development.lastStudyDay, 1)
  assert.equal(student.education, education)
  assertWages(worker, employer, 60, 2 * DAY)
  assert.equal(worker.career.lastWorkedDay, 1)
  assert.equal(worker.career.days, priorWorkDays + 1)
  assert.equal(worker.career.tenureDays, tenure)
})
