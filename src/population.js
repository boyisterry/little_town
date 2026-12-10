import { agriculturalLand, places, districts, residents as legacyResidents } from './world-data.js'
import { DAY_MINUTES, YEAR_DAYS, INITIAL_POPULATION, RETIREMENT_AGE, dailyChance, deathRisks } from './demographic-rates.js'
import { payFamilySupport, payTaxedIncome } from './town-finance.js'
import { rolesAt, staffingFloor, continuityStaff, harborRoles } from './occupations.js'
import { harborId } from './port-data.js'
import { escortAge, hasSchoolHandoff, schoolEligible, schoolTeacherAvailable } from './family-care.js'
import { utilityConnection } from './utility-network.js'
import { advanceDevelopment, adultPathDecision, adultPathNames, growthEvent,
  recordGuardianLoss, seededUnit } from './resident-development.js'
import { beginVocational, enforceRetirement, executeCareerAction, initCareer, marketPostings, recognizeWork, shareForHousing,
  trainingAvailable, vocationalAvailable } from './career-market.js'
import { familyBirthChance, familyCareCapacity, familyHousingOpportunity, familyOutlook, minimumHomeCondition, reviewFamilyPlans,
  settleFamilyGrants, settleNurseryEnrollment, updatePopulationPolicy } from './population-policy.js'
import { conceptionMinAge, conceptionAgeLimit, fertilityReport, observeExpectedBirth, observeFertilityDay,
  observeLiveBirth, observeWomanDay, pregnancyDays } from './fertility.js'
import { agriculturalCooperatives } from './food-chain.js'

const venues = Object.values(places)
const openingVenues = venues.filter(place => !place.urbanExtension)
const initialHomes = openingVenues.filter(place => place.beds && !place.planned)
const surnames = '林 唐 何 周 徐 顾 罗 孟 夏 陈 宋 沈 许 苏 白 高 陆 赵 李 王 张 刘 杨 黄 孙 吴 郑 冯 钱 姜 蒋 韩 任 钟 石 段 温 范 程 叶 贺 方 梁 陶 谢 江 彭 卓 邵 翟 魏 潘 雷 萧'.split(' ')
const givenNames = '知远 青禾 向晚 予安 星遥 明川 可颂 望舒 子墨 安然 嘉禾 明月 舒云 晨阳 笙仪 春晓 文琢 晓星 维舟 长乐 景和 听雨 一宁 怀瑾 秋原 宁溪 南乔 若川 知夏 乐宁 宜年 采薇 时晴 成思 嘉树 星野 嘉言 星河 想容 守朴 伊水 念慈 逢春 初九 青岩 木兰 雨宸 郁兰 小野 恩和 启光 初禾 岚夕 锦心 见山 秋水 之洲 寻常 晏宁 暮云 知行 立恒'.split(' ')
const interests = { 阅读: 'library', 摄影: 'plaza', 跑步: 'park', 园艺: 'garden', 烘焙: 'bakery', 绘画: 'plaza', 音乐: 'park', 手作: 'market', 运动: 'park', 美食: 'restaurant', 散步: 'park', 棋艺: 'cafe', 公益: 'townhall', 自然: 'garden', 咖啡: 'cafe', 科学: 'library' }
const colors = ['#c67472', '#549e85', '#557aa9', '#cf934b', '#966eb0', '#c88d70', '#6b9669', '#4c9aa1', '#bd7193', '#c2a34c']
const skin = ['#f3c39e', '#ebba99', '#d7a17a', '#ecc5a6', '#f6ccad']
const hair = ['#372d30', '#4b3430', '#574031', '#302a31']
const styles = ['short', 'bob', 'bun', 'cap', 'glasses', 'braid']
const schools = venues.filter(place => place.service === 'school')
const coreAges = [35, 32, 42, 10, 11, 48, 40, 35, 38, 56, 25, 28, 44, 31, 69, 36, 51, 9, 71]
const femaleCore = new Set(['wen', 'he', 'xing', 'chun', 'xia', 'alian', 'zhixia', 'keke', 'leyou', 'su', 'alan', 'ya'])

const clamp = (x, low = 0, high = 100) => Math.min(high, Math.max(low, x))
const choose = (array, random) => array[Math.floor(random() * array.length)]
const ageRank = (age) => age < 16 ? 0 : age < 60 ? 1 : 2
const like = (a, b) => a.interests.some(item => b.interests.includes(item)) ? 1 : 0
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const openingDistance = (a, b) => distance(a.planPosition, b.planPosition)
const familyTypes = new Set(['伴侣', '父母', '子女', '手足', '监护人', '被照护人', '家人'])

export function randomSource(seed) {
  const random = () => {
    random.value = (random.value + 0x6D2B79F5) >>> 0
    let next = random.value
    next = Math.imul(next ^ (next >>> 15), next | 1)
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296
  }
  random.value = seed >>> 0
  return random
}

export function stageOf(age) {
  return age < 6 ? 'child' : age < 18 ? 'student' : age < RETIREMENT_AGE ? 'adult' : 'retired'
}

export const stageNames = { child: '幼儿', student: '在学年龄', adult: '成年人', retired: '长者' }
export const ageBands = [
  [0, 6, '0–5 岁'], [6, 16, '6–15 岁'], [16, 25, '16–24 岁'],
  [25, 40, '25–39 岁'], [40, 60, '40–59 岁'], [60, 75, '60–74 岁'], [75, Infinity, '75 岁及以上'],
]

function nameFor(random, surname) {
  return (surname || choose(surnames, random)) + choose(givenNames, random)
}

function traits(random) {
  return {
    resilience: 0.23 + random() * 0.73, sociability: 0.15 + random() * 0.83,
    ambition: random(), family: random(), partnership: random(), caution: random(),
  }
}

function profileFor(id, name, age, sex, random, birthDay) {
  const hobbies = Object.keys(interests)
  const one = choose(hobbies, random)
  const two = choose(hobbies.filter(value => value !== one), random)
  return {
    id, name, age, sex, birthDay, kind: stageOf(age), role: '镇上居民', work: null, home: null,
    interests: [one, two], interestPlaces: [interests[one], interests[two]],
    color: choose(colors, random), skin: choose(skin, random),
    hair: age >= 67 ? '#bbb5ac' : choose(hair, random),
    hairStyle: choose(styles, random), friendIds: [],
    car: age >= 18 && age < 80 && random() < 0.24,
    traits: traits(random), parents: [], children: [], partnerId: null,
  }
}

