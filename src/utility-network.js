import { cityPoint, districts, places, planPoint, routeBetween } from './world-data.js'
import { calendarAt } from './demographic-rates.js'
import { availableBackup, criticalPowerSites, deliverablePower, dischargeBackup, powerPlants, refillInfrastructure, registerPowerUse,
  returnWater, siteBatteries, storageLimits, supplyHeat } from './urban-utilities.js'
import { recordUtilityUse } from './town-finance.js'

export const utilitySources = { water: 'waterworks', power: 'battery_hub' }
export const utilityUnits = {
  water: { storage: 'm³', rate: 'm³/h', quantity: 0.1 },
  power: { storage: 'kWh', rate: 'kW', quantity: 1 },
}
export const waterPoints = ['waterworks', 'hospital', 'townhall', 'north_school', 'shops_east', 'market_south', 'fire_station']
export const poweredShelters = ['townhall', 'library_west', 'library', 'north_school', 'clinic_east', 'market_south', 'fire_station']
const tapPlans = {
  west: { position: { x: -82, z: 18 }, hub: '西园', districts: ['west'], radius: [74, 79], limit: [2.7, 2.1] },
  center: { position: { x: -6, z: 7 }, hub: '老镇', districts: ['center'], radius: [57, 60], limit: [1.6, 1.45] },
  north: { position: { x: -1, z: -57 }, hub: '北坡', districts: ['north'], radius: [57, 63], limit: [1.35, 1.2] },
  east: { position: { x: 68, z: 3 }, hub: '东岸', districts: ['east'], radius: [69, 73], limit: [2.1, 2.3] },
  south: { position: { x: 0, z: 65 }, hub: '南桥', districts: ['south'], radius: [63, 68], limit: [1.4, 1.45] },
  upland: { position: { x: -91, z: -75 }, hub: '西园高地', districts: ['west'], radius: [35, 43], limit: [0.8, 0.85] },
  farms: { position: { x: 75, z: -83 }, hub: '北部农产区', districts: ['east'], radius: [41, 45], limit: [4.5, 2.1] },
  north_fields: { position: { x: -74, z: -126 }, hub: '西北种植区', sites: ['orchard_west', 'greenhouse_north', 'clinic_north', 'flax_farm'], radius: [94, 94], limit: [3.1, 1.9] },
  south_fields: { position: { x: -103, z: 135 }, hub: '南郊农牧区', sites: ['poultry_south', 'pig_farm', 'dairy_south', 'feed_mill', 'processing_south', 'coldstore_south', 'wool_ranch'], radius: [64, 67], limit: [3.1, 2.9] },
  ridge: { position: { x: -156, z: -114 }, hub: '西岭风电场', sites: ['wind_ridge'], radius: [34, 44], limit: [0.15, 1.4] },
  watershed: { position: { x: 82, z: -126 }, hub: '上游厂站群', districts: ['watershed'], radius: [49, 56], limit: [2.4, 3.2] },
  south_ext: { position: { x: 39, z: 133 }, hub: '南桥新片区', districts: ['south', 'east'], radius: [67, 68], limit: [1.75, 2.1] },
  industry: { position: { x: 181, z: 7 }, hub: '河东制造区', districts: ['industry'], radius: [65, 69], limit: [2.8, 4.3] },
  industry_north: { position: { x: 168, z: -77 }, hub: '河东北部物流区', districts: ['industry'], radius: [59, 64], limit: [2.35, 4] },
  industry_inputs: { position: { x: 181, z: -132 }, hub: '河东医药园', sites: ['materials_plant', 'pharma_plant', 'substation_east'], radius: [37, 44], limit: [1.65, 2.2] },
  textile_park: { position: { x: 232, z: -18 }, hub: '河东轻工区', sites: ['spinning_mill', 'weaving_mill', 'garment_factory', 'furniture_works'], radius: [88, 88], limit: [3.2, 3.4] },
  industry_south: { position: { x: 161, z: 132 }, hub: '河东循环处理区', districts: ['industry'], radius: [72, 72], limit: [2.25, 3.2] },
  tech_park: { position: { x: 235, z: 83 }, hub: '智能制造园', sites: ['server_room', 'tech_company', 'precision_works'], radius: [104, 105], limit: [1.65, 2.7] },
  harbor: { position: { x: 181, z: 195 }, hub: '河口港与临港工业', sites: ['songxi_port', 'polymer_works', 'metal_refinery'], radius: [62, 64], limit: [1.65, 2.55] },
  westborough: { position: { x: -514, z: 7 }, hub: '西城片区', districts: ['westborough'], radius: [385, 385], limit: [4.6, 5.3] },
  northborough: { position: { x: -39, z: -317 }, hub: '北城片区', districts: ['northborough'], radius: [218, 218], limit: [3.1, 3.4] },
  eastborough: { position: { x: 606, z: 87 }, hub: '东城片区', districts: ['eastborough'], radius: [391, 391], limit: [4.7, 5.8] },
  southborough: { position: { x: -39, z: 452 }, hub: '南滨片区', districts: ['southborough'], radius: [336, 336], limit: [3.6, 4.7] },
  grainbelt: { position: { x: -363, z: -594 }, hub: '北原农场', districts: ['grainbelt'], radius: [305, 305], limit: [3.8, 1.8] },
  rangeland: { position: { x: -270, z: 755 }, hub: '西南牧场', districts: ['rangeland'], radius: [406, 406], limit: [3.1, 2.2] },
  greenbelt: { position: { x: -570, z: -387 }, hub: '北岭林地', districts: ['greenbelt'], radius: [56, 56], limit: [0.32, 0.43] },
  estuarypark: { position: { x: 504, z: 493 }, hub: '河口公园', districts: ['estuarypark'], radius: [56, 56], limit: [0.4, 0.55] },
}
const tapLayout = Object.fromEntries(Object.entries(tapPlans).map(([id, tap]) => [id, { ...tap, position: cityPoint(tap.position) }]))
const expansionFeeds = { westborough: 'source', northborough: 'source', eastborough: 'source', southborough: 'source',
  grainbelt: 'source', rangeland: 'source', greenbelt: 'westborough', estuarypark: 'eastborough' }
