import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY_MINUTES as DAY, INITIAL_POPULATION, RETIREMENT_AGE, YEAR_DAYS } from '../src/demographic-rates.js'
import { canTeach, guardiansOf, nurseryTravelLimit } from '../src/family-care.js'
import { createSimulation } from '../src/simulation.js'
import { circulationTotal, continuityReserve } from '../src/town-finance.js'
import { operational } from '../src/town-systems.js'
import { places } from '../src/world-data.js'

const seed = 14573
const week = 7
const familyMother = 'r128'
const infantId = 'r26'
const grant = '婴幼儿照护补助'
const cents = amount => Math.round(amount * 100)
const ready = plan => plan.options.find(option => option.label === '近期准备迎接孩子').probability
const savedResident = (save, id) => save.world.residents.find(person => person.id === id)
const workingAge = person => person.age >= 18 && person.age < RETIREMENT_AGE

function setTime(save, time) {
  save.world.time = save.world.busClock = time
}

function openingOn(day, minute) {
  const save = createSimulation(seed).snapshot()
  setTime(save, day * DAY + minute)
  for (const person of save.world.residents) person.birthDay += day
  return save
}

function atMidnight(town, day) {
  assert.equal(town.state.time, day * DAY - 1)
  town.command('advance', 1)
  assert.equal(town.state.time, day * DAY)
}

function eraDays(town, days) {
  const start = town.state.time
  assert(town.command('era-begin', days))
  town.command('era-step', days)
  assert.equal(town.state.time, start + days * DAY)
}

function grantFixture() {
  const save = openingOn(week - 1, DAY - 1)
  const mother = savedResident(save, familyMother)
  const partner = savedResident(save, mother.partnerId)
  mother.career.savings = partner.career.savings = 8
  save.world.urban.budget = continuityReserve + 800
  return save
}

function settleGrantCase(save) {
  const town = createSimulation(seed, save)
  assert.equal(town.population().total, INITIAL_POPULATION)
  assert(!town.resident(familyMother).career.familyPlan)
  const before = circulationTotal(town.state)
  atMidnight(town, week)
  assert.equal(circulationTotal(town.state), before)
  return town
}

function compareGrants(control, supported) {
  const mother = supported.resident(familyMother)
  const child = supported.resident(infantId)
  const guardian = guardiansOf(child, supported.resident)[0]
  const book = supported.state.urban.finance.ledger
  assert(child.age < 3)
  assert.equal(control.state.urban.populationPolicy.recovery, false)
  assert.equal(supported.state.urban.populationPolicy.recovery, true)
  assert.equal(control.state.urban.finance.ledger.lastByKind[grant], undefined)
  assert.equal(control.resident(guardian.id).career.lastFamilySupport, undefined)
  const receipt = book.lastByKind[grant]
  assert(receipt)
  assert.equal(receipt.fromAccount, 'treasury')
  assert.equal(receipt.toAccount, guardian.id)
  assert.equal(receipt.recipientId, child.id)
  assert.equal(receipt.place, child.home)
  assert.equal(receipt.time, week * DAY)
  assert.equal(receipt.paid, 2.2)
  assert.equal(guardian.career.lastFamilySupport.paid, receipt.paid)
  assert.equal(cents(guardian.career.savings - control.resident(guardian.id).career.savings), cents(receipt.paid))

  const baseline = control.resident(mother.id).career.familyPlan
  const plan = mother.career.familyPlan
  assert.equal(baseline.time, receipt.time)
  assert.equal(plan.time, receipt.time)
  assert.equal(baseline.outlook.support, false)
  assert.equal(baseline.outlook.recent, false)
  assert.equal(plan.outlook.support, true)
  assert.equal(plan.outlook.recent, true)
  assert.equal(cents(plan.outlook.liquid - baseline.outlook.liquid), cents(receipt.paid))
  assert(ready(plan) > ready(baseline))
  assert.equal(baseline.choice, 'skip')
  assert.equal(plan.choice, baseline.choice)
}

