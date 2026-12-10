import { DAY_MINUTES as DAY, RETIREMENT_AGE } from './demographic-rates.js'
import { canTeach, guardiansOf, schoolTeacherAvailable } from './family-care.js'
import { rolesAt, staffingFloor, continuityRoles, continuityStaff } from './occupations.js'
import { householdAllowance, hiringFunds, preserveWageClaims, settleFormerWages } from './town-finance.js'
import { executeOffense, offenseOptions, reviewOffenses } from './civic-offenses.js'
import { developmentTuning, seededUnit } from './resident-development.js'
import { searchResident } from './resident-search.js'
import { places } from './world-data.js'
import { harborId } from './port-data.js'
import { foodRecoveryStaff } from './food-chain.js'

const hiringDesk = 'townhall'
const campus = 'south_school'
const facilities = Object.values(places).filter(place => place.jobs && rolesAt(place)?.length)
const supplyStaff = { ...continuityStaff, feed_mill: 2, greenhouse_north: 2, orchard_west: 2,
  poultry_south: 2, pig_farm: 2, dairy_south: 2, fishery_river: 2, forestry_west: 2, quarry_west: 2, machine_works: 3,
  materials_plant: 2, pharma_plant: 2, medical_factory: 2, hospital: 5, market: 2, market_west: 2, market_north: 2, market_south: 2,
  nursery_west: 2, nursery_east: 2, nursery_south: 2, fire_station: 2,
  flax_farm: 1, wool_ranch: 1, spinning_mill: 2, weaving_mill: 2, garment_factory: 2,
  tech_factory: 2, device_plant: 1, vehicle_factory: 1, transit_depot: 2, waste_sort: 2, landfill_east: 1 }
const driverStaff = { freight_hub: 4, medical_store: 2, food_depot: 3, coldstore_south: 2 }
const dayOf = time => Math.floor(time / DAY)
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n))
const openApplication = row => row.status === 'submitted' || row.status === 'offered' || row.status === 'accepted'
const holdsSeat = row => row.status === 'offered' || row.status === 'accepted'
const hasJob = person => Boolean(person.work && (person.kind === 'worker' || person.kind === 'owner'))
const canSeek = person => person.age >= 18 && person.age < RETIREMENT_AGE && ['adult', 'worker', 'student', 'owner'].includes(person.kind)
const dateAfter = (time, days) => (dayOf(time) + days) * DAY
const success = detail => ({ ok: true, detail })
const failed = detail => ({ ok: false, detail })

export const laborRules = Object.freeze({
  applicationLimit: 3,
  applicationDays: 18,
  reviewDays: 2,
  offerDays: 7,
  trialDays: 14,
  trialRequiredDays: 6,
  trainingMinutes: 70,
  publicReviewSlots: 4,
})

export const qualificationNames = {
  clinical: '医疗照护实训', teaching: '教学与托育实训', driving: '运输实训', utility: '水电与维修实训',
  production: '生产与质检实训', civic: '公共服务实训', commerce: '商贸与服务实训',
}

export function qualificationFor(place, role) {
  const p = places[place]
  if (['health', 'pharmacy', 'diagnostics', 'rescue', 'care'].includes(p.service) && /医[师生]|护士|药师|急救|治疗师|检验技师/.test(role)) {
    return { field: 'clinical', hours: /医[师生]/.test(role) ? 80 : 32, trial: false }
  }
  if (['school', 'nursery'].includes(p.service) && /教师|教学助理|照护师|托育助理/.test(role)) {
    return { field: 'teaching', hours: role === '托育助理' ? 16 : 28, trial: false }
  }
  if (/货运司机|木材采运工/.test(role)) return { field: 'driving', hours: 18, trial: false }
  if (p.service === 'repair' && /修缮工|木工/.test(role)) return { field: 'utility', hours: 18, trial: false }
  if (/变电值班员|电气技工|管网技工|水务值班员/.test(role)) return { field: 'utility', hours: 32, trial: false }
  if (['repair', 'water', 'energy', 'telecom', 'transport'].includes(p.service)) return { field: 'utility', hours: 0, trial: true }
  if (['civic', 'school', 'nursery', 'library', 'park', 'care', 'order', 'rescue', 'health', 'pharmacy', 'diagnostics'].includes(p.service)) {
    return { field: 'civic', hours: /规划员|巡查员|消防救援员/.test(role) ? 24 : 0, trial: !/规划员|巡查员|消防救援员/.test(role) }
  }
  const commercial = ['meal', 'market'].includes(p.service)
  return { field: commercial ? 'commerce' : 'production', hours: 0, trial: true }
}

export function createLabor() {
  return { applications: {}, events: [], totals: {}, next: 0, revision: 0 }
}

export function initCareer(person) {
  const career = person.career
  if (!career.skills) {
    career.skills = {}
    if (hasJob(person)) {
      const qualification = qualificationFor(person.work, person.role)
      career.skills[qualification.field] = Math.max(qualification.hours, 12) + Math.min(80, (career.days ?? 0) * 0.4)
    }
  }
  career.applications ??= []
  career.history ??= []
  career.tenureDays ??= career.days
}

export function recognizeWork(person, time, newDay = true) {
  initCareer(person)
  if (!hasJob(person)) return
  const { career } = person
  const { field } = qualificationFor(person.work, person.role)
  career.skills[field] = Math.min(220, (career.skills[field] ?? 0) + Math.min(person.workAttendance, 390) / 420)
  const contract = career.contract
  if (!contract) return
  contract.firstWorkedAt ??= time
  if (contract.mode === 'trial' && newDay) {
    contract.worked++
    const actualShift = clamp(person.workAttendance / 220)
    const fit = profileFit(person, qualificationFor(person.work, person.role)).fit
    contract.assessment = (contract.assessment ?? 0) + 0.62 * actualShift + 0.38 * fit
  }
}

function entry(context, person, type, detail, attributes = {}) {
  const { state, milestone } = context
  const market = state.urban.labor
  const item = { id: ++market.next, time: state.time, residentId: person.id, name: person.name, type, detail, ...attributes }
  market.events.unshift(item)
  if (market.events.length > 180) market.events.pop()
  market.totals[type] = (market.totals[type] ?? 0) + 1
  market.revision++
  person.career.history.unshift(item)
  if (person.career.history.length > 18) person.career.history.pop()
  if (['入职', '转岗', '离职', '暂停进修', '试岗到期', '留家支持', '职业资格', '转为正式岗位'].includes(type)) milestone(person, type, detail)
  return item
}

function staffIndex(state) {
  const index = new Map(facilities.map(place => [place.id, { count: 0, held: 0, retiring: 0, roles: {}, retiringRoles: {} }]))
  const trainingSites = { clinical: new Set(), teaching: new Set() }
  for (const person of state.residents) {
    if (!hasJob(person) || person.age >= RETIREMENT_AGE) continue
    const row = index.get(person.work)
    if (!row) continue
    row.count++
    if (person.age === RETIREMENT_AGE - 1) {
      row.retiring++
      row.retiringRoles[person.role] = (row.retiringRoles[person.role] ?? 0) + 1
    }
    row.roles[person.role] = (row.roles[person.role] ?? 0) + 1
    const field = qualificationFor(person.work, person.role).field
    if (trainingSites[field] && canLeadCareerTraining(person, { destination: person.work, supervisedField: field })) trainingSites[field].add(person.work)
  }
  for (const item of Object.values(state.urban.labor.applications)) {
    if (!holdsSeat(item) || item.incumbent || item.status === 'offered' && item.expires <= state.time) continue
    const row = index.get(item.place)
    if (!row) continue
    row.held++
    row.roles[item.role] = (row.roles[item.role] ?? 0) + 1
  }
  index.trainingSites = trainingSites
  return index
}

