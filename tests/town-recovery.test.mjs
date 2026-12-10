import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { DAY_MINUTES as DAY, YEAR_DAYS } from '../src/demographic-rates.js'
import { roadSegments, routeBetween } from '../src/world-data.js'
import { marketPostings } from '../src/career-market.js'
import { medicalStaffCan } from '../src/care-data.js'
import { careCapacity, careContext, careOffers, upkeepMedicalEquipment } from '../src/healthcare.js'
import { availableUtility, utilityConnection } from '../src/utility-network.js'
import { addRepairLabor, commission, resolveCompletedIncidents } from '../src/town-systems.js'
import { evacuationOffers } from '../src/emergency-housing.js'
import { cancelIndustry, claimIndustry, driveState, industryStock, receiveIndustryGoods, roadworthyCar, sellVehicle } from '../src/urban-industry.js'
import { closeFoodDay } from '../src/food-chain.js'
import { claimProjectTask, creditProjectWork, initProjectWork, projectOffers, projectPhase, projectStatus, projectTrades, releaseProjectTask } from '../src/project-work.js'
import { circulationTotal, householdPurchase, openEnterprise, settleHouseholdServices, settleWholesale, wholesaleCapacity } from '../src/town-finance.js'
import { zoningCheck } from '../src/town-land-use.js'

function advanceDays(town, days) {
  assert(town.command('era-begin', days))
  for (let elapsed = 0; elapsed < days; elapsed += 42) town.command('era-step', Math.min(42, days - elapsed))
  town.command('era-end')
}

test('the hospital recruits the missing clinical occupation even with an engineering roster', () => {
  const { state } = createSimulation(14573)
  const crew = state.residents.filter(person => person.work === 'hospital')
  const replacements = state.residents.filter(person => person.kind === 'worker' && person.work !== 'hospital').slice(0, 6 - crew.length)
  for (const worker of [...crew, ...replacements]) Object.assign(worker, { work: 'hospital', role: '医学工程师' })
  const vacancies = marketPostings(state)
  const missing = vacancies.find(row => row.place === 'hospital' && row.role === '急诊医生')
  assert(missing.priority >= 2)
  assert(missing.hours >= 80)
  assert(crew.every(worker => !medicalStaffCan(worker, 'hospital', 'emergency')))
})

test('an in-range clinic with a qualified shift wins a referral over a closer unstaffed site', () => {
  const town = createSimulation(14573)
  const person = town.state.residents.find(resident => resident.age >= 18)
  person.medical.order = { program: 'pharmacy', expires: town.state.time + DAY, reason: '复诊记录' }
  const options = careContext(town.state, person, (_from, to) => to === 'pharmacy_south' ? 120 : 8,
    id => id === 'pharmacy_south')
  const offered = careOffers(person, { needs: person.needs, time: town.state.time }, options, () => true)
  assert.equal(offered.find(row => row.medicalProgram === 'pharmacy')?.destination, 'pharmacy_south')
})

test('a closed road changes cached walking and driving distances inside the daily simulation', () => {
  const town = createSimulation(14573)
  const { state } = town
  const route = ['freight_hub', 'school']
  const edge = 'x:-77:82'
  const open = town.routeDistance(...route)
  const detour = routeBetween(...route, 'walk', new Set([edge])).distance
  assert(detour > open + 40)
  assert(town.command('era-begin', 2))
  state.urban.blocked.push(edge)
  state.urban.revision++
  town.command('era-step', 1)
  assert.equal(town.routeDistance(...route), detour)
  assert.equal(town.routeDistance(...route, 'car'), routeBetween(...route, 'car', new Set([edge])).distance)
  state.urban.blocked = []
  state.urban.revision++
  town.command('era-step', 1)
  assert.equal(town.routeDistance(...route), open)
})

const riverBridges = ['x:-77:104', 'x:87:104', 'x:227:82']
const pose = ({ x, z }) => ({ x, z })

function startBridgeWalk(town) {
  const person = town.state.residents.find(resident => resident.age >= 18 && !resident.car)
  const from = 'hospital'
  const destination = 'freight_hub'
  const { points } = routeBetween(from, destination)
  const option = { id: 'bridge-walk', kind: 'errand', label: 'walk to the freight hub', destination, duration: 10, effects: {} }
  Object.assign(person, points[0], { location: from, destination, mode: 'walk', activity: option.label, activityKind: 'travel',
    action: null, trip: { option, points, index: 1, phase: 'direct', routeRevision: town.state.urban.revision } })
  return person
}

