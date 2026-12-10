import { describeNode } from './decision-library.js'
import { calendarAt } from './demographic-rates.js'
import { topChoices, visibleChoiceLimit } from './resident-search.js'

const tabs = [['round', '本轮选择'], ['peers', '他人影响'], ['history', '近期记录']]
const execution = {
  evaluated: '正在选择', 'awaiting-model': '等待模型回复', committed: '已安排',
  completed: '已完成', interrupted: '已中断',
}
const signals = {
  invite: '收到邀请', accepted: '对方确认', presence: '对方在场', recommendation: '聊天推荐',
  delivery: '送达补货', 'incident-peer': '居民转告', incident: '事件触发',
  'school-handoff': '送学交接', 'household-restock': '家人送菜到家',
  'employment-offer': '用人单位发出录用',
  'care-request': '孩子发出照护信号',
  'toy-home-delivery': '家人买来并送回玩具',
  'medical-referral': '医护开单',
}
const decimal = value => Number.isFinite(value) ? value.toFixed(1) : '—'
const score = value => (value > 0 ? '+' : '') + decimal(value)
const probability = value => !Number.isFinite(value) ? '—' : value === 1 ? '100%'
  : value === 0 ? '0%' : value < 0.0001 ? '<0.01%' : value > 0.9999 ? '>99.99%' : `${(value * 100).toFixed(value < 0.1 ? 2 : 1)}%`