const feeds = {
  water: { west: 'source', center: 'west', north: 'center', east: 'center', south: 'center', upland: 'west',
    watershed: 'source', farms: 'watershed', north_fields: 'source', south_fields: 'source', ridge: 'north_fields',
    south_ext: 'south', industry_north: 'watershed', industry_inputs: 'watershed', textile_park: 'source', industry: 'industry_north', industry_south: 'south_ext',
    tech_park: 'textile_park', harbor: 'industry_south', ...expansionFeeds },
  power: { west: 'source', center: 'west', north: 'center', east: 'center', south: 'west', upland: 'west',
    watershed: 'source', farms: 'watershed', north_fields: 'source', south_fields: 'source', ridge: 'north_fields',
    south_ext: 'south', industry_north: 'watershed', industry_inputs: 'watershed', textile_park: 'source', industry: 'industry_north', industry_south: 'south_ext',
    tech_park: 'textile_park', harbor: 'industry_south', ...expansionFeeds },
}
const extraRate = { north: 0.35, east: 0.65, waters: 9, south: 4.1, south_ext: 3.6, industry_north: 5 }
const transformedPorts = new Set(['industry_north', 'industry_inputs', 'textile_park', 'industry', 'industry_south', 'tech_park', 'harbor'])
const tiePorts = new Set(['center', 'east', 'south', 'south_ext', ...transformedPorts, 'westborough', 'northborough', 'eastborough', 'southborough'])
export const substations = {
  substation_east: { id: 'power-transformer-east', rate: 9, voltageIn: 35, voltageOut: 10 },
  substation_south: { id: 'power-transformer-south', rate: 5.8, voltageIn: 35, voltageOut: 10 },
}
const keys = ['water', 'power']
const basePowerPerMinute = 0.00018
export const cookingPowerPerPortion = 0.028
const kitchenReservePerMinute = cookingPowerPerPortion / 1440
const meters = {}
export const utilityLines = {}
const connections = {}
const reserveRate = (kind, key) => tapLayout[key].limit[keys.indexOf(kind)]
for (const kind of keys) {
  const family = feeds[kind]
  const source = places[utilitySources[kind]]
  const lines = []
  const chain = {}
  for (const [port, parent] of Object.entries(family)) {
    const near = tapLayout[port]
    const parentPos = parent === 'source' ? source.roadAccess : tapLayout[parent].position
    const edge = { id: `${kind}-main-${port}`, kind, port, tier: 'main',
      rate: port === 'west' ? (kind === 'water' ? 10.6 : 8.6) : port === 'center' ? (kind === 'water' ? 8.4 : 6.2)
        : reserveRate(kind, port) + (port === 'watershed' ? extraRate.waters : extraRate[port] ?? 0.28),
      name: `${parent === 'source' ? source.name : tapLayout[parent].hub}—${near.hub}干线`,
      points: routeBetween(parentPos, near.position).points }
    lines.push(edge)
    chain[port] = [...(chain[parent] ?? []), edge.id]
    const localPoint = { x: near.position.x + (kind === 'water' ? 6 : -6), z: near.position.z + 3 }
    lines.push({ id: `${kind}-local-${port}`, kind, port, tier: 'local', rate: reserveRate(kind, port),
      name: near.hub + (kind === 'water' ? '配水支管' : '配电馈线'), points: [near.position, localPoint] })
  }
  const spine = 'power-tie-south-spine'
  if (kind === 'power') {
    const south = tapLayout.south_ext.position
    const points = routeBetween(source.roadAccess, south).points
    lines.push({ id: spine, kind, port: 'south_ext', tier: 'tie', rate: 4.6, name: '南桥备用输电干线', points })
    for (const port of tiePorts) {
      const near = tapLayout[port]
      const bypass = port === 'south_ext' ? [south, { x: south.x + 4, z: south.z - 4 }]
        : routeBetween(south, near.position).points
      lines.push({ id: `power-tie-${port}`, kind, port, tier: 'tie', rate: reserveRate(kind, port) * 0.68,
        name: `${near.hub}备用联络线`, points: bypass })
    }
    for (const [plant, rate] of Object.entries(powerPlants)) {
      lines.push({ id: 'power-generator-' + plant, kind, port: 'watershed', tier: 'generation', rate: rate * places[plant].jobs,
        name: places[plant].name + '送出线路', points: routeBetween(places[plant].roadAccess, source.roadAccess).points })
    }
    for (const [asset, spec] of Object.entries(substations)) {
      lines.push({ ...spec, asset, kind, port: asset === 'substation_east' ? 'industry_north' : 'industry_south', tier: 'transformer',
        name: places[asset].name + '变压器组', points: routeBetween(source.roadAccess, places[asset].roadAccess).points })
    }
  }
  utilityLines[kind] = lines
  for (const line of lines) meters[line.id] = line
  connections[kind] = Object.fromEntries(Object.values(places).map(place => {
    if (place.id === source.id) return [place.id, { port: 'source', lineIds: [] }]
    const lot = planPoint(place)
    const selected = Object.entries(tapLayout).map(([port, data]) => ({
      port, data, distance: Math.hypot(lot.x - tapPlans[port].position.x, lot.z - tapPlans[port].position.z),
    })).filter(({ data, distance }) => (data.sites ? data.sites.includes(place.id) : data.districts.includes(place.drainage))
      && distance <= data.radius[keys.indexOf(kind)])
      .sort((a, b) => a.distance - b.distance)[0]
    const connection = selected ? { port: selected.port, lineIds: [...chain[selected.port], `${kind}-local-${selected.port}`], alternates: [] } : null
    if (connection && kind === 'power') {
      const transformed = transformedPorts.has(selected.port)
      if (transformed) connection.lineIds.unshift(substations.substation_east.id)
      if (tiePorts.has(selected.port)) {
        const backup = [spine, `power-tie-${selected.port}`, `power-local-${selected.port}`]
        if (transformed) backup.unshift(substations.substation_south.id)
        connection.alternates.push(backup)
      }
      if (criticalPowerSites.has(place.id) && place.id !== 'server_room') {
        const id = 'power-critical-' + place.id
        const spec = { id, kind, port: selected.port, tier: 'tie', rate: place.id === 'waterworks' ? 1.2 : 0.45,
          name: place.name + '应急馈线', points: routeBetween(source.roadAccess, place.roadAccess).points }
        lines.push(spec)
        meters[id] = spec
        connection.alternates.push([id])
      }
    }
    return [place.id, connection]
  }))
}
const lateralConnections = { water: {}, power: {} }
for (const kind of keys) {
  const anchors = Object.values(places).filter(place => !place.planned && connections[kind][place.id]?.port !== 'source' && connections[kind][place.id])
  for (const place of Object.values(places)) {
    if (!place.beds || connections[kind][place.id]) continue
    const choice = anchors.filter(site => site.district === place.district && Math.hypot(site.x - place.x, site.z - place.z) <= 52)
      .map(site => ({ site, road: routeBetween(site.roadAccess, place.roadAccess) }))
      .filter(({ road }) => road.distance <= 95).sort((a, b) => a.road.distance - b.road.distance)[0]
    if (!choice) continue
    const { site: anchor, road } = choice
    const id = `${kind}-service-${place.id}`
    const upstream = connections[kind][anchor.id]
    const spec = { id, kind, port: upstream.port, tier: 'service', rate: kind === 'water' ? 0.24 : 0.32, plot: place.id,
      name: `${place.name}${kind === 'power' ? '入户电缆' : '入户水管'}`, points: [anchor.entrance, ...road.points, place.entrance] }
    lateralConnections[kind][place.id] = { anchor: anchor.id, id, port: upstream.port, lineIds: [...upstream.lineIds, id],
      alternates: upstream.alternates.map(path => [...path, id]) }
    utilityLines[kind].push(spec)
    meters[id] = spec
  }
}
const lineList = Object.values(meters)
export function createNetworks() {
  return {
    revision: 0,
    lines: Object.fromEntries(lineList.filter(line => !line.plot).map(line => [line.id,
      { condition: line.port === 'west' && line.tier === 'local' ? 63 : 91, fault: false, spare: line.rate * 14, flow: 0 }])),
    loads: { water: {}, power: {}, heat: {} },
  }
}

