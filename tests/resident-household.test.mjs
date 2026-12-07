import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { schoolDay } from '../src/family-care.js'
import { bagAmount, buyFood, mealContents, packedAmount, pantryAmount, pantryOwner } from '../src/food-chain.js'
import { DAY_MINUTES as DAY } from '../src/demographic-rates.js'
import { places } from '../src/world-data.js'
import { availableUtility, utilityFault } from '../src/utility-network.js'

function advanceUntil(town, condition, limit) {
  for (let step = 0; step < limit && !condition(); step++) town.command('advance', 1)
  assert(condition(), `Condition not reached by minute ${town.state.time}`)
}

function placeResident(town, person, location) {
  Object.assign(person, places[location].entrance, {
    location, destination: location, trip: null, action: null, mode: 'idle', onRoad: false, parkPath: null,
    activityKind: 'idle', chatUntil: 0, activityUntil: town.state.time,
  })
}

test('a child travels with a guardian, enrolls with real staff, eats a packed lunch and is collected', () => {
  const town = createSimulation()
  const child = town.resident('zhou')
  const adult = town.resident('he')
  assert(town.state.residents.filter(person => person.age >= 18 && person.kind === 'worker' && person.work === 'school').length >= 3)
  advanceUntil(town, () => child.schoolCare?.phase === 'walking', 30)
  assert.equal(child.schoolCare.claim, adult.id)
  assert(child.plan.options.every(option => option.place === child.home))
  assert(adult.plan.options.some(option => option.nodeId === 'school-drop' && option.facts.some(fact => fact.key === '接送时段')))
  const restored = createSimulation(14573, town.snapshot())
  const pupil = restored.resident(child.id)
  const guardian = restored.resident(adult.id)
  let moved = 0
  while (!pupil.schoolCare.drop && moved++ < 100) {
    restored.command('advance', 1)
    assert(Math.hypot(pupil.x - guardian.x, pupil.z - guardian.z) < 1)
    if (pupil.mode === 'car' || pupil.mode === 'bus') {
      assert(restored.state.vehicles.some(vehicle => vehicle.passengers.includes(pupil.id) && vehicle.passengers.includes(guardian.id)))
    }
  }
  assert.equal(pupil.schoolCare.drop.adultId, adult.id)
  assert.equal(restored.resident(pupil.schoolCare.drop.staffId).work, pupil.work)
  assert.equal(pupil.location, pupil.work)
  assert(packedAmount(pupil, restored.state.time) > 0.1)
  advanceUntil(restored, () => pupil.workAttendance >= 12, 130)
  const lesson = pupil.plan.options.find(option => option.id === 'study')?.trigger
    ?? pupil.decisionHistory?.find(plan => plan.trigger?.type === 'school-handoff')?.trigger
  assert.equal(lesson?.actorId, adult.id)
  assert.equal(lesson?.decisionId, pupil.schoolCare.drop.trigger.decisionId)
  assert(pupil.plan.options.every(option => option.place === pupil.work))
  advanceUntil(restored, () => pupil.provisions.lastMeal?.mealType === 'packedLunch', 270)
  assert.equal(pupil.provisions.lastMeal.place, pupil.work)
  const hours = schoolDay(pupil, restored.state.time)
  advanceUntil(restored, () => pupil.schoolCare.phase === 'home', hours.pickupBy + 150 - restored.state.time)
  const { pickup, homeAt } = pupil.schoolCare
  assert.equal(pupil.location, pupil.home)
  assert(pickup.time >= schoolDay(pupil, pickup.time).release)
  assert(homeAt > pickup.time)
  assert(restored.state.events.some(event => event.title.includes('接周小满回家')))
})

test('a closure during the commute results in a supervised return and no credited lessons', () => {
  const town = createSimulation()
  const child = town.resident('zhou')
  advanceUntil(town, () => child.schoolCare?.phase === 'walking', 30)
  town.state.urban.assets[child.work].active = false
  advanceUntil(town, () => child.schoolCare?.phase === 'home', 135)
  assert.equal(child.location, child.home)
  assert.equal(child.schoolCare.drop, undefined)
  assert.equal(child.workAttendance ?? 0, 0)
  assert.match(child.schoolCare.note, /暂停服务.*返回家中/)
  const adult = town.resident('he')
  assert([adult.plan, ...(adult.decisionHistory ?? [])].some(plan => plan.chosen.includes('送周小满') && plan.status === 'interrupted'))
})

