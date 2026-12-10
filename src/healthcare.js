import { places } from './world-data.js'
import { DAY_MINUTES as DAY, YEAR_DAYS } from './demographic-rates.js'
import { healthIntentPrograms, healthSites, medicalPrograms, medicalStaffCan } from './care-data.js'
import { availableUtility, drawUtility } from './utility-network.js'
import { addMedicalWaste, industryStock, useGoods } from './urban-industry.js'
import { escortAge, guardiansOf } from './family-care.js'

const cutoff = 0.00001
const equipmentMinimum = 26
const deviceYears = 8
const deviceWorkload = 30000
const requiresOrder = new Set(['testing', 'pharmacy', 'specialist', 'inpatient'])
const referralServices = new Set([...requiresOrder, 'rehab', 'maternity', 'emergency'])
const referralTravelLimit = 240
const seriousIllness = (health, injury) => injury > 21 || health < 34
const illness = resident => seriousIllness(resident.needs.health, resident.exposure.injury)
export const minimumVisitMinutes = program => Math.min(8, medicalPrograms[program].duration * 0.47)

export function inpatientBeds(state, id) {
  const beds = healthSites[id]?.beds ?? 0
  return beds && beds + (state.urban.assets[id].level - 1) * 4
}

export function createHealthcare() {
  return { facilities: Object.fromEntries(Object.entries(healthSites).map(([id, site]) => [id, {
    equipment: site.programs.some(program => medicalPrograms[program].equipment) ? 85 : null,
    completed: 0, waiting: 0, beds: 0, hours: 0, lastMaintenance: null, lastCare: null,
  }])), visits: [], referrals: 0, prescriptions: 0, filled: 0, tested: 0 }
}

export function initHealthcare(resident) {
  return resident.medical ??= { order: null, last: null, nextCheck: 0, nextScreen: 0 }
}

function equipmentLifetime(state, site) {
  const age = state.time - (site.installedAt ?? 0)
  const service = (site.equipmentMinutes ?? 0) / deviceWorkload
  return Math.max(age / (deviceYears * YEAR_DAYS * DAY), service)
}

export function careCapacity(state, id, program) {
  const recipe = medicalPrograms[program]
  const facility = state.urban.healthcare.facilities[id]
  if (!recipe || !facility || !state.urban.assets[id]?.active || !healthSites[id].programs.includes(program)) return 0
  if (recipe.equipment && (facility.equipment < equipmentMinimum || equipmentLifetime(state, facility) > 1.06)) return 0
  if (recipe.dose && industryStock(state, id, 'medicines') + cutoff < recipe.dose) return 0
  const power = availableUtility(state, 'power', id) / recipe.power
  const water = recipe.water ? availableUtility(state, 'water', id) / recipe.water : Infinity
  const kit = recipe.kit ? industryStock(state, id, 'medkits') / recipe.kit : Infinity
  const medicine = recipe.medicine ? industryStock(state, id, 'medicines') / recipe.medicine : Infinity
  return Math.min(power, water, kit, medicine)
}

export function careBlockers(state, id, program) {
  const recipe = medicalPrograms[program]
  const facility = state.urban.healthcare.facilities[id]
  const issues = []
  if (availableUtility(state, 'power', id) < recipe.power) issues.push('供电不足')
  if (recipe.water && availableUtility(state, 'water', id) < recipe.water) issues.push('净水不足')
  if (recipe.kit && industryStock(state, id, 'medkits') < recipe.kit * 6) issues.push('耗材不足')
  if ((recipe.medicine || recipe.dose) && industryStock(state, id, 'medicines') < (recipe.dose ?? recipe.medicine * 6)) issues.push('药品不足')
  if (recipe.equipment && (facility.equipment < equipmentMinimum || equipmentLifetime(state, facility) > 1.06)) issues.push('设备停用')
  return issues
}

