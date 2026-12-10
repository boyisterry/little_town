import { DAY_MINUTES, INITIAL_POPULATION, RETIREMENT_AGE, YEAR_DAYS, dailyChance } from './demographic-rates.js'
import { foodAmount, foodDemand, foodMarkets } from './food-chain.js'
import { availableUtility, utilityStatus } from './utility-network.js'
import { places } from './world-data.js'
import { canTeach, guardiansOf, hasSchoolHandoff, nurseryCapacity, nurserySites, nurseryTravelLimit } from './family-care.js'
import { familyFundAvailable, payFamilySupport } from './town-finance.js'
import { developmentTuning, seededUnit } from './resident-development.js'
import { searchResident } from './resident-search.js'
import { annualConceptionBaseline } from './fertility.js'

const connected = new Set(['ok', 'backup'])
const residences = Object.values(places).filter(place => place.beds)
export const minimumHomeCondition = 34
const observationDays = 7
const minMeals = 0.84
const minCoverage = 0.80
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n))
const dayOf = time => Math.floor(time / DAY_MINUTES)
const choiceEffect = { ready: 1.75, improve: 1.05, defer: 0.72, skip: 0.17 }
const choiceLabel = { ready: '近期准备迎接孩子', improve: '先改善住房与照护', defer: '暂缓家庭安排', skip: '维持当前家庭安排' }

export function createPopulationPolicy(prior = {}) {
  return { days: prior.days ?? [], gap: prior.gap ?? 0, recovery: prior.recovery ?? false, last: prior.last ?? null,
    care: prior.care ?? null, moves: prior.moves ?? 0 }
}

function supplied(state, kind, place) {
  return connected.has(utilityStatus(state, kind, place)) && availableUtility(state, kind, place) >= 0.10
}

export function updatePopulationPolicy(state, occupied) {
  const policy = state.urban.populationPolicy ??= createPopulationPolicy()
  const day = Math.floor(state.time / DAY_MINUTES)
  if (policy.last?.day === day) return policy.last
  const people = state.residents.length
  const countSupplied = kind => Object.entries(occupied).reduce((count, [home, occupants]) =>
    count + (supplied(state, kind, home) ? occupants : 0), 0)
  const today = { day, meals: (state.urban.food.lastDay?.meals ?? 0) / Math.max(1, foodDemand(state)),
    water: countSupplied('water') / Math.max(1, people), power: countSupplied('power') / Math.max(1, people) }
  policy.days.push(today)
  if (policy.days.length > observationDays) policy.days.shift()
  const census = state.demography.history.find(row => row.day >= day - YEAR_DAYS)?.people ?? INITIAL_POPULATION
  const workforce = state.residents.filter(person => person.age >= 18 && person.age < RETIREMENT_AGE).length
  policy.gap = people - census
  policy.recovery = people < INITIAL_POPULATION || policy.gap < -3 || workforce < people * 0.52
  let reason = null
  if (today.water < minCoverage || today.power < minCoverage) reason = '当日住户水电覆盖不足'
  else if (policy.days.length < observationDays) reason = '继续观察连续供给'
  else if (policy.days.some(row => row.meals < minMeals)) reason = '近七日供餐尚未稳定'
  else if (policy.days.some(row => Math.min(row.water, row.power) < minCoverage)) reason = '近七日水电尚未稳定'
  policy.last = { ...today, workforce, reason }
  return policy.last
}

const preschoolAge = child => child.age >= 3 && child.age < 6
const careCampus = child => child.schoolCare?.phase === 'school' ? child.schoolCare.school : child.work

