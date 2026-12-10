const roadWidth = 5.6
const roadColumns = [-84, -39, 0, 39, 82]
const roadRows = [-77, -31, 7, 40, 87]
const roadEnds = { left: -128, right: 104, top: -101, bottom: 104 }

const planBounds = { minX: -1160, maxX: 920, minZ: -1280, maxZ: 1450 }
const westGaps = [[-119, -106, 44], [103, 143, 42]]
const northGaps = [[-116, -103, 38], [-88, -79, 14], [90, 109, 46], [157, 178, 32]]

function extent(value, gaps) {
  return gaps.reduce((distance, [start, end, extra]) => distance + extra * Math.min(1, Math.max(0, (value - start) / (end - start))), 0)
}

function scaled(value, gaps) { return value + extent(value, gaps) - extent(0, gaps) }

function unscaled(value, gaps) {
  let offset = -extent(0, gaps)
  for (const [start, end, extra] of gaps) {
    if (value <= start + offset) return value - offset
    if (value < end + offset + extra) return start + (value - start - offset) * (end - start) / (end - start + extra)
    offset += extra
  }
  return value - offset
}

export const cityPoint = ({ x, z }) => ({ x: scaled(x, westGaps), z: scaled(z, northGaps) })
export const planPoint = ({ x, z }) => ({ x: unscaled(x, westGaps), z: unscaled(z, northGaps) })
const northwest = cityPoint({ x: planBounds.minX, z: planBounds.minZ })
const southeast = cityPoint({ x: planBounds.maxX, z: planBounds.maxZ })
export const worldBounds = { minX: northwest.x, maxX: southeast.x, minZ: northwest.z, maxZ: southeast.z }
export const townScale = Object.freeze({ residentRig: 0.82, carWidth: 1.86, carLength: 4.22, busWidth: 2.13, busLength: 7.12 })
export const parkingSize = Object.freeze({ width: 2.24, length: 5.12 })
const estuaryWidth = z => Math.min(1, Math.max(0, (z - 169) / 54))
const westBank = z => 112 + 3.3 * Math.sin((z + 17) * 0.042) + 1.3 * Math.sin(z * 0.12) - 13 * estuaryWidth(z)
const eastBank = z => westBank(z) + 11.3 + 1.4 * Math.sin(z * 0.1) + 37 * estuaryWidth(z)
export const riverWest = z => scaled(westBank(unscaled(z, northGaps)), westGaps)
export const riverEast = z => scaled(eastBank(unscaled(z, northGaps)), westGaps)
export const riverConnections = {
  intake: cityPoint({ x: westBank(-149) + 1.4, z: -149 }),
  outlet: cityPoint({ x: eastBank(139) - 1.4, z: 139 }),
}
export const quay = { ...cityPoint({ x: 139, z: 198 }), approach: scaled(226, northGaps) }
export const riverBridges = [-77, 87, 227].map(z => scaled(z, northGaps))

const boroughs = [
  { id: 'westborough', name: '西城居住区', x: [-808, -710, -612, -514, -416, -318, -220], z: [-184, -77, 7, 87, 169, 227], palette: ['#e6d6bd', '#849181'] },
  { id: 'northborough', name: '北城文教区', x: [-206, -150, -94, -39, 22, 82], z: [-441, -381, -317, -253, -188], palette: ['#d6e4ed', '#587d95'] },
  { id: 'eastborough', name: '东城商务区', x: [300, 402, 504, 606, 708, 810, 887], z: [-184, -124, -77, 7, 87, 132, 227, 321], palette: ['#dce5e5', '#63828c'] },
  { id: 'southborough', name: '南滨生活区', x: [-206, -142, -81, -39, 22, 82], z: [263, 352, 452, 552, 652, 738], palette: ['#efdfc2', '#ab845b'] },
]

export const districts = Object.fromEntries([
  ['center', '杉谷中心区', '政务、综合医疗、商业与公共广场', 0, 2, '#34795e', true],
  ['north', '玉兰文教区', '学校、托育、邻里门诊和住宅', 4, -60, '#5576ab', true],
  ['west', '白桦居住区', '住宅、社区卫生、零售与日常公园', -67, -5, '#597d4e', true],
  ['east', '松溪滨河生活区', '住宅、公共交通、商街与河岸公共空间', 67, 8, '#307988', true],
  ['south', '南桥生活区', '社区学校、商业、住宅与预留地', 4, 71, '#99662e', true],
  ['ridge', '西岭林矿区', '保育林、森林公园、林业、采石及清洁能源', -144, -54, '#436c48'],
  ['cropland', '青禾种植区', '果园、菜地、粮豆与北部食品仓', -52, -137, '#6f8137'],
  ['pastures', '南郊农牧区', '养殖、饲料加工、食品加工和冷链仓', -111, 142, '#88743a'],
  ['watershed', '松溪水源保护区', '上游取水、应急井、净水和供能设施', 72, -145, '#2b7e7e'],
  ['industry', '河东制造区', '制造、医药原料、纺织和干线物流', 185, -34, '#735f8d'],
  ['recovery', '下游循环设施区', '污水处理、沼气、回收和末端处置', 177, 109, '#766850'],
  ['technology', '河东科技园', '精密设备、医用器械、机房和配电设施', 221, 148, '#6b679d'],
  ['port', '下游河口港区', '码头、海关、隔离储罐和临港工厂', 197, 199, '#3e6990'],
  ['westborough', '西城居住区', '成片住宅、邻里市场、公共服务与公交', -493, 63, '#578358', true],
  ['northborough', '北城文教区', '学校、住宅、图书馆与社区卫生', -61, -314, '#5574a4', true],
  ['eastborough', '东城商务区', '集中商业、办公、综合服务及交通', 579, 65, '#6b659a', true],
  ['southborough', '南滨生活区', '滨水住宅、生活商业、公园和预留地', -67, 441, '#a07447', true],
  ['grainbelt', '北原种植带', '谷物、豆类、蔬菜、果园和田间灌溉', -526, -838, '#6c873c'],
  ['rangeland', '西南农牧带', '牧草、畜禽、饲料及粪污缓冲带', -680, 910, '#868044'],
  ['greenbelt', '北岭保育林', '成片林地、雨洪渗透和河岸缓冲', -542, -351, '#42704d'],
  ['estuarypark', '河口生态公园', '大面积湿地、公共步道及城市预留岸线', 462, 602, '#377d7d'],
].map(([id, name, use, x, z, color, housing = false]) => [id, { id, name, use, ...cityPoint({ x, z }), color, housing }]))

const bankCuts = (middle, right = [['industry', planBounds.maxX]]) => [...middle, ['east', westBank], ['river', eastBank], ...right]
const westCenter = [['ridge', -120], ['west', -38]]
const southRight = [['recovery', 216], ['technology', planBounds.maxX]]
const coreBands = [
  [-188, -108, [['ridge', -120], ['cropland', 38], ['watershed', westBank], ['river', eastBank], ['industry', planBounds.maxX]]],
  [-108, -86, [...westCenter, ['north', 31], ['cropland', westBank], ['river', eastBank], ['industry', planBounds.maxX]]],
  [-86, -32, bankCuts([...westCenter, ['north', 38]])],
  [-32, 40, bankCuts([...westCenter, ['center', 38]])],
  [40, 87, bankCuts([...westCenter, ['south', 38]])],
  [87, 105, bankCuts([...westCenter, ['south', 38]], southRight)],
  [105, 132, bankCuts([['pastures', -38], ['south', 38]], southRight)],
  [132, 177, bankCuts([['pastures', -38], ['south', 38]], [['recovery', 150], ['technology', planBounds.maxX]])],
  [177, 240, bankCuts([['pastures', -38], ['south', 38]], [['port', planBounds.maxX]])],
]
const landBands = [
  [planBounds.minZ, -460, [['grainbelt', westBank], ['river', eastBank], ['greenbelt', planBounds.maxX]]],
  [-460, -188, [['greenbelt', -218], ['northborough', westBank], ['river', eastBank], ['greenbelt', planBounds.maxX]]],
  ...coreBands.map(([start, end, spans]) => [start, end, [['westborough', -218], ...spans.slice(0, -1), [spans.at(-1)[0], 280], ['eastborough', planBounds.maxX]]]),
  [240, 370, [['rangeland', -218], ['southborough', westBank], ['river', eastBank], ['estuarypark', 280], ['eastborough', planBounds.maxX]]],
  [370, 755, [['rangeland', -218], ['southborough', westBank], ['river', eastBank], ['estuarypark', planBounds.maxX]]],
  [755, planBounds.maxZ, [['rangeland', -218], ['estuarypark', westBank], ['river', eastBank], ['estuarypark', planBounds.maxX]]],
]
const edgeX = (edge, z) => typeof edge === 'function' ? edge(z) : edge

function districtOfPlan(x, z) {
  const row = landBands.find(([, last]) => z < last) ?? landBands.at(-1)
  return row[2].find(([, edge]) => x < edgeX(edge, z))?.[0] ?? row[2].at(-1)[0]
}

export function districtAt(x, z) {
  const point = planPoint({ x, z })
  return districtOfPlan(point.x, point.z)
}

function bandEdge(edge, start, end) {
  const pieces = Math.ceil((end - start) / 4)
  return Array.from({ length: pieces + 1 }, (_, index) => {
    const z = start + index * (end - start) / pieces
    return cityPoint({ x: edgeX(edge, z), z })
  })
}