test('one unrelated death activates weekly infant support without a workforce shortage', () => {
  const save = grantFixture()
  // The same saved draw falls between this elder's healthy and unwell daily risks.
  save.random = 9982
  const elder = savedResident(save, 'su')
  elder.needs.health = 75
  const control = settleGrantCase(save)
  elder.needs.health = 10
  const loss = settleGrantCase(save)

  assert.equal(control.population().total, INITIAL_POPULATION)
  assert.equal(control.population().deaths, 0)
  assert.equal(loss.population().total, INITIAL_POPULATION - 1)
  assert.equal(loss.population().deaths, 1)
  assert.equal(loss.resident(elder.id), undefined)
  assert.deepEqual(loss.state.deathReports.map(report => [report.id, report.cause, report.relatives]), [[elder.id, '健康衰退', []]])
  assert.equal(loss.state.urban.populationPolicy.gap, -1)
  const workforce = loss.state.urban.populationPolicy.last.workforce
  assert.equal(workforce, control.state.urban.populationPolicy.last.workforce)
  assert(workforce >= INITIAL_POPULATION * 0.52)
  compareGrants(control, loss)
})

test('one age-60 retirement crosses the workforce threshold and pays an infant household', () => {
  const save = grantFixture()
  const { residents } = save.world
  const floor = Math.ceil(INITIAL_POPULATION * 0.52)
  const surplus = residents.filter(workingAge).length - floor
  const cohort = residents.filter(person => workingAge(person) && person.kind === 'worker' && !person.partnerId && !person.children.length)
  // Both snapshots have the same prior retirements; only the last worker's birthday differs.
  for (const person of cohort.slice(0, surplus)) {
    person.age = RETIREMENT_AGE
    person.birthDay = week - 70 - RETIREMENT_AGE * YEAR_DAYS
  }
  const retiree = cohort[surplus]
  retiree.age = RETIREMENT_AGE - 1
  retiree.birthDay = week + 1 - RETIREMENT_AGE * YEAR_DAYS
  const control = settleGrantCase(save)
  retiree.birthDay--
  const retirement = settleGrantCase(save)

  const stillWorking = control.resident(retiree.id)
  const retired = retirement.resident(retiree.id)
  assert.equal(stillWorking.age, RETIREMENT_AGE - 1)
  assert.equal(stillWorking.work, retiree.work)
  assert.equal(retired.age, RETIREMENT_AGE)
  assert.equal(retired.kind, 'retired')
  assert.equal(retired.work, null)
  assert.equal(retired.career.retiredAt, week * DAY)
  for (const [town, workers] of [[control, floor], [retirement, floor - 1]]) {
    assert.equal(town.population().total, INITIAL_POPULATION)
    assert.equal(town.state.urban.populationPolicy.gap, 0)
    assert.equal(town.state.urban.populationPolicy.last.workforce, workers)
    assert.equal(town.state.residents.filter(workingAge).length, workers)
  }
  compareGrants(control, retirement)
})

