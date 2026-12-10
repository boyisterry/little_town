import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY_MINUTES as DAY, YEAR_DAYS as YEAR } from '../src/demographic-rates.js'
import { addGrowthExperience, advanceDevelopment, adultPathDecision, caregiverPreference, developmentProfile, developmentTuning,
  growthOutcome, initDevelopment, outcomePreference, recordGrowthOutcome, recordGuardianLoss, settleGrowthDay } from '../src/resident-development.js'
import { searchResident } from '../src/resident-search.js'
import { createSimulation } from '../src/simulation.js'
import { buyHouseholdGood, deliverHouseholdToys, receiveIndustryGoods } from '../src/urban-industry.js'

const evidence = { attendance: 0, schoolExpected: false, foodShare: 0.95, disruption: 0, stress: 32, social: 58, toys: 0 }
const child = { id: 'child', birthDay: 0, age: 0, education: 0 }
const play = { id: 'infant-observe', label: '观察与尝试', kind: 'development', growthAxis: 'curiosity', growthPractice: true, duration: 18 }

test('birth has a neutral history and measured caregiving shifts later probabilities with bounded variation', () => {
  const rich = { ...child, savings: 1000 }
  const poor = { ...child, savings: 0 }
  for (const person of [rich, poor]) initDevelopment(person, 0, 8461, true)
  assert.deepEqual(developmentProfile(rich), developmentProfile(poor))
  for (let day = 1; day <= 3 * YEAR; day++) {
    addGrowthExperience(poor, 'care', 43)
    addGrowthExperience(poor, 'play', 24)
    addGrowthExperience(poor, 'feedback', 0.38)
    settleGrowthDay(poor, day * DAY, evidence)
    settleGrowthDay(rich, day * DAY, evidence)
  }
  rich.age = poor.age = 3
  const supported = advanceDevelopment(poor, 3 * YEAR * DAY)
  const lessSupported = advanceDevelopment(rich, 3 * YEAR * DAY)
  assert.equal(supported.from, 'infant')
  assert.equal(supported.to, 'preschool')
  assert.deepEqual(supported.disturbance, lessSupported.disturbance)
  assert(supported.inherited.trust > lessSupported.inherited.trust + 0.16)
  assert(supported.inherited.curiosity > lessSupported.inherited.curiosity + 0.1)
  assert(Object.values(supported.disturbance).every(value => Math.abs(value) <= developmentTuning.transitionNoise))
  assert.equal(supported.observations.care, 3 * YEAR * 43)
  assert.equal(poor.development.days, 0)
})

test('guardian loss has a measured impact with recovery when support resumes', () => {
  const supported = { ...child }
  const loss = { ...child }
  for (const person of [supported, loss]) initDevelopment(person, 0, 8001, true)
  recordGuardianLoss(loss, { id: 'mother', name: '林妈妈' }, 0, '道路交通意外')
  for (let day = 1; day <= 950; day++) {
    for (const person of [supported, loss]) {
      addGrowthExperience(person, 'care', 63)
      settleGrowthDay(person, day * DAY, evidence)
    }
    if (day === 90) assert(developmentProfile(supported).security - developmentProfile(loss).security > 0.04)
  }
  assert(developmentProfile(supported).security - developmentProfile(loss).security < 0.01)
  assert.equal(loss.development.events[0].kind, '照护者离世')
})

test('an actual result changes the next choice alongside any feedback from caregivers', () => {
  const person = { ...child }
  initDevelopment(person, 0, 52, true)
  recordGrowthOutcome(person, 60, play, 1, true, 0.7, '完成了一次练习')
  const success = person.development.outcome
  const failure = growthOutcome(60, play, 0.72, false, 0.7)
  assert(outcomePreference(success, play, 65) > 0)
  assert(outcomePreference(failure, play, 65) < 0)
  assert(outcomePreference(success, play, DAY) < 0.02)
  assert.equal(outcomePreference(success, { id: 'sleep', kind: 'sleep' }, 65), 0)
  assert(caregiverPreference({ time: 60, axis: 'curiosity', signal: -0.34 }, play, 75) < 0)
  assert.equal(person.development.daily.practice, 18)
})