function crossesBridge(points, id) {
  const { from, to } = roadSegments.find(edge => edge.id === id)
  return points.some((point, index) => index > 0 && Math.abs(point.z - to.z) <= 3.2
    && Math.abs(points[index - 1].z - from.z) <= 3.2 && points[index - 1].x <= from.x + 0.1 && point.x >= to.x - 0.1)
}

test('a live pedestrian replans at each bridge closure, waits on disconnection and resumes after reopening', () => {
  const town = createSimulation(14573)
  const { state } = town
  const walker = startBridgeWalk(town)
  const { trip, location, destination } = walker
  const revise = blocked => {
    state.urban.blocked = blocked
    state.urban.revision++
    const before = pose(walker)
    town.command('advance', 1)
    assert.equal(walker.trip, trip)
    assert.equal(walker.location, location)
    assert.equal(walker.destination, destination)
    assert(Math.hypot(walker.x - before.x, walker.z - before.z) <= 1.7 * state.urban.weather.speed + 1e-6)
    assert.equal(trip.routeRevision, state.urban.revision)
    return before
  }

  town.command('advance', 1)
  assert(crossesBridge(trip.points, riverBridges[0]))
  for (let i = 1; i < riverBridges.length; i++) {
    const blocked = riverBridges.slice(0, i)
    const before = revise(blocked)
    assert.equal(walker.mode, 'walk')
    assert.deepEqual(trip.points, routeBetween(before, destination, 'walk', new Set(blocked)).points)
    assert(crossesBridge(trip.points, riverBridges[i]))
    for (const bridge of blocked) assert(!crossesBridge(trip.points, bridge))
  }
  const stopped = revise(riverBridges.slice())
  assert.equal(walker.mode, 'road-wait')
  assert.match(walker.activity, /道路.*等候/)
  assert.equal(trip.points.length, 0)
  town.command('advance', 3)
  assert.deepEqual(pose(walker), stopped)
  assert.equal(walker.location, location)
  assert.equal(walker.action, null)
  const reopened = revise(riverBridges.slice(1))
  assert.deepEqual(reopened, stopped)
  assert.equal(walker.mode, 'walk')
  assert.notDeepEqual(pose(walker), stopped)
  assert(crossesBridge(trip.points, riverBridges[0]))
})

test('a pedestrian on the newly closed span waits instead of snapping to a different road', () => {
  const town = createSimulation(14573)
  const walker = startBridgeWalk(town)
  const [bridge] = riverBridges
  const { from, to } = roadSegments.find(edge => edge.id === bridge)
  const point = { x: (from.x + to.x) / 2, z: from.z + 3.15 }
  const { trip } = walker
  Object.assign(walker, point)
  trip.index = trip.points.findIndex(target => Math.abs(target.x - to.x) < 0.1 && Math.abs(target.z - point.z) < 0.1)
  assert(trip.index > 0)
  town.state.urban.blocked.push(bridge)
  town.state.urban.revision++
  assert(Number.isFinite(town.routeDistance('hospital', 'freight_hub')))
  town.command('advance', 1)
  assert.equal(walker.trip, trip)
  assert.equal(walker.mode, 'road-wait')
  assert.deepEqual(pose(walker), point)
  assert.equal(walker.location, 'hospital')
})

test('occupied off-grid homes gain working lines only after a documented project and keep them in the save', () => {
  const town = createSimulation(14573)
  const { state } = town
  assert(state.residents.some(person => person.home === 'block35'))
  assert.equal(utilityConnection('water', 'block35', state), null)
  assert.equal(utilityConnection('power', 'block35', state), null)
  assert(zoningCheck(state, 'feed_mill', 'processing').allowed)
  advanceDays(town, 210)
  const project = state.urban.projects.find(item => item.place === 'block35' && item.kind === 'connection')
  assert.equal(project?.status, 'complete')
  assert(Object.keys(project.work.contributors).length > 0)
  const install = project.work.stages.find(phase => phase.trade === 'installer')
  assert(install.received.pipes >= install.materials.pipes)
  assert(install.received.fixtures >= install.materials.fixtures)
  const restored = createSimulation(14573, structuredClone(town.snapshot()))
  for (const kind of ['water', 'power']) {
    const line = utilityConnection(kind, 'block35', restored.state).lineIds.at(-1)
    assert.match(line, /-service-block35$/)
    assert(restored.state.urban.network.lines[line].lastRepair.crew.length > 0)
  }
  assert.equal(circulationTotal(state), circulationTotal(restored.state))
})