function roleLimit(place, role) {
  const roles = rolesAt(place)
  return Math.max(1, Math.ceil(place.jobs * roles.filter(name => name === role).length / roles.length))
}

const staffingNeed = (state, place) => (supplyStaff[place] ?? 0) + foodRecoveryStaff(state, place)

function priorityOf(state, place, staff, role) {
  if (place === harborId && /海关|装卸/.test(role) && !(staff.roles[role] ?? 0)) return 1.7
  const roleMinimum = continuityRoles[place]?.[role] ?? 0
  const staffedRole = staff.roles[role] ?? 0
  if (staffedRole < roleMinimum) return 1.95 + 0.35 * (1 - staffedRole / roleMinimum)
    + (role === '托育助理' && !staff.count ? 0.38 : 0)
  if (staffedRole - (staff.retiringRoles?.[role] ?? 0) < roleMinimum) return 1.72
  const drivers = driverStaff[place] ?? 0
  if (drivers && /货运司机/.test(role)) {
    if (staffedRole < drivers) return 2 + 0.36 * (1 - staffedRole / drivers)
    if (staffedRole - (staff.retiringRoles?.[role] ?? 0) < drivers) return 1.82
  }
  const floor = staffingNeed(state, place)
  if (staff.count + staff.held < floor) return (foodRecoveryStaff(state, place) ? 2.05 : 1.16) + 0.72 * (1 - (staff.count + staff.held) / floor)
  if (staff.count + staff.held - staff.retiring < floor) return 0.95
  return staff.count < (staffingFloor[place] ?? 0) ? 0.45 : 0
}

function canReserve(state, item, index) {
  const place = places[item.place]
  const staff = index.get(item.place)
  if (!state.urban.assets[item.place]?.active || !staff || !rolesAt(place).includes(item.role)) return false
  if (item.incumbent) return hiringFunds(state, item.place)
  const heldByApplicant = holdsSeat(item) ? 1 : 0
  return staff.count + staff.held - heldByApplicant < place.jobs
    && (staff.roles[item.role] ?? 0) - heldByApplicant < roleLimit(place, item.role)
    && hiringFunds(state, item.place, Math.max(0, staff.held - heldByApplicant))
}

export function marketPostings(state, index = staffIndex(state)) {
  const postings = []
  for (const place of facilities) {
    const staff = index.get(place.id)
    const seats = Math.max(0, place.jobs - staff.count - staff.held)
    if (!state.urban.assets[place.id]?.active || !seats || !hiringFunds(state, place.id, staff.held)) continue
    for (const role of new Set(rolesAt(place))) {
      const openings = Math.min(seats, roleLimit(place, role) - (staff.roles[role] ?? 0))
      if (openings < 1) continue
      postings.push({ place: place.id, role, openings, unitSeats: seats, priority: priorityOf(state, place.id, staff, role),
        retiring: staff.retiring, ...qualificationFor(place.id, role) })
    }
  }
  return postings
}

export function shareForHousing(state, person, lookup) {
  const parents = [...person.parents, person.partnerId].map(lookup)
  return parents.find(adult => adult && adult.home === person.home && adult.age >= 18 && adult !== person
    && adult.career.savings >= 5 && (adult.relationships[person.id] ?? 25) >= 30) ?? null
}

function dayApplications(state, person) {
  return (person.career.applications ?? []).map(id => state.urban.labor.applications[id]).filter(Boolean)
}

function profileFit(person, job) {
  const hours = person.career.skills?.[job.field] ?? 0
  const minimum = job.hours
  const educated = clamp(person.education / 100)
  const health = clamp((person.needs.health - 36) / 64)
  const practice = clamp(hours / Math.max(minimum, 34))
  const reliability = clamp(1 - (person.career.offenseRecord ?? 0) * 0.09 - person.setback * 0.005)
  const fit = 0.21 * educated + 0.23 * health + 0.29 * practice + 0.17 * reliability + 0.10 * person.traits.ambition
  return { hours, minimum, eligible: hours >= minimum && person.needs.health >= 36, fit }
}

const ids = { apply: 'career-application', accept: 'career-accept', decline: 'career-decline', consider: 'career-consider', resign: 'career-resign',
  stay: 'career-stay', train: 'career-training', pause: 'career-pause', support: 'career-home-support', assist: 'career-care',
  startBusiness: 'career-business', study: 'career-study', selfStudy: 'career-self-study', withdraw: 'career-study-withdrawal', offense: 'career-offense',
  restitution: 'career-restitution', retire: 'career-retire', renew: 'career-accept', changeShift: 'career-shift', volunteer: 'career-volunteer' }

const driverSuccession = job => driverStaff[job.place] && /货运司机/.test(job.role) && job.priority >= 1.8
const supervisedSuccession = job => Boolean(continuityRoles[job.place]?.[job.role]) && job.priority >= 1.7
  && (job.field === 'clinical' || job.field === 'teaching')

export function canLeadCareerTraining(person, option) {
  if (option.supervisedField) {
    if (person.work !== option.destination || !hasJob(person) || person.age >= RETIREMENT_AGE || person.needs.health < 38) return false
    if (option.supervisedField === 'teaching') return canTeach(person)
    return qualificationFor(person.work, person.role).field === option.supervisedField
      && (person.career.skills?.[option.supervisedField] ?? 0) >= 40
  }
  if (!option.driverPlacement) return canTeach(person)
  return person.age < RETIREMENT_AGE && person.work === option.destination && /货运司机/.test(person.role)
    && (person.career.skills?.driving ?? 0) >= 18 && (person.career.days ?? 0) >= 90 && person.needs.health >= 38
}

function drivingWorkshop(context, person, place) {
  const locations = [person.work, place, ...Object.keys(driverStaff)].filter(id => driverStaff[id])
  return locations.find(destination => context.routeDistance(person.home, destination) <= (person.car ? 310 : 240)
    && context.state.residents.some(trainer => trainer.id !== person.id && canLeadCareerTraining(trainer, { destination, driverPlacement: place })))
}

function offer(type, person, label, score, details = {}) {
  return { id: `career:${type}${details.suffix ? `:${details.suffix}` : ''}`, label, nodeId: ids[type], kind: 'career',
    type, score, destination: person.home, duration: 12, effects: {}, ...details }
}

