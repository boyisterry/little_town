export const harborId = 'songxi_port'
export const outsideAccount = 'external'
export const outsideOpening = 3600
export const outsideReserve = 150
export const importDuty = 0.08

export const harborImports = {
  crude_oil: { name: '原油', buyer: 'polymer_works', capacity: 32, target: 18, cargo: 12, price: 0.36, grade: 0.72, berth: '隔离罐区',
    supplier: { capacity: 48, opening: 36, daily: 6 } },
  noble_concentrate: { name: '贵金属精矿', buyer: 'metal_refinery', capacity: 25, target: 14, cargo: 9, price: 0.67, grade: 0.78, berth: '封存料仓',
    supplier: { capacity: 36, opening: 27, daily: 4.5 } },
}
export const harborExports = { firmware: { price: 3.4, minimum: 4, maximum: 6 } }
