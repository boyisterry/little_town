import { places } from './world-data.js'
import { healthIntentPrograms, medicalPrograms } from './care-data.js'

// A leaf is an intent at a particular venue with a time commitment, effects and prerequisites.
const home = [
  ['short-rest', '安静休息', 'rest', { energy: 35, health: 7 }, 'tired'],
  ['night-sleep', '补足夜间睡眠', 'sleep', { energy: 78, health: 15 }, 'night'],
  ['wind-down', '放松准备睡觉', 'rest', { energy: 29, fulfillment: 10 }, 'night'],
  ['breakfast', '准备一顿家常饭', 'meal', { hunger: -62, energy: 8 }, 'hungry'],
  ['family-meal', '和家人吃饭', 'meal', { hunger: -52, social: 20, fulfillment: 6 }, 'family'],
  ['cook', '试做家常菜', 'meal', { hunger: -48, fulfillment: 22 }, 'food'],
  ['bond', '和家里人聊聊', 'support', { social: 32, fulfillment: 20 }, 'family'],
  ['quiet', '独处一会儿整理心情', 'support', { fulfillment: 21, energy: 16 }, 'strained'],
  ['support', '联系信任的人', 'support', { social: 40, fulfillment: 11 }, 'strained'],
  ['grief', '和家人纪念亲人', 'support', { social: 24, fulfillment: 19 }, 'grief'],
  ['child-play', '在家做启蒙游戏', 'leisure', { fulfillment: 27, social: 12 }, 'young'],
  ['homework', '复习课堂笔记', 'leisure', { fulfillment: 27, energy: -7 }, 'learner'],
  ['exercise', '在家舒展活动', 'leisure', { health: 17, energy: -8, fulfillment: 15 }, 'sport'],
  ['read', '读几页喜欢的书', 'leisure', { fulfillment: 33, energy: 1 }, 'book'],
  ['draw', '做一幅速写', 'leisure', { fulfillment: 31, energy: -3 }, 'art'],
  ['practice', '练习一项手艺', 'leisure', { fulfillment: 30, energy: -5 }, 'craft'],
  ['organize', '收拾房间和随身物品', 'errand', { fulfillment: 25, energy: -7 }, 'day'],
  ['budget', '整理家庭开支', 'errand', { fulfillment: 23, social: 4 }, 'adult'],
  ['family-plan', '和伴侣商量今后的家庭安排', 'support', { social: 29, fulfillment: 22 }, 'family-plan', 'family'],
  ['upbringing', '陪孩子学习或做游戏', 'support', { social: 25, fulfillment: 20, energy: -5 }, 'parent', 'parenting'],
  ['marry', '考虑和心仪对象的长期关系', 'support', { social: 17, fulfillment: 23 }, 'partnership', 'partnership'],
  ['retire', '安排退休后的一周', 'errand', { fulfillment: 24, energy: 5 }, 'older'],
  ['recover', '在家休养', 'rest', { energy: 24, health: 24 }, 'unwell'],
  ['learn-skill', '自学一项工作技能', 'leisure', { fulfillment: 23, energy: -6 }, 'career', 'training'],
  ['review-new-role', '整理新岗位的学习笔记', 'leisure', { fulfillment: 34, energy: -5 }, 'new-role', 'training'],
  ['ease-recovery', '照着上次诊疗的建议调养', 'rest', { health: 18, energy: 25 }, 'experienced-care'],
  ['journal', '写下今天的感受', 'support', { fulfillment: 17, energy: 5 }, 'reflect'],
  ['breathing', '坐下做一会儿放松练习', 'support', { energy: 18, fulfillment: 7 }, 'strained'],
  ['music', '安静听一会儿音乐', 'leisure', { energy: 8, fulfillment: 21 }, 'music'],
  ['rhythm', '跟着节拍练习歌曲', 'leisure', { energy: -4, fulfillment: 23, social: 4 }, 'music'],
  ['read-news', '读镇上的公告和活动消息', 'errand', { fulfillment: 16 }, 'civic-interest'],
  ['household-check', '清点储物柜里的日用品', 'errand', { fulfillment: 14, energy: -2 }, 'household'],
  ['pantry-plan', '看看家里的食材，安排下一餐', 'errand', { fulfillment: 15 }, 'hungry'],
  ['stretch', '在门前做轻度拉伸', 'leisure', { energy: 6, health: 12 }, 'sport'],
  ['recovery-routine', '练习上次康复时学到的动作', 'leisure', { energy: -4, health: 17, fulfillment: 13 }, 'experienced-care'],
  ['preview-lesson', '预习下一堂课', 'leisure', { fulfillment: 26, energy: -9 }, 'learner', 'training'],
  ['practice-writing', '练习写作和表达', 'leisure', { fulfillment: 23, energy: -5 }, 'writing', 'training'],
  ['practice-calculation', '练习口算和读表', 'leisure', { fulfillment: 22, energy: -5 }, 'science', 'training'],
  ['sort-toys', '把玩具按形状和颜色分组', 'leisure', { fulfillment: 17, energy: 2 }, 'young'],
  ['stories', '练习讲一个短故事', 'leisure', { fulfillment: 21, social: 4 }, 'young'],
  ['route-plan', '查看明天通勤的路线', 'errand', { fulfillment: 14, energy: -2 }, 'commuter'],
  ['tool-plan', '画一张手作的草图', 'leisure', { fulfillment: 25, energy: -6 }, 'craft', 'training'],
]
const recipes = {
  home,
  health: [
    ['exam', '接受检查', 'health', { health: 37, energy: 7 }, 'unwell'],
    ['follow-up', '预约复查', 'health', { health: 25, fulfillment: 13 }, 'mature'],
    ['recover', '安排康复', 'health', { health: 30, energy: 7 }, 'injured'],
    ['maternal', '接受产前随访', 'health', { health: 22, fulfillment: 15 }, 'expecting'],
    ['prevention', '咨询预防保健', 'health', { health: 22, fulfillment: 8 }, 'cautious'],
    ['triage', '接诊与分流', 'work', { energy: -10, fulfillment: 39, social: 14 }, 'shift'],
    ['records', '更新健康记录', 'work', { energy: -5, fulfillment: 33, social: 3 }, 'shift'],
  ],
  school: [
    ['read', '阅读和表达练习', 'study', { fulfillment: 32, energy: -6, social: 5 }, 'learner'],
    ['science', '做课堂科学练习', 'study', { fulfillment: 38, energy: -10, social: 5 }, 'learner'],
    ['exam', '完成一组作业', 'study', { fulfillment: 36, energy: -10 }, 'learner'],
    ['club', '参加课外小组', 'leisure', { fulfillment: 28, social: 29, energy: -7 }, 'learner'],
    ['mentor', '组织教学活动', 'work', { fulfillment: 38, energy: -12, social: 13 }, 'shift'],
    ['tutor', '给学生答疑', 'work', { fulfillment: 32, energy: -8, social: 14 }, 'shift'],
    ['return', '咨询复学安排', 'support', { fulfillment: 29, social: 22 }, 'detached', 'return-study'],
    ['notes', '整理课堂笔记', 'leisure', { fulfillment: 17, energy: -3 }, 'learner'],
    ['read-alone', '独自读几页书', 'leisure', { fulfillment: 18, energy: 6 }, 'book'],
    ['draw-break', '在座位上画画', 'leisure', { fulfillment: 18, energy: 4 }, 'art'],
  ],
  nursery: [
    ['care', '带孩子做游戏', 'work', { fulfillment: 34, social: 13, energy: -9 }, 'shift'],
    ['plans', '整理托育安排', 'work', { fulfillment: 31, energy: -7 }, 'shift'],
    ['ask', '咨询附近托育', 'support', { fulfillment: 20, social: 12 }, 'parent'],
  ],
  civic: [
    ['enquire', '咨询社区事务', 'errand', { fulfillment: 25, social: 15 }, 'adult'],
    ['public-service', '办理居民申请', 'work', { fulfillment: 35, social: 13, energy: -8 }, 'shift'],
    ['enrol', '了解就业与培训岗位', 'errand', { fulfillment: 26, social: 19 }, 'career', 'job'],
    ['enterprise', '咨询开店与资金安排', 'errand', { fulfillment: 33, social: 12 }, 'entrepreneur', 'business'],
    ['support', '联系社区支持人员', 'support', { social: 27, fulfillment: 24 }, 'strained'],
    ['plan-city', '整理街区建设需求', 'work', { fulfillment: 35, energy: -7 }, 'shift'],
  ],
  repair: [
    ['inspect', '检查设备状态', 'work', { fulfillment: 35, energy: -8 }, 'shift'],
    ['maintain', '维护工具与零件', 'work', { fulfillment: 31, energy: -10 }, 'shift'],
    ['crew', '配合工友作业', 'work', { fulfillment: 37, energy: -12, social: 16 }, 'shift'],
    ['learn', '请教维修技巧', 'leisure', { fulfillment: 27, energy: -5, social: 8 }, 'craft', 'training'],
  ],
  market: [
    ['purchase', '看看日用品和价格', 'leisure', { fulfillment: 20 }, 'day'],
    ['supplies', '比较几种家用物资', 'leisure', { fulfillment: 24, energy: -5 }, 'family'],
    ['craft', '看看手作摊位', 'leisure', { fulfillment: 33, social: 12 }, 'craft'],
    ['collect', '逛集市看看新鲜食材', 'leisure', { fulfillment: 25 }, 'food'],
    ['sell', '整理摊位与招待顾客', 'work', { energy: -10, fulfillment: 36, social: 16 }, 'shift'],
    ['deliver', '收货与清点', 'work', { energy: -7, fulfillment: 33 }, 'shift'],
  ],
  meal: [
    ['eat', '吃一顿简单的饭', 'meal', { hunger: -66, energy: 8 }, 'hungry'],
    ['taste', '尝尝店里的新菜', 'meal', { hunger: -37, fulfillment: 27 }, 'food'],
    ['company', '坐下聊聊近况', 'visit', { social: 34, fulfillment: 18 }, 'social'],
    ['cook', '备菜与出餐', 'work', { fulfillment: 38, energy: -11 }, 'shift'],
    ['serve', '招待来客', 'work', { fulfillment: 33, social: 15, energy: -9 }, 'shift'],
  ],
  library: [
    ['borrow', '借一本感兴趣的书', 'leisure', { fulfillment: 31, social: 8 }, 'book'],
    ['quiet', '找个安静座位', 'support', { fulfillment: 24, energy: 15 }, 'strained'],
    ['science', '查找科普资料', 'leisure', { fulfillment: 33, energy: -4 }, 'science'],
    ['study', '练习一项新技能', 'leisure', { fulfillment: 28, energy: -7 }, 'career', 'training'],
    ['organize', '整理图书与借阅记录', 'work', { fulfillment: 34, social: 7, energy: -8 }, 'shift'],
    ['new-topic', '找一本平常很少看的书', 'leisure', { fulfillment: 25, energy: -3 }, 'curiosity'],
    ['writing-desk', '借阅览室的桌子写一会儿', 'leisure', { fulfillment: 24, energy: -5 }, 'writing'],
    ['read-bulletin', '看看最近的活动公告', 'errand', { fulfillment: 14, social: 5 }, 'civic-interest'],
  ],
  park: [
    ['stroll', '沿步道散步', 'leisure', { fulfillment: 25, health: 13 }, 'day'],
    ['running', '进行户外训练', 'leisure', { fulfillment: 31, health: 22, energy: -14 }, 'sport'],
    ['chat', '坐一坐等朋友', 'visit', { fulfillment: 15, social: 29 }, 'social'],
    ['photo', '选景拍几张照片', 'leisure', { fulfillment: 36, energy: -4 }, 'art'],
    ['gardening', '观察花木与植被', 'leisure', { fulfillment: 36, energy: -4 }, 'nature'],
    ['rest', '坐在树荫下透气', 'rest', { energy: 24, fulfillment: 15 }, 'tired'],
    ['mental', '在安静的步道散心', 'support', { fulfillment: 21, social: 12, health: 9 }, 'strained'],
    ['kids', '带孩子去游乐区', 'leisure', { fulfillment: 24, social: 25, energy: -8 }, 'parent', 'parenting'],
    ['clean', '维护花圃和公共空间', 'work', { fulfillment: 34, energy: -11 }, 'shift'],
  ],
  care: [
    ['visit', '参加日间照护', 'support', { health: 16, social: 27, fulfillment: 15 }, 'older'],
    ['peer', '参加互助活动', 'support', { social: 30, fulfillment: 24 }, 'strained'],
    ['support', '和照护人员聊聊近况', 'support', { social: 28, fulfillment: 25 }, 'grief'],
    ['duty', '安排日间照护', 'work', { fulfillment: 38, social: 15, energy: -10 }, 'shift'],
  ],
}
const industryServices = {
  water: [['monitor', '巡看水务设备和读数'], ['operate', '操作水处理设备']],
  energy: [['monitor', '检查出力和配电负荷'], ['operate', '值守电力设备']],
  logistics: [['check', '核对仓位和发货单'], ['handover', '交接运输班次']],
  industry: [['assemble', '操作生产与装配设备'], ['quality', '检查产件质量']],
  technology: [['validate', '验证控制器样件'], ['bench', '整理实验台与数据']],
  sanitation: [['sorting', '操作分拣与回收设备'], ['yard', '检查处置库存']],
  telecom: [['network', '巡检通信与报警设备'], ['handover', '交接调度信息']],
  transport: [['fleet', '检查车辆和设备'], ['schedule', '核对车辆轮班计划']],
  rescue: [['readiness', '清点救援装备并值守'], ['practice', '做现场处置演练']],
}
for (const [service, tasks] of Object.entries(industryServices)) {
  recipes[service] = tasks.map(([id, label], index) =>
    [id, label, 'work', { fulfillment: 30 + index * 5, energy: -7 - index * 3 }, 'shift'])
  recipes[service].push(['reflect', '复盘本岗位的操作经验', 'work', { fulfillment: 35, energy: -5 }, 'experienced-shift', 'training'])
}
const roleGroups = {
  home: '日常生活', health: '医疗健康', school: '学习教育', nursery: '托育', civic: '镇务', repair: '维护工程',
  market: '商业采购', meal: '饮食', library: '文化学习', park: '户外与休闲', care: '互助照护',
  water: '水务', energy: '能源', logistics: '物流', industry: '制造', technology: '研发',
  sanitation: '环卫', telecom: '通信', transport: '交通', rescue: '应急',
}
const styles = [
  { id: 'brief', title: '短时', length: 0.56, intensity: 0.59 },
  { id: 'normal', title: '常规', length: 1, intensity: 1 },
  { id: 'extended', title: '加深', length: 1.62, intensity: 1.36 },
]
const baseDuration = { rest: 52, sleep: 155, meal: 29, support: 32, leisure: 36, errand: 31, health: 39, work: 59, study: 53, visit: 30 }
const woodland = [
  ['woodland-hike', '绕湖走一圈', 'leisure', { fulfillment: 31, health: 17, energy: -6 }, 'sport'],
  ['woodland-birds', '沿湖观察水鸟', 'leisure', { fulfillment: 35, health: 9 }, 'nature'],
  ['woodland-photo', '拍下湖面和林间的光影', 'leisure', { fulfillment: 38, energy: -4 }, 'art'],
]
const nodeById = new Map()
const byVenue = new Map()
const gates = new Map()
const roots = new Map(Object.keys(recipes).map(service => [service, new Set()]))
for (const place of Object.values(places)) {
  const service = place.beds ? 'home' : place.service
  const rows = recipes[service]
  if (!rows) continue
  const venueNodes = []
  const intents = place.features === 'woodland' ? rows.concat(woodland) : rows
  for (const [id, phrase, kind, effects, requirement, commitment] of intents) {
    const parent = service + '/' + id
    const medicalProgram = kind === 'health' ? healthIntentPrograms[id] : undefined
    roots.get(service).add(parent)
    if (!gates.has(parent)) gates.set(parent, { id: parent, phrase, requirement, commitment })
    const allowedStyles = ['sleep', 'health', 'meal'].includes(kind)
      ? styles.slice(0, 2) : styles
    const variants = allowedStyles.map(style => {
      const key = `${parent}/${place.id}/${style.id}`
      const label = (place.beds ? '' : '到' + place.name + ' · ') + phrase + (style.id === 'normal' ? '' : '（' + style.title + '）')
      const leaf = Object.freeze({
        id: key, nodeId: key, parent, label, kind, destination: place.id, style: style.id,
        choiceGroup: medicalProgram ? `medical:${medicalProgram}:${place.id}` : `${parent}/${place.id}`,
        medicalProgram,
        duration: Math.max(12, Math.round(baseDuration[kind] * style.length)),
        effects: Object.freeze(Object.fromEntries(Object.entries(effects).map(([stat, magnitude]) => [stat, Math.round(magnitude * style.intensity)]))),
        source: '共享决策树', requirement, commitment,
      })
      nodeById.set(key, leaf)
      return leaf
    })
    venueNodes.push({ variants, requirement, tag: service })
  }
  byVenue.set(place.id, venueNodes)
}
const dynamic = new Map([
  ...Object.entries(medicalPrograms).map(([id, program]) => [`health-${id}`, { label: program.name, parent: `医疗/${program.name}` }]),
  ['incident-report', { label: '通知处置人员', parent: '事件/目击' }],
  ['incident-aid', { label: '到场协助救护', parent: '事件/响应' }],
  ['incident-repair', { label: '到场修复故障', parent: '事件/响应' }],
  ['incident-care', { label: '去门诊检查伤情', parent: '事件/伤者' }],
  ['incident-avoid', { label: '离开现场并暂避', parent: '事件/见闻' }],
  ['incident-relay', { label: '提醒家人绕行', parent: '事件/转述' }],
  ['event-repair', { label: '参与抢修', parent: '事件/设施' }],
  ['event-attend', { label: '参加社区活动', parent: '社交/活动' }],
  ['social-visit', { label: '探访熟人', parent: '社交/关系' }],
  ['social-invite', { label: '邀请熟人', parent: '社交/关系' }],
  ['peer-invitation', { label: '回应居民的邀请', parent: '社交/邀请' }],
  ['peer-confirmation', { label: '赴对方已确认的约会', parent: '社交/会面' }],
  ['peer-recommendation', { label: '考虑聊天中的推荐', parent: '社交/转告' }],
  ['peer-presence', { label: '会见主动到场的居民', parent: '社交/见面' }],
  ['recovery', { label: '休养和调整', parent: '生活/照料' }],
  ['work-shift', { label: '按本人的班次到岗', parent: '职业/班次' }],
  ['school-shift', { label: '按课程安排到校', parent: '教育/日常' }],
  ['school-drop', { label: '送孩子到校并与教职工交接', parent: '家庭/接送' }],
  ['care-escort', { label: '陪孩子就医并办理返家交接', parent: '家庭/陪诊' }],
  ['school-pickup', { label: '到校接孩子并陪同回家', parent: '家庭/接送' }],
  ['school-recover', { label: '接回照护中断的孩子', parent: '家庭/接送' }],
  ['school-wait', { label: '在校或在安全地点等待交接', parent: '教育/照护' }],
  ['school-duty', { label: '放学后在校照看未接走的孩子', parent: '职业/学校值班' }],
  ['school-lunch', { label: '在学校吃从家带来的午饭', parent: '教育/日常' }],
  ['school-quiet', { label: '在照看范围内独处一会儿', parent: '教育/情绪' }],
  ['school-break', { label: '在照看范围内休息', parent: '教育/日常' }],
  ['school-read', { label: '在校内独自读书', parent: '教育/自主学习' }],
  ['school-draw', { label: '在校内画画', parent: '教育/兴趣' }],
  ['school-organize', { label: '整理书包或当天的笔记', parent: '教育/日常' }],
  ['school-practice', { label: '自己练习一项课堂内容', parent: '教育/自主学习' }],
  ['school-friend', { label: '和在校的同伴聊天', parent: '教育/同伴' }],
  ['school-help', { label: '向在校的教职工求助', parent: '教育/照护' }],
  ['home-childcare', { label: '在家陪伴并照看年幼的孩子', parent: '家庭/照护' }],
  ['family-ready', { label: '近期准备迎接孩子', parent: '家庭/生育安排' }],
  ['family-improve', { label: '先改善住房与照护', parent: '家庭/生育安排' }],
  ['family-defer', { label: '暂缓家庭安排', parent: '家庭/生育安排' }],
  ['family-skip', { label: '维持当前家庭安排', parent: '家庭/生育安排' }],
  ['growth-infant', { label: '早期探索与发出信号', parent: '成长/新生与幼儿' }],
  ['growth-preschool', { label: '学龄前自主游戏与练习', parent: '成长/学龄前' }],
  ['growth-primary', { label: '在家学习、游戏和求助', parent: '成长/小学' }],
  ['growth-movement', { label: '练习身体协调', parent: '成长/动作探索' }],
  ['growth-language', { label: '尝试说出熟悉事物的名字', parent: '成长/语言' }],
  ['growth-self-care', { label: '练习独立穿衣和收纳', parent: '成长/生活自理' }],
  ['growth-school-prep', { label: '整理上学用品', parent: '成长/上学准备' }],
  ['growth-talk-feelings', { label: '和家人说出自己的感受', parent: '成长/情绪表达' }],
  ['growth-future', { label: '了解可行的成年去向', parent: '成长/中学' }],
  ['growth-adult-path', { label: '推演升学、就业与试岗', parent: '成长/成年起步' }],
  ['career-application', { label: '向实际空缺投递申请', parent: '职业/双向招聘' }],
  ['career-accept', { label: '接受单位的录用并办理签约', parent: '职业/双向招聘' }],
  ['career-decline', { label: '拒绝单位的录用', parent: '职业/双向招聘' }],
  ['career-consider', { label: '在录用到期前继续权衡', parent: '职业/双向招聘' }],
  ['career-stay', { label: '保留现职或学籍', parent: '职业/生涯安排' }],
  ['career-resign', { label: '主动辞职并交接', parent: '职业/生涯安排' }],
  ['career-shift', { label: '申请调整班次', parent: '职业/生涯安排' }],
  ['career-retire', { label: '主动提前退休', parent: '职业/生涯安排' }],
  ['career-training', { label: '在带教下完成实训', parent: '职业/资格' }],
  ['career-business', { label: '用积蓄筹备商铺', parent: '职业/经营' }],
  ['career-study', { label: '申请重新进修', parent: '教育/生涯安排' }],
  ['career-self-study', { label: '自主学习与复盘', parent: '教育/生涯安排' }],
  ['career-study-withdrawal', { label: '暂时离开进修项目', parent: '教育/生涯安排' }],
  ['career-home-support', { label: '请求家人提供生活费', parent: '家庭/生活安排' }],
  ['career-care', { label: '留出时间照护家人', parent: '家庭/生活安排' }],
  ['career-pause', { label: '暂缓求职并在家休息', parent: '生活/生涯安排' }],
  ['career-volunteer', { label: '参加社区志愿服务', parent: '社区/生涯安排' }],
  ['career-offense', { label: '违规获利与治安后果', parent: '秩序/事件' }],
  ['career-restitution', { label: '主动返还并交由治安站受理', parent: '秩序/处置' }],
  ['growth-self', { label: '自主练习、规划与传承', parent: '成长/成年' }],
  ['growth-parent-play', { label: '投入自己的时间陪孩子玩', parent: '家庭/陪伴' }],
  ['growth-parent-guide', { label: '依据实际尝试给出反馈', parent: '家庭/反馈' }],
  ['growth-toy-delivery', { label: '把已付款的玩具实际送回家', parent: '家庭/补给' }],
  ['home-rest', { label: '回家休息', parent: '生活/照料' }],
  ['home-meal', { label: '补充饮食', parent: '生活/照料' }],
  ['home-sleep', { label: '睡觉恢复体力', parent: '生活/照料' }],
  ['health-visit', { label: '前往就诊', parent: '健康/照料' }],
  ['local-errand', { label: '外出办事', parent: '生活/事务' }],
  ['local-leisure', { label: '安排个人兴趣', parent: '生活/兴趣' }],
  ['project-build', { label: '到场执行施工工单', parent: '职业/工程' }],
  ['project-order', { label: '按工序向本地供应点下单', parent: '职业/采购' }],
  ['project-haul', { label: '装车运至工地并签收', parent: '职业/运输' }],
  ['order-patrol', { label: '按治安需求巡查街区', parent: '职业/秩序' }],
  ['civic-survey', { label: '现场勘查设施扩建或翻修', parent: '职业/规划' }],
  ['civic-review', { label: '审议规划并拨付工程预算', parent: '职业/规划' }],
  ['food-haul', { label: '装运食材并签收入库', parent: '职业/物流' }],
  ['industry-haul', { label: '按工单装运原料、成品或回收物', parent: '职业/物流' }],
  ['food-purchase', { label: '到有货的市场采购食材', parent: '生活/供给' }],
  ...[['staple', '谷物豆类'], ['protein', '蛋肉鱼豆'], ['produce', '蔬果'], ['sealed', '密封即食餐']].flatMap(([id, label]) => [
    [`home-menu-${id}`, { label: `使用库存中的${label}用餐`, parent: '生活/饮食' }],
    [`buy-menu-${id}`, { label: `按批次购买${label}`, parent: '生活/供给' }],
  ]),
  ['food-home', { label: '把采购的食材送到家中', parent: '生活/供给' }],
  ['utility-water', { label: '在有水的取水点补水', parent: '生活/供给' }],
  ['utility-power', { label: '去有电的设施休息和充电', parent: '生活/供给' }],
  ['buy-essentials', { label: '到有货的商店买日用品', parent: '生活/供给' }],
  ['buy-vehicle', { label: '探访交付点购买车辆', parent: '生活/出行' }],
])

