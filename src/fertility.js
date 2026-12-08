import { YEAR_DAYS } from './demographic-rates.js'

const yearsPerBand = 5
const firstAge = 10
// UN DESA, WPP 2024, fertility by five-year age group, Estimates, World (900), 2023.
const worldRates = [1.053, 39.005, 115.997, 127.830, 93.972, 51.179, 17.612, 3.187, 0.194]
export const conceptionMinAge = 20
export const conceptionAgeLimit = 45
export const pregnancyDays = 270
const ageBand = age => Math.floor((age - firstAge) / yearsPerBand)
const totalRate = rates => rates.reduce((sum, rate) => sum + rate, 0) * yearsPerBand / 1000

export const fertilityReference = {
  year: 2023, tfr: totalRate(worldRates),
  title: '联合国人口司 · 世界人口展望 2024',
  url: 'https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/EXCEL_FILES/3_Fertility/WPP2024_FERT_F02_FERTILITY_RATES_BY_5-YEAR_AGE_GROUPS_OF_MOTHER.xlsx',
}

// The town uses the relative age profile inside its conception window and the world aggregate as its total benchmark.
const firstEligibleBand = ageBand(conceptionMinAge)
const lastEligibleBand = ageBand(conceptionAgeLimit)
const ageScale = fertilityReference.tfr / totalRate(worldRates.slice(firstEligibleBand, lastEligibleBand))
export const fertilityAgeBands = worldRates.map((worldRate, index) => {
  const age = firstAge + index * yearsPerBand
  const eligible = age >= conceptionMinAge && age < conceptionAgeLimit
  return { age, label: `${age}–${age + yearsPerBand - 1} 岁`, worldRate, townTarget: eligible ? worldRate * ageScale : 0 }
})

// Fixed calibration by eligible age band. Individual circumstances and time out of eligibility are applied in the simulation.
const conceptionFactors = [60, 24, 10.5, 3.6, 2.1]
export function annualConceptionBaseline(age) {
  const index = ageBand(age)
  return (fertilityAgeBands[index]?.townTarget ?? 0) / 1000 * (conceptionFactors[index - firstEligibleBand] ?? 0)
}

const emptyCounts = () => worldRates.map(() => 0)
function recordForDay(demography, day) {
  const year = Math.max(1, Math.ceil(day / YEAR_DAYS))
  const years = (demography.fertility ??= { years: [] }).years
  const existing = years.find(row => row.year === year)
  if (existing) return existing
  const row = { year, days: 0, womenDays: emptyCounts(), births: emptyCounts(), expected: emptyCounts() }
  years.push(row)
  return row
}

export function observeFertilityDay(demography, day) {
  const row = recordForDay(demography, day)
  row.days++
  const years = demography.fertility.years
  if (years[0].year < row.year - 5) years.shift()
  return row
}

export function observeWomanDay(row, person) {
  const index = ageBand(person.age)
  if (person.sex === '女' && index >= 0 && index < row.womenDays.length) row.womenDays[index]++
}

export function observeLiveBirth(row, age) {
  const index = ageBand(age)
  if (index >= 0 && index < row.births.length) row.births[index]++
}

export function observeExpectedBirth(demography, person, due, probability) {
  const index = ageBand(Math.floor((due - person.birthDay) / YEAR_DAYS))
  if (index >= 0 && index < worldRates.length) recordForDay(demography, due).expected[index] += probability
}

export function fertilityReport(demography) {
  const years = demography.fertility?.years.filter(row => row.days > 0).slice(-5) ?? []
  const days = years.reduce((sum, row) => sum + row.days, 0)
  const bands = fertilityAgeBands.map((band, index) => {
    const womenDays = years.reduce((sum, row) => sum + row.womenDays[index], 0)
    const births = years.reduce((sum, row) => sum + row.births[index], 0)
    const rate = womenDays ? births * YEAR_DAYS * 1000 / womenDays : null
    return { ...band, womenDays, births, rate }
  })
  const completeAgeCoverage = bands.slice(firstEligibleBand, lastEligibleBand).every(band => band.womenDays > 0)
  return { days, firstYear: years[0]?.year ?? null, lastYear: years.at(-1)?.year ?? null, bands,
    tfr: days >= YEAR_DAYS && completeAgeCoverage ? totalRate(bands.map(band => band.rate ?? 0)) : null }
}
