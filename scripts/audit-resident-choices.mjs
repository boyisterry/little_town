import assert from 'node:assert/strict'
import { developmentLabels } from '../src/resident-development.js'
import { reportableChoiceProbability } from '../src/resident-search.js'
import { createSimulation } from '../src/simulation.js'

const usage = 'Usage: node scripts/audit-resident-choices.mjs [seed ...] (default: 14573 47903)'
const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(usage)
  process.exit(0)
}
if (args.some(arg => !/^\d+$/.test(arg) || Number(arg) > 0xffffffff)) {
  console.error(`Seeds must be unsigned 32-bit decimal integers.\n${usage}`)
  process.exit(2)
}
const seeds = args.length ? args.map(Number) : [14573, 47903]
const stages = Object.keys(developmentLabels)
const metrics = ['candidateCount', 'candidateGroupCount', 'visitedCount', 'visitedGroupCount', 'iterations']
const tolerance = 1e-9
const count = (value, min = 0) => Number.isSafeInteger(value) && value >= min
const mass = value => Number.isFinite(value) && value >= 0 && value <= 1 + tolerance
const groupOf = option => option.choiceGroup ?? option.id
const coverage = { plans: 0, fullMenus: 0, completeVariants: 0, completeGroups: 0, treeGroups: 0, youngAtHome: 0 }

function auditMenu(seed, resident, summary) {
  const check = (ok, message) => assert.ok(ok, `Seed ${seed}, resident ${resident.id} (age ${resident.age}): ${message}`)
  const ids = new Set()
  const groups = new Map()
  let total = 0
  let candidates = 0
  let selected = 0
  for (const row of summary.options) {
    check(!ids.has(row.id), `${row.id}: duplicate root action`)
    ids.add(row.id)
    check(mass(row.probability) && mass(row.groupProbability), `${row.id}: invalid probability`)
    check(!row.visits || row.probability > 0, `${row.id}: visited action lost probability`)
    if (row.selected) {
      check(row.probability > 0 && row.id === summary.chosenId, `${row.id}: invalid choice in complete menu`)
      selected++
    }
    if (!row.probability) continue
    candidates++
    total += row.probability
    const key = groupOf(row)
    const group = groups.get(key) ?? { probability: row.groupProbability, sum: 0 }
    check(Math.abs(group.probability - row.groupProbability) <= tolerance, `${key}: inconsistent group probability`)
    group.sum += row.probability
    groups.set(key, group)
  }
  check(selected === 1 && candidates === summary.candidateCount && groups.size === summary.candidateGroupCount,
    'complete menu disagrees with feasible counts or selected action')
  check(Math.abs(total - 1) <= tolerance, 'complete menu probabilities do not sum to one')
  check([...groups.values()].every(group => Math.abs(group.probability - group.sum) <= tolerance), 'group probability does not reconcile')
  const values = [...groups.values()].map(group => group.probability).sort((a, b) => b - a)
  const reportable = values.filter(value => value >= reportableChoiceProbability).length
  check(summary.reportableGroupCount === reportable, 'choice count above the UI probability threshold does not reconcile')
  coverage.fullMenus++
  return { reportable, topSix: values.slice(0, 6).reduce((sum, value) => sum + value, 0),
    effective: Math.exp(-values.reduce((sum, value) => sum + value * Math.log(value), 0)) }
}

