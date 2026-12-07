import { availableUtility, drawUtility } from './utility-network.js'
import { industryStock, useGoods } from './urban-industry.js'
import { DAY_MINUTES as DAY } from './demographic-rates.js'

export const serverCapacity = 64
export const serverSite = 'server_room'

export function createDigitalServices() {
  return { compute: 0, processed: 0, used: 0, racks: 87, temperature: 23, installed: 0, supportedUntil: 0, last: null, maintenance: null, degraded: 0 }
}

export function digitalLink(state) {
  return state.urban.assets.data_exchange.active && availableUtility(state, 'power', 'data_exchange') >= 0.02
}

export function runServerShift(state, worker, minutes, time) {
  if (minutes <= 0) return
  const room = state.urban.digital
  const powerRequired = minutes * 0.13
  const waterRequired = minutes * 0.021
  const provided = drawUtility(state, 'power', serverSite, powerRequired)
  const cooled = provided > 0 ? drawUtility(state, 'water', serverSite, waterRequired) : 0
  const powerShare = Math.min(1, provided / powerRequired)
  const cooling = cooled / waterRequired
  const heat = state.urban.weather.kind === 'heat' ? 1 : 0
  room.temperature = Math.min(46, Math.max(21, room.temperature + minutes * ((0.032 + heat * 0.028) * powerShare - 0.058 * cooling)))
  room.racks = Math.max(18, room.racks - minutes * powerShare * 0.00035 - minutes * Math.max(0, room.temperature - 35) * 0.00006)
  const maintenanceUnit = industryStock(state, serverSite, 'precision_modules') >= 0.20 ? 'precision_modules' : 'circuits'
  if (room.racks < 83 && powerShare >= 0.4 && minutes >= 8) {
    const used = useGoods(state, serverSite, maintenanceUnit, Math.min(0.38, (89 - room.racks) / 9))
    if (used > 0) {
      room.racks += used * (maintenanceUnit === 'precision_modules' ? 10 : 6)
      room.maintenance = { place: serverSite, item: maintenanceUnit, used, name: worker.name, residentId: worker.id, time }
    }
  }
  if (powerShare >= 0.6 && digitalLink(state) && (room.supportedUntil ?? 0) <= time && industryStock(state, serverSite, 'firmware') >= 1) {
    room.installed += useGoods(state, serverSite, 'firmware', 1)
    room.supportedUntil = time + 46 * DAY
    room.lastUpgrade = { name: worker.name, residentId: worker.id, time }
  }
  const thermalLimit = Math.max(0, Math.min(1, (38 - room.temperature) / 9))
  const support = room.supportedUntil > time ? 1.16 : 1
  const jobs = Math.min(serverCapacity - room.compute, minutes * 0.043 * (room.racks / 100) * powerShare * thermalLimit * support)
  room.compute += jobs
  room.processed += jobs
  room.degraded += minutes * (1 - powerShare * thermalLimit)
  room.last = { name: worker.name, residentId: worker.id, time, jobs, power: provided, water: cooled, thermalLimit }
}