test('three-year-old enrollment and family plans depend on paid qualified care, routes and spare seats', () => {
  const nursery = 'nursery_west'
  const oldNursery = 'nursery_north'
  const preschooler = 'r55'
  const motherId = 'r200'
  const teachers = ['r268', 'r379']
  const substitute = 'r269'
  const graduating = 'r22'
  const birthday = week + 1
  const start = openingOn(week - 1, 515)
  start.world.urban.assets[nursery].active = true // a commissioned district nursery, with no previous shifts
  const child = savedResident(start, preschooler)
  Object.assign(child, { age: 2, birthDay: birthday - 3 * YEAR_DAYS, work: null, role: '家中照护' })
  delete child.development // initialize the saved toddler in the correct life stage
  const mother = savedResident(start, motherId)
  mother.marriedDay = savedResident(start, mother.partnerId).marriedDay = birthday - 170
  for (const id of teachers) savedResident(start, id).work = nursery

  const source = createSimulation(seed, start)
  const care = town => town.state.urban.populationPolicy.care.sites.find(site => site.place === nursery)
  for (const id of teachers) assert.equal(source.resident(id).career.lastPay, undefined)
  eraDays(source, 1) // actual shifts first, and the weekly settlement assigns six reachable incumbents
  assert.deepEqual(care(source), { place: nursery, staff: 2, seats: 12, enrolled: 6 })
  for (const [id, site] of [...teachers.map(id => [id, nursery]), [substitute, oldNursery]]) {
    const worker = source.resident(id)
    assert(canTeach(worker))
    assert.equal(worker.workAttendance, 0)
    assert.equal(worker.career.lastPay.place, site)
    assert.equal(worker.career.lastPay.time, source.state.time)
    assert(worker.career.lastPay.minutes >= 48 && worker.career.lastPay.net > 0)
  }
  assert.equal(source.resident(preschooler).age, 2)
  assert.equal(source.resident(preschooler).work, null)
  assert.equal(source.resident(graduating).work, nursery)
  assert.equal(source.resident(motherId).career.familyPlan, undefined)
  const checkpoint = source.snapshot()
  setTime(checkpoint, birthday * DAY - 1)

  const officeRole = (save) => { savedResident(save, teachers[1]).role = '托育行政人员' }
  const variants = [
    { name: 'open', staff: 2, enrolled: 7, admitted: true, outlook: nursery },
    { name: 'full', edit: officeRole, staff: 1, enrolled: 6 },
    { name: 'detour', staff: 2, enrolled: 3, edit: save => {
      save.world.urban.blocked.push('x:40:-84')
      save.world.urban.revision++
    } },
    { name: 'wrong workplace', edit: save => {
      for (const id of teachers) savedResident(save, id).work = oldNursery
      savedResident(save, substitute).work = nursery
    } },
    { name: 'last seat', staff: 1, enrolled: 6, admitted: true, edit: save => {
      officeRole(save)
      savedResident(save, graduating).birthDay = birthday - 6 * YEAR_DAYS
    } },
  ]
  let openPlan
  for (const { name, edit, staff, enrolled, admitted, outlook } of variants) {
    const save = structuredClone(checkpoint)
    edit?.(save)
    const town = createSimulation(seed, save)
    atMidnight(town, birthday)
    const pupil = town.resident(preschooler)
    const adult = town.resident(motherId)
    const plan = adult.career.familyPlan
    assert.equal(pupil.age, 3, name)
    assert.equal(pupil.home, child.home, name)
    assert.equal(adult.home, mother.home, name)
    assert(operational(town.state, nursery, birthday * DAY + 720), name)
    const walk = town.routeDistance(pupil.home, nursery)
    assert(Number.isFinite(walk), name)
    assert.equal(walk <= nurseryTravelLimit, name !== 'detour', name)
    assert.equal(plan.time, birthday * DAY, name)
    assert.equal(plan.outlook.care, outlook ?? null, name)
    assert.deepEqual(care(town), staff ? { place: nursery, staff, seats: staff * 6, enrolled } : undefined, name)
    assert.equal(pupil.work, admitted ? nursery : null, name)
    assert.equal(pupil.role, admitted ? '托育儿童' : '家中照护', name)
    assert.equal(pupil.schoolCare?.summary, undefined, name) // a place is not delivered care
    if (name === 'open') openPlan = plan
    else assert(ready(openPlan) > ready(plan), name)
    assert.equal(plan.choice, 'skip', name) // improved opportunity is not a command to start a pregnancy
    if (name === 'last seat') {
      const student = town.resident(graduating)
      assert.equal(student.age, 6)
      assert.equal(student.kind, 'student')
      assert.equal(places[student.work].service, 'school')
    }

    eraDays(town, 2)
    const attendance = pupil.schoolCare?.summary
    if (admitted) {
      assert.equal(attendance?.school, nursery, name)
      assert(attendance.time > birthday * DAY && attendance.minutes >= 48, name)
      assert(guardiansOf(pupil, town.resident).some(guardian => guardian.id === attendance.adultId), name)
      assert(pupil.development.observations.school >= attendance.minutes, name)
    } else {
      assert.equal(attendance, undefined, name)
      assert.equal(pupil.development.observations.school, 0, name)
    }
  }
})
