import { places } from './world-data.js'
import { DAY_MINUTES, RETIREMENT_AGE } from './demographic-rates.js'
import { availableStock, resources } from './town-materials.js'
import { receiveIndustryGoods, takeIndustryGoods } from './urban-industry.js'
import { inspect } from './quality-control.js'
import { availableUtility, drawUtility, utilityConnection } from './utility-network.js'
import { payProjectWork, settleWholesale, wholesaleCapacity } from './town-finance.js'

const standard = [
  ['勘测放线', 'engineer', 0.07, 2],
  ['基础浇筑', 'builder', 0.30, 4, { concrete: 10, steel: 4 }],
  ['主体搭建', 'builder', 0.34, 4, { steel: 7, timber: 7 }],
  ['水电与设备安装', 'installer', 0.23, 3, { pipes: 4, fixtures: 3 }],
  ['竣工验收', 'engineer', 0.06, 2],
]
const greenSpace = [
  ['场地勘测', 'engineer', 0.12, 2],
  ['步道铺设', 'builder', 0.62, 3, { stone: 5, timber: 4 }],
  ['公共设施安装', 'installer', 0.20, 2, { fixtures: 1 }],
  ['开放验收', 'engineer', 0.06, 1],
]
const retrofit = [
  ['设施检测', 'engineer', 0.15, 2],
  ['结构修缮', 'builder', 0.53, 3, { concrete: 4, timber: 3 }],
  ['更换管线与设备', 'installer', 0.24, 2, { pipes: 2, fixtures: 2 }],
  ['竣工验收', 'engineer', 0.08, 1],
]
const homeRepair = [
  ['查验住房', 'engineer', 0.14, 1],
  ['修补屋面和结构', 'builder', 0.54, 2, { concrete: 1, timber: 2 }],
  ['修复给排水和电路', 'installer', 0.24, 1, { pipes: 1, fixtures: 1 }],
  ['住房验收', 'engineer', 0.08, 1],
]
const stagesByKind = { park: greenSpace, renovation: retrofit, 'home-repair': homeRepair }
export const tradeNames = { engineer: '工程师', builder: '结构工', installer: '安装技工', buyer: '采购员', driver: '货运司机' }
const fleet = ['materials-1', 'materials-2', 'materials-3']
const threshold = 0.000001
const projectActive = (state, project) => project.status === 'building' && !state.urban.assets[project.place].fireDamage?.active
const powerAt = project => project.extension?.staging ?? project.place
const connectedProject = (state, project) => projectActive(state, project) && utilityConnection('power', powerAt(project), state)
const electricLoad = phase => phase.trade === 'engineer' ? 0 : phase.trade === 'installer' ? 0.019 : 0.027

function atSite(person, id) {
  const site = places[id]
  return person.location === id && Math.hypot(person.x - site.x, person.z - site.z) <= Math.max(site.width, site.depth) / 2 + 7
}

export function projectTrades(resident) {
  if (resident.age < 18 || resident.age >= RETIREMENT_AGE || !['worker', 'owner'].includes(resident.kind)) return []
  if (resident.work === 'freight_hub') return []
  if (/货运司机/.test(resident.role)) return ['driver']
  if (/采购员/.test(resident.role)) return ['buyer', 'driver']
  if (/土木工程师|结构工程师/.test(resident.role) || resident.work === 'construction' && /工程师/.test(resident.role)) return ['engineer']
  if (/修缮工|木工/.test(resident.role)) return ['builder']
  if (/管网技工|机械技师|电气技工/.test(resident.role)) return ['installer']
  return []
}

function canCoverStructuralRepair(state, resident, project, trades) {
  return state.urban.populationPolicy?.recovery && ['home-repair', 'renovation'].includes(project.kind)
    && resident.work === 'construction' && (trades.includes('engineer') || trades.includes('installer'))
    && (resident.career.skills?.utility ?? 0) >= 64 && resident.career.days >= 90
}