test('a fire uses a qualified crew and water, records safe lodging, and requires repairs before return', () => {
  const town = createSimulation(14573)
  const { state } = town
  const cash = circulationTotal(state)
  const event = town.command('incident', { type: 'fire', place: 'block4', summarized: true })
  assert(event.affected.length > 0)
  assert(state.urban.assets.block4.fireDamage.active)
  advanceDays(town, 1)
  const report = state.urban.archive.find(row => row.id === event.id)
  assert(report?.waterUsed > 0)
  assert(Object.keys(report.laborBy).every(id => town.resident(id).role === '消防救援员'))
  assert(report.shelterLog.some(row => row.place !== 'block4' && row.meters > 0))
  assert(state.urban.assets.block4.fireDamage)
  assert(report.shelterLog.every(row => !row.returning))
  advanceDays(town, 85)
  const repair = state.urban.projects.find(item => item.place === 'block4' && item.kind === 'home-repair')
  assert.equal(repair?.status, 'complete')
  assert.equal(state.urban.assets.block4.fireDamage, undefined)
  assert(report.shelterLog.some(row => row.returning && row.time >= repair.completedAt))
  assert.equal(circulationTotal(state), cash)
})

test('a fire pauses a previously funded home repair until the fire department closes the incident', () => {
  const town = createSimulation(14573)
  const { state } = town
  const place = 'block4'
  const context = { state, record() {} }
  const project = { id: 'home-repair-drill', kind: 'home-repair', place, status: 'building', goal: 100, labor: 0, escrow: 12 }
  initProjectWork(project)
  state.urban.projects.unshift(project)
  const engineer = state.residents.find(person => person.work === 'construction' && projectTrades(person).includes('engineer'))
  releaseProjectTask(context, engineer)
  const offer = projectOffers(state, engineer).find(option => option.projectId === project.id)
  const task = claimProjectTask(state, engineer, offer)
  assert(task)

  const incident = town.command('incident', { type: 'fire', place, summarized: true })
  assert(incident)
  assert.equal(projectStatus(state, project).label, '消防处置中')
  assert.equal(creditProjectWork(context, engineer, task, 8, true), 0)
  commission(context, project)
  assert.equal(project.status, 'building')
  assert(state.urban.assets[place].fireDamage?.active)

  const crew = state.residents.find(person => person.role === '消防救援员')
  assert(addRepairLabor(context, incident.id, crew, incident.goal, true) > 0)
  resolveCompletedIncidents(context)
  assert.equal(state.urban.assets[place].fireDamage?.active, false)
  assert(creditProjectWork(context, engineer, task, 8, true) > 0)
  assert(project.labor > 0)
})

function liveUntil(town, condition, limit) {
  for (let i = 0; i < limit && !condition(); i++) town.command('advance', 1)
  assert(condition(), `Live condition not reached by minute ${town.state.time}`)
}

function fireHousehold(town) {
  return ['r138', 'r73', 'r77'].map(town.resident)
}

