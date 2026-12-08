import { districts, places, roadSegments, segmentAt } from './world-data.js'
import { DAY_MINUTES, RETIREMENT_AGE, calendarAt } from './demographic-rates.js'
import { setMood } from './population.js'
import { createEconomy, productionSites, securityCondition } from './town-economy.js'
import { initProjectWork } from './project-work.js'
import { ageNetwork, availableUtility, createNetworks, repairUtility, utilityConnection, utilityFault } from './utility-network.js'
import { createFoodChain, foodAmount, foodDemand, pantryAmount } from './food-chain.js'
import { closeProjectFunds, constructionReserve, createFinance, investInProject, payReserveRepair, spendTownFunds } from './town-finance.js'
import { createInfrastructure } from './urban-utilities.js'
import { createIndustry, industryStock, landfillCapacity, receiveIndustryGoods, useGoods } from './urban-industry.js'
import { createHealthcare } from './healthcare.js'
import { createLandUse, industrialLandUse, nightWorkRestricted, nuisanceAt, zoningCheck } from './town-land-use.js'
import { createQualityControl } from './quality-control.js'
import { createHarbor } from './harbor.js'
import { createDigitalServices } from './digital-services.js'
import { createLabor } from './career-market.js'
import { createJustice } from './civic-offenses.js'
import { minimumHomeCondition } from './population-policy.js'
import { canTeach, nurseryCapacity, nurserySites, nurseryTravelLimit } from './family-care.js'

const lots = Object.values(places)
const weatherTypes = {
  clear: { name: '晴朗', severity: 0, speed: 1 },
  clouds: { name: '多云', severity: 0.08, speed: 0.99 },
  rain: { name: '阵雨', severity: 0.38, speed: 0.84 },
  storm: { name: '暴雨', severity: 0.86, speed: 0.66 },
  heat: { name: '高温预警', severity: 0.72, speed: 0.81 },
  snow: { name: '降雪', severity: 0.65, speed: 0.72 },
}
const outdoor = new Set(['park', 'market', 'food', 'forestry', 'mining'])
const waterDependent = new Set(['meal', 'nursery', 'care', 'school'])
const powerDependent = new Set(['meal', 'nursery', 'care', 'library'])
const essentialSites = new Set([...productionSites, 'order_station', 'food_depot', 'coldstore_south', 'medical_store', 'battery_hub', 'freight_hub', 'fire_station'])
const projectNames = { home: '住宅扩建', 'home-repair': '住宅修缮', school: '校区扩建', nursery: '社区托育', health: '健康设施', care: '社区照护',
  renovation: '存量改造', business: '商铺建设', park: '公共空间改造' }
const choose = (array, random) => array[Math.floor(random() * array.length)]
const running = (project) => project.status === 'building'
const budgetOf = (kind) => ({ home: 203, 'home-repair': 52, school: 252, nursery: 134, health: 218, care: 166, renovation: 112, business: 126, park: 55 }[kind] ?? 150)
const homeRepairThreshold = 54
const planningMinutes = { survey: 32, review: 24 }
const dayOf = time => Math.floor(time / DAY_MINUTES)

export function constructionConnection(place, kind) {
  if (!utilityConnection('power', place)) return '待接电'
  if (!['renovation', 'park'].includes(kind) && !utilityConnection('water', place)) return '待接水'
  return ''
}

function constructionSlotsFull(urban, kind) {
  const housing = kind === 'home-repair'
  return urban.projects.filter(project => running(project) && (project.kind === 'home-repair') === housing
    && utilityConnection('power', project.place)).length >= (housing ? 1 : 2)
}

function interval(random, base, min = 35) {
  return min - Math.log(Math.max(0.000001, 1 - random())) * base
}

export function createUrban(time, random) {
  const economy = createEconomy()
  return {
    assets: Object.fromEntries(lots.map(place => [place.id, {
      active: !place.planned, level: 1, condition: place.planned ? 100 : place.newlyCommissioned ? 88 : 52 + Math.round(random() * 42),
      capacity: place.beds || place.capacity || 0, ownerId: null,
    }])),
    utilities: Object.fromEntries(Object.values(districts).map(district => [district.id, {
      condition: district.id === 'west' ? 47 : 62 + Math.round(random() * 28),
      off: false,
    }])),
    budget: 745, finance: createFinance(), planning: { proposals: [] }, projects: [], incidents: [], archive: [],
    economy, network: createNetworks(), food: createFoodChain(economy.stock.food, time),
    infrastructure: createInfrastructure(), industry: createIndustry(), healthcare: createHealthcare(), landUse: createLandUse(),
    quality: createQualityControl(), harbor: createHarbor(), digital: createDigitalServices(), labor: createLabor(), justice: createJustice(),
    weather: { kind: 'clear', ...weatherTypes.clear, until: time + 185 + random() * 235 },
    nextTrafficAt: time + 110 + random() * 260, nextPipeAt: time + 170 + random() * 420,
    nextPowerAt: time + 900 + random() * 780,
    blocked: [], revision: 0, nextId: 1, trafficIndex: 0, lastFundingDay: -99,
  }
}