function auditPlan(seed, time, resident) {
  const { plan, tree } = resident
  const check = (ok, message) => assert.ok(ok, `Seed ${seed}, resident ${resident.id} (age ${resident.age}): ${message}`)
  check(plan?.engine === 'mcts' && plan.time === time && Array.isArray(plan.options), 'missing startup MCTS plan')
  const { candidateCount, candidateGroupCount, visitedCount, visitedGroupCount, iterations } = plan
  check(metrics.every(key => count(plan[key], 1)), 'expected positive search counts')
  check(candidateGroupCount <= candidateCount && visitedGroupCount <= candidateGroupCount
    && visitedGroupCount <= visitedCount && visitedCount <= candidateCount && visitedCount <= iterations
    && candidateGroupCount - visitedGroupCount <= candidateCount - visitedCount,
    'inconsistent counts of feasible and visited variants/groups')

  // The live tree has one root edge per visited variant; only deeper branches are truncated.
  check(tree?.visits === iterations && tree.children?.length === visitedCount, 'root visit totals disagree with plan')
  const treeGroups = new Set()
  let rootVisits = 0
  let unknownTreeGroups = 0
  for (const branch of tree.children) {
    check(count(branch.visits, 1), 'root edge has no visits')
    rootVisits += branch.visits
    if (Object.hasOwn(branch.action ?? {}, 'choiceGroup')) {
      const key = branch.action.choiceGroup
      check(typeof key === 'string' && key.length > 0, 'invalid root choice group')
      treeGroups.add(key)
    } else unknownTreeGroups++
  }
  check(rootVisits === iterations, 'root edge visits do not sum to iterations')
  check(visitedGroupCount >= treeGroups.size && visitedGroupCount <= treeGroups.size + unknownTreeGroups,
    'root group count disagrees with plan')
  coverage.treeGroups += Number(unknownTreeGroups === 0)

  // The live trace (and therefore a save) can already be compact. These rows are not the root menu.
  const youngAtHome = resident.age < 6 && !resident.evacuation
    && !['school', 'stranded'].includes(resident.schoolCare?.phase)
  const groups = new Map()
  const retainedVisitedGroups = new Set()
  let retainedCount = 0
  let variantMass = 0
  let retainedVisits = 0
  let retainedVisited = 0
  let chosen
  for (const row of plan.options) {
    const { probability, groupProbability, visits, successes, groupSize } = row
    check(mass(probability), `${row.id}: invalid variant probability`)
    check(count(visits) && (successes == null || count(successes) && successes <= visits), `${row.id}: invalid visit accounting`)
    const chance = row.forecast?.chance
    const feasible = Number.isFinite(chance) && chance > 0 && Number.isFinite(row.score)
    check(feasible === (probability > 0) && (visits === 0 || feasible), `${row.id}: support disagrees with feasibility or visits`)
    if (row.selected) {
      check(!chosen && row.id === plan.chosenId && feasible, `${row.id}: invalid selected option`)
      chosen = row
    }
    if (!feasible) continue
    if (youngAtHome) check(row.place === resident.home, `${row.id}: unsupervised option away from home for an under-six`)
    const key = groupOf(row)
    check(typeof key === 'string' && key.length > 0 && mass(groupProbability) && groupProbability > 0,
      `${row.id}: invalid choice group or group probability`)
    const group = groups.get(key) ?? { mass: groupProbability, retainedMass: 0, size: groupSize, retained: 0 }
    check(Math.abs(group.mass - groupProbability) <= tolerance && group.size === groupSize,
      `${key}: inconsistent group metadata`)
    group.retainedMass += probability
    group.retained++
    groups.set(key, group)
    retainedCount++
    variantMass += probability
    retainedVisits += visits
    if (visits) {
      retainedVisited++
      retainedVisitedGroups.add(key)
      if (unknownTreeGroups === 0) check(treeGroups.has(key), `${row.id}: visited trace group missing from tree`)
    }
  }
  check(chosen, 'no selected variant retained in the trace')
  check(retainedCount <= candidateCount && groups.size <= candidateGroupCount, 'trace exceeds feasible counts')
  check(retainedVisited <= visitedCount && retainedVisitedGroups.size <= visitedGroupCount && retainedVisits <= iterations,
    'trace exceeds root visit counts')
  if (retainedVisited === visitedCount) check(retainedVisits === iterations, 'complete visited trace lost visits')

  let groupMass = 0
  let minimumGroupMembers = 0
  for (const [key, group] of groups) {
    check(group.size == null || count(group.size, group.retained), `${key}: invalid group size`)
    minimumGroupMembers += group.size ?? group.retained
    check(group.retainedMass <= group.mass + tolerance, `${key}: retained variants exceed group mass`)
    if (group.size === group.retained || retainedCount === candidateCount) {
      check(Math.abs(group.retainedMass - group.mass) <= tolerance, `${key}: complete group mass does not reconcile`)
    }
    groupMass += group.mass // Count each group exactly once, even when several siblings are retained.
  }
  check(minimumGroupMembers + (candidateGroupCount - groups.size) <= candidateCount, 'group sizes exceed feasible variants')
  check(mass(variantMass) && mass(groupMass), 'retained variant or unique-group mass exceeds one')
  if (retainedCount === candidateCount) {
    check(groups.size === candidateGroupCount && Math.abs(variantMass - 1) <= tolerance,
      'complete variant menu does not reconcile')
    coverage.completeVariants++
  }
  if (groups.size === candidateGroupCount) {
    check(Math.abs(groupMass - 1) <= tolerance, 'complete group menu does not sum to one')
    coverage.completeGroups++
  }
  coverage.plans++
  coverage.youngAtHome += Number(youngAtHome)
  return { candidateCount, candidateGroupCount, visitedCount, visitedGroupCount, iterations, chosenUnvisited: chosen.visits === 0 }
}