export function initProjectWork(project) {
  if (project.work) return
  const oldEffort = Math.min(project.goal, project.labor ?? 0)
  let left = oldEffort
  const specifications = project.extension ? [
    ['核定接入线路', 'engineer', 0.16, 1],
    ['铺设入户侧管沟和接入口', 'builder', 0.34, 2, { stone: 2, concrete: 2 }],
    ['安装与试通入户线路', 'installer', 0.40, 2,
      Object.fromEntries(project.extension.lines.map(id => [id.startsWith('water-') ? 'pipes' : 'fixtures', 2]))],
    ['接入验收', 'engineer', 0.10, 1],
  ] : stagesByKind[project.kind] ?? standard
  const stages = specifications
    .map(([name, trade, share, slots, materials = {}], index, list) => {
      const goal = index === list.length - 1 ? project.goal - list.slice(0, index).reduce((sum, stage) => sum + Math.round(project.goal * stage[2]), 0)
        : Math.round(project.goal * share)
      const labor = Math.min(left, goal)
      left -= labor
      return { name, trade, slots, goal, labor, materials, ordered: {}, received: {}, consumed: labor >= goal };
    })
  project.work = { stages, claims: {}, contributors: {}, receipts: [], carriedEffort: oldEffort, startedAt: null }
}

export function projectPhase(project) {
  const stage = project.work?.stages.findIndex(phase => phase.labor < phase.goal - threshold) ?? -1
  return stage >= 0 ? { stage, phase: project.work.stages[stage] } : null
}

export function projectSupplyDemand(state) {
  const demand = {}
  for (const project of state.urban.projects) {
    if (!connectedProject(state, project)) continue
    for (const phase of project.work.stages) {
      if (phase.consumed) continue
      for (const [id, units] of Object.entries(phase.materials)) {
        demand[id] = (demand[id] ?? 0) + Math.max(0, units - (phase.received[id] ?? 0))
      }
    }
  }
  return demand
}

export function allowedSiteTime(state, time, building) {
  const minute = time % DAY_MINUTES
  return minute >= 420 && minute < (building ? 1125 : 1170) && (!building || state.urban.weather.kind !== 'storm')
}

export function projectOffers(state, resident, time = state.time) {
  const trades = projectTrades(resident)
  if (!trades.length || resident.siteTask || state.urban.food.claims[resident.id] || resident.medicalLeaveDay > Math.floor(time / DAY_MINUTES)
    || resident.needs.energy < 20 || resident.needs.health < 32 || !allowedSiteTime(state, time, false)) return []
  const projects = state.urban.projects.filter(project => connectedProject(state, project))
  const trucksUsed = new Set(projects.flatMap(p => Object.values(p.work.claims).map(claim => claim.truck)).filter(Boolean))
  const offers = []
  for (const project of projects) {
    const current = projectPhase(project)
    if (!current) continue
    const { phase, stage } = current
    const claims = Object.values(project.work.claims).filter(claim => claim.stage === stage)
    const requirements = Object.entries(phase.materials)
    const shortages = phase.consumed ? [] : requirements.filter(([id, units]) => (phase.received[id] ?? 0) < units)
    const add = (type, location, label, bonus, minutes, extra = {}) => offers.push({
      id: `site-${type}:${project.id}:${stage}${extra.material ? ':' + extra.material : ''}`,
      nodeId: `project-${type}`, projectId: project.id, stage, projectType: type,
      destination: location, label, bonus, duration: minutes, source: `${project.name} · ${phase.name}`, ...extra,
    })
    const crew = claims.filter(claim => claim.projectType === 'build').length
    const rotation = phase.trade === 'builder' && !trades.includes('builder') && canCoverStructuralRepair(state, resident, project, trades)
    if (!shortages.length && (trades.includes(phase.trade) || rotation) && allowedSiteTime(state, time, true)
      && availableUtility(state, 'power', powerAt(project)) >= electricLoad(phase)
      && crew < phase.slots) {
      const priority = project.kind === 'school' ? 19 : 0
      const crewPriority = ((phase.slots - crew) / phase.slots) * (project.kind === 'school' ? 47 : 11)
      const label = rotation ? `支援${project.name}${phase.name}` : `去${project.name}${phase.name}`
      add('build', project.place, label, 64 + priority - (rotation ? 6 : 0), 88, { crewPriority, crew, slots: phase.slots, rotation })
    }
    for (const [material, required] of shortages) {
      if (claims.some(claim => claim.material === material)) continue
      const { source, name } = resources[material]
      if (!phase.ordered[material] && trades.includes('buyer')) {
        add('order', source, `到${places[source].name}核订${name}`, 55, 19, { material })
      } else if (phase.ordered[material] && trades.includes('driver') && trucksUsed.size < fleet.length
        && availableStock(state, material) >= 1 && availableUtility(state, 'power', source) >= 1.6) {
        const units = Math.min(4, required - (phase.received[material] ?? 0), Math.floor(availableStock(state, material)))
        add('haul', source, `把 ${units} 批${name}运往${project.name}`, 65, 46, { material, units })
      }
      if (offers.length >= 5) break
    }
  }
  return offers
}