export function operational(state, id, time = state.time) {
  const place = places[id]
  if (!place || !state.urban.assets[id]?.active) return false
  const hour = (time % DAY_MINUTES) / 60
  if (hour < place.hours[0] || hour >= place.hours[1]) return false
  if (place.beds) return true
  if (nightWorkRestricted(state, id, time)) return false
  const { weather } = state.urban
  if (id === 'wetland_park' && state.urban.infrastructure.river.stormwater > 225) return false
  if (state.urban.assets[id].condition < 30 && !essentialSites.has(id) && !['health', 'repair', 'market'].includes(place.service)) return false
  if (waterDependent.has(place.service) && availableUtility(state, 'water', id) < 0.025) return false
  if (powerDependent.has(place.service) && availableUtility(state, 'power', id) < 0.025) return false
  return !(weather.kind === 'storm' && outdoor.has(place.service) && !place.sheltered)
}

export function currentEnvironment(state, resident, place = resident.mode === 'idle' ? resident.location : resident.home, household = resident) {
  return {
    waterOff: availableUtility(state, 'water', place) < 0.02,
    powerOff: availableUtility(state, 'power', place) < 0.02 && (resident.provisions?.powerRestUntil ?? 0) <= state.time,
    cold: state.urban.network.loads.heat?.[place] < 0.42,
    foodShort: (household.provisions ? pantryAmount(household, state.time) : 0) + foodAmount(state, place) < 0.14
      && resident.needs.hunger > 54,
    severe: state.urban.weather.severity >= 0.64,
    nuisance: nuisanceAt(state, resident.home)?.value ?? 0,
    housingWear: Math.max(0, (58 - state.urban.assets[resident.home].condition) / 58),
    clothingShort: (resident.provisions?.clothing ?? 0) < 0.13,
    essentialsShort: (resident.provisions?.essentials ?? 0) < 0.06,
  }
}

export function changeWeather(context, kind) {
  const { state, random, record } = context
  const urban = state.urban
  if (!kind) {
    const { season } = calendarAt(state.time)
    const draw = random()
    kind = draw < 0.36 ? 'clear' : draw < 0.52 ? 'clouds' : draw < 0.75 ? 'rain'
      : draw < 0.9 && season !== '冬' ? 'storm' : season === '夏' ? 'heat' : season === '冬' ? 'snow' : 'rain'
  }
  if (!weatherTypes[kind]) return null
  const previous = urban.weather.kind
  const config = weatherTypes[kind]
  urban.weather = { ...config, kind, until: state.time + interval(random, config.severity > 0.6 ? 103 : 360, 105) }
  if (kind !== previous && (config.severity >= 0.35 || weatherTypes[previous].severity >= 0.35)) {
    const effects = {
      storm: '露天市场和公园暂停，室内商业和大棚可继续运行。通行变慢，管网与事故风险升高。',
      rain: '道路湿滑，行程预计变长。',
      heat: '户外活动效用下降，长者的健康风险升高。',
      snow: '道路结冰，车流与出行速度降低。',
      clear: '天气转晴，户外设施恢复正常运营。',
      clouds: '天气趋于平稳。',
    }
    record('weather', config.name, effects[kind])
  }
  return urban.weather
}

