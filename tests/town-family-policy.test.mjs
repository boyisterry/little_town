import assert from 'node:assert/strict'
import test from 'node:test'
import { createSimulation } from '../src/simulation.js'
import { canTeach, guardiansOf } from '../src/family-care.js'
import { createPopulationPolicy, familyBirthChance, familyCareCapacity, reviewFamilyPlans,
  settleFamilyGrants, settleNurseryEnrollment } from '../src/population-policy.js'
import { circulationTotal, continuityReserve } from '../src/town-finance.js'
import { operational, planningDuty } from '../src/town-systems.js'
import { utilityConnection } from '../src/utility-network.js'
import { claimProjectTask, creditProjectWork, initProjectWork, projectOffers } from '../src/project-work.js'
import { annualConceptionBaseline, fertilityAgeBands, fertilityReference } from '../src/fertility.js'
import { DAY_MINUTES, YEAR_DAYS } from '../src/demographic-rates.js'

test('the UN World age rates reproduce the total benchmark over the eligible model ages', () => {
  assert.equal(fertilityReference.year, 2023)
  assert(Math.abs(fertilityReference.tfr - 2.250145) < 0.000001)
  const modelTfr = fertilityAgeBands.reduce((sum, band) => sum + band.townTarget * 5 / 1000, 0)
  assert(Math.abs(modelTfr - fertilityReference.tfr) < 0.000001)
  assert.equal(annualConceptionBaseline(19), 0)
  assert.equal(annualConceptionBaseline(45), 0)
  assert(fertilityAgeBands.find(band => band.age === 25).worldRate === 127.83)
})

test('actual births track the age at delivery and a saved fertility period resumes once per day', () => {
  const town = createSimulation()
  const { state } = town
  const mother = state.residents.find(person => person.sex === '女' && person.age === 44 && person.partnerId)
  assert(mother)
  mother.birthDay = 1 - 45 * YEAR_DAYS
  mother.pregnancy = { dueDay: 1, partnerId: mother.partnerId }
  const oldSave = town.snapshot()
  assert(!oldSave.world.demography.fertility)
  const restored = createSimulation(14573, oldSave)
  assert(restored.command('era-begin', 1))
  restored.command('era-step', 1)
  assert.equal(restored.state.time, state.time + DAY_MINUTES)
  const actual = restored.population().fertility
  assert.equal(actual.days, 1)
  assert.equal(actual.tfr, null)
  assert.equal(actual.bands.find(band => band.age === 45).births, 1)
  assert(actual.bands.find(band => band.age === 45).womenDays > 1)
  const resumed = createSimulation(14573, restored.snapshot())
  assert(resumed.command('era-begin', 1))
  resumed.command('era-step', 1)
  const recent = resumed.population().fertility
  assert.equal(recent.days, 2)
  assert.equal(recent.bands.find(band => band.age === 45).births, 1)
})

test('family planning compares alternatives and responds to housing, income and actual childcare', () => {
  const town = createSimulation()
  const { state } = town
  const adult = state.residents.find(person => person.sex === '女' && person.age >= 20 && person.age < 35 && person.partnerId)
  const partner = town.resident(adult.partnerId)
  const constrained = { housing: 0.55, care: null, liquid: 4, income: 0.1, support: false, recent: false, pressure: 74, health: 70, food: 0.88 }
  const supported = { ...constrained, housing: 1.24, care: 'nursery_west', liquid: 38, income: 0.43,
    support: true, recent: true, pressure: 37, health: 86, food: 0.98 }
  const readyChance = person => person.career.familyPlan.options.find(option => option.label === '近期准备迎接孩子').probability
  assert(reviewFamilyPlans(adult, partner, constrained, 0, state.time))
  const earlier = readyChance(adult)
  const earlierBirth = familyBirthChance(adult, partner, constrained)
  assert.equal(adult.career.familyPlan.options.length, 4)
  assert.equal(partner.career.familyPlan.partner, adult.id)
  assert(adult.career.familyPlan.options.every(option => option.probability > 0))
  delete adult.career.familyPlan
  delete partner.career.familyPlan
  assert(reviewFamilyPlans(adult, partner, supported, 0, state.time))
  const readyWithoutChildren = readyChance(adult)
  assert(readyWithoutChildren > earlier)
  assert(familyBirthChance(adult, partner, supported) > earlierBirth)
  delete adult.career.familyPlan
  delete partner.career.familyPlan
  assert(reviewFamilyPlans(adult, partner, supported, 2, state.time))
  assert(readyChance(adult) > 0 && readyChance(adult) < readyWithoutChildren)
})

