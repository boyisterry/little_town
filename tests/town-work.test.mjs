import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'
import { claimProjectTask, creditProjectWork, deliverMaterial, loadMaterial, orderMaterial,
  projectOffers, projectStatus, projectTrades, releaseProjectTask } from '../src/project-work.js'
import { resources } from '../src/town-economy.js'
import { canRepairIncident } from '../src/town-systems.js'

const school = town => town.state.urban.projects.find(project => project.place === 'west_school')

test('the school earns labor only during minutes with a resident working at the site', () => {
  const town = createSimulation()
  const project = school(town)
  assert.equal(projectStatus(town.state, project).working.length, 0)
  assert.equal(project.labor, 0)
  let occupiedMinutes = 0
  for (let minute = 0; minute < 480; minute++) {
    const workers = projectStatus(town.state, project).working
    const before = project.labor
    town.command('advance', 1)
    if (!workers.length) assert.equal(project.labor, before)
    if (project.labor > before) {
      occupiedMinutes += 1
      assert(workers.every(person => project.work.contributors[person.id]?.minutes > 0))
    }
  }
  assert(occupiedMinutes > 0)
  town.command('weather', 'storm')
  const beforeStorm = project.labor
  town.command('advance', 30)
  assert.equal(project.labor, beforeStorm)
  assert.equal(projectStatus(town.state, project).label, '暴雨停工')
})

test('a phase requires a local order and a shipment signed in at the work site', () => {
  const town = createSimulation()
  const { state } = town
  const context = { state, record() {}, commission() { assert.fail('the rest of the school is unfinished') } }
  const project = school(town)
  project.work.stages[0].labor = project.work.stages[0].goal
  project.labor = project.work.stages[0].labor
  project.work.stages[1].materials = { concrete: 1 }
  const findOffer = (person, task) => projectOffers(state, person)
    .find(option => option.projectId === project.id && option.projectType === task)
  const position = (person, id) => Object.assign(person, {
    location: id, ...places[id].entrance, mode: 'idle',
  })
  const free = person => !person.siteTask && !state.urban.food.claims[person.id]
  const builder = state.residents.find(person => projectTrades(person).includes('builder') && free(person))
  const buyer = state.residents.find(person => projectTrades(person).includes('buyer') && free(person))
  const driver = state.residents.find(person => projectTrades(person).includes('driver') && person !== buyer
    && !state.urban.food.claims[person.id] && !person.siteTask)
  assert.equal(findOffer(builder, 'build'), undefined)
  assert.equal(findOffer(driver, 'haul'), undefined)

  const order = claimProjectTask(state, buyer, findOffer(buyer, 'order'))
  position(buyer, buyer.home)
  assert.equal(orderMaterial(context, buyer, order), false)
  position(buyer, order.destination)
  assert(orderMaterial(context, buyer, order))
  releaseProjectTask(context, buyer)

  const stock = state.urban.economy.stock.concrete
  const haul = claimProjectTask(state, driver, findOffer(driver, 'haul'))
  position(driver, haul.destination)
  assert.equal(loadMaterial(state, driver, haul), 1)
  assert.equal(state.urban.economy.stock.concrete, stock - 1)
  assert.equal(deliverMaterial(context, driver, haul), false)
  assert.equal(findOffer(builder, 'build'), undefined)
  position(driver, project.place)
  assert(deliverMaterial(context, driver, haul))
  assert.equal(deliverMaterial(context, driver, haul), false)
  releaseProjectTask(context, driver)

  const build = claimProjectTask(state, builder, findOffer(builder, 'build'))
  position(builder, builder.home)
  builder.action = build
  assert.equal(creditProjectWork(context, builder, build, 1), 0)
  position(builder, project.place)
  builder.chatUntil = 0
  const battery = state.urban.economy.stock.power
  state.urban.economy.stock.power = 0
  assert.equal(creditProjectWork(context, builder, build, 1), 0)
  state.urban.economy.stock.power = battery
  assert.equal(creditProjectWork(context, builder, build, 1), 1)
  assert.equal(project.work.contributors[builder.id].minutes, 1)
})

test('daily simulation uses named workers and local stock rather than a town-wide project multiplier', () => {
  const town = createSimulation()
  const project = school(town)
  town.command('era-begin', 365)
  while (town.state.era.done < 365) town.command('era-step', 42)
  town.command('era-end')
  assert.equal(project.status, 'complete')
  assert.equal(town.state.urban.assets.west_school.initialBuild.id, project.id)
  assert(project.work.receipts.some(entry => entry.type === 'delivery' && entry.summarized && entry.residentId))
  const contributions = Object.values(project.work.contributors)
  assert(contributions.length >= 3 && contributions.every(entry => entry.summarized > 0 && entry.minutes === 0))
  assert(town.state.urban.projects.some(item => item.planning?.survey.residentId && item.planning.approval.residentId))
  const economy = town.state.urban.economy
  for (const [id, spec] of Object.entries(resources)) {
    assert(economy.produced[id] > 0, id)
    assert(economy.stock[id] >= 0 && economy.stock[id] <= spec.capacity + 0.00001, id)
    assert(Math.abs(spec.reserve + economy.produced[id] - economy.consumed[id] - economy.stock[id]) < 0.00001, id)
  }
})

test('an open project and a broken water main wait when all qualified workers are unavailable', () => {
  const town = createSimulation()
  for (const person of town.state.residents) {
    if (projectTrades(person).length || canRepairIncident(person, 'pipe')) person.medicalLeaveDay = 200
  }
  const project = school(town)
  const outage = town.command('incident', { type: 'pipe', district: 'west' })
  town.command('era-begin', 3)
  town.command('era-step', 3)
  town.command('era-end')
  assert.equal(project.labor, 0)
  assert.equal(outage.labor, 0)
  assert(town.state.urban.incidents.includes(outage))
  assert(town.state.urban.utilities.west.off)
})

test('previous saves carry forward progress without inventing past workers', () => {
  const fresh = createSimulation()
  const snapshot = fresh.snapshot()
  snapshot.version = 3
  delete snapshot.world.urban.economy
  for (const project of snapshot.world.urban.projects) delete project.work
  const previous = snapshot.world.urban.projects.find(project => project.place === 'west_school')
  previous.labor = 2300
  previous.progress = previous.labor / previous.goal
  for (const person of snapshot.world.residents) delete person.siteTask
  const restored = createSimulation(14573, snapshot)
  const project = school(restored)
  assert.equal(project.labor, 2300)
  assert.equal(project.work.carriedEffort, 2300)
  assert.deepEqual(project.work.contributors, {})
  assert.equal(restored.population().total, 500)
  assert(restored.state.urban.economy.stock.food > 0)
})

test('a locally staffed solar station can bring the grid back after an outage', () => {
  const town = createSimulation()
  const { urban } = town.state
  urban.assets.solar_west.condition = 24
  urban.weather.until = town.state.time + 1440 * 8
  urban.economy.stock.power = 0
  urban.economy.stock.water = 0
  town.command('era-begin', 6)
  town.command('era-step', 6)
  town.command('era-end')
  assert(urban.economy.stock.power > 0)
  assert(urban.economy.stock.water > 0)
  assert(urban.economy.lastMaintenance.solar_west.residentId)
  assert(urban.assets.solar_west.condition > 24)
})