export const districtAreas = landBands.flatMap(([start, end, spans]) => spans.flatMap(([id, right], i) => {
  if (id === 'river') return []
  const left = i ? spans[i - 1][1] : planBounds.minX
  return [{ id, outline: [...bandEdge(left, start, end), ...bandEdge(right, start, end).reverse()] }]
}))

export const districtBorders = landBands.flatMap(([start, end, spans], index) => {
  const borders = spans.slice(0, -1).map(([id, edge], i) => ({ ids: [id, spans[i + 1][0]], points: bandEdge(edge, start, end) }))
  if (!index) return borders
  const breakpoints = [...new Set([planBounds.minX, ...landBands[index - 1][2].map(([, edge]) => edgeX(edge, start)),
    ...spans.map(([, edge]) => edgeX(edge, start))])].sort((a, b) => a - b)
  for (let i = 0; i < breakpoints.length - 1; i++) {
    const first = breakpoints[i]
    const second = breakpoints[i + 1]
    const midpoint = (first + second) / 2
    const before = districtOfPlan(midpoint, start - 0.00001)
    const after = districtOfPlan(midpoint, start + 0.00001)
    if (before !== after) borders.push({ ids: [before, after], points: [cityPoint({ x: first, z: start }), cityPoint({ x: second, z: start })] })
  }
  return borders
})

const fieldPlans = [
  ['north_granary_farm', '北原谷物农场', 'grain', -1093, -1204, -625, -488, -618, -481, 'east', -601],
  ['north_market_farm', '北原蔬菜农场', 'vegetable', -577, -1188, -390, -484, -383, -482, 'east', -363],
  ['north_fruit_farm', '北原果园', 'fruit', -341, -1168, -149, -484, -142, -481, 'east', -120],
  ['south_grazing_farm', '西南奶牛牧场', 'dairy', -1095, 382, -601, 1253, -587, 543, 'east', -570],
  ['south_livestock_farm', '西南畜牧农场', 'pork', -535, 376, -307, 785, -293, 521, 'east', -270],
  ['south_poultry_farm', '西南散养禽场', 'poultry', -532, 842, -309, 1373, -293, 925, 'east', -270],
]
function tract(id, name, use, left, north, right, south, site) {
  const first = cityPoint({ x: left, z: north }), last = cityPoint({ x: right, z: south })
  return { id, name, use, site, outline: [first, { x: first.x, z: last.z }, last, { x: last.x, z: first.z }],
    hectares: (last.x - first.x) * (last.z - first.z) / 10000 }
}

export const agriculturalLand = Object.fromEntries(fieldPlans.map(([id, name, use, left, north, right, south]) =>
  [id, tract(`${id}-land`, name, use, left, north, right, south, id)]))

export const openLand = [
  ['forest-reserve', '西岭保育林', 'woodland', -178, -31, -132, 73, 'forestry_west'],
  ['quarry-ground', '石岭采掘作业面', 'quarry', -174, -78, -131, -35, 'quarry_west'],
  ['west-park', '白桦森林公园', 'park', -144, -26, -121, 4, 'park_woodland'],
  ['wetland', '松溪下游湿地公园', 'park', 88, 137, 105, 160, 'wetland_park'],
  ['south-reserve', '南桥发展预留地', 'reserved', 10, 97, 32, 110, 'south_housing'],
  ['north-forest', '北岭成片保育林', 'woodland', -878, -434, -292, -236, 'north_protected_park'],
  ['estuary-wetland', '河口滨水公园', 'park', 290, 453, 830, 797, 'estuary_city_park'],
  ['south-new-reserve', '南滨扩建预留地', 'reserved', -200, 660, -110, 732, 'southborough_reserve'],
].map(args => tract(...args)).concat(Object.values(agriculturalLand))

const fronts = {
  south: { dx: 0, dz: 1, heading: 0 },
  east: { dx: 1, dz: 0, heading: Math.PI / 2 },
  north: { dx: 0, dz: -1, heading: Math.PI },
  west: { dx: -1, dz: 0, heading: -Math.PI / 2 },
}

const expansionUses = {
  market: { name: '街区菜场', type: 'market', service: 'market', capacity: 52, jobs: 8, sheltered: true, produceMarket: true },
  school: { name: '学区学校', type: 'school', service: 'school', capacity: 88, jobs: 12 },
  clinic: { name: '社区门诊', type: 'hospital', service: 'health', capacity: 24, jobs: 8, communityClinic: true },
  nursery: { name: '托育中心', type: 'nursery', service: 'nursery', capacity: 24, jobs: 6 },
  park: { name: '街区公园', type: 'park', service: 'park', capacity: 86, jobs: 3 },
  library: { name: '公共图书馆', type: 'library', service: 'library', capacity: 58, jobs: 5 },
  meal: { name: '社区食堂', type: 'restaurant', service: 'meal', capacity: 37, jobs: 6 },
  office: { name: '商务办公楼', type: 'office', service: 'technology', capacity: 64, jobs: 17, floors: 14 },
}

function drainageDistrict(x, z) {
  if (x >= eastBank(z)) return 'industry'
  if (x > 38 && z < -108) return 'watershed'
  return x < -38 ? 'west' : x > 38 ? 'east' : z < -32 ? 'north' : z > 40 ? 'south' : 'center'
}

function place(id, name, x, z, width, depth, front, road, palette, icon, hours, type = id, details = {}) {
  const { dx, dz, heading } = fronts[front]
  const setback = depth / 2 + 0.55
  const entrance = { x: x + dx * setback, z: z + dz * setback }
  const roadAccess = { x: dx ? road : entrance.x, z: dz ? road : entrance.z }
  const [color, trim] = palette
  const district = districtOfPlan(x, z)
  return [id, { id, name, type, x, z, width, depth, heading, entrance, roadAccess, color, trim, icon, hours,
    district, drainage: details.urbanExtension ? district : drainageDistrict(x, z), ...details }]
}

