import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { randomSource } from '../src/population.js'
import { decisionProfile, sharedCandidates } from '../src/decision-library.js'
import { learnFromAction, learnedPreference } from '../src/decision-trace.js'
import { searchResident, topChoices } from '../src/resident-search.js'
import { residentPreferences } from '../src/resident-preferences.js'

test('independent searches compare every root action and account for uncertain and later rewards', () => {
  const ready = { phase: 'ready' }
  const finished = { phase: 'finished' }
  const steady = Object.freeze({ id: 'steady', label: 'Steady', kind: 'rest' })
  const prepare = Object.freeze({ id: 'prepare', label: 'Prepare', kind: 'work' })
  const risk = Object.freeze({ id: 'risk', label: 'Risk', kind: 'leisure' })
  const follow = Object.freeze({ id: 'follow', label: 'Follow through', kind: 'work' })
  const firstActions = Object.freeze([steady, prepare, risk])
  const reviews = {
    steady: { chance: 1, success: { projected: finished, reward: 22 } },
    prepare: { chance: 1, success: { projected: ready, reward: 4 } },
    risk: { chance: 0.08, success: { projected: finished, reward: 70 }, failure: { projected: finished, reward: -50 } },
    follow: { chance: 1, success: { projected: finished, reward: 45 } },
  }
  const run = seed => searchResident({
    initial: { phase: 'start' },
    actionsFor: model => model.phase === 'start' ? firstActions : model.phase === 'ready' ? [follow] : [],
    assess: (_model, action) => reviews[action.id],
    random: randomSource(seed),
  })
  const result = run(17)
  assert.equal(result.action, prepare)
  assert.equal(result.root.children[0].children[0].action.id, follow.id)
  assert.equal(result.root.children[0].score, 36.4)
  const sampled = result.summary.options
  assert(sampled.every(option => option.visits >= 1))
  assert.equal(sampled.reduce((total, option) => total + option.visits, 0), result.root.visits)
  const gamble = sampled.find(option => option.id === risk.id)
  assert(gamble.successes < gamble.visits)
  assert.deepEqual(run(17).summary, result.summary)
  assert.deepEqual(firstActions.map(option => option.id), ['steady', 'prepare', 'risk'])
  assert.equal(prepare.visits, undefined)
})

test('experience and role set eligibility while mood and interests change the weight of feasible actions', () => {
  const town = createSimulation()
  const { state } = town
  const doctor = town.resident('jia')
  const child = state.residents.find(person => person.age < 6)
  assert(town.tree.leaves > 4000)
  assert.notEqual(doctor.tree, child.tree)
  assert.notEqual(doctor.plan.id, child.plan.id)
  assert(doctor.plan.options.some(option => option.facts.some(fact => fact.key === '岗位与可达性')))
  assert(child.plan.options.every(option => option.place === child.home))
  assert(doctor.plan.options.every(option => option.path.length && option.facts.length && Number.isFinite(option.probability)))
  assert(doctor.plan.candidateCount > topChoices(doctor.plan.options).length)

  const employee = state.residents.find(person => person.work === 'machine_works' && person.kind === 'worker')
  const projected = {
    time: state.time, location: employee.work, jobMinutes: 0,
    needs: { energy: 66, hunger: 21, social: 98, health: 92, fulfillment: 80 },
  }
  const menu = person => sharedCandidates(decisionProfile(person, {}, state, () => true), projected, () => true, 0)
  const offers = (person, gate) => menu(person).some(option => option.requirement === gate)
  const calm = { ...employee, mood: { ...employee.mood, stress: 20 }, interests: [], setback: 0 }
  const quiet = person => menu(person).find(option => option.requirement === 'strained')
  const book = person => menu(person).find(option => option.requirement === 'book')
  assert(quiet(calm).motive < quiet({ ...calm, mood: { ...calm.mood, stress: 91 } }).motive)
  assert(book(calm).motive < book({ ...calm, interests: ['阅读'] }).motive)

  const shift = { kind: 'work', nodeId: 'work-shift', label: '当班' }
  assert(!offers(employee, 'experienced-shift'))
  learnFromAction(employee, shift, state.time, 0.6, false)
  assert(learnedPreference(employee, shift, state.time) < 0)
  for (let day = 1; day <= 3; day++) learnFromAction(employee, shift, state.time + day, 1, true)
  assert(learnedPreference(employee, shift, state.time + 3) > 0)
  assert(offers(employee, 'experienced-shift'))
})

