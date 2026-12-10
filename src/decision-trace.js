import { places } from './world-data.js'
import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { describeNode, experienceKey, nodeForAction } from './decision-library.js'
import { foodAmount, foodStockAt, foodTypes } from './food-chain.js'
import { availableUtility, utilityStateLabel, utilityStatus } from './utility-network.js'
import { goods, industryStock } from './urban-industry.js'
import { careBlockers } from './healthcare.js'
import { medicalPrograms } from './care-data.js'
import { topChoices } from './resident-search.js'
import { developmentLabels, developmentTraits, growthAxis } from './resident-development.js'

const workKinds = new Set(['work', 'study', 'project', 'planning', 'patrol', 'food-haul', 'industry-haul', 'repair'])
const historyLimit = 8
const quant = value => Math.round(value * 100) / 100
const integer = value => Math.round(value ?? 0)
const stageNames = { child: '学龄前', student: '在学', worker: '就业', owner: '经营', adult: '待业或自由安排', retired: '退休' }
const interestsByGate = {
  food: ['烘焙', '美食', '咖啡'], sport: ['运动', '跑步', '散步'], book: ['阅读', '科学'],
  art: ['摄影', '绘画', '音乐'], craft: ['手作'], science: ['科学'], nature: ['自然', '园艺'],
}

export function learnFromAction(resident, option, time, fraction, succeeded) {
  if (fraction < 0.28) return
  const memory = resident.decisionExperience ??= { quality: {}, intents: {} }
  const key = experienceKey(option)
  const old = memory.intents[key]
  const level = Math.max(-2.4, Math.min(4.2, (old?.level ?? 0) * 0.78 + (succeeded ? fraction : -1)))
  memory.intents[key] = { level, time, succeeded, label: option.label }
  const group = workKinds.has(option.kind) ? 'work' : option.kind
  if (succeeded) memory.quality[group] = Math.min(12, (memory.quality[group] ?? 0) * 0.94 + fraction)
  const known = Object.keys(memory.intents)
  if (known.length > 32) {
    const earliest = known.reduce((a, b) => memory.intents[a].time <= memory.intents[b].time ? a : b)
    delete memory.intents[earliest]
  }
}

export function learnedPreference(resident, option, time) {
  const memory = resident.decisionExperience?.intents?.[experienceKey(option)]
  if (!memory) return 0
  return memory.level * Math.exp(-Math.max(0, time - memory.time) / (DAY * 12)) * 2.1
}

export function peerTrigger(actor, action, type, time, details = {}) {
  return {
    type, time, actorId: actor.id, actorName: actor.name, actorAction: action, decisionId: actor.plan?.id ?? null,
    ...details,
  }
}