export function announceIncident(context, type, payload = {}) {
  const { state, random, record } = context
  const urban = state.urban
  const repair = type === 'pipe' || type === 'power'
  if (urban.incidents.some(event => event.type === type && (!repair || !payload.edge && !payload.district))) return null
  if (type !== 'traffic' && !repair) return null
  const utility = type === 'pipe' ? 'water' : type === 'power' ? 'power' : null
  const kind = type === 'pipe' ? '管网故障' : type === 'power' ? '电网故障' : '交通事故'
  let segment
  let place
  let affected
  let trafficPoint
  let impact
  if (repair) {
    impact = utilityFault(state, utility, payload.district, payload.edge)
    if (!impact) return null
    place = impact.place
    const affectedLots = new Set(impact.lots)
    const reason = type === 'pipe' ? '停水' : '停电'
    for (const person of state.residents) {
      if (affectedLots.has(person.home)) setMood(person, -3, 8, '家中暂时' + reason)
      if (affectedLots.has(person.work) && (utility === 'water' ? waterDependent : powerDependent).has(places[person.work]?.service)) {
        person.setback = Math.min(100, person.setback + 9)
        setMood(person, -4, 12, '工作地点因' + reason + '暂停服务')
      }
    }
  } else {
    const drivers = state.residents.filter(resident => resident.mode === 'car' && resident.trip)
    const requested = drivers.find(resident => resident.id === payload.residentId)
    const vehicles = payload.summarized ? state.residents.filter(resident => resident.car && resident.age >= 18) : drivers
    affected = requested ?? choose(vehicles, random)
    if (!affected && payload.natural) return null
    if (affected) trafficPoint = payload.summarized ? places[affected.home].roadAccess : { x: affected.x, z: affected.z }
    if (!trafficPoint && payload.drill) {
      const clusters = new Map()
      for (const resident of state.residents) {
        if (resident.mode !== 'idle' || resident.activityKind === 'sleep' || resident.age < 6) continue
        const venue = places[resident.location]
        if (!venue || venue.beds) continue
        clusters.set(venue.id, (clusters.get(venue.id) ?? 0) + 1)
      }
      const [crowded] = [...clusters.entries()].sort((a, b) => b[1] - a[1])
      if (crowded) trafficPoint = places[crowded[0]].roadAccess
    }
    segment = trafficPoint ? segmentAt(trafficPoint) : choose(roadSegments.filter(edge => edge.axis === 'x' && edge.from.z !== -77), random)
    const { x, z } = trafficPoint ?? { x: (segment.from.x + segment.to.x) / 2, z: (segment.from.z + segment.to.z) / 2 }
    trafficPoint = { x, z }
    place = lots.filter(item => urban.assets[item.id].active)
      .reduce((nearest, item) => Math.hypot(item.x - x, item.z - z) < Math.hypot(nearest.x - x, nearest.z - z) ? item : nearest)
    urban.blocked.push(segment.id)
    urban.revision += 1
    if (affected) {
      const injury = 7 + random() * (urban.weather.severity > 0.5 ? 34 : 20)
      affected.needs.health = Math.max(10, affected.needs.health - injury)
      affected.exposure.injury += injury
      affected.exposure.incidentTitle = `${place.name}附近交通事故`
      affected.setback = Math.min(100, affected.setback + injury * 1.5)
      affected.medicalLeaveDay = Math.floor(state.time / DAY_MINUTES) + Math.ceil(injury / 6)
      setMood(affected, -12, 27, '刚经历交通事故')
      context.milestone(affected, '意外受伤', `在${place.name}附近受伤，需要暂停部分工作或学业并休养。`)
    }
  }
  const { x, z } = trafficPoint ?? impact?.point ?? place.roadAccess
  const incident = {
    id: `incident-${urban.nextId++}`, type, x, z, place: place.id, district: place.district,
    title: `${impact ? impact.line.name : place.name + '路段'} · ${kind}`,
    start: state.time, until: state.time + (repair ? 215 + random() * 150 : 50 + random() * 60),
    segmentId: segment?.id ?? null, labor: 0, goal: repair ? 118 : 42,
    affected: affected ? [affected.id] : [],
    witnesses: [], dispatched: [], responded: [], reportedBy: null,
    networkEdge: impact?.line.id, affectedLots: impact?.lots, affectedDistricts: impact?.districts,
    detail: impact ? `${impact.lots.length} 处接入点中断${type === 'pipe' ? '供水' : '供电'}，等候技工到场和备件。`
      : '一段车道暂停通行，私家车重新规划路线，公交降速通行。',
  }
  urban.incidents.unshift(incident)
  if (affected) affected.exposure.incidentId = incident.id
  record('incident', incident.title, incident.detail, incident.affected, { incidentId: incident.id })
  context.onIncident?.(incident, Boolean(payload.summarized))
  return incident
}

function resolveIncident(context, incident) {
  const { state, record } = context
  const urban = state.urban
  const crew = Object.keys(incident.laborBy ?? {})
  if (incident.networkEdge) {
    repairUtility(state, incident.networkEdge, {
      time: state.time,
      crew: crew.map(id => ({ id, name: state.residents.find(person => person.id === id)?.name ?? id })),
      parts: incident.partsUsed ? (incident.type === 'pipe' ? '管线' : '设备') : null,
      supplied: incident.partProof ?? null,
    })
  } else {
    urban.blocked = urban.blocked.filter(id => id !== incident.segmentId)
    urban.revision += 1
  }
  urban.archive.unshift({ ...incident, resolved: state.time })
  if (urban.archive.length > 28) urban.archive.pop()
  spendTownFunds(state, 'emergency', incident.labor * 0.005 + (incident.partsUsed ? 0.65 : 0))
  const title = incident.type === 'pipe' ? '管线恢复连接' : incident.type === 'power' ? '电网恢复连接' : '道路已恢复通行'
  record('incident', title,
    `${incident.title}处理完毕，受影响服务恢复。`, Object.keys(incident.laborBy ?? {}), { incidentId: incident.id })
}