test('the full feasible menu keeps positive probability and a low-probability action can be sampled', () => {
  const initial = {}
  const complete = {}
  const offers = Array.from({ length: 120 }, (_, index) => ({ id: `action-${index}`, label: `Action ${index}`, kind: 'rest' }))
  const blocked = offers.at(-1)
  const run = draw => searchResident({
    initial, actionsFor: state => state === initial ? offers : [],
    assess: (_state, option) => ({
      chance: option === blocked ? 0 : 1,
      success: { reward: option === offers[0] ? 52 : 12, projected: complete },
      failure: { reward: -8, projected: complete },
    }),
    random: randomSource(23), choiceRandom: () => draw, temperature: 8,
  })
  const first = run(0)
  const distribution = first.summary.options
  assert.equal(first.action, offers[0])
  assert.equal(first.summary.candidateCount, 119)
  assert(distribution.every(row => row.id === blocked.id ? row.probability === 0 : row.probability > 0))
  assert(Math.abs(distribution.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-10)
  assert.equal(topChoices(distribution).length, 6)
  assert(first.summary.iterations < distribution.length)
  const rare = distribution.at(-2)
  const unusual = run(1 - rare.probability / 2)
  assert.equal(unusual.action.id, rare.id)
  assert.equal(rare.visits, 0)
  assert(rare.probability < 0.01)
})

test('adding duration aliases does not crowd different arrangements out of the search', () => {
  const initial = {}
  const terminal = {}
  const run = copies => searchResident({
    initial,
    actionsFor: model => model === initial ? [
      ...Array.from({ length: copies }, (_, i) => ({ id: `walk-${i}`, choiceGroup: 'walk', kind: 'leisure' })),
      ...Array.from({ length: 15 }, (_, i) => ({ id: `plan-${i}`, kind: 'rest' })),
    ] : [],
    assess: (_model, option) => ({ chance: 1, success: { projected: terminal, reward: option.choiceGroup ? 21 : 8 } }),
    random: randomSource(21),
  }).summary
  const single = run(1)
  const repeated = run(30)
  assert.equal(repeated.candidateCount, 45)
  assert.equal(repeated.candidateGroupCount, 16)
  assert.equal(repeated.visitedGroupCount, 16)
  assert(repeated.visitedCount >= repeated.visitedGroupCount)
  assert(repeated.options.filter(option => !option.choiceGroup).every(option => option.visits > 0))
  const walkWeight = plan => plan.options.filter(row => row.choiceGroup === 'walk').reduce((sum, row) => sum + row.probability, 0)
  assert(Math.abs(walkWeight(single) - walkWeight(repeated)) < 1e-12)
})

test('impossible follow-ups never earn a rollout reward or an expanded edge', () => {
  const start = {}
  const continuation = {}
  const done = {}
  const setup = { id: 'setup', kind: 'development' }
  const legal = { id: 'open', kind: 'study' }
  const impossible = { id: 'closed', kind: 'study' }
  const run = options => searchResident({
    initial: start,
    actionsFor: model => model === start ? [setup] : model === continuation ? options : [],
    assess: (_model, option) => ({
      chance: option === impossible ? 0 : 1,
      success: { reward: option === legal ? 10 : 3, projected: option === setup ? continuation : done },
      failure: { reward: -40, projected: done },
    }),
    random: randomSource(34),
  }).root.children[0]
  const viable = run([impossible, legal])
  assert.equal(viable.score, 10.2)
  assert.deepEqual(viable.children.map(child => child.action.id), [legal.id])
  const blocked = run([impossible])
  assert.equal(blocked.score, 3)
  assert.deepEqual(blocked.children, [])
})

test('savings, paid income and local reports contribute separate measured weights', () => {
  const resident = { home: 'home02', kind: 'worker', career: { days: 70, level: 1 }, age: 31,
    education: 68, grief: 0, relationships: {}, relationTypes: {} }
  const option = { id: 'nuisance-report', kind: 'errand', destination: 'townhall', fileNuisance: true }
  const state = { time: 610, needs: { energy: 77, hunger: 23, fulfillment: 45 }, stress: 17, moodValue: 63, savings: 16 }
  const situation = { traits: { caution: 0.5, sociability: 0.5, ambition: 0.5, resilience: 0.5 },
    interests: new Set(), communityConcerns: new Map(), restrictions: {}, severity: 0.1,
    communityPetition: { place: 'workshop_east', count: 4 }, recentPay: 0.83, recentDividend: 3, wagesDue: 0 }
  const weights = (previous, context) => residentPreferences(resident, previous, option, context, 15, 625, 660, 4)
  const baseline = weights(state, situation)
  assert(baseline['本地消息与舆论'] > 0)
  assert(weights({ ...state, savings: 100 }, situation)['支付压力'] > baseline['支付压力'])
  assert(weights(state, { ...situation, recentPay: 0, wagesDue: 1 })['实际收入与周转'] < baseline['实际收入与周转'])
})

test('invitations, confirmations, conversations and real deliveries leave matching causal records', () => {
  const town = createSimulation()
  const start = town.state.time
  let recommendation
  // Observe the recommendation when it first reaches a plan, before its conversation scrolls off the feed.
  while (town.state.time < start + 145) {
    town.command('advance', 5)
    const listener = town.state.residents.find(person => person.plan.options.some(option => option.nodeId === 'peer-recommendation'))
    if (!listener) continue
    recommendation = listener.plan.options.find(option => option.nodeId === 'peer-recommendation')
    const { trigger } = recommendation
    const conversation = town.state.events.find(entry => entry.conversationId === trigger.conversationId)
    assert(conversation, 'a new recommendation must refer to a real conversation')
    assert.equal(trigger.type, 'recommendation')
    assert.equal(conversation.time, trigger.time)
    assert(conversation.residentIds.includes(listener.id))
    assert(conversation.lines.some(line => line.residentId === trigger.actorId))
    break
  }
  assert(recommendation)

  town.command('advance', start + 145 - town.state.time)
  let receiver
  let meal
  for (let minute = 0; minute <= 300; minute += 15) {
    receiver = town.state.residents.find(person => person.plan.options.some(option => option.nodeId === 'peer-invitation'))
    const options = town.state.residents.flatMap(person => person.plan.options)
    meal = options.find(option => option.trigger?.type === 'delivery' && town.state.urban.food.receipts.some(entry =>
      entry.to === option.place && entry.time === option.trigger.time && entry.driverId === option.trigger.actorId))
    if (receiver && meal) break
    town.command('advance', 15)
  }
  assert(receiver && meal)
  const invited = receiver.plan.options.find(option => option.nodeId === 'peer-invitation')
  assert(invited)
  const inviter = town.resident(invited.trigger.actorId)
  const sending = [inviter.plan, ...(inviter.decisionHistory ?? [])].find(plan => plan.id === invited.trigger.decisionId)
  assert.equal(sending.chosen, invited.trigger.actorAction)
  assert.match(sending.chosen, new RegExp(receiver.name))

  const receipt = town.state.urban.food.receipts.find(entry =>
    entry.to === meal.place && entry.time === meal.trigger.time && entry.driverId === meal.trigger.actorId)
  assert(receipt.units > 0)
  const restored = createSimulation(14573, town.snapshot())
  assert.deepEqual(restored.resident(receiver.id).plan, receiver.plan)
  assert.deepEqual(restored.resident(receiver.id).decisionHistory, receiver.decisionHistory)

  let confirmed
  for (let minute = 0; minute < 310 && !confirmed; minute++) {
    town.command('advance', 1)
    confirmed = town.state.residents.flatMap(person => person.plan.options)
      .find(option => option.nodeId === 'peer-confirmation')
  }
  assert(confirmed?.visits > 0)
  assert.equal(confirmed.trigger.type, 'accepted')
  const replier = town.resident(confirmed.trigger.actorId)
  const acceptance = [replier.plan, ...(replier.decisionHistory ?? [])].find(plan => plan.id === confirmed.trigger.decisionId)
  assert.equal(acceptance.chosen, confirmed.trigger.actorAction)
})
