import { nodeForAction } from './decision-library.js'

const discount = 0.72
const exploration = 19
const mean = edge => edge.total / Math.max(1, edge.visits)
const round = value => Math.round(value * 10) / 10
const byVisits = (a, b) => b.visits - a.visits || mean(b) - mean(a) || a.index - b.index
export const visibleChoiceLimit = 6

export function topChoices(options, limit = visibleChoiceLimit) {
  const shown = []
  const groups = new Set()
  for (const option of options) {
    if (option.probability === 0 || option.forecast?.chance === 0) continue
    const group = option.choiceGroup ?? option.id
    if (groups.has(group)) continue
    groups.add(group)
    shown.push(option)
    if (shown.length === limit) break
  }
  return shown
}

function makeNode(projected) {
  return { projected, options: null, edges: [], next: 0, visits: 0 }
}

function makeEdge(option, index, review) {
  return { option, index, review, visits: 0, successes: 0, total: 0, continuation: 0, outcome: [] }
}

function chooseEdge(node, random, assess, root) {
  const width = root ? 8 + Math.floor(Math.sqrt(node.visits) * 2) : 2 + Math.floor(Math.sqrt(node.visits * 1.6))
  if (node.next < node.options.length && node.edges.length < width) {
    const index = node.next++
    const entry = node.options[index]
    const edge = root ? entry : makeEdge(entry, index, assess(node.projected, entry))
    node.edges.push(edge)
    return edge
  }
  let choice
  let score = -Infinity
  const log = Math.log(node.visits + 1)
  for (const edge of node.edges) {
    const value = mean(edge) + exploration * Math.sqrt(log / edge.visits)
    if (value > score || value === score && random() < 0.5) {
      choice = edge
      score = value
    }
  }
  return choice
}

const expected = review => review.success.reward * review.chance + (review.failure?.reward ?? 0) * (1 - review.chance)
const draw = (review, random) => review.chance >= 1 || review.chance > 0 && random() < review.chance

function rollout(node, remaining, actionsFor, assess, random) {
  let projected = node.projected
  let value = 0
  let weight = 1
  for (let step = 0; step < remaining; step++) {
    const options = actionsFor(projected)
    if (!options.length) break
    const first = Math.floor(random() * options.length)
    let review = assess(projected, options[first])
    if (options.length > 1) {
      const other = (first + 1 + Math.floor(random() * (options.length - 1))) % options.length
      const trial = assess(projected, options[other])
      if (expected(trial) > expected(review)) review = trial
    }
    const result = draw(review, random) ? review.success : review.failure
    value += result.reward * weight
    weight *= discount
    projected = result.projected
  }
  return value
}

function summarizeBranch(edge, depth) {
  const dominant = edge.outcome.slice().filter(Boolean).sort((a, b) => b.visits - a.visits)[0]
  return {
    action: { id: edge.option.id, label: edge.option.label, nodeId: nodeForAction(edge.option) },
    visits: edge.visits,
    score: round(mean(edge)),
    children: depth && dominant ? dominant.edges.slice().sort(byVisits).slice(0, 2).map(child => summarizeBranch(child, depth - 1)) : [],
  }
}

function selectionWeights(entries, temperature, perturb) {
  const explored = entries.filter(edge => edge.visits > 0)
  const continuations = explored.map(edge => edge.continuation / edge.visits).sort((a, b) => a - b)
  const typical = continuations[Math.floor(continuations.length / 2)] ?? 0
  const groups = new Map()
  for (const edge of entries) {
    if (edge.review.chance <= 0 || !edge.option.choiceGroup) continue
    const group = edge.option.choiceGroup
    groups.set(group, (groups.get(group) ?? 0) + 1)
  }
  for (const edge of entries) {
    edge.score = expected(edge.review) + (edge.continuation + 3 * typical) / (edge.visits + 3)
    const groupSize = groups.get(edge.option.choiceGroup) ?? 1
    edge.logWeight = edge.review.chance > 0 && Number.isFinite(edge.score) ? edge.score / temperature - Math.log(groupSize) : -Infinity
  }
  const peak = entries.reduce((best, edge) => Math.max(best, edge.logWeight), -Infinity)
  let total = 0
  let baseTotal = 0
  for (const edge of entries) {
    edge.baseWeight = Number.isFinite(edge.logWeight) ? Math.exp(Math.max(-70, edge.logWeight - peak)) : 0
    edge.probability = edge.baseWeight * Math.exp(perturb(edge.option))
    baseTotal += edge.baseWeight
    total += edge.probability
  }
  if (total) for (const edge of entries) {
    edge.probability /= total
    edge.perturbation = edge.probability - edge.baseWeight / baseTotal
  }
  return entries.sort((a, b) => b.probability - a.probability || a.index - b.index)
}