test('a child considers the same quiet break in both moods, with a much higher probability under stress', () => {
  const town = createSimulation()
  const child = town.resident('zhou')
  advanceUntil(town, () => child.schoolCare?.phase === 'school', 120)
  town.command('advance', Math.max(0, 690 - town.state.time))
  const snapshot = structuredClone(town.snapshot())
  const original = snapshot.world.residents.find(person => person.id === 'zhou')
  assert.equal(original.schoolCare.phase, 'school')
  original.action = null
  original.chatUntil = 0
  original.activityUntil = snapshot.world.time
  original.needs = { energy: 65, hunger: 31, health: 85, social: 65, fulfillment: 58 }
  function evaluate(stress, value) {
    original.mood = { ...original.mood, stress, value }
    const replay = createSimulation(14573, snapshot)
    replay.command('advance', 1)
    return replay.resident('zhou').plan
  }
  const calm = evaluate(14, 78)
  const stressed = evaluate(89, 24)
  const quiet = plan => plan.options.find(option => option.id === 'school-quiet')
  assert(calm.candidateCount > 6 && stressed.candidateCount > 6)
  assert(calm.options.every(option => option.place === original.work))
  assert(stressed.options.every(option => option.place === original.work))
  assert(quiet(calm).probability > 0)
  assert(quiet(stressed).probability > quiet(calm).probability * 20)
  assert.equal(quiet(calm).forecast.chance, quiet(stressed).forecast.chance)
  const moodWeight = plan => quiet(plan).forecast.terms.find(([name]) => name === '情绪与压力')[1]
  assert(moodWeight(stressed) > moodWeight(calm))
})

test('the other registered guardian can collect the child when the first guardian becomes unavailable', () => {
  const town = createSimulation()
  const child = town.resident('zhou')
  advanceUntil(town, () => child.schoolCare?.phase === 'school', 120)
  town.command('advance', 320)
  const first = town.resident(child.schoolCare.drop.adultId)
  const backup = town.state.residents.find(person => person.kind === 'retired' && person.age < 78 && !child.parents.includes(person.id))
  first.medicalLeaveDay = 1
  backup.home = child.home
  child.parents.push(backup.id)
  backup.children.push(child.id)
  backup.needs.health = 90
  placeResident(town, backup, backup.home)
  advanceUntil(town, () => child.schoolCare?.pickup, 290)
  assert.equal(child.schoolCare.pickup.adultId, backup.id)
  assert.equal(backup.plan.options.find(option => option.id === 'school-pickup:zhou').trigger.actorId, first.id)
})

test('a shopper pays for groceries and must physically stock the shared pantry before a household meal is available', () => {
  const town = createSimulation()
  const child = town.resident('zhou')
  const parent = town.resident('he')
  const buyer = town.state.residents.find(person => person.age >= 25 && !person.partnerId && person.id > parent.id)
  buyer.home = parent.home
  buyer.partnerId = parent.id
  parent.partnerId = buyer.id
  assert.equal(pantryOwner(child, town.resident), parent)
  assert.equal(pantryOwner(buyer, town.resident), parent)
  parent.provisions.pantry.length = 0
  placeResident(town, parent, parent.home)
  placeResident(town, child, child.home)
  child.age = 5
  child.work = null
  child.schoolCare = null
  child.provisions.packedLunch = []
  child.needs.hunger = 85
  parent.activityUntil += 180
  const market = 'market_north'
  placeResident(town, buyer, market)
  buyer.needs.hunger = 80
  const savings = buyer.career.savings
  const units = buyFood(town.state, buyer, market, false, 2.9, parent)
  assert(units > 1)
  assert(buyer.career.savings < savings)
  assert.equal(bagAmount(buyer, town.state.time), units)
  assert.equal(pantryAmount(parent, town.state.time), 0)
  town.command('advance', 1)
  assert(buyer.plan.options.some(option => option.id === 'put-groceries-away'))
  assert(!buyer.plan.options.some(option => option.id === 'home-meal'))
  assert(!child.plan.options.some(option => option.id === 'home-meal'))
  advanceUntil(town, () => parent.provisions.lastRestock?.buyerId === buyer.id, 160)
  assert.equal(buyer.location, buyer.home)
  assert.equal(bagAmount(buyer, town.state.time), 0)
  assert(pantryAmount(parent, town.state.time) > 1)
  advanceUntil(town, () => child.plan.options.some(option => option.id === 'home-meal'), 75)
  assert.equal(child.plan.options.find(option => option.id === 'home-meal').trigger.actorId, buyer.id)
})

test('a power outage rules out cooking grain and unlocks shopping for ready-to-eat foods', () => {
  const town = createSimulation()
  const person = town.resident('bo')
  const owner = pantryOwner(person, town.resident)
  placeResident(town, person, person.home)
  utilityFault(town.state, 'power', places[person.home].district)
  assert.equal(availableUtility(town.state, 'power', person.home), 0)
  const expires = town.state.time + DAY
  owner.provisions.pantry = [{ group: 'grain', units: 3, expires }]
  person.needs.hunger = 79
  town.command('advance', 1)
  assert(!person.plan.options.some(option => option.id === 'home-meal'))
  assert(person.plan.options.some(option => option.nodeId === 'food-purchase' && option.label.includes('即食')))
  placeResident(town, person, person.home)
  assert.equal(mealContents(town.state, person, owner, person.home, 0.3), 0)
  owner.provisions.pantry.push({ group: 'fruit', units: 0.4, expires })
  assert(mealContents(town.state, person, owner, person.home, 0.3) > 0)
  assert.equal(person.provisions.lastMeal.mealType, 'homeFresh')
  assert.equal(owner.provisions.pantry.find(batch => batch.group === 'grain').units, 3)
})