export function utilityConnection(kind, place, state) {
  const lateral = lateralConnections[kind]?.[place]
  return connections[kind]?.[place] ?? (lateral && state?.urban.network.lines[lateral.id] ? lateral : null)
}

export function extensionPlan(state, place) {
  const missing = keys.filter(kind => !utilityConnection(kind, place, state))
  if (!missing.length || missing.some(kind => !lateralConnections[kind][place] || !state.urban.assets[lateralConnections[kind][place].anchor]?.active)) return null
  const staging = utilityConnection('power', place, state) ? place : lateralConnections.power[place].anchor
  return { staging, lines: missing.map(kind => lateralConnections[kind][place].id) }
}

export function commissionExtension(state, project) {
  for (const id of project.extension.lines) {
    const site = meters[id]
    if (site?.plot !== project.place || state.urban.network.lines[id]) continue
    state.urban.network.lines[id] = { condition: 96, fault: false, spare: site.rate * 14, flow: 0,
      lastRepair: { time: state.time, crew: Object.entries(project.work.contributors).map(([resident, proof]) => ({ id: resident, name: proof.name })) } }
  }
  state.urban.network.revision++
}

export function utilityLineRate(state, spec) {
  const line = state.urban.network.lines[spec.id]
  const asset = state.urban.assets[spec.asset]
  if (!line || line.fault || asset && !asset.active) return 0
  return spec.rate * (0.46 + Math.min(line.condition, asset?.condition ?? 100) * 0.0054)
}