export function canRepairIncident(person, type) {
  if (person.age < 18 || person.age >= RETIREMENT_AGE || person.kind === 'retired') return false
  const service = places[person.work]?.service
  const utilityQualification = (person.career?.skills?.utility ?? 0) >= 32
  if (type === 'power') return utilityQualification || service === 'energy' || service === 'repair' && /工程师|机械技师/.test(person.role)
  if (type === 'pipe') return utilityQualification || service === 'repair' || service === 'water'
  return service === 'repair' || service === 'order' || service === 'rescue'
}

export function repairSupply(state, incident) {
  if (!incident?.networkEdge) return null
  const item = incident.type === 'pipe' ? 'pipes' : 'fixtures'
  const preferred = incident.type === 'pipe' ? 'waterworks' : 'battery_hub'
  const source = [...new Set([incident.place, preferred, ...repairDepots])].find(id => repairDepots.has(id)
    && state.urban.assets[id]?.active && industryStock(state, id, item) >= repairKit)
  return source ? { source, item } : null
}

export const repairKit = 0.65
const repairDepots = new Set(['waterworks', 'battery_hub', 'construction', 'substation_east', 'substation_south', 'workshop_east'])

export function canTakeRepairShift(state, person, event) {
  return canRepairIncident(person, event.type) && person.needs.health >= 38
    && !(person.medicalLeaveDay > dayOf(state.time)) && !event.affected.includes(person.id)
    && (Boolean(person.work) || state.urban.budget > 45)
}

export function loadRepairPart(context, person, incident, depot, summarized = false) {
  const { state, record } = context
  if (!incident?.networkEdge || incident.partsUsed || !canTakeRepairShift(state, person, incident)) return false
  const item = incident.type === 'pipe' ? 'pipes' : 'fixtures'
  if (person.repairPart?.item === item) return true
  if (!repairDepots.has(depot) || !state.urban.assets[depot]?.active || industryStock(state, depot, item) < repairKit) return false
  if (!summarized && (person.mode !== 'idle' || person.location !== depot
    || Math.hypot(person.x - places[depot].x, person.z - places[depot].z) > Math.max(places[depot].width, places[depot].depth) / 2 + 8)) return false
  if (person.repairPart) receiveIndustryGoods(state, depot, person.repairPart.item, person.repairPart.units)
  const units = useGoods(state, depot, item, repairKit)
  person.repairPart = { source: depot, item, units, time: state.time, residentId: person.id, name: person.name }
  if (!summarized) record('incident', `${person.name}领到了抢修件`, `从${places[depot].name}领取${item === 'pipes' ? '管线' : '电力设备'}。`,
    [person.id], { incidentId: incident.id })
  return true
}

export function addRepairLabor(context, id, person, minutes, summarized = false) {
  const { state } = context
  const event = state.urban.incidents.find(incident => incident.id === id)
  if (!event || minutes <= 0 || !canTakeRepairShift(state, person, event)) return 0
  if (!summarized && (person.mode !== 'idle' || person.action?.effect !== 'repair' || Math.hypot(person.x - event.x, person.z - event.z) > 11)) return 0
  if (event.networkEdge && !event.partsUsed) {
    const part = event.type === 'pipe' ? 'pipes' : 'fixtures'
    if (person.repairPart?.item !== part) return 0
    event.partProof = { ...person.repairPart, installedAt: state.time }
    person.repairPart = null
    event.partsUsed = true
  }
  const worked = Math.min(minutes, event.goal - event.labor)
  if (worked <= 0) return 0
  event.laborBy ??= {}
  event.laborBy[person.id] = (event.laborBy[person.id] ?? 0) + worked
  if (!event.responded.includes(person.id)) event.responded.push(person.id)
  event.labor += worked
  if (person.work && ['worker', 'owner'].includes(person.kind)) person.workAttendance += worked
  else payReserveRepair(state, person, event, worked)
  return worked
}

