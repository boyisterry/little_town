import { districts, places } from './world-data.js'
import { canTakeRepairShift, repairSupply } from './town-systems.js'
import { setMood } from './population.js'

const rank = { heard: 0, affected: 1, witness: 2, responder: 3, injured: 4 }
const tones = { heard: '听闻', affected: '受到影响', witness: '目击', responder: '接到处置通知', injured: '当事人' }
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const disruption = event => event.type === 'pipe' ? '停水' : event.type === 'fire' ? '火情' : '停电'

export function markIncident(person, incident, role, time, source) {
  const memories = person.incidentMemory ??= []
  const existing = memories.find(memory => memory.id === incident.id)
  if (existing && rank[existing.role] >= rank[role]) return false
  if (existing) memories.splice(memories.indexOf(existing), 1)
  const memory = { id: incident.id, type: incident.type, title: incident.title, place: incident.place,
    role, label: tones[role], time, source: source?.id ?? null, sourceName: source?.name ?? null,
    discussed: existing?.discussed ?? false, acted: existing?.acted ?? false }
  memories.push(memory)
  if (memories.length > 14) memories.shift()
  if (role === 'witness') {
    incident.witnesses ??= []
    if (!incident.witnesses.includes(person.id)) incident.witnesses.push(person.id)
    person.mood.alarm = Math.min(100, (person.mood.alarm ?? 0) + (incident.type === 'traffic' ? 53 : 15) * (1.1 - person.traits.resilience * 0.40))
    setMood(person, -5, 11 * (1.1 - person.traits.resilience * 0.55), '在附近看到' + (incident.type === 'traffic' ? '交通事故' : disruption(incident) + '的抢修现场'))
  } else if (role === 'heard') {
    const close = (person.relationships[source.id] ?? 0) >= 55
    person.mood.worry = Math.min(100, (person.mood.worry ?? 0) + (close ? 40 : 11))
    setMood(person, -0.8, 3.2, '从' + source.name + '听到街区消息')
  } else if (role === 'responder') {
    incident.dispatched ??= []
    if (!incident.dispatched.includes(person.id)) incident.dispatched.push(person.id)
    setMood(person, -1, 7, '接到' + (incident.type === 'traffic' ? '事故处置' : disruption(incident) + '抢修') + '通知')
  } else if (role === 'injured') {
    person.mood.alarm = Math.min(100, (person.mood.alarm ?? 0) + 72)
    setMood(person, -3, 6, '刚经历事故，正在寻找帮助')
  }
  return true
}

export function seeIncident(resident, event) {
  if (resident.mode === 'bus' || resident.activityKind === 'sleep') return null
  const separation = near(resident, event)
  if (resident.age >= 6 && separation <= (event.type === 'traffic' ? 24 : 18)) return 'witness'
  if (event.affectedLots?.includes(resident.home) || event.affectedLots?.includes(resident.work)) return 'affected'
  return null
}

export function incidentTopic(first, second, state, specific = null) {
  const candidates = specific ? [specific] : [...state.urban.incidents,
    ...state.urban.archive.filter(event => state.time - event.resolved <= 70)]
  let best = null
  let bestScore = -Infinity
  for (const incident of candidates) {
    const one = first.incidentMemory?.find(memory => memory.id === incident.id)
    const two = second.incidentMemory?.find(memory => memory.id === incident.id)
    if (!one && !two) continue
    if (one?.discussed && two?.discussed) continue
    const separation = Math.min(near(first, incident), near(second, incident))
    if (separation > 32 &&
      ![one?.role, two?.role].some(role => role === 'injured' || role === 'responder' || role === 'affected') &&
      (first.relationships[second.id] ?? 0) < 52) continue
    const firstKnowsMore = !two || (one && rank[one.role] >= rank[two.role])
    const memory = firstKnowsMore ? one : two
    const score = rank[memory.role] * 6 - Math.min(separation, 45) * 0.48
      + (incident.type === 'traffic' ? 8 : 0) - (memory.discussed ? 6 : 0)
    if (score > bestScore) {
      bestScore = score
      best = firstKnowsMore ? { incident, speaker: first, listener: second, memory }
        : { incident, speaker: second, listener: first, memory }
    }
  }
  return best
}

