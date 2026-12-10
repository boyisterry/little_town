import { agriculturalLand, districtAreas, districts, openLand, places, worldBounds } from './world-data.js'
import { utilityStatus } from './utility-network.js'

const sitesByDistrict = Object.groupBy(Object.values(places), place => place.district)
const supplied = new Set(['ok', 'backup', 'island'])
const areaOf = outline => Math.abs(outline.reduce((sum, point, i) => {
  const next = outline[(i + 1) % outline.length]
  return sum + point.x * next.z - next.x * point.z
}, 0)) / 2
const areaByDistrict = Object.fromEntries(Object.keys(districts).map(id => [id,
  districtAreas.filter(area => area.id === id).reduce((sum, area) => sum + areaOf(area.outline), 0)]))
export const agriculturalHectares = Object.fromEntries(['grainbelt', 'rangeland'].map(id => [id,
  Object.values(agriculturalLand).filter(plot => places[plot.site].district === id).reduce((sum, plot) => sum + plot.hectares, 0)]))
export const mapAreaKm2 = (worldBounds.maxX - worldBounds.minX) * (worldBounds.maxZ - worldBounds.minZ) / 1000000

export function districtPlan(state, id) {
  const sites = sitesByDistrict[id]
  const { urban, residents } = state
  const active = sites.filter(place => urban.assets[place.id].active)
  const planned = sites.filter(place => place.planned && !urban.assets[place.id].active)
  const local = residents.filter(person => places[person.home].district === id)
  const employees = residents.filter(person => ['worker', 'owner'].includes(person.kind) && places[person.work]?.district === id)
  const supports = kind => local.filter(person => supplied.has(utilityStatus(state, kind, person.home))).length
  const open = openLand.filter(area => places[area.site].district === id && (area.use !== 'reserved' || !urban.assets[area.site].active))
    .map(area => ({ ...area, size: areaOf(area.outline) }))
  const cargo = [...urban.food.receipts.map(row => ({ ...row, item: row.kind === 'feed' ? 'feed' : 'food', units: row.units })),
    ...Object.values(urban.industry.deliveryRecords ?? {}).map(row => ({ ...row, units: row.amount }))]
    .filter(row => places[row.from] && places[row.to] && places[row.from].district !== places[row.to].district
      && [places[row.from].district, places[row.to].district].includes(id))
    .sort((a, b) => b.time - a.time).slice(0, 4)
  return { area: areaByDistrict[id], people: local.length, employees: employees.length,
    inboundWorkers: employees.filter(person => places[person.home].district !== id).length,
    outboundWorkers: local.filter(person => ['worker', 'owner'].includes(person.kind) && places[person.work]?.district !== id).length,
    water: supports('water'), power: supports('power'), active, planned, open, cargo }
}
