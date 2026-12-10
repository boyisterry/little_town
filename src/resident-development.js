import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { searchResident } from './resident-search.js'

export const developmentTraits = { security: '情绪调节', curiosity: '探索学习', trust: '信任与求助', agency: '自主与坚持' }
const axes = Object.keys(developmentTraits)
const vector = map => Object.fromEntries(axes.map(key => [key, map(key)]))
const limit = (value, low = -1, high = 1) => Math.min(high, Math.max(low, value))
const phases = [
  { id: 'infant', label: '新生与幼儿', age: 0, care: 48, pace: 100, carry: 0.54 },
  { id: 'preschool', label: '学龄前儿童', age: 3, care: 38, pace: 130, carry: 0.54 },
  { id: 'primary', label: '小学阶段', age: 6, care: 27, pace: 165, carry: 0.53 },
  { id: 'secondary', label: '中学阶段', age: 12, care: 19, pace: 185, carry: 0.52 },
  { id: 'transition', label: '升学与成年起步', age: 18, care: 0, pace: 220, carry: 0.49 },
  { id: 'adult', label: '成年发展', age: 23, care: 0, pace: 295, carry: 0.50 },
  { id: 'later', label: '成年后期', age: 60, care: 0, pace: 320, carry: 0.50 },
]
export const developmentLabels = Object.fromEntries(phases.map(phase => [phase.id, phase.label]))
export const developmentTuning = Object.freeze({ transfer: 1, transitionNoise: 0.11, influence: 26, decisionNoise: 0.008 })
export const developmentStage = age => phases.findLast(phase => age >= phase.age) ?? phases[0]
const stageById = Object.fromEntries(phases.map(phase => [phase.id, phase]))
const emptyDay = () => ({ care: 0, play: 0, feedback: 0, boundaries: 0, adverse: 0, meals: 0, supervised: 0,
  practice: 0, practiceResult: vector(() => 0), attempts: vector(() => 0) })

export function seededUnit(seed, key) {
  let hash = seed >>> 0
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193)
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x21f0aaad)
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x735a2d97)
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296
}

export function initDevelopment(person, time, seed, birthObserved = false) {
  if (person.development) return person.development
  const stage = developmentStage(person.age)
  person.development = {
    origin: birthObserved ? 'birth' : 'observed',
    seed: Math.floor(seededUnit(seed, `${person.id}:${person.birthDay}`) * 4294967296),
    stage: stage.id, startedAt: time, observedAt: time, lastDay: Math.floor(time / DAY), settledAt: time,
    anchor: vector(() => 0), learned: vector(() => 0), exposure: vector(() => 0), days: 0,
    daily: emptyDay(), observations: {}, transitions: [], events: [], outcome: null, loss: null,
  }
  return person.development
}

export function growthEvent(person, time, kind, detail, actorId, amount) {
  const growth = person.development
  if (!growth) return
  if (kind !== '照护者离世' && kind !== '照护重组' && kind !== '收到家用玩具'
    && growth.events.some(item => item.kind === kind && item.actorId === actorId && Math.floor(item.time / DAY) === Math.floor(time / DAY))) return
  growth.events.unshift({ time, kind, detail, actorId, amount })
  if (growth.events.length > 10) growth.events.pop()
}

export function addGrowthExperience(person, kind, amount) {
  const daily = person.development?.daily
  if (daily && Number.isFinite(amount)) daily[kind] = (daily[kind] ?? 0) + amount
}

export function recordGuardianLoss(person, guardian, time, cause) {
  const growth = person.development
  if (!growth) return
  growth.loss = { time, actorId: guardian.id, name: guardian.name, cause,
    intensity: Math.min(1, 0.76 + (growth.loss && time - growth.loss.time < 180 * DAY ? 0.24 : 0)) }
  growthEvent(person, time, '照护者离世', `${guardian.name}去世 · ${cause}`, guardian.id)
}

export function developmentProfile(person) {
  const growth = person.development
  if (!growth) return vector(() => 0)
  return vector(key => 0.56 * growth.anchor[key] + 0.44 * growth.learned[key])
}

export const growthSince = growth => growth.settledAt ?? Math.max(growth.observedAt, growth.lastDay * DAY)