function candidateForJob(person, posting, type, commute, leavingCost) {
  const match = profileFit(person, posting)
  const title = `${places[posting.place].name}的${posting.role}`
  const trial = type === 'trial'
  const security = Math.min(1, person.career.savings / 12)
  const noJob = !hasJob(person)
  const wageNeed = noJob ? (1 - security) * 16 + 8 : (1 - security) * 5
  const preferred = person.development?.intent === 'employment' || person.career.focus === 'employment'
  const fitReward = 15 * match.fit + 21 * posting.priority + (preferred ? 5 : 0)
    + (person.career.focus === 'exploration' && trial ? 8 : 0)
    + (driverSuccession(posting) ? person.work === posting.place ? 28 : 11 : 0)
    + (supervisedSuccession(posting) ? 12 : 0)
  const shared = `空缺 ${posting.openings} · ${qualificationNames[posting.field]} ${match.hours.toFixed(1)}／${match.minimum} 小时`
    + (posting.retiring ? ` · ${posting.retiring} 位职员进入退休交接年` : '')
  const transitionCost = person.work === posting.place ? leavingCost * 0.35 : leavingCost
  return offer('apply', person, trial ? `申请试岗 · ${title}` : `投递 · ${title}`,
    wageNeed + fitReward - commute * 0.046 - transitionCost - (trial ? 4 : 0), {
      suffix: `${posting.place}:${posting.role}:${type}`, place: posting.place, role: posting.role, mode: type, choiceGroup: 'career-applications',
      destination: hiringDesk, duration: 20, source: shared, match, priority: posting.priority, commute, field: posting.field,
      odds: match.eligible ? clamp(0.22 + match.fit * 0.73 + posting.priority * 0.12 + (trial ? 0.09 : 0), 0.08, 0.98) : 0,
    })
}

export function careerOptions(context, person, postings, index, condensed = false) {
  const { state, lookup, routeDistance } = context
  if (!canSeek(person)) return []
  const career = person.career
  const time = state.time
  if (career.change || career.eligibleAt > state.time) return []
  const active = dayApplications(state, person).filter(openApplication)
  const previous = dayApplications(state, person).filter(row => !openApplication(row))
  const options = []
  const safety = state.urban.economy.security[places[person.home].district]
  const patrolled = safety?.last?.time >= time - 2 * DAY
  const worker = hasJob(person)
  const enrolled = person.kind === 'student'
  const shortCash = Math.max(0, 14 - career.savings)
  const pressure = person.mood.stress
  const currentStaff = index.get(person.work)
  const driver = /货运司机/.test(person.role) && (currentStaff?.roles[person.role] ?? Infinity) <= (driverStaff[person.work] ?? 0)
  const trade = (currentStaff?.roles[person.role] ?? Infinity) <= (continuityRoles[person.work]?.[person.role] ?? 0)
  const critical = currentStaff && (driver || trade || currentStaff.count <= staffingNeed(state, person.work)) ? 22 : 0
  const former = dayApplications(state, person).find(row => row.status === 'started' && row.place === person.work)
  const paidDays = career.tenureDays ?? 0
  const leavingCost = worker ? 18 + critical + (paidDays < 70 ? 16 : 0) - Math.max(0, pressure - 52) * 0.38
    - Math.min(22, (state.urban.finance.ledger.wagesDue[person.id] ?? 0) * 0.9) : enrolled ? 11 : 0

  for (const item of active) {
    if (item.status !== 'offered' || item.expires <= time) continue
    const match = profileFit(person, qualificationFor(item.place, item.role))
    const title = `${places[item.place].name} · ${item.role}`
    const deadline = Math.max(0, 4 - (item.expires - time) / DAY) * 2.1
    const transitionCost = person.work === item.place ? leavingCost * 0.35 : leavingCost
    const payout = (item.incumbent ? 47 : worker ? 15 : 34) + (worker ? shortCash * 0.14 : shortCash * 0.95) + item.fit * 14
      + item.priority * 14 - item.commute * 0.044 - transitionCost + deadline
      + (driverSuccession(item) && person.work === item.place ? 18 : 0)
      + (supervisedSuccession({ ...item, field: qualificationFor(item.place, item.role).field }) ? 15 : 0)
    const reply = { applicationId: item.id, suffix: item.id, expires: item.expires, source: `${item.reviewerName}已发出录用，有效期内预留一席`,
      trigger: { type: 'employment-offer', time: item.reviewedAt, actorId: item.reviewerId, actorName: item.reviewerName,
        actorAction: `审核并发出${title}的录用`, place: item.place } }
    options.push(
      offer(item.incumbent ? 'renew' : 'accept', person, item.incumbent ? `签正式合同 · ${title}` : `接受录用 · ${title}`, payout,
        { ...reply, match, duration: 18 }),
      offer('decline', person, `拒绝录用 · ${title}`, (worker ? 20 : 2) + leavingCost * 0.27 + item.commute * 0.044 - item.fit * 9, reply),
      offer('consider', person, `保留录用，之后再答复 · ${title}`, 6 + person.traits.caution * 5, reply),
    )
  }

  const lastRecruiting = career.lastApplicationAt ?? -Infinity
  const interval = (worker ? 5 : 2) * DAY
  if (active.length < laborRules.applicationLimit && time >= lastRecruiting + interval) {
    const viable = []
    const blockedFields = new Map()
    const commutes = new Map()
    const limit = person.car ? 310 : 240
    for (const job of postings) {
      if (job.place === person.work && job.role === person.role || active.some(row => row.place === job.place && row.role === job.role)
        || previous.some(row => row.place === job.place && row.role === job.role && row.closedAt >= time - 5 * DAY)) continue
      if (!commutes.has(job.place)) commutes.set(job.place, context.employmentCommute?.(person, job.place) ?? routeDistance(person.home, job.place))
      const commute = commutes.get(job.place)
      if (commute > limit && !(job.priority >= 1 && commute <= 350)) continue
      const regular = candidateForJob(person, job, 'regular', commute, leavingCost)
      if (!regular.match.eligible) {
        if (job.hours && regular.match.hours < job.hours) {
          const old = blockedFields.get(job.field)
          const trainingValue = option => option.score + (supervisedSuccession(option) ? 21 : 0)
          if (!old || trainingValue(regular) > trainingValue(old)) blockedFields.set(job.field, regular)
        }
        continue
      }
      viable.push(regular)
      if (job.trial && (!worker || person.career.focus === 'exploration')) {
        viable.push(candidateForJob(person, job, 'trial', commute, leavingCost))
      }
    }
    viable.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    // Keep separate destinations and occupations in the evaluated neighborhood, including some less attractive alternatives.
    const types = new Set()
    const shortlist = new Set()
    const limitAtRoot = condensed ? 12 : 18
    for (const item of viable) {
      const key = `${item.place}:${item.mode}`
      if (types.has(key)) continue
      types.add(key)
      shortlist.add(item)
      if (types.size >= 8) break
    }
    for (const item of viable) {
      if (shortlist.size >= limitAtRoot) break
      shortlist.add(item)
    }
    options.push(...shortlist)
    if (time >= (career.lastTrainingAt ?? -Infinity) + DAY) {
      for (const [field, target] of [...blockedFields.entries()].sort(([, a], [, b]) => b.score - a.score).slice(0, 3)) {
        const workshop = driverSuccession(target) ? drivingWorkshop(context, person, target.place) : null
        const supervised = supervisedSuccession(target)
        const practicum = supervised ? [...index.trainingSites[field]].map(id => [id, routeDistance(person.home, id)])
          .filter(([, distance]) => distance <= limit).sort((a, b) => a[1] - b[1])[0]?.[0] : null
        const destination = workshop ?? practicum ?? campus
        if (!Number.isFinite(routeDistance(person.home, destination))) continue
        const succession = workshop ? (person.work === target.place ? 54 : 19) : supervised ? (critical ? 23 : 46) : 0
        const boost = (worker ? 6 : 14) + (career.focus === 'training' ? 9 : 0)
        const label = workshop ? `参加${places[workshop].name}的司机接班实训`
          : supervised ? `在${places[destination].name}参加${target.role}接班课程` : `在职业工坊参加${qualificationNames[field]}`
        options.push(offer('train', person, label, boost + target.priority * 13 - leavingCost * 0.35 + succession,
          { suffix: field, field, duration: supervised ? 105 : laborRules.trainingMinutes, destination, effects: { fulfillment: 7, energy: -4 },
            driverPlacement: workshop ? target.place : null, supervisedField: practicum ? field : null, continuityTraining: supervised,
            source: `为${places[target.place].name}的${target.role}准备 · 目标 ${target.match.minimum} 小时`, targetHours: target.match.minimum }))
      }
    }
  }
  if (worker) {
    const waitingTrial = career.contract?.mode === 'trial' && career.contract.endsAt - time < 7 * DAY
    options.push(offer('stay', person, waitingTrial ? '继续当前试岗，等期满再安排' : '保留现职，按原班次安排',
      (waitingTrial ? 16 : 32) + critical * 0.62 + shortCash * 0.44 + paidDays * 0.008));
    const raised = Math.max(0, pressure - 44) * 0.44 + (career.savings >= 28 ? 8 : 0)
    options.push(offer('resign', person, `向${places[person.work].name}提交辞职`, -15 + raised - leavingCost - shortCash * 0.65,
      { duration: 15, source: former ? '先结算原岗位的已出工工时，办理离岗' : '按用工规则结算已出工工时' }))
    if (person.age >= 55) options.push(offer('retire', person, '申请提前退休，结束固定班次', 2 + raised - critical, { duration: 16 }))
    if (!career.contract || career.contract.mode !== 'trial') {
      if (time >= (career.lastFlexibleAt ?? 0) + 21 * DAY) {
        const shift = career.flexible ? '申请恢复常规班次' : '申请将当前岗位改为弹性班次'
        options.push(offer('changeShift', person, shift, 3 + Math.max(0, pressure - 38) * 0.32 - critical - shortCash * 0.45,
          { destination: hiringDesk, duration: 15 }))
      }
    }
  }
  if (enrolled) {
    options.push(offer('stay', person, '继续当前进修安排', 22 + person.traits.ambition * 12));
    options.push(offer('withdraw', person, '提交暂停进修申请', -14 + pressure * 0.21 + shortCash * 0.36, { duration: 15 }))
  }
  if (!worker && !enrolled && time >= (career.lastPlanAt ?? 0) + 2 * DAY) {
    options.push(offer('pause', person, '暂时留在家里，晚些再找工作', 4 + pressure * 0.23 - shortCash * 0.40,
      { effects: { energy: 9 }, source: '暂停一段时间，可在之后继续求职' }))
    const sponsor = shareForHousing(state, person, lookup)
    if (sponsor) options.push(offer('support', person, `和${sponsor.name}商量暂住家中并接受生活支持`,
      9 + pressure * 0.14 - person.traits.ambition * 5 + (career.focus === 'homeSupport' ? 8 : 0),
      { sponsor: sponsor.id, source: '同住家人有余款，实际给付需家人同意' }))
    const recipient = person.children.map(lookup).find(child => child?.age < 12 && child.home === person.home)
    if (recipient) options.push(offer('assist', person, `把一段时间留给家里的${recipient.name}`, 12 + person.traits.family * 17,
      { recipient: recipient.id, effects: { social: 8, fulfillment: 6 }, duration: 24 }))
    if (person.age <= 28 && !person.development.program?.completedAt && Number.isFinite(routeDistance(person.home, campus))) {
      options.push(offer('study', person, '申请回到南桥职业工坊进修', 14 + person.traits.ambition * 12 - shortCash * 0.65,
        { destination: campus, duration: 20 }))
    }
    options.push(offer('volunteer', person, '到图书馆协助社区服务', 6 + person.traits.sociability * 10 - shortCash * 0.46,
      { destination: 'library_west', effects: { fulfillment: 9, social: 7 }, duration: 30 }))
    options.push(offer('selfStudy', person, '去图书馆自主学习，整理实践笔记', 5 + person.traits.ambition * 12
      + (career.focus === 'selfStudy' ? 12 : 0), { destination: 'library_west', effects: { fulfillment: 9 }, duration: 36 }))
  }
  if (career.savings >= 150 && facilities.some(site => site.privateLot && !state.urban.assets[site.id].active && !state.urban.finance.ledger.enterprises?.[site.id])
    && time >= (career.lastBusinessAt ?? 0) + 30 * DAY) {
    options.push(offer('startBusiness', person, '到镇政厅申请自筹资金开店', 6 + person.traits.ambition * 19 - leavingCost * 0.3,
      { destination: hiringDesk, duration: 25, source: '需要地块、积蓄及实际施工，完成前维持原安排' }))
  }
  if (time >= (career.lastPlanAt ?? 0) + DAY) {
    for (const choice of offenseOptions(state, person)) {
      const riskScore = -36 + pressure * 0.13 + shortCash * 0.35 + person.needs.hunger * 0.035
        - person.traits.caution * 15 - (patrolled ? 9 : 0) - (career.offenseRecord ?? 0) * 4
      options.push(offer(choice.type, person, choice.label, choice.type === 'offense' ? riskScore : 16 + pressure * 0.18, {
        ...choice, source: choice.type === 'offense' ? '可能造成财物损失、返还义务及治安处分' : '存在待核查的财物损失记录',
      }))
    }
  }
  return options
}

