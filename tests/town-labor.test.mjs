import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { canTeach } from '../src/family-care.js'
import { seededUnit } from '../src/resident-development.js'
import { advanceLabor, createCareerPlanner, executeCareerAction, laborRules, marketPostings, recognizeWork,
  trainingAvailable, vocationalAvailable } from '../src/career-market.js'
import { circulationTotal, payTaxedIncome, settleFormerWages } from '../src/town-finance.js'
import { createSimulation } from '../src/simulation.js'
import { operational } from '../src/town-systems.js'
import { roadworthyCar } from '../src/urban-industry.js'

function fixture() {
  const town = createSimulation()
  const state = town.state
  const applicant = state.residents.find(person => person.age > 23 && person.age < 45 && person.kind === 'worker' && person.work !== 'townhall')
  Object.assign(applicant, { kind: 'adult', work: null, role: '正在求职' })
  Object.assign(applicant.career, { skills: {}, applications: [], contract: null })
  const recruiter = state.residents.find(person => person.work === 'townhall' && person.kind === 'worker')
  const roster = new Map([['townhall', [recruiter]]])
  const context = { state, lookup: town.resident, routeDistance: () => 20, milestone() {}, record() {} }
  const perform = (option, duty = roster, minutes = 20) => executeCareerAction(context, applicant, option, duty, minutes)
  const tick = days => {
    state.time += DAY * days
    advanceLabor(context, roster, false)
  }
  return { town, state, applicant, recruiter, context, roster, perform, tick }
}

function chooseToIssueOffer(recruiter, applicant, applicationId) {
  let seed = recruiter.development.seed
  while (seededUnit(seed, `employer:${applicationId}:${applicant.id}:choice`) > 0.08) seed++
  recruiter.development.seed = seed
}

function requestJob(testCase, vacancy, mode = 'regular') {
  const { state, applicant, recruiter, perform, tick } = testCase
  const next = `application-${state.urban.labor.next + 1}`
  chooseToIssueOffer(recruiter, applicant, next)
  const outcome = perform({ type: 'apply', place: vacancy.place, role: vacancy.role, commute: 20, mode })
  assert(outcome.ok, outcome.detail)
  const application = state.urban.labor.applications[next]
  assert.equal(application.status, 'submitted')
  assert.equal(applicant.work, null)
  tick(laborRules.reviewDays)
  return application
}

test('a funded application proceeds to employer review and an explicit resident decision before work can start', () => {
  const f = fixture()
  const { state, applicant, recruiter, perform, tick, town } = f
  const vacancy = marketPostings(state).find(posting => posting.place === 'market_west' && posting.hours === 0)
    ?? marketPostings(state).find(posting => posting.trial && posting.place !== 'townhall')
  const first = requestJob(f, vacancy)
  assert.equal(first.status, 'offered')
  assert.equal(first.reviewerId, recruiter.id)
  assert(first.review.probabilities['make-offer'] > 0 && first.review.probabilities['continue-hiring'] > 0)
  assert.equal(applicant.work, null)
  assert(perform({ type: 'decline', applicationId: first.id }).ok)
  assert.equal(first.status, 'declined')
  assert.equal(applicant.work, null)
  const second = requestJob(f, vacancy)
  assert(perform({ type: 'accept', applicationId: second.id }).ok)
  assert.equal(applicant.work, null)
  assert.equal(second.status, 'accepted')
  const restored = createSimulation(14573, town.snapshot())
  assert.equal(restored.state.urban.labor.applications[second.id].status, 'accepted')
  const beforePay = applicant.career.savings
  tick(1)
  assert.equal(second.status, 'started')
  assert.equal(applicant.work, vacancy.place)
  assert.equal(applicant.role, vacancy.role)
  assert.equal(applicant.career.savings, beforePay)
  assert.equal(applicant.career.contract.firstWorkedAt, undefined)
  assert(perform({ type: 'resign' }).ok)
  tick(1)
  assert.equal(applicant.work, vacancy.place)
  tick(1)
  assert.equal(applicant.work, null)
  assert(applicant.career.history.some(row => row.type === '离职'))
})