// A live segment and a summarized day may close on different parts of a calendar day.
// Learn for the elapsed observation time, but sum delivered contact and lesson minutes as-is.
export function settleGrowthDay(person, time, evidence) {
  const growth = person.development
  if (!growth || time <= growthSince(growth)) return
  const elapsed = (time - growthSince(growth)) / DAY
  const stage = stageById[growth.stage] ?? developmentStage(person.age)
  const daily = growth.daily
  const needsCare = stage.care > 0
  const schoolShare = evidence.schoolShare ?? Number(evidence.schoolExpected)
  const attended = Math.min(1, evidence.attendance / Math.max(1, 180 * schoolShare))
  const formal = schoolShare > 0 ? (attended - 0.58) * 0.43 : 0
  const care = needsCare ? Math.min(1, daily.care / (stage.care * elapsed)) : mildShare(daily.care / elapsed, 45)
  const support = needsCare ? Math.min(1, (daily.care + daily.supervised * 0.065) / (stage.care * 1.5 * elapsed)) : 0
  const meals = limit(evidence.foodShare, 0, 1)
  const secureHome = limit((meals - 0.76) * 1.7 - evidence.disruption * 0.44)
  const play = mildShare(daily.play / elapsed, 28)
  const practice = mildShare(daily.practice / elapsed, 66)
  const feedback = limit(daily.feedback / elapsed, -0.7, 0.7)
  const adversity = mildShare(daily.adverse / elapsed, 2)
  const baseLoss = growth.loss ? growth.loss.intensity * Math.exp(-Math.max(0, time - growth.loss.time) / (185 * DAY)) : 0
  const loss = baseLoss * (1 - 0.50 * support)
  const timeStress = limit((evidence.stress - 39) / 58)
  const means = vector(key => (daily.practiceResult[key] ?? 0) / (1 + (daily.attempts[key] ?? 0)))
  const settled = needsCare ? (support - 0.48) : (evidence.social - 54) / 105
  const security = secureHome * 0.32 + settled * 0.78 - loss * 0.68 - timeStress * 0.22 - adversity * 0.14
  const trust = (care - (needsCare ? 0.48 : 0.14)) * 0.66 + formal * 0.3 + means.trust * 0.24
    + feedback * 0.28 - loss * 0.31 - adversity * 0.15 + (evidence.social - 52) * 0.003
  const curiosity = play * 0.33 + practice * 0.32 + (evidence.toys * play) * 0.19 + formal * 0.58
    + means.curiosity * 0.25 + feedback * 0.18 - timeStress * 0.19 - loss * 0.27 - 0.19
  const agency = practice * 0.33 + means.agency * 0.36 + means.security * 0.08 + feedback * 0.26
    + (1 - Math.abs(daily.boundaries / elapsed - 0.25)) * 0.10 + secureHome * 0.13 - adversity * 0.28 - loss * 0.24 - 0.17
  const targets = { security, trust, curiosity, agency }
  const learning = 1 - Math.exp(-elapsed / stage.pace)
  for (const key of axes) {
    const target = limit(targets[key])
    growth.learned[key] = limit(growth.learned[key] + (target - growth.learned[key]) * learning)
    growth.exposure[key] += target * elapsed
  }
  growth.days += elapsed
  const observations = growth.observations ??= {}
  for (const [key, amount] of Object.entries({
    care: daily.care, school: evidence.attendance, practice: daily.practice, play: daily.play,
    food: meals * elapsed, disruption: evidence.disruption * elapsed, feedback: daily.feedback, boundaries: daily.boundaries,
  })) observations[key] = (observations[key] ?? 0) + amount
  growth.settledAt = time
  growth.lastDay = Math.floor(time / DAY)
  growth.daily = emptyDay()
}

function mildShare(value, maximum) {
  return limit(value / maximum, 0, 1)
}

export function advanceDevelopment(person, time, tuning = developmentTuning) {
  const growth = person.development
  const stage = developmentStage(person.age)
  if (!growth || stage.id === growth.stage) return null
  const last = stageById[growth.stage]
  const exposure = vector(key => growth.exposure[key] / Math.max(1, growth.days))
  const transferred = vector(key => limit(last.carry * tuning.transfer * (0.34 * growth.anchor[key] + 0.39 * growth.learned[key] + 0.27 * exposure[key])))
  const disturbance = vector(key => (seededUnit(growth.seed, `age:${stage.id}:${key}`) * 2 - 1) * tuning.transitionNoise)
  const newAnchor = vector(key => limit(transferred[key] + disturbance[key], -0.8, 0.8))
  const entry = { from: growth.stage, to: stage.id, age: person.age, time, days: growth.days,
    exposure, transferred, disturbance, inherited: newAnchor, observations: growth.observations }
  growth.transitions.unshift(entry)
  growth.stage = stage.id
  growth.startedAt = time
  growth.anchor = newAnchor
  growth.learned = { ...newAnchor }
  growth.exposure = vector(() => 0)
  growth.observations = {}
  growth.days = 0
  return entry
}