function close(application, status, time) {
  application.status = status
  application.closedAt = time
}

function trialPassed(person) {
  const contract = person.career.contract
  return contract?.mode === 'trial' && contract.worked >= laborRules.trialRequiredDays
    && contract.assessment / contract.worked >= 0.63
}

function submit(context, person, option, incumbent = false) {
  const { state } = context
  const place = places[option.place]
  if (!place || !rolesAt(place)?.includes(option.role) || !['regular', 'trial'].includes(option.mode)
    || option.mode === 'trial' && !qualificationFor(option.place, option.role).trial) return failed('岗位或合同类型无效。')
  const active = dayApplications(state, person).filter(openApplication)
  if (active.length >= laborRules.applicationLimit || active.some(row => row.place === option.place && row.role === option.role)) {
    return failed('已有同一岗位的申请，或同时办理的申请已达上限。')
  }
  const item = { id: `application-${++state.urban.labor.next}`, residentId: person.id, place: option.place, role: option.role,
    mode: option.mode, time: state.time, readyAt: dateAfter(state.time, incumbent ? 1 : laborRules.reviewDays),
    expires: dateAfter(state.time, laborRules.applicationDays), status: 'submitted', commute: option.commute, incumbent }
  if (!canReserve(state, item, staffIndex(state))) return failed('这个岗位已满、撤销或预算不足。')
  state.urban.labor.applications[item.id] = item
  person.career.applications.push(item.id)
  if (!incumbent) person.career.lastApplicationAt = state.time
  const detail = `${places[item.place].name}收到${item.role}${incumbent ? '的续签申请' : item.mode === 'trial' ? '的带薪试岗申请' : '的求职申请'}。`
  entry(context, person, '申请', detail, { place: item.place, applicationId: item.id })
  return success(detail)
}