function selectNear(home, candidates, random, load = {}) {
  const origin = places[home]
  const ranked = candidates.map(place => [place, openingDistance(place, origin) + (load[place.id] ?? 0) / (place.jobs || 10) * 30
    + random() * 40]).sort((a, b) => a[1] - b[1])
  return ranked[0]?.[0]
}

function seedOccupation(person, load, random) {
  const stage = stageOf(person.age)
  if (stage === 'child') {
    const nursery = person.age >= 3 ? selectNear(person.home, openingVenues.filter(place => place.service === 'nursery' && !place.planned), random) : null
    Object.assign(person, { kind: stage, role: nursery ? '托育儿童' : '学龄前儿童', work: nursery?.id ?? null })
    return
  }
  if (stage === 'student') {
    const school = selectNear(person.home, openingVenues.filter(place => schoolEligible(place, person.age) && !place.planned), random)
    Object.assign(person, { kind: stage, role: person.age < 12 ? '小学生' : '在校生', work: school.id })
    return
  }
  if (stage === 'retired') {
    Object.assign(person, { kind: 'retired', role: '退休居民' })
    return
  }
  const available = openingVenues.filter(place => !place.planned && place.jobs > (load[place.id] ?? 0))
  const job = person.age >= 20 && random() > 0.095 ? selectNear(person.home, available, random, load) : null
  Object.assign(person, { kind: job ? 'worker' : 'adult', work: job?.id ?? null, role: job ? choose(rolesAt(job), random) : '待业居民' })
  if (job) load[job.id] = (load[job.id] ?? 0) + 1
}

export function seedPopulation(random) {
  const people = legacyResidents.map((profile, index) => ({
    ...profile, age: coreAges[index], sex: femaleCore.has(profile.id) ? '女' : '男',
    birthDay: -coreAges[index] * YEAR_DAYS - Math.floor(random() * YEAR_DAYS),
    traits: traits(random), parents: [], children: [], partnerId: null,
  }))
  const usedNames = new Set(people.map(person => person.name))
  const ageCounts = [86, 304, 110]
  for (const person of people) ageCounts[ageRank(person.age)] -= 1
  const unassigned = []
  ageCounts.forEach((count, rank) => {
    for (let index = 0; index < count; index += 1) {
      const age = rank === 0 ? Math.floor(random() * 16)
        : rank === 1 ? 16 + Math.floor(random() * 44)
          : 60 + Math.floor(Math.pow(random(), 1.65) * 36)
      let name = nameFor(random)
      while (usedNames.has(name)) name = nameFor(random)
      usedNames.add(name)
      const person = profileFor(`r${people.length + unassigned.length + 1}`, name, age,
        random() < 0.505 ? '女' : '男', random, -age * YEAR_DAYS - Math.floor(random() * YEAR_DAYS))
      unassigned.push(person)
    }
  })
  const occupied = {}
  const jobCounts = {}
  for (const person of people) {
    occupied[person.home] = (occupied[person.home] ?? 0) + 1
    if (person.work && person.kind === 'worker') jobCounts[person.work] = (jobCounts[person.work] ?? 0) + 1
  }
  const house = (size) => {
    const withSpace = initialHomes.filter(home => (occupied[home.id] ?? 0) + size <= home.beds)
    return choose(withSpace, random)?.id ?? initialHomes[0].id
  }
  const move = (person, home) => {
    person.home = home
    occupied[home] = (occupied[home] ?? 0) + 1
  }
  const adults = unassigned.filter(person => person.age >= 18)
  const couples = []
  for (const person of adults) {
    if (person.home) continue
    const partner = person.age >= 22 && person.traits.partnership > 0.27 && random() < 0.71
      ? adults.find(other => other !== person && !other.home && other.sex !== person.sex && other.age >= 22
        && Math.abs(other.age - person.age) <= 10 && other.traits.partnership > 0.27)
      : null
    const home = house(partner ? 2 : 1)
    move(person, home)
    if (partner) {
      move(partner, home)
      person.partnerId = partner.id
      partner.partnerId = person.id
      couples.push([person, partner])
    }
  }
  for (const child of [...people.filter(person => person.age < 18), ...unassigned.filter(person => person.age < 18)]) {
    const valid = (adult) => adult.age - child.age >= 20 && adult.age - child.age <= 48 && adult.children.length < 3
    const families = couples.filter(pair => pair.every(valid) && (occupied[pair[0].home] ?? 0) < places[pair[0].home].beds)
    const guardians = child.home
      ? people.filter(adult => adult.home === child.home && valid(adult)).slice(0, 2)
      : choose(families, random) || [choose(adults.filter(adult => valid(adult) && (occupied[adult.home] ?? 0) < places[adult.home].beds), random)].filter(Boolean)
    if (!child.home) move(child, guardians[0]?.home ?? house(1))
    for (const adult of guardians) {
      child.parents.push(adult.id)
      adult.children.push(child.id)
    }
  }
  const labour = adults.filter(person => person.age < 60 && !person.work)
  const reserve = (id, target) => {
    const site = places[id]
    const roles = rolesAt(site)
    let assigned = jobCounts[id] ?? 0
    if (assigned >= target) return
    const near = labour.filter(person => !person.work).sort((a, b) => openingDistance(places[a.home], site) - openingDistance(places[b.home], site))
    for (const person of near.slice(0, target - assigned)) {
      Object.assign(person, { kind: 'worker', work: id, role: roles[assigned % roles.length] })
      assigned++
    }
    jobCounts[id] = assigned
  }
  for (const [id, minimum] of Object.entries(continuityStaff)) reserve(id, minimum)
  const employmentTargets = Object.entries(staffingFloor)
  const rounds = Math.max(...Object.values(staffingFloor))
  for (let slot = 1; slot <= rounds; slot++) {
    for (const [id, target] of employmentTargets) reserve(id, Math.min(slot, target))
  }
  for (const person of unassigned) if (!person.work) seedOccupation(person, jobCounts, random)
  return people.concat(unassigned)
}