test('live fire evacuation travels with guardians, validates shelter at check-in and returns only after commissioning', async t => {
  const town = createSimulation(14573)
  const { state } = town
  const origin = 'block4'
  const [adult, ...children] = fireHousehold(town)
  const party = [adult, ...children]
  const otherGuardian = town.resident('r124')
  const escort = otherGuardian.trip
  assert.equal(escort?.option.kind, 'escort')
  const escortedChild = town.resident(escort.option.escortChild)
  assert.equal(escortedChild.schoolCare.phase, 'walking')
  assert.equal(adult.mode, 'walk')
  const departure = adult.trip?.option
  assert(['work', 'shop'].includes(departure?.kind))
  const departurePose = pose(adult)

  const incident = town.command('incident', { type: 'fire', place: origin })
  assert.equal(adult.trip, null)
  assert.deepEqual(pose(adult), departurePose)
  assert.equal(adult.plan.chosenId, departure.id)
  assert.equal(adult.plan.status, 'interrupted')
  assert.equal(otherGuardian.trip, escort)
  assert.equal(escortedChild.schoolCare.phase, 'walking')
  assert.equal(escortedChild.schoolCare.claim, otherGuardian.id)
  const initialTime = state.time
  town.command('advance', 1)
  assert.equal(state.time, initialTime + 1)
  assert(party.every(person => person.home === origin && person.evacuation?.incidentId === incident.id))

  liveUntil(town, () => adult.trip?.option.kind === 'evacuation', 45)
  const { option } = adult.trip
  const shelter = option.destination
  assert.notEqual(shelter, origin)
  assert.deepEqual(option.companions, children.map(child => child.id))
  const evacuationStart = pose(adult)
  state.urban.assets[shelter].capacity = 50
  liveUntil(town, () => adult.action?.id === option.id, 75)
  assert(Math.hypot(adult.x - evacuationStart.x, adult.z - evacuationStart.z) > 10)
  assert(party.every(person => person.location === shelter && person.home === origin))
  assert(children.every(child => child.evacuation.following === adult.id && Math.hypot(child.x - adult.x, child.z - adult.z) < 1))
  assert(!incident.shelterLog?.some(row => row.residentId === adult.id))
  town.command('advance', adult.activityUntil - state.time - 1)
  const arrival = town.snapshot()

  for (const failure of ['beds', 'water', 'power', 'guardianship']) {
    await t.test(`cannot check in after losing ${failure}`, () => {
      const replay = createSimulation(14573, structuredClone(arrival))
      const { state } = replay
      const [adult, ...children] = fireHousehold(replay)
      if (failure === 'beds') {
        state.urban.assets[shelter].capacity = state.residents.filter(person => person.home === shelter).length
      } else if (failure === 'guardianship') {
        children[0].parents = children[0].parents.filter(id => id !== adult.id)
      } else {
        const lineId = utilityConnection(failure, shelter, state).lineIds.at(-1)
        state.urban.network.lines[lineId].fault = true
        assert.equal(availableUtility(state, failure, shelter), 0)
      }
      assert.equal(adult.activityUntil, state.time + 1)
      replay.command('advance', 1)
      assert([adult, ...children].every(person => person.home === origin && person.evacuation?.placedAt == null))
      const fire = state.urban.incidents.find(item => item.id === incident.id)
      assert(!fire.shelterLog?.some(row => row.residentId === adult.id))
    })
  }

  town.command('advance', 1)
  assert(party.every(person => person.home === shelter && person.evacuation?.placedAt === state.time))
  const placement = incident.shelterLog.find(row => row.residentId === adult.id)
  assert.deepEqual(placement.members, party.map(person => person.id))
  assert.equal(placement.summarized, false)
  assert(placement.meters > 0)

  const context = { state, lookup: town.resident, routeDistance: town.routeDistance, record() {} }
  const reconsider = () => Object.assign(adult, { trip: null, action: null, mode: 'idle', destination: adult.location,
    activityUntil: state.time, chatUntil: 0 })
  // Remove competing shifts and shopping needs to exercise live return in a short window.
  Object.assign(adult, { kind: 'retired', role: '退休', work: null, needs: { health: 96, hunger: 12, energy: 96, social: 95, fulfillment: 95 } })
  adult.provisions.thirst = 10
  adult.provisions.pantry = [{ expires: state.time + DAY, units: 15, group: 'fruit' }]
  adult.career.savings = 0
  incident.labor = incident.goal
  resolveCompletedIncidents(context)
  assert.equal(state.urban.assets[origin].fireDamage.active, false)
  reconsider()
  town.command('advance', 1)
  assert(party.every(person => person.home === shelter))
  assert.deepEqual(evacuationOffers(context, adult, adult), [])

  const repair = { id: 'test-repair', title: '火灾修缮', kind: 'home-repair', place: origin, escrow: 0 }
  commission(context, repair)
  assert.equal(state.urban.assets[origin].fireDamage, undefined)
  reconsider()
  liveUntil(town, () => adult.trip?.option.returning, 12)
  assert(party.every(person => person.home === shelter))
  liveUntil(town, () => adult.action?.returning, 75)
  assert(party.every(person => person.location === origin && person.home === shelter))
  town.command('advance', adult.activityUntil - state.time)
  assert(party.every(person => person.home === origin && !person.evacuation))
  const report = state.urban.archive.find(item => item.id === incident.id)
  const returned = report.shelterLog.find(row => row.residentId === adult.id && row.returning)
  assert.equal(returned?.summarized, false)
  assert(returned.time > repair.completedAt)
})