export const places = Object.fromEntries([
  place('hospital', '杉谷医院', -26, -18, 13, 11, 'west', -39, ['#f5e7d4', '#d95d56'], '✚', [0, 24]),
  place('townhall', '镇政厅', -12, -13, 13, 12, 'east', 0, ['#f5dfb9', '#78958a'], '⚑', [8, 18]),
  place('plaza', '中央广场', -14, -2, 13, 9, 'south', 7, ['#e6d3a6', '#5f9f83'], '◈', [0, 24]),
  place('school', '杉谷学校', 19, -17, 19, 13, 'south', 7, ['#f2cf9f', '#b6654d'], '★', [7, 18]),
  place('library', '松果图书馆', 29, -4, 10, 8, 'south', 7, ['#d4e4ce', '#4d8476'], '▤', [8, 21]),
  place('cafe', '半日咖啡', 10, -4, 9, 8, 'south', 7, ['#ead7bb', '#a27557'], '☕', [7, 21]),
  place('park', '白鹭公园', -26.5, 22, 22, 19, 'west', -39, ['#aec778', '#558066'], '♣', [0, 24]),
  place('park_woodland', '白桦森林公园', -124, -13, 30, 28, 'south', 7, ['#aad48c', '#5a9472'], '♣', [6, 21], 'park', { features: 'woodland' }),
  place('restaurant', '麦穗餐厅', -11, 15, 11, 8, 'north', 7, ['#f4d7ac', '#c76b4c'], '♨', [8, 22]),
  place('market', '晴雨集市', -10, 29, 12, 11, 'south', 40, ['#f0dcb2', '#cf9c48'], '◆', [7, 21], 'market', { sheltered: true, produceMarket: true }),
  place('garden', '社区花园', 12, 16, 12, 10, 'north', 7, ['#b5cc81', '#728c56'], '❋', [6, 21]),
  place('bakery', '晨雾面包房', 27, 14, 10, 7, 'north', 7, ['#f0d4a9', '#d98667'], '☀', [6, 20]),
  place('construction', '杉谷工程站', 27, 28, 15, 14, 'south', 40, ['#e1cb9b', '#d69743'], '⚒', [7, 19]),
  place('farm_north', '北坡粮豆农场', 62, -93, 33, 19, 'south', -77, ['#b6c688', '#748563'], '❋', [6, 19], 'farm', { service: 'food', jobs: 12, capacity: 10, features: 'field' }),
  place('orchard_west', '白桦果园', -114, -135, 36, 24, 'south', -110, ['#abc784', '#759258'], '❋', [6, 19], 'farm', { service: 'food', jobs: 6, features: 'orchard' }),
  place('greenhouse_north', '玉兰蔬菜合作社', -56, -133, 34, 21, 'south', -110, ['#c3d2b3', '#719a80'], '❋', [6, 20], 'farm', { service: 'food', jobs: 8, features: 'greenhouse', sheltered: true }),
  place('flax_farm', '西北亚麻种植场', -63, -155, 27, 14, 'east', -39, ['#bbc694', '#78958c'], '❋', [6, 20], 'farm', { service: 'forestry', jobs: 6, features: 'field', landUse: 'farmland' }),
  place('wool_ranch', '西南羊毛牧场', -159, 145, 24, 17, 'east', -141, ['#b5c18a', '#987b5d'], '❋', [6, 20], 'farm', { service: 'forestry', jobs: 5, features: 'livestock', landUse: 'farmland', sheltered: true }),
  place('wind_ridge', '白桦西岭风电场', -161, -137, 32, 24, 'south', -110, ['#b6c69a', '#678589'], '⚡', [0, 24], 'wind', { service: 'energy', jobs: 9, landUse: 'ridge', windExposure: 1.14 }),
  place('poultry_south', '南桥禽蛋养殖场', -67, 115, 23, 19, 'south', 133, ['#d7c989', '#ad7959'], '❋', [5, 20], 'farm', { service: 'food', jobs: 6, features: 'poultry', sheltered: true }),
  place('pig_farm', '麦田生猪养殖场', -124, 115, 29, 20, 'south', 133, ['#d9c19e', '#9c7056'], '❋', [5, 20], 'farm', { service: 'food', jobs: 6, features: 'livestock', sheltered: true }),
  place('dairy_south', '南郊牛场与牧场', -121, 153, 37, 25, 'north', 133, ['#bdc998', '#987b5d'], '❋', [5, 20], 'farm', { service: 'food', jobs: 7, features: 'livestock', sheltered: true }),
  place('fishery_river', '河东循环水养鱼场', 133.5, -55, 22, 15, 'east', 145, ['#acc5b7', '#58898d'], '◇', [5, 20], 'farm', { service: 'food', jobs: 6, features: 'fish', sheltered: true }),
  place('feed_mill', '南桥粮食与饲料坊', -57, 151, 18, 13, 'north', 133, ['#e3d3a7', '#a6805e'], '◆', [6, 21], 'factory', { service: 'food', jobs: 6, capacity: 8, sheltered: true }),
  place('processing_south', '南郊肉蛋乳加工中心', -102, 115, 13, 14, 'south', 133, ['#f1d7bc', '#bc927a'], '◆', [6, 22], 'factory', { service: 'food', jobs: 8, capacity: 12, sheltered: true }),
  place('food_processor', '松溪水产加工厂', 198, -58, 24, 17, 'south', -35, ['#ead9c3', '#8a9799'], '◆', [6, 22], 'factory', { service: 'food', jobs: 7, capacity: 12, sheltered: true }),
  place('food_depot', '北坡食品配送仓', 99, -100, 14, 10, 'west', 82, ['#eee0b6', '#80949a'], '◆', [5, 23], 'workshop', { service: 'logistics', jobs: 16, capacity: 28, foodWarehouse: true }),
  place('coldstore_south', '南桥食品冷链仓', -94, 153, 14, 18, 'north', 133, ['#e8e5c9', '#779aa5'], '◆', [5, 23], 'freight', { service: 'logistics', jobs: 12, capacity: 24, foodWarehouse: true }),
  place('market_west', '西园邻里菜场', -119, 53, 12, 8, 'north', 40, ['#efdbb9', '#6d9f86'], '◆', [7, 21], 'market', { service: 'market', jobs: 12, capacity: 30, sheltered: true, produceMarket: true }),
  place('market_north', '北坡社区菜场', 8, -52.3, 9, 8, 'west', 0, ['#eedcbe', '#8195ae'], '◆', [7, 21], 'market', { service: 'market', jobs: 10, capacity: 26, sheltered: true, produceMarket: true }),
  place('forestry_west', '西园林场', -124, 24, 28, 16, 'south', 40, ['#a8c687', '#52765b'], '♣', [7, 18], 'garden', { service: 'forestry', jobs: 9, capacity: 8, production: 'forest' }),
  place('quarry_west', '石岭采石场', -125, -53, 23, 18, 'south', -31, ['#c6b597', '#8d8678'], '◆', [7, 18], 'construction', { service: 'mining', jobs: 8, capacity: 6, production: 'quarry' }),
  place('solar_west', '山谷光伏电站', -121, 69, 22, 15, 'south', 87, ['#c2cdb2', '#587a94'], '⚡', [6, 20], 'utility', { service: 'energy', jobs: 14, capacity: 6, production: 'solar' }),
  place('order_station', '松风治安站', -75, 99, 12, 9, 'north', 87, ['#e4e5da', '#61849b'], '⚑', [0, 24], 'townhall', { service: 'order', jobs: 9, capacity: 6 }),
  place('river_intake', '松溪上游取水口', 103.5, -149, 10, 8, 'west', 82, ['#cadcca', '#44949a'], '◇', [0, 24], 'intake', { service: 'water', jobs: 6 }),
  place('waterworks', '上游净水厂', 98, -126, 18, 14, 'west', 82, ['#d2e2ce', '#5a8c9f'], '◇', [0, 24], 'utility', { service: 'water', jobs: 16, capacity: 10 }),
  place('battery_hub', '北岭储能与调度站', 67, -127, 19, 14, 'east', 82, ['#d9e4d3', '#5e849a'], '⚡', [0, 24], 'battery', { service: 'energy', jobs: 5 }),
  place('well_north', '北坡应急井', 52, -150, 10, 10, 'west', 39, ['#d4dac6', '#6d9d9d'], '◇', [0, 24], 'intake', { service: 'water', jobs: 4 }),
  place('hydro_river', '松溪小水电站', 135, -107, 16, 10, 'east', 145, ['#cad4c2', '#4e8395'], '⚡', [0, 24], 'hydro', { service: 'energy', jobs: 7 }),
  place('freight_hub', '河东货运转运中心', 162, -55, 23, 17, 'south', -35, ['#ead9bd', '#a98150'], '◆', [0, 24], 'freight', { service: 'logistics', jobs: 16, capacity: 12 }),
  place('daily_factory', '河东日用品厂', 163, -103, 23, 18, 'south', -77, ['#efe0b8', '#ad855e'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 10 }),
  place('machine_works', '松风机械厂', 198, -101, 24, 19, 'south', -77, ['#d0d9d2', '#708891'], '⚒', [6, 22], 'factory', { service: 'industry', jobs: 12 }),
  place('tech_factory', '精密电子与研发中心', 163, -17, 23, 17, 'north', -35, ['#dae1ea', '#6979a0'], '◆', [7, 21], 'research', { service: 'technology', jobs: 10 }),
  place('workshop_east', '河东建材加工厂', 163, 27, 23, 17, 'north', 7, ['#dbd9c5', '#75858a'], '⚒', [7, 21], 'factory', { service: 'repair', jobs: 22, production: 'materials' }),
  place('vehicle_factory', '松溪车辆装配厂', 199, -16, 26, 22, 'south', 7, ['#e0d8d1', '#ad735b'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 10 }),
  place('medical_factory', '河东医用耗材厂', 198, 26, 24, 18, 'north', 7, ['#e5e1d2', '#8b8aa6'], '✚', [6, 22], 'factory', { service: 'industry', jobs: 8 }),
  place('materials_plant', '河东医药辅料厂', 162, -137, 23, 17, 'south', -124, ['#e4d9bd', '#8f9b89'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 6 }),
  place('spinning_mill', '河东纺纱厂', 233, -101, 20, 17, 'south', -77, ['#ebe1bf', '#929f80'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 7 }),
  place('weaving_mill', '河东织造与整理厂', 233, -55, 20, 16, 'south', -35, ['#dfd7c6', '#7b9a91'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 7 }),
  place('garment_factory', '松溪成衣工坊', 233, 25, 20, 15, 'north', 7, ['#eedbc6', '#9d8190'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 9 }),
  place('furniture_works', '松溪家具与家用器具厂', 233, 67, 20, 15, 'south', 87, ['#ded2ac', '#9d795c'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 7 }),
  place('pharma_plant', '松溪基础制剂厂', 198, -137, 25, 18, 'south', -124, ['#e8e0ce', '#857da3'], '✚', [6, 22], 'factory', { service: 'industry', jobs: 8 }),
  place('device_plant', '河东医疗器械厂', 199, 151, 22, 16, 'north', 132, ['#d9e4df', '#67858e'], '✚', [6, 22], 'factory', { service: 'industry', jobs: 8 }),
  place('medical_store', '松溪医药配送中心', 162, 151, 21, 16, 'north', 132, ['#e9e4d8', '#8c9aa8'], '✚', [5, 23], 'freight', { service: 'logistics', jobs: 5 }),
  place('waste_sort', '河东环卫与回收站', 163, 67, 20, 17, 'south', 87, ['#d7d9b4', '#829364'], '◆', [6, 22], 'recycling', { service: 'sanitation', jobs: 8 }),
  place('car_dealer', '河东整车交付站', 199, 66, 23, 15, 'south', 87, ['#e1daca', '#7b8c9d'], '◆', [7, 21], 'freight', { service: 'transport', jobs: 7, capacity: 10 }),
  place('wastewater_plant', '下游污水处理厂', 134, 136, 15, 12, 'east', 145, ['#d0d9c2', '#5b9296'], '◇', [0, 24], 'sewage', { service: 'water', jobs: 8 }),
  place('biogas_plant', '下游沼气热电站', 163, 111, 21, 17, 'south', 132, ['#d1d9b5', '#828e59'], '⚡', [0, 24], 'biogas', { service: 'energy', jobs: 7 }),
  place('landfill_east', '东南残余废物处置场', 199, 111, 22, 18, 'south', 132, ['#b9cba8', '#8a886d'], '◆', [6, 19], 'recycling', { service: 'sanitation', jobs: 4 }),
  place('city_mall', '南桥生活广场', 20, 117, 24, 17, 'south', 133, ['#eee2c7', '#a56d61'], '◆', [7, 23], 'market', { service: 'market', jobs: 15, capacity: 48, sheltered: true }),
  place('south_school', '南桥中学与职业工坊', -20, 118, 24, 17, 'south', 133, ['#dddfcc', '#699b80'], '★', [7, 19], 'school', { service: 'school', jobs: 12, capacity: 42, minStudyAge: 12 }),
  place('fire_station', '南桥消防与救援站', 58, 118, 19, 15, 'south', 133, ['#ecd7c0', '#ad624e'], '✚', [0, 24], 'fire', { service: 'rescue', jobs: 8, capacity: 10 }),
  place('data_exchange', '松溪通信与调度中心', 97, 120, 15, 14, 'west', 82, ['#d4dfda', '#657fa0'], '◆', [0, 24], 'research', { service: 'telecom', jobs: 6 }),
  place('transit_depot', '南桥公交与车辆服务站', 59, 150, 24, 16, 'north', 133, ['#e5dfc3', '#658990'], '◆', [0, 24], 'freight', { service: 'transport', jobs: 9, capacity: 12 }),
  place('wetland_park', '松溪下游湿地公园', 98, 150, 21, 20, 'west', 82, ['#b6cc8f', '#609264'], '♣', [6, 21], 'park', { service: 'park', jobs: 4, capacity: 58, features: 'wetland' }),
  place('south_residence', '南桥书院社区', -22, 151, 22, 15, 'north', 133, ['#f3dfbe', '#849b87'], '⌂', [0, 24], 'home', { beds: 22, apartments: true }),
  place('clinic_south', '南桥社区卫生中心', 12, 151, 16, 14, 'north', 133, ['#f1e4dc', '#bd7775'], '✚', [7, 21], 'hospital', { service: 'health', jobs: 9, capacity: 14 }),
  place('clinic_north', '玉兰北坡门诊', 15, -121, 15, 11, 'east', 39, ['#f1e4dc', '#bb827e'], '✚', [7, 21], 'hospital', { service: 'health', jobs: 8, capacity: 12 }),
  place('lab_central', '杉谷检验与公共卫生中心', -71, -90, 15, 11, 'south', -77, ['#dce6e7', '#70959d'], '✚', [7, 21], 'research', { service: 'diagnostics', jobs: 6, capacity: 12 }),
  place('pharmacy_west', '白桦社区药房', -104, 70, 11, 8, 'east', -84, ['#eee1d3', '#8dac95'], '✚', [7, 22], 'bakery', { service: 'pharmacy', jobs: 5, capacity: 8 }),
  place('pharmacy_east', '松溪东岸药房', 95, -66, 10, 9, 'west', 82, ['#eee1d3', '#7da399'], '✚', [7, 22], 'bakery', { service: 'pharmacy', jobs: 5, capacity: 8 }),
  place('pharmacy_south', '南桥中心药房', 74, 116, 10, 8, 'east', 82, ['#eee1d3', '#8dac95'], '✚', [7, 22], 'bakery', { service: 'pharmacy', jobs: 5, capacity: 8 }),
  place('home01', '玉兰小屋', -28, -41, 8, 7, 'south', -31, ['#f6d5a9', '#b96b57'], '⌂', [0, 24], 'home'),
  place('home02', '杏树小屋', -11, -42, 8, 8, 'south', -31, ['#f4e2ba', '#c89153'], '⌂', [0, 24], 'home'),
  place('home03', '青瓦小屋', 14, -42, 8, 8, 'south', -31, ['#e7edca', '#6e9279'], '⌂', [0, 24], 'home'),
  place('home04', '晨光小屋', 46, -14, 8, 6, 'west', 39, ['#eed0ad', '#ae6956'], '⌂', [0, 24], 'home'),
  place('home05', '枫叶小屋', 47, 18, 8, 7, 'west', 39, ['#ead9b5', '#aa7555'], '⌂', [0, 24], 'home'),
  place('home06', '长椅小屋', -26, 48, 9, 7, 'north', 40, ['#efddb8', '#b67f60'], '⌂', [0, 24], 'home'),
  place('home07', '风铃小屋', 12, 48, 9, 7, 'north', 40, ['#dfe6d2', '#789681'], '⌂', [0, 24], 'home'),
  place('home08', '白桦小屋', -48, 19, 8, 7, 'east', -39, ['#e8d0bc', '#9f7968'], '⌂', [0, 24], 'home'),
])

