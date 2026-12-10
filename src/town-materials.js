export const resources = {
  food: { name: '公共食品库存', source: 'food_depot', capacity: 4900, reserve: 640, unit: '份', minimum: 250 },
  power: { name: '电力', source: 'battery_hub', capacity: 1260, reserve: 340, unit: 'kWh', minimum: 165 },
  water: { name: '净水', source: 'waterworks', capacity: 1660, reserve: 560, unit: '水量', minimum: 180 },
  timber: { name: '木材', source: 'forestry_west', capacity: 84, reserve: 5, unit: '批' },
  stone: { name: '碎石', source: 'quarry_west', capacity: 108, reserve: 5, unit: '批' },
  ore: { name: '矿料', source: 'quarry_west', capacity: 92, reserve: 5, unit: '批' },
  concrete: { name: '混凝土', source: 'workshop_east', capacity: 65, reserve: 3, unit: '批' },
  steel: { name: '钢材', source: 'workshop_east', capacity: 68, reserve: 3, unit: '批' },
  pipes: { name: '管线', source: 'workshop_east', capacity: 44, reserve: 1, unit: '批' },
  fixtures: { name: '设备', source: 'workshop_east', capacity: 44, reserve: 2, unit: '批' },
}

export const availableStock = (state, item) => state.urban.economy.stock[item]

export function reservedProjectMaterials(state) {
  const reserved = {}
  for (const project of state.urban.projects) {
    if (project.status !== 'building' || !(project.escrow > 0)) continue
    const phase = project.work?.stages.find(stage => stage.labor < stage.goal - 0.000001)
    if (!phase || phase.consumed) continue
    for (const [item, ordered] of Object.entries(phase.ordered)) {
      const needed = Math.max(0, Math.min(ordered, phase.materials[item] - (phase.received[item] ?? 0)))
      reserved[item] = Math.min(16, (reserved[item] ?? 0) + needed)
    }
  }
  return reserved
}

export function withdraw(state, id, amount) {
  const economy = state.urban.economy
  const moved = Math.min(amount, economy.stock[id])
  economy.stock[id] -= moved
  economy.consumed[id] += moved
  return moved
}

export function returnStock(state, id, amount) {
  const economy = state.urban.economy
  const returned = Math.max(0, Math.min(amount, resources[id].capacity - economy.stock[id]))
  economy.stock[id] += returned
  economy.consumed[id] -= returned
  return returned
}