function replyToOffer(context, person, option) {
  const { state } = context
  const item = state.urban.labor.applications[option.applicationId]
  if (!item || item.residentId !== person.id || item.status !== 'offered' || item.expires <= state.time) return failed('该录用已经失效。')
  if (option.type === 'consider') {
    person.career.nextReviewAt = Math.min(item.expires, dateAfter(state.time, 1))
    return success('仍保留录用，期限内可以再次评估。')
  }
  if (option.type === 'decline') {
    close(item, 'declined', state.time)
    const detail = `拒绝${places[item.place].name}的录用，岗位回到招聘名额。`
    entry(context, person, '拒绝录用', detail, { place: item.place, applicationId: item.id })
    return success(detail)
  }
  if (person.career.change || !canReserve(state, item, staffIndex(state)) || !profileFit(person, qualificationFor(item.place, item.role)).eligible) {
    close(item, 'cancelled', state.time)
    entry(context, person, '录用失效', '签约时已经无法满足岗位、资格或预算条件。', { place: item.place, applicationId: item.id })
    return failed('签约时已经无法满足岗位、资格或预算条件。')
  }
  item.status = 'accepted'
  item.acceptedAt = state.time
  for (const other of dayApplications(state, person).filter(openApplication)) {
    if (other !== item) close(other, 'withdrawn', state.time)
  }
  person.career.change = { type: 'hire', applicationId: item.id, startAt: dateAfter(state.time, hasJob(person) && !item.incumbent ? 2 : 1) }
  const detail = `已接受${places[item.place].name}的${item.role}录用，等待约定日期到岗。`
  entry(context, person, '接受录用', detail, { place: item.place, applicationId: item.id })
  return success(detail)
}

function careerDestinationAvailable(context, person, { destination }, day) {
  return context.careerSiteOpen(destination, day * DAY + 780)
    && context.routeDistance(person.home, destination) <= (person.car ? 310 : 240)
}

// A prospective short lesson needs a trainable vacancy and an instructor, not an enrollment seat.
export function trainingAvailable(context, person) {
  if (!canSeek(person)) return false
  const { state } = context
  const day = dayOf(state.time)
  const index = staffIndex(state)
  // A commute estimate can lazily initialize a vehicle; keep this query read-only.
  const learner = person.car && !person.electricCar ? { ...person } : person
  return careerOptions(context, learner, marketPostings(state, index), index, true).some(option => option.type === 'train'
    && canReviewCareer(person, state.time, option) && careerDestinationAvailable(context, person, option, day)
    && state.residents.some(mentor => mentor !== person && mentor.work === option.destination && hasJob(mentor)
      && mentor.age < RETIREMENT_AGE && mentor.needs.health >= 38 && !(mentor.medicalLeaveDay > day) && canLeadCareerTraining(mentor, option)))
}

export function vocationalAvailable(context, person) {
  const { state, routeDistance, careerSiteOpen } = context
  const day = dayOf(state.time)
  const asset = state.urban.assets[campus]
  const students = state.residents.filter(other => other.work === campus && other.kind === 'student')
  return asset.active && careerSiteOpen(campus, day * DAY + 720)
    && students.length < asset.capacity && students.filter(other => other.age >= 18).length < 12
    && Number.isFinite(routeDistance(person.home, campus))
    && state.residents.some(other => other.work === campus && schoolTeacherAvailable(context, other, day))
}

export function beginVocational(context, person) {
  if (!vocationalAvailable(context, person) || hasJob(person)) return false
  Object.assign(person, { work: campus, kind: 'student', role: '高等职业学员' })
  person.development.program = { place: campus, startedAt: context.state.time, creditDays: 0 }
  person.career.focus = 'furtherStudy'
  return true
}

export function scheduleBusinessOpening(context, person, place) {
  if (canSeek(person) && !person.career.change) person.career.change = { type: 'business', place, startAt: dateAfter(context.state.time, 1) }
}

function activeAt(roster, place, predicate = () => true) {
  return (roster.get(place) ?? []).filter(predicate)
}

function mentorMinutes(mentor, day, shifts) {
  const available = shifts ? (shifts.get(mentor.id) ?? 0) * 0.43 : 105
  const used = mentor.career.lastContinuityLesson?.day === day ? mentor.career.lastContinuityLesson.minutes : 0
  return Math.min(105, available) - used
}

function trainingMentor(roster, person, option, day, shifts) {
  return activeAt(roster, option.destination ?? campus, mentor => mentor !== person && canLeadCareerTraining(mentor, option)
    && (!option.driverPlacement || mentor.career.lastDrivingLessonDay !== day)
    && (!option.continuityTraining || mentorMinutes(mentor, day, shifts) >= 32))[0]
}

function requestFamilySupport(context, person, sponsorId) {
  const { state, lookup } = context
  const sponsor = shareForHousing(state, person, lookup)
  if (!sponsor || sponsor.id !== sponsorId) return failed('家人的住处、关系或可用资金发生变化。')
  const regard = sponsor.relationships[person.id] ?? 30
  const willing = clamp(0.16 + sponsor.traits.family * 0.54 + regard * 0.004 - sponsor.mood.stress * 0.002, 0.14, 0.95)
  if (seededUnit(sponsor.development.seed, `support:${person.id}:${dayOf(state.time)}`) >= willing) {
    person.career.lastPlanAt = state.time
    person.career.support = null
    const detail = `${sponsor.name}这次没有答应承担生活开支。`
    entry(context, person, '家人拒绝资助', detail)
    return failed(detail)
  }
  const paid = householdAllowance(state, sponsor, person, Math.min(1.35, 0.7 + sponsor.career.savings * 0.014))
  if (!paid) return failed('家人没有可以支付的余额。')
  const continuing = person.career.support?.by === sponsor.id
  person.career.support = { by: sponsor.id, nextAt: dateAfter(state.time, 7), total: (person.career.support?.total ?? 0) + paid }
  person.career.focus = 'homeSupport'
  person.career.lastPlanAt = state.time
  person.role = '留家生活'
  const detail = `${sponsor.name}同意提供生活支持，实付 ${paid.toFixed(2)} 镇币。`
  entry(context, person, continuing ? '家庭生活费到账' : '留家支持', detail)
  return success(detail)
}