export function activeProjectTask(state, resident) {
  const id = resident.siteTask
  if (!id) return null
  const project = state.urban.projects.find(item => item.id === id)
  const task = project?.work.claims[resident.id]
  if (!task) return null
  return { project, task }
}

export function claimProjectTask(state, resident, option, time = state.time) {
  const offer = projectOffers(state, resident, time).find(item => item.id === option.id)
  if (!offer) return null
  const project = state.urban.projects.find(item => item.id === offer.projectId)
  const task = { ...offer, claimTime: time, status: 'en-route', cargo: 0 }
  if (task.projectType === 'haul') {
    const inUse = new Set(state.urban.projects.flatMap(item => Object.values(item.work.claims).map(claim => claim.truck)).filter(Boolean))
    task.truck = fleet.find(id => !inUse.has(id))
  }
  project.work.claims[resident.id] = task
  resident.siteTask = project.id
  return task
}

export function releaseProjectTask(context, resident, lost = false) {
  const { state, record } = context
  const current = activeProjectTask(state, resident)
  if (current) {
    const { project, task } = current
    if (task.cargo) {
      if (lost) record('project', `${project.name}补订运输损耗的材料`, `${resident.name}的运送中断，需补运 ${task.cargo} 批${resources[task.material].name}。`, [resident.id], { projectId: project.id })
      else receiveIndustryGoods(state, resources[task.material].source, task.material, task.cargo, task.lots)
    }
    delete project.work.claims[resident.id]
  }
  resident.siteTask = null
}

export function validProjectTask(state, resident, task, time = state.time) {
  const current = activeProjectTask(state, resident)
  if (!current || current.task.id !== task.id || !projectActive(state, current.project)) return false
  if (projectPhase(current.project)?.stage !== task.stage || resident.medicalLeaveDay > Math.floor(time / DAY_MINUTES)) return false
  const trade = { build: current.project.work.stages[task.stage].trade, order: 'buyer', haul: 'driver' }[task.projectType]
  const trades = projectTrades(resident)
  return (trades.includes(trade) || current.task.rotation && trade === 'builder'
    && canCoverStructuralRepair(state, resident, current.project, trades))
    && (current.task.status === 'carrying' || allowedSiteTime(state, time, task.projectType === 'build'))
}

function receipt(context, person, project, task, type, units, summarized) {
  const { state, record } = context
  const resource = resources[task.material]
  const entry = { residentId: person.id, name: person.name, material: task.material, type, units,
    source: resource.source, time: state.time, summarized, stage: task.stage, checkId: type === 'delivery' ? task.checkId : null }
  project.work.receipts.unshift(entry)
  if (project.work.receipts.length > 16) project.work.receipts.pop()
  record('project', `${project.name} · ${type === 'order' ? '本地下单' : '材料签收'}`,
    `${person.name}${type === 'order' ? '向' : '从'}${places[resource.source].name}${type === 'order' ? '订购' : '送达'} ${units} 批${resource.name}。`,
    [person.id], { projectId: project.id })
}

export function orderMaterial(context, person, task, summarized = false, time = context.state.time) {
  const { state } = context
  if (!validProjectTask(state, person, task, time)) return false
  if (!summarized && (!atSite(person, task.destination) || person.mode !== 'idle')) return false
  const project = activeProjectTask(state, person).project
  const phase = project.work.stages[task.stage]
  const needed = phase.materials[task.material] - (phase.received[task.material] ?? 0)
  if (needed <= 0 || phase.ordered[task.material]) return false
  phase.ordered[task.material] = needed
  receipt(context, person, project, task, 'order', needed, summarized)
  return true
}