export function growthAxis(option) {
  if (option.growthAxis) return option.growthAxis
  if (option.schoolContact || ['invite', 'visit', 'escort', 'opportunity'].includes(option.kind)) return 'trust'
  if (option.kind === 'study' || option.kind === 'leisure' || option.commitment === 'training') return 'curiosity'
  if (['rest', 'sleep', 'support', 'meal', 'packed-meal', 'health', 'school-wait', 'draw-water'].includes(option.kind)) return 'security'
  return 'agency'
}

export function recordGrowthOutcome(person, time, option, fraction, succeeded, forecastChance, execution) {
  const growth = person.development
  if (!growth) return
  const outcome = growthOutcome(time, option, fraction, succeeded, forecastChance)
  const { axis, reinforcement } = outcome
  growth.daily.practiceResult[axis] += reinforcement
  growth.daily.attempts[axis] += 1
  if (succeeded && option.growthPractice) growth.daily.practice += option.duration * fraction
  growth.outcome = { ...outcome, detail: execution }
}

export function growthOutcome(time, option, fraction, succeeded, forecastChance) {
  const expected = limit(forecastChance ?? 0.72, 0, 1)
  const result = succeeded ? 0.57 + fraction * 0.4 : -(0.48 + (1 - fraction) * 0.18)
  const surprise = 0.5 * ((succeeded ? 1 : -1) - (2 * expected - 1))
  const reinforcement = limit(result * 0.72 + surprise * 0.28)
  return { id: option.id, label: option.label, axis: growthAxis(option), time, succeeded, reinforcement, expected }
}

export function outcomePreference(outcome, option, time) {
  if (!outcome || time < outcome.time) return 0
  const match = option.id === outcome.id ? 5.8 : growthAxis(option) === outcome.axis ? 2.8 : 0
  return match * outcome.reinforcement * Math.exp(-(time - outcome.time) / 215)
}

export function caregiverPreference(feedback, option, time) {
  if (!feedback || time < feedback.time || feedback.axis !== growthAxis(option)) return 0
  return feedback.signal * 11 * Math.exp(-(time - feedback.time) / 360)
}

export function developmentPreference(profile, option, stage, tuning = developmentTuning) {
  const axis = growthAxis(option)
  const scale = stage === 'infant' ? 0.85 : stage === 'preschool' ? 1.13 : stage === 'primary' || stage === 'secondary' ? 1.11 : 1
  const responsive = axis === 'security' ? -0.52 : axis === 'trust' && option.schoolContact === 'staff' ? 0.66 : 1
  return (profile?.[axis] ?? 0) * tuning.influence * scale * responsive
}

export const adultPathNames = {
  furtherStudy: '继续升学', employment: '开始求职', exploration: '申请带薪试岗', training: '学习一项职业技能',
  homeSupport: '留家并请求家人资助', pause: '暂缓就业', caregiver: '安排家庭照护', selfStudy: '自主学习',
  volunteer: '参与社区服务', business: '筹备自营商铺', offense: '冒险寻求违法所得',
}
const adultPaths = Object.entries(adultPathNames).map(([id, label]) => ({ id, label, nodeId: 'growth-adult-path', kind: 'development' }))
const adultFollowups = {
  furtherStudy: [{ id: 'attend-workshop', axis: 'curiosity', label: '随班学习' }, { id: 'practice-workshop', axis: 'agency', label: '完成工坊练习' }],
  employment: [{ id: 'seek-job', axis: 'agency', label: '向有空缺的单位投递' }, { id: 'review-terms', axis: 'trust', label: '比较录用条件再决定' }],
  exploration: [{ id: 'observe-roles', axis: 'curiosity', label: '比较带薪试岗机会' }, { id: 'talk-to-mentor', axis: 'trust', label: '请教有经验的居民' }],
  training: [{ id: 'gain-hours', axis: 'curiosity', label: '与带教老师约实训' }, { id: 'match-skills', axis: 'agency', label: '核对所需资格' }],
  homeSupport: [{ id: 'request-support', axis: 'trust', label: '征求家人同意' }, { id: 'cut-costs', axis: 'security', label: '按可用资金安排生活' }],
  pause: [{ id: 'recover', axis: 'security', label: '恢复体力和情绪' }, { id: 'reconsider', axis: 'agency', label: '过些时候再评估求职' }],
  caregiver: [{ id: 'cover-care', axis: 'trust', label: '兑现照护时间' }, { id: 'care-schedule', axis: 'agency', label: '协调家庭照护分工' }],
  selfStudy: [{ id: 'study-books', axis: 'curiosity', label: '去图书馆自学' }, { id: 'review-skills', axis: 'agency', label: '根据学习结果调整计划' }],
  volunteer: [{ id: 'help-library', axis: 'trust', label: '报到协助公共服务' }, { id: 'make-contacts', axis: 'agency', label: '认识同事并重新选方向' }],
  business: [{ id: 'prepare-business', axis: 'agency', label: '核算可用资金' }, { id: 'seek-lot', axis: 'curiosity', label: '核对可用地块' }],
  offense: [{ id: 'face-case', axis: 'security', label: '面对治安处理与返还' }, { id: 'go-ordinary', axis: 'trust', label: '重新寻找合法收入' }],
}