export function executeCareerAction(context, person, option, roster, actualMinutes = option.duration, shifts) {
  const { state, lookup } = context
  const { career } = person
  if (!canSeek(person) || career.change) return failed('当前身份或已确认的安排发生变化。')
  if (option.type === 'apply') return submit(context, person, option)
  if (['accept', 'decline', 'consider', 'renew'].includes(option.type)) return replyToOffer(context, person, option)
  if (['offense', 'restitution'].includes(option.type)) {
    career.lastPlanAt = state.time
    return executeOffense(context, person, option, activeAt(roster, 'order_station'))
  }
  if (['resign', 'retire', 'withdraw', 'changeShift'].includes(option.type)) {
    if (option.type === 'withdraw' ? person.kind !== 'student' : !hasJob(person)) return failed('原有安排已经结束。')
    if (option.type === 'changeShift') {
      const staffing = staffIndex(state).get(person.work)
      const reviewer = availableReviewer(context, roster, person.work, person.id)
      career.lastFlexibleAt = state.time
      if (!reviewer || !career.flexible && staffing.count <= Math.max(1, staffingNeed(state, person.work))) {
        entry(context, person, '班次申请未批准', '当前轮班人数不足或缺少能审核的人员。', { place: person.work })
        return failed('当前轮班人数不足或缺少能审核的人员。')
      }
      career.change = { type: 'flexible', startAt: dateAfter(state.time, 1) }
      return success(`${reviewer.name}同意在下个班次启用${career.flexible ? '常规' : '弹性'}排班。`)
    }
    career.change = { type: option.type, from: person.work, startAt: dateAfter(state.time, option.type === 'resign' ? 2 : 1) }
    entry(context, person, '办理交接', '已递交申请，交接后按实际出勤结算。', { place: person.work })
    return success('已递交申请。交接前仍保留当前岗位或学籍。')
  }
  if (option.type === 'train') {
    const day = dayOf(state.time)
    const mentor = trainingMentor(roster, person, option, day, shifts)
    if (option.continuityTraining && mentor) {
      const used = mentor.career.lastContinuityLesson?.day === day ? mentor.career.lastContinuityLesson.minutes : 0
      actualMinutes = Math.min(actualMinutes, mentorMinutes(mentor, day, shifts))
      if (actualMinutes >= 32) mentor.career.lastContinuityLesson = { day, minutes: used + actualMinutes }
    }
    if (!mentor || actualMinutes < 32) return failed('未形成可核实的实训课时。')
    const field = option.field
    const before = career.skills[field] ?? 0
    career.skills[field] = Math.min(220, before + actualMinutes / 60)
    career.lastTrainingAt = state.time
    if (option.driverPlacement) {
      mentor.career.lastDrivingLessonDay = day
      career.nextReviewAt = dateAfter(state.time, career.skills[field] >= option.targetHours ? 2 : 5)
    }
    if (option.continuityTraining) career.nextReviewAt = dateAfter(state.time, career.skills[field] >= option.targetHours ? 1 : 3)
    const detail = `${mentor.name}带教 ${Math.round(actualMinutes)} 分钟，${qualificationNames[field]}累计 ${career.skills[field].toFixed(1)} 小时。`
    entry(context, person, before < option.targetHours && career.skills[field] >= option.targetHours ? '职业资格' : '实训', detail,
      { place: option.destination ?? campus, field, mentorId: mentor.id, minutes: actualMinutes })
    return success(detail)
  }
  if (option.type === 'support' && !hasJob(person) && person.kind !== 'student') return requestFamilySupport(context, person, option.sponsor)
  if (option.type === 'study' && activeAt(roster, campus, canTeach).length && beginVocational(context, person)) {
    context.milestone(person, '复学进修', '在南桥职业工坊重新建立学籍，后续按实际课时学习。')
    career.lastPlanAt = state.time
    return success('已获得进修学籍，须按实际课时完成课程。')
  }
  if (option.type === 'startBusiness') {
    career.lastBusinessAt = state.time
    return context.openBusiness(person) ? success('已经用个人积蓄提交建设项目，等待实际施工。') : failed('地块、预算或既有项目条件不符。')
  }
  if (option.type === 'assist') {
    const child = lookup(option.recipient)
    if (!child || !guardiansOf(child, lookup).includes(person) || !context.homeCare?.(person, child, state.time, actualMinutes)) {
      return failed('孩子当时不在家，或照护安排已经改变。')
    }
    career.focus = 'caregiver'
    career.lastPlanAt = state.time
    return success(`在家照护${child.name}约 ${Math.round(actualMinutes)} 分钟。`)
  }
  if (option.type === 'volunteer') {
    if (!activeAt(roster, option.destination).length) return failed('图书馆当时没有在岗接待人员。')
    career.focus = 'volunteer'
    career.lastPlanAt = state.time
    return success(`已记录 ${Math.round(actualMinutes)} 分钟社区志愿服务。`)
  }
  if (option.type === 'selfStudy') {
    person.education = Math.min(100, person.education + actualMinutes / 580)
    career.focus = 'selfStudy'
    career.lastPlanAt = state.time
    return success(`实际自学 ${Math.round(actualMinutes)} 分钟，计入学习记录。`)
  }
  if (option.type === 'stay') return success('保留当前合同或学籍。')
  if (option.type === 'pause') {
    career.focus = 'pause'
    career.lastPlanAt = state.time
    if (!career.support) person.role = '暂缓求职'
    return success('安排一段休息时间，之后可以继续投递。')
  }
  return failed('行动所需的人手或服务暂不可用。')
}

function employerDecision(person, reviewer, item, match, priority) {
  const probability = clamp(0.22 + match.fit * 0.73 + priority * 0.12 - (reviewer.traits.caution - 0.5) * 0.12
    + (item.mode === 'trial' ? 0.09 : 0), 0.08, 0.98)
  const options = [
    { id: 'make-offer', label: '发出录用', nodeId: 'career-accept', reward: 8 + 7 * Math.log(probability / (1 - probability)) },
    { id: 'continue-hiring', label: '继续招聘其他候选', nodeId: 'career-decline', reward: 8 },
  ]
  const initial = { step: 0 }
  const seed = reviewer.development.seed
  const key = `employer:${item.id}:${person.id}`
  let samples = 0
  const decision = searchResident({
    initial,
    actionsFor: model => model.step === 0 ? options : model.step === 1 ? [model.follow] : [],
    assess: (model, option) => ({ chance: 1, success: { reward: option.reward,
      projected: { step: model.step + 1, follow: option.id === 'make-offer'
        ? { id: 'onboarding', label: '核对确认并安排到岗', reward: match.fit * 3 - 1 }
        : { id: 'replacement', label: '单位继续等待合适人选', reward: 0.6 - priority * 0.5 } } } }),
    temperature: 7,
    random: () => seededUnit(seed, `${key}:roll:${samples++}`),
    choiceRandom: () => seededUnit(seed, `${key}:choice`),
    perturb: option => (seededUnit(seed, `${key}:${option.id}`) * 2 - 1) * developmentTuning.decisionNoise,
  })
  return { chosen: decision.action.id, probabilities: Object.fromEntries(decision.summary.options.map(row => [row.id, row.probability])) }
}

function availableReviewer(context, roster, place, applicantId, performed) {
  const canReview = other => other.id !== applicantId && context.lookup(other.id) === other && hasJob(other)
    && (performed?.get(other.id) ?? 0) < laborRules.publicReviewSlots
  return activeAt(roster, place).find(other => other.work === place && canReview(other))
    ?? activeAt(roster, hiringDesk).find(other => other.work === hiringDesk && canReview(other))
}