export function loadMaterial(state, person, task, summarized = false, time = state.time) {
  if (!validProjectTask(state, person, task, time)) return 0
  if (!summarized && (!atSite(person, task.destination) || person.mode !== 'idle')) return 0
  const current = activeProjectTask(state, person)
  const phase = current.project.work.stages[task.stage]
  if (current.task.cargo || !phase.ordered[task.material] || availableUtility(state, 'power', task.destination) < 1.6) return 0
  const desired = Math.min(task.units, Math.floor(availableStock(state, task.material)), phase.materials[task.material] - (phase.received[task.material] ?? 0))
  const units = Math.floor(wholesaleCapacity(state, task.destination, current.project.place, task.material, desired, current.project))
  if (units <= 0) return 0
  drawUtility(state, 'power', task.destination, 1.6)
  const cargo = takeIndustryGoods(state, task.destination, task.material, units)
  current.task.cargo = cargo.units
  current.task.lots = cargo.lots
  inspect(state, 'dispatch', { place: task.destination, item: task.material, units: cargo.units, person, time,
    reason: '按工程工单核对出库和批次', sources: [task.destination], batches: cargo.lots.map(lot => lot.id) })
  current.task.status = 'carrying'
  return current.task.cargo
}

export function deliverMaterial(context, person, task, summarized = false) {
  const { state } = context
  const current = activeProjectTask(state, person)
  if (!current || current.task.id !== task.id || !current.task.cargo || !projectActive(state, current.project)
    || projectPhase(current.project)?.stage !== task.stage) return false
  const { project } = current
  if (!summarized && (!atSite(person, project.place) || person.mode !== 'idle')) return false
  const phase = project.work.stages[task.stage]
  const delivered = current.task.cargo
  if (wholesaleCapacity(state, task.destination, project.place, task.material, delivered, project) < delivered - threshold) return false
  phase.received[task.material] = (phase.received[task.material] ?? 0) + delivered
  settleWholesale(state, task.destination, project.place, task.material, delivered, person, project)
  current.task.checkId = inspect(state, 'arrival', { place: project.place, item: task.material, units: delivered, person,
    reason: '工地复核材料数量和现有工序', sources: [task.destination], batches: (current.task.lots ?? []).map(lot => lot.id) }).id
  current.task.cargo = 0
  receipt(context, person, project, current.task, 'delivery', delivered, summarized)
  return true
}

export function creditProjectWork(context, person, task, minutes, summarized = false, time = context.state.time) {
  const { state, record } = context
  if (minutes <= 0 || task.projectType !== 'build' || !validProjectTask(state, person, task, time)) return 0
  const { project } = activeProjectTask(state, person)
  if (!summarized && (person.mode !== 'idle' || !atSite(person, project.place) || person.action?.id !== task.id
    || person.activityStarted > time || person.chatUntil > time)) return 0
  const phase = project.work.stages[task.stage]
  if (!phase.consumed && Object.entries(phase.materials).some(([id, units]) => (phase.received[id] ?? 0) < units)) return 0
  const rotation = project.work.claims[person.id].rotation
  const factor = (1 - state.urban.weather.severity * 0.56) * (rotation ? 0.72 : 1)
  const draw = electricLoad(phase)
  const poweredMinutes = draw ? availableUtility(state, 'power', powerAt(project)) / draw : Infinity
  const worked = Math.min(minutes, (phase.goal - phase.labor) / factor, poweredMinutes, (project.escrow ?? 0) / 0.0024)
  if (worked <= 0) return 0
  if (draw) drawUtility(state, 'power', powerAt(project), worked * draw)
  phase.consumed = true
  const proof = project.work.contributors[person.id] ??= { name: person.name, role: person.role, minutes: 0, summarized: 0 }
  proof[summarized ? 'summarized' : 'minutes'] += worked
  if (rotation) proof.rotationMinutes = (proof.rotationMinutes ?? 0) + worked
  phase.labor = Math.min(phase.goal, phase.labor + worked * factor)
  project.labor = Math.min(project.goal, project.labor + worked * factor)
  project.progress = project.labor / project.goal
  person.workAttendance += worked
  payProjectWork(state, project, person, worked)
  if (project.work.startedAt == null) {
    project.work.startedAt = state.time
    record('project', `到场施工 · ${project.title}`, `${person.name}到场执行${phase.name}。`, [person.id], { projectId: project.id })
  }
  if (phase.labor >= phase.goal - threshold) {
    record('project', `${project.name} · ${phase.name}完成`, `${person.name}完成本工序的最后一班。`, [person.id], { projectId: project.id })
    if (!projectPhase(project)) context.commission(project)
  }
  return worked
}

