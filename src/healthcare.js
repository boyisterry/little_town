import { places } from './world-data.js'
import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { healthSites, medicalPrograms, medicalStaffCan } from './care-data.js'
import { availableUtility, drawUtility } from './utility-network.js'
import { addMedicalWaste, industryStock, useGoods } from './urban-industry.js'

const cutoff = 0.00001
const equipmentMinimum = 26
const illness = resident => resident.exposure.injury > 21 || resident.needs.health < 34

export function createHealthcare() {
  return { facilities: Object.fromEntries(Object.entries(healthSites).map(([id, site]) => [id, {
    equipment: site.programs.some(program => medicalPrograms[program].equipment) ? 85 : null,
    completed: 0, waiting: 0, beds: 0, hours: 0, lastMaintenance: null, lastCare: null,
  }])), visits: [], referrals: 0, prescriptions: 0, filled: 0, tested: 0 }
}

export function initHealthcare(resident) {
  return resident.medical ??= { order: null, last: null, nextCheck: 0, nextScreen: 0 }
}

export function careCapacity(state, id, program) {
  const recipe = medicalPrograms[program]
  const facility = state.urban.healthcare.facilities[id]
  if (!recipe || !facility || !state.urban.assets[id]?.active || !healthSites[id].programs.includes(program)) return 0
  if (recipe.equipment && facility.equipment < equipmentMinimum) return 0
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
  if (recipe.equipment && facility.equipment < equipmentMinimum) issues.push('设备停用')
  return issues
}

export function careContext(state, resident, distance) {
  const range = resident.car ? 275 : resident.age >= 68 ? 174 : 224
  const sites = Object.fromEntries(Object.keys(medicalPrograms).map(program => [program, []]))
  for (const [id, site] of Object.entries(healthSites)) {
    if (!state.urban.assets[id]?.active) continue
    const travel = distance(resident.location, id)
    if (travel > range + (illness(resident) ? 55 : 0)) continue
    for (const program of site.programs) {
      const capacity = careCapacity(state, id, program)
      if (capacity < 0.65) continue
      sites[program].push({ id, travel, staffed: (state.services[id]?.staff ?? 0) > 0 })
    }
  }
  for (const options of Object.values(sites)) options.sort((a, b) => a.travel - b.travel + (Number(b.staffed) - Number(a.staffed)) * 14)
  return { sites, medical: initHealthcare(resident) }
}

