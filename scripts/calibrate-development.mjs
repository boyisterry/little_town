import assert from 'node:assert/strict'
import { DAY_MINUTES as DAY, YEAR_DAYS as YEAR } from '../src/demographic-rates.js'
import { addGrowthExperience, advanceDevelopment, adultPathDecision, developmentPreference, developmentStage, developmentTraits,
  developmentTuning, initDevelopment, recordGuardianLoss, seededUnit, settleGrowthDay } from '../src/resident-development.js'
import { searchResident } from '../src/resident-search.js'

const scenarios = {
  supported: { care: 0.91, play: 25, practice: 38, food: 0.97, toys: 0.82, stress: 31, school: 184, disruption: 0.05, feedback: 0.33, boundary: 0.25 },
  strained: { care: 0.31, play: 11, practice: 25, food: 0.78, toys: 0.08, stress: 49, school: 132, disruption: 0.20, feedback: -0.12, boundary: 0.45 },
  timeWithFewGoods: { care: 0.95, play: 24, practice: 37, food: 0.88, toys: 0.06, stress: 37, school: 165, disruption: 0.12, feedback: 0.28, boundary: 0.25 },
  goodsWithLittleTime: { care: 0.25, play: 15, practice: 32, food: 0.96, toys: 0.9, stress: 44, school: 158, disruption: 0.05, feedback: 0.03, boundary: 0.34 },
  bereavement: { care: 0.9, play: 23, practice: 38, food: 0.97, toys: 0.76, stress: 33, school: 181, disruption: 0.05, feedback: 0.30, boundary: 0.27, loss: true },
}
const checkpoints = [3, 6, 12, 18, 23, 60]
const axes = Object.keys(developmentTraits)
const options = [
  { id: 'study', kind: 'study', growthAxis: 'curiosity' },
  { id: 'try', kind: 'development', growthAxis: 'agency' },
  { id: 'ask', kind: 'development', growthAxis: 'trust' },
  { id: 'recover', kind: 'rest', growthAxis: 'security' },
]
const round = value => Number(value.toFixed(4))
const sum = values => values.reduce((total, value) => total + value, 0)
const mean = values => sum(values) / values.length
function quantile(values, percentile) {
  return values.slice().sort((a, b) => a - b)[Math.round((values.length - 1) * percentile)]
}

function history(seed, identity, scenario, tuning) {
  const person = { id: `r${identity}`, birthDay: 0, age: 0, education: 48 }
  initDevelopment(person, 0, seed, true)
  const cohort = {}
  const { care, play, practice, food, toys, stress, school, disruption, feedback, boundary, loss } = scenario
  const stagger = seededUnit(person.development.seed, '日常变化')
  const lossDay = Math.floor(1.5 * YEAR)
  let day = 0
  for (const age of checkpoints) {
    const end = age * YEAR
    const stage = developmentStage(person.age)
    const alternating = stage.id === 'adult' || stage.id === 'transition' || stage.id === 'later'
    while (day < end) {
      if (loss && day === lossDay) recordGuardianLoss(person, { id: 'guardian', name: '照护者' }, day * DAY, '对照推演中的意外')
      const step = Math.min(alternating ? 32 : 19, end - day, loss && day < lossDay ? lossDay - day : Infinity)
      const afterLoss = loss && day >= lossDay && day < lossDay + 185
      const shock = afterLoss ? Math.exp(-(day - lossDay) / 90) : 0
      const swing = (seededUnit(person.development.seed, `日常:${day}`) - 0.5) * 0.3
      // Both scenarios work and attend as adults with varied circumstances.
      addGrowthExperience(person, 'care', step * stage.care * (care + swing - 0.5 * shock))
      addGrowthExperience(person, 'play', step * (alternating ? 16 + 12 * stagger : play - 7 * shock))
      addGrowthExperience(person, 'practice', step * (alternating ? 28 + 16 * stagger : practice))
      addGrowthExperience(person, 'feedback', step * (alternating ? (stagger - 0.5) * 0.35 : feedback - shock * 0.21))
      addGrowthExperience(person, 'boundaries', step * boundary)
      const schoolExpected = stage.age >= 3 && stage.age < 18
      const attendance = schoolExpected ? school * (1 + swing) : 0
      addGrowthExperience(person, 'supervised', step * attendance * 0.7)
      if (schoolExpected) person.education += attendance / 180 * step / YEAR
      settleGrowthDay(person, (day + step) * DAY, { attendance, schoolExpected, foodShare: alternating ? 0.89 : food,
        disruption, stress: (alternating ? 43 : stress) + 17 * shock, social: 58 + swing * 33, toys: alternating ? 0 : toys })
      day += step
    }
    person.age = age
    const transition = advanceDevelopment(person, end * DAY, tuning)
    const phase = developmentStage(age).id
    const scores = options.map(option => developmentPreference(transition.inherited, option, phase, tuning))
    const weights = scores.map(score => Math.exp(score / 7))
    cohort[age] = { ...transition, studyWeight: weights[0] / sum(weights) }
    if (age === 18) {
      const paths = adultPathDecision(person, { studyAvailable: true }, tuning)
      cohort[age].routes = paths.probabilities
      cohort[age].chosen = paths.chosen
    }
  }
  return cohort
}