function reviewApplications(context, roster) {
  const { state, lookup } = context
  const records = Object.values(state.urban.labor.applications)
  for (const item of records) {
    if (!(item.status === 'submitted' || item.status === 'offered') || item.expires > state.time) continue
    close(item, 'expired', state.time)
    const person = lookup(item.residentId)
    if (person) entry(context, person, '申请到期', `${places[item.place].name}的${item.role}申请或录用到期。`, { place: item.place, applicationId: item.id })
  }
  const index = staffIndex(state)
  const pending = records.filter(row => row.status === 'submitted' && row.readyAt <= state.time).map(item => {
    const person = lookup(item.residentId)
    return { item, person, match: person && profileFit(person, qualificationFor(item.place, item.role)),
      priority: priorityOf(state, item.place, index.get(item.place), item.role) }
  }).sort((a, b) => (b.priority - a.priority) * 0.34 + (b.match?.fit ?? 0) - (a.match?.fit ?? 0) || a.item.time - b.item.time)
  const performed = new Map()
  for (const { item, person, match } of pending) {
    if (!person || !canSeek(person)) {
      close(item, 'withdrawn', state.time)
      continue
    }
    const reviewer = availableReviewer(context, roster, item.place, person.id, performed)
    if (!reviewer) continue
    performed.set(reviewer.id, (performed.get(reviewer.id) ?? 0) + 1)
    const priority = priorityOf(state, item.place, index.get(item.place), item.role)
    const available = canReserve(state, item, index)
    const currentTrial = person.work === item.place && trialPassed(person)
    const valid = match.eligible && available && (!item.incumbent || currentTrial)
    const review = valid ? employerDecision(person, reviewer, item, match, priority) : null
    Object.assign(item, { fit: match.fit, priority, reviewerId: reviewer.id, reviewerName: reviewer.name, reviewedAt: state.time, review })
    if (!valid || review.chosen !== 'make-offer') {
      close(item, 'rejected', state.time)
      const reason = !match.eligible ? '资格或健康条件未满足' : !available ? '岗位已经满员、撤销或预算不足'
        : item.incumbent && !currentTrial ? '本次试岗未达到转正条件' : '审核人比较后选择继续招聘其他候选'
      item.reason = reason
      entry(context, person, '未获录用', `${reviewer.name}审核 · ${reason}。`, { place: item.place, applicationId: item.id })
      continue
    }
    item.status = 'offered'
    item.expires = dateAfter(state.time, laborRules.offerDays)
    if (!item.incumbent) {
      const staff = index.get(item.place)
      staff.held++
      staff.roles[item.role] = (staff.roles[item.role] ?? 0) + 1
    }
    person.career.nextReviewAt = state.time
    entry(context, person, '获得录用', `${reviewer.name}为${places[item.place].name}发出${item.role}的录用，可接受或拒绝。`,
      { place: item.place, applicationId: item.id })
  }
}

function leaveJob(context, person, type, role) {
  const { state } = context
  preserveWageClaims(state, person)
  context.releaseEmployment?.(person)
  const old = person.work
  if (person.kind === 'student' && person.development.program && !person.development.program.completedAt) person.development.program.leftAt = state.time
  Object.assign(person, { work: null, kind: type === 'retire' ? 'retired' : 'adult', role })
  Object.assign(person.career, { contract: null, tenureDays: 0, level: 0, flexible: false, focus: type === 'retire' ? 'retired' : 'employment',
    change: null, reviewAfter: state.time, nextReviewAt: state.time })
  return old
}

export function enforceRetirement(context, person) {
  const { state } = context
  if (person.age < RETIREMENT_AGE || person.kind === 'retired' && !person.work && !person.career.change) return false
  for (const application of dayApplications(state, person).filter(openApplication)) close(application, 'withdrawn', state.time)
  const former = leaveJob(context, person, 'retire', '退休居民')
  person.career.retiredAt = state.time
  person.career.support = null
  person.hair = '#c4b9ae'
  const detail = former ? `满 ${RETIREMENT_AGE} 岁，从${places[former].name}离岗，释放用工名额。`
    : `满 ${RETIREMENT_AGE} 岁，开始退休生活。`
  entry(context, person, '到龄退休', detail, { place: former })
  context.milestone(person, '退休', detail)
  return true
}

function startContracts(context) {
  const { state } = context
  for (const person of state.residents) {
    const { career } = person
    if (person.age >= RETIREMENT_AGE) continue
    const change = career.change
    if (change && change.startAt <= state.time) {
      if (context.employmentBusy?.(person)) continue
      if (change.type === 'business') {
        const { place } = change
        career.change = null
        if (state.urban.assets[place]?.ownerId !== person.id || !state.urban.assets[place]?.active) continue
        leaveJob(context, person, 'business', '筹备自营商铺')
        Object.assign(person, { work: place, kind: 'owner', role: `${places[place].name}经营者` })
        career.focus = 'business'
        context.milestone(person, '开业', `开始经营${places[place].name}，并为邻里提供工作。`)
      } else if (change.type === 'flexible') {
        career.flexible = !career.flexible
        career.change = null
        entry(context, person, '调整班次', career.flexible ? '弹性排班已生效。' : '恢复常规排班。', { place: person.work })
      } else if (change.type === 'hire') {
        const item = state.urban.labor.applications[change.applicationId]
        if (!item || !canSeek(person) || item.status !== 'accepted' || !canReserve(state, item, staffIndex(state))
          || !profileFit(person, qualificationFor(item.place, item.role)).eligible) {
          if (item) close(item, 'cancelled', state.time)
          career.change = null
          entry(context, person, '录用失效', '生效前条件变化，已保留原有安排。', { place: item?.place })
          continue
        }
        const old = !item.incumbent && hasJob(person) ? person.work : null
        if (!item.incumbent) leaveJob(context, person, 'hire', '待业居民')
        Object.assign(person, { work: item.place, role: item.role, kind: 'worker' })
        career.change = null
        career.support = null
        career.contract = { mode: item.mode, place: item.place, role: item.role, startedAt: state.time, worked: 0,
          endsAt: item.mode === 'trial' ? dateAfter(state.time, laborRules.trialDays) : null, applicationId: item.id }
        career.reviewAfter = dateAfter(state.time, 21)
        career.nextReviewAt = dateAfter(state.time, 7)
        close(item, 'started', state.time)
        entry(context, person, item.incumbent ? '转为正式岗位' : old ? '转岗' : '入职',
          `${old && old !== item.place ? `离开${places[old].name}，` : ''}在${places[item.place].name}担任${item.role}${item.mode === 'trial' ? '，进入带薪试岗' : ''}。`,
          { place: item.place, applicationId: item.id })
      } else {
        const old = leaveJob(context, person, change.type, change.type === 'retire' ? '退休居民' : '待业居民')
        const pausedStudy = change.type === 'withdraw'
        entry(context, person, pausedStudy ? '暂停进修' : '离职',
          pausedStudy ? '已暂停进修并完成学籍交接。' : `已办理离岗${old ? ` · ${places[old].name}` : ''}。`, { place: old })
      }
    }
    const contract = career.contract
    if (contract?.mode !== 'trial' || !hasJob(person) || contract.place !== person.work) continue
    if (contract.endsAt <= state.time) {
      if (context.employmentBusy?.(person)) continue
      for (const item of dayApplications(state, person).filter(row => row.incumbent && openApplication(row))) close(item, 'expired', state.time)
      const old = leaveJob(context, person, 'expire', '试岗结束，重新安排')
      const reason = contract.renewalRequested ? '续签尚未生效' : '未达到实际出工和考核要求'
      entry(context, person, '试岗到期', `${places[old].name}的带薪试岗期满 · ${reason}。`, { place: old })
    } else if (!contract.renewalRequested && contract.endsAt - state.time <= 5 * DAY && trialPassed(person)) {
      contract.renewalRequested = submit(context, person, {
        place: person.work, role: person.role, commute: context.routeDistance(person.home, person.work), mode: 'regular',
      }, true).ok
    }
  }
}