export function parkTrails(place) {
  const { width, depth } = place
  if (place.features === 'woodland') {
    return [[[0, depth / 2], [0, 8], [-8, 6], [-11, 0.2], [-8.5, -7.6], [-1.7, -10],
      [6.3, -8.9], [10, -3.3], [9.1, 5], [4.3, 8], [0, 8]]]
  }
  return [
    [[0, depth / 2], [0, depth * 0.18], [-1.5, -1], [-2.85, -depth * 0.29], [-width / 2 + 1.38, -depth * 0.29]],
    [[0, depth / 2], [0, depth * 0.18], [width * 0.28, depth * 0.18], [width * 0.37, -depth * 0.18], [width * 0.36, -depth / 2 + 1.5]],
  ]
}

const publicLots = [
  ['clinic_west', '西园社区卫生站', 'hospital', 'health', 12, 12],
  ['north_school', '玉兰第二学校', 'school', 'school', 59, 13],
  ['nursery_north', '北坡托育中心', 'nursery', 'nursery', 25, 9],
  ['east_service', '东城社区文体中心', 'library', 'library', 32, 7],
  ['library_west', '白桦阅览室', 'library', 'library', 28, 6],
  ['shops_east', '松溪商业街', 'market', 'market', 35, 42],
  ['west_service', '西园邻里服务与邮驿站', 'townhall', 'civic', 22, 8],
  ['clinic_east', '东岸康复中心', 'hospital', 'health', 17, 17],
  ['park_west', '白桦邻里公园', 'park', 'park', 46, 3],
  ['market_south', '南桥农贸市场', 'market', 'market', 37, 34],
  ['diner_south', '丰禾食堂', 'restaurant', 'meal', 32, 26],
  ['care_east', '松溪居家照护站', 'care', 'care', 19, 12],
]

const palettes = {
  north: ['#e3ecd8', '#678595'],
  west: ['#f5dfb4', '#807e55'],
  east: ['#e1eee6', '#468889'],
  south: ['#f5debd', '#bf794f'],
  center: ['#f2dec1', '#b87964'],
}
const baseServices = {
  hospital: ['health', 26, 25], school: ['school', 57, 20], townhall: ['civic', 22, 19],
  plaza: ['park', 48, 0], library: ['library', 35, 9], cafe: ['meal', 20, 15],
  park: ['park', 59, 4], park_woodland: ['park', 108, 7], restaurant: ['meal', 40, 27], market: ['market', 50, 28],
  garden: ['park', 28, 8], bakery: ['meal', 19, 11], construction: ['repair', 0, 33],
}
for (const item of Object.values(places)) {
  if (item.type === 'home') item.beds ??= item.id === 'home01' ? 6 : 5
  else if (!item.service) {
    const [service, capacity, jobs] = baseServices[item.id]
    Object.assign(item, { service, capacity, jobs })
  }
}

function groundFits(x, z, width, depth) {
  return !Object.values(places).some(item => {
    const turned = Math.abs(Math.sin(item.heading)) > 0.5
    return Math.abs(item.x - x) < ((turned ? item.depth : item.width) + width) / 2 + 2
      && Math.abs(item.z - z) < ((turned ? item.width : item.depth) + depth) / 2 + 2
  })
}

let housingIndex = 0
let publicIndex = 0
for (let row = 0; row < roadRows.length - 1; row += 1) {
  for (let column = 0; column < roadColumns.length - 1; column += 1) {
    if ((row === 1 || row === 2) && (column === 1 || column === 2)) continue
    const north = roadRows[row]
    const south = roadRows[row + 1]
    const left = roadColumns[column]
    const right = roadColumns[column + 1]
    const cells = [[0.26, true], [0.74, true], [0.26, false], [0.74, false]]
      .map(([portion, upper]) => ({
        x: left + (right - left) * portion,
        z: upper ? north + 11.8 : south - 11.8,
        front: upper ? 'north' : 'south',
        road: upper ? north : south,
      })).filter(({ x, z }) => groundFits(x, z, 13, 9))
    const [id, name, type, service, capacity, jobs] = publicLots[publicIndex++]
    const civicCell = cells.shift()
    if (civicCell) {
      const { x, z, front, road } = civicCell
      const [key, detail] = place(id, name, x, z, 13, 9, front, road,
        palettes[districtOfPlan(x, z)], '◆', service === 'health' ? [0, 24] : [7, 21], type, { service, capacity, jobs })
      places[key] = detail
    }
    for (const { x, z, front, road } of cells) {
      const district = districtOfPlan(x, z)
      const number = ++housingIndex
      const [key, detail] = place(`block${number}`, `${districts[district].name} · ${number}号院`, x, z, 12.8, 8.8,
        front, road, palettes[district], '⌂', [0, 24], 'home', { apartments: true, beds: 15 + number % 4 })
      places[key] = detail
    }
  }
}

