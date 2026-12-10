import { nodeForAction } from './decision-library.js'

const discount = 0.72
const exploration = 19
const mean = edge => edge.total / Math.max(1, edge.visits)
const round = value => Math.round(value * 10) / 10
const byVisits = (a, b) => b.visits - a.visits || mean(b) - mean(a) || a.index - b.index
const groupOf = option => option.choiceGroup ?? option.id
export const visibleChoiceLimit = 6
export const reportableChoiceProbability = 0.01

function groupChoices(entries, key = groupOf) {
  const groups = new Map()
  for (const entry of entries) {
    const id = key(entry)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(entry)
  }
  return [...groups.values()]
}

// Try the best known variant of each arrangement before admitting its siblings.
function breadthFirst(groups) {
  const rounds = []
  for (const group of groups) for (const [index, entry] of group.entries()) {
    (rounds[index] ??= []).push(entry)
  }
  return rounds.flat()
}

function mixRootIntents(groups) {
  if (groups.length <= 28) return breadthFirst(groups)
  const byKind = groupChoices(groups, group => group[0].option.kind)
  const first = new Set(byKind.map(kind => kind[0]))
  return breadthFirst([...first, ...groups.filter(group => !first.has(group))])
}

export function topChoices(options, limit = visibleChoiceLimit) {
  const shown = []
  const groups = new Set()
  for (const option of options) {
    if (option.probability === 0 || option.forecast?.chance === 0) continue
    const group = groupOf(option)
    if (groups.has(group)) continue
    groups.add(group)
    shown.push(option)
  }
  return shown.sort((a, b) => (b.groupProbability ?? b.probability ?? 0) - (a.groupProbability ?? a.probability ?? 0)).slice(0, limit)
}

function makeNode(projected) {
  return { projected, options: null, edges: [], next: 0, visits: 0 }
}

function makeEdge(option, index, review) {
  return { option, index, review, visits: 0, successes: 0, total: 0, continuation: 0, outcome: [] }
}