export function bond(a, b, aKind, bKind = aKind, strength = 52) {
  if (!a || !b || a === b) return
  a.relationTypes[b.id] = aKind
  b.relationTypes[a.id] = bKind
  const next = clamp(strength)
  a.relationships[b.id] = next
  b.relationships[a.id] = next
}

export function deepen(a, b, delta, kind = '朋友') {
  const previous = (a.relationships[b.id] ?? b.relationships[a.id] ?? 17)
  bond(a, b, a.relationTypes[b.id] || kind, b.relationTypes[a.id] || kind, previous + delta)
}

export function seedRelations(residents, lookup) {
  const blocks = new Map()
  const workers = new Map()
  for (const person of residents) {
    if (!blocks.has(person.home)) blocks.set(person.home, [])
    blocks.get(person.home).push(person)
    if (person.work) {
      if (!workers.has(person.work)) workers.set(person.work, [])
      workers.get(person.work).push(person)
    }
    for (const id of person.friendIds) {
      const friend = lookup(id)
      if (friend && !person.relationTypes[id]) bond(person, friend, '朋友', '朋友', 55)
    }
    for (const id of person.parents) bond(person, lookup(id), '父母', '子女', 86)
    if (person.partnerId) bond(person, lookup(person.partnerId), '伴侣', '伴侣', 78)
  }
  for (const person of residents) {
    const siblings = new Set(person.parents.flatMap(id => lookup(id)?.children ?? []))
    for (const id of siblings) if (id !== person.id) bond(person, lookup(id), '手足', '手足', 72)
    for (const [peers, type, score] of [[blocks.get(person.home), '邻居', 28], [workers.get(person.work), person.age < 18 ? '同学' : '同事', 34]]) {
      if (!peers) continue
      const index = peers.indexOf(person)
      for (let step = 1; step <= Math.min(2, peers.length - 1); step += 1) {
        const peer = peers[(index + step) % peers.length]
        if (!person.relationTypes[peer.id]) bond(person, peer, type, type, score)
      }
    }
  }
}

export function lifeState(profile) {
  return {
    relationTypes: {}, timeline: [], mood: { value: 57, stress: 24, alarm: 0, worry: 0, label: '平静', reason: '日常生活' },
    grief: 0, setback: 0, pregnancy: null, lastChildDay: -9999, marriedDay: profile.partnerId ? -999 : null,
    education: profile.age >= 18 ? 50 : Math.max(0, (profile.age - 6) * 4),
    career: { days: 0, savings: 30 + profile.age * 1.6, level: 0 },
    exposure: { road: 0, outside: 0, injury: 0 }, workAttendance: 0, incidentMemory: [], commitments: {},
  }
}

export function noteLife(person, time, title, detail) {
  person.timeline.unshift({ time, title, detail })
  if (person.timeline.length > 64) person.timeline.pop()
}

export function moodOf(person) {
  const { value, stress } = person.mood
  if (person.grief > 37) return '悲伤'
  if (person.mood.alarm > 36) return '警觉'
  if (person.mood.worry > 34) return '担忧'
  if (stress > 70) return '焦虑'
  if (person.needs.social < 29 && value < 54) return '孤独'
  if (value >= 72) return '愉快'
  if (value <= 33) return '低落'
  return '平静'
}

export function setMood(person, value, stress, reason) {
  person.mood.value = clamp(person.mood.value + value)
  person.mood.stress = clamp(person.mood.stress + stress)
  if (reason) person.mood.reason = reason
  person.mood.label = moodOf(person)
}

export function updateMood(person, minutes, env) {
  const need = person.needs
  const target = clamp(0.16 * need.energy + 0.17 * (100 - need.hunger) + 0.21 * need.social
    + 0.19 * need.fulfillment + 0.25 * need.health + 6 - person.grief * 0.37 - person.setback * 0.13
    + ((person.provisions?.dietScore ?? 0.6) - 0.6) * 8 - (person.provisions?.thirst ?? 0) * 0.035
    - (env.nuisance ?? 0) * 12 - (env.housingWear ?? 0) * 13 - (env.clothingShort ? 3 : 0) - (env.essentialsShort ? 2.8 : 0))
  const pressure = clamp((100 - target) * 0.57 + (env.waterOff ? 25 : 0) + (env.powerOff ? 12 : 0)
    + (env.foodShort ? 17 : 0) + (env.cold ? env.clothingShort ? 11 : 6 : 0) + (env.severe && person.mode !== 'idle' ? 14 : 0)
    + (env.nuisance ?? 0) * 15)
  person.mood.alarm = (person.mood.alarm ?? 0) * Math.exp(-minutes / 85)
  person.mood.worry = (person.mood.worry ?? 0) * Math.exp(-minutes / 310)
  const blend = Math.min(0.25, minutes / 100)
  setMood(person, (target - person.mood.value) * blend, (pressure - person.mood.stress) * blend)
}