const extraHousing = [
  [-97, -49, 'east', -84], [-97, -22, 'east', -84], [-97, 15, 'east', -84], [-97, 57, 'east', -84],
  [95, -49, 'west', 82], [95, -18, 'west', 82], [95, 55, 'west', 82],
  [-17, -91, 'south', -77], [17, -91, 'south', -77], [-54, 100, 'north', 87],
]
for (const [x, z, front, road] of extraHousing) {
  const number = ++housingIndex
  const district = districtOfPlan(x, z)
  const [key, detail] = place(`block${number}`, `${districts[district].name} · ${number}号院`,
    x, z, 13, 9, front, road, palettes[district], '⌂', [0, 24], 'home', { apartments: true, beds: 16 })
  places[key] = detail
}

for (const [id, name, x, z, front, road] of [
  ['lane_home1', '老镇榆树院', -27, -5, 'south', 7],
  ['lane_home2', '镇厅北街公寓', -10, -24, 'north', -31],
  ['lane_home3', '杉谷东巷', 11, 31, 'south', 40],
]) {
  const [key, detail] = place(id, name, x, z, 8.4, 6.7, front, road, palettes.center, '⌂', [0, 24], 'home', { apartments: true, beds: 11 })
  places[key] = detail
}

const reservedLots = [
  ['north_housing', '玉兰新居', -29, -101, 'south', -77, 'home', 44],
  ['east_housing', '东岸新居', 95, 22, 'west', 82, 'home', 44],
  ['south_housing', '南桥新居', 20, 101, 'north', 87, 'home', 42],
  ['west_housing', '白桦新居', -97, 84, 'east', -84, 'home', 42],
  ['north_care', '北坡照护中心', 28, -101, 'south', -77, 'care', 32],
  ['west_school', '西园新校区', -98, -83, 'east', -84, 'school', 42],
  ['east_clinic', '松溪新门诊', 95, -82, 'west', 82, 'health', 26],
  ['south_care', '南桥日间照护站', -18, 100, 'north', 87, 'care', 34],
  ['nursery_west', '白桦邻里托育站', -55, 30, 'south', 40, 'nursery', 12],
  ['nursery_east', '东岸邻里托育站', 51, 30, 'south', 40, 'nursery', 12],
  ['nursery_south', '南桥邻里托育站', -2, 97, 'north', 87, 'nursery', 12],
  ['shop_north', '西园邻里小铺', -55, -91, 'south', -77, 'meal', 23],
  ['shop_west', '白桦手作铺', -98, 33, 'east', -84, 'market', 24],
  ['shop_east', '松溪茶点铺', 95, 82, 'west', 82, 'meal', 24],
  ['shop_south', '南桥商铺', 62, 101, 'north', 87, 'market', 26],
]
for (const [id, name, x, z, front, road, service, capacity] of reservedLots) {
  const type = { health: 'hospital', meal: 'bakery' }[service] ?? service
  const [key, detail] = place(id, name, x, z, 13, 9, front, road, palettes[districtOfPlan(x, z)], '◇',
    service === 'home' || service === 'health' ? [0, 24] : [7, 20], type, {
      service, planned: true, privateLot: id.startsWith('shop_'), apartments: service === 'home',
      beds: service === 'home' ? capacity : 0, capacity: service === 'home' ? 0 : capacity,
      jobs: service === 'home' ? 0 : service === 'nursery' ? 4 : 12,
    })
  places[key] = detail
}

const frontageCounts = {}
for (const [roads, first, last, horizontal] of [[roadRows, roadEnds.left, roadEnds.right, true], [roadColumns, roadEnds.top, roadEnds.bottom, false]]) {
  for (const road of roads) {
    for (let along = first + 11; along <= last - 11; along += 7) {
      for (const offset of [-15, 15]) {
        const x = horizontal ? along : road + offset
        const z = horizontal ? road + offset : along
        const district = districtOfPlan(x, z)
        if ((frontageCounts[district] ?? 0) >= 2 || !palettes[district] || !groundFits(x, z, horizontal ? 10 : 8, horizontal ? 8 : 10)) continue
        if (roadRows.some(row => Math.abs(row - z) < 10) || roadColumns.some(column => Math.abs(column - x) < 10)) continue
        const number = (frontageCounts[district] ?? 0) + 1
        const front = horizontal ? offset < 0 ? 'south' : 'north' : offset < 0 ? 'east' : 'west'
        const [id, lot] = place(`frontage-${district}-${number}`, `${districts[district].name}沿街${number}号地`, x, z, 10, 8,
          front, road, palettes[district], '⌂', [0, 24], 'home',
          { service: 'home', apartments: true, beds: 16, planned: true, surveyCandidate: true })
        places[id] = lot
        frontageCounts[district] = number
      }
    }
  }
}

Object.assign(places, Object.fromEntries([
  place('substation_east', '河东主变电站', 164, -158, 22, 14, 'south', -146, ['#c9dad7', '#487486'], '⚡', [0, 24], 'substation', { service: 'energy', jobs: 6 }),
  place('substation_south', '南桥联络变电站', 162, 174, 20, 13, 'east', 181, ['#c9dad7', '#517a62'], '⚡', [0, 24], 'substation', { service: 'energy', jobs: 6 }),
  place('server_room', '松溪服务器机房', 235, 109, 21, 19, 'east', 248, ['#dae5ec', '#42758b'], '▤', [0, 24], 'servers', { service: 'telecom', jobs: 8 }),
  place('tech_company', '松风智控科技公司', 234, -16, 20, 18, 'east', 248, ['#e3e5f0', '#62679f'], '◆', [7, 22], 'research', { service: 'technology', jobs: 8 }),
  place('precision_works', '河东精密模块车间', 233, 152, 20, 17, 'west', 216, ['#dbe6e9', '#567280'], '◆', [6, 22], 'factory', { service: 'industry', jobs: 7 }),
  place('polymer_works', '临港油料与工业材料厂', 199, 195, 23, 19, 'west', 181, ['#dbd4b8', '#97724a'], '◆', [7, 21], 'factory', { service: 'industry', jobs: 7, landUse: 'port_industry' }),
  place('metal_refinery', '临港精炼材料厂', 234, 194, 21, 19, 'west', 216, ['#d7dce2', '#79677d'], '◆', [7, 21], 'factory', { service: 'industry', jobs: 7, landUse: 'port_industry' }),
  place('songxi_port', '松溪河口港', 157, 199, 28, 22, 'east', 181, ['#e7dcc7', '#33718a'], '◆', [6, 22], 'port', { service: 'logistics', jobs: 10, landUse: 'port', sheltered: true }),
].map(([id, site]) => [id, { ...site, newlyCommissioned: true }])))

for (const borough of boroughs) {
  const publicUses = ['park', 'school', 'market', 'clinic', 'nursery', 'meal', 'library', 'market', 'office']
  let publicIndex = 0
  for (let row = 0; row < borough.z.length - 1; row++) {
    for (let column = 0; column < borough.x.length - 1; column++) {
      const number = row * (borough.x.length - 1) + column
      const north = borough.z[row]
      const south = borough.z[row + 1]
      const left = borough.x[column]
      const width = borough.x[column + 1] - left
      const depth = south - north
      const uses = number % 2 === 1 && publicIndex < publicUses.length ? publicUses[publicIndex++] : null
      const spec = expansionUses[uses]
      const name = borough.name.slice(0, 2)
      const id = `${borough.id}_${number + 1}`
      const civic = spec && (uses !== 'office' || borough.id === 'eastborough')
      const floors = 5 + (row * 7 + column * 3) % (borough.id === 'eastborough' ? 10 : 7)
      const civicName = civic ? `${name}${spec.name}${uses === 'market' && publicIndex > 6 ? '二部' : ''}` : ''
      const first = civic ? place(`${id}_${uses}`, civicName,
        left + width * 0.33, north + depth * 0.28, Math.min(31, width * 0.49), 23, 'north', north,
        borough.palette, '◆', uses === 'clinic' ? [0, 24] : [7, 21], spec.type, { ...spec, name: civicName, urbanExtension: true })
        : place(`${id}_a`, `${name}${number + 1}号住宅组团`, left + width * 0.32, north + depth * 0.31, Math.min(25, width * 0.43), 20,
          'north', north, borough.palette, '⌂', [0, 24], 'home', { urbanExtension: true, apartments: true, beds: floors * 7, floors })
      const second = place(`${id}_b`, `${name}${number + 1}号邻里住宅`, left + width * 0.7, south - depth * 0.31, Math.min(24, width * 0.43), 18,
        'south', south, borough.palette, '⌂', [0, 24], 'home', { urbanExtension: true, apartments: true, beds: (floors - 1) * 7, floors: floors - 1 })
      Object.assign(places, Object.fromEntries([first, second]))
    }
  }
}

for (const [id, name, kind, , , , , x, z, front, road] of fieldPlans) {
  const [key, site] = place(id, name, x, z, 22, 17, front, road, ['#c9bc8a', '#73845b'], '◆', [5, 21], 'farm',
    { service: 'food', jobs: kind === 'grain' ? 18 : 12, capacity: 18, urbanExtension: true, agriculture: kind, landHectares: agriculturalLand[id].hectares })
  places[key] = site
}

for (const [id, name, x, z, front, road] of [
  ['north_protected_park', '北岭保育林入口', -590, -387, 'east', -570],
  ['estuary_city_park', '河口生态公园游客中心', 526, 493, 'west', 504],
]) {
  const [key, site] = place(id, name, x, z, 21, 17, front, road, ['#c6d2a2', '#58785b'], '♣', [6, 21], 'park',
    { service: 'park', jobs: 5, capacity: 70, urbanExtension: true, features: 'woodland' })
  places[key] = site
}

