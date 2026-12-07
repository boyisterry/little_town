import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { places } from './world-data.js'
import { caregiverPreference, developmentPreference, outcomePreference } from './resident-development.js'

const mild = value => Math.max(0, value)
const socialKinds = new Set(['visit', 'invite', 'opportunity'])
const studyAndWork = new Set(['study', 'work', 'project', 'planning', 'patrol', 'repair', 'food-haul', 'industry-haul'])
const personalTime = new Set(['leisure', 'visit', 'invite', 'support'])
const meals = new Set(['meal', 'packed-meal'])

export function residentPreferences(resident, previous, option, situation, travelTime, arrival, finish, walletCost) {
  const { traits, interests, growth } = situation
  const { needs, stress, moodValue } = previous
  const place = places[option.destination]
  const social = socialKinds.has(option.kind) || Boolean(option.schoolContact)
  const wantsQuiet = option.relief === 'quiet'
  const school = option.kind === 'study'
  const occupation = studyAndWork.has(option.kind)
  const paidWork = occupation && !school && ['worker', 'owner'].includes(resident.kind)
  const home = option.destination === resident.home
  const hour = previous.time % DAY / 60
  const holiday = Math.floor(previous.time / DAY) % 7 >= 5
  const mealtime = hour >= 7 && hour < 9.5 || hour >= 11.5 && hour < 14 || hour >= 17 && hour < 20
  const interest = option.interest && interests.has(option.interest)
  const relationship = option.target ? resident.relationships[option.target] ?? 15 : 0
  const closeContact = option.target && ['亲人', '伴侣', '朋友', '监护人'].includes(resident.relationTypes[option.target])
  const heard = situation.communityConcerns.get(place.district)
  const hearsay = heard && heard.until > previous.time ? heard.strength : 0
  const complaints = situation.communityPetition?.place === place.id || option.fileNuisance ? situation.communityPetition?.count ?? 0 : 0
  const restriction = situation.restrictions[place.id] > arrival
  const closing = Math.floor(arrival / DAY) * DAY + (restriction ? Math.min(place.hours[1], 19.5) : place.hours[1]) * 60
  const notices = option.duty === 'survey' || option.duty === 'review' ? 12
    : option.id === 'school-duty' ? 9 : option.escortChild ? 8 : restriction && finish > closing ? -19 : 0
  return {
    '当下意愿': option.motive ?? 0,
    '投入时长偏好': option.durationPreference ?? 0,
    '任务待补人员': option.crewPriority ?? 0,
    '兴趣与技能': interest ? 6 + (100 - needs.fulfillment) * 0.09 + (school ? resident.education * 0.035 : 0) : 0,
    '成长经历': growth && previous.time - growth.time < 14 * DAY
      ? (school || option.commitment === 'training' ? 7 : option.kind === 'support' ? 5 : 0) : 0,
    '阶段成长积累': developmentPreference(situation.development, option, situation.lifeStage),
    '最近行动反馈': outcomePreference(previous.growthOutcome, option, previous.time),
    '最近照护反馈': caregiverPreference(situation.caregiverFeedback, option, previous.time),
    '技能与从业经验': paidWork ? Math.min(9, Math.log1p(resident.career.days) * 0.9 + resident.career.level * 1.7)
      : school || option.commitment === 'training' ? resident.education * 0.047 : 0,
    '年龄与体力': travelTime * (resident.age >= 65 ? -0.11 : -0.032)
      + (school ? -mild(45 - needs.energy) * (resident.age < 12 ? 0.52 : 0.32) : 0),
    '情绪与压力': wantsQuiet ? (stress - 44) * 0.78 + (52 - moodValue) * 0.42 + resident.grief * 0.1
      : social ? (moodValue - 55) * 0.14 - mild(stress - 35) * (option.schoolContact === 'staff' ? 0 : 0.18)
        : school ? -mild(stress - 36) * 0.25 + (moodValue - 55) * 0.055
          : option.kind === 'support' ? stress * 0.14 + resident.grief * 0.1 : 0,
    '性格倾向': social ? (traits.sociability - 0.5) * 13
      : occupation ? (traits.ambition - 0.5) * 11
        : wantsQuiet ? (0.5 - traits.sociability) * 11 + (0.5 - traits.resilience) * 6 : 0,
    '关系与信任': option.target ? (relationship - 24) * (social ? 0.22 : 0.085) + (closeContact ? 4 : 0)
      : option.escortChild ? 9 * traits.family : 0,
    '现场可用性': previous.location === option.destination ? personalTime.has(option.kind) || option.schoolContact ? 4 : 2 : 0,
    '日期与时间': meals.has(option.kind) ? (mealtime ? 8 : -7) + (needs.hunger - 36) * 0.29
      : holiday && personalTime.has(option.kind) ? 5
        : school ? -mild(19 - Math.abs(hour - 12.25) * 14) : 0,
    '支付压力': walletCost > 0 ? -Math.min(24, walletCost / Math.max(previous.savings, 0.1) * (60 + traits.caution * 54)) : 0,
    '实际收入与周转': paidWork ? 15 / (1 + previous.savings / 33) + Math.min(5, situation.recentPay * 7)
      - Math.min(7, situation.wagesDue * 1.8)
      : walletCost > 0 ? Math.min(7, (situation.recentPay + situation.recentDividend / 30) / (walletCost + 0.11) * 6)
        - Math.min(8, situation.wagesDue * 1.9) : 0,
    '本地消息与舆论': (option.fileNuisance ? Math.min(14, complaints * 2.5) : 0)
      + (option.effect === 'avoid' || option.effect === 'report' ? hearsay : travelTime > 0 && option.kind === 'leisure' ? -hearsay : 0),
    '政令与公共安排': notices,
    '天气与出行偏好': !home && travelTime > 0 ? -situation.severity * Math.min(19, travelTime * (0.18 + traits.caution * 0.25)) : 0,
    '补给与生活紧迫度': option.kind === 'shop' ? (situation.shoppingTarget - previous.pantry - previous.bag) * 4
      : option.kind === 'draw-water' ? Math.max(-7, (previous.thirst - 28) * 0.26) : 0,
  }
}