export function careContext(state, resident, distance, qualifiedShift = (id => (state.services[id]?.staff ?? 0) > 0),
  travelMinutes = length => length) {
  const range = resident.car ? 275 : resident.age >= 68 ? 174 : 224
  const sites = Object.fromEntries(Object.keys(medicalPrograms).map(program => [program, []]))
  for (const [id, site] of Object.entries(healthSites)) {
    if (!state.urban.assets[id]?.active) continue
    const travel = distance(resident.location, id)
    const local = travel <= range + (illness(resident) ? 55 : 0)
    const minutes = travelMinutes(travel)
    if (!Number.isFinite(minutes)) continue
    for (const program of site.programs) {
      if (!local && (!referralServices.has(program) || minutes > referralTravelLimit)) continue
      const capacity = careCapacity(state, id, program)
      if (capacity < minimumVisitMinutes(program)) continue
      sites[program].push({ id, travel, local, minutes, capacity, staffed: qualifiedShift(id, program) })
    }
  }
  for (const options of Object.values(sites)) options.sort((a, b) => Number(b.staffed) - Number(a.staffed) || a.travel - b.travel)
  return { sites, medical: initHealthcare(resident) }
}

const activeOrder = (medical, time) => medical.order?.expires > time ? medical.order : null

export const hasCareOrder = (medical, program, time) => !requiresOrder.has(program) || activeOrder(medical, time)?.program === program

export function careOffers(resident, projected, context, isOpen, { alternatives = false } = {}) {
  const { needs, time, lastAction } = projected
  const { sites } = context
  const medical = projected.medical ?? context.medical
  const order = activeOrder(medical, time)
  const injury = projected.injury ?? resident.exposure.injury
  const opportunities = []
  function add(program, bonus, source, orderRef = null) {
    const count = alternatives ? 3 : program === 'primary' || program === 'pharmacy' ? 2 : 1
    const spec = medicalPrograms[program]
    const ready = sites[program].filter(site => {
      if (!orderRef) return site.local !== false && isOpen(site.id, time)
      const arrival = time + (site.minutes ?? 0)
      const end = arrival + spec.duration
      return end < orderRef.expires && isOpen(site.id, arrival) && isOpen(site.id, end)
    })
    for (const site of ready.slice(0, count)) {
      const id = `medical:${program}:${site.id}`
      if (id === lastAction) continue
      opportunities.push({ id, choiceGroup: id, destination: site.id, label: `到${places[site.id].name} · ${spec.name}`,
        kind: 'health', medicalProgram: program, duration: spec.duration, effects: { health: spec.health, energy: 1 }, bonus,
        nodeId: 'health-' + program, source, expires: orderRef?.expires, trigger: orderRef?.trigger })
    }
  }
  if (injury > 21 || needs.health < 36) {
    add('emergency', 65, '重伤或健康状态告急')
    add('stabilize', 36, '就近处置后再转诊')
  }
  if (order) add(order.program, 42, order.reason, order)
  if (time >= medical.nextCheck && (needs.health < 68 || injury > 10)) add('primary', needs.health < 59 ? 32 : 20, '健康下降或近期伤情')
  if (time >= medical.nextCheck && injury >= 6 && injury <= 25) add('rehab', 23, '伤后功能恢复')
  if (resident.pregnancy && time >= medical.nextScreen) {
    add('prenatal', 28, '由社区卫生站进行孕期随访')
    add('maternity', 24, '孕期妇幼随访')
  }
  if (time >= medical.nextScreen && needs.health < 86 && (resident.age > 62 || resident.age >= 3 && resident.age < 16)) {
    add('prevention', 8, '按年龄安排预防随访')
  }
  return opportunities.filter((option, index) => opportunities.findIndex(item => item.id === option.id) === index)
}

export function treatmentProgram(option, site) {
  const intent = option.id?.startsWith('health/') ? option.id.split('/')[1] : undefined
  return option.medicalProgram ?? healthIntentPrograms[intent] ?? (option.effect === 'care' && site === 'hospital' ? 'emergency' : 'primary')
}