export function seedOpeningStaff(context) {
  const { state, milestone } = context
  const counts = {}
  for (const resident of state.residents) {
    if (resident.work && resident.kind === 'worker') counts[resident.work] = (counts[resident.work] ?? 0) + 1
  }
  const vacancies = Object.entries(staffingFloor).sort(([a, left], [b, right]) => (counts[a] ?? 0) / left - (counts[b] ?? 0) / right)
  for (const [id, minimum] of vacancies) {
    if (!state.urban.assets[id]?.active) continue
    const lot = places[id]
    let missing = minimum - (counts[id] ?? 0)
    if (missing <= 0) continue
    const portMinimum = person => Math.max(2, continuityStaff[person.work] ?? 3)
    const canTransferToPort = person => id === harborId && /采购员|质检员|货运司机|调度员/.test(person.role)
      && counts[person.work] > portMinimum(person) && (counts[harborId] ?? 0) < 4
    const canTransferToSchool = person => ['school', 'nursery'].includes(lot.service) && (counts[id] ?? 0) < (continuityStaff[id] ?? 2)
      && ['civic', 'library'].includes(places[person.work]?.service)
      && counts[person.work] > (continuityStaff[person.work] ?? staffingFloor[person.work] ?? 2) + 1
    const eligible = state.residents.filter(person => person.age >= 18 && person.age < 60 && /^r\d+$/.test(person.id)
      && (person.kind === 'adult' || (['market', 'meal', 'park', 'library'].includes(places[person.work]?.service)
        && counts[person.work] > Math.max(3, staffingFloor[person.work] ?? 0)) || canTransferToPort(person) || canTransferToSchool(person))
      && (!person.trip && !person.action || person.mode === 'idle'
        && (person.kind === 'adult' || canTransferToSchool(person) && ['sleep', 'rest', 'leisure'].includes(person.activityKind)))
      && !person.siteTask);
    eligible.sort((a, b) => Number(a.kind !== 'adult') - Number(b.kind !== 'adult')
      || openingDistance(places[a.home], lot) - openingDistance(places[b.home], lot))
    for (const person of eligible) {
      if (missing <= 0) break
      if (person.work && !canTransferToPort(person) && !canTransferToSchool(person)
        && counts[person.work] <= Math.max(3, staffingFloor[person.work] ?? 0)) continue
      const schoolRole = canTransferToSchool(person) ? lot.service === 'nursery' ? '托育助理' : '校务人员' : null
      if (person.work) counts[person.work] -= 1
      const roles = rolesAt(lot)
      const harborRole = id === harborId ? harborRoles.find(role => !harborCrew(state).some(crew => crew.role === role && crew.age < 59)) : null
      Object.assign(person, { work: id, kind: 'worker', role: harborRole ?? schoolRole ?? roles[(minimum - missing) % roles.length] })
      counts[id] = (counts[id] ?? 0) + 1
      missing -= 1
      milestone(person, '工作', `入职${lot.name}，成为${person.role}。`)
    }
  }
  for (const role of harborRoles) {
    const crew = harborCrew(state)
    if (crew.some(person => person.role === role && person.age < 59)) continue
    const candidate = crew.find(person => person.role !== role && person.age < 59 && person.career.days >= 35
      && person.career.lastPay?.place === harborId && (!harborRoles.includes(person.role)
        || crew.some(other => other !== person && other.role === person.role && other.age < 59)))
    if (!candidate) continue
    candidate.role = role
    milestone(candidate, '岗位交接', `完成港务轮岗并接任${role}。`)
  }
  for (const [id, plot] of Object.entries(agriculturalLand)) {
    const source = agriculturalCooperatives[plot.use]
    const staff = state.residents.filter(person => person.work === source && person.kind === 'worker' && person.age < 60)
    if (staff.length < 3) continue
    const [worker] = staff.sort((a, b) => a.children.length - b.children.length || Number(b.car) - Number(a.car)
      || openingDistance(places[a.home], places[id]) - openingDistance(places[b.home], places[id]))
    Object.assign(worker, { work: id, role: rolesAt(places[id])[0] })
    milestone(worker, '岗位调配', `从${places[source].name}调到同一合作社的${plot.name}。`)
  }
}

const harborCrew = state => state.residents.filter(person => person.work === harborId && person.kind === 'worker' && person.age < 60)

function schoolAssignmentSafe(state, person) {
  if (hasSchoolHandoff(person)) return false
  if (state.era) return true
  const evacuation = person.evacuation
  return person.mode === 'idle' && person.location === person.home && !person.onRoad && !person.trip && !person.siteTask
    && !(evacuation && (evacuation.following || evacuation.placedAt == null))
    && !(person.activityUntil > state.time && ['study', 'work', 'escort', 'project', 'repair',
      'planning', 'food-haul', 'industry-haul', 'evacuation'].includes(person.action?.kind ?? person.activityKind))
}

function settleSchoolEnrollment(context, allowTransfers = false) {
  const { state, careerSiteOpen, routeDistance, milestone } = context
  const day = Math.floor(state.time / DAY_MINUTES)
  const occupied = new Map()
  const teachers = new Set()
  for (const person of state.residents) {
    const id = person.work
    const supervised = person.schoolCare?.phase === 'school' ? person.schoolCare.school : null
    if (places[id]?.service === 'school') {
      if (person.kind === 'student' || supervised === id) occupied.set(id, (occupied.get(id) ?? 0) + 1)
      if (!teachers.has(id) && schoolTeacherAvailable(context, person, day)) teachers.add(id)
    }
    if (supervised !== id && places[supervised]?.service === 'school') occupied.set(supervised, (occupied.get(supervised) ?? 0) + 1)
  }
  const sites = schools.filter(({ id }) => teachers.has(id) && careerSiteOpen(id, day * DAY_MINUTES + 720))
  const enrol = (person, site, title) => {
    const prev = person.work
    if (person.kind === 'student' && occupied.has(prev)) occupied.set(prev, occupied.get(prev) - 1)
    occupied.set(site.id, (occupied.get(site.id) ?? 0) + 1)
    Object.assign(person, { kind: 'student', work: site.id, role: person.age < 12 ? '小学生' : '中学生' })
    delete person.schoolReturnPending
    milestone(person, title, title === '转学' ? `转到有学额且通勤更短的${site.name}。` : `在${site.name}获得学额。`)
  }
  const best = (person, accept = () => true) => sites.flatMap(site => {
    if (!schoolEligible(site, person.age) || (occupied.get(site.id) ?? 0) >= state.urban.assets[site.id].capacity || !accept(site)) return []
    const distance = routeDistance(person.home, site.id)
    return Number.isFinite(distance) ? [{ site, distance }] : []
  }).sort((a, b) => a.distance - b.distance)[0]
  const transfers = []
  for (const person of state.residents) {
    if (person.age < 6 || person.age >= 18) continue
    const returning = person.schoolReturnPending && person.role === '暂离工作或学业' && person.setback < 24
    if ((!returning && person.kind !== 'student') || !schoolAssignmentSafe(state, person)) continue
    if (!returning && schoolEligible(places[person.work], person.age)) {
      if (allowTransfers && !state.urban.assets[person.work].initialBuild) transfers.push(person)
      continue
    }
    const choice = best(person)
    if (choice) enrol(person, choice.site, returning ? '复学' : person.age < 12 ? '入学' : '升学')
    else if (!returning && person.work) {
      if (occupied.has(person.work)) occupied.set(person.work, occupied.get(person.work) - 1)
      person.work = null
    }
  }
  // Commissioning only adds supply. Protect today's pupils and wait for an actual shorter route, staff and a spare seat.
  for (const person of transfers) {
    const from = routeDistance(person.home, person.work)
    if (!Number.isFinite(from)) continue
    const choice = best(person, site => site.district === places[person.home].district && state.urban.assets[site.id].initialBuild)
    if (choice && choice.distance + 15 < from) enrol(person, choice.site, '转学')
  }
}