export function generationConnection(state, place) {
  return state.urban.network.lines['power-generator-' + place]
}

export function utilityServiceArea(state, kind) {
  const groups = Object.fromEntries(Object.entries(tapLayout).map(([port, tap]) => {
    const spec = meters[`${kind}-local-${port}`]
    const upstream = meters[`${kind}-main-${port}`]
    return [port, {
      port, name: tap.hub, radius: tap.radius[keys.indexOf(kind)], reach: 0, district: tap.districts?.[0] ?? places[tap.sites[0]].district,
      lots: 0, people: 0, served: 0, spec, upstream,
    }]
  }))
  for (const place of Object.values(places)) {
    const group = groups[utilityConnection(kind, place.id, state)?.port]
    if (group && state.urban.assets[place.id].active) {
      group.lots++
      const origin = tapLayout[group.port].position
      group.reach = Math.max(group.reach, Math.hypot(place.x - origin.x, place.z - origin.z))
    }
  }
  for (const person of state.residents) {
    const group = groups[utilityConnection(kind, person.home, state)?.port]
    if (!group) continue
    group.people++
    if (isSupplied(utilityStatus(state, kind, person.home))) group.served++
  }
  return Object.values(groups)
}

function pathCapacity(state, path) {
  let capacity = Infinity
  for (const id of path) {
    const line = state.urban.network.lines[id]
    const asset = meters[id]?.asset
    if (!line || line.fault || asset && !state.urban.assets[asset]?.active) return -1
    capacity = Math.min(capacity, line.spare)
  }
  return capacity
}