export function familyCareCapacity(context) {
  const { state, careerSiteOpen } = context
  const day = dayOf(state.time)
  const teachers = new Map()
  const enrolled = new Map()
  for (const person of state.residents) {
    const site = careCampus(person)
    if (places[site]?.service === 'nursery' && (preschoolAge(person) || hasSchoolHandoff(person))) {
      enrolled.set(site, (enrolled.get(site) ?? 0) + 1)
    }
    if (places[person.work]?.service !== 'nursery' || !canTeach(person) || person.needs.health < 38 || person.medicalLeaveDay > day) continue
    const actuallyWorked = person.workAttendance >= 48 || (person.career.lastPay?.place === person.work
      && person.career.lastPay.time >= state.time - 7 * DAY_MINUTES)
    if (actuallyWorked) teachers.set(person.work, (teachers.get(person.work) ?? 0) + 1)
  }
  return nurserySites.flatMap(place => {
    const staff = teachers.get(place.id) ?? 0
    const seats = staff && careerSiteOpen(place.id, day * DAY_MINUTES + 720) ? nurseryCapacity(state, place.id, staff) : 0
    return seats ? [{ place: place.id, staff, seats, enrolled: enrolled.get(place.id) ?? 0 }] : []
  })
}

function closestCare(context, home, services, room = true) {
  return services.filter(site => !room || site.enrolled < site.seats)
    .map(site => ({ site, distance: context.routeDistance(home, site.place) }))
    .filter(candidate => candidate.distance <= nurseryTravelLimit)
    .sort((a, b) => a.distance - b.distance)[0]?.site
}

export function settleNurseryEnrollment(context, services) {
  const { state, milestone } = context
  const children = state.residents.filter(preschoolAge)
  for (const site of services) site.enrolled = 0
  const byCampus = new Map(services.map(site => [site.place, site]))
  for (const child of state.residents) {
    const existing = byCampus.get(careCampus(child))
    if (existing && hasSchoolHandoff(child)) existing.enrolled++
  }
  const waiting = []
  for (const child of children) {
    if (hasSchoolHandoff(child)) continue
    const existing = byCampus.get(child.work)
    if (existing && existing.enrolled < existing.seats && context.routeDistance(child.home, existing.place) <= nurseryTravelLimit) {
      existing.enrolled++
    } else waiting.push(child)
  }
  for (const child of waiting) {
    const site = closestCare(context, child.home, services)
    const previous = child.work
    child.work = site?.place ?? null
    child.role = site ? '托育儿童' : '家中照护'
    if (site) {
      site.enrolled++
      if (previous !== site.place) milestone(child, '托育安排', `在${places[site.place].name}获得由在岗照护员提供的名额。`)
    }
  }
  state.urban.populationPolicy.care = {
    day: dayOf(state.time), sites: services.map(site => ({ ...site })), preschool: children.length,
    enrolled: children.filter(child => byCampus.has(careCampus(child))).length,
  }
}

const recentPay = (person, state) => person.career.lastPay?.time >= state.time - 30 * DAY_MINUTES
  ? person.career.lastPay.net ?? 0 : 0

function homeQuality(state, id, occupants, extraBeds = 1) {
  const asset = state.urban.assets[id]
  if (!asset.active || !supplied(state, 'water', id) || !supplied(state, 'power', id)) return 0.48
  const beds = asset.capacity - (occupants[id] ?? 0)
  const condition = clamp((asset.condition - 22) / 56)
  return (beds >= extraBeds ? 0.84 : 0.57) + condition * 0.42
}

export function familyOutlook(context, person, partner, occupied, services) {
  const { state } = context
  const adults = [person, partner]
  const shared = person.home === partner.home
  const care = closestCare(context, person.home, services)
  const liquid = adults.reduce((sum, adult) => sum + adult.career.savings, 0)
  const income = adults.reduce((sum, adult) => sum + recentPay(adult, state), 0)
  const support = state.urban.populationPolicy.recovery && liquid < 62 && familyFundAvailable(state) >= 1
  const recent = adults.some(adult => adult.career.lastFamilySupport?.time >= state.time - 30 * DAY_MINUTES)
  return {
    housing: homeQuality(state, person.home, occupied, shared ? 1 : 2) * (shared ? 1 : 0.88),
    care: care?.place ?? null, liquid, income, support, recent,
    pressure: adults.reduce((sum, adult) => sum + adult.mood.stress, 0) / 2,
    health: Math.min(...adults.map(adult => adult.needs.health)),
    food: state.urban.populationPolicy.last?.meals ?? 0,
  }
}