function decisionContinuations(initial, option, succeeded) {
  if (!succeeded) return [offer('stay', initial.person, '继续寻找合适的安排', 4)]
  if (option.type === 'apply') {
    return [
      offer('accept', initial.person, '如果收到录用，权衡后签约', 8 + (initial.employed ? 4 : 9) + option.match.fit * 6 - option.commute * 0.04),
      offer('decline', initial.person, '如果条件不合适，保留原安排', (initial.employed ? 13 : 5) + option.commute * 0.024),
    ]
  }
  if (option.type === 'accept' || option.type === 'renew') {
    return [
      offer('stay', initial.person, '到岗后按实际工时领工资', 20),
      offer('train', initial.person, '适应岗位并积累工作技能', 10),
    ]
  }
  if (option.type === 'resign' || option.type === 'pause') {
    return [
      offer('train', initial.person, '利用空出的时间学习新技能', 8),
      offer('stay', initial.person, '减少开支，重新评估生活安排', initial.reserve > 20 ? 8 : -3),
    ]
  }
  if (option.type === 'offense') {
    return [
      offer('restitution', initial.person, '面对治安处理和返还义务', -16),
      offer('stay', initial.person, '回到合法收入与家庭安排', -6),
    ]
  }
  return [offer('stay', initial.person, '按新的安排观察一段时间', 4)]
}

function planCareer(context, person, options) {
  const initial = { depth: 0, person, reserve: person.career.savings, employed: hasJob(person) }
  const seed = person.development.seed
  const day = dayOf(context.state.time)
  let samples = 0
  const search = searchResident({
    initial,
    actionsFor: model => model.depth === 0 ? options : model.depth === 1 ? model.continuations : [],
    assess: (model, option) => {
      const chance = model.depth === 0 && option.type === 'apply' ? option.odds : 1
      const next = { depth: model.depth + 1 }
      return { chance, success: { reward: option.score, projected: model.depth ? next : { ...next, continuations: decisionContinuations(initial, option, true) } },
        failure: { reward: -7, projected: { ...next, continuations: decisionContinuations(initial, option, false) } } }
    },
    temperature: 8 + (1 - person.traits.caution) * 2,
    random: () => seededUnit(seed, `career-search:${day}:${samples++}`),
    choiceRandom: () => seededUnit(seed, `career-choice:${day}`),
    perturb: option => (seededUnit(seed, `career-noise:${day}:${option.id}`) * 2 - 1) * developmentTuning.decisionNoise,
  })
  person.career.lastDecision = { time: context.state.time, chosen: search.summary.chosen, count: search.summary.candidateCount,
    options: search.summary.options.map(({ label, probability, selected, visits }) => ({ label, probability, selected, visits })) }
  return search.action
}

function canReviewCareer(person, time, option) {
  return !hasJob(person) || (person.career.reviewAfter ?? 0) <= time
    || ['accept', 'decline', 'renew', 'consider', 'stay', 'resign', 'retire', 'restitution'].includes(option.type)
}

export function advanceLabor(context, roster, summarized, shifts) {
  const { state } = context
  startContracts(context)
  reviewApplications(context, roster)
  reviewOffenses(context, activeAt(roster, 'order_station'))
  const index = staffIndex(state)
  const postings = summarized ? marketPostings(state, index) : []
  const day = dayOf(state.time)
  for (const person of state.residents) {
    if (person.age < 18) continue
    if (day % 7 === 0) settleFormerWages(state, person)
    const { career } = person
    if (hasJob(person) && state.urban.finance.ledger.enterprises?.[person.work]?.status === 'exited') {
      const place = leaveJob(context, person, 'closure', '原经营场所停业')
      entry(context, person, '单位停业', `${places[place].name}停止营业，欠付工资继续保留为债权。`, { place })
    }
    if (career.support?.nextAt <= state.time && !hasJob(person) && person.kind === 'adult') {
      requestFamilySupport(context, person, career.support.by)
      if (career.support?.nextAt <= state.time) career.support = null
    }
    if (!summarized || !canSeek(person) || career.change || career.nextReviewAt > state.time) continue
    const period = hasJob(person) || person.kind === 'student' ? 22 : 3
    career.nextReviewAt = dateAfter(state.time, period + Math.floor(seededUnit(person.development.seed, `review-again:${day}`) * 4))
    const options = careerOptions(context, person, postings, index, true).filter(item => {
      if (!canReviewCareer(person, state.time, item)) return false
      if (item.type === 'train') return Boolean(trainingMentor(roster, person, item, day, shifts))
      if (item.type === 'study') return activeAt(roster, campus, canTeach).length > 0
      if (item.type === 'volunteer') return activeAt(roster, item.destination).length > 0
      return true
    }).filter(item => careerDestinationAvailable(context, person, item, day))
    if (!options.length) continue
    const chosen = planCareer(context, person, options)
    if (chosen) {
      const result = executeCareerAction(context, person, chosen, roster, chosen.duration, shifts)
      if (!result.ok && chosen.continuityTraining) career.nextReviewAt = dateAfter(state.time, 2)
    }
    const deadline = dayApplications(state, person).filter(item => item.status === 'offered').map(item => item.expires - DAY)
    if (deadline.length) career.nextReviewAt = Math.max(dateAfter(state.time, 1), Math.min(career.nextReviewAt, ...deadline))
  }
  if (day % 7 === 0) {
    const book = state.urban.labor
    for (const row of Object.values(book.applications)) {
      if (!openApplication(row) && row.closedAt < state.time - 90 * DAY) delete book.applications[row.id]
    }
    for (const person of state.residents) {
      if (person.career.applications?.length) person.career.applications = person.career.applications.filter(id => book.applications[id])
    }
  }
}

const adultPlanActions = { caregiver: 'assist', volunteer: 'volunteer', pause: 'pause', business: 'startBusiness' }
const adultPlanDays = 14
const adultPlanBonus = 8

export function createCareerPlanner(context) {
  let cached = { time: -1, revision: -1 }
  return person => {
    if (!canSeek(person)) return []
    const { state } = context
    const revision = state.urban.labor.revision
    if (cached.time !== state.time || cached.revision !== revision || cached.book !== state.urban.labor) {
      const index = staffIndex(state)
      cached = { time: state.time, revision, index, postings: marketPostings(state, index), book: state.urban.labor }
    }
    const options = careerOptions(context, person, cached.postings, cached.index)
      .filter(item => item.type !== 'stay' && canReviewCareer(person, state.time, item))
    const path = person.development?.path
    const elapsed = state.time - path?.time
    const type = path?.chosen === person.career.focus && elapsed >= 0 && elapsed < adultPlanDays * DAY
      ? adultPlanActions[path.chosen] : null
    if (!type) return options
    return options.map(item => item.type === type && state.urban.assets[item.destination]?.active
      && Number.isFinite(context.routeDistance(person.home, item.destination))
      ? { ...item, score: item.score + adultPlanBonus, source: [item.source, '近期的成年起步计划'].filter(Boolean).join(' · ') } : item)
  }
}