function chooseEdge(node, random, assess, root, wide) {
  const width = root ? 9 + Math.floor(Math.sqrt(node.visits) * (wide ? 4.25 : 2.6)) : 2 + Math.floor(Math.sqrt(node.visits * 1.6))
  if (node.edges.length < width) while (node.next < node.options.length) {
    const index = node.next++
    const entry = node.options[index]
    const edge = root ? entry : makeEdge(entry, index, assess(node.projected, entry))
    if (!feasible(edge.review)) continue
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
const feasible = review => review.chance > 0 && Number.isFinite(expected(review))
const draw = (review, random) => review.chance >= 1 || random() < review.chance

function sampleReview(groups, projected, assess, random, exclude = -1) {
  const count = groups.length - Number(exclude >= 0)
  if (!count) return null
  const start = count > 1 ? Math.floor(random() * count) : 0
  for (let offset = 0; offset < count; offset++) {
    const slot = (start + offset) % count
    const index = exclude >= 0 && slot >= exclude ? slot + 1 : slot
    const group = groups[index]
    const variant = group.length > 1 ? Math.floor(random() * group.length) : 0
    for (let i = 0; i < group.length; i++) {
      const review = assess(projected, group[(variant + i) % group.length])
      if (feasible(review)) return { index, review }
    }
  }
  return null
}

function rollout(node, remaining, menuFor, assess, random) {
  let projected = node.projected
  let value = 0
  let weight = 1
  for (let step = 0; step < remaining; step++) {
    const groups = menuFor(projected).groups
    const first = sampleReview(groups, projected, assess, random)
    if (!first) break
    const other = sampleReview(groups, projected, assess, random, first.index)
    const review = other && expected(other.review) > expected(first.review) ? other.review : first.review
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
    action: { id: edge.option.id, label: edge.option.label, nodeId: nodeForAction(edge.option), choiceGroup: groupOf(edge.option) },
    visits: edge.visits,
    score: round(mean(edge)),
    children: depth && dominant ? dominant.edges.slice().sort(byVisits).slice(0, 2).map(child => summarizeBranch(child, depth - 1)) : [],
  }
}

function selectionWeights(entries, temperature, perturb) {
  const explored = groupChoices(entries.filter(edge => edge.visits > 0), edge => groupOf(edge.option))
  const continuations = explored.map(group => group.reduce((sum, edge) => sum + edge.continuation / edge.visits, 0) / group.length)
    .sort((a, b) => a - b)
  const typical = continuations[Math.floor(continuations.length / 2)] ?? 0
  const groups = new Map()
  for (const edge of entries) {
    if (!feasible(edge.review)) continue
    const group = groupOf(edge.option)
    groups.set(group, (groups.get(group) ?? 0) + 1)
  }
  for (const edge of entries) {
    edge.score = expected(edge.review) + (edge.continuation + 3 * typical) / (edge.visits + 3)
    const groupSize = groups.get(groupOf(edge.option)) ?? 1
    edge.logWeight = feasible(edge.review) && Number.isFinite(edge.score) ? edge.score / temperature - Math.log(groupSize) : -Infinity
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
  return total ? normalizeWeights(entries, total, baseTotal) : new Map()
}

function normalizeWeights(entries, total, baseTotal) {
  const mass = new Map()
  for (const edge of entries) {
    edge.probability /= total
    edge.perturbation = edge.probability - edge.baseWeight / baseTotal
    const group = groupOf(edge.option)
    mass.set(group, (mass.get(group) ?? 0) + edge.probability)
  }
  for (const edge of entries) edge.groupProbability = mass.get(groupOf(edge.option))
  return mass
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
  const offered = gather(initial)
  const menuCache = new WeakMap()
  const reviewCache = new WeakMap()
  function menuFor(projected) {
    if (!menuCache.has(projected)) menuCache.set(projected, { groups: groupChoices(projected === initial ? offered : gather(projected)) })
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
  const entries = offered.map((option, index) => makeEdge(option, index, assess(initial, option)))
  const eligible = entries.filter(edge => feasible(edge.review)).sort((a, b) => expected(b.review) - expected(a.review) || a.index - b.index)
  const rootGroups = groupChoices(eligible, edge => groupOf(edge.option))
  root.options = mixRootIntents(rootGroups)
  const dynamic = eligible.some(({ option }) => option.trigger || ['project', 'escort', 'care-escort', 'shop', 'store-food', 'draw-water'].includes(option.kind))
  const horizon = dynamic && offered.length >= 14 ? 4 : 3
  const budget = root.options.length ? Math.min(48, Math.max(28, root.options.length + 12)) : 0
  let deepest = 0
  for (let iteration = 0; iteration < budget; iteration++) {
    const trail = []
    let current = root
    for (let step = 0; step < horizon; step++) {
      if (!current.options) {
        const menu = menuFor(current.projected)
        current.options = menu.ordered ??= breadthFirst(menu.groups)
      }
      const edge = chooseEdge(current, random, assess, current === root, rootGroups.length > 28)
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
    let reward = rollout(current, horizon - trail.length, menuFor, assess, random)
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
  const groupMass = selectionWeights(entries, temperature, perturb)
  const ranked = entries.sort((a, b) => b.probability - a.probability || a.index - b.index)
  const chosen = sampleDecision(ranked, choiceRandom)?.option
  const visited = ranked.filter(edge => edge.visits > 0)
  return {
    root: { visits: root.visits, children: visited.map(edge => summarizeBranch(edge, 2)) },
    action: chosen,
    offered,
    summary: {
      chosen: chosen?.label, chosenId: chosen?.id,
      iterations: root.visits, depth: deepest, horizon, temperature,
      candidateCount: eligible.length, candidateGroupCount: rootGroups.length,
      reportableGroupCount: [...groupMass.values()].filter(probability => probability >= reportableChoiceProbability).length,
      visitedCount: visited.length, visitedGroupCount: new Set(visited.map(edge => groupOf(edge.option))).size,
      options: ranked.map(edge => ({
        id: edge.option.id, label: edge.option.label, source: edge.option.source, nodeId: nodeForAction(edge.option),
        choiceGroup: edge.option.choiceGroup,
        visits: edge.visits, score: round(edge.score), successes: edge.successes,
        probability: edge.probability, groupProbability: edge.groupProbability ?? 0,
        perturbation: edge.perturbation ?? 0, selected: edge.option === chosen,
        forecast: edge.review.detail,
      })),
    },
  }
}