export function eventUtterances({ incident, speaker, listener, memory }, time) {
  const before = listener.incidentMemory?.find(item => item.id === incident.id)
  if (!before) markIncident(listener, incident, 'heard', time, speaker)
  memory.discussed = true
  const hadSeen = before?.role === 'witness' || before?.role === 'injured'
  const district = districts[incident.district].name
  const venue = places[incident.place].name
  const recovered = Boolean(incident.resolved)
  if (incident.type === 'fire') {
    const headline = memory.role === 'responder' ? `接到${venue}的火情通知，救援队正在集合。`
      : `${venue}发生了火情，那里的住户需要临时住处。`
    return [[speaker.id, headline], [listener.id, '我去确认家人是否已到安全住处。'],
      [speaker.id, recovered ? '火情已控制了，受损住处还要等验收。' : '现场交给消防员处置，住户先去安全地点。']]
  }
  if (incident.type !== 'traffic') {
    const outage = disruption(incident)
    const need = incident.type === 'pipe' ? '取水' : '用电'
    const headline = memory.role === 'responder' ? `接到通知了，要去${venue}附近抢修${outage}故障。`
      : memory.role === 'witness' ? `我刚在${venue}附近看到抢修点了。`
        : memory.role === 'heard' ? `${memory.sourceName}说${district}有些地方${outage}了。` : `我这边${outage}了，准备去附近还能${need}的地方。`
    return [
      [speaker.id, headline],
      [listener.id, before ? '我也知道这事。附近的店什么时候能恢复？' : '原来如此，我先问问家里有没有受到影响。'],
      [speaker.id, recovered ? '这段线路已经修好了，可以查看现在的供应情况。' : '先看看其他街区哪里还能用。'],
    ]
  }
  const headline = memory.role === 'injured' ? `我刚才在${venue}附近碰上车祸，得检查一下。`
    : memory.role === 'witness' ? `刚才我在${venue}附近看到一起车祸。`
      : memory.role === 'responder' ? `我接到${venue}附近的车祸通知，要去看看。`
        : `${memory.sourceName}刚告诉我，${venue}附近发生了车祸。`
  const answer = memory.role === 'injured' ? '你还好吗？我帮你把消息通知到该来的人。'
    : hadSeen ? '我也看见了，刚才那段路的车都慢下来了。'
      : before?.role === 'responder' ? '我也收到通知了，先和现场的人确认。'
        : '那段路现在还能走吗？我待会儿原本要经过那里。'
  const advice = recovered ? '道路已经恢复了，经过时还是慢一点。'
    : incident.responded?.length ? '已经有人到场，暂时走旁边的街更顺。'
      : incident.reportedBy ? '已经通知处置人员了，那段路先绕开。'
        : '车道临时封了，先绕一条街走。'
  return [[speaker.id, headline], [listener.id, answer], [speaker.id, advice]]
}

export function responseActions(resident, state, clinic, time = state.time) {
  const options = []
  for (const incident of state.urban.incidents) {
    if (time >= incident.until) continue
    const memory = resident.incidentMemory?.find(item => item.id === incident.id)
    if (!memory) continue
    const source = incident.type === 'traffic' ? '交通事故' : incident.type === 'fire' ? '住宅火情' : disruption(incident) + '故障'
    const locus = places[incident.place].name
    const build = (verb, kind, destination, label, bonus) => ({
      id: `${verb}:${incident.id}`, nodeId: `incident-${verb}`, effect: verb, kind, destination, label,
      source, bonus, incidentId: incident.id, expires: incident.until,
      trigger: {
        type: memory.source ? 'incident-peer' : 'incident', actorId: memory.source, actorName: memory.sourceName,
        actorAction: memory.source ? `转告${incident.title}` : memory.label, time: memory.time,
        eventId: incident.id, place: incident.place,
      },
    })
    if (memory.role === 'injured') {
      if (clinic && resident.exposure.injury > 4) {
        options.push(build('care', 'health', clinic, `到${places[clinic].name}检查事故伤情`, 68))
      }
      continue
    }
    if (resident.age < 6 || (memory.acted && memory.role !== 'responder')) continue
    if (memory.role === 'responder' && (!(incident.networkEdge || incident.type === 'fire') || canTakeRepairShift(state, resident, incident))
      && !(resident.medicalLeaveDay > Math.floor(time / 1440))) {
      const service = places[resident.work]?.service
      const repair = incident.type !== 'traffic' || service === 'repair' || service === 'order'
      const interruption = (incident.affectedLots?.length ?? 0) * 1.3 + Math.floor((time - incident.start) / 45)
      const urgency = incident.networkEdge ? 135 + Math.min(42, interruption) : 67
      if (repair && incident.networkEdge && !incident.partsUsed && resident.repairPart?.item !== (incident.type === 'pipe' ? 'pipes' : 'fixtures')) {
        const supply = repairSupply(state, incident, resident)
        if (supply) options.push({ ...build('collect-repair', 'repair', supply.source, `到${places[supply.source].name}领取抢修件`, urgency),
          nodeId: 'incident-repair', source: '抢修工单 · 领到备件后可到现场施工' })
        continue
      }
      options.push(build(repair ? 'repair' : 'aid', 'repair', incident.place,
        incident.type === 'fire' ? `到${locus}执行消防救援`
          : service === 'order' ? `到${locus}指挥车辆并清理现场`
          : repair ? `到${locus}参与现场抢修` : `到${locus}附近查看伤者情况`, urgency))
    }
    if (!incident.reportedBy && memory.role === 'witness' && resident.age >= 12) {
      options.push(build('report', 'support', resident.location, `通知镇务并说明${locus}附近的情况`, 45))
    }
    if (incident.type === 'traffic' && (memory.role === 'witness' || memory.role === 'heard') && resident.mood.stress >= 30) {
      options.push(build('avoid', 'rest', resident.home, '避开事故路段，回家缓一缓', 11 + resident.traits.caution * 10))
    }
    if (resident.partnerId && memory.role !== 'heard') {
      options.push(build('relay', 'support', resident.location, '把现场消息告诉家人', 14 + resident.traits.sociability * 12))
    }
  }
  return options
}