test('a commissioned nursery only allocates places when a qualified worker has an actual shift', () => {
  const town = createSimulation()
  const { state } = town
  const site = 'nursery_west'
  const worker = state.residents.find(person => person.work === 'nursery_north' && canTeach(person))
  const context = { state, careerSiteOpen: (id, time) => operational(state, id, time),
    routeDistance: (_home, place) => place === site ? 35 : Infinity, milestone() {} }
  assert(utilityConnection('water', site) && utilityConnection('power', site))
  state.urban.populationPolicy = createPopulationPolicy()
  assert(!familyCareCapacity(context).some(row => row.place === site))
  state.urban.assets[site].active = true
  worker.work = site
  assert(!familyCareCapacity(context).some(row => row.place === site))
  worker.workAttendance = 120
  const services = familyCareCapacity(context)
  settleNurseryEnrollment(context, services)
  const nursery = state.urban.populationPolicy.care.sites.find(row => row.place === site)
  assert.equal(nursery.staff, 1)
  assert.equal(nursery.seats, 6)
  assert.equal(nursery.enrolled, 6)
  assert.equal(state.residents.filter(person => person.age >= 3 && person.age < 6 && person.work === site).length, 6)
})

test('an infant household draws real support from the municipal reserve surplus', () => {
  const town = createSimulation()
  const { state } = town
  const lookup = id => town.resident(id)
  const infant = state.residents.find(person => person.age < 3 && guardiansOf(person, lookup).length)
  const parent = guardiansOf(infant, lookup)[0]
  parent.career.savings = 0.2
  if (parent.partnerId) lookup(parent.partnerId).career.savings = 1
  state.urban.populationPolicy = { ...createPopulationPolicy(), recovery: true }
  state.urban.budget = continuityReserve
  settleFamilyGrants({ state, lookup }, [])
  assert.equal(parent.career.savings, 0.2)
  state.urban.budget += 480
  const before = circulationTotal(state)
  settleFamilyGrants({ state, lookup }, [])
  assert(parent.career.savings > 0.2)
  assert.equal(parent.career.lastFamilySupport.kind, '婴幼儿照护补助')
  assert.equal(circulationTotal(state), before)
})

test('qualified local clerks can fill vacant planning duties with separate survey and review staff', () => {
  const { state } = createSimulation()
  const staff = state.residents.filter(person => person.work === 'townhall' && person.kind === 'worker')
  for (const person of staff) {
    person.role = '社区办事员'
    person.career.skills.civic = 24
  }
  const survey = staff.filter(person => planningDuty(person, state) === 'survey')
  const review = staff.filter(person => planningDuty(person, state) === 'review')
  assert.equal(survey.length, 1)
  assert.equal(review.length, 1)
  assert.notEqual(survey[0].id, review[0].id)
})

test('experienced engineering staff can cover structural repair without bypassing materials or new-build qualifications', () => {
  const town = createSimulation()
  const { state } = town
  assert(town.command('era-begin', 1))
  const worker = state.residents.find(person => person.work === 'construction' && /工程师/.test(person.role))
  state.urban.populationPolicy = { ...createPopulationPolicy(), recovery: true }
  worker.career.days = 90
  worker.career.skills.utility = 64
  const repair = { id: 'housing-work', name: '玉兰小屋', kind: 'home-repair', place: 'home01',
    status: 'building', goal: 7800, labor: 0, escrow: 50 }
  const nursery = { ...repair, id: 'nursery-work', kind: 'nursery', place: 'nursery_west' }
  for (const project of [repair, nursery]) {
    initProjectWork(project)
    const first = project.work.stages[0]
    first.labor = first.goal
    project.labor = first.goal
    state.urban.projects.unshift(project)
  }
  assert(!projectOffers(state, worker).some(option => option.rotation))
  for (const project of [repair, nursery]) {
    const phase = project.work.stages[1]
    phase.received = { ...phase.materials }
  }
  const options = projectOffers(state, worker)
  assert(!options.some(option => option.projectId === nursery.id && option.projectType === 'build'))
  assert(options.some(option => option.projectId === repair.id && option.rotation))
  const agreed = claimProjectTask(state, worker, options.find(option => option.projectId === repair.id && option.rotation))
  const before = circulationTotal(state)
  assert.equal(creditProjectWork({ state, record() {} }, worker, agreed, 60, true), 60)
  assert.equal(repair.work.contributors[worker.id].rotationMinutes, 60)
  assert(Math.abs(repair.work.stages[1].labor - 43.2) < 0.00001)
  assert.equal(circulationTotal(state), before)
})