test('a school escort does not send a child to a home made unsafe by fire', async t => {
  const town = createSimulation(14573)
  const pupil = town.resident('zhou')
  const fireAtHome = world => world.command('incident', { type: 'fire', place: pupil.home })
  liveUntil(town, () => pupil.schoolCare?.phase === 'walking', 30)

  await t.test('an admission refusal never becomes a handoff at the damaged home', () => {
    const replay = createSimulation(14573, structuredClone(town.snapshot()))
    const child = replay.resident(pupil.id)
    const guardian = replay.resident(child.schoolCare.claim)
    replay.state.urban.assets[child.work].active = false
    const origin = child.home
    const incident = fireAtHome(replay)
    liveUntil(replay, () => child.schoolCare.phase === 'stranded', 130)
    assert.equal(child.schoolCare.homeAt, undefined)
    assert.equal(child.schoolCare.drop, undefined)
    assert.equal(child.location, child.work)
    assert.notEqual(guardian.trip?.option.destination, origin)
    assert(Math.hypot(child.x - guardian.x, child.z - guardian.z) < 1)

    liveUntil(replay, () => guardian.trip?.option.kind === 'evacuation', 20)
    const refuge = guardian.trip.option.destination
    assert.notEqual(refuge, origin)
    assert.equal(child.evacuation.following, guardian.id)
    liveUntil(replay, () => child.home === refuge, 110)
    assert.equal(guardian.home, refuge)
    assert(incident.shelterLog.some(row => !row.summarized && row.residentId === guardian.id && row.members.includes(child.id)))
  })

  liveUntil(town, () => pupil.schoolCare.phase === 'school', 110)
  const { state } = town
  const guardian = town.resident(pupil.schoolCare.drop.adultId)
  const staff = town.resident(pupil.schoolCare.drop.staffId)
  const campus = pupil.schoolCare.school
  Object.assign(staff, { activityKind: 'work', activityUntil: state.time + 24 })
  const pickup = { id: `school-pickup:${pupil.id}`, kind: 'escort', escortChild: pupil.id, escortStage: 'pickup',
    escortSchool: campus, escortHome: pupil.home, destination: campus, label: 'collect from school', effects: {}, ready: state.time + 1 }
  Object.assign(guardian, pose(pupil), { action: pickup, trip: null, mode: 'idle', location: campus, destination: campus, onRoad: false,
    activityKind: 'escort', chatUntil: 0, activityUntil: state.time + 1 })
  pupil.schoolCare.claim = guardian.id
  const atGate = town.snapshot()

  await t.test('an unsafe destination leaves a child with the staff already caring for them', () => {
    const replay = createSimulation(14573, structuredClone(atGate))
    fireAtHome(replay)
    replay.command('advance', 1)
    const child = replay.resident(pupil.id)
    assert.equal(child.location, campus)
    assert.equal(child.schoolCare.phase, 'school')
    assert.equal(child.schoolCare.pickup, undefined)
    assert.equal(child.schoolCare.homeAt, undefined)
    assert.match(replay.resident(guardian.id).activity, /在岗教职工继续照护/)
  })

  await t.test('a return already under way stops when the home becomes unsafe', () => {
    town.command('advance', 2)
    assert.equal(pupil.schoolCare.phase, 'walking')
    assert.equal(guardian.mode, 'walk')
    assert.equal(guardian.trip.option.escortStage, 'home')
    const before = pose(guardian)
    fireAtHome(town)
    town.command('advance', 1)
    assert.deepEqual(pose(guardian), before)
    assert.equal(pupil.schoolCare.phase, 'stranded')
    assert.equal(pupil.schoolCare.homeAt, undefined)
    assert.notEqual(pupil.location, pupil.home)
    assert(Math.hypot(pupil.x - guardian.x, pupil.z - guardian.z) < 1)
  })
})