function reviewFamily(person, other, previous, outlook, childCount, time) {
  const day = dayOf(time)
  const { housing, care, liquid, income, support, recent, pressure, health } = outlook
  const wish = person.traits.family
  const stability = clamp(liquid / 60) * 4 + clamp(income / 0.5) * 4 + (recent || support ? 5 : 0)
  const priorTalk = person.commitments?.family > time ? 4 : 0
  const pressureCost = clamp((pressure - 45) / 39) * 12
  const scores = {
    ready: -10 + wish * 41 + (housing - 0.85) * 18 + (care ? 6 : -1) + stability + priorTalk
      + (previous?.choice === 'ready' ? 4 : 0) - pressureCost - Math.max(0, 70 - health) * 0.16 - childCount * 8,
    improve: 7 + wish * 19 + Math.max(0, 1.12 - housing) * 14 + (care ? 0 : 4) - childCount * 3,
    defer: 13 + pressureCost * 0.72 + Math.max(0, 65 - health) * 0.12,
    skip: 31 - 36 * wish + person.traits.ambition * 4 + childCount * 4,
  }
  const follow = {
    ready: { id: 'family-readiness', label: '评估后续可用照护', nodeId: 'family-ready', reward: (care ? 4 : -3) + (housing - 0.85) * 6 },
    improve: { id: 'family-recheck', label: '核查可用住房与照护', nodeId: 'family-improve', reward: support || care ? 4 : 1 },
    defer: { id: 'family-rest', label: '先安排休息与分工', nodeId: 'family-defer', reward: pressureCost * 0.27 },
    skip: { id: 'family-continue', label: '按现有家庭安排生活', nodeId: 'family-skip', reward: (1 - wish) * 4 },
  }
  const options = Object.entries(scores).map(([id, reward]) => ({ id, nodeId: 'family-' + id, label: choiceLabel[id], reward }))
  let samples = 0
  const base = `家庭安排:${other.id}:${day}`
  const draw = key => seededUnit(person.development.seed, base + ':' + key)
  const search = searchResident({ initial: { phase: 0 },
    actionsFor: model => model.phase === 0 ? options : model.phase === 1 ? [model.follow] : [],
    assess: (model, option) => ({ chance: 1, success: { reward: option.reward,
      projected: { phase: model.phase + 1, follow: follow[option.id] } } }),
    random: () => draw(String(samples++)), choiceRandom: () => draw('选择'),
    perturb: option => (draw(option.id) * 2 - 1) * developmentTuning.decisionNoise,
  })
  return { time, nextDay: day + 72 + Math.floor(draw('间隔') * 25), partner: other.id, choice: search.action.id,
    chosen: search.action.label, outlook, options: search.summary.options.map(({ label, probability, score }) => ({ label, probability, score })) }
}

export function reviewFamilyPlans(person, partner, outlook, childCount, time) {
  const previous = person.career.familyPlan
  const other = partner.career.familyPlan
  if (previous?.partner === partner.id && other?.partner === person.id
    && Math.min(previous.nextDay, other.nextDay) > dayOf(time)) return false
  person.career.familyPlan = reviewFamily(person, partner, other, outlook, childCount, time)
  partner.career.familyPlan = reviewFamily(partner, person, previous, outlook, childCount, time)
  return true
}

export function familyBirthChance(person, partner, outlook) {
  const typical = annualConceptionBaseline(person.age)
  const interest = Math.sqrt((0.035 + person.traits.family * 0.965) * (0.035 + partner.traits.family * 0.965))
  const intentions = Math.sqrt((choiceEffect[person.career.familyPlan?.choice] ?? 1) * (choiceEffect[partner.career.familyPlan?.choice] ?? 1))
  const finances = 0.76 + clamp((outlook.liquid + outlook.income * 20) / 64) * 0.34
    + (outlook.recent ? 0.21 : outlook.support ? 0.13 : 0)
  const care = outlook.care ? 1.24 : 0.94
  const food = clamp((outlook.food - 0.42) / 0.52, 0.055, 1.10)
  const wellbeing = (0.46 + clamp((outlook.health - 37) / 55) * 0.60) * (1 - clamp((outlook.pressure - 44) / 50) * 0.38)
  return dailyChance(typical * interest * intentions * outlook.housing * finances * care * food * wellbeing)
}