export function adultPathDecision(person, { studyAvailable, trainingAvailable = true, jobs = 1, campusAccess = 1,
  supportAvailable = false, careAvailable = false, libraryAvailable = true, businessAvailable = false }, tuning = developmentTuning) {
  const p = developmentProfile(person)
  const education = limit((person.education - 50) / 37)
  const plans = person.development.intent
  const stress = limit(((person.mood?.stress ?? 38) - 38) / 40)
  const cash = limit((person.career?.savings ?? 8) / 22, 0, 1)
  const ambition = person.traits?.ambition ?? 0.5
  const caution = person.traits?.caution ?? 0.5
  const available = { furtherStudy: studyAvailable, training: trainingAvailable, homeSupport: supportAvailable,
    caregiver: careAvailable, selfStudy: libraryAvailable, volunteer: libraryAvailable, business: businessAvailable }
  const scores = {
    furtherStudy: -0.25 + education * 0.61 + p.curiosity * 1.14 + p.agency * 0.36 + (plans === 'furtherStudy' ? 0.72 : 0) - (1 - campusAccess) * 0.34,
    employment: 0.66 + education * 0.40 + p.agency * 0.90 + (plans === 'employment' ? 0.62 : 0) - (1 - jobs) * 0.47,
    exploration: 0.02 - education * 0.30 - p.security * 0.54 + (plans === 'exploration' ? 0.5 : 0),
    training: -0.57 + p.curiosity * 0.9 + ambition * 0.42 + education * 0.23,
    homeSupport: -1.35 + stress * 0.58 + p.trust * 0.75 - ambition * 0.61 - cash * 0.38,
    pause: -1.24 + stress * 0.81 - p.agency * 0.46 + cash * 0.21,
    caregiver: -0.90 + p.trust * 0.58 + (person.traits?.family ?? 0.5) * 0.77,
    selfStudy: -1.03 + p.curiosity * 0.91 + education * 0.25 + ambition * 0.14,
    volunteer: -1.42 + p.trust * 0.62 + (person.traits?.sociability ?? 0.5) * 0.55,
    business: -1.20 + p.agency * 0.9 + ambition * 0.66,
    offense: -5.15 + stress * 0.53 - p.security * 0.43 - caution * 1.38 + (1 - cash) * 0.34,
  }
  const seed = person.development.seed
  let roll = 0
  const decision = searchResident({
    initial: { path: null, step: 0 },
    actionsFor: projected => projected.step === 0 ? adultPaths : projected.step === 1 ? adultFollowups[projected.path] : [],
    assess: (projected, option) => {
      if (projected.step > 0) {
        const access = option.id === 'seek-job' ? jobs : projected.path === 'furtherStudy' ? campusAccess : 1
        return { chance: 1, success: { reward: 1.5 + p[option.axis] * 1.7 + (access - 0.7) * 1.1,
          projected: { ...projected, step: 2 } } }
      }
      return { chance: available[option.id] === false ? 0 : 1,
        success: { reward: scores[option.id] * 7, projected: { path: option.id, step: 1 } },
        failure: { reward: -8, projected: { path: null, step: 2 } } }
    },
    temperature: 7,
    random: () => seededUnit(seed, `成年推演:${roll++}`),
    choiceRandom: () => seededUnit(seed, '成年起步'),
    perturb: option => (seededUnit(seed, `成年去向:${option.id}`) * 2 - 1) * tuning.decisionNoise,
  })
  return { chosen: decision.action?.id, probabilities: Object.fromEntries(decision.summary.options.map(item => [item.id, item.probability])),
    options: decision.summary.options.map(({ id, visits, score, perturbation }) => ({ id, visits, score, perturbation })) }
}
