import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DAY_MINUTES } from '../src/demographic-rates.js'
import { createSimulation } from '../src/simulation.js'
import { runProduction, utilityOutput } from '../src/town-economy.js'
import { circulationTotal, settleHouseholdServices, taxRates, treasuryReport, wholesaleCapacity } from '../src/town-finance.js'
import { constructionConnection, creditPlanning, planningDuty, planningOffers } from '../src/town-systems.js'
import { utilityLineRate, utilityServiceArea, utilityUnits } from '../src/utility-network.js'
import { storageLimits } from '../src/urban-utilities.js'
import { places } from '../src/world-data.js'

test('a municipal project needs an onsite survey, a qualified review and available funds', () => {
  const { state } = createSimulation()
  const { urban } = state
  const context = { state, record() {} }
  state.time = 10 * DAY_MINUTES + 720
  for (const project of urban.projects) project.status = 'complete'
  const planner = state.residents.find(person => planningDuty(person) === 'survey')
  const reviewer = state.residents.find(person => planningDuty(person) === 'review')
  const [survey] = planningOffers(state, planner)
  const plan = urban.planning.proposals.find(item => item.place === survey.planningPlace)
  const at = (person, place, action) => Object.assign(person, { location: place, action, mode: 'idle', ...places[place].entrance })

  assert.equal(planningOffers(state, reviewer).length, 0)
  at(planner, 'townhall', survey)
  assert.equal(creditPlanning(context, planner, survey, survey.duration), 0)
  at(planner, plan.place, survey)
  assert(creditPlanning(context, planner, survey, survey.duration) > 0)
  assert.equal(plan.survey.residentId, planner.id)
  assert(!urban.projects.find(project => project.place === plan.place))

  const review = planningOffers(state, reviewer).find(item => item.planningPlace === plan.place)
  at(reviewer, plan.place, review)
  assert.equal(creditPlanning(context, reviewer, review, review.duration), 0)
  const budget = urban.budget
  urban.budget = plan.funds - 1
  at(reviewer, 'townhall', review)
  assert.equal(creditPlanning(context, reviewer, review, review.duration), 0)
  urban.budget = budget
  assert(creditPlanning(context, reviewer, review, review.duration) > 0)
  assert.equal(creditPlanning(context, reviewer, review, review.duration), 0)
  const project = urban.projects.find(item => item.place === plan.place)
  assert.equal(project.planning.approval.residentId, reviewer.id)
  assert.equal(project.planning.survey.residentId, planner.id)
  assert.equal(urban.budget, budget - plan.funds)
  assert.equal(treasuryReport(state).today.projects, plan.funds)
})

test('tax postings reconcile with paid work and the municipal cash balance', () => {
  const town = createSimulation()
  const { state } = town
  const worker = town.resident('jia')
  const absent = town.resident('chun')
  absent.medicalLeaveDay = 20
  town.command('era-begin', 8)
  town.command('era-step', 8)
  town.command('era-end')
  assert.equal(absent.career.lastPay, undefined)
  const pay = worker.career.lastPay
  assert(pay.minutes >= 48 && pay.place === worker.work)
  assert.equal(pay.tax, Math.round(pay.gross * taxRates.wages * 100) / 100)
  assert.equal(Math.round((pay.net + pay.tax) * 100), Math.round(pay.gross * 100))
  const { days, balance, recent } = treasuryReport(state)
  assert(recent.wages > 0 && recent.services > 0)
  assert.equal(balance, days[0].closing)
  for (const row of days) {
    const expected = row.opening + row.wages + row.business + row.fees + row.refunds - row.services - row.emergency - row.projects
    assert.equal(Math.round(row.closing * 100), Math.round(expected * 100))
  }
  assert.equal(circulationTotal(state), state.urban.finance.ledger.opening)
  assert.deepEqual(createSimulation(14573, town.snapshot()).state.urban.finance, state.urban.finance)
})

test('the public service levy enters the treasury and vehicle ordering leaves operating cash available', () => {
  const town = createSimulation()
  const { state } = town
  const rich = town.resident('jia')
  const poor = town.resident('chun')
  rich.career.savings = 700
  poor.career.savings = 60
  state.time = DAY_MINUTES * 30
  const initial = circulationTotal(state)
  settleHouseholdServices(state)
  assert.equal(rich.career.lastCivicLevy.paid, 10.62)
  assert.equal(poor.career.lastCivicLevy, undefined)
  const { ledger, recent, today } = treasuryReport(state)
  const entry = ledger.entries.find(item => item.kind === '公共服务调节费' && item.residentId === rich.id)
  assert.equal(entry.toAccount, 'treasury')
  assert(recent.civicLevy >= entry.paid && today.fees >= recent.civicLevy)
  assert.equal(circulationTotal(state), initial)
  ledger.accounts.mobility = 160
  const cars = wholesaleCapacity(state, 'freight_hub', 'car_dealer', 'vehicles', 4)
  assert(cars >= 1 && cars < 2)
  assert.equal(ledger.accounts.mobility, 160)
  assert.equal(ledger.debt.mobility, undefined)
})

test('utility figures reflect measured output and the actual service lines', () => {
  const town = createSimulation()
  const { state } = town
  const station = state.residents.find(person => person.work === 'solar_west')
  const initialEnergy = state.urban.economy.stock.power
  assert.equal(utilityOutput(state, 'power').current, 0)
  runProduction(state, station, 1, 730, {})
  const output = utilityOutput(state, 'power')
  assert(output.current > 0)
  assert(Math.abs(state.urban.economy.stock.power - initialEnergy - output.current * storageLimits.efficiency) < 0.00001)
  assert.equal(Math.round(output.rated * utilityUnits.power.quantity * 60), 706)
  const east = utilityServiceArea(state, 'power').find(tap => tap.port === 'east')
  assert(east.lots > 0 && east.served > 0)
  assert.equal(east.radius, 73)
  assert(utilityLineRate(state, east.spec) > 0)
  town.command('incident', { type: 'power', district: 'east' })
  assert.equal(utilityLineRate(state, east.spec), 0)
  const affected = utilityServiceArea(state, 'power').find(tap => tap.port === east.port)
  assert.equal(affected.people, east.people)
  assert.equal(affected.served, 0)
})

test('off-grid plots wait and older saves begin with their existing treasury balance', () => {
  const town = createSimulation()
  const snapshot = town.snapshot()
  snapshot.version = 5
  delete snapshot.world.urban.finance
  delete snapshot.world.urban.planning
  const { state } = createSimulation(14573, snapshot)
  assert.equal(state.urban.budget, town.state.urban.budget)
  assert.equal(treasuryReport(state).days.length, 0)
  assert.equal(constructionConnection('shop_east', 'business'), '待接电')
  assert.equal(constructionConnection('shop_north', 'business'), '待接水')
  assert.equal(constructionConnection('west_school', 'school'), '')
  assert(state.urban.planning.proposals.length > 0)
})