function waterReserve(place) {
  const site = places[place]
  return ['industry', 'technology', 'telecom'].includes(site.service) ? 210 : site.service === 'food' && !site.sheltered ? 85 : 0
}

function sourceCapacity(state, kind, place, household = false) {
  if (kind === 'power') return deliverablePower(state, place, household)
  return Math.max(0, state.urban.economy.stock.water - waterReserve(place))
}

export function utilityStatus(state, kind, place) {
  const branch = utilityConnection(kind, place, state)
  if (!branch) return 'outside'
  const main = pathCapacity(state, branch.lineIds)
  const backup = main < 0.008 && branch.alternates?.length
    ? Math.max(...branch.alternates.map(path => pathCapacity(state, path))) : -1
  if (kind === 'power' && availableBackup(state, place) > 0.008
    && (Math.max(main, backup) < 0.008 || sourceCapacity(state, kind, place) < 0.008)) return 'island'
  if (Math.max(main, backup) < 0) return 'fault'
  if (state.urban.economy.stock[kind] < 0.02) return 'empty'
  if (sourceCapacity(state, kind, place) < 0.008) {
    if (kind === 'water') return waterReserve(place) > 0 ? 'reserve' : 'limited'
    return state.urban.economy.stock.power <= storageLimits.reserve && !criticalPowerSites.has(place) ? 'reserve' : 'limited'
  }
  return main >= 0.008 ? 'ok' : backup >= 0.008 ? 'backup' : 'limited'
}
export const utilityStateLabel = { ok: '正常', backup: '备用线路供给', island: '本地电池供电', reserve: '保供限额', outside: '未接入', fault: '线路故障', empty: '源站库存不足', limited: '容量紧张' }
const isSupplied = status => status === 'ok' || status === 'backup' || status === 'island'

export function availableUtility(state, kind, place, household = false) {
  const branch = utilityConnection(kind, place, state)
  if (!branch) return 0
  const nominal = sourceCapacity(state, kind, place, household)
  const local = kind === 'power' ? availableBackup(state, place) : 0
  if (nominal <= 0) return local
  let available = pathCapacity(state, branch.lineIds)
  if (available < nominal) {
    for (const path of branch.alternates ?? []) available = Math.max(available, pathCapacity(state, path))
  }
  return Math.max(0, Math.min(nominal, available)) + local
}

export function drawUtility(state, kind, place, amount, useLocal = true) {
  return drawFromNetwork(state, kind, place, amount, useLocal, 'use')
}

export function kitchenPower(state, place) {
  return availableUtility(state, 'power', place, Boolean(places[place]?.beds))
}

export function drawKitchenPower(state, place, amount) {
  const received = drawFromNetwork(state, 'power', place, amount, true, 'use', Boolean(places[place]?.beds))
  const grid = state.urban.infrastructure.grid
  if (places[place]?.beds && grid.householdReserve > 0) grid.householdReserve = Math.max(0, grid.householdReserve - received)
  return received
}

export function transferWater(state, place, amount) {
  return drawFromNetwork(state, 'water', place, amount, true, 'store')
}

export function drawDispersedWater(state, place, amount) {
  return drawFromNetwork(state, 'water', place, amount, true, 'disperse')
}

function drawFromNetwork(state, kind, place, amount, useLocal, disposition, household = false) {
  const branch = utilityConnection(kind, place, state)
  if (!branch || amount <= 0) return 0
  const { economy, network } = state.urban
  const nominal = Math.min(amount, sourceCapacity(state, kind, place, household))
  if (nominal <= 0) {
    const backup = kind === 'power' && useLocal ? dischargeBackup(state, place, amount) : 0
    if (useLocal) recordUtilityUse(state, place, kind, backup)
    return backup
  }
  let path = branch.lineIds
  let available = pathCapacity(state, path)
  if (available < nominal) {
    for (const alternate of branch.alternates ?? []) {
      const capacity = pathCapacity(state, alternate)
      if (capacity <= available) continue
      path = alternate
      available = capacity
    }
  }
  const used = Math.max(0, Math.min(nominal, available))
  if (used > 0) {
    economy.stock[kind] -= used
    economy.consumed[kind] += used
    if (kind === 'power') registerPowerUse(state, used)
    else if (disposition !== 'store') returnWater(state, place, used, disposition === 'disperse')
    for (const id of path) {
      network.lines[id].spare -= used
      network.lines[id].flow += used
    }
  }
  const received = used + (kind === 'power' && useLocal ? dischargeBackup(state, place, amount - used) : 0)
  if (useLocal) recordUtilityUse(state, place, kind, received)
  return received
}