function lifeAgeTransition(person, context) {
  const { state, milestone } = context
  const previous = person.age
  person.age = Math.floor((Math.floor(state.time / DAY_MINUTES) - person.birthDay) / YEAR_DAYS)
  if (person.age === previous) {
    enforceRetirement(context, person)
    return
  }
  const transition = advanceDevelopment(person, state.time)
  if (transition && person.age === 3 && !person.interests.length) {
    const hobbies = ['阅读', '绘画', '手作', '音乐', '运动', '自然']
    const practiced = { 绘画: 'agency', 手作: 'agency', 音乐: 'trust', 阅读: 'curiosity', 运动: 'security', 自然: 'curiosity' }
    person.interests = hobbies.sort((a, b) => hobbyWeight(b) - hobbyWeight(a)).slice(0, 2)
    person.interestPlaces = person.interests.map(hobby => interests[hobby])
    function hobbyWeight(hobby) {
      return seededUnit(person.development.seed, `兴趣:${hobby}`) + transition.inherited[practiced[hobby]] * 0.46
    }
  }
  if (person.age === 3) {
    // Enrollment below uses verified staff and places freed by children aging out today.
    Object.assign(person, { kind: 'child', work: null, role: '家中照护' })
    milestone(person, '进入学龄前阶段', '先由家中照护，等待有照护员和可达名额的托育安排。')
  } else if (person.age === 6) {
    // The old assignment can still be needed for an in-flight handoff. Registration runs separately.
    Object.assign(person, { kind: 'student', role: '小学生' })
    milestone(person, '进入小学年龄', '原有接送先交接完毕，再根据实际学额安排上学。')
  } else if (person.age === 12 && person.kind === 'student') {
    person.role = '中学生'
    milestone(person, '进入中学年龄', '年龄组和学习选择已更新；保留仍适合的校区和未完成的接送。')
  } else if (person.age === 18) {
    // Decide after the day's compulsory exits, so seats and vacancies reflect the new cohort.
    delete person.schoolReturnPending
    Object.assign(person, { work: null, kind: 'adult', role: '待业居民' })
    return 'adult-path'
  } else if (person.age === 23 && person.kind === 'student' && person.development.program
    && person.development.program.completedAt == null && person.development.program.leftAt == null) {
    person.development.program.leftAt = state.time
    Object.assign(person, { work: null, kind: 'adult', role: '待业居民' })
    milestone(person, '离开职业工坊', '本次进修期限已结束，保留实际学习记录，重新安排工作或培训。')
  } else enforceRetirement(context, person)
}

const vocationalCampus = 'south_school'

function chooseAdultPath(person, context) {
  const { state, lookup, milestone } = context
  initCareer(person)
  const route = context.routeDistance(person.home, vocationalCampus)
  const available = vocationalAvailable(context, person)
  const workplaceLesson = trainingAvailable(context, person)
  const vacancies = new Set(marketPostings(state).filter(posting => context.routeDistance(person.home, posting.place) <= 220).map(posting => posting.place)).size
  const sponsor = shareForHousing(state, person, lookup)
  const care = person.children.map(lookup).some(child => child?.age < escortAge && child.home === person.home)
  const path = adultPathDecision(person, { studyAvailable: available, trainingAvailable: workplaceLesson, jobs: Math.min(1, vacancies / 8),
    campusAccess: Number.isFinite(route) ? Math.max(0, 1 - route / 300) : 0, supportAvailable: Boolean(sponsor), careAvailable: care,
    libraryAvailable: state.urban.assets.library_west.active && Number.isFinite(context.routeDistance(person.home, 'library_west')),
    businessAvailable: person.career.savings >= 140 && venues.some(place => place.privateLot && !state.urban.assets[place.id].active) })
  const { chosen } = path
  person.development.path = { time: state.time, ...path, scheme: 'labor', place: chosen === 'furtherStudy' ? vocationalCampus : null, nearbyVacancies: vacancies,
    reason: !available ? '职业工坊的道路、带教老师或剩余学额暂未满足入学条件' : null }
  const roles = { employment: '正在求职', exploration: '正在寻找试岗机会', pause: '暂缓就业', training: '准备职业实训',
    caregiver: '安排家庭照护', selfStudy: '自学中', volunteer: '准备参与社区服务', business: '筹备自营商铺' }
  Object.assign(person, { work: null, kind: 'adult', role: roles[chosen] ?? '待业居民' })
  person.career.focus = chosen
  person.career.eligibleAt = state.time + DAY_MINUTES
  person.career.nextReviewAt = person.career.eligibleAt
  const enrolled = chosen === 'furtherStudy' && beginVocational(context, person)
  milestone(person, '成年', enrolled ? `在${places[vocationalCampus].name}继续升学。` : `成年起步选择 · ${adultPathNames[chosen]}。`)
  if (chosen === 'homeSupport' || chosen === 'offense') {
    executeCareerAction(context, person, { type: chosen === 'homeSupport' ? 'support' : 'offense', sponsor: sponsor?.id }, new Map(), 0)
  }
}

function householdBond(a, b, context, load) {
  const { state, milestone } = context
  if (a.partnerId || b.partnerId || a.parents.includes(b.id) || b.parents.includes(a.id) || a.parents.some(id => b.parents.includes(id))) return
  const day = Math.floor(state.time / DAY_MINUTES)
  a.partnerId = b.id
  b.partnerId = a.id
  a.marriedDay = b.marriedDay = day
  bond(a, b, '伴侣', '伴侣', Math.max(78, a.relationships[b.id] ?? 0))
  if (a.home !== b.home && !b.children.some(id => context.lookup(id)?.age < 18)
    && (load[a.home] ?? 0) < state.urban.assets[a.home].capacity && state.urban.assets[a.home].condition >= minimumHomeCondition
    && utilityConnection('water', a.home, state) && utilityConnection('power', a.home, state)) {
    load[b.home] -= 1
    b.home = a.home
    load[a.home] += 1
  }
  setMood(a, 20, -10, '结成伴侣')
  setMood(b, 20, -10, '结成伴侣')
  milestone(a, '结婚', `与${b.name}在镇政厅登记结婚。`, [a.id, b.id])
  noteLife(b, state.time, '结婚', `与${a.name}在镇政厅登记结婚。`)
  state.demography.marriages += 1
}