const [reserveId, reserve] = place('southborough_reserve', '南滨发展预留地', -157, 697, 25, 19, 'south', 738,
  ['#e5cfaa', '#a38363'], '◇', [0, 24], 'home', { urbanExtension: true, apartments: true, beds: 94, floors: 12, planned: true, surveyCandidate: true })
places[reserveId] = reserve

for (const site of Object.values(places)) {
  const { x, z, entrance, roadAccess } = site
  const center = cityPoint(site)
  const road = cityPoint(roadAccess)
  const front = { x: center.x + entrance.x - x, z: center.z + entrance.z - z }
  Object.assign(site, center, { planPosition: { x, z }, entrance: front,
    roadAccess: x === entrance.x ? { x: front.x, z: road.z } : { x: road.x, z: front.z } })
}

const hobbyPlaces = {
  阅读: 'library', 摄影: 'plaza', 跑步: 'park', 园艺: 'garden', 烘焙: 'bakery', 绘画: 'plaza',
  音乐: 'park', 手作: 'market', 运动: 'park', 美食: 'restaurant', 散步: 'park', 棋艺: 'cafe',
  公益: 'townhall', 自然: 'garden', 咖啡: 'cafe', 科学: 'library',
}

function resident(id, name, role, kind, work, home, interests, car, palette, hairStyle, friendIds) {
  const [color, hair, skin] = palette
  return {
    id, name, role, kind, work, home, interests, car, color, hair, skin, hairStyle, friendIds,
    interestPlaces: interests.map(interest => hobbyPlaces[interest]),
  }
}

export const residents = [
  resident('jia', '林嘉宁', '全科医生', 'worker', 'hospital', 'home01', ['摄影', '跑步'], true,
    ['#68a89a', '#382f31', '#f3ccac'], 'short', ['wen', 'keke', 'yuan']),
  resident('wen', '唐文清', '社区护士', 'worker', 'hospital', 'home03', ['园艺', '烘焙'], false,
    ['#e8a3b3', '#4c3632', '#e9ba9e'], 'bun', ['jia', 'xing', 'leyou']),
  resident('he', '何时雨', '小学教师', 'worker', 'school', 'home02', ['阅读', '绘画'], true,
    ['#7a92ba', '#393737', '#efc9aa'], 'glasses', ['zhou', 'xing', 'yizhou']),
  resident('zhou', '周小满', '小学生', 'student', 'school', 'home02', ['运动', '音乐'], false,
    ['#e4a653', '#392d31', '#eac2a4'], 'cap', ['he', 'xing', 'ya']),
  resident('xing', '徐星遥', '小学生', 'student', 'school', 'home03', ['科学', '手作'], false,
    ['#8cad7f', '#493532', '#e9b89a'], 'braid', ['zhou', 'he', 'ya', 'wen']),
  resident('yuan', '顾予安', '镇长', 'worker', 'townhall', 'home04', ['公益', '咖啡'], true,
    ['#c27d60', '#413534', '#e8c2a4'], 'glasses', ['chun', 'jia', 'xiaochuan']),
  resident('chun', '罗春禾', '社区规划师', 'worker', 'townhall', 'home04', ['自然', '绘画'], false,
    ['#dca964', '#493437', '#f4cbb0'], 'bun', ['yuan', 'bo', 'xia']),
  resident('xiaochuan', '孟小川', '土木工程师', 'worker', 'construction', 'home05', ['手作', '跑步'], true,
    ['#eaa459', '#352f2d', '#dfac87'], 'helmet', ['xia', 'yuan', 'gao']),
  resident('xia', '夏青', '工程木工', 'worker', 'construction', 'home08', ['摄影', '美食'], false,
    ['#83a8a9', '#443130', '#e8b692'], 'helmet', ['xiaochuan', 'chun', 'alan']),
  resident('alian', '陈阿莲', '餐厅主厨', 'worker', 'restaurant', 'home06', ['园艺', '散步'], true,
    ['#c47460', '#403030', '#e5b28c'], 'bun', ['zhixia', 'leyou', 'su']),
  resident('zhixia', '宋知夏', '餐厅店员', 'worker', 'restaurant', 'home06', ['音乐', '摄影'], false,
    ['#cda4be', '#54403b', '#edc5a8'], 'braid', ['alian', 'keke', 'alan']),
  resident('keke', '林可可', '咖啡师', 'worker', 'cafe', 'home01', ['手作', '阅读'], false,
    ['#d59b80', '#513634', '#ecc09f'], 'bob', ['jia', 'zhixia', 'leyou']),
  resident('yizhou', '沈亦舟', '图书管理员', 'worker', 'library', 'home05', ['棋艺', '自然'], false,
    ['#7599b4', '#343135', '#dec0a3'], 'glasses', ['he', 'gao', 'bo']),
  resident('leyou', '许乐悠', '面包师', 'worker', 'bakery', 'home07', ['烘焙', '音乐'], false,
    ['#e7ac70', '#704c3a', '#f1c2a1'], 'cap', ['alian', 'keke', 'wen', 'su']),
  resident('su', '苏奶奶', '社区园艺志愿者', 'retired', null, 'home07', ['园艺', '棋艺'], false,
    ['#aa8da6', '#ccc3b8', '#e9c4a5'], 'bun', ['alian', 'leyou', 'ya']),
  resident('alan', '白岚', '集市商户', 'worker', 'market', 'home08', ['绘画', '美食'], false,
    ['#b984ab', '#443438', '#eccaab'], 'bob', ['xia', 'gao', 'zhixia']),
  resident('gao', '高志远', '集市采购员', 'worker', 'market', 'home05', ['散步', '科学'], true,
    ['#869d79', '#403934', '#d7a681'], 'short', ['alan', 'yizhou', 'xiaochuan']),
  resident('ya', '陆芽', '小学生', 'student', 'school', 'home07', ['绘画', '手作'], false,
    ['#e8bc62', '#513938', '#e9be9c'], 'braid', ['su', 'xing', 'zhou']),
  resident('bo', '赵伯', '退休邮递员', 'retired', null, 'home06', ['公益', '棋艺'], true,
    ['#8a9cae', '#b7b1a4', '#dbac90'], 'cap', ['chun', 'su', 'yizhou']),
]

function connectAlong(axis, constant, coordinates, width = roadWidth) {
  const point = variable => cityPoint(axis === 'x' ? { x: variable, z: constant } : { x: constant, z: variable })
  return coordinates.slice(0, -1).map((variable, index) => ({
    id: `${axis}:${constant}:${variable}`, from: point(variable), to: point(coordinates[index + 1]), width, axis,
  }))
}

export const roadSegments = [
  ...roadRows.flatMap(z => connectAlong('x', z, [roadEnds.left, ...roadColumns, roadEnds.right])),
  ...roadColumns.flatMap(x => connectAlong('z', x, [roadEnds.top, ...roadRows, roadEnds.bottom])),
  ...[39, 82].flatMap(x => connectAlong('z', x, [-158, -126, -110, roadEnds.top])),
  ...[-84, 0].flatMap(x => connectAlong('z', x, [-110, roadEnds.top])),
  ...connectAlong('z', -39, [-166, -110, roadEnds.top]),
  ...connectAlong('x', -110, [-175, -140, -84, -39, 0, 39, 82]),
  ...[-39, 0, 39, 82].flatMap(x => connectAlong('z', x, [roadEnds.bottom, 133, 161])),
  ...connectAlong('x', 133, [-141, -110, -84, -49, -39, 0, 39, 82, 105]),
  ...connectAlong('z', -141, [133, 162]),
  ...[-84].flatMap(x => connectAlong('z', x, [roadEnds.bottom, 133, 163])),
  ...[145, 181, 216, 248].flatMap(x => connectAlong('z', x, [-146, -124, -77, -35, 7, 46, 87, 132, 154])),
  ...[181, 216, 248].flatMap(x => connectAlong('z', x, [154, 177, 210])),
  ...[-124, -77, -35, 7, 46, 87, 132].flatMap(z => connectAlong('x', z,
    [-77, 87].includes(z) ? [roadEnds.right, 145, 181, 216, 248] : [145, 181, 216, 248])),
  ...[177, 210].flatMap(z => connectAlong('x', z, [181, 216, 248])),
  ...boroughs.flatMap(({ x, z }) => [
    ...z.flatMap((row, index) => connectAlong('x', row, x, index % 3 === 0 ? 9.2 : 6.6)),
    ...x.flatMap((column, index) => connectAlong('z', column, z, index % 3 === 0 ? 9.2 : 6.6)),
  ]),
  ...[-77, 7, 87].flatMap(z => connectAlong('x', z, [-220, -128], 9.4)),
  ...connectAlong('z', -39, [-188, -166], 9.2),
  ...[-124, -77, 7, 87, 132].flatMap(z => connectAlong('x', z, [248, 300], 9.4)),
  ...[181, 248].flatMap(x => connectAlong('z', x, [210, 227], 9.1)),
  ...[-39, 82].flatMap(x => connectAlong('z', x, [161, 227, 263], 9.5)),
  ...connectAlong('x', 227, [-39, 82, 181, 248, 300], 9.5),
  ...connectAlong('z', -39, [-460, -441], 8.6),
  ...connectAlong('x', -460, [-612, -601, -363, -120, -39], 9.4),
  ...[-601, -363, -120].flatMap(x => connectAlong('z', x, [-506, -460], 7.5)),
  ...connectAlong('x', 352, [-612, -570, -270, -206], 9.4),
  ...connectAlong('z', -612, [227, 352], 8.6),
  ...connectAlong('z', -570, [352, 543], 8.2),
  ...connectAlong('z', -270, [352, 521, 755, 925], 8.2),
  ...connectAlong('z', -612, [-460, -387, -184], 8.6),
  ...connectAlong('x', -387, [-612, -570], 7.0),
  ...connectAlong('z', 504, [321, 493], 7.0),
]

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const keyOf = point => `${point.x},${point.z}`
const onSamePoint = (a, b) => distance(a, b) < 1e-7
const isArterial = segment => segment.width >= 7.5
const nodes = new Map()