function sourceFor(state, resident, option, review, situation) {
  const target = places[option.destination]
  const node = describeNode(nodeForAction(option))
  const facts = []
  const add = (key, value) => facts.push({ key, value })
  const meaningfulSource = option.source && !['自主安排', '共享决策树', 'routine', 'base'].includes(option.source)
  if (meaningfulSource) add('进入候选的条件', option.source)
  if (option.kind === 'career' && option.type === 'apply') {
    add('用人单位', `${places[option.place].name} · ${option.role}`)
    add('预计获邀概率', `${Math.round(option.odds * 100)}% · 单位复核资格、余岗、资金和其他申请`)
  }
  const growthWeights = new Map(review?.terms)
  if (growthWeights.has('阶段成长积累')) {
    const axis = growthAxis(option)
    add('阶段成长积累', `${developmentLabels[situation.lifeStage]} · ${developmentTraits[axis]} ${situation.development[axis].toFixed(2)}`)
  }
  const feedback = situation.caregiverFeedback
  if (growthWeights.has('最近照护反馈') && feedback) add('最近来自照护者', [feedback.name, feedback.label].filter(Boolean).join(' · '))
  if (growthWeights.has('最近行动反馈') && resident.development?.outcome) {
    add('上一次实际结果', `${resident.development.outcome.label} · ${resident.development.outcome.succeeded ? '完成' : '未达成'}`)
  }
  if (review?.walletCost > 0) add('预计支出与现有存款', `${quant(review.walletCost)} / ${quant(resident.career.savings)} 镇币`)
  if (option.crewPriority) add('工单岗位', `本工序已安排 ${option.crew}／${option.slots} 人，仍可接单`)
  if (option.relief || option.schoolContact || ['strained', 'reflect'].includes(option.requirement)) {
    add('当前情绪', `${resident.mood.label} · 压力 ${integer(resident.mood.stress)} · 情绪评分 ${integer(resident.mood.value)}`)
  }
  if (review?.terms?.some(([label]) => label === '本地消息与舆论')) {
    const report = situation.communityConcerns.get(target.district)
    if (option.fileNuisance && situation.communityPetition) {
      const { count, names } = situation.communityPetition
      add('街坊实名意见', `已有 ${count} 位邻居提交记录，包含${names.join('、')}`)
    } else if (report) add('居民听到的消息', `${report.name}谈到${report.title}`)
  }
  if (situation.restrictions[target.id] > state.time) add('当前镇务公告', `${target.name}正在执行夜间作业限制`)
  if (option.escortChild) {
    const clock = time => `${String(Math.floor(time % DAY / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`
    add('照护对象', `${option.escortName} · ${option.escortAge} 岁`)
    add('接送时段', option.escortStage === 'drop' ? `${clock(option.ready)} 至 ${clock(option.due)} 入校`
      : option.emergency ? '需要尽快接回' : `${clock(option.ready)} 开始交接，目标 ${clock(option.due)} 前到场`)
    add('实际交接', option.escortStage === 'drop' ? `从${places[option.escortHome].name}陪同前往${target.name}，交给教职工`
      : `到场接到孩子后，还需陪同返回${places[option.escortHome].name}`)
    if (option.alternatives) add('其他可接送的监护人', option.alternatives)
  }
  const gate = option.requirement
  if (['young', 'older', 'adult', 'mature', 'entrepreneur', 'career', 'learner'].includes(gate) || option.id === 'child-play') {
    add('年龄与阶段', `${resident.age} 岁 · ${stageNames[resident.kind] ?? resident.role}`)
  }
  const interests = option.interest ? [option.interest] : resident.interests.filter(interest => interestsByGate[gate]?.includes(interest))
  if (interests.length) add('兴趣', interests.join('、'))
  if ((gate === 'craft' && !interests.length) || ['career', 'entrepreneur'].includes(gate)) {
    add('个人倾向', `职业进取心 ${integer(resident.traits.ambition * 100)}%`)
  }
  if (gate === 'entrepreneur') add('可支配积蓄', `${quant(resident.career.savings)} 镇币`)
  if (gate === 'day' || gate === 'night') add('时段条件', gate === 'day' ? '目前是日间，符合日常事务时段' : '目前已进入习惯休息时段')
  if (gate === 'social') add('社交需要', `当前社交满足度 ${integer(resident.needs.social)}%`)
  if (gate === 'cautious') add('个人倾向', `风险谨慎度 ${integer(resident.traits.caution * 100)}%`)
  if (gate === 'expecting') add('家庭经历', '处于孕期，可安排产前随访')
  if (gate === 'learner') add('教育经历', `目前在学，学习积累 ${integer(resident.education)}`)
  if (['family', 'parent', 'family-plan', 'partnership'].includes(gate) || option.id === 'home-family') {
    add('家庭关系', `${resident.partnerId ? '有伴侣' : '暂无伴侣记录'} · ${resident.children.length} 位子女`)
  }
  if (option.target) {
    const affinity = resident.relationships[option.target]
    if (Number.isFinite(affinity)) add('关系强度', `${resident.relationTypes[option.target] ?? '相识'} · ${integer(affinity)}`)
  }
  if (option.kind === 'support' || gate === 'grief' || gate === 'strained') {
    add('情绪与压力', `${resident.mood.label} · 压力 ${integer(resident.mood.stress)}${resident.grief > 12 ? ' · 近期丧亲' : ''}`)
  }
  if (['new-role', 'detached', 'experienced-care', 'experienced-shift', 'injured'].includes(gate)) {
    const recent = gate === 'new-role' ? resident.timeline.find(entry => ['工作', '开业', '调任', '晋升'].includes(entry.title))
      : gate === 'detached' ? resident.timeline.find(entry => ['生活转折', '暂离学业'].includes(entry.title)) : null
    if (recent) add('成长经历', recent.detail ?? recent.title)
    else if (gate === 'experienced-care' || gate === 'experienced-shift') {
      add('已完成的经历', gate === 'experienced-care' ? '已有实际接诊记录' : '已有连续到岗的工作经历')
    } else if (gate === 'injured') add('伤情经历', resident.exposure.incidentTitle ?? '仍在恢复的伤情')
  }
  const familiarity = learnedPreference(resident, option, state.time)
  if (Math.abs(familiarity) >= 0.8) {
    const memory = resident.decisionExperience.intents[experienceKey(option)]
    add('上次尝试', memory.succeeded ? '完成过相似的安排' : '上次相似安排中断或未达成')
  }
  if (workKinds.has(option.kind)) {
    add('岗位与可达性', `${resident.role} · ${target.name}`)
    add('当日已排工时', `${integer(resident.jobMinutes)} 分钟`)
  }
  if (option.kind === 'shop' || option.kind === 'meal') {
    const home = option.destination === resident.home
    add(home ? '家庭食材' : '门店现货', `${quant(home ? review?.pantry ?? 0 : foodAmount(state, target.id))} 份`)
    add('饥饿度', `${integer(resident.needs.hunger)}%`)
    if (option.freshOnly) add('食材处理', '使用可直接食用的批次')
    if (review?.bought > 0) add('预计买到', `${quant(review.bought)} 份，仍需送回家`)
    if (review?.meal > 0) add('预计吃到', `${quant(review.meal)} 份`)
    if (!home) {
      const selection = Object.entries(foodStockAt(state, target.id)).filter(([id, units]) => foodTypes[id] && units >= 0.04)
        .map(([id]) => foodTypes[id].name)
      if (selection.length) add('门店有货品类', selection.join('、'))
    }
  }
  if (option.cookHelper) add('用餐协助', '同住的成年家人当前在家，可以帮孩子准备这一餐')
  if (option.careChild) {
    add('陪诊交接', `在${places[option.carePickup].name}接孩子，完成接诊后陪同返家`)
    add('服务类型', medicalPrograms[option.visit.medicalProgram].name)
  }
  if (option.kind === 'packed-meal' && review?.meal > 0) add('便当可用份量', `这次预计吃到 ${quant(review.meal)} 份`)
  if (option.kind === 'draw-water') {
    add('供水与口渴', `取水点${utilityStateLabel[utilityStatus(state, 'water', target.id)]} · 口渴 ${integer(resident.provisions.thirst)}%`)
    add('取水点当前可用余量', `${quant(availableUtility(state, 'water', target.id))} 水量`)
  } else if (option.kind === 'charge') {
    add('供电切换', `住处${utilityStateLabel[utilityStatus(state, 'power', resident.home)]} · 目的地${utilityStateLabel[utilityStatus(state, 'power', target.id)]}`)
    add('设施当前可用余量', `${quant(availableUtility(state, 'power', target.id))} kWh`)
  } else if (option.householdItem || option.essentials || option.vehicle) {
    const item = option.householdItem ?? (option.vehicle ? 'vehicles' : 'essentials')
    add('可购买库存', `${quant(industryStock(state, target.id, item))} ${goods[item].unit}${goods[item].name}`)
  }
  if (option.kind === 'rest' || option.kind === 'sleep') add('当前精力', `${integer(resident.needs.energy)}%`)
  if (option.kind === 'health') {
    add('当前健康', `${integer(resident.needs.health)}%`)
    if (option.medicalProgram && state.urban.healthcare.facilities[target.id]) {
      const limits = careBlockers(state, target.id, option.medicalProgram)
      add('服务类型', medicalPrograms[option.medicalProgram].name)
      if (limits.length) add('到诊前须留意', limits.join('、'))
    }
  }
  if (target.id !== resident.home && review) {
    add('预计路程', `${Math.ceil(review.travel)} 分钟`)
  }
  if (!facts.length) add('可用地点', target.name)
  const receive = (option.kind === 'shop' || option.kind === 'meal') && target.id !== resident.home
    ? state.urban.food.receipts.find(entry => entry.to === target.id && state.time - entry.time <= 360) : null
  const cause = option.trigger ?? (receive ? {
    type: 'delivery', time: receive.time, actorId: receive.driverId, actorName: receive.name,
    actorAction: `在${target.name}交付 ${quant(receive.units)} 份食材`, place: receive.to,
  } : null)
  const path = node?.path ?? [...(node?.parent ?? '自主安排').split('/'), target.name]
  return { path, facts, trigger: cause, place: target.id, expires: option.expires }
}

