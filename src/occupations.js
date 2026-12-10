import { healthSites, medicalWarehouse } from './care-data.js'
import { harborId } from './port-data.js'

const employment = {
  health: ['社区医生', '康复治疗师', '护士', '药房职员'],
  school: ['教师', '校务人员', '教学助理'],
  nursery: ['照护师', '托育助理'],
  civic: ['社区办事员', '镇务助理', '规划员'],
  repair: ['修缮工', '管网技工', '工程师', '机械技师'],
  market: ['商铺店员', '集市商户', '采购员', '货运司机'],
  meal: ['厨师', '面点师', '餐饮店员'],
  library: ['图书管理员', '社区助理'],
  park: ['园艺师', '公园管理员'],
  care: ['照护员', '社区社工'],
  food: ['种植工', '农场技术员'],
  forestry: ['林场管护员', '木材采运工'],
  mining: ['采石工', '采选技工'],
  energy: ['电站值班员', '电气技工'],
  order: ['巡查员', '交通协管员'],
  logistics: ['食品货运司机'],
  water: ['水务值班员', '管网技工', '处理设备员'],
  industry: ['制造技术员', '装配工', '质检员'],
  technology: ['电子工程师', '研发技术员', '设备测试员'],
  sanitation: ['分拣员', '环卫处理员'],
  telecom: ['通信运维员', '应急调度员'],
  transport: ['车辆机械技师', '公交调度员', '设备检修员'],
  rescue: ['消防救援员', '急救员'],
}
const freightCrew = ['干线货运司机', '干线货运司机', '货运调度员']
export const harborRoles = ['海关检验员', '码头装卸员']
const foodRoles = {
  orchard: ['果园管护员', '果品采收员'], greenhouse: ['温室栽培员', '灌溉技工'], poultry: ['禽舍饲养员', '禽蛋分拣员'],
  livestock: ['畜牧员', '养殖技术员'], fish: ['水产养殖员', '水循环设备员'],
}
export const staffingFloor = {
  construction: 15, townhall: 10, farm_north: 7, greenhouse_north: 4, orchard_west: 4, poultry_south: 4, pig_farm: 4,
  dairy_south: 4, fishery_river: 4, feed_mill: 4, food_processor: 4, processing_south: 5, food_depot: 10, coldstore_south: 8,
  forestry_west: 5, quarry_west: 5, solar_west: 6, wind_ridge: 5, river_intake: 5, waterworks: 8, well_north: 3, hydro_river: 5, biogas_plant: 4,
  wastewater_plant: 4, waste_sort: 4, landfill_east: 2, battery_hub: 2, workshop_east: 8, order_station: 4, freight_hub: 11,
  machine_works: 5, daily_factory: 5, tech_factory: 5, vehicle_factory: 4, medical_factory: 5, transit_depot: 3, car_dealer: 2,
  data_exchange: 2, fire_station: 4, materials_plant: 4, pharma_plant: 5, device_plant: 4, medical_store: 5,
  hospital: 10, clinic_west: 5, clinic_north: 5, clinic_south: 5, clinic_east: 5, care_east: 3, lab_central: 4,
  pharmacy_west: 3, pharmacy_east: 3, pharmacy_south: 3, market: 5, market_north: 4, market_west: 4, shops_east: 4,
  songxi_port: 5, substation_east: 2, substation_south: 2, server_room: 4, tech_company: 4, precision_works: 4, polymer_works: 3, metal_refinery: 3,
  flax_farm: 4, wool_ranch: 3, spinning_mill: 4, weaving_mill: 4, garment_factory: 5, furniture_works: 4,
  market_south: 4, city_mall: 5, school: 8, north_school: 6, south_school: 5, nursery_north: 3, restaurant: 4, west_school: 5,
  diner_south: 3, bakery: 3, library_west: 2, west_service: 2,
}
export const continuityStaff = { construction: 9, townhall: 6, solar_west: 5, wind_ridge: 5, hydro_river: 5, biogas_plant: 4,
  river_intake: 5, waterworks: 7, well_north: 3, wastewater_plant: 4, food_depot: 7, coldstore_south: 6, freight_hub: 8, medical_store: 4,
  farm_north: 5, food_processor: 3, processing_south: 3, workshop_east: 5, daily_factory: 4,
  songxi_port: 4, server_room: 2, tech_company: 2, precision_works: 2, polymer_works: 2, metal_refinery: 2,
  school: 4, north_school: 3, south_school: 2, nursery_north: 3, west_school: 3 }

export const continuityRoles = {
  construction: { 修缮工: 3, 工程师: 2, 机械技师: 1, 管网技工: 1 },
  workshop_east: { 修缮工: 1 }, townhall: { 规划员: 1, 镇务助理: 1 },
  hospital: { 急诊医生: 1, 住院医师: 1, 护士: 1, 全科医生: 1, 妇幼医师: 1, 医学工程师: 1, 药师: 1 },
  clinic_west: { 全科医生: 1 }, clinic_north: { 全科医生: 1 }, clinic_south: { 全科医生: 1 }, east_clinic: { 全科医生: 1 },
  clinic_east: { 康复治疗师: 1 }, care_east: { 社区护士: 1 }, lab_central: { 检验技师: 1 },
  pharmacy_west: { 药师: 1 }, pharmacy_east: { 药师: 1 }, pharmacy_south: { 药师: 1 },
  school: { 教师: 1 }, north_school: { 教师: 1 }, west_school: { 教师: 1 }, south_school: { 教师: 1 },
  nursery_north: { 照护师: 1, 托育助理: 1 }, nursery_west: { 照护师: 1, 托育助理: 1 },
  nursery_east: { 照护师: 1, 托育助理: 1 }, nursery_south: { 照护师: 1, 托育助理: 1 },
  fire_station: { 消防救援员: 1 },
}
export function rolesAt(place) {
  if (place.id === harborId) return [...harborRoles, ...harborRoles, '港口机械设备员']
  if (place.type === 'substation') return ['变电值班员', '电气技工']
  if (place.id === 'server_room') return ['机房运维员', '冷却系统技工']
  if (place.id === 'tech_company') return ['控制软件工程师', '测试工程师']
  if (place.produceMarket) return ['生鲜摊主', '生鲜售货员', '采购员', '摊位检验员']
  if (place.id === 'freight_hub' || place.id === medicalWarehouse) return freightCrew
  if (place.id === 'food_processor' || place.id === 'processing_south') return ['食品加工员', '食品质检员', '冷链技工']
  if (place.id === 'feed_mill') return ['粮食加工员', '饲料配料员']
  if (place.id === 'pharma_plant') return ['制剂工', '药品质检员']
  if (place.id === 'device_plant') return ['医疗器械装配工', '精密设备检测员']
  if (place.id === 'flax_farm') return ['亚麻种植员', '纤维初加工员']
  if (place.id === 'wool_ranch') return ['牧羊员', '羊毛分拣员']
  if (place.id === 'spinning_mill') return ['纺纱设备员', '纤维配料员']
  if (place.id === 'weaving_mill') return ['织造设备员', '布料整理员']
  if (place.id === 'garment_factory') return ['裁缝', '成衣质检员']
  if (place.agriculture) return foodRoles[({ vegetable: 'greenhouse', fruit: 'orchard', dairy: 'livestock', pork: 'livestock', poultry: 'poultry' })[place.agriculture]]
    ?? employment.food
  return healthSites[place.id]?.roles ?? foodRoles[place.features] ?? employment[place.service]
}