test('small noise preserves hard constraints and age-18 options use the same search', () => {
  const options = [play, { ...play, id: 'ask' }, { ...play, id: 'closed' }]
  const input = {
    initial: {}, actionsFor: () => options,
    assess: (_state, option) => ({ chance: option.id === 'closed' ? 0 : 1,
      success: { reward: 10, projected: {} }, failure: { reward: -20, projected: {} } }),
    random: () => 0.5, choiceRandom: () => 0.5,
  }
  const plan = searchResident({ ...input, perturb: option => option.id === play.id ? developmentTuning.decisionNoise : -developmentTuning.decisionNoise })
  const rows = plan.summary.options
  assert.equal(rows.find(row => row.id === 'closed').probability, 0)
  assert(rows.some(row => Math.abs(row.perturbation) > 0))
  assert(rows.every(row => Math.abs(row.perturbation) <= 0.004001))
  assert(Math.abs(rows.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12)
  const youth = { ...child, age: 18, education: 52 }
  initDevelopment(youth, 18 * YEAR * DAY, 879)
  const available = adultPathDecision(youth, { studyAvailable: true, supportAvailable: true, careAvailable: true, businessAvailable: true })
  assert.equal(Object.keys(available.probabilities).length, 11)
  assert(Object.values(available.probabilities).every(chance => chance > 0 && chance < 1))
  assert(available.options.every(option => option.visits > 0))
  const closed = adultPathDecision(youth, { studyAvailable: false, trainingAvailable: true })
  assert.equal(closed.probabilities.furtherStudy, 0)
  assert.equal(closed.probabilities.homeSupport, 0)
  assert(closed.probabilities.training > 0)
  assert.notEqual(closed.chosen, 'furtherStudy')
  const noLesson = adultPathDecision(youth, { studyAvailable: true, trainingAvailable: false })
  assert.equal(noLesson.probabilities.training, 0)
  assert(noLesson.probabilities.furtherStudy > 0)
})

test('nearby vacancies improve the job-seeking continuation as well as the first employment choice', () => {
  const youth = { ...child, age: 18, education: 52 }
  initDevelopment(youth, 18 * YEAR * DAY, 879)
  youth.development.anchor.agency = youth.development.learned.agency = 0.8
  youth.development.anchor.trust = youth.development.learned.trust = -0.8
  const employmentScore = jobs => adultPathDecision(youth, { studyAvailable: false, trainingAvailable: true, jobs })
    .options.find(row => row.id === 'employment').score
  // This resident favors the seek-job follow-up; access adds more than the rounded root-score change alone.
  assert(employmentScore(1) - employmentScore(0) > 0.47 * 7 + 0.2)
})

test('a purchased toy becomes a growth resource only after the caregiver brings it home and the save restores it', () => {
  const town = createSimulation()
  const person = town.resident('zhou')
  const guardian = town.resident('he')
  const market = 'market_north'
  receiveIndustryGoods(town.state, market, 'toys', 1)
  guardian.location = market
  guardian.mode = 'idle'
  const cash = guardian.career.savings
  assert(buyHouseholdGood(town.state, guardian, market, 'toys', person, true) > 0)
  assert(guardian.career.savings < cash)
  assert.equal(person.provisions.toys ?? 0, 0)
  assert.equal(deliverHouseholdToys(town.state, guardian, town.resident), 0)
  const inTransit = createSimulation(14573, JSON.parse(JSON.stringify(town.snapshot())))
  const courier = inTransit.resident(guardian.id)
  courier.location = courier.home
  assert(deliverHouseholdToys(inTransit.state, courier, inTransit.resident) > 0)
  assert.equal(inTransit.resident(person.id).provisions.householdPurchases.toys.trigger.actorId, guardian.id)
  guardian.location = guardian.home
  assert(deliverHouseholdToys(town.state, guardian, town.resident) > 0)
  assert(person.provisions.toys > 0)
  assert.equal(person.development.events[0].actorId, guardian.id)
  const restored = createSimulation(14573, structuredClone(town.snapshot()))
  assert.deepEqual(restored.resident(person.id).development, person.development)
  const old = structuredClone(town.snapshot())
  old.version = 11
  for (const resident of old.world.residents) delete resident.development
  const migrated = createSimulation(14573, old).resident(person.id)
  assert.equal(migrated.development.origin, 'observed')
  assert.equal(migrated.development.days, 0)
  assert(migrated.provisions.toys > 0)
})