export function projectStatus(state, project) {
  if (project.status === 'complete') return { phase: null, working: [], incoming: [], label: '已验收' }
  const current = projectPhase(project)
  const phase = current?.phase
  const powered = !phase || availableUtility(state, 'power', powerAt(project)) > electricLoad(phase) - threshold
  const claims = Object.entries(project.work.claims).filter(([, task]) => task.stage === current?.stage)
  const people = new Map(state.residents.filter(person => person.siteTask === project.id).map(person => [person.id, person]))
  const working = claims.map(([id, task]) => ({ person: people.get(id), task }))
    .filter(({ person, task }) => person?.mode === 'idle' && atSite(person, project.place) && person.action?.id === task.id
      && task.projectType === 'build' && powered && allowedSiteTime(state, state.time, true)
      && person.activityUntil > state.time && person.chatUntil <= state.time).map(({ person }) => person)
  const incoming = claims.map(([id, task]) => ({ person: people.get(id), task }))
    .filter(item => item.person?.trip || item.task.status === 'carrying')
  const missing = phase && !phase.consumed
    ? Object.entries(phase.materials).filter(([id, quantity]) => (phase.received[id] ?? 0) < quantity) : []
  let label = '等待工程队'
  if (state.urban.assets[project.place].fireDamage?.active) return { phase, working: [], incoming: [], missing, label: '消防处置中' }
  if (!utilityConnection('power', powerAt(project), state)) label = '场地待接电'
  else if (state.era) label = '按日结算'
  else if (state.urban.weather.kind === 'storm') label = '暴雨停工'
  else if (!allowedSiteTime(state, state.time, true)) label = '休工'
  else if (working.length) label = '施工中'
  else if (missing.length) label = '等待材料'
  else if (!powered) label = '缺电停工'
  else if (incoming.length) label = '工程队在途'
  return { phase, working, incoming, missing, label }
}

export function summarizeProjectDay(context, workers, budgets, distance, time) {
  const { state } = context
  const active = state.urban.projects.filter(project => connectedProject(state, project))
  if (!active.length) return
  const offers = workers.filter(person => projectTrades(person).length && (budgets.get(person.id) ?? 0) > 40)
  const crews = new Map()
  for (const resident of offers) {
    const options = projectOffers(state, resident, time).sort((a, b) => {
      const cost = option => distance(resident.home, option.destination) - option.bonus
      return cost(a) - cost(b)
    })
    for (const option of options) {
      const project = active.find(item => item.id === option.projectId)
      const key = project.id + ':' + option.stage
      if (option.projectType === 'build' && (crews.get(key) ?? 0) >= project.work.stages[option.stage].slots) continue
      const commute = distance(resident.home, option.destination) / 2.15
      const freight = option.projectType === 'haul' ? 24 + distance(option.destination, project.place, 'car') / 4.2 : option.duration
      const timeLeft = budgets.get(resident.id) - commute
      if (timeLeft < (option.projectType === 'build' ? 42 : freight)) continue
      const task = claimProjectTask(state, resident, option, time)
      if (!task) continue
      let spent = 0
      if (task.projectType === 'build') {
        spent = creditProjectWork(context, resident, task, timeLeft, true, time)
      } else if (task.projectType === 'order') {
        if (orderMaterial(context, resident, task, true, time)) spent = freight
      } else if (loadMaterial(state, resident, task, true, time) && deliverMaterial(context, resident, task, true)) {
        spent = freight
      }
      if (spent > 0) {
        if (task.projectType === 'build') crews.set(key, (crews.get(key) ?? 0) + 1)
        else resident.workAttendance += spent
        budgets.set(resident.id, Math.max(0, timeLeft - spent))
      }
      releaseProjectTask(context, resident)
      if (spent > 0) break
    }
  }
}