function fund(context, place, kind, reason, ownerId = null, planning = null) {
  const { state, record } = context
  const urban = state.urban
  const funds = budgetOf(kind)
  if (constructionConnection(place.id, kind) || constructionSlotsFull(urban, kind)) return null
  const use = industrialLandUse(place)
  if (use && !urban.assets[place.id].active && !zoningCheck(state, place.id, use).allowed) return null
  if (urban.projects.some(project => running(project) && project.place === place.id)) return null
  if (!ownerId && urban.budget < funds + constructionReserve) return null
  const owner = ownerId && context.lookup?.(ownerId)
  if (ownerId && (!owner || owner.career.savings < funds)) return null
  const goal = { home: 39000, 'home-repair': 7800, school: 47000, nursery: 16800, health: 41000, care: 32500, renovation: 26000, park: 6900, business: 23000 }[kind]
  const project = {
    id: `project-${urban.nextId++}`, place: place.id, kind, name: place.name,
    title: kind === 'park' ? '白鹭公园新步道' : `${place.name} · ${projectNames[kind]}`,
    district: place.district, reason, funds, ownerId, progress: 0, goal, labor: 0,
    start: state.time, completedAt: null, status: 'building', escrow: 0, landMitigation: Boolean(planning?.landMitigation),
  }
  initProjectWork(project)
  if (!ownerId) {
    project.planning = planning
    spendTownFunds(state, 'projects', funds, project, { place: place.id, projectId: project.id })
  } else investInProject(state, owner, project, funds)
  urban.projects.unshift(project)
  if (urban.projects.length > 36 && urban.projects.at(-1).status === 'complete') urban.projects.pop()
  const authors = planning ? [planning.survey.residentId, planning.approval.residentId] : ownerId ? [ownerId] : []
  record('project', `立项 · ${project.title}`, reason, authors, { projectId: project.id })
  context.onProject?.(project)
  return project
}

export function openBusiness(context, person) {
  const urban = context.state.urban
  const candidates = lots.filter(place => place.privateLot && !urban.assets[place.id].active
    && !constructionConnection(place.id, 'business')
    && !urban.projects.some(project => running(project) && project.place === place.id))
  if (urban.projects.some(project => running(project) && project.ownerId === person.id)) return false
  const lot = candidates.find(place => place.district === places[person.home].district) ?? candidates[0]
  if (!lot) return false
  if (!fund(context, lot, 'business', `${person.name}用积蓄投资开店，预计带来 ${lot.jobs} 个岗位。`, person.id)) return false
  context.milestone(person, '创办商铺', `投资建设${lot.name}，等待竣工后营业。`)
  return true
}

export function commission(context, project) {
  const { state, record, lookup, milestone } = context
  const asset = state.urban.assets[project.place]
  const place = places[project.place]
  project.status = 'complete'
  project.completedAt = state.time
  project.progress = 1
  closeProjectFunds(state, project, project.ownerId ? lookup(project.ownerId) : null)
  if (!asset.active) asset.initialBuild = project
  if (project.kind === 'renovation') {
    if (asset.level < 3 && asset.capacity > 0) asset.capacity = Math.ceil(asset.capacity * 1.18)
    asset.level = Math.min(3, asset.level + 1)
    if (project.landMitigation) {
      state.urban.landUse.protections[project.place] = 0.45
      delete state.urban.landUse.restrictions[project.place]
      const petition = state.urban.landUse.petitions.find(item => item.place === project.place)
      if (petition) petition.status = '隔声与除尘改造完成'
    }
  }
  asset.active = true
  asset.condition = project.kind === 'home-repair' ? 75 : 97
  state.urban.revision += 1
  if (project.ownerId) {
    const owner = lookup(project.ownerId)
    if (owner) {
      asset.ownerId = owner.id
      setMood(owner, 18, 8, '自己的商铺开业了')
      context.scheduleOwnership?.(owner, project.place)
      milestone(owner, '商铺验收', `${place.name}通过验收，开始安排营业岗位。`)
    }
  }
  if (place.beds && project.kind === 'home') context.rehouse(project.place)
  if (project.kind === 'school') context.enroll?.(project.place)
  record('project', `启用 · ${project.title}`, project.kind === 'home-repair' ? '修缮通过验收，原有住房名额维持不变。' : project.kind === 'renovation'
    ? `设施升级到 ${asset.level} 级，可承载 ${asset.capacity} 人。`
    : place.beds ? `新增 ${asset.capacity} 个居住名额。` : '设施已纳入居民的目的地和工作地点。', [], { projectId: project.id })
}