export function carePriority(person, at) {
  return (illness(person) ? 85 : 0) + (person.medicalVisit?.program === 'inpatient' ? 120 : 0)
    + person.exposure.injury + (100 - person.needs.health) * 0.40 + Math.min(45, at - person.activityStarted)
}

export function provideCare(state, id, program, minutes) {
  const capacity = careCapacity(state, id, program)
  const duration = Math.min(minutes, capacity)
  if (duration <= cutoff) return 0
  const spec = medicalPrograms[program]
  const facility = state.urban.healthcare.facilities[id]
  drawUtility(state, 'power', id, duration * spec.power)
  if (spec.water) drawUtility(state, 'water', id, duration * spec.water)
  if (spec.kit) {
    const used = useGoods(state, id, 'medkits', duration * spec.kit)
    addMedicalWaste(state, id, used * 0.61)
  }
  if (spec.medicine) useGoods(state, id, 'medicines', duration * spec.medicine)
  if (spec.equipment) {
    facility.equipment = Math.max(0, facility.equipment - duration * 0.013)
    facility.equipmentMinutes = (facility.equipmentMinutes ?? 0) + duration
  }
  facility.hours += duration / 60
  return duration
}

export function upkeepMedicalEquipment(state, person, minutes) {
  const id = person.work
  const site = state.urban.healthcare.facilities[id]
  if (site?.equipment == null || !/工程师|技师|护士|康复治疗师/.test(person.role)) return
  const life = equipmentLifetime(state, site)
  const needsReplacement = (site.equipment < 38 || life >= 1) && industryStock(state, id, 'devices') >= 1 && availableUtility(state, 'power', id) >= 0.14
  if (needsReplacement) {
    useGoods(state, id, 'devices', 1)
    drawUtility(state, 'power', id, 0.14)
    site.equipment = 92
    site.installedAt = state.time
    site.equipmentMinutes = 0
    site.replacements = (site.replacements ?? 0) + 1
    addMedicalWaste(state, id, 0.41)
  } else {
    const work = Math.min(86 - site.equipment, minutes * 0.048, industryStock(state, id, 'parts') / 0.04,
      availableUtility(state, 'power', id) / 0.012)
    if (work <= cutoff) return
    useGoods(state, id, 'parts', work * 0.04)
    drawUtility(state, 'power', id, work * 0.012)
    site.equipment += work
  }
  site.lastMaintenance = { name: person.name, residentId: person.id, time: state.time, replaced: needsReplacement }
}