const commonNode = {
  rest: 'home-rest', sleep: 'home-sleep', meal: 'home-meal', health: 'health-visit',
  work: 'work-shift', study: 'school-shift', leisure: 'local-leisure', errand: 'local-errand',
  repair: 'event-repair', support: 'recovery', visit: 'social-visit', invite: 'social-invite', opportunity: 'event-attend',
}
export function nodeForAction(option) {
  return option.nodeId ?? commonNode[option.kind]
}
export function describeNode(id) {
  const leaf = nodeById.get(id)
  if (leaf) {
    const gate = gates.get(leaf.parent)
    const group = roleGroups[leaf.parent.split('/')[0]]
    const style = styles.find(item => item.id === leaf.style).title
    return { label: leaf.label, parent: gate.phrase, group, requirement: leaf.requirement,
      path: [group, gate.phrase, places[leaf.destination].name, style] }
  }
  return dynamic.get(id) ?? null
}

export const experienceKey = option => nodeById.get(nodeForAction(option))?.parent ?? nodeForAction(option) ?? option.kind
export const decisionTreeStats = Object.freeze({
  groups: roots.size, intents: gates.size, leaves: nodeById.size, eventTemplates: dynamic.size,
  byGroup: Object.freeze([...roots].map(([service, parents]) => ({
    service, intents: parents.size,
    leaves: [...nodeById.values()].filter(leaf => parents.has(leaf.parent)).length,
  }))),
})