export function refreshPlanning(state) {
  const urban = state.urban
  const previous = new Map(urban.planning.proposals.map(plan => [plan.place, plan]))
  const districtLoad = Object.fromEntries(Object.keys(districts).map(id => [id, {
    people: 0, beds: 0, readyBeds: 0, senior: 0, pupils: 0, school: 0, care: 0, health: 0,
  }]))
  const occupancy = {}
  const youngHouseholds = new Map()
  const nurseryStaff = {}
  for (const person of state.residents) {
    const load = districtLoad[places[person.home].district]
    occupancy[person.home] = (occupancy[person.home] ?? 0) + 1
    if (person.age < 6 || person.pregnancy) youngHouseholds.set(person.home, (youngHouseholds.get(person.home) ?? 0) + 1)
    if (places[person.work]?.service === 'nursery' && canTeach(person) && person.needs.health >= 38) {
      nurseryStaff[person.work] = (nurseryStaff[person.work] ?? 0) + 1
    }
    load.people += 1
    load.pupils += person.age >= 6 && person.age < 18 ? 1 : 0
    load.senior += person.age >= 65 ? 1 : 0
  }
  for (const place of lots) {
    const asset = urban.assets[place.id]
    if (!asset.active) continue
    const load = districtLoad[place.district]
    if (place.beds) {
      load.beds += asset.capacity
      if (asset.condition >= minimumHomeCondition && !constructionConnection(place.id, 'home-repair')) {
        load.readyBeds += Math.max(0, asset.capacity - (occupancy[place.id] ?? 0) - 1)
      }
    }
    if (['school', 'care', 'health'].includes(place.service)) load[place.service] += asset.capacity
  }
  const proposals = []
  const activeNurseries = nurserySites.filter(place => urban.assets[place.id].active)
  const near = (from, to) => Math.hypot(from.x - to.x, from.z - to.z)
  const add = (place, kind, score, reason, landMitigation = false) => {
    const prior = previous.get(place.id)
    proposals.push({
      ...(prior?.kind === kind ? prior : { surveyMinutes: 0, reviewMinutes: 0, survey: null }),
      place: place.id, kind, title: projectNames[kind], score, reason, funds: budgetOf(kind), landMitigation,
    })
  }
  for (const place of lots) {
    const asset = urban.assets[place.id]
    const load = districtLoad[place.district]
    if (place.privateLot || urban.projects.some(project => running(project) && project.place === place.id)) continue
    if (urban.landUse.restrictions[place.id] > state.time && !urban.landUse.protections[place.id]) {
      add(place, 'renovation', 101, '邻近街坊已联名反映扰民，安排隔声、除尘和装卸场地改造。', true)
      continue
    }
    if (place.id === 'landfill_east' && asset.level < 3 && urban.industry.disposed >= landfillCapacity(state) * 0.82) {
      const used = Math.round(urban.industry.disposed / landfillCapacity(state) * 100)
      add(place, 'renovation', 96, `残余废物处置容量已用 ${used}%，需启用预留处置单元。`)
      continue
    }
    if (['food_depot', 'coldstore_south'].includes(place.id) && asset.level < 3 && urban.food.shortageDays >= 4
      && urban.economy.stock.food > foodDemand(state) * 0.66) {
      add(place, 'renovation', 69, '连续多日家庭供餐不足且产地仍有库存，扩充仓储周转能力。')
      continue
    }
    if (asset.active && place.beds && asset.condition < homeRepairThreshold) {
      const occupied = occupancy[place.id] ?? 0
      const shortage = load.readyBeds < Math.max(4, Math.ceil(load.people * 0.06))
      const score = 42 + (homeRepairThreshold - asset.condition) * 0.7 + Math.min(12, occupied * 0.42)
        + (shortage ? 19 : 0) + (youngHouseholds.has(place.id) ? 12 : 0)
      add(place, 'home-repair', score,
        `住宅状况 ${Math.round(asset.condition)}%，住有 ${occupied} 人，本区有 ${load.readyBeds} 个符合验收的可用床位。`)
      continue
    }
    if (place.planned && place.service === 'nursery' && !asset.active) {
      const localNeed = [...youngHouseholds].reduce((total, [id, children]) => total
        + (places[id].district === place.district && near(places[id], place) <= nurseryTravelLimit ? children : 0), 0)
      const localPlaces = activeNurseries.filter(other => other.district === place.district)
      const localCapacity = localPlaces.reduce((total, other) => total + urban.assets[other.id].capacity, 0)
      if (localNeed >= 3 && localNeed > localCapacity) add(place, 'nursery', 71 + Math.min(25, (localNeed - localCapacity) * 2),
        `本区附近有 ${localNeed} 名幼儿或待产需求，已建托育名额 ${localCapacity} 个。`)
      continue
    }
    if (place.service === 'nursery' && asset.active && asset.condition < 47) {
      const capacity = nurseryCapacity(state, place.id, nurseryStaff[place.id] ?? 0)
      const need = [...youngHouseholds].some(([id]) => near(places[id], place) <= nurseryTravelLimit)
      if (need) {
        add(place, 'renovation', 63 + (47 - asset.condition) * 0.65, `本地家庭有托育需求，修复场地和设备。按现有人员最多可开 ${capacity} 个名额。`)
        continue
      }
    }
    if (place.planned && !asset.active) {
      const [score, reason] = {
        home: [(load.people / Math.max(1, load.beds) - 0.75) * 285, `${districts[place.district].name}现有 ${load.people} 位居民，住房名额 ${load.beds} 个。`],
        school: [Math.min(56, load.pupils * 1.8 - load.school), `服务本区 ${load.pupils} 位学龄居民，缩短跨区通学距离。`],
        health: [Math.min(53, load.people * 0.3 - load.health * 1.8), `登记人口 ${load.people} 人，增加社区医疗服务。`],
        care: [Math.min(49, load.senior * 1.75 - load.care * 1.35), `本区有 ${load.senior} 位 65 岁及以上居民，补足照护服务。`],
      }[place.service] ?? [0, '']
      if (score > 15) add(place, place.service, score, reason)
    } else if (asset.active && asset.condition < (asset.level < 3 ? 49 : 39) && (asset.capacity || essentialSites.has(place.id))) {
      add(place, 'renovation', 60 - asset.condition + (essentialSites.has(place.id) ? 22 : 0),
        `设施状态降至 ${Math.round(asset.condition)}%，翻修可${asset.level < 3 && asset.capacity ? '增加容量并' : ''}改善可靠性。`)
    }
  }
  urban.planning.proposals = proposals.sort((a, b) => b.score - a.score)
}