function newChild(parent, context, day, load, fertilityDay) {
  const { state, random, lookup, add, milestone } = context
  const partner = lookup(parent.pregnancy.partnerId)
  const id = `r${state.demography.nextResident++}`
  const name = nameFor(random, (partner?.name || parent.name).slice(0, 1))
  const child = add({ ...profileFor(id, name, 0, random() < 0.5 ? '女' : '男', random, day),
    home: parent.home, role: '新生儿', car: false, parents: [parent.id, parent.pregnancy.partnerId] }, true)
  for (const adult of [parent, partner].filter(Boolean)) {
    adult.lastChildDay = day
    for (const sibling of adult.children) {
      const other = lookup(sibling)
      if (other) bond(child, other, '手足', '手足', 73)
    }
    adult.children.push(child.id)
    bond(child, adult, '父母', '子女', 90)
    setMood(adult, 13, 8, '家里迎来了新生儿')
    noteLife(adult, state.time, '迎来新生儿', `${child.name}出生。`)
  }
  parent.pregnancy = null
  load[child.home] = (load[child.home] ?? 0) + 1
  state.demography.births += 1
  observeLiveBirth(fertilityDay, parent.age)
  milestone(child, '出生', `${child.name}出生在${places[child.home].name}的家庭。`, [child.id, ...child.parents])
}

function moveFamily(person, partner, children, context, homes, services) {
  const { state, lookup, milestone } = context
  const oldHomes = new Set([person.home, partner.home])
  const dependents = [...children].map(lookup).filter(child => child?.age < 18 && oldHomes.has(child.home))
  const household = [person, partner, ...dependents]
  if (!state.era && household.some(member => member.trip || member.location !== member.home || member.mode !== 'idle')) return false
  const target = familyHousingOpportunity(context, person, partner, household, homes, services)
  if (!target) return false
  for (const member of household) {
    if (member.home === target) continue
    homes[member.home] -= 1
    homes[target] = (homes[target] ?? 0) + 1
    member.home = target
    if (!state.era && member.age < escortAge) {
      member.schoolCare = { phase: 'stranded', note: '搬家后由监护人接往新居', claim: null }
      member.activityUntil = state.time
    }
  }
  person.career.familyMoveAt = partner.career.familyMoveAt = state.time
  state.urban.populationPolicy.moves++
  if (state.urban.populationPolicy.recovery && person.career.savings + partner.career.savings < 62) {
    payFamilySupport(state, person, 3.2, '家庭安居补助', partner, target)
  }
  milestone(person, '家庭安居', `家庭搬到通过住房验收的${places[target].name}。`, household.map(member => member.id))
  return true
}

function evaluateFamily(person, context, day, homes, services, fertilityDay) {
  const { random, lookup, state } = context
  if (person.pregnancy) {
    if (person.pregnancy.dueDay <= day) newChild(person, context, day, homes, fertilityDay)
    return
  }
  if (person.sex !== '女' || person.age < conceptionMinAge || person.age >= conceptionAgeLimit || day - person.lastChildDay < 650) return
  const partner = lookup(person.partnerId)
  if (!partner || partner.partnerId !== person.id || day - person.marriedDay < 170) return
  const children = new Set([...person.children, ...partner.children])
  let outlook = familyOutlook(context, person, partner, homes, services)
  if (reviewFamilyPlans(person, partner, outlook, children.size, state.time) && moveFamily(person, partner, children, context, homes, services)) {
    outlook = familyOutlook(context, person, partner, homes, services)
  }
  const probability = familyBirthChance(person, partner, outlook)
  const dueDay = day + pregnancyDays
  observeExpectedBirth(state.demography, person, dueDay, probability)
  if (random() < probability) person.pregnancy = { dueDay, partnerId: partner.id }
}

function riskEnvironment(person, state, summarized) {
  const district = places[person.home].district
  const events = state.urban.incidents
  const severe = state.urban.weather.severity
  const crash = person.exposure.injury >= 17
  const outside = summarized ? person.kind === 'worker' || person.kind === 'owner' ? 85 : 34 : person.exposure.outside
  const road = summarized ? person.car ? 45 : 17 : person.exposure.road
  return {
    traffic: (0.32 + road / 48) * (1 + severe * 0.44),
    environment: (0.76 + outside / 370) * (1 + severe * 0.5) * (1.15 - person.traits.caution * 0.34),
    heat: state.urban.weather.kind === 'heat',
    careInterrupted: events.some(event => event.type === 'pipe' && event.district === district),
    crash,
  }
}