export function refillNetwork(state, minutes) {
  refillInfrastructure(state, minutes)
  const lines = state.urban.network.lines
  for (const spec of lineList) {
    const line = lines[spec.id]
    if (!line || line.fault) continue
    const rate = utilityLineRate(state, spec)
    line.spare = Math.min(rate * Math.max(14, minutes), line.spare + rate * minutes)
  }
}

export function reserveHouseholdPower(state, minutes) {
  state.urban.infrastructure.grid.householdReserve = state.residents.length * minutes * (basePowerPerMinute + kitchenReservePerMinute)
}

function meteredPower(state, counts, minutes) {
  const demand = basePowerPerMinute * minutes
  const available = deliverablePower(state, utilitySources.power, true)
  const homes = [...counts].flatMap(([id, population]) => {
    if (!places[id].beds || availableUtility(state, 'power', id, true) <= 0) return []
    return [{ id, demand: population * demand }]
  })
  const total = homes.reduce((sum, home) => sum + home.demand, 0)
  const fraction = total > 0 ? Math.min(1, available / total) : 0
  const loads = Object.fromEntries(homes.map(home => [home.id,
    drawFromNetwork(state, 'power', home.id, home.demand * fraction, true, 'use', true) / home.demand]))
  // Redistribute unused shares from limited branches without drawing the life-safety reserve.
  if (fraction < 1 && deliverablePower(state, utilitySources.power, true) > 0.00001) {
    const needs = homes.filter(home => loads[home.id] < 0.999 && availableUtility(state, 'power', home.id, true) > 0.00001)
    const remaining = needs.reduce((sum, home) => sum + (1 - loads[home.id]) * home.demand, 0)
    const share = remaining > 0 ? Math.min(1, deliverablePower(state, utilitySources.power, true) / remaining) : 0
    for (const home of needs) {
      const received = drawFromNetwork(state, 'power', home.id, home.demand * (1 - loads[home.id]) * share, true, 'use', true)
      loads[home.id] += received / home.demand
    }
  }
  state.urban.infrastructure.grid.householdReserve = Math.min(state.urban.infrastructure.grid.householdReserve ?? 0,
    state.residents.length * minutes * kitchenReservePerMinute)
  for (const [id, population] of counts) {
    if (places[id].beds) loads[id] ??= 0
    else loads[id] = drawUtility(state, 'power', id, population * demand) / (population * demand)
  }
  return loads
}

export function accountHouseholds(state, minutes) {
  const counts = new Map()
  for (const resident of state.residents) {
    const at = minutes >= 1440 || resident.mode !== 'idle' ? resident.home : resident.location
    counts.set(at, (counts.get(at) ?? 0) + 1)
  }
  const { network, economy } = state.urban
  const water = 0.00049 * minutes
  network.loads.water = Object.fromEntries([...counts].map(([id, population]) => [id,
    drawUtility(state, 'water', id, population * water) / (population * water)]))
  network.loads.power = meteredPower(state, counts, minutes)
  const cold = calendarAt(state.time).season === '冬' || state.urban.weather.kind === 'snow'
  const heat = {}
  if (cold) {
    for (const [id, population] of counts) {
      const requested = population * minutes * 0.00017
      const districtHeat = supplyHeat(state, id, requested)
      const electricHeat = drawUtility(state, 'power', id, (requested - districtHeat) * 0.55) / 0.55
      heat[id] = Math.min(1, (districtHeat + electricHeat) / requested)
    }
  }
  network.loads.heat = heat
  if (economy.stock.power > 240) {
    for (const [id, spec] of Object.entries(siteBatteries)) {
      const unit = state.urban.infrastructure.grid.backups[id]
      const wanted = Math.min(minutes * spec.rate * 0.5, (spec.capacity - unit.stock) / 0.92)
      if (wanted > 0.005) {
        const stored = drawUtility(state, 'power', id, wanted, false) * 0.92
        unit.stock += stored
        unit.charged = (unit.charged ?? 0) + stored
      }
    }
  }
  economy.forest = Math.min(440, economy.forest + minutes * (state.urban.weather.kind === 'heat' ? 0.011 : 0.018))
}

