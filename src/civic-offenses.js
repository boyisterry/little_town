import { DAY_MINUTES as DAY } from './demographic-rates.js'
import { seededUnit } from './resident-development.js'
import { civilSettlement } from './town-finance.js'
import { places } from './world-data.js'

export function createJustice() {
  return { next: 0, cases: [], opened: 0, resolved: 0 }
}

export function offenseOptions(state, person) {
  const active = state.urban.justice.cases.find(item => item.status === 'open' && item.residentId === person.id)
  if (active) return [{ type: 'restitution', label: '到治安站主动返还并说明情况', destination: 'order_station', caseId: active.id }]
  if (state.time < (person.career.nextOffenseAt ?? 0)) return []
  return [{ type: 'offense', label: '尝试从违法行为中获利', destination: person.home }]
}

function resolveCase(context, item, officer, voluntary) {
  const { state, lookup, record } = context
  const person = lookup(item.residentId)
  const affected = lookup(item.affectedId)
  const returned = person && affected ? civilSettlement(state, person, affected, item.amount, '违法所得返还', item.id) : 0
  const fine = person && !voluntary ? civilSettlement(state, person, 'treasury', 0.8, '治安罚款', item.id) : 0
  Object.assign(item, { status: 'resolved', resolvedAt: state.time, officerId: officer.id, officerName: officer.name, returned, fine, voluntary })
  state.urban.justice.resolved++
  if (person) {
    person.career.offenseRecord = (person.career.offenseRecord ?? 0) + 1
    person.career.nextOffenseAt = state.time + 120 * DAY
  }
  record('life', '治安案件已处理', `${officer.name}办理 · 实返 ${returned.toFixed(2)} 镇币 · 罚款 ${fine.toFixed(2)} 镇币`,
    [item.residentId, item.affectedId, officer.id])
  return { ok: true, detail: `已由${officer.name}登记，实际返还 ${returned.toFixed(2)} 镇币。` }
}

export function executeOffense(context, person, option, officers) {
  const { state, record } = context
  const book = state.urban.justice
  if (option.type === 'restitution') {
    const item = book.cases.find(row => row.id === option.caseId && row.status === 'open' && row.residentId === person.id)
    return item && officers.length ? resolveCase(context, item, officers[0], true) : { ok: false, detail: '等待治安人员受理。' }
  }
  if (option.type !== 'offense' || person.age < 18 || state.time < (person.career.nextOffenseAt ?? 0)
    || book.cases.some(item => item.residentId === person.id && item.status === 'open')) return { ok: false, detail: '当次行为未发生。' }
  const affected = state.residents.find(other => other.id !== person.id && other.age >= 18 && other.home !== person.home
    && places[other.home].district === places[person.home].district && other.career.savings >= 2)
  person.career.nextOffenseAt = state.time + 75 * DAY
  if (!affected) return { ok: false, detail: '当次未发生财物损失。' }
  const id = `case-${++book.next}`
  // 财物损失是模拟账本事件，动作没有对应现实做法。
  const amount = civilSettlement(state, affected, person, 1.2, '案件财物变动', id)
  book.cases.unshift({ id, residentId: person.id, affectedId: affected.id, district: places[person.home].district,
    amount, time: state.time, readyAt: state.time + 2 * DAY, status: 'open' })
  book.opened++
  const archived = book.cases.filter(item => item.status !== 'open')
  if (archived.length > 100) book.cases = book.cases.filter(item => item.status === 'open' || archived.indexOf(item) < 100)
  record('life', '治安站收到财物损失报告', `已登记 ${amount.toFixed(2)} 镇币损失，等待当班巡查员核查。`, [affected.id])
  return { ok: true, detail: '账本出现财物损失，事件进入治安站待核查队列。' }
}

export function reviewOffenses(context, officers) {
  if (!officers.length) return
  const { state } = context
  const day = Math.floor(state.time / DAY)
  const ready = state.urban.justice.cases.filter(item => item.status === 'open' && item.readyAt <= state.time).reverse()
  for (const [index, item] of ready.slice(0, officers.length * 2).entries()) {
    const locallyPatrolled = state.urban.economy.security[item.district]?.last?.time >= state.time - 2 * DAY
    const days = Math.floor((state.time - item.time) / DAY)
    if (seededUnit(day, item.id) < Math.min(0.95, 0.24 + (locallyPatrolled ? 0.22 : 0) + days * 0.04)) {
      resolveCase(context, item, officers[index % officers.length], false)
    }
  }
}