for (const segment of roadSegments) {
  const { from, to } = segment
  const fromKey = keyOf(from)
  const toKey = keyOf(to)
  const edgeLength = distance(from, to)
  if (!nodes.has(fromKey)) nodes.set(fromKey, { position: from, order: nodes.size, neighbors: [] })
  if (!nodes.has(toKey)) nodes.set(toKey, { position: to, order: nodes.size, neighbors: [] })
  nodes.get(fromKey).neighbors.push({ key: toKey, distance: edgeLength, segment })
  nodes.get(toKey).neighbors.push({ key: fromKey, distance: edgeLength, segment })
}

function nearestRoad(point, blocked) {
  let nearest
  let minDistance = Infinity
  for (const segment of roadSegments) {
    if (blocked?.has(segment.id)) continue
    const { from, to, axis } = segment
    const value = Math.min(to[axis], Math.max(from[axis], point[axis]))
    const projection = { ...from, [axis]: value }
    const offset = distance(point, projection)
    if (offset < minDistance) {
      nearest = { segment, projection }
      minDistance = offset
    }
  }
  return nearest
}
export const segmentAt = (point) => nearestRoad(point).segment

function compact(points) {
  return points.filter((point, index) => index === 0 || !onSamePoint(point, points[index - 1]))
}

function shortestRoadPath(start, end, blocked) {
  const arterial = (segment, length) => isArterial(segment) ? length : 0
  if (start.segment === end.segment) return { points: compact([start.projection, end.projection]),
    arterial: arterial(start.segment, distance(start.projection, end.projection)), roadIds: [start.segment.id] }

  const startPoints = [start.segment.from, start.segment.to]
  const endKeys = new Set([keyOf(end.segment.from), keyOf(end.segment.to)])
  const pending = new Map(startPoints.map(point => [keyOf(point), distance(start.projection, point)]))
  const visited = new Set()
  const previous = new Map()
  let bestEndKey
  let bestEndCost = Infinity

  while (pending.size) {
    let currentKey
    let currentCost = Infinity
    for (const [key, cost] of pending) {
      if (cost < currentCost || cost === currentCost && nodes.get(key).order < nodes.get(currentKey).order) {
        currentKey = key
        currentCost = cost
      }
    }
    if (currentKey === undefined || currentCost > bestEndCost) break
    pending.delete(currentKey)
    visited.add(currentKey)
    const current = nodes.get(currentKey)
    if (endKeys.has(currentKey)) {
      const cost = currentCost + distance(current.position, end.projection)
      if (cost < bestEndCost) {
        bestEndKey = currentKey
        bestEndCost = cost
      }
    }
    for (const edge of current.neighbors) {
      if (blocked?.has(edge.segment.id) || visited.has(edge.key)) continue
      const cost = currentCost + edge.distance
      if (cost < (pending.get(edge.key) ?? Infinity)) {
        pending.set(edge.key, cost)
        previous.set(edge.key, { key: currentKey, edge })
      }
    }
  }

  if (bestEndKey === undefined) return null
  const points = []
  const roadIds = [end.segment.id]
  let arterialDistance = arterial(end.segment, distance(nodes.get(bestEndKey).position, end.projection))
  for (let key = bestEndKey; key !== undefined; key = previous.get(key)?.key) {
    points.push(nodes.get(key).position)
    const edge = previous.get(key)?.edge
    if (!edge) break
    roadIds.push(edge.segment.id)
    arterialDistance += arterial(edge.segment, edge.distance)
  }
  arterialDistance += arterial(start.segment, distance(start.projection, points.at(-1)))
  roadIds.push(start.segment.id)
  return { points: compact([start.projection, ...points.reverse(), end.projection]), arterial: arterialDistance, roadIds }
}

function lateralDirection(from, to) {
  const length = distance(from, to)
  return { x: (from.z - to.z) / length, z: (to.x - from.x) / length }
}

function sideOf(point, center, direction) {
  return Math.sign((point.x - center.x) * direction.x + (point.z - center.z) * direction.z)
}

function lanePath(centers, mode, origin, destination) {
  const lateralOffset = mode === 'walk' ? 3.15 : 1.15
  const points = []

  for (let index = 0; index < centers.length - 1; index++) {
    const from = centers[index]
    const to = centers[index + 1]
    const direction = lateralDirection(from, to)
    let side = 1
    if (mode === 'walk') {
      if (index === 0) side = sideOf(origin, from, direction) || side
      if (index === centers.length - 2) side = sideOf(destination, to, direction) || side
    }
    points.push(
      { x: from.x + direction.x * lateralOffset * side, z: from.z + direction.z * lateralOffset * side },
      { x: to.x + direction.x * lateralOffset * side, z: to.z + direction.z * lateralOffset * side },
    )
  }

  return compact(points)
}

function defineStop(id, name, roadX, roadZ, dx, dz) {
  const road = cityPoint({ x: roadX, z: roadZ })
  return { id, name, x: road.x + dx * 3.8, z: road.z + dz * 3.8, roadX: road.x, roadZ: road.z }
}

const localStops = [
  defineStop('northwest', '白桦卫生站', -84, -54, 1, 0),
  defineStop('rural_north', '西北农产区站', -74, -110, 0, -1),
  defineStop('north_slope', '玉兰北坡站', -18, -77, 0, 1),
  defineStop('northeast', '北坡学校站', 63, -77, 0, 1),
  defineStop('upper_water', '上游净水厂站', 82, -122, 1, 0),
  defineStop('industrial_north', '机械厂站', 197, -77, 0, -1),
  defineStop('medical_park', '河东医药园站', 181, -125, -1, 0),
  defineStop('industrial_exchange', '河东货运中心站', 161, -35, 0, -1),
  defineStop('industrial_south', '河东工人站', 181, 72, -1, 0),
  defineStop('harbor_stop', '松溪河口港站', 181, 201, -1, 0),
  defineStop('south_campus', '南桥生活广场站', 22, 133, 0, -1),
  defineStop('rural_south', '南郊冷链仓站', -98, 133, 0, 1),
  defineStop('south_market', '南桥市场站', 18, 87, 0, -1),
  defineStop('south_west', '白桦南站', -84, 57, 1, 0),
  defineStop('park_stop', '白鹭公园站', -39, 21, 1, 0),
  defineStop('market_stop', '晴雨集市站', -9, 40, 0, -1),
  defineStop('works', '工程站', 39, 26, -1, 0),
  defineStop('south_east', '松溪南站', 82, 58, -1, 0),
  defineStop('east_bank', '东城商街站', 82, -14, -1, 0),
  defineStop('east', '图书馆站', 32, 7, 0, 1),
  defineStop('school_stop', '杉谷学校站', 20, 7, 0, 1),
  defineStop('north', '玉兰街站', -20, -31, 0, 1),
  defineStop('hospital_stop', '杉谷医院站', -39, -16, 1, 0),
]
const outerStops = [
  defineStop('westborough_hub', '西城邻里中心站', -514, 7, 0, 1),
  defineStop('northborough_hub', '北城文教区站', -39, -317, 1, 0),
  defineStop('eastborough_hub', '东城商务区站', 606, 87, 0, 1),
  defineStop('southborough_hub', '南滨生活区站', -39, 452, 1, 0),
  defineStop('north_grain_stop', '北原谷场站', -596, -460, 0, -1),
  defineStop('north_vegetable_stop', '北原菜田站', -357, -460, 0, -1),
  defineStop('north_fruit_stop', '北原果园站', -116, -460, 0, -1),
  defineStop('south_dairy_stop', '西南奶牛牧场站', -570, 543, -1, 0),
  defineStop('south_livestock_stop', '西南畜牧农场站', -270, 521, -1, 0),
  defineStop('south_poultry_stop', '西南散养禽场站', -270, 925, -1, 0),
  defineStop('estuary_stop', '河口生态公园站', 504, 493, 1, 0),
]
export const stops = [...localStops, ...outerStops]

const stopsById = new Map(stops.map(stop => [stop.id, stop]))