export function civicDay(context, initial = false) {
  const { state, random } = context
  const urban = state.urban
  if (initial) {
    fund(context, places.park, 'park', '老镇公共空间负荷偏高，先改善步道与休憩区。')
    if (fund(context, places.west_school, 'school', '西园本区通学配套工程，开镇前已纳入公共设施计划。')) {
      urban.lastFundingDay = dayOf(state.time)
    }
  } else {
    for (const [id, asset] of Object.entries(urban.assets)) {
      const residential = Boolean(places[id].beds)
      if (asset.active) asset.condition = Math.max(22, asset.condition - (residential ? 0.024 + random() * 0.016 : 0.030 + random() * 0.038))
    }
    ageNetwork(state)
  }
  refreshPlanning(state)
}

function townPlanner(person) {
  return person.work === 'townhall' && person.age >= 18 && person.age < RETIREMENT_AGE && person.kind === 'worker'
}

function formalPlanningDuty(person) {
  if (/规划/.test(person.role)) return 'survey'
  if (/镇长|镇务助理/.test(person.role)) return 'review'
  return null
}

export function planningDuty(person, state) {
  if (!townPlanner(person)) return null
  const duty = formalPlanningDuty(person)
  if (duty || !state || (person.career.skills?.civic ?? 0) < 24) return duty
  const day = dayOf(state.time)
  const team = state.residents.filter(member => townPlanner(member) && member.needs.health >= 38
    && !(member.medicalLeaveDay > day))
  const vacant = ['survey', 'review'].filter(kind => !team.some(member => formalPlanningDuty(member) === kind))
  const reserves = team.filter(member => !formalPlanningDuty(member) && (member.career.skills?.civic ?? 0) >= 24)
  return vacant[reserves.indexOf(person)] ?? null
}

export function planningBlock(state, plan, at = state.time) {
  const { urban } = state
  const connection = constructionConnection(plan.place, plan.kind)
  if (connection) return connection
  if (urban.budget < plan.funds + constructionReserve) return '待预算'
  if (constructionSlotsFull(urban, plan.kind)) return '待施工名额'
  if (dayOf(at) - urban.lastFundingDay < 9) return '待下一轮审议'
  return ''
}

export function planningOffers(state, person, reachable = () => true) {
  const duty = planningDuty(person, state)
  if (!duty || person.medicalLeaveDay > dayOf(state.time)) return []
  const review = duty === 'review'
  return state.urban.planning.proposals
    .filter(plan => review ? plan.survey && plan.survey.residentId !== person.id && !planningBlock(state, plan)
      : !plan.survey && !constructionConnection(plan.place, plan.kind)
        && (plan.kind !== 'home-repair' || !constructionSlotsFull(state.urban, plan.kind)))
    .filter(plan => reachable(review ? 'townhall' : plan.place, planningMinutes[duty] + 9))
    .slice(0, 3)
    .map(plan => ({
      id: `plan-${duty}-${plan.place}`,
      planningPlace: plan.place, duty, destination: review ? 'townhall' : plan.place,
      label: (review ? '审议' : '实地勘查') + places[plan.place].name + (review ? '立项' : ''),
      source: plan.reason, duration: planningMinutes[duty] + 9, bonus: 55 + Math.min(20, plan.score * 0.18),
      nodeId: review ? 'civic-review' : 'civic-survey',
    }))
}