// For a completed visit, use health and injury before applying its effects.
// The planner assumes service was delivered; only finishCare checks and consumes live resources.
export function careTransition({ medical, injury, health, time, place, program, minutes, staff }) {
  const spec = medicalPrograms[program]
  if (!spec || minutes < minimumVisitMinutes(program)) return null
  if (!hasCareOrder(medical, program, time)) return null
  const prior = activeOrder(medical, time)
  const lastTest = program === 'testing' ? {
    time, place, residentId: staff?.id, needsReview: health < 74 || injury >= 8,
  } : null
  const orderCause = (next, reason, days = 3) => ({ program: next, reason, from: place, expires: time + DAY * days,
    ...(staff ? { trigger: { type: 'medical-referral', time, actorId: staff.id, actorName: staff.name,
      actorAction: reason, decisionId: staff.plan?.id ?? null, place } } : {}) })
  let next = null
  if (program === 'stabilize') next = orderCause('emergency', '基层处置后开出急诊转诊')
  else if (program === 'emergency' && seriousIllness(health, injury)) next = orderCause('inpatient', '急诊医生建议留院观察')
  else if (lastTest?.needsReview) next = orderCause('specialist', '检验报告提示仍需专科复诊', 7)
  else if (program === 'prenatal' && !prior && health < 60) {
    next = orderCause('maternity', '社区随访发现需要妇幼专科评估')
  } else if ((program === 'primary' || program === 'maternity') && !prior && (medical.lastTest?.time ?? -Infinity) < time - DAY * 30
    && (health < 63 || injury >= 11 || medical.last?.program === 'primary' && medical.last.time >= time - DAY * 12 && health < 68)) {
    next = orderCause('testing', '症状持续或伤后状态需要核查，医生开出检验申请', 7)
  } else if ((program === 'primary' || program === 'specialist') && (!prior || prior.program === program) && health < 76) {
    next = orderCause('pharmacy', '医生开出基础处方，可到有库存的药房领取', 7)
  } else if ((program === 'inpatient' || program === 'emergency') && injury > 8) {
    next = orderCause('rehab', '出院后安排康复随访')
  }
  const after = { ...medical, order: next ?? (prior?.program !== program ? prior : null),
    last: { time, place, program, minutes, next: next?.program },
    nextCheck: time + (program === 'primary' ? 200 : 135) }
  if (lastTest) after.lastTest = lastTest
  if (['prevention', 'maternity', 'prenatal'].includes(program)) after.nextScreen = time + DAY * 14
  const remainingInjury = ['emergency', 'inpatient', 'stabilize', 'rehab'].includes(program)
    ? injury * (1 - Math.min(0.43, minutes / spec.duration * 0.42)) : injury
  return { medical: after, injury: remainingInjury, next, healing: spec.health * Math.min(1, minutes / spec.duration) }
}

export function finishCare(context, patient, id, program, staffId, minutes, summarized = false, guardianId = null) {
  const { state, record, lookup } = context
  const { healthcare } = state.urban
  const spec = medicalPrograms[program]
  const staff = lookup(staffId)
  if (!spec || minutes < minimumVisitMinutes(program) || !staff || !medicalStaffCan(staff, id, program)) return null
  const guardian = guardianId ? lookup(guardianId) : null
  if ((patient.age < escortAge || guardianId) && (!guardian || !guardiansOf(patient, lookup).includes(guardian)
    || !summarized && (guardian.location !== id || patient.healthTrip?.guardian !== guardian.id || guardian.action?.careStage !== 'visit'))) return null
  const medical = initHealthcare(patient)
  const transition = careTransition({ medical, injury: patient.exposure.injury, health: patient.needs.health,
    time: state.time, place: id, program, minutes, staff })
  if (!transition) return null
  if (program === 'pharmacy') {
    if (industryStock(state, id, 'medicines') + cutoff < spec.dose) return null
    useGoods(state, id, 'medicines', spec.dose)
    healthcare.filled++
  }
  if (program === 'testing') healthcare.tested++
  const { next } = transition
  if (next?.program === 'pharmacy') healthcare.prescriptions++
  else if (next) healthcare.referrals++
  if (program === 'prenatal' || program === 'maternity') healthcare.prenatal = (healthcare.prenatal ?? 0) + 1
  patient.exposure.injury = transition.injury
  const entry = { ...transition.medical.last, patientId: patient.id, patient: patient.name,
    patientAge: patient.age, residentId: staff.id, name: staff.name, summarized,
    ...(guardian ? { guardianId: guardian.id, guardianName: guardian.name } : {}) }
  if (guardian) healthcare.escortedVisits = (healthcare.escortedVisits ?? 0) + 1
  const facility = healthcare.facilities[id]
  facility.completed++
  facility.lastCare = entry
  Object.assign(medical, transition.medical, { last: entry })
  healthcare.visits.unshift(entry)
  if (healthcare.visits.length > 36) healthcare.visits.pop()
  const detail = next ? next.reason : `由${staff.name}完成${spec.name}，实际服务 ${Math.round(minutes)} 分钟。`
  if (!summarized) record('health', `${patient.name}完成${spec.name}`, detail, [patient.id, staff.id, ...(guardian ? [guardian.id] : [])], { medicalVisit: entry })
  return { detail, health: transition.healing }
}