export const parkingBays = roadSegments.flatMap(segment => {
  const { id, axis, from, to, width } = segment
  const across = axis === 'x' ? 'z' : 'x'
  const edge = width / 2 + 2.38
  const bayWidth = axis === 'x' ? parkingSize.length : parkingSize.width
  const bayDepth = axis === 'x' ? parkingSize.width : parkingSize.length
  const bays = []
  for (const side of [-1, 1]) {
    for (let along = from[axis] + 7.3; along < to[axis] - 7.1; along += parkingSize.length + 0.35) {
      const roadAccess = { ...from, [axis]: along }
      const point = { ...roadAccess, [across]: roadAccess[across] + side * edge }
      if (districtAt(point.x, point.z) === 'river' || !Object.values(places).some(place => distance(place.roadAccess, roadAccess) < 31)) continue
      if (stops.some(stop => distance(stop, point) < 4.2)) continue
      if (Object.values(places).some(place => {
        const turned = Math.abs(Math.sin(place.heading)) > 0.5
        const lotWidth = turned ? place.depth : place.width
        const lotDepth = turned ? place.width : place.depth
        const overlaps = Math.abs(place.x - point.x) < (lotWidth + bayWidth) / 2 + 0.3
          && Math.abs(place.z - point.z) < (lotDepth + bayDepth) / 2 + 0.3
        const atEntrance = roadAccess[across] === place.roadAccess[across]
          && Math.sign(place.entrance[across] - roadAccess[across]) === side
          && Math.abs(along - place.roadAccess[axis]) < 3.1
        return overlaps || atEntrance
      })) continue
      bays.push({ ...point, roadAccess, id: id + ':' + side + ':' + along, segmentId: id,
        heading: axis === 'x' ? side * Math.PI / 2 : side < 0 ? 0 : Math.PI })
    }
  }
  return bays
})

function resolveLocation(location) {
  const item = typeof location === 'string' ? places[location] ?? stopsById.get(location) : location
  const point = item?.entrance ?? item
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z)) {
    throw new TypeError('A town route needs a known place, bus stop or { x, z } position.')
  }
  const { x, z } = point
  const roadAccess = item.roadAccess ?? (Number.isFinite(item.roadX) ? { x: item.roadX, z: item.roadZ } : point)
  const cacheId = item === places[item.id] || item === stopsById.get(item.id) ? item.id : null
  return { point: { x, z }, roadAccess, cacheId }
}

function measurePath(points) {
  return points.slice(1).reduce((total, point, index) => total + distance(points[index], point), 0)
}

const routeCache = new Map()

export function routeBetween(from, to, mode = 'walk', blocked) {
  const origin = resolveLocation(from)
  const destination = resolveLocation(to)
  const cacheKey = !blocked?.size && origin.cacheId && destination.cacheId && `${mode}:${origin.cacheId}:${destination.cacheId}`
  if (cacheKey && routeCache.has(cacheKey)) return routeCache.get(cacheKey)
  const start = nearestRoad(origin.roadAccess, blocked)
  const end = nearestRoad(destination.roadAccess, blocked)
  const road = shortestRoadPath(start, end, blocked)
  if (!road) return { points: [], distance: Infinity, arterial: 0 }
  const travel = lanePath(road.points, mode, origin.point, destination.point)
  const points = onSamePoint(origin.point, destination.point)
    ? [origin.point]
    : compact([origin.point, ...(travel.length ? travel : road.points), destination.point])
  const length = measurePath(points)
  const result = { points, distance: length, arterial: Math.min(length, road.arterial) }
  if (cacheKey) {
    if (routeCache.size >= 12000) routeCache.delete(routeCache.keys().next().value)
    routeCache.set(cacheKey, result)
  }
  return result
}

export function drivingMinutes(route, streetSpeed, weatherSpeed = 1) {
  return ((route.distance - route.arterial) / streetSpeed + route.arterial / 24) / weatherSpeed
}

const nearestStopCache = new Map()

export function closestStop(location, line) {
  const origin = resolveLocation(location)
  const key = origin.cacheId && `${line?.name ?? ''}:${origin.cacheId}`
  if (key && nearestStopCache.has(key)) return nearestStopCache.get(key)

  let closest
  let shortestDistance = Infinity
  for (const stop of line?.stops ?? stops) {
    const length = distance(origin.point, stop)
    if (length < shortestDistance) {
      shortestDistance = length
      closest = stop
    }
  }
  if (key) nearestStopCache.set(key, closest)
  return closest
}

function positionOn(points, progress, pathDistance) {
  let remaining = Math.min(1, Math.max(0, progress)) * pathDistance
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1]
    const to = points[index]
    const length = distance(from, to)
    if (remaining <= length || index === points.length - 1) {
      const ratio = Math.min(remaining / length, 1)
      return {
        x: from.x + (to.x - from.x) * ratio,
        z: from.z + (to.z - from.z) * ratio,
        angle: Math.atan2(to.x - from.x, to.z - from.z),
      }
    }
    remaining -= length
  }
  return { ...points[0], angle: 0 }
}

const busSpeed = 5.1
const dwellMinutes = 1.7
const routeEpoch = 480
function busLoop(servedStops, fleet, name) {
  let duration = 0
  const legs = servedStops.map((from, index) => {
    const to = servedStops[(index + 1) % servedStops.length]
    const start = nearestRoad({ x: from.roadX, z: from.roadZ })
    const end = nearestRoad({ x: to.roadX, z: to.roadZ })
    const path = shortestRoadPath(start, end)
    const points = lanePath(path.points, 'car')
    const pathDistance = measurePath(points)
    const arrives = duration
    const departs = arrives + dwellMinutes
    duration = departs + drivingMinutes({ distance: pathDistance, arterial: Math.min(pathDistance, path.arterial) }, busSpeed)
    return { from, to, points, pathDistance, arrives, departs, until: duration, roadIds: path.roadIds }
  })
  return { legs, duration, fleet, name, stops: new Map(legs.map(leg => [leg.from.id, leg])) }
}

const northExpress = ['northwest', 'westborough_hub', 'north_grain_stop', 'north_vegetable_stop', 'north_fruit_stop',
  'northborough_hub', 'north_slope', 'hospital_stop', 'east']
const southExpress = ['south_west', 'westborough_hub', 'south_dairy_stop', 'south_livestock_stop', 'south_poultry_stop',
  'southborough_hub', 'south_campus', 'harbor_stop', 'estuary_stop', 'eastborough_hub', 'industrial_south', 'east', 'south_market']
const busLines = [
  { name: '1 路老城环线', stops: localStops, fleet: 4 },
  { name: '2 路北城与北原', stops: northExpress.map(id => stopsById.get(id)), fleet: 2 },
  { name: '3 路东城与南滨', stops: southExpress.map(id => stopsById.get(id)), fleet: 3 },
]
const loops = busLines.flatMap(line => [busLoop(line.stops, line.fleet, line.name), busLoop([...line.stops].reverse(), line.fleet, line.name)])
const departures = loops.flatMap(loop => Array.from({ length: loop.fleet }, (_, offset) => ({ loop, phase: offset * loop.duration / loop.fleet })))
const busCount = departures.length
const busRoads = new Set(loops.flatMap(loop => loop.legs.flatMap(leg => leg.roadIds)))

function positionAt(time, bus = 0) {
  const { loop: { legs, duration, name }, phase } = departures[bus]
  const positionInCycle = ((time - routeEpoch + phase) % duration + duration) % duration
  const leg = legs.find(item => positionInCycle < item.until) ?? legs[legs.length - 1]
  const waiting = positionInCycle < leg.departs
  const progress = waiting ? 0 : (positionInCycle - leg.departs) / (leg.until - leg.departs)
  return {
    ...positionOn(leg.points, progress, leg.pathDistance),
    stopId: waiting ? leg.from.id : null,
    nextStopId: leg.to.id,
    progress, line: name,
  }
}

function trip(fromStopId, toStopId, time, lineName) {
  if (!stopsById.has(fromStopId) || !stopsById.has(toStopId)) throw new TypeError('A bus trip needs two known bus stop IDs.')
  if (fromStopId === toStopId) return { boardAt: time, arriveAt: time, wait: 0, duration: 0 }

  let best
  for (let bus = 0; bus < busCount; bus += 1) {
    const { loop, phase } = departures[bus]
    const { duration } = loop
    const from = loop.stops.get(fromStopId)
    const to = loop.stops.get(toStopId)
    if (!from || !to || lineName && loop.name !== lineName) continue
    const epoch = routeEpoch - phase
    let cycleStart = epoch + Math.floor((time - epoch) / duration) * duration
    if (time > cycleStart + from.departs) cycleStart += duration
    const boardAt = Math.max(time, cycleStart + from.arrives)
    const wraps = from.arrives > to.arrives
    const arriveAt = cycleStart + to.arrives + (wraps ? duration : 0)
    const candidate = { bus, boardAt, arriveAt, wait: boardAt - time, duration: arriveAt - boardAt }
    if (!best || candidate.arriveAt < best.arriveAt || candidate.arriveAt === best.arriveAt && candidate.boardAt < best.boardAt) best = candidate
  }
  return best
}

function nextAt(stopId, time) {
  return Math.min(...departures.flatMap(({ loop, phase }) => {
    const stop = loop.stops.get(stopId)
    if (!stop) return []
    const epoch = routeEpoch - phase
    const cycle = epoch + Math.floor((time - epoch) / loop.duration) * loop.duration
    return [time <= cycle + stop.departs ? Math.max(time, cycle + stop.arrives) : cycle + loop.duration + stop.arrives]
  }))
}

export const busRoute = {
  id: 'loop_01',
  name: '松风市公交',
  stops: stops.map(stop => stop.id),
  lines: busLines,
  duration: Math.max(...loops.map(loop => loop.duration)),
  busCount,
  available: blocked => [...blocked].every(id => !busRoads.has(id)),
  positionAt,
  trip,
  nextAt,
}