function reportDeath(person, risk, dailyRisk, context) {
  const { state, lookup, record, remove } = context
  const related = [person.partnerId, ...person.parents, ...person.children].map(lookup).filter(Boolean)
  const report = {
    id: person.id, name: person.name, sex: person.sex, age: person.age, birthDay: person.birthDay, time: state.time,
    cause: risk.cause, source: risk.source, dailyRisk, annualCauseRate: risk.hazard,
    home: person.home, role: person.role, location: person.location,
    event: risk.cause === '道路交通意外' ? person.exposure.incidentTitle ?? null : null,
    incidentId: risk.cause === '道路交通意外' ? person.exposure.incidentId ?? null : null, mood: person.mood.label,
    relatives: [...new Set(related.map(relative => relative.name))],
    timeline: person.timeline.slice(0, 5),
  }
  state.deathReports.unshift(report)
  if (state.deathReports.length > 100) state.deathReports.pop()
  state.demography.deaths += 1
  if (risk.cause !== '健康衰退') state.demography.accidentalDeaths += 1
  for (const relative of related) {
    relative.grief = clamp(relative.grief + 62)
    relative.setback = clamp(relative.setback + 33 * (1 - relative.traits.resilience))
    setMood(relative, -28, 23, `亲人${person.name}去世`)
    if (relative.partnerId === person.id) {
      relative.partnerId = null
      relative.marriedDay = null
      relative.widowedDay = Math.floor(state.time / DAY_MINUTES)
    }
    delete relative.relationships[person.id]
    delete relative.relationTypes[person.id]
    noteLife(relative, state.time, '失去亲人', `${person.name}去世，家人开始适应变化。`)
  }
  for (const id of Object.keys(person.relationships)) {
    const other = lookup(id)
    if (!other) continue
    delete other.relationships[person.id]
    delete other.relationTypes[person.id]
  }
  for (const id of person.children) {
    const child = lookup(id)
    if (!child || child.age >= 18 || !child.parents.includes(person.id)) continue
    recordGuardianLoss(child, person, state.time, risk.cause)
    const surviving = child.parents.map(lookup).filter(parent => parent && parent !== person)
    if (surviving.some(parent => parent.age >= 18 && parent.home === child.home)) continue
    const guardian = surviving.find(adult => adult.age >= 18)
      ?? state.residents.find(adult => adult !== person && adult.age >= 22 && adult.home === child.home)
      ?? state.residents.find(adult => adult !== person && adult.age >= 22 && adult.age < 66
        && places[adult.home].district === places[child.home].district)
    if (guardian) {
      if (!child.parents.includes(guardian.id)) child.parents.push(guardian.id)
      if (!guardian.children.includes(child.id)) guardian.children.push(child.id)
      child.home = guardian.home
      if (!state.era && child.age < escortAge && child.location !== child.home && !['school', 'walking'].includes(child.schoolCare?.phase)) {
        child.schoolCare = { ...child.schoolCare, phase: 'stranded', claim: null, note: '等新监护人到场，陪同前往新居' }
        child.activityUntil = state.time
      }
      bond(child, guardian, '监护人', '被照护人', 60)
      noteLife(child, state.time, '监护变更', `由${guardian.name}继续照护。`)
      growthEvent(child, state.time, '照护重组', `由${guardian.name}继续照护`, guardian.id)
    }
  }
  remove(person)
  record('death', `${person.name}去世`, `${person.age}岁 · ${risk.cause}`, [], { reportId: person.id })
}

function tryMortality(person, context, summarized) {
  const risk = deathRisks(person, riskEnvironment(person, context.state, summarized))
  const total = risk.reduce((sum, item) => sum + item.hazard, 0)
  const dailyRisk = dailyChance(total)
  if (context.random() >= dailyRisk) return false
  let draw = context.random() * total
  const cause = risk.find(item => (draw -= item.hazard) <= 0) ?? risk[0]
  reportDeath(person, cause, dailyRisk, context)
  return true
}

function mixNeighborhood(context, homes) {
  const { state, random, lookup } = context
  const peers = new Map()
  for (const person of state.residents) {
    const district = places[person.home].district
    const group = peers.get(district) ?? []
    group.push(person)
    peers.set(district, group)
  }
  for (const person of state.residents) {
    const options = peers.get(places[person.home].district)
    const other = choose(options, random)
    if (other && other !== person && person.traits.sociability > random() * 0.9) deepen(person, other, 4 + like(person, other) * 3, '邻居')
    if (person.age < 21 || person.partnerId || person.traits.partnership < 0.28 || person.mood.stress > 70) continue
    const day = Math.floor(state.time / DAY_MINUTES)
    if (person.widowedDay != null && day - person.widowedDay < 380) continue
    const matches = Object.entries(person.relationships).sort((a, b) => b[1] - a[1])
    for (const [id, strength] of matches) {
      if (strength < 50) break
      const target = lookup(id)
      if (!target || target.partnerId || target.sex === person.sex || target.age < 21 || Math.abs(target.age - person.age) > 14
        || target.traits.partnership < 0.26 || familyTypes.has(person.relationTypes[id]) || person.home === target.home && person.parents.some(parent => target.parents.includes(parent))) continue
      const intends = person.commitments?.partnership > state.time || target.commitments?.partnership > state.time
      if (random() < Math.min(0.27, (strength - 45) / 130) * person.traits.partnership * target.traits.partnership * (intends ? 1.28 : 1)) householdBond(person, target, context, homes)
      break
    }
  }
}

// Attendance is already validated at delivery. Settle it against the earning role,
// before an age change, medical leave or retirement can alter that role.
function settleEarnedAttendance(person, context, attendanceDay) {
  if (!person.work || person.workAttendance < 48) return false
  const { state, milestone } = context
  if (person.kind === 'student') {
    // A summarized shift and later live minutes can fall on the same school date.
    if (person.development.lastStudyDay === attendanceDay) return true
    person.development.lastStudyDay = attendanceDay
    person.education = clamp(person.education + 0.11)
    const program = person.development?.program
    if (program?.place === person.work && program.completedAt == null && program.leftAt == null
      && state.time - program.startedAt >= DAY_MINUTES) {
      program.creditDays += 1
      if (program.creditDays >= 220 && state.time - program.startedAt >= 600 * DAY_MINUTES) {
        program.completedAt = state.time
        Object.assign(person, { work: null, kind: 'adult', role: '职业进修结业' })
        milestone(person, '进修结业', `在${places[program.place].name}完成职业进修，累计 ${program.creditDays} 个有效学习日。`)
      }
    }
    return true
  } else if (person.kind === 'worker' || person.kind === 'owner') {
    const newDay = person.career.lastWorkedDay !== attendanceDay
    if (newDay) {
      person.career.lastWorkedDay = attendanceDay
      person.career.days += 1
      person.career.tenureDays = (person.career.tenureDays ?? 0) + 1
    }
    payTaxedIncome(state, person)
    recognizeWork(person, state.time, newDay)
    const nextLevel = Math.min(2, Math.floor(person.career.tenureDays / (480 - person.traits.ambition * 170)))
    if (nextLevel > person.career.level && person.kind === 'worker') {
      person.career.level = nextLevel
      setMood(person, 11, -2, '获得晋升')
      milestone(person, '晋升', `在${places[person.work].name}承担更多工作，进入第 ${nextLevel + 1} 职级。`)
    }
    return true
  }
  return false
}

// Switching resolution does not replay minutes in a summarized shift, or run a second census.
export function settleMeasuredAttendance(context) {
  const day = Math.floor(context.state.time / DAY_MINUTES)
  for (const person of context.state.residents) {
    settleEarnedAttendance(person, context, day)
    person.workAttendance = 0
  }
}