export function careOffers(resident, projected, context, isOpen) {
  const { needs, time, lastAction } = projected
  const { sites, medical } = context
  const order = medical.order?.expires > time ? medical.order : null
  const injury = resident.exposure.injury
  const opportunities = []
  function add(program, bonus, source, orderRef = null) {
    const count = program === 'primary' || program === 'pharmacy' ? 2 : 1
    for (const site of sites[program].filter(site => isOpen(site.id, time)).slice(0, count)) {
      const id = `medical:${program}:${site.id}`
      if (id === lastAction) continue
      const spec = medicalPrograms[program]
      opportunities.push({ id, destination: site.id, label: `到${places[site.id].name} · ${spec.name}`,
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
  if (time >= medical.nextScreen && needs.health < 86 && (resident.age > 62 || resident.age < 16 && resident.kind === 'student')) {
    add('prevention', 8, '按年龄安排预防随访')
  }
  return opportunities.filter((option, index) => opportunities.findIndex(item => item.id === option.id) === index)
}

export function treatmentProgram(option, site) {
  return option.medicalProgram ?? (option.effect === 'care' && site === 'hospital' ? 'emergency' : 'primary')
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
  if (spec.equipment) facility.equipment = Math.max(0, facility.equipment - duration * 0.013)
  facility.hours += duration / 60
  return duration
}

export function upkeepMedicalEquipment(state, person, minutes) {
  const id = person.work
  const site = state.urban.healthcare.facilities[id]
  if (site?.equipment == null || site.equipment >= 86 || !/工程师|技师|护士/.test(person.role)) return
  const needsReplacement = site.equipment < 38 && industryStock(state, id, 'devices') >= 1 && availableUtility(state, 'power', id) >= 0.14
  if (needsReplacement) {
    useGoods(state, id, 'devices', 1)
    drawUtility(state, 'power', id, 0.14)
    site.equipment = 92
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

export function finishCare(context, patient, id, program, staffId, minutes, summarized = false) {
  const { state, record, lookup } = context
  const { healthcare } = state.urban
  const spec = medicalPrograms[program]
  const staff = lookup(staffId)
  if (!spec || minutes < Math.min(8, spec.duration * 0.47) || !staff || !medicalStaffCan(staff, id, program)) return null
  const medical = initHealthcare(patient)
  const prior = medical.order?.expires > state.time ? medical.order : null
  if (program === 'pharmacy') {
    if (prior?.program !== 'pharmacy' || industryStock(state, id, 'medicines') + cutoff < spec.dose) return null
    useGoods(state, id, 'medicines', spec.dose)
    healthcare.filled++
  }
  if (program === 'testing') {
    if (prior?.program !== 'testing') return null
    healthcare.tested++
  }
  const orderCause = (next, reason) => ({ program: next, reason, from: id, expires: state.time + DAY * 3,
    trigger: { type: 'medical-referral', time: state.time, actorId: staff.id, actorName: staff.name,
      actorAction: reason, decisionId: staff.plan?.id ?? null, place: id } })
  let next = null
  if (program === 'stabilize') next = orderCause('emergency', '基层处置后开出急诊转诊')
  else if (program === 'emergency' && illness(patient)) next = orderCause('inpatient', '急诊医生建议留院观察')
  else if (program === 'testing') next = orderCause('specialist', '已出具检验报告，安排专科复诊')
  else if (program === 'prenatal' && !prior && patient.needs.health < 60) {
    next = orderCause('maternity', '社区随访发现需要妇幼专科评估')
  } else if ((program === 'primary' || program === 'maternity') && !prior && patient.needs.health < 57) {
    next = orderCause('testing', '医生开出检验申请')
  } else if ((program === 'primary' || program === 'specialist') && (!prior || prior.program === program) && patient.needs.health < 76) {
    next = orderCause('pharmacy', '医生开出基础处方，可到有库存的药房领取')
  } else if ((program === 'inpatient' || program === 'emergency') && patient.exposure.injury > 8) {
    next = orderCause('rehab', '出院后安排康复随访')
  }
  if (next?.program === 'pharmacy') healthcare.prescriptions++
  else if (next) healthcare.referrals++
  medical.order = next ?? (prior?.program !== program ? prior : null)
  medical.nextCheck = state.time + (program === 'primary' ? 200 : 135)
  if (['prevention', 'maternity', 'prenatal'].includes(program)) medical.nextScreen = state.time + DAY * 14
  if (program === 'prenatal' || program === 'maternity') healthcare.prenatal = (healthcare.prenatal ?? 0) + 1
  if (['emergency', 'inpatient', 'stabilize', 'rehab'].includes(program)) {
    patient.exposure.injury *= 1 - Math.min(0.43, minutes / spec.duration * 0.42)
  }
  const entry = { time: state.time, patientId: patient.id, patient: patient.name, place: id, program,
    residentId: staff.id, name: staff.name, minutes, next: next?.program, summarized }
  const facility = healthcare.facilities[id]
  facility.completed++
  facility.lastCare = entry
  medical.last = entry
  healthcare.visits.unshift(entry)
  if (healthcare.visits.length > 36) healthcare.visits.pop()
  const detail = next ? next.reason : `由${staff.name}完成${spec.name}，实际服务 ${Math.round(minutes)} 分钟。`
  if (!summarized) record('health', `${patient.name}完成${spec.name}`, detail, [patient.id, staff.id], { medicalVisit: entry })
  return { detail, health: spec.health * Math.min(1, minutes / spec.duration) }
}