export function createDecisionPanel({ state, town, icon, safe, portrait, formatClock, empty }) {
  function heading(label, extra = '') {
    return `<header class="section-heading"><h3>${label}</h3>${extra}</header>`
  }

  function dated(time) {
    const { year, day } = calendarAt(time)
    return `第 ${year} 年第 ${day} 日 · ${formatClock(time)}`
  }

  function actorLink(trigger) {
    return trigger.actorId && town.resident(trigger.actorId)
      ? `<button type="button" data-action="resident" data-value="${safe(trigger.actorId)}" class="text-button">${safe(trigger.actorName)}</button>`
      : safe(trigger.actorName || '城镇事件')
  }

  function triggerDetail(cue) {
    const chat = cue.conversationId && [...state.events, ...state.chronicle].some(entry => entry.conversationId === cue.conversationId)
    return `<div class="decision-origin">
      <div><span>${safe(signals[cue.type] ?? '行动来源')}</span><small>${dated(cue.time)}</small></div>
      <p>${actorLink(cue)} · ${safe(cue.actorAction)}</p>
      ${chat ? `<button type="button" class="text-button" data-action="decision-dialogue" data-value="${safe(cue.conversationId)}">${icon('MessageCircle', 13)}查看当时的对话</button>` : ''}
    </div>`
  }

  function evidenceRows(facts) {
    return `<dl class="decision-evidence">${facts.map(([key, value]) =>
      `<div><dt>${safe(key)}</dt><dd>${safe(value)}</dd></div>`).join('')}</dl>`
  }

  function explanation(resident, shown, focus) {
    const plan = resident.plan
    const picked = plan.options.find(option => option.id === plan.chosenId)
    if (!picked) return ''
    const comparison = shown.find(option => option.id !== plan.chosenId)
    const sampled = Number.isFinite(picked.probability)
    const first = picked.forecast
    const primary = first?.terms.filter(([, points]) => points > 0).sort((a, b) => b[1] - a[1]).slice(0, 2) ?? []
    const reason = plan.engine === 'model' ? (plan.reason || '已从本轮符合条件的候选中选定。')
      : sampled ? `按本轮权重抽样，这个具体方案被抽中的概率为 ${probability(picked.probability)}。`
        : `上次评估记录了 ${picked.visits} 次访问。`;
    const outsideList = !shown.some(option => option.id === picked.id)
    return `<section class="decision-verdict">
      <div class="decision-verdict-top"><span>${plan.engine === 'model' ? safe(plan.model) : '本地 MCTS'}</span>
        <small>${safe(execution[plan.status] ?? '最近记录')} · ${formatClock(plan.time)}</small></div>
      <h3>${safe(plan.chosen)}</h3>
      <p class="decision-verdict-reason">${safe(reason)}</p>
      ${primary.length ? `<p class="decision-verdict-factors">首步主要收益 ${primary.map(([label, points]) => safe(label) + ' ' + score(points)).join(' · ')}</p>` : ''}
      ${first?.risk ? `<p class="decision-verdict-risk">${safe(first.risk)}。</p>` : ''}
      ${plan.modelFallback ? '<p class="decision-verdict-risk">模型回复不可执行或未及时返回，已采用本地搜索结果。</p>' : ''}
      ${plan.execution ? `<p class="decision-verdict-outcome">${safe(plan.execution)}</p>` : ''}
      ${comparison ? `<div class="decision-compare">
        <span><strong>${sampled ? '本地选择概率' : '本轮回报'}</strong><b>${sampled ? safe(probability(picked.probability)) : decimal(picked.score)}</b></span>
        <span><strong>另一具体方案</strong><b>${sampled ? safe(probability(comparison.probability)) : decimal(comparison.score)}</b></span>
      </div>` : ''}
      ${outsideList ? `<button type="button" class="text-button" data-action="decision-option" data-value="${safe(picked.id)}" aria-expanded="${focus === picked.id}">查看本次已选行动</button>
        ${focus === picked.id ? optionDetails(resident, picked) : ''}` : ''}
    </section>`
  }

  function displayContinuations(resident, option) {
    const root = resident.tree?.root ?? resident.tree
    const choices = root?.children?.find(branch => branch.action?.id === option.id)?.children ?? []
    if (!choices.length) return ''
    return `<div class="decision-continuations"><small>搜索中实际展开的后续行动</small>
      ${choices.map(child => `<div>${icon('ArrowDownRight', 12)}<span>${safe(child.action.label)}</span><b>${child.visits} 次</b></div>`).join('')}
    </div>`
  }

  function optionDetails(resident, option) {
    const review = option.forecast
    const shift = (option.perturbation ?? 0) * 100
    return `<div class="decision-detail">
      ${option.trigger ? triggerDetail(option.trigger) : ''}
      ${option.path ? `<p class="decision-path">${safe(option.path.join(' › '))}</p>` : ''}
      ${option.facts?.length ? evidenceRows(option.facts.map(fact => [fact.key, fact.value])) : ''}
      ${review ? `<div class="decision-sampling">
        <span>预计 ${formatClock(review.arrival)} 到达 · ${review.duration} 分钟活动</span>
        ${option.groupProbability > option.probability ? `<span>这个时长方案的抽样概率 ${safe(probability(option.probability))}</span>` : ''}
        <span>${review.probabilityLabel ?? '估计执行成功率'} ${Math.round(review.chance * 100)}% · ${option.visits ? `推演成功 ${option.successes}／${option.visits}` : '依据首步估值及本轮后续回报基线'}</span>
        <span>用于本轮选择的估计回报 ${decimal(option.score)}</span>
        ${option.perturbation === undefined ? '' : `<span>本轮微扰 ${shift > 0 ? '+' : ''}${shift.toFixed(3)} 个百分点</span>`}
        ${option.expires ? `<span>机会有效至 ${formatClock(option.expires)}</span>` : ''}
        ${review.risk ? `<small>${safe(review.risk)}</small>` : ''}
      </div>
      ${review.terms.length ? `<div class="decision-terms"><small>影响首步回报的权重</small>
        ${review.terms.map(([label, points]) =>
          `<span>${safe(label)}<b class="${points < 0 ? 'is-cost' : 'is-benefit'}">${score(points)}</b></span>`).join('')}</div>` : ''}` : ''}
      ${displayContinuations(resident, option)}
    </div>`
  }

  function listOptions(resident, options, focus) {
    const maximum = Math.max(0.0001, ...options.map(option => option.probability ?? option.visits))
    return `<div class="decision-options">${options.map(option => {
      const mass = option.groupProbability ?? option.probability;
      const selected = option.id === resident.plan.chosenId;
      const expanded = focus === option.id;
      const fallback = describeNode(option.nodeId);
      const brief = option.trigger?.actorName ? `${option.trigger.actorName} · ${signals[option.trigger.type] ?? '触发'}`
        : option.path?.slice(0, 2).join(' › ') || fallback?.parent || option.source;
      return `<article class="decision-option${selected ? ' is-chosen' : ''}">
        <button type="button" class="decision-option-toggle" data-action="decision-option" data-value="${safe(option.id)}" aria-expanded="${expanded}">
          <span><strong>${safe(option.label)}</strong><small>${safe(brief || '')}</small></span>
          <span class="decision-option-score"><b>${selected ? '已选 · ' : ''}${Number.isFinite(mass)
            ? safe(probability(mass)) : decimal(option.score)}</b><small>${option.visits ? `${option.visits} 次访问` : '仅估值'}</small></span>
          ${icon(expanded ? 'ChevronDown' : 'ChevronRight', 15)}
        </button>
        <div class="branch-track"><i style="width:${(mass ?? option.visits / maximum) * 100}%"></i></div>
        ${expanded ? optionDetails(resident, option) : ''}
      </article>`;
    }).join('')}</div>`
  }

  return function render(resident, { decisionTab, decisionOption, decisionContext }) {
    const plan = resident.plan
    if (!plan) return empty('居民正在进行首次决策。')
    const options = plan.options ?? []
    const shown = topChoices(options)
    const count = plan.candidateCount ?? options.length
    const variantLabel = plan.visitedCount != null ? '具体方案 · 访问／可行'
      : plan.candidateCount != null ? '可行方案' : '已记录方案'
    const rankingLabel = shown.every(option => Number.isFinite(option.groupProbability)) ? '安排总概率' : '已记录概率'
    const context = plan.facts?.length ? `<section class="decision-context">
      <button type="button" data-action="decision-context" class="decision-context-toggle" aria-expanded="${decisionContext}">
        ${icon('List', 14)}本轮依据的居民状态和城镇条件${icon(decisionContext ? 'ChevronDown' : 'ChevronRight', 14)}
      </button>
      ${decisionContext ? evidenceRows(plan.facts) + ((plan.limits ?? []).length
        ? `<ul class="decision-limits">${plan.limits.map(item => `<li>${safe(item)}</li>`).join('')}</ul>` : '') : ''}
    </section>` : ''
    const activeIds = new Set(options.map(option => option.id))
    const pending = resident.opportunities.filter(item => item.end > state.time && item.trigger?.actorId && !activeIds.has(item.id))
    const peers = topChoices(options.filter(option => option.trigger?.actorId && option.trigger.actorId !== resident.id))
    const archived = resident.decisionHistory ?? []
    const content = decisionTab === 'peers'
      ? heading('本轮由他人触发的行动', `<span class="section-meta">${peers.length} 项</span>`)
        + (peers.length ? listOptions(resident, peers, decisionOption) : empty('本轮没有由其他居民触发的候选。'))
        + (pending.length ? heading('刚收到的机会') + pending.map(item =>
          `<div class="decision-pending"><strong>${safe(item.label)}</strong>${triggerDetail(item.trigger)}<small>${formatClock(item.end)} 前有效，待下一轮评估</small></div>`).join('') : '')
      : decisionTab === 'history'
        ? heading('最近完成的决策轮次', `<span class="section-meta">${archived.length} 轮</span>`)
          + (archived.length ? `<ol class="decision-history">${archived.map(entry =>
            `<li><small>${dated(entry.time)} · ${safe(execution[entry.status] ?? '已记录')}</small>
              <strong>${safe(entry.chosen || '等待安排')}</strong><span>${entry.options} 项选择 · ${Number.isFinite(entry.probability)
                ? `选中概率 ${safe(probability(entry.probability))}` : `回报 ${decimal(entry.score)}`}</span>
              ${entry.execution ? `<span>${safe(entry.execution)}</span>` : ''}
              ${entry.trigger ? triggerDetail(entry.trigger) : ''}</li>`).join('')}</ol>` : empty('该居民的较早轮次将在此记录。'))
        : explanation(resident, shown, decisionOption) + context + heading('可选行动',
          `<span class="section-meta">${shown.length === visibleChoiceLimit && Number.isFinite(shown[0].probability)
            ? `按${rankingLabel}展示前六项` : `${shown.length} 项可执行安排`}</span>`)
          + (plan.reportableGroupCount == null ? '' : `<p class="network-note">本轮有 ${plan.reportableGroupCount} 项独立安排的概率达到 1%。</p>`)
          + listOptions(resident, shown, decisionOption)
    return `<div class="tree-summary">${portrait(resident, true)}<div><strong>${safe(resident.name)}</strong>
      <p>${safe(resident.role)} · 全镇共享 ${town.tree.leaves.toLocaleString('zh-CN')} 个预设行动分支和 ${town.tree.eventTemplates} 个动态模板</p></div></div>
      <div class="tree-metrics"><div><strong>${plan.visitedCount == null ? count : `${plan.visitedCount}/${count}`}</strong><span>${variantLabel}</span></div>
        <div><strong>${plan.visitedGroupCount == null ? '—' : `${plan.visitedGroupCount}/${plan.candidateGroupCount}`}</strong><span>独立安排 · 访问／可行</span></div>
        <div><strong>${plan.iterations}</strong><span>模拟次数 · 深度 ${plan.depth ?? '—'}</span></div></div>
      <div class="civic-tabs decision-tabs">${tabs.map(([id, label]) =>
        `<button type="button" data-action="decision-tab" data-value="${id}" aria-pressed="${decisionTab === id}">${label}${id === 'peers' && peers.length + pending.length ? ' ' + (peers.length + pending.length) : ''}</button>`).join('')}</div>
      ${content}`
  }
}