test('a paid trial allows resignation and needs actual shifts and a separately accepted offer to become regular', () => {
  const f = fixture()
  const { state, applicant, recruiter, context, perform, tick } = f
  const vacancy = marketPostings(state).find(posting => posting.place === 'market_west' && posting.trial)
    ?? marketPostings(state).find(posting => posting.trial && posting.place !== 'townhall')
  const item = requestJob(f, vacancy, 'trial')
  assert.equal(item.status, 'offered')
  assert(perform({ type: 'accept', applicationId: item.id }).ok)
  tick(1)
  const trial = applicant.career.contract
  assert.equal(trial.mode, 'trial')
  assert.equal(trial.worked, 0)
  assert(createCareerPlanner(context)(applicant).some(option => option.type === 'resign'))
  for (let day = 0; day < laborRules.trialRequiredDays; day++) {
    applicant.workAttendance = 260
    recognizeWork(applicant, state.time)
    tick(1)
  }
  assert(trial.firstWorkedAt >= trial.startedAt)
  while (trial.endsAt - state.time > 5 * DAY) tick(1)
  const renewal = Object.values(state.urban.labor.applications).find(row => row.incumbent && row.residentId === applicant.id)
  assert(renewal)
  assert.equal(renewal.status, 'submitted')
  chooseToIssueOffer(recruiter, applicant, renewal.id)
  tick(1)
  assert.equal(renewal.status, 'offered')
  assert.equal(applicant.career.contract, trial)
  assert(perform({ type: 'renew', applicationId: renewal.id }).ok)
  assert.equal(applicant.career.contract, trial)
  tick(1)
  assert.equal(applicant.career.contract.mode, 'regular')
  assert(applicant.career.history.some(row => row.type === '转为正式岗位'))
})

test('a vacancy can reject an unqualified resident and recognized skills require supervised training', () => {
  const f = fixture()
  const { state, applicant, perform } = f
  const vacancy = marketPostings(state).find(posting => posting.field === 'clinical' && posting.hours > 0)
  const application = requestJob(f, vacancy)
  assert.equal(application.status, 'rejected')
  assert.match(application.reason, /资格/)
  assert.equal(applicant.work, null)
  assert.equal(perform({ type: 'train', field: 'clinical', targetHours: vacancy.hours }, new Map(), 70).ok, false)
  const mentor = state.residents.find(person => person.work === 'south_school' && canTeach(person))
  assert(mentor)
  assert(perform({ type: 'train', field: 'clinical', targetHours: vacancy.hours }, new Map([['south_school', [mentor]]]), 60).ok)
  assert.equal(applicant.career.skills.clinical, 1)
  assert(applicant.career.skills.clinical < vacancy.hours)
})

test('short training needs a funded skill gap and instructor, not a vacant vocational seat', () => {
  const { state, context, applicant } = fixture()
  const campus = 'south_school'
  Object.assign(applicant, { age: 18, kind: 'student', work: 'north_school', role: '中学生', car: true })
  delete applicant.electricCar
  const enrolled = state.residents.find(person => person.kind === 'student' && person !== applicant)
  Object.assign(enrolled, { age: 20, work: campus, role: '高等职业学员' })
  state.urban.assets[campus].capacity = 1
  state.time = 40 * DAY
  context.routeDistance = (_home, place) => place === campus || place === applicant.home ? 20 : Infinity
  context.careerSiteOpen = (place, time) => operational(state, place, time)
  context.employmentCommute = (learner, place) => {
    roadworthyCar(state, learner)
    return context.routeDistance(learner.home, place)
  }
  const career = structuredClone(applicant.career)
  assert.equal(vocationalAvailable(context, applicant), false)
  assert.equal(trainingAvailable(context, applicant), true)
  assert.equal(applicant.electricCar, undefined)
  assert.equal(applicant.work, 'north_school')
  assert.deepEqual(applicant.career, career)
  const instructors = state.residents.filter(person => person.work === campus && canTeach(person))
  for (const person of instructors) person.medicalLeaveDay = 42
  assert.equal(trainingAvailable(context, applicant), false)
  for (const person of instructors) person.medicalLeaveDay = 0
  const budget = state.urban.budget
  state.urban.budget = 0
  assert.equal(trainingAvailable(context, applicant), false)
  state.urban.budget = budget
  applicant.career.skills.teaching = 28
  assert.equal(trainingAvailable(context, applicant), false)
})

