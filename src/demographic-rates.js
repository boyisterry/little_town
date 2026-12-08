export const YEAR_DAYS = 365
export const RETIREMENT_AGE = 60
export const DAY_MINUTES = 1440
export const INITIAL_POPULATION = 500

// WHO Global Health Observatory, China, 2023, both sexes, nqx.
// Each row is [first age, number of years, conditional probability over the interval].
const lifeTable = [
  [0, 1, 0.004392323], [1, 4, 0.001733689], [5, 5, 0.000856772],
  [10, 5, 0.000871085], [15, 5, 0.002220828], [20, 5, 0.003530670],
  [25, 5, 0.003482048], [30, 5, 0.004226356], [35, 5, 0.005714277],
  [40, 5, 0.008356850], [45, 5, 0.012831218], [50, 5, 0.020689297],
  [55, 5, 0.030913763], [60, 5, 0.049406074], [65, 5, 0.078368786],
  [70, 5, 0.131195058], [75, 5, 0.205554280], [80, 5, 0.354971480],
].map(([age, years, probability]) => ({ age, hazard: -Math.log1p(-probability) / years })).reverse()

const underFiveInjury = 17.55 / 100000
const underFiveRoad = 4.28 / 100000
const roadMortality = 17.4 / 100000

export const populationSources = [
  { title: '国家统计局 · 2024 年全国人口年龄结构', url: 'https://www.stats.gov.cn/xxgk/jd/sjjd2020/202501/t20250117_1958337.html', note: '开局参照 0–15 岁 17.1%、16–59 岁 60.9%、60 岁及以上 22.0%，按 500 人取整。' },
  { title: '世界卫生组织 · 中国 2023 年生命表', url: 'https://www.who.int/data/gho/data/themes/mortality-and-global-health-estimates/ghe-life-expectancy-and-healthy-life-expectancy', note: '两性合计 nqx 按年龄区间换算日风险。85 岁以上从该组 nMx（0.171472417／人年）外推。' },
  { title: '中国疾控中心周报 · 2017 年不足 5 岁非故意伤害', url: 'https://weekly.chinacdc.cn/en/article/id/69ac7a8b-473e-496a-af68-843f03b2ea76', note: '中国不足 5 岁非故意伤害死亡率为 17.55／10 万人口，道路伤害为 4.28／10 万。模型对 0–3 岁使用同组年率，四个完整暴露年约为 0.070%。' },
  { title: 'GBD 2021 · 儿童青少年非故意伤害研究', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12504300/', note: '5–19 岁用研究中 15–19 岁全球分组率 8.23／10 万人年的近似值。' },
  { title: '世界卫生组织 · 中国道路安全国别资料', url: 'https://www.who.int/publications/m/item/road-safety-chn-2023-country-profile', note: '2021 年估计道路交通死亡率为 17.4／10 万人口。成年基线按天气与实际出行暴露调整。' },
]

export function baseMortality(age) {
  if (age >= 85) return Math.min(1.7, 0.171472417 * Math.exp((age - 85) * 0.069))
  return lifeTable.find(row => age >= row.age).hazard
}

export function dailyChance(annualHazard) {
  return -Math.expm1(-annualHazard / YEAR_DAYS)
}

export function deathRisks(resident, exposure) {
  const age = resident.age
  const base = baseMortality(age)
  const injury = age < 5 ? underFiveInjury : age < 20 ? 8.23 / 100000 : roadMortality + (age >= 65 ? 0.00027 : 0.00012)
  const roadShare = age < 5 ? underFiveRoad / underFiveInjury : age < 20 ? 0.45 : roadMortality / injury
  const injurySource = age < 5 ? '中国疾控 2017 年不足 5 岁伤害监测'
    : age < 20 ? 'GBD 儿童青少年伤害参考' : null
  // Remove the modelled accident share before adding it back with different exposure.
  const healthFactor = resident.needs.health < 43 ? 1 + (43 - resident.needs.health) / 36 : 1
  const careFactor = (exposure.careInterrupted ? 1.19 : 1) * (exposure.heat && age >= 65 ? 1.33 : 1)
  const roadFactor = exposure.traffic * (exposure.crash ? 5 : 1)
  return [
    { cause: '健康衰退', hazard: Math.max(0, base - injury) * healthFactor * careFactor, source: 'WHO 中国生命表' },
    { cause: '道路交通意外', hazard: injury * roadShare * roadFactor, source: injurySource ?? 'WHO 中国道路安全参考' },
    { cause: '其他意外伤害', hazard: injury * (1 - roadShare) * exposure.environment, source: injurySource ?? '模拟参数' },
  ]
}

export function calendarAt(time) {
  const dayIndex = Math.max(0, Math.floor(time / DAY_MINUTES))
  const year = Math.floor(dayIndex / YEAR_DAYS) + 1
  const day = dayIndex % YEAR_DAYS
  const season = ['春', '夏', '秋', '冬'][Math.min(3, Math.floor(day / 91.25))]
  return { year, day: day + 1, dayIndex, season, label: `第 ${year} 年 · ${season} · 第 ${day + 1} 日` }
}