function districtServiceLines(state, kind, district) {
  const counts = new Map()
  for (const place of Object.values(places)) {
    if (place.district !== district || !state.urban.assets[place.id].active) continue
    const connection = utilityConnection(kind, place.id, state)
    const edge = connection?.lineIds.at(-1)
    if (edge && state.urban.network.lines[edge]) counts.set(edge, (counts.get(edge) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => meters[id])
}

export function utilityFault(state, kind, district, requestedEdge) {
  const lines = state.urban.network.lines
  const available = spec => spec && lines[spec.id] && !lines[spec.id].fault
  const line = requestedEdge ? (meters[requestedEdge]?.kind === kind ? meters[requestedEdge] : null)
    : district ? districtServiceLines(state, kind, district).find(available)
      : utilityLines[kind].filter(available).sort((a, b) => lines[a.id].condition - lines[b.id].condition)[0]
  if (!line || !state.urban.network.lines[line.id] || state.urban.network.lines[line.id].fault) return null
  const condition = state.urban.network.lines[line.id]
  condition.condition = Math.max(21, condition.condition - 12)
  condition.fault = true
  condition.spare = 0
  state.urban.network.revision++
  syncLegacyWaterStatus(state)
  const nearby = Object.values(places).filter(place => {
    const connection = utilityConnection(kind, place.id, state)
    return state.urban.assets[place.id].active && (connection?.lineIds.includes(line.id)
      || connection?.alternates?.some(path => path.includes(line.id)))
  })
  const lots = nearby.filter(place => utilityStatus(state, kind, place.id) === 'fault')
  const point = line.points[Math.floor(line.points.length / 2)]
  const generator = line.tier === 'generation' ? places[line.id.slice('power-generator-'.length)] : null
  const nearest = generator ?? places[line.asset] ?? nearby.sort((a, b) => Math.hypot(a.x - point.x, a.z - point.z) - Math.hypot(b.x - point.x, b.z - point.z))[0]
    ?? places[utilitySources[kind]]
  return { line, point, place: nearest, lots: lots.map(place => place.id), districts: [...new Set(lots.map(place => place.district))] }
}

export function repairUtility(state, id, maintenance) {
  const line = state.urban.network.lines[id]
  if (!line) return
  line.fault = false
  line.condition = Math.min(100, line.condition + 33)
  line.spare = utilityLineRate(state, meters[id]) * (maintenance?.availableMinutes ?? 1)
  if (maintenance) line.lastRepair = maintenance
  state.urban.network.revision++
  syncLegacyWaterStatus(state)
}

function syncLegacyWaterStatus(state) {
  for (const district of Object.keys(districts)) {
    const spec = districtServiceLines(state, 'water', district)[0]
    const line = spec && state.urban.network.lines[spec.id]
    if (line) state.urban.utilities[district] = { off: line.fault, condition: line.condition }
  }
}

export function ageNetwork(state) {
  for (const line of Object.values(state.urban.network.lines)) {
    line.condition = Math.max(25, line.condition - 0.052 - 0.045 * state.urban.weather.severity)
  }
}

export function networkDistricts(state, kind) {
  const rows = Object.fromEntries(Object.keys(districts).map(id => [id,
    { id, total: 0, connected: 0, served: 0, backup: 0, affected: 0, sampled: 0, received: 0, fulfilled: 0 }]))
  const loads = state.urban.network.loads?.[kind] ?? {}
  for (const person of state.residents) {
    const row = rows[places[person.home].district]
    const status = utilityStatus(state, kind, person.home)
    row.total++
    if (status !== 'outside') row.connected++
    if (isSupplied(status)) row.served++
    else if (status !== 'outside') row.affected++
    if (status === 'backup') row.backup++
    const measured = loads[person.home]
    if (Number.isFinite(measured)) {
      row.sampled++
      if (measured > 0) row.received++
      if (measured >= 0.75) row.fulfilled++
    }
  }
  return Object.values(rows)
}