export function decisionContextFacts(state, resident, projected, situation) {
  const facts = [
    ['年龄与职业', `${resident.age} 岁 · ${resident.role}`],
    ['兴趣', resident.interests.join('、') || '暂无记录'],
    ['情绪', `${resident.mood.label} · 压力 ${integer(resident.mood.stress)}`],
    ['生活需求', `精力 ${integer(projected.needs.energy)}% · 饥饿 ${integer(projected.needs.hunger)}% · 口渴 ${integer(projected.thirst)}%`],
    ['个人财务', `存款 ${quant(projected.savings)} 镇币 · 近三日最近一笔实发工资 ${situation.recentPay ? quant(situation.recentPay) + ' 镇币' : '暂无记录'}`],
    ['住处供给', `水 ${utilityStateLabel[utilityStatus(state, 'water', resident.home)]} · 电 ${utilityStateLabel[utilityStatus(state, 'power', resident.home)]} · 食材 ${quant(projected.pantry)} 份`],
    ['路线与天气', `${state.urban.weather.name} · ${state.urban.blocked.length} 段道路受限`],
  ]
  if (resident.development) {
    const growth = resident.development
    const last = growth.transitions[0]
    facts.push(['年龄阶段', developmentLabels[growth.stage]])
    if (last) facts.push(['上个阶段', `${developmentLabels[last.from]} · 积累了 ${last.days} 个实际观察日`])
    if (growth.events.length) facts.push(['近期成长经历', growth.events[0].detail])
    if (growth.outcome) facts.push(['最近实际结果', growth.outcome.detail])
  }
  if (situation.recentDividend || situation.wagesDue) {
    facts.push(['近期分红与欠薪', `最近分红 ${quant(situation.recentDividend)} 镇币 · 待付工资 ${quant(situation.wagesDue)} 镇币`])
  }
  if (situation.library.newRole) facts.push(['近期经历', situation.library.newRole.detail])
  if (resident.medical?.order?.expires > state.time) facts.push(['待办医疗', resident.medical.order.reason])
  if (situation.friends.length) facts.push(['常来往的人', situation.friends.slice(0, 3).map(person => person.name).join('、')])
  if (situation.atSchool) facts.push(['当前校园', `${places[situation.atSchool].name}${resident.age < 12 ? ' · 由校方照护' : ''}`])
  if (situation.otherShopper) facts.push(['家庭采购', `${situation.otherShopper.name}正在采购或带食材回家`])
  const limits = situation.schoolLimits.slice()
  if (resident.age < 12) limits.push(situation.atSchool ? '需要监护人到校完成交接才可离开' : '低龄孩子的外出需要监护人陪同')
  if (resident.age < 6 && !situation.atSchool && !situation.cookHelper) limits.push('正在等家里的成年人来协助用餐')
  if (situation.schoolCover) limits.push('校内仍有孩子，须等接走或另一名教职工到场才能离开')
  if (state.urban.blocked.length) limits.push('路程按当前封闭路段重算，暂时无法抵达的地点会退出本轮候选')
  if (resident.work && !situation.library.working(projected.time)) limits.push('当前时段不在个人班次内')
  if (resident.medicalLeaveDay > Math.floor(state.time / DAY)) limits.push('正在休养，当班选项暂停')
  if (projected.pantry <= 0.055) limits.push('家庭存粮不足，暂时不能在家备餐')
  else if (situation.homePowerOff || situation.homeWaterOff && projected.homeWater + projected.water < 0.035) {
    limits.push(projected.freshPantry < 0.055 ? '厨房暂不能开火，家中也没有足量的即食食物' : '厨房暂不能开火，可以吃家中的即食食物')
  }
  if (situation.homeWaterOff && !situation.taps.length) limits.push('附近可达范围内暂无在供公共取水点')
  if (situation.markets.length === 0 && resident.age >= 12) limits.push('可达范围内暂无满足采购门槛的食材')
  return { facts, limits }
}