test('a recent adult plan only favors its matching live career action when already offered', () => {
  const { state, context, town } = fixture()
  const adult = town.resident('he')
  Object.assign(adult, { age: 18, kind: 'adult', work: null })
  Object.assign(adult.career, { focus: null, savings: 161, contract: null })
  state.time = 40 * DAY + 780
  const plan = createCareerPlanner(context)
  const baseline = plan(adult)
  for (const [chosen, type] of Object.entries({ pause: 'pause', caregiver: 'assist', volunteer: 'volunteer', business: 'startBusiness' })) {
    const base = baseline.find(item => item.type === type)
    assert(base, `expected normal ${type} offer`)
    adult.development.path = { time: state.time - DAY, chosen }
    adult.career.focus = chosen
    const offers = plan(adult)
    const match = offers.find(item => item.id === base.id)
    assert(match.score > base.score && match.score <= base.score + 8)
    assert.deepEqual({ ...match, score: base.score, source: base.source }, { ...base, source: base.source })
    assert.deepEqual(offers.filter(item => item.id !== base.id), baseline.filter(item => item.id !== base.id))
  }
  adult.development.path.time = state.time - 14 * DAY
  assert.deepEqual(plan(adult), baseline)
  adult.development.path.time = state.time - DAY
  adult.career.focus = 'pause'
  assert.deepEqual(plan(adult), baseline)
  adult.career.focus = 'business'
  adult.career.savings = 0
  assert(!plan(adult).some(item => item.type === 'startBusiness'))
  adult.career.eligibleAt = state.time + DAY
  assert.deepEqual(plan(adult), [])
})

test('a retiring freight crew opens supervised succession training without appointing the learner', () => {
  const { state, context } = fixture()
  const hub = 'freight_hub'
  const crew = state.residents.filter(person => person.work === hub)
  const [mentor, learner] = crew
  for (const person of crew) person.role = '货运调度员'
  Object.assign(mentor, { age: 59, role: '干线货运司机' })
  mentor.career.skills.driving = 19
  mentor.career.days = 90
  learner.career.skills.driving = 17
  const plan = createCareerPlanner(context)
  const lesson = plan(learner).find(option => option.type === 'train' && option.driverPlacement === hub)
  assert(lesson && lesson.destination === hub)
  assert(!executeCareerAction(context, learner, lesson, new Map(), 70).ok)
  const roster = new Map([[hub, [mentor]]])
  assert(executeCareerAction(context, learner, lesson, roster, 70).ok)
  assert.equal(learner.career.history[0].mentorId, mentor.id)
  assert.equal(learner.career.history[0].type, '职业资格')
  assert.equal(learner.role, '货运调度员')
  assert(plan(learner).some(option => option.type === 'apply' && option.place === hub && option.role === '干线货运司机'))
})

test('the former employer retains a wage claim after a worker changes jobs', () => {
  const { state, applicant } = fixture()
  const accounts = state.urban.finance.ledger.accounts
  accounts.shops += accounts.mobility + accounts.credit
  accounts.mobility = accounts.credit = 0
  Object.assign(applicant, { work: 'car_dealer', kind: 'worker', workAttendance: 200 })
  const money = circulationTotal(state)
  payTaxedIncome(state, applicant)
  const amount = state.urban.finance.ledger.wagesDue[applicant.id]
  assert(amount > 0)
  Object.assign(applicant, { work: 'market', workAttendance: 195 })
  payTaxedIncome(state, applicant)
  assert.equal(applicant.career.lastPay.place, 'market')
  assert.equal(state.urban.finance.ledger.wagesDue[applicant.id], amount)
  accounts.shops -= 5
  accounts.mobility += 5
  settleFormerWages(state, applicant)
  assert.equal(state.urban.finance.ledger.wagesDue[applicant.id], undefined)
  const receipt = state.urban.finance.ledger.lastByKind['补发原单位工资']
  assert.equal(receipt.place, 'car_dealer')
  assert.equal(receipt.fromAccount, 'mobility')
  assert.equal(circulationTotal(state), money)
})

test('abstract property cases require an officer for restitution and settle through the existing ledger', () => {
  const { state, applicant, perform } = fixture()
  const officer = state.residents.find(person => person.work === 'order_station' && person.kind === 'worker')
  const money = circulationTotal(state)
  assert(perform({ type: 'offense' }).ok)
  const item = state.urban.justice.cases[0]
  assert.equal(item.residentId, applicant.id)
  assert.equal(item.status, 'open')
  assert.equal(perform({ type: 'restitution', caseId: item.id }, new Map()).ok, false)
  assert(perform({ type: 'restitution', caseId: item.id }, new Map([['order_station', [officer]]])).ok)
  assert.equal(item.status, 'resolved')
  assert.equal(item.officerId, officer.id)
  assert.equal(item.returned, item.amount)
  assert.equal(circulationTotal(state), money)
})