export function decisionProfile(resident, local, state, working, reachable = id => state.urban.assets[id]?.active) {
  const nearby = Object.values(local).flatMap(ids => ids.filter(reachable))
  const venues = [...new Set([resident.home, resident.work, ...nearby].filter(Boolean))]
  const menu = venues.flatMap(venue => byVenue.get(venue) ?? []).filter(item => {
    const node = item.variants[0]
    if (resident.age < 6 && item.tag !== 'home') return false
    if (node.kind === 'work') return node.destination === resident.work && ['worker', 'owner'].includes(resident.kind)
    if (node.kind === 'study') return node.destination === resident.work && resident.kind === 'student'
    if (item.tag === 'school' && item.requirement !== 'detached') return node.destination === resident.work && resident.kind === 'student'
    return true
  })
  const interests = new Set(resident.interests)
  const newRole = resident.timeline.find(entry => ['工作', '开业', '调任', '晋升'].includes(entry.title) && state.time - entry.time < 14 * 1440)
  return { menu, interests, working, resident, newRole }
}

function motivation(requirement, profile, projected) {
  const { resident, interests } = profile
  const { needs } = projected
  const hour = (projected.time % 1440) / 60
  const stress = projected.stress ?? resident.mood.stress
  const mood = projected.moodValue ?? resident.mood.value
  const likes = (...tags) => tags.some(tag => interests.has(tag))
  switch (requirement) {
    case 'tired': return 58 - needs.energy
    case 'night': return (hour >= 21 || hour < 5 ? 25 : -30) + (100 - needs.energy) * 0.2
    case 'hungry': return needs.hunger - 35
    case 'family': return resident.partnerId || resident.parents.length || resident.children.length ? 12 + (90 - needs.social) * 0.16 : null
    case 'food': return (likes('烘焙', '美食', '咖啡') ? 15 : -22) + needs.hunger * 0.18
    case 'strained': return stress - 51 + (52 - mood) * 0.36 + resident.setback * 0.12
    case 'grief': return resident.grief > 0 ? resident.grief - 20 : null
    case 'young': return resident.age < 6 ? 31 : null
    case 'learner': return resident.kind === 'student' ? 11 + (88 - resident.education) * 0.15 : null
    case 'sport': return resident.age >= 6 ? (likes('运动', '跑步', '散步') ? 18 : -25) + needs.energy * 0.09 : null
    case 'book': return resident.age >= 6 ? (likes('阅读', '科学') ? 23 : -24) - needs.fulfillment * 0.11 : null
    case 'art': return resident.age >= 6 ? (likes('摄影', '绘画', '音乐') ? 27 : -24) - needs.fulfillment * 0.12 : null
    case 'craft': return resident.age >= 8 ? (likes('手作', '园艺') ? 12 : -26) + resident.traits.ambition * 13 : null
    case 'music': return (likes('音乐') ? 20 : -20) - needs.fulfillment * 0.09
    case 'writing': return resident.age >= 6 ? (likes('阅读', '绘画') ? 15 : -27) + resident.education * 0.12 : null
    case 'curiosity': return resident.age >= 6 ? -16 + resident.traits.ambition * 20 + (100 - needs.fulfillment) * 0.18 : null
    case 'reflect': return resident.age >= 8 ? -28 + stress * 0.46 + (50 - mood) * 0.18 : null
    case 'civic-interest': return resident.age >= 12 ? (likes('公益') ? 20 : -21) + resident.traits.sociability * 9 : null
    case 'household': return resident.age >= 12 ? -13 + resident.traits.caution * 22 : null
    case 'commuter': return resident.work && resident.age >= 12 ? -10 + resident.traits.caution * 20 : null
    case 'day': return (hour >= 6 && hour <= 21 ? 13 : -24) - needs.fulfillment * 0.12
    case 'adult': return resident.age >= 18 ? 8 : null
    case 'family-plan': return resident.partnerId && resident.age >= 20 && resident.age <= 44 ? -21 + resident.traits.family * 47 : null
    case 'parent': return resident.children.length ? 16 + (78 - needs.social) * 0.12 : null
    case 'partnership': return !resident.partnerId && resident.age >= 20 ? -32 + resident.traits.partnership * 53 : null
    case 'older': return resident.age >= 60 ? 23 : null
    case 'unwell': return 66 - needs.health
    case 'career': return resident.age >= 16 && resident.age < 60 ? (resident.work ? -28 : 12) + resident.traits.ambition * 31 + resident.setback * 0.13 : null
    case 'mature': return resident.age >= 45 ? 76 - needs.health : null
    case 'injured': return resident.exposure.injury > 0 ? 13 + resident.exposure.injury * 0.5 : null
    case 'expecting': return resident.pregnancy ? 32 : null
    case 'cautious': return -24 + resident.traits.caution * 33 + (75 - needs.health) * 0.34
    case 'shift': return profile.working(projected.time) ? 13 + resident.traits.ambition * 15 : null
    case 'detached': return resident.age < 18 && resident.role === '暂离工作或学业' ? 37 : null
    case 'entrepreneur': return resident.age >= 23 && resident.age < 63 && resident.kind !== 'owner'
      ? -30 + resident.traits.ambition * 40 + Math.min(19, projected.savings / 24 || 0) : null
    case 'social': return 59 - needs.social + resident.traits.sociability * 15
    case 'science': return resident.age >= 6 ? (likes('科学') ? 29 : -26) - needs.fulfillment * 0.08 : null
    case 'nature': return (likes('自然', '园艺') ? 25 : -24) - needs.fulfillment * 0.1
    case 'new-role': return profile.newRole ? 18 + needs.energy * 0.15 : null
    case 'experienced-care': return (resident.decisionExperience?.quality?.health ?? 0) >= 1 ? 48 - needs.health * 0.45 : null
    case 'experienced-shift': return (resident.decisionExperience?.quality?.work ?? 0) >= 2.4
      && profile.working(projected.time) ? 24 + resident.traits.ambition * 13 : null
    default: return null
  }
}