function evaluate(seeds, size, tuning, subset = Object.keys(scenarios)) {
  const outputs = Object.fromEntries(subset.map(name => [name,
    seeds.flatMap(seed => Array.from({ length: size }, (_, index) => history(seed, index + 1, scenarios[name], tuning)))]))
  const stages = Object.fromEntries(checkpoints.map(age => {
    const groups = Object.fromEntries(Object.entries(outputs).map(([name, samples]) => {
      const records = samples.map(item => item[age])
      return [name, { mean: Object.fromEntries(axes.map(axis => [axis, round(mean(records.map(item => item.inherited[axis])))])),
        studyWeight: round(mean(records.map(item => item.studyWeight))),
        studySpread: [0.05, 0.95].map(q => round(quantile(records.map(item => item.studyWeight), q))),
        ...(age === 18 ? { paths: Object.fromEntries(Object.keys(records[0].routes).map(path =>
          [path, { chance: round(mean(records.map(item => item.routes[path]))), sampled: records.filter(item => item.chosen === path).length }])) } : {}) }]
    }))
    return [age, groups]
  }))
  return { stages, peoplePerScenario: size * seeds.length }
}

function auditDecisionNoise(tuning) {
  let maxShift = 0
  for (let sequence = 1; sequence <= 500; sequence++) {
    const mixed = sequence % 19
    const initial = { time: 0 }
    const setup = {
      initial, actionsFor: () => options,
      assess: (model, option) => ({ chance: option.id === 'recover' && mixed % 2 ? 0 : 1,
        success: { reward: mixed * (option.id === 'ask' ? 1.05 : 0.6), projected: { time: model.time + 10 } },
        failure: { reward: 0, projected: { time: model.time + 10 } } }),
      random: () => 0.53, choiceRandom: () => 0.51, temperature: 7,
    }
    const withoutNoise = searchResident(setup).summary.options
    const withNoise = searchResident({ ...setup, perturb: option =>
      (seededUnit(sequence, option.id) * 2 - 1) * tuning.decisionNoise }).summary.options
    assert.ok(Math.abs(sum(withNoise.map(row => row.probability)) - 1) < 1e-12)
    for (const row of withNoise) {
      const original = withoutNoise.find(item => item.id === row.id)
      if (original.probability === 0) assert.equal(row.probability, 0)
      maxShift = Math.max(maxShift, Math.abs(row.probability - original.probability))
    }
  }
  return { rounds: 500, testedMaxPercentagePoints: round(maxShift * 100), mathematicalMaxPercentagePoints: round(Math.tanh(tuning.decisionNoise / 2) * 100) }
}

const fitSeeds = [8341, 9812]
const holdoutSeeds = [55121, 4729, 19403]
const fit = []
for (const transfer of [0.80, 1, 1.22]) {
  for (const transitionNoise of [0.075, 0.11, 0.15]) {
    const tuning = { ...developmentTuning, transfer, transitionNoise }
    const { stages } = evaluate(fitSeeds, 36, tuning, ['supported', 'strained'])
    const stageDifferences = [3, 6, 12, 18].map(age => stages[age].supported.studyWeight - stages[age].strained.studyWeight)
    const { supported, strained } = stages[18]
    fit.push({ transfer, transitionNoise, meanStudyWeightDifference: round(mean(stageDifferences)),
      stageDifferences: stageDifferences.map(round), chanceGap: round(supported.paths.furtherStudy.chance - strained.paths.furtherStudy.chance),
      overlappingStudySpread: round(strained.studySpread[1] - supported.studySpread[0]) })
  }
}
const validation = evaluate(holdoutSeeds, 96, developmentTuning)
console.log(JSON.stringify({ coefficients: developmentTuning, fitSeeds, holdoutSeeds, fit, ...validation,
  decisionNoise: auditDecisionNoise(developmentTuning) }, null, 2))