export function traceDecisionOption(state, resident, situation, summary, option, review) {
  return { ...summary, forecast: review, ...sourceFor(state, resident, option, review, situation) }
}

export function attachDecisionTrace(state, resident, projected, situation, search, review) {
  const sourceOptions = new Map(search.offered.map(option => [option.id, option]))
  const notable = topChoices(search.summary.options)
  const ids = new Set(notable.map(option => option.id))
  for (const row of search.summary.options) {
    const offer = sourceOptions.get(row.id)
    if (row.selected || offer.trigger || offer.escortChild || offer.careChild || offer.effect || ['shop', 'draw-water', 'charge', 'store-food'].includes(offer.kind)
      || offer.id === 'home-meal' || offer.nodeId?.startsWith('school-') || offer.kind === 'study') ids.add(row.id)
  }
  return {
    ...search.summary,
    ...decisionContextFacts(state, resident, projected, situation),
    options: search.summary.options.filter(option => ids.has(option.id)).map(summary => {
      const offer = sourceOptions.get(summary.id)
      return traceDecisionOption(state, resident, situation, summary, offer, review(offer))
    }),
  }
}

export function archiveDecision(resident, plan) {
  if (!plan?.id) return
  const previous = resident.decisionHistory ??= []
  const option = plan.options.find(item => item.id === plan.chosenId)
  previous.unshift({
    id: plan.id, time: plan.time, chosen: plan.chosen, engine: plan.engine, status: plan.status,
    score: option?.score, visits: option?.visits, probability: option?.probability,
    options: plan.candidateCount ?? plan.options.length, trigger: option?.trigger ?? null,
    execution: plan.execution, perturbation: option?.perturbation,
  })
  if (previous.length > historyLimit) previous.pop()
}