test('a private business posts to its own cash account and preserves unpaid debt through exit', () => {
  const { state } = createSimulation(47903)
  const owner = state.residents.find(person => person.age >= 18 && person.career.savings > 24)
  const cash = circulationTotal(state)
  const place = 'shop_west'
  const account = openEnterprise(state, place, owner).account
  state.urban.assets[place].active = true
  const book = state.urban.finance.ledger
  const finance = book.enterprises[place]
  const capital = book.accounts[account]
  const pooled = book.accounts.shops
  assert(householdPurchase(state, owner, place, 2, '日用品', 1))
  assert.equal(book.accounts[account], capital + 2)
  assert.equal(book.accounts.shops, pooled)
  const order = wholesaleCapacity(state, 'daily_factory', place, 'essentials', 300)
  settleWholesale(state, 'daily_factory', place, 'essentials', order)
  assert(book.debt[account] > 0)
  for (let day = 120; day <= 240; day += 30) {
    state.time = day * DAY
    settleHouseholdServices(state)
  }
  assert.equal(finance.status, 'exited')
  assert(!state.urban.assets[place].active)
  assert(finance.depreciation > 0)
  assert(book.debt[account] > 0)
  assert.equal(circulationTotal(state), cash)
})

test('a supply warning raises local food vacancies while the crop and freight reserve is being restored', () => {
  const { state } = createSimulation(14573)
  const opening = marketPostings(state).find(row => row.place === 'farm_north')
  assert(opening)
  state.urban.food.recentFulfillment = 0.8
  closeFoodDay(state)
  closeFoodDay(state)
  const duringShortage = marketPostings(state).find(row => row.place === 'farm_north' && row.role === opening.role)
  assert(duringShortage.priority > opening.priority)
  assert.equal(state.urban.food.recoveryUntil, state.time + 90 * DAY)
})

test('a worn diagnostic unit and an old car both require an actual stocked replacement', () => {
  const { state } = createSimulation(14573)
  const site = 'lab_central'
  const technician = state.residents.find(person => person.work === site && /检验技师/.test(person.role))
  assert(technician)
  state.time += 13 * YEAR_DAYS * DAY
  assert.equal(careCapacity(state, site, 'testing'), 0)
  const oldStock = industryStock(state, site, 'devices')
  if (oldStock < 1) receiveIndustryGoods(state, site, 'devices', 1)
  const devices = industryStock(state, site, 'devices')
  upkeepMedicalEquipment(state, technician, 60)
  assert.equal(industryStock(state, site, 'devices'), devices - 1)
  assert(careCapacity(state, site, 'testing') > 0)

  const buyer = state.residents.find(person => person.car && person.kind === 'worker' && person.age >= 23)
  buyer.career.savings = Math.max(250, buyer.career.savings)
  driveState(buyer).travelled = 300_000_000
  assert(!roadworthyCar(state, buyer))
  const dealer = 'car_dealer'
  const cars = industryStock(state, dealer, 'vehicles')
  const salvage = industryStock(state, dealer, 'scrap')
  const cash = circulationTotal(state)
  assert(sellVehicle(state, buyer, { place: buyer.home, slot: 'fixture' }))
  assert.equal(industryStock(state, dealer, 'vehicles'), cars - 1)
  assert(industryStock(state, dealer, 'scrap') > salvage)
  assert(roadworthyCar(state, buyer))
  assert.equal(cash, circulationTotal(state))
})

test('a funded construction order keeps its timber available ahead of unrelated industrial freight', () => {
  const { state } = createSimulation(14573)
  const worker = state.residents.find(person => person.work === 'freight_hub' && /货运司机/.test(person.role))
  const project = state.urban.projects.find(item => item.place === 'west_school')
  const phase = projectPhase(project).phase
  phase.materials.timber = 5
  const { stock } = state.urban.industry
  stock.forestry_west.timber = 5
  stock.daily_factory.timber = 0
  const order = { industryRoute: 'timber:forestry_west:daily_factory' }
  const at = 740
  cancelIndustry(state, worker)
  assert(claimIndustry(state, worker, order, at))
  cancelIndustry(state, worker)
  phase.ordered.timber = 5
  assert.equal(claimIndustry(state, worker, order, at), null)
  receiveIndustryGoods(state, 'forestry_west', 'timber', 3)
  assert.equal(claimIndustry(state, worker, order, at).units, 3)
})