export function familyHousingOpportunity(context, person, partner, members, occupied, services) {
  const { state, routeDistance } = context
  const choices = [person.career.familyPlan?.choice, partner.career.familyPlan?.choice]
  if (!choices.includes('improve') || choices.includes('skip') || members.some(member => member.schoolCare?.claim
    || ['school', 'walking', 'stranded'].includes(member.schoolCare?.phase))) return null
  if ([person, partner].some(adult => (adult.career.familyMoveAt ?? -Infinity) > state.time - 400 * DAY_MINUTES)) return null
  const shared = person.home === partner.home
  const current = state.urban.assets[person.home]
  if (shared && current.condition >= 52 && current.capacity - (occupied[person.home] ?? 0) >= 1) return null
  const jobs = [person.work, partner.work].filter(Boolean)
  const markets = foodMarkets.filter(market => state.urban.assets[market.id].active
    && (foodAmount(state, market.id) >= 0.2 || state.urban.food.receipts.some(receipt =>
      receipt.to === market.id && receipt.time >= state.time - DAY_MINUTES)))
  const proposed = residences.flatMap(place => {
    const asset = state.urban.assets[place.id]
    const needBeds = members.filter(member => member.home !== place.id).length + 1
    if (!asset.active || asset.condition < 50 || asset.capacity - (occupied[place.id] ?? 0) < needBeds
      || !supplied(state, 'water', place.id) || !supplied(state, 'power', place.id)) return []
    const moveDistance = routeDistance(person.home, place.id)
    const commutes = jobs.map(job => routeDistance(place.id, job))
    if (moveDistance > 150 || commutes.some(distance => distance > 265)) return []
    if (!markets.some(market => routeDistance(place.id, market.id) <= 120)) return []
    if (members.every(member => member.home === place.id)) return []
    const care = closestCare(context, place.id, services)
    const score = asset.condition * 0.65 + (care ? 14 : 0) - moveDistance * 0.18
      - commutes.reduce((sum, distance) => sum + distance, 0) * 0.045
    return [{ place: place.id, score }]
  }).sort((a, b) => b.score - a.score)
  return proposed[0]?.place ?? null
}

export function settleFamilyGrants(context, services) {
  const { state, lookup } = context
  if (!state.urban.populationPolicy.recovery || familyFundAvailable(state) < 0.25) return
  const paid = new Set()
  const household = guardian => [guardian.id, guardian.partnerId].filter(Boolean).sort().join(':')
  const support = (guardian, dependent, cap, kind, service) => {
    const id = household(guardian)
    const savings = guardian.career.savings + (lookup(guardian.partnerId)?.career.savings ?? 0)
    if (paid.has(id) || savings >= 62) return
    if (payFamilySupport(state, guardian, Math.min(cap, (62 - savings) * 0.075), kind, dependent, service)) paid.add(id)
  }
  for (const parent of state.residents) if (parent.pregnancy) {
    support(parent, parent, 1.85, '孕产家庭补助', 'townhall')
  }
  for (const child of state.residents.filter(person => person.age < 6).sort((a, b) => a.age - b.age)) {
    const guardian = guardiansOf(child, lookup)[0]
    if (!guardian) continue
    const enrolled = services.find(site => site.place === child.work)
    if (child.age < 3) support(guardian, child, 2.2, '婴幼儿照护补助')
    else if (enrolled) support(guardian, child, 1.7, '托育家庭补助', enrolled.place)
    else support(guardian, child, 1.1, '幼儿养育补助')
  }
}