function advanceResidentAge(person, context, adultPaths) {
  const wasPreschool = person.age >= 3 && person.age < 6
  if (lifeAgeTransition(person, context) === 'adult-path') adultPaths.push(person)
  return wasPreschool !== (person.age >= 3 && person.age < 6)
}

export function preparePopulationDay(context) {
  const adultPaths = []
  let nurseryChanged = false
  for (const person of context.state.residents) {
    if (advanceResidentAge(person, context, adultPaths)) nurseryChanged = true
  }
  for (const person of adultPaths) chooseAdultPath(person, context)
  settleSchoolEnrollment(context)
  if (nurseryChanged) settleNurseryEnrollment(context, familyCareCapacity(context))
}

function settleLifeRecovery(person, context, activeWork) {
  const { random, state, milestone } = context
  person.grief = Math.max(0, person.grief - (0.63 + person.traits.resilience * 0.42))
  if (!activeWork && person.age >= 16 && person.age < RETIREMENT_AGE) {
    person.setback = clamp(person.setback + (person.mood.stress > 60 ? 0.38 : -0.12))
  }
  if (person.age < 18 && person.setback > 42 && person.traits.resilience < 0.57 && person.mood.stress > 62 && random() < 0.027) {
    if (person.work && person.kind === 'student' && person.age >= 16 && schoolAssignmentSafe(state, person)) {
      const difficultPeer = Object.entries(person.relationships).find(([id, strength]) => strength < 34
        && !familyTypes.has(person.relationTypes[id]) && context.lookup(id))
      const dispute = difficultPeer ? context.lookup(difficultPeer[0]) : null
      if (dispute) deepen(person, dispute, -12, '关系紧张')
      if (person.development?.program && person.kind === 'student') person.development.program.leftAt = state.time
      person.kind = 'adult'
      person.work = null
      person.role = '暂离工作或学业'
      person.setback = 77
      setMood(person, -13, 11, '暂时离开原有轨道')
      milestone(person, '生活转折', dispute ? `与${dispute.name}发生冲突后，暂离原有工作或学业，开始寻求社区支持。`
        : '长期压力影响了原来的工作或学业，正在寻找新的安排。')
    }
  }
  if (person.setback > 0 && person.mood.value >= 61 && person.needs.social >= 57) person.setback = Math.max(0, person.setback - 0.8)
  const returnStudy = person.commitments?.['return-study'] > state.time
  if (person.role === '暂离工作或学业' && person.age < 18 && person.setback < 24
    && !person.schoolReturnPending && random() < (returnStudy ? 0.075 : 0.035)) {
    // The willingness to return persists while routes, teachers and seats are checked on subsequent days.
    person.schoolReturnPending = true
  }
}

export function settlePopulation(context, summarized) {
  const { state } = context
  const day = Math.floor(state.time / DAY_MINUTES)
  const homes = {}
  const adultPaths = []
  let nurseryChanged = false
  const fertilityDay = observeFertilityDay(state.demography, day)
  const attendanceDay = day - Number(!summarized)
  const worked = new Set(state.residents.filter(resident => settleEarnedAttendance(resident, context, attendanceDay)))
  for (const resident of state.residents.slice()) {
    if (!summarized && advanceResidentAge(resident, context, adultPaths)) nurseryChanged = true
    const preschool = resident.age >= 3 && resident.age < 6
    if (tryMortality(resident, context, summarized)) {
      if (preschool) nurseryChanged = true
      continue
    }
    homes[resident.home] = (homes[resident.home] ?? 0) + 1
    observeWomanDay(fertilityDay, resident)
    settleLifeRecovery(resident, context, worked.has(resident))
    const injury = Math.max(0, resident.exposure.injury * 0.62)
    resident.exposure = { road: 0, outside: 0, injury,
      incidentTitle: injury >= 8 ? resident.exposure.incidentTitle : undefined,
      incidentId: injury >= 8 ? resident.exposure.incidentId : undefined,
    }
  }
  for (const resident of adultPaths) chooseAdultPath(resident, context)
  settleSchoolEnrollment(context, true)
  updatePopulationPolicy(state, homes)
  // Use today's delivered shifts, but only for staff who are still able to serve tomorrow.
  const services = familyCareCapacity(context)
  for (const resident of state.residents) resident.workAttendance = 0
  if (nurseryChanged || day % 7 === 0) settleNurseryEnrollment(context, services)
  if (day % 7 === 0) {
    settleFamilyGrants(context, services)
    mixNeighborhood(context, homes)
  }
  for (const resident of state.residents.slice()) evaluateFamily(resident, context, day, homes, services, fertilityDay)
}

export function populationReport(state) {
  const bands = ageBands.map(([, , label]) => ({ label, count: 0 }))
  const byDistrict = Object.values(districts).map(({ id, name, color }) => ({ id, name, color, count: 0, beds: 0, positions: 0 }))
  const districtIndex = Object.fromEntries(byDistrict.map(item => [item.id, item]))
  const roles = { child: 0, student: 0, worker: 0, owner: 0, adult: 0, retired: 0 }
  const moods = {}
  let women = 0
  let married = 0
  let sum = 0
  for (const resident of state.residents) {
    bands[ageBands.findIndex(([first, last]) => resident.age >= first && resident.age < last)].count += 1
    districtIndex[places[resident.home].district].count += 1
    roles[resident.kind] = (roles[resident.kind] ?? 0) + 1
    moods[resident.mood.label] = (moods[resident.mood.label] ?? 0) + 1
    women += resident.sex === '女' ? 1 : 0
    married += resident.partnerId ? 1 : 0
    sum += resident.age
  }
  for (const place of venues) {
    const asset = state.urban.assets[place.id]
    if (!asset.active) continue
    if (place.beds) districtIndex[place.district].beds += asset.capacity
    districtIndex[place.district].positions += place.jobs ?? 0
  }
  const total = state.residents.length
  const { births, deaths, marriages, arrivals, accidentalDeaths } = state.demography
  return { total, women, men: total - women, married, meanAge: total ? sum / total : 0, bands, byDistrict, roles, moods,
    births, deaths, marriages, arrivals, accidentalDeaths, naturalChange: births - deaths, original: INITIAL_POPULATION,
    fertility: fertilityReport(state.demography) }
}