function sampleDecision(ranked, random) {
  let draw = random()
  let last
  for (const edge of ranked) {
    if (edge.probability <= 0) break
    last = edge
    draw -= edge.probability
    if (draw < 0) return edge
  }
  return last
}

export function searchResident({ initial, actionsFor: gather, assess: forecast, random, choiceRandom = random, temperature = 8, perturb = () => 0 }) {
  const menuCache = new WeakMap()
  const reviewCache = new WeakMap()
  function actionsFor(projected) {
    if (!menuCache.has(projected)) menuCache.set(projected, gather(projected))
    return menuCache.get(projected)
  }
  function assess(projected, option) {
    let review = reviewCache.get(projected)
    if (!review) {
      review = new Map()
      reviewCache.set(projected, review)
    }
    if (!review.has(option.id)) review.set(option.id, forecast(projected, option))
    return review.get(option.id)
  }
  const root = makeNode(initial)
  const offered = actionsFor(initial)
  const entries = offered.map((option, index) => makeEdge(option, index, assess(initial, option)))
  root.options = entries.filter(edge => edge.review.chance > 0).sort((a, b) => expected(b.review) - expected(a.review) || a.index - b.index)
  const dynamic = offered.some(option => option.trigger || ['project', 'escort', 'shop', 'store-food', 'draw-water'].includes(option.kind))
  const horizon = dynamic && offered.length >= 14 ? 4 : 3
  const budget = root.options.length ? Math.min(48, Math.max(28, root.options.length + 12)) : 0
  let deepest = 0
  for (let iteration = 0; iteration < budget; iteration++) {
    const trail = []
    let current = root
    for (let step = 0; step < horizon; step++) {
      current.options ??= actionsFor(current.projected)
      const edge = chooseEdge(current, random, assess, current === root)
      if (!edge) break
      const success = draw(edge.review, random)
      const result = success ? edge.review.success : edge.review.failure
      const child = edge.outcome[Number(success)] ??= makeNode(result.projected)
      const fresh = child.visits === 0
      trail.push({ current, edge, reward: result.reward, success })
      current = child
      if (fresh) break
    }
    deepest = Math.max(deepest, trail.length)
    let reward = rollout(current, horizon - trail.length, actionsFor, assess, random)
    current.visits++
    for (let index = trail.length - 1; index >= 0; index--) {
      const sample = trail[index]
      const continuation = discount * reward
      reward = sample.reward + continuation
      sample.current.visits++
      sample.edge.visits++
      sample.edge.successes += Number(sample.success)
      sample.edge.total += reward
      sample.edge.continuation += continuation
    }
  }
  const ranked = selectionWeights(entries, temperature, perturb)
  const chosen = sampleDecision(ranked, choiceRandom)?.option
  return {
    root: { visits: root.visits, children: ranked.filter(edge => edge.visits > 0).map(edge => summarizeBranch(edge, 2)) },
    action: chosen,
    offered,
    summary: {
      chosen: chosen?.label, chosenId: chosen?.id,
      iterations: root.visits, depth: deepest, horizon, temperature,
      candidateCount: ranked.filter(edge => edge.probability > 0).length,
      options: ranked.map(edge => ({
        id: edge.option.id, label: edge.option.label, source: edge.option.source, nodeId: nodeForAction(edge.option),
        choiceGroup: edge.option.choiceGroup,
        visits: edge.visits, score: round(edge.score), successes: edge.successes,
        probability: edge.probability, perturbation: edge.perturbation ?? 0, selected: edge.option === chosen,
        forecast: edge.review.detail,
      })),
    },
  }
}