const buckets = () => new Map(stages.map(stage => [stage, []]))
function describe(samples, key) {
  if (!samples.length) return '-'
  let sum = 0, min = Infinity, max = -Infinity
  for (const sample of samples) {
    const value = sample[key]
    sum += value
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  return `${(sum / samples.length).toFixed(2)} [${min}..${max}]`
}

const rows = [['seed', 'stage', 'n', 'feasible V', 'feasible G', 'visited V', 'visited G', 'iterations', 'G at 1%+', 'top 6 mass', 'effective G', 'full V', 'full G', 'chosen V=0']]
const mean = (samples, key, scale = 1) => samples.length ? (samples.reduce((sum, sample) => sum + sample[key], 0) * scale / samples.length).toFixed(2) : '-'
function appendRows(label, cohorts) {
  for (const [stage, samples] of cohorts) {
    rows.push([label, stage, samples.length, ...metrics.map(key => describe(samples, key)),
      mean(samples, 'reportable'), `${mean(samples, 'topSix', 100)}%`, mean(samples, 'effective'),
      samples.filter(s => s.visitedCount === s.candidateCount).length,
      samples.filter(s => s.visitedGroupCount === s.candidateGroupCount).length,
      samples.filter(s => s.chosenUnvisited).length])
  }
}

const pooled = buckets()
for (const seed of seeds) {
  const distributions = new Map()
  const { state } = createSimulation(seed, null, { inspectDecision: (resident, summary) => distributions.set(resident.id, auditMenu(seed, resident, summary)) })
  const cohorts = buckets()
  assert.ok(state.residents.length, `Seed ${seed}: no startup residents`)
  for (const resident of state.residents) {
    const stage = resident.development?.stage
    assert.ok(cohorts.has(stage), `Seed ${seed}, resident ${resident.id}: unknown development stage ${stage}`)
    const sample = { ...auditPlan(seed, state.time, resident), ...distributions.get(resident.id) }
    cohorts.get(stage).push(sample)
    pooled.get(stage).push(sample)
  }
  appendRows(seed, cohorts)
}
if (seeds.length > 1) appendRows('all', pooled)

console.log(`Startup MCTS breadth: ${coverage.plans} plans across seeds ${seeds.join(', ')}.`)
console.log('V = root variants; G = choice groups. Search counts, not the six display rows.')
console.log('Statistics are mean [min..max]. Full V/G counts plans that visited all feasible V/G; chosen V=0 counts plans that chose an unvisited variant.')
console.log('Effective G is exponentiated Shannon entropy of group probabilities. Top 6 mass uses the complete distribution.')
const widths = rows[0].map((_, col) => Math.max(...rows.map(row => String(row[col]).length)))
for (const row of rows) console.log(row.map((value, col) => col < 2
  ? String(value).padEnd(widths[col]) : String(value).padStart(widths[col])).join('  '))
console.log(`Checks passed: visit accounting and retained support/mass on all plans, exact tree group counts on ${coverage.treeGroups}, home-only retained options on ${coverage.youngAtHome} under-sixes outside school/evacuation exceptions.`)
console.log(`Normalized variant and group probabilities checked before compaction on ${coverage.fullMenus} complete menus.`)
console.log(`Compact traces checked against retained-mass bounds (${coverage.completeVariants} complete variant traces, ${coverage.completeGroups} complete group traces).`)
