import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'

const seed = 14573

test('a schoolmate restarting on campus in the same minute offers just one peer choice', () => {
  const town = createSimulation(seed)
  const campus = 'south_school'
  const peer = town.resident('r126')
  const observer = town.resident('r391')
  const replanAt = peer.activityUntil
  town.command('advance', replanAt - town.state.time - 1)

  // Both are already present when the tick rebuilds presence, before the peer restarts in place.
  for (const person of [peer, observer]) {
    assert.equal(person.kind, 'student')
    assert.equal(person.work, campus)
    assert.equal(person.location, campus)
    assert.equal(person.mode, 'idle')
    assert.equal(person.activityUntil, replanAt)
  }
  assert.equal(peer.age, observer.age)
  const previousPlan = peer.plan.id
  const position = [peer.x, peer.z]

  town.command('advance', 1)

  assert.equal(peer.activityStarted, replanAt)
  assert.equal(peer.location, campus)
  assert.equal(peer.mode, 'idle')
  assert.deepEqual([peer.x, peer.z], position)
  assert.notEqual(peer.plan.id, previousPlan)
  assert.equal(peer.plan.time, replanAt)
  assert.equal(observer.plan.time, replanAt)

  const schoolFriends = observer.plan.options.filter(option => option.id.startsWith('school-friend:'))
  const choices = schoolFriends.filter(option => option.id === `school-friend:${peer.id}`)
  assert.equal(choices.length, 1)
  assert.equal(new Set(schoolFriends.map(option => option.id)).size, schoolFriends.length)
  const [choice] = choices
  assert.equal(choice.place, campus)
  assert(choice.forecast.chance > 0 && choice.visits > 0)
  assert.deepEqual(choice.trigger, {
    type: 'presence', place: campus, time: replanAt,
    actorId: peer.id, actorName: peer.name, actorAction: peer.plan.chosen, decisionId: peer.plan.id,
  })
})

test('severity directly penalizes exposed leisure, not indoor or sheltered leisure', () => {
  const save = structuredClone(createSimulation(seed).snapshot())
  const residentId = 'r461'
  const origin = 'block24'
  const resident = save.world.residents.find(person => person.id === residentId)
  // The same adult starts a fresh decision with appetites for all three venue types.
  Object.assign(resident, places[origin].entrance, {
    location: origin, destination: origin, mode: 'idle', trip: null,
    action: null, activityKind: 'idle', activityUntil: save.world.time,
    needs: { energy: 88, hunger: 16, social: 90, fulfillment: 11, health: 86 },
    interests: ['跑步', '阅读', '逛集市'], interestPlaces: ['wetland_park', 'library', 'city_mall'],
  })
  assert.equal(places.city_mall.sheltered, true)

  const run = severity => {
    const fixture = structuredClone(save)
    fixture.world.urban.weather.severity = severity
    const town = createSimulation(seed, fixture)
    town.command('advance', 1)
    assert.deepEqual(town.state.urban.weather, { ...save.world.urban.weather, severity })
    const { plan } = town.resident(residentId)
    assert.equal(plan.time, save.world.time + 1)
    return plan
  }

  const calm = run(0)
  const rough = run(0.375)
  for (const [place, exposure] of [['wetland_park', -3], ['library', 0], ['city_mall', 0]]) {
    const id = `leisure-${place}`
    const [before, after] = [calm, rough].map(plan => {
      const option = plan.options.find(row => row.id === id)
      assert(option, `${id} must appear in both decision traces`)
      assert.equal(option.place, place)
      assert(option.forecast.chance > 0 && option.visits > 0, `${id} must be evaluated`)
      return option.forecast
    })
    assert(before.travel > 0 && Number.isFinite(before.travel), `${id} must involve a real trip`)
    assert.equal(after.travel, before.travel, `${id} travel time`)

    const beforeTerms = new Map(before.terms)
    const afterTerms = new Map(after.terms)
    assert.equal(beforeTerms.get('天气影响') ?? 0, 0, `${id} baseline exposure`)
    assert.equal(afterTerms.get('天气影响') ?? 0, exposure, `${id} destination exposure`)
    // Disliking the trip in bad weather is separate from exposure at the destination.
    assert(afterTerms.get('天气与出行偏好') < 0, `${id} travel preference`)
  }
})