export function creditPlanning(context, person, option, minutes, summarized = false) {
  const { state, record } = context
  const duty = planningDuty(person, state)
  if (!duty || duty !== option.duty || minutes <= 0 || person.medicalLeaveDay > dayOf(state.time)) return 0
  const proposals = state.urban.planning.proposals
  const plan = proposals.find(item => item.place === option.planningPlace)
  const review = duty === 'review'
  const destination = review ? 'townhall' : plan?.place
  if (!plan || review !== Boolean(plan.survey) || option.destination !== destination) return 0
  if (!summarized && (person.mode !== 'idle' || person.location !== destination || person.action !== option
    || Math.hypot(person.x - places[destination].entrance.x, person.z - places[destination].entrance.z) > 13)) return 0
  if (review && (plan.survey.residentId === person.id || planningBlock(state, plan)
    || !operational(state, 'townhall', summarized ? dayOf(state.time) * DAY_MINUTES + 720 : state.time))) return 0
  if (!review && state.urban.weather.kind === 'storm') return 0
  const key = review ? 'reviewMinutes' : 'surveyMinutes'
  const worked = Math.min(minutes, planningMinutes[duty] - plan[key])
  if (worked <= 0) return 0
  person.workAttendance += worked
  plan[key] += worked
  if (plan[key] < planningMinutes[duty]) return worked
  const proof = { residentId: person.id, name: person.name, time: state.time, summarized, minutes: plan[key] }
  if (review) {
    const project = fund(context, places[plan.place], plan.kind, plan.reason, null, { survey: plan.survey, approval: proof, landMitigation: plan.landMitigation })
    if (project) {
      state.urban.lastFundingDay = dayOf(state.time)
      proposals.splice(proposals.indexOf(plan), 1)
    }
  } else {
    plan.survey = proof
    record('project', `勘查 · ${places[plan.place].name}`, `${person.name}提交${plan.title}方案。${plan.reason}`, [person.id])
  }
  return worked
}

export function civicTick(context, summarized = false) {
  const { state, random } = context
  const urban = state.urban
  if (state.time >= urban.weather.until) changeWeather(context)
  if (state.time >= urban.nextTrafficAt) {
    const coverage = Object.keys(districts).reduce((sum, id) => sum + securityCondition(state, id), 0) / Object.keys(districts).length
    const chance = 0.26 + urban.weather.severity * 0.45 + Math.min(0.22, urban.trafficIndex / 150) - 0.10 * coverage
    if (random() < chance) announceIncident(context, 'traffic', { summarized, natural: true })
    urban.nextTrafficAt = state.time + interval(random, 1060 / (1 + urban.weather.severity))
  }
  if (state.time >= urban.nextPipeAt) {
    const weakest = Math.min(...Object.entries(urban.network.lines).filter(([id]) => id.startsWith('water')).map(([, line]) => line.condition))
    if (random() < (100 - weakest) / 142 + urban.weather.severity * 0.19) announceIncident(context, 'pipe', { summarized })
    urban.nextPipeAt = state.time + interval(random, 3800 / (1 + urban.weather.severity))
  }
  if (state.time >= urban.nextPowerAt) {
    const weakest = Math.min(...Object.entries(urban.network.lines).filter(([id]) => id.startsWith('power')).map(([, line]) => line.condition))
    if (random() < (100 - weakest) / 185 + urban.weather.severity * 0.24) announceIncident(context, 'power', { summarized })
    urban.nextPowerAt = state.time + interval(random, 5400 / (1 + urban.weather.severity))
  }
  for (const event of urban.incidents) if (state.time >= event.until && event.labor < event.goal) {
    event.until = state.time + (summarized ? DAY_MINUTES : 95)
    if (!summarized) context.reassignIncident?.(event)
  }
  resolveCompletedIncidents(context)
}

export function resolveCompletedIncidents(context) {
  if (!context.state.urban.incidents.some(event => event.labor >= event.goal)) return
  context.state.urban.incidents = context.state.urban.incidents.filter(event => {
    if (event.labor < event.goal) return true
    resolveIncident(context, event)
    return false
  })
}