export function sharedCandidates(profile, projected, isOpen, projectedSearch = false, canUse = () => true) {
  const options = []
  const { resident } = profile
  const stress = projected.stress ?? resident.mood.stress
  const durationFit = (projected.needs.energy - 61) * 0.12 - stress * 0.08
  for (const item of profile.menu) {
    const exemplar = item.variants[0]
    if (resident.age < 6 && item.tag !== 'home') continue
    if (['work','study'].includes(exemplar.kind) && (exemplar.destination !== resident.work || projected.jobMinutes > 320)) continue
    if (resident.medicalLeaveDay > Math.floor(projected.time / 1440) && ['work','study'].includes(exemplar.kind)) continue
    // All duration variants share these eligibility checks. Apply them before the continuation quota.
    if (!canUse(exemplar)) continue
    const value = motivation(item.requirement, profile, projected)
    if (value === null || !isOpen(exemplar.destination, projected.time)) continue
    if (projectedSearch) {
      const style = durationFit < -4 ? 'brief' : durationFit > 3 ? 'extended' : 'normal'
      const leaf = item.variants.find(variant => variant.style === style) ?? item.variants[1]
      const motive = value * (value < 0 ? 0.84 : 0.36)
      const proximity = projected.location === leaf.destination ? 7 : 0
      const repeat = projected.lastAction === leaf.id ? -14 : 0
      options.push({ leaf, motive, order: motive + proximity + repeat })
      continue
    }
    for (const leaf of item.variants) {
      const durationPreference = leaf.style === 'brief' ? -durationFit * 0.55 : leaf.style === 'extended' ? durationFit : 0
      options.push({ ...leaf, motive: value * (value < 0 ? 0.84 : 0.36), durationPreference })
    }
  }
  if (!projectedSearch) return options
  return options.sort((a, b) => b.order - a.order).slice(0, 18).map(({ leaf, motive }) => ({ ...leaf, motive }))
}
