import {
  Activity, ArrowDownRight, ArrowLeft, ArrowRight, Bike, Building2, Bus, CarFront,
  ChevronDown, ChevronLeft, ChevronRight, ChevronsRight, CirclePlus, Clock3, Cloud, CloudLightning, CloudRain, Coffee, Crosshair,
  Droplets, FileText, Footprints, GraduationCap, Hammer, Heart, Hospital, Landmark, Layers3, List, Map as MapIcon, MapPin,
  MessageCircle, Minus, Moon, Network, Pause, Play, Plus, Radio, Search, Snowflake, Sparkles,
  Sun, Sunrise, Sunset, Trees, TriangleAlert, Users, Utensils, X, Zap, createElement,
} from 'lucide'
import { busRoute, districts, openLand, places, stops } from './world-data.js'
import { agriculturalHectares, mapAreaKm2 } from './city-planning.js'
import { createDecisionPanel } from './decision-panel.js'
import { projectStatus } from './project-work.js'
import { resources } from './town-economy.js'
import { bagAmount, foodStockAt, foodSupplies, foodTypes, packedAmount, pantryAmount, pantryOwner } from './food-chain.js'
import { escortAge, schoolDay } from './family-care.js'
import { utilityStatus, utilityStateLabel, waterPoints } from './utility-network.js'
import { calendarAt, DAY_MINUTES } from './demographic-rates.js'
import { medicalPrograms } from './care-data.js'
import { goods, householdGoods } from './urban-industry.js'
import { nuisanceAt } from './town-land-use.js'
import { createSimulation } from './simulation.js'
import { createScene } from './scene.js'
import { createTownPanels, weatherIcons } from './town-panels.js'
import { loadTown, saveTown } from './save-town.js'
import './style.css'

const icons = {
  Activity, ArrowDownRight, ArrowLeft, ArrowRight, Bike, Building2, Bus, CarFront,
  ChevronDown, ChevronLeft, ChevronRight, ChevronsRight, CirclePlus, Clock3, Cloud, CloudLightning, CloudRain, Coffee, Crosshair,
  Droplets, FileText, Footprints, GraduationCap, Hammer, Heart, Hospital, Landmark, Layers3, List, Map: MapIcon, MapPin,
  MessageCircle, Minus, Moon, Network, Pause, Play, Plus, Radio, Search, Snowflake, Sparkles,
  Sun, Sunrise, Sunset, Trees, TriangleAlert, Users, Utensils, X, Zap,
}
const iconCache = new Map()
function icon(name, size = 18) {
  const key = name + size
  if (!iconCache.has(key)) {
    const element = createElement(icons[name] || MapPin, {
      width: size, height: size, 'stroke-width': 1.8, 'aria-hidden': 'true',
    })
    iconCache.set(key, element.outerHTML)
  }
  return iconCache.get(key)
}

const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const safe = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => htmlEscapes[char])
const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
const savedTown = await loadTown().catch(() => null)
let town
try {
  town = createSimulation(14573, savedTown)
} catch (error) {
  console.warn('无法恢复存档', error)
  town = createSimulation()
}
const { state } = town
globalThis.songfengModels = town.models

const facility = {
  townhall: { icon: 'Landmark', tone: 'grass', lift: 9, description: '居民在这里办理镇务。规划员提交现场勘查，镇政厅在此审议工程和拨付经费。' },
  school: { icon: 'GraduationCap', tone: 'amber', lift: 7, description: '学生来这里上课，老师在教学时间到岗。放学后也能碰到来接朋友的居民。' },
  hospital: { icon: 'Hospital', tone: 'rose', lift: 8, description: '医生和护士来这里值班。居民感到不舒服时，可以把就诊放进自己的行动计划。' },
  construction: { icon: 'Building2', tone: 'amber', lift: 7, description: '镇上的工程工地，工程人员会根据班次和其他安排决定是否到岗。' },
  restaurant: { icon: 'Utensils', tone: 'rose', lift: 6, description: '想吃饭、见朋友或在厨房上班的居民，会在这里碰面。' },
  market: { icon: 'Layers3', tone: 'violet', lift: 5, description: '居民在这里采购。发布集市活动后，它会成为有关居民可考虑的去处。' },
  park: { icon: 'Trees', tone: 'grass', lift: 3, description: '镇上的户外休息地，居民会在这里散步、休息或约朋友见面。' },
  cafe: { icon: 'Coffee', tone: 'amber', lift: 5, description: '咖啡香和谈话声最多的地方。居民可以在这里休息或见朋友。' },
  library: { icon: 'GraduationCap', tone: 'blue', lift: 6, description: '镇上的公共阅读空间，有学习、阅读和安静休息的机会。' },
  plaza: { icon: 'Sparkles', tone: 'violet', lift: 3, description: '居民聚集的广场。新发布的节庆活动可能改变居民今天的计划。' },
  bakery: { icon: 'Utensils', tone: 'amber', lift: 5, description: '烘焙师工作的地方，也是居民补充食物的去处。' },
  garden: { icon: 'Trees', tone: 'grass', lift: 3, description: '喜欢园艺和户外活动的居民常来此处。' },
  farm: { icon: 'Trees', tone: 'grass', lift: 4, description: '产出取决于在岗人员、土地季节、水电和投入品。食品按批入仓，等待货车装运。' },
  nursery: { icon: 'Heart', tone: 'amber', lift: 5, description: '为家庭提供幼儿托育，把照护压力分担给社区。' },
  care: { icon: 'Heart', tone: 'rose', lift: 5, description: '居民可以在这里接受日间照护和社区支持。' },
  utility: { icon: 'Droplets', tone: 'blue', lift: 8, description: '水务人员在此工作，管网故障后会前往受影响街区抢修。' },
  workshop: { icon: 'Hammer', tone: 'amber', lift: 6, description: '为全镇项目和基础设施提供工程与修缮人员。' },
  factory: { icon: 'Hammer', tone: 'amber', lift: 8, description: '有工人、原料、水电和仓储余量时才排班生产。' },
  research: { icon: 'Radio', tone: 'blue', lift: 8, description: '技术人员在岗运行设备，研发、装配或维持本地通信。' },
  office: { icon: 'Building2', tone: 'blue', lift: 40, description: '东城商务区的办公场所，居民可以在这里求职和工作。' },
  freight: { icon: 'Bus', tone: 'blue', lift: 8, description: '司机按工单装货，运输到收货点签收。' },
  fire: { icon: 'Hospital', tone: 'rose', lift: 8, description: '消防与急救人员在这里值班，事故后会前往现场协助。' },
  battery: { icon: 'Zap', tone: 'blue', lift: 6, description: '汇集光伏、风电、水电和沼气电，按线路和储能限额调度。' },
  substation: { icon: 'Zap', tone: 'blue', lift: 6, description: '变压器组连接干线与片区馈线，可切换供电路径。电气技工用本地备件维护和抢修。' },
  servers: { icon: 'Radio', tone: 'blue', lift: 8, description: '机房用电力、冷却水和本地备件维持机柜，为科技公司提供计算工时。' },
  port: { icon: 'MapPin', tone: 'blue', lift: 9, description: '船员按补料和外销工单靠岸，海关查验后由码头人员装卸。入港原料与外销货物各有独立记录。' },
  wind: { icon: 'Zap', tone: 'blue', lift: 12, description: '风机建在远离住宅的西岭开阔高地。出力随风况变化，由值班人员操作并经独立线路送电。' },
  hydro: { icon: 'Zap', tone: 'blue', lift: 6, description: '利用河流流量发电，经送出线路进入储能调度站。' },
  biogas: { icon: 'Zap', tone: 'grass', lift: 6, description: '利用污水和有机废物处理后形成的沼气发电，受燃料库存限制。' },
  intake: { icon: 'Droplets', tone: 'blue', lift: 5, description: '水务人员运行取水泵，原水送入净水厂。' },
  sewage: { icon: 'Droplets', tone: 'blue', lift: 5, description: '处理污水后分出再生水和可回收能源，其余达标尾水在下游排放。' },
  recycling: { icon: 'Layers3', tone: 'grass', lift: 6, description: '分类回收原料和可利用有机物，残余废物运往处置场。' },
}
const placeDetails = {
  tech_company: { ...facility.research, description: '软件工程师使用机房计算工时和本地精密模块测试控制软件，先补给本地机房，再通过港口外销富余产量。' },
  flax_farm: { ...facility.farm, description: '农户用当地土地和净水种植亚麻，纤维初加工后由司机运到纺纱厂。' },
  wool_ranch: { ...facility.farm, description: '饲养员用粮食坊运来的饲料和净水饲养羊群，分拣羊毛送往纺纱厂。' },
  farm_north: { ...facility.farm, description: '北坡种植谷物和豆类。收成可进入食品仓，也可运去饲料坊供本地养殖。' },
  food_depot: { icon: 'Building2', tone: 'amber', lift: 6, description: '签收多处产地的果蔬与粮豆、加工中心的食材，再按订单分运到市场和餐厅。' },
  coldstore_south: { ...facility.freight, description: '南郊冷链仓签收加工品和鲜货。冷藏负荷由馈线和现场电池供给。' },
  medical_store: { ...facility.freight, description: '接收本地生产的药品、耗材、器械和备件，并向药房、医院、基层门诊和检验中心配送。' },
  lab_central: { ...facility.hospital, description: '检验技师用设备、耗材和净水完成医生开出的检查，结果进入居民档案并开放复诊。' },
  forestry_west: { icon: 'Trees', tone: 'grass', lift: 4, description: '林地会自然更新，管护和采运人员到岗后才有木材入库。' },
  quarry_west: { icon: 'Hammer', tone: 'amber', lift: 4, description: '采石班开采碎石与矿料，原料可由加工车间使用。' },
  solar_west: { icon: 'Zap', tone: 'blue', lift: 5, description: '电站值班人员在有日照时发电，蓄电池给居民、净水和加工车间供电。' },
  waterworks: { icon: 'Droplets', tone: 'blue', lift: 7, description: '净水厂位于取水保护区。值班人员用原水和电力制备清水，再经管网送往各街区。' },
  well_north: { ...facility.intake, description: '上游原水偏低或天气恶化时，水务人员可以抽取应急地下水。井水补给和抽取都有上限。' },
  transit_depot: { ...facility.freight, description: '机械技师用本地零件检修公交。车况差时会消耗整车库存更换老化车辆。' },
  order_station: { icon: 'Radio', tone: 'blue', lift: 7, description: '巡查员前往街区工作，交通协管员也会去事故现场处置。' },
  workshop_east: { ...facility.workshop, description: '用本地碎石、矿料、木材和电力加工混凝土、钢材、管线与设备。' },
}
const markedPlaces = ['songxi_port', 'server_room', 'waterworks', 'battery_hub', 'freight_hub', 'wastewater_plant', 'solar_west', 'wind_ridge', 'city_mall', 'hospital', 'townhall',
  'river_intake', 'well_north', 'hydro_river', 'biogas_plant', 'daily_factory', 'machine_works', 'tech_factory', 'vehicle_factory', 'medical_factory',
  'workshop_east', 'waste_sort', 'transit_depot', 'fire_station', 'data_exchange', 'wetland_park', 'south_school',
  'school', 'construction', 'park', 'park_woodland', 'north_school', 'west_school', 'market_south', 'shops_east',
  'farm_north', 'orchard_west', 'greenhouse_north', 'poultry_south', 'pig_farm', 'dairy_south', 'fishery_river',
  'flax_farm', 'wool_ranch', 'spinning_mill', 'weaving_mill', 'garment_factory', 'furniture_works', 'substation_east', 'substation_south',
  'tech_company', 'precision_works', 'polymer_works', 'metal_refinery', 'market_west', 'market_north',
  'feed_mill', 'processing_south', 'food_processor', 'food_depot', 'coldstore_south', 'medical_store', 'materials_plant',
  'pharma_plant', 'device_plant', 'clinic_west', 'clinic_north', 'clinic_south', 'clinic_east', 'lab_central',
  'pharmacy_west', 'pharmacy_east', 'pharmacy_south', 'market_west', 'market_north', 'forestry_west', 'quarry_west', 'order_station']
const keyNames = { energy: '精力', hunger: '饱腹', social: '社交', fulfillment: '满足', health: '健康' }
const needIcons = { energy: 'Zap', hunger: 'Utensils', social: 'Users', fulfillment: 'Sparkles', health: 'Heart' }
const moods = { energy: 'mint', hunger: 'amber', social: 'blue', fulfillment: 'violet', health: 'rose' }
const modeInfo = {
  walk: ['步行', 'Footprints'], walking: ['步行', 'Footprints'], car: ['私家车', 'CarFront'],
  drive: ['私家车', 'CarFront'], bus: ['公交', 'Bus'], waitBus: ['等公交', 'Bus'],
  waiting: ['等公交', 'Bus'], 'wait-bus': ['等公交', 'Bus'], bicycle: ['骑车', 'Bike'],
}
const eventInfo = {
  social: ['MessageCircle', 'blue'], chat: ['MessageCircle', 'blue'],
  travel: ['Bus', 'blue'], transit: ['Bus', 'blue'], bus: ['Bus', 'blue'],
  town: ['Radio', 'grass'], community: ['Radio', 'grass'],
  event: ['Sparkles', 'violet'], work: ['Building2', 'amber'], study: ['GraduationCap', 'blue'],
  market: ['Layers3', 'grass'], festival: ['Sparkles', 'violet'],
  clinic: ['Hospital', 'rose'], health: ['Heart', 'rose'],
  decision: ['Activity', 'grass'], arrival: ['MapPin', 'amber'],
  weather: ['CloudRain', 'blue'], incident: ['TriangleAlert', 'rose'], project: ['Hammer', 'amber'], supply: ['Bus', 'grass'],
  life: ['Heart', 'violet'], death: ['FileText', 'violet'],
}
const eventChoices = [
  { kind: 'market', place: 'market', label: '露天集市', icon: 'Layers3', tone: 'grass', text: '在镇上市场开放采购和见面的机会。' },
  { kind: 'festival', place: 'plaza', label: '广场联欢', icon: 'Sparkles', tone: 'violet', text: '居民可以在广场认识新朋友或约熟人见面。' },
  { kind: 'clinic', place: 'hospital', label: '免费义诊', icon: 'Hospital', tone: 'rose', text: '让居民把医院义诊加入自己的行动选择。' },
]

const ui = {
  tab: 'city', panel: 'overview', place: null, stop: null, search: '', eventFilter: 'all', incidentId: null,
  eventComposer: false, layerMenu: false, rosterScope: null, rosterDistrict: '', rosterPage: 0, conversation: null,
  cityTab: 'systems', systemsTab: 'layout', populationTab: 'distribution', drill: false, deathId: null,
  supplyTab: 'food', qualityItem: 'clothing', drillDistrict: 'east', facilityId: null, facilityDistrict: '', facilityKind: '', governanceTab: 'planning',
  decisionTab: 'round', decisionOption: null, decisionContext: false,
  selectedDistrict: null,
  layers: { labels: true, residents: true, traffic: true, stops: false, 'land-use': true, 'water-network': false, 'power-network': false, 'sewer-network': false },
}
const app = $('#app')

function actionButton(action, glyph, label, extra = '') {
  return `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(glyph, 19)}</button>`
}

app.innerHTML = `
  <header class="masthead">
    <a class="brand" href="#" data-action="tab" data-value="city" aria-label="松风市城市规划">
      <span class="brand-mark">${icon('Trees', 25)}</span>
      <span class="brand-text"><strong>松风市</strong><small>实时城市模拟</small></span>
    </a>
    <nav class="main-nav" aria-label="主要导航">
      <button type="button" class="nav-button" data-action="tab" data-value="map">${icon('Map', 18)}<span>城市地图</span></button>
      <button type="button" class="nav-button" data-action="tab" data-value="residents">${icon('Users', 18)}<span>居民档案</span></button>
      <button type="button" class="nav-button is-active" data-action="tab" data-value="city" aria-current="page">${icon('Building2', 18)}<span>城市运行</span></button>
      <button type="button" class="nav-button" data-action="tab" data-value="population">${icon('FileText', 18)}<span>人口报告</span></button>
      <button type="button" class="nav-button" data-action="tab" data-value="events">${icon('List', 18)}<span>事件日志</span></button>
    </nav>
    <div class="header-status">
      <div class="day-count">${icon('Clock3', 16)}<span data-ref="day">第 1 年 · 春</span></div>
      <span class="status-pill"><i></i><span data-ref="status">模拟运行中</span></span>
    </div>
  </header>
  <main class="town-layout">
    <section class="map-frame" aria-label="松风市 3D 地图">
      <div class="world" id="world"></div>
      <div class="weather-overlay" aria-hidden="true"></div>
      <div class="district-labels" role="region" aria-label="松风市用地分区">
        ${Object.values(districts).map(district => `<button type="button" class="district-label" data-action="district" data-value="${district.id}" aria-label="查看${district.name}规划" style="--district:${district.color}" hidden><i></i><strong>${district.name}</strong><small></small></button>`).join('')}
        ${openLand.map(area => `<button type="button" class="landmark-label" data-action="place" data-value="${area.site}" data-landmark="${area.id}" hidden>${area.name}</button>`).join('')}
      </div>
      <div class="map-labels" aria-label="地图地点">
        ${markedPlaces.filter((id) => places[id]).map((id) => {
          const { icon: glyph, tone } = placeDetails[id] ?? facility[places[id].type]
          return `<button class="poi-label tone-${tone}" data-action="place" data-value="${id}" hidden><span>${icon(glyph, 14)}</span><b>${safe(places[id].name)}</b></button>`
        }).join('')}
        ${Object.values(stops).map((stop) => `<button class="poi-label stop-label tone-blue" data-action="stop" data-value="${safe(stop.id)}" hidden><span>${icon('Bus', 14)}</span><b>${safe(stop.name)}</b></button>`).join('')}
        <button class="map-resident" type="button" data-action="current" hidden></button>
        <div class="incident-labels"></div>
      </div>
      <div class="speech-layer" role="region" aria-label="居民现场对话"></div>
      <div class="map-heading">
        <span class="map-heading-icon">${icon('Map', 19)}</span>
        <div><h1>松风全市</h1><button class="map-population" type="button" data-action="tab" data-value="residents" aria-label="查看全部 ${state.residents.length} 位居民"><i></i><b>${state.residents.length}</b> 位居民${icon('ChevronRight', 12)}</button><small class="map-extent">${mapAreaKm2.toFixed(2)} 平方公里</small></div>
        <button type="button" class="land-switch" data-action="land-layer" aria-pressed="true">${icon('Layers3', 14)}<span>用地</span></button>
      </div>
      <button type="button" class="map-weather" data-action="tab" data-value="city" aria-label="查看天气与城镇运行"></button>
      <div class="map-tools">
        ${actionButton('layers', 'Layers3', '地图图层', 'aria-expanded="false" aria-controls="layer-menu"')}
        <div id="layer-menu" class="layer-menu" hidden>
          <strong>显示图层</strong>
          ${[['land-use','Layers3','用地分区'],['labels','MapPin','设施标签'],['residents','Users','居民'],['traffic','CarFront','车辆'],['stops','Bus','公交站'],
            ['water-network','Droplets','供水管网'],['sewer-network','Droplets','排污与再生水'],['power-network','Zap','配电线路']].map(([id, glyph, label]) => `
            <label>${icon(glyph, 16)}<span>${label}</span><input type="checkbox" data-layer="${id}" ${ui.layers[id] ? 'checked' : ''}></label>
          `).join('')}
        </div>
        <div class="zoom-stack">
          ${actionButton('zoom-in', 'Plus', '放大地图')}
          ${actionButton('zoom-out', 'Minus', '缩小地图')}
        </div>
        ${actionButton('reset-view', 'Crosshair', '回到全景')}
      </div>
      <div class="map-guide">${icon('MapPin', 13)}<span class="guide-desktop">拖拽旋转 · 右键平移 · 滚轮缩放</span><span class="guide-mobile">拖拽旋转 · 双指缩放</span></div>
      <section class="time-card" aria-label="模拟时间">
        <div class="clock-block">
          <span class="sun-disc" data-ref="phase-icon">${icon('Sun', 25)}</span>
          <div><strong class="sim-clock" data-ref="clock">08:00</strong><span class="phase-text" data-ref="phase">晨光</span></div>
        </div>
        <div class="day-track">
          <div class="track-rail" role="progressbar" aria-label="一天的进度" aria-valuemin="0" aria-valuemax="1440" aria-valuenow="0"><i></i></div>
          <div class="track-ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
        </div>
        <div class="time-controls">
          <button class="pause-button" type="button" data-action="pause" aria-label="暂停模拟" title="暂停模拟">${icon('Pause', 17)}</button>
          <div class="speed-group" aria-label="模拟速度">
            ${[1, 5, 24].map((speed) => `<button type="button" data-action="speed" data-value="${speed}" aria-pressed="${speed === state.speed}" title="${speed} 倍速">${speed}×</button>`).join('')}
          </div>
          ${actionButton('skip-time', 'ChevronsRight', '快进到黄昏')}
        </div>
      </section>
    </section>
    <aside class="inspector" aria-label="城镇信息">
      <div class="panel-header"></div>
      <div class="panel-content"></div>
    </aside>
  </main>
  <div class="toast" role="status" hidden></div>
`

const world = $('#world')
const stage = $('.map-frame')
let scene
try {
  scene = createScene(world, {
    onResidentSelect: (id) => selectResident(id),
    onPlaceSelect: (id) => selectPlace(id),
  })
} catch (error) {
  console.error(error)
  world.innerHTML = `<div class="graphics-error">${icon('Map', 36)}<h2>当前浏览器无法显示 3D 地图</h2><p>可以在居民档案和事件日志中继续查看小镇的运行情况。</p></div>`
}

const mapCanvas = $('.town-canvas', world)
if (mapCanvas) stage.addEventListener('wheel', (event) => {
  if (!event.target.closest('.map-labels, .district-labels, .speech-layer')) return
  event.preventDefault()
  mapCanvas.dispatchEvent(new WheelEvent('wheel', event))
}, { passive: false })

const panelHeader = $('.panel-header')
const panelContent = $('.panel-content')
const dayUI = $('[data-ref="day"]')
const clockUI = $('[data-ref="clock"]')
const phaseUI = $('[data-ref="phase"]')
const phaseIcon = $('[data-ref="phase-icon"]')
const statusUI = $('[data-ref="status"]')
const track = $('.track-rail')
const mapResident = $('.map-resident')
const speechLayer = $('.speech-layer')
const speechBubbles = new Map()
const labels = $$('.poi-label')
const districtLabels = $$('.district-label')
const landLabels = $$('.landmark-label').map(label => {
  const area = openLand.find(item => item.id === label.dataset.landmark)
  const [left, , right] = area.outline
  return { label, area, x: (left.x + right.x) / 2, z: (left.z + right.z) / 2 }
})
const mapMarkers = new Map()
const incidentLabels = $('.incident-labels')
const incidentPins = new Map()
const weatherButton = $('.map-weather')
const populationButton = $('.map-population')
const stopList = Object.values(stops)
const isNarrow = matchMedia('(max-width: 710px)')
const views = createTownPanels({ state, town, icon, safe, portrait, placeName, formatClock, empty })
const decisionPanel = createDecisionPanel({ state, town, icon, safe, portrait, formatClock, empty })
let panelTitleMarkup = ''
let panelContentMarkup = ''
let rosterMarkup = ''
let rosterPopulation = 0
let districtBreakdown = town.population().byDistrict

function formatClock(totalMinutes) {
  const minutes = Math.floor(totalMinutes) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
function timePhase(minute) {
  if (minute < 340 || minute >= 1160) return { name: '夜晚', icon: 'Moon', className: 'night' }
  if (minute < 520) return { name: '清晨', icon: 'Sunrise', className: 'morning' }
  if (minute < 1000) return { name: '日间', icon: 'Sun', className: 'day' }
  return { name: '黄昏', icon: 'Sunset', className: 'sunset' }
}
function colorValue(value, fallback) {
  if (typeof value === 'number') return `#${value.toString(16).padStart(6, '0')}`
  return typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback
}
function portrait(resident, small = false) {
  const skin = colorValue(resident.skin, '#ffc797')
  const hair = colorValue(resident.hair, '#654637')
  const shirt = colorValue(resident.color, '#53a788')
  const variety = Array.from(resident.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4
  return `<span class="portrait portrait-${variety} ${small ? 'portrait-small' : ''}" style="--skin:${skin};--hair:${hair};--shirt:${shirt}" aria-hidden="true">
    <i class="portrait-body"></i><i class="portrait-ears"></i><i class="portrait-face"><b></b></i><i class="portrait-hair"></i>
  </span>`
}
function selectedResident() {
  return state.residents.find((resident) => resident.id === state.selectedId) || state.residents[0]
}
function placeName(id) {
  return places[id]?.name || stopList.find((stop) => stop.id === id)?.name || ''
}
function residentActivity(resident) {
  if (resident.chatUntil > state.time) {
    const conversation = state.conversations?.find(({ residentIds }) => residentIds.includes(resident.id))
    const other = town.resident(conversation?.residentIds.find((id) => id !== resident.id))
    return other ? `和${other.name}聊天` : '和遇到的居民聊天'
  }
  return resident.activity || resident.plan?.chosen || '思考接下来的安排'
}
function currentPlace(resident) {
  if (resident.destination && modeInfo[resident.mode]) return `前往${placeName(resident.destination) || '目的地'}`
  return placeName(resident.location) || '镇上'
}
function statusTag(resident) {
  if (resident.chatUntil > state.time) return `<span class="subchip">${icon('MessageCircle', 12)}交谈中</span>`
  if (resident.trip?.phase === 'freight') return `<span class="subchip">${icon('CarFront', 12)}货运中</span>`
  const mode = modeInfo[resident.mode]
  if (mode) return `<span class="subchip">${icon(mode[1], 12)}${mode[0]}</span>`
  const activity = { work: '工作中', study: '学习中', meal: '用餐中', sleep: '睡觉中', repair: '抢修中', support: '调整情绪',
    project: '执行工单', planning: '办理规划', patrol: '巡查中' }[resident.activityKind]
  return `<span class="subchip"><i></i>${activity || '正在生活'}</span>`
}
function sectionTitle(title, extra = '') {
  return `<header class="section-heading"><h3>${title}</h3>${extra}</header>`
}
function header(title, glyph, controls = '') {
  return `<div class="panel-title"><span>${icon(glyph, 18)}</span><h2>${title}</h2></div><div class="panel-actions">${controls}</div>`
}
function empty(text) {
  return `<p class="empty-state">${safe(text)}</p>`
}

function renderNeeds(resident) {
  const keys = ['energy', 'hunger', 'social', 'fulfillment']
  if (resident.needs?.health < 72) keys.push('health')
  return keys.map((key) => {
    const base = resident.needs?.[key] ?? 0
    const value = Math.min(100, Math.max(0, Math.round(key === 'hunger' ? 100 - base : base)))
    return `<div class="need-row tone-${moods[key]}">
      <span class="need-icon">${icon(needIcons[key], 14)}</span><span class="need-name">${keyNames[key]}</span>
      <div class="need-bar" aria-hidden="true"><i style="width:${value}%"></i></div><b>${value}<span>%</span></b>
    </div>`
  }).join('')
}

function renderEvents(events, compact = false) {
  if (!events.length) return empty('这里暂时没有新的动态。')
  return `<div class="event-feed ${compact ? 'event-compact' : ''}">${events.map((event) => {
    const [glyph, tone] = eventInfo[event.kind] ?? ['Activity', 'grass']
    const actors = (event.residentIds || []).map((id) => town.resident(id)).filter(Boolean)
    return `<article class="event-row">
      <span class="event-icon tone-${tone}">${icon(glyph, 15)}</span>
      <div class="event-copy"><div class="event-title"><strong>${safe(event.title)}</strong><time title="${calendarAt(event.time).label}">${formatClock(event.time)}</time></div>
      ${event.incidentTitle ? `<p class="incident-context">${icon('TriangleAlert', 12)}${safe(event.incidentTitle)}</p>` : ''}
      ${event.detail ? `<p>${safe(event.detail)}</p>` : ''}
      ${event.conversationId && event.lines?.length ? `<button class="read-conversation" type="button" data-action="conversation" data-value="${safe(event.conversationId)}">${icon('MessageCircle', 13)}查看对话</button>` : ''}
      ${event.reportId && state.deathReports.some(report => report.id === event.reportId) ? `<button class="read-conversation" type="button" data-action="death" data-value="${safe(event.reportId)}">${icon('FileText', 13)}查看报告</button>` : ''}
      ${!compact && actors.length ? `<div class="event-actors">${actors.map((actor) => `<button type="button" data-action="resident" data-value="${safe(actor.id)}">${safe(actor.name)}</button>`).join('')}</div>` : ''}</div>
    </article>`
  }).join('')}</div>`
}

function renderOverview(resident) {
  const follow = state.followingId === resident.id
  const plan = resident.plan
  const recent = state.events.filter((event) => event.residentIds?.includes(resident.id)).slice(0, 3)
  return `
    <div class="profile-card">
      <div class="identity">${portrait(resident)}<div><h3>${safe(resident.name)}</h3><p>${safe(resident.role)}</p></div></div>
      <button type="button" class="follow-button ${follow ? 'is-following' : ''}" data-action="follow" aria-pressed="${follow}" title="${follow ? '停止跟随' : '跟随居民'}">${icon('Crosshair', 16)}<span>${follow ? '跟随中' : '跟随'}</span></button>
    </div>
    ${views.residentSummary(resident)}
    <div class="current-card">
      <span class="current-icon">${icon('Activity', 17)}</span>
      <div><span class="current-caption">当前行动</span><strong>${safe(residentActivity(resident))}</strong><span class="current-location">${icon('MapPin', 12)}${safe(currentPlace(resident))}</span></div>
      ${statusTag(resident)}
    </div>
    <section class="panel-section needs-section">
      ${sectionTitle('生活状态')}
      <div class="needs-list">${renderNeeds(resident)}</div>
    </section>
    ${renderSchoolCare(resident)}
    ${renderProvisions(resident)}
    ${renderCareRecord(resident)}
    <section class="panel-section decision-section">
      ${sectionTitle('自主决策', `<span class="mcts-badge">${plan?.engine === 'model' ? '模型' : 'MCTS'}</span>`)}
      <div class="decision-card">
        <span class="decision-icon">${icon('Sparkles', 17)}</span>
        <div class="decision-copy"><small>最近选择</small><strong>${safe(plan?.chosen || '正在思考')}</strong></div>
        <button class="decision-link" type="button" data-action="panel" data-value="tree" aria-label="查看决策树" title="查看决策树">${icon('ChevronRight', 19)}</button>
      </div>
    <div class="decision-notes"><span>评估 ${plan?.candidateCount ?? plan?.options?.length ?? 0} 项行动</span><i></i><span>${plan?.iterations ?? 0} 次模拟</span><button type="button" data-action="panel" data-value="tree">查看决策树</button></div>
    </section>
    <section class="panel-section profile-facts">
      ${sectionTitle('生活档案')}
      <dl><div><dt>${icon('Building2', 14)}工作 / 学习</dt><dd>${safe(placeName(resident.work) || '自由安排')}</dd></div>
      <div><dt>${icon('Heart', 14)}兴趣</dt><dd>${safe(resident.interests?.join('、') || '散步')}</dd></div>
      <div><dt>${icon('CarFront', 14)}出行</dt><dd>${resident.car ? '有私家车，也会步行或搭公交' : '步行和公交'}</dd></div>
      </dl>
      ${relationshipList(resident)}
    </section>
    <section class="panel-section">${sectionTitle('最近动态')}${renderEvents(recent, true)}</section>
  `
}

function renderSchoolCare(resident) {
  const children = resident.age < escortAge ? [resident] : resident.children.map(id => town.resident(id))
    .filter(person => person?.age < escortAge || person?.schoolCare?.phase === 'school')
  const enrolled = children.filter(child => child.schoolCare || ['school', 'nursery'].includes(places[child.work]?.service))
  if (!enrolled.length) return ''
  return `<section class="panel-section resident-supply">
    ${sectionTitle('上学与接送')}
    ${enrolled.map(child => {
      const care = child.schoolCare
      const hours = schoolDay(child, state.time)
      const guardian = town.resident(care?.claim)
      const school = placeName(care?.phase === 'school' ? care.school : child.work)
      const arrivedHome = care?.homeAt >= care?.pickup?.time
      const status = care?.phase === 'school' ? '由校方照护' : care?.phase === 'walking' ? `${guardian?.name ?? '监护人'}陪同途中`
        : care?.phase === 'stranded' ? '等待监护人接回' : guardian ? `${guardian.name}已安排接送`
          : arrivedHome && care.homeAt >= Math.floor(state.time / DAY_MINUTES) * DAY_MINUTES ? '已接回家中'
            : hours && state.time < hours.lastAdmission ? '等待今日接送' : hours ? '今日在家' : '今日休息'
      const pickup = care?.pickup
      return `<p><strong>${safe(child.name)}</strong> · ${safe(school || '家庭照护')} · ${safe(status)}</p>
        ${hours ? `<p>入校 ${formatClock(hours.admission)}–${formatClock(hours.lastAdmission)} · ${formatClock(hours.release)} 起可接回</p>` : ''}
        ${care?.drop ? `<p>最近送达 ${formatClock(care.drop.time)} · ${safe(care.drop.name)}送到，${safe(care.drop.staffName ?? town.resident(care.drop.staffId)?.name ?? '校方')}接收</p>` : ''}
        ${pickup ? `<p>最近接走 ${formatClock(pickup.time)} · ${safe(pickup.name)}${arrivedHome ? ` · ${formatClock(care.homeAt)} 到家` : ''}</p>` : ''}
        ${care?.summary ? `<p>长期推演最近出勤 ${Math.round(care.summary.minutes)} 分钟 · ${safe(care.summary.name)}负责接送</p>` : ''}
        ${care?.note && care.note.includes('返回家中') ? `<p>${safe(care.note)}</p>` : ''}
        ${packedAmount(child, state.time) > 0.04 ? '<p>带了从家中食材备好的便当。</p>' : ''}`
    }).join('')}
  </section>`
}

function renderProvisions(resident) {
  const owner = pantryOwner(resident, id => town.resident(id))
  const { provisions } = resident
  const purchase = resident.provisions.lastPurchase
  const stocked = owner.provisions.lastRestock
  const meal = provisions.lastMeal
  const groceries = bagAmount(resident, state.time)
  const retail = Object.entries(provisions.householdPurchases ?? {})
  const lastBill = resident.provisions.lastHomeBill
  const car = resident.electricCar
  const nuisance = nuisanceAt(state, resident.home)
  return `<section class="panel-section resident-supply">
    ${sectionTitle('饮食与供给', `<span class="section-meta">饮食均衡度 ${Math.round(provisions.dietScore * 100)}</span>`)}
    ${renderConnections(resident.home)}
    <p>家中食材 ${pantryAmount(owner, state.time).toFixed(1)} 份 · 家中储水 ${owner.provisions.homeWater.toFixed(2)} · 随身水 ${provisions.water.toFixed(2)} · 口渴 ${Math.round(provisions.thirst)}%</p>
    ${groceries > 0.01 ? `<p>随身携带 ${groceries.toFixed(1)} 份食材，待带回家中。</p>` : ''}
    ${purchase ? `<p>最近在${safe(placeName(purchase.place))}购买 ${purchase.quantity.toFixed(1)} 份 · ${formatClock(purchase.time)}${purchase.checkId ? ' · 查验 ' + safe(purchase.checkId) : ''}</p>` : ''}
    ${stocked ? `<p>最近入库 ${safe(stocked.buyer)}带回 ${stocked.quantity.toFixed(1)} 份 · ${formatClock(stocked.time)}</p>` : ''}
    ${meal ? `<p>上一餐 ${meal.mealType === 'homeCooked' ? '在家做饭 · ' : meal.mealType === 'homeFresh' ? '在家吃即食食物 · ' : meal.mealType === 'packedLunch' ? '家里带的便当 · ' : ''}${safe(meal.goods.map(id => foodTypes[id].name).join('、'))} · ${safe(placeName(meal.place))}</p>` : ''}
    <div class="supply-ingredients">${Object.entries(householdGoods).map(([id, spec]) =>
      `<span>${safe(spec.label)} <b>${Math.floor((provisions[id] ?? 0) * 100)}%</b></span>`).join('')}</div>
    ${retail.map(([id, entry]) => `<p>最近${goods[id].name} · ${safe(placeName(entry.place))} · ${entry.residentId && entry.residentId !== resident.id ? `${safe(entry.name)} 代购 ` : ''}实付 ${entry.paid.toFixed(2)} 镇币</p>`).join('')}
    ${lastBill ? `<p>最近居住与水电实付 ${lastBill.paid.toFixed(2)} 镇币</p>` : ''}
    ${nuisance?.source && nuisance.value > 0.12 ? `<p>住处受${safe(placeName(nuisance.source))}的噪声或扬尘影响 · 模拟扰民指数 ${Math.round(nuisance.value * 100)}</p>` : ''}
    ${resident.car && car ? `<p>私家车电量 ${car.charge.toFixed(2)} kWh · 车况 ${Math.round(car.condition * 100)}%</p>` : ''}
  </section>`
}

function renderCareRecord(resident) {
  const medical = resident.medical
  const last = medical?.last
  const escort = medical?.lastEscort
  const guardian = resident.healthTrip?.guardian && town.resident(resident.healthTrip.guardian)
  const order = medical?.order?.expires > state.time ? medical.order : null
  if (!last && !order && !escort && !guardian) return ''
  return `<section class="panel-section resident-supply">${sectionTitle('就医记录')}
    ${last ? `<p>${safe(placeName(last.place))} · ${safe(medicalPrograms[last.program]?.name)} · ${safe(last.name)}接诊${last.guardianName ? ` · ${safe(last.guardianName)}陪同` : ''}</p>` : ''}
    ${guardian ? `<p>${safe(guardian.name)}正在陪同前往${safe(placeName(resident.healthTrip.site))}或办理交接。</p>` : ''}
    ${escort ? `<p>${safe(escort.guardianName)} · ${safe(escort.reason)}${escort.summarized ? ' · 按日结算' : ''}</p>` : ''}
    ${order ? `<p>待办理 ${safe(medicalPrograms[order.program]?.name)} · ${safe(order.reason)}。</p>` : ''}</section>`
}

function renderConnections(id) {
  return `<div class="utility-connection">${[['water', 'Droplets', '水'], ['power', 'Zap', '电']].map(([kind, glyph, name]) => {
    const status = utilityStatus(state, kind, id)
    return `<span class="utility-${status}">${icon(glyph, 13)}${name} · ${utilityStateLabel[status]}</span>`
  }).join('')}</div>`
}

function relationshipList(resident) {
  const contacts = Object.entries(resident.relationships || {})
    .filter(([id]) => town.resident(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  if (!contacts.length) return ''
  return `<div class="contacts"><h4>常来往的居民</h4><div>${contacts.map(([id]) => {
    const contact = town.resident(id)
    return `<button type="button" data-action="resident" data-value="${safe(id)}">${portrait(contact, true)}${safe(contact.name)}</button>`
  }).join('')}</div></div>`
}

function renderTree(resident) {
  return decisionPanel(resident, ui)
}

function renderRoster(search) {
  const query = search.trim().toLowerCase()
  const matches = state.residents.filter((resident) => (
    (!ui.rosterScope || ui.rosterScope.includes(resident.id)) &&
    (!ui.rosterDistrict || places[resident.home].district === ui.rosterDistrict) &&
    [resident.name, resident.role, ...resident.interests, placeName(resident.work), resident.mood.label]
      .some((value) => String(value).toLowerCase().includes(query))
  ))
  if (!matches.length) return empty('没有找到符合条件的居民。')
  const pages = Math.ceil(matches.length / 26)
  const page = Math.min(ui.rosterPage, pages - 1)
  const pager = pages > 1 ? `<div class="roster-pager">
    <button type="button" data-action="roster-page" data-value="${page - 1}" aria-label="上一页" ${page === 0 ? 'disabled' : ''}>${icon('ChevronLeft', 16)}</button>
    <span>${page + 1}／${pages}</span>
    <button type="button" data-action="roster-page" data-value="${page + 1}" aria-label="下一页" ${page >= pages - 1 ? 'disabled' : ''}>${icon('ChevronRight', 16)}</button></div>` : ''
  return `<div class="roster-count"><span>${matches.length} 位居民</span>${pager}</div>${matches.slice(page * 26, (page + 1) * 26).map((resident) => `
    <button type="button" class="roster-row ${resident.id === state.selectedId ? 'is-selected' : ''}" data-action="resident" data-value="${safe(resident.id)}">
      ${portrait(resident, true)}<span class="roster-identity"><strong>${safe(resident.name)}</strong><small>${resident.age} 岁 · ${safe(resident.role)} · ${safe(resident.mood.label)}</small></span>${icon('ChevronRight', 17)}
    </button>`).join('')}`
}
function renderEventPanel() {
  const filters = [['all', '全部'], ['people', '居民'], ['chat', '对话'], ['town', '城镇'], ['traffic', '出行']]
  const eventMatch = {
    people: (event) => Boolean(event.residentIds?.length) && !['traffic', 'transport', 'travel', 'transit', 'bus'].includes(event.kind),
    chat: (event) => Boolean(event.lines?.length),
    town: () => true,
    traffic: (event) => ['traffic', 'transport', 'travel', 'transit', 'bus'].includes(event.kind),
  }
  const incident = ui.incidentId && [...state.urban.incidents, ...state.urban.archive].find(item => item.id === ui.incidentId)
  let events
  if (ui.eventFilter === 'chat') {
    const seen = new Set()
    events = [...state.events, ...state.chronicle].filter(event => {
      if (!eventMatch.chat(event) || (ui.incidentId && event.incidentId !== ui.incidentId) || seen.has(event.conversationId)) return false
      seen.add(event.conversationId)
      return true
    }).sort((a, b) => b.time - a.time)
  } else {
    events = ui.eventFilter === 'all' ? state.events : (ui.eventFilter === 'town' ? state.chronicle : state.events).filter(eventMatch[ui.eventFilter])
  }
  const visibleEvents = events.slice(0, ui.eventFilter === 'chat' ? 80 : 45)
  return `
    <button class="publish-button" type="button" data-action="composer" aria-expanded="${ui.eventComposer}">${icon(ui.eventComposer ? 'X' : 'CirclePlus', 18)}${ui.eventComposer ? '关闭活动选项' : '发布镇上活动'}</button>
    ${ui.eventComposer ? `<div class="event-composer">${eventChoices.map((choice) => `
      <button type="button" data-action="publish" data-value="${choice.kind}">
        <span class="event-icon tone-${choice.tone}">${icon(choice.icon, 17)}</span><span><strong>${choice.label}</strong><small>${choice.text}</small></span>${icon('Plus', 16)}
      </button>`).join('')}</div>` : ''}
    <div class="filter-row" aria-label="事件筛选">${filters.map(([key, name]) => `<button type="button" data-action="event-filter" data-value="${key}" aria-pressed="${ui.eventFilter === key}">${name}</button>`).join('')}</div>
    ${incident ? sectionTitle(safe(incident.title), '<span class="section-meta">相关对话</span>') : ''}
    ${renderEvents(visibleEvents)}
  `
}
function renderConversation(conversation) {
  const day = Math.floor(conversation.startTime / 1440) + 1
  return `<div class="conversation-meta">${icon('MapPin', 14)}<strong>${safe(placeName(conversation.location) || '松风镇')}</strong><span>第 ${day} 天 · ${formatClock(conversation.startTime)}</span></div>
    ${conversation.incidentTitle ? `<div class="conversation-meta incident-context">${icon('TriangleAlert', 14)}<strong>${safe(conversation.incidentTitle)}</strong></div>` : ''}
    <div class="conversation-lines">${conversation.lines.map((line) => {
      const resident = town.resident(line.residentId)
      const name = resident?.name ?? line.speakerName ?? state.deathReports.find(report => report.id === line.residentId)?.name ?? '已故居民'
      return `<article class="conversation-line">
        ${resident ? `<button type="button" data-action="resident" data-value="${safe(resident.id)}">${portrait(resident, true)}<strong>${safe(name)}</strong></button>` : `<strong>${safe(name)}</strong>`}
        <p>${safe(line.text)}</p>
      </article>`
    }).join('')}</div>`
}
function renderPlace(place) {
  const details = placeDetails[place.id] ?? facility[place.type] ?? { icon: 'Building2', tone: 'grass', description: '这里是居民的住处，也是家庭的照护与休息空间。' }
  const asset = state.urban.assets[place.id]
  const project = state.urban.projects.find(item => item.place === place.id) ?? asset.initialBuild
  const building = project?.status === 'building'
  const projectLabel = building ? projectStatus(state, project).label : ''
  const present = state.residents.filter((resident) => resident.location === place.id && !(resident.destination && modeInfo[resident.mode]))
  const coming = state.residents.filter((resident) => resident.destination === place.id && modeInfo[resident.mode])
  const service = state.services?.[place.id]
  return `
    <div class="place-hero tone-${details.tone}"><span>${icon(details.icon, 33)}</span><strong>${safe(place.name)}</strong><p>${building ? safe(project.reason) : details.description}</p></div>
    <div class="place-status"><strong>${districts[place.district].name}</strong><span>${building
      ? `${projectLabel} · ${(project.progress * 100).toFixed(1)}%`
      : asset.active
      ? (place.beds ? `${state.residents.filter(person => person.home === place.id).length}／${asset.capacity} 人居住` : `设施等级 ${asset.level}`)
      : '预留用地'}</span></div>
    ${renderConnections(place.id)}
    ${waterPoints.includes(place.id) ? '<p class="network-note">公共取水点</p>' : ''}
    ${service && asset.active ? renderService(place, service) : ''}
    ${views.facilityMaintenance(place, project)}
    ${views.utilityPlant(place, ui.layers)}
    ${views.facilityInventory(place)}
    ${project ? views.projectDetails(project) : ''}
    ${sectionTitle('当前在场', `<span class="section-meta">${present.length} 位居民</span>`)}
    ${renderPlaceVisitors(present)}
    ${sectionTitle('正在前往', `<span class="section-meta">${coming.length} 位居民</span>`)}
    ${renderPlaceVisitors(coming)}
  `
}
function renderService(place, service) {
  const capacity = state.urban.assets[place.id].capacity
  const stocks = Object.entries(resources).filter(([id, resource]) => resource.source === place.id && !['food', 'power', 'water'].includes(id))
  const produce = state.urban.food.sites[place.id] ? Object.entries(foodStockAt(state, place.id)).filter(([id, units]) => foodSupplies[id] && units > 0.01) : []
  const running = place.production && state.urban.assets[place.id].condition < 35
  const label = service.open ? service.staff ? running ? '设备降载运行' : '有人在岗' : '开放 · 等待到岗' : '暂停服务'
  return `<div class="service-block">
    ${sectionTitle('设施运营', `<span class="section-meta">${label} · ${formatClock(place.hours[0] * 60)}–${place.hours[1] === 24 ? '24:00' : formatClock(place.hours[1] * 60)}</span>`)}
    <div class="service-stats"><div><strong>${service.staff}</strong><span>在岗人员</span></div><div><strong>${capacity || place.jobs}</strong><span>${capacity ? '服务容量参考' : '提供岗位'}</span></div></div>
    ${stocks.length ? `<div class="project-phases">${stocks.map(([id, resource]) => `<div class="project-phase"><strong>${safe(resource.name)}库存</strong><span>${Math.floor(state.urban.economy.stock[id])} ${safe(resource.unit)}</span></div>`).join('')}</div>` : ''}
    ${produce.length ? `<div class="supply-ingredients">${produce.map(([id, units]) => `<span>${safe(foodSupplies[id].name)} <b>${units.toFixed(1)} 份</b></span>`).join('')}</div>` : ''}
  </div>`
}
function renderPlaceVisitors(residents) {
  if (!residents.length) return empty('暂时没有居民。')
  return `<div class="place-visitors">${residents.slice(0, 18).map((resident) => `<button type="button" data-action="resident" data-value="${safe(resident.id)}">
    ${portrait(resident, true)}<span><strong>${safe(resident.name)}</strong><small>${safe(residentActivity(resident))}</small></span>${icon('ChevronRight', 17)}
  </button>`).join('')}</div>`
}
function renderStop(stop) {
  const buses = state.vehicles?.filter((vehicle) => vehicle.kind === 'bus') ?? []
  const wantedTime = state.time + (busRoute.nextAt(stop.id, state.busClock) - state.busClock) / state.busRate
  const lines = busRoute.lines.filter(line => line.stops.includes(stop))
  const servedStops = [...new Set(lines.flatMap(line => line.stops))]
  const present = buses.find(bus => bus.stopId === stop.id)
  const notice = !busRoute.available(new Set(state.urban.blocked)) ? '沿线道路封闭，班车暂缓'
    : state.busRate <= 0.1 ? '车辆待补能' : present ? '公交正在站内' : `下一班约 ${formatClock(wantedTime)} 到站`
  return `
    <div class="place-hero tone-blue"><span>${icon('Bus', 33)}</span><strong>${safe(stop.name)}</strong><p>${lines.map(line => safe(line.name)).join(' · ')} · ${notice}</p></div>
    ${sectionTitle('同线站点')}
    <div class="stop-list">${servedStops.map((item) => `<button type="button" class="${item.id === stop.id ? 'is-current-stop' : ''}" data-action="stop" data-value="${safe(item.id)}"><i></i><strong>${safe(item.name)}</strong>${buses.some(bus => bus.stopId === item.id) ? '<small>公交在站</small>' : ''}</button>`).join('')}</div>
  `
}

function setPanelContent(title, contents, force = false) {
  if (panelTitleMarkup !== title) {
    panelTitleMarkup = title
    panelHeader.innerHTML = title
  }
  if (!force && panelContentMarkup === contents) return
  const scroll = force ? 0 : panelContent.scrollTop
  const action = panelContent.contains(document.activeElement) ? document.activeElement.dataset.action : ''
  const value = action ? document.activeElement.dataset.value : ''
  panelContentMarkup = contents
  panelContent.innerHTML = contents
  panelContent.scrollTop = scroll
  if (action && !force) {
    $$('[data-action]', panelContent).find((element) => element.dataset.action === action && element.dataset.value === value)?.focus({ preventScroll: true })
  }
}
function renderPanel(force = false) {
  if (ui.conversation) {
    const label = ui.tab === 'events' ? '返回事件日志' : '关闭对话'
    const back = actionButton('conversation-back', 'ArrowLeft', label)
    setPanelContent(header('居民对话', 'MessageCircle', back), renderConversation(ui.conversation), force)
    return
  }
  if (ui.tab === 'residents') {
    if (!force && $('.roster-search') && rosterPopulation === state.residents.length) return
    rosterPopulation = state.residents.length
    rosterMarkup = renderRoster(ui.search)
    const title = ui.rosterScope || ui.rosterDistrict
      ? header(districts[ui.rosterDistrict]?.name || '附近居民', 'Users', '<button class="show-all-button" type="button" data-action="tab" data-value="residents">查看全部</button>')
      : header('居民档案', 'Users', `<span class="section-meta">${state.residents.length} 人</span>`)
    setPanelContent(title, `
      <label class="roster-search">${icon('Search', 17)}<input type="search" placeholder="搜索姓名、职业或情绪" aria-label="搜索居民" value="${safe(ui.search)}"></label>
      <select class="roster-district" aria-label="按街区筛选居民">
        <option value="">所有街区</option>${Object.values(districts).map(district => `<option value="${district.id}" ${district.id === ui.rosterDistrict ? 'selected' : ''}>${district.name}</option>`).join('')}
      </select>
      <div class="resident-list">${rosterMarkup}</div>`, force)
    return
  }
  if (ui.tab === 'city') {
    const details = ui.cityTab === 'facilities' && ui.facilityId ? renderPlace(places[ui.facilityId]) : ''
    setPanelContent(header('城市运行', 'Building2'), views.city(ui, details), force)
    return
  }
  if (ui.tab === 'population') {
    const report = state.deathReports.find(item => item.id === ui.deathId)
    if (report) setPanelContent(header('居民死亡报告', 'FileText', actionButton('death-back', 'ArrowLeft', '返回死亡报告')), views.death(report), force)
    else setPanelContent(header('人口报告', 'FileText', '<span class="section-meta" data-save-status>本机存档</span>'), views.population(ui.populationTab), force)
    return
  }
  if (ui.tab === 'events') {
    setPanelContent(header('事件日志', 'List', '<span class="live-small"><i></i>实时</span>'), renderEventPanel(), force)
    return
  }
  const back = actionButton('back', 'ArrowLeft', '返回居民观察')
  if (ui.stop) {
    const stop = stopList.find((entry) => entry.id === ui.stop)
    if (stop) {
      setPanelContent(header('公交站', 'Bus', back), renderStop(stop), force)
      return
    }
  }
  if (ui.place && places[ui.place]) {
    setPanelContent(header('设施信息', 'Building2', back), renderPlace(places[ui.place]), force)
    return
  }
  const resident = selectedResident()
  if (!resident) {
    setPanelContent(header('居民观察', 'Users'), empty('此时镇上没有常住居民。'), force)
    return
  }
  const panels = {
    tree: ['决策树', 'Sparkles', renderTree],
    relations: ['关系图谱', 'Network', views.relations],
    life: ['人生记录', 'Clock3', views.life],
  }
  const detail = panels[ui.panel]
  if (detail) setPanelContent(header(detail[0], detail[1], back), detail[2](resident), force)
  else setPanelContent(header('居民观察', 'Users', actionButton('tab', 'List', '打开居民列表', 'data-value="residents"')), renderOverview(resident), force)
}

function changeTab(tab, rosterScope = null, rosterDistrict = '') {
  ui.tab = tab
  ui.conversation = null
  ui.incidentId = null
  ui.rosterScope = rosterScope
  ui.rosterDistrict = rosterDistrict
  ui.rosterPage = 0
  ui.deathId = null
  if (tab === 'residents') ui.search = ''
  ui.place = null
  ui.stop = null
  ui.panel = 'overview'
  $$('.main-nav button').forEach((button) => {
    const active = button.dataset.value === tab
    button.classList.toggle('is-active', active)
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  renderPanel(true)
}
function selectResident(id, focus = false) {
  if (!town.resident(id)) return
  if (state.followingId && state.followingId !== id) stopFollowing()
  town.command('select', id)
  ui.decisionTab = 'round'
  ui.decisionOption = null
  ui.decisionContext = false
  scene?.selectResident(id)
  if (focus) scene?.focusResident(id)
  changeTab('map')
}
function selectPlace(id) {
  if (!places[id]) return
  changeTab('map')
  ui.place = id
  renderPanel(true)
  revealOnMobile($('.inspector'))
}
function selectStop(id) {
  if (!stopList.some((stop) => stop.id === id)) return
  changeTab('map')
  ui.stop = id
  renderPanel(true)
  revealOnMobile($('.inspector'))
}
function selectDistrict(id) {
  if (!districts[id]) return
  stopFollowing()
  ui.selectedDistrict = id
  ui.cityTab = 'systems'
  ui.systemsTab = 'layout'
  setMapLayer('land-use', true)
  scene?.focusDistrict(id)
  changeTab('city')
}
function selectConversation(id) {
  const active = state.conversations?.find((conversation) => conversation.id === id)
  const logged = state.events.find((event) => event.conversationId === id)
    ?? state.chronicle.find((event) => event.conversationId === id)
  if (!active && !logged?.lines?.length) return
  ui.conversation = active ?? {
    startTime: logged.time,
    location: logged.location,
    lines: logged.lines,
    incidentTitle: logged.incidentTitle,
  }
  renderPanel(true)
  revealOnMobile($('.inspector'))
}
function revealOnMobile(element) {
  if (isNarrow.matches) element.scrollIntoView({ block: 'start' })
}
function stopFollowing() {
  if (!state.followingId) return
  town.command('follow', null)
  scene?.setFollow(null)
}
function skipPhase() {
  const minute = state.time % 1440
  if (minute < 1080) return { target: 1110, label: '快进到黄昏' }
  if (minute < 1200) return { target: 1215, label: '快进到夜晚' }
  return { target: 1440 + 480, label: '快进到次日清晨' }
}
let toastTimer
function toast(message) {
  const element = $('.toast')
  clearTimeout(toastTimer)
  element.textContent = message
  element.hidden = false
  toastTimer = setTimeout(() => { element.hidden = true }, 3200)
}

let savedKey = ''
let savePending = false
async function persist() {
  if (savePending || state.era) return
  const key = `${state.time}:${state.urban.nextId}:${state.events[0]?.id}:${state.paused}:${state.speed}`
  if (savedKey === key) return
  savePending = true
  try {
    if (await saveTown(town.snapshot())) savedKey = key
    else if ($('[data-save-status]')) $('[data-save-status]').textContent = '存档不可用'
  } finally {
    savePending = false
  }
}

function finishEra() {
  if (!state.era) return
  town.command('era-end')
  renderClock()
  renderPanel(true)
  persist()
}

function advanceCalendar(days) {
  if (!town.command('era-begin', days)) return
  stopFollowing()
  renderClock()
  renderPanel()
  const batch = () => {
    if (!state.era) return
    town.command('era-step', 40)
    if (state.era.done >= state.era.total) finishEra()
    else requestAnimationFrame(batch)
  }
  requestAnimationFrame(batch)
}

function setRoster() {
  const list = $('.resident-list')
  if (!list) return
  const matches = renderRoster(ui.search)
  if (matches === rosterMarkup) return
  rosterMarkup = matches
  list.innerHTML = matches
}

app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]')
  if (ui.layerMenu && !event.target.closest('.map-tools')) {
    closeLayers()
  }
  if (!button) return
  const { action, value } = button.dataset
  switch (action) {
    case 'tab':
      if (button.tagName === 'A') event.preventDefault()
      changeTab(value)
      revealOnMobile(value === 'map' ? stage : $('.inspector'))
      break
    case 'resident': selectResident(value, true); break
    case 'relation-resident':
      selectResident(value, true)
      ui.panel = 'relations'
      renderPanel(true)
      break
    case 'district': selectDistrict(value); break
    case 'marker': {
      const marker = mapMarkers.get(value)
      if (marker?.members.length > 1) changeTab('residents', marker.members)
      else selectResident(value)
      revealOnMobile($('.inspector'))
      break
    }
    case 'roster-page':
      ui.rosterPage = Math.max(0, Number(value))
      setRoster()
      break
    case 'place': selectPlace(value); break
    case 'stop': selectStop(value); break
    case 'locate-place':
      stopFollowing()
      scene?.focusPlace(value)
      selectPlace(value)
      break
    case 'locate-incident': {
      const incident = state.urban.incidents.find(item => item.id === value)
      if (!incident) break
      stopFollowing()
      scene?.focusPoint(incident.x, incident.z, 3.15)
      if (ui.tab !== 'city') changeTab('city')
      ui.cityTab = 'alerts'
      renderPanel()
      if (!button.closest('.incident-labels')) revealOnMobile(stage)
      break
    }
    case 'city-tab': ui.cityTab = value; ui.facilityId = null; renderPanel(true); break
    case 'systems-tab': ui.systemsTab = value; renderPanel(true); break
    case 'focus-area': selectDistrict(value); revealOnMobile(stage); break
    case 'district-residents': changeTab('residents', null, value); revealOnMobile($('.inspector')); break
    case 'land-layer': setMapLayer('land-use', !ui.layers['land-use']); break
    case 'clear-district':
      ui.selectedDistrict = null
      scene?.selectDistrict(null)
      scene?.resetView()
      renderPanel(true)
      break
    case 'grid-drill': {
      const incident = town.command('incident', { type: 'power', edge: value, drill: true })
      setMapLayer('power-network', true)
      if (incident) {
        toast(incident.title)
        renderClock()
        renderPanel()
      }
      break
    }
    case 'inspect-facility':
      if (!places[value]) break
      if (ui.tab !== 'city') changeTab('city')
      ui.cityTab = 'facilities'
      ui.facilityId = value
      renderPanel(true)
      revealOnMobile($('.inspector'))
      break
    case 'facility-back': ui.facilityId = null; renderPanel(true); break
    case 'governance-tab': ui.governanceTab = value; renderPanel(true); break
    case 'supply-tab': ui.supplyTab = value; renderPanel(true); break
    case 'utility-layer': {
      const key = value + '-network'
      setMapLayer(key, !ui.layers[key])
      renderPanel()
      break
    }
    case 'population-tab': ui.populationTab = value; ui.deathId = null; renderPanel(true); break
    case 'death':
      if (ui.tab !== 'population') changeTab('population')
      ui.populationTab = 'deaths'
      ui.deathId = value
      renderPanel(true)
      revealOnMobile($('.inspector'))
      break
    case 'death-back': ui.deathId = null; renderPanel(true); break
    case 'era': advanceCalendar(Number(value)); break
    case 'era-cancel': finishEra(); break
    case 'drill': ui.drill = !ui.drill; renderPanel(); break
    case 'drill-kind': {
      const outcome = value === 'storm' ? town.command('weather', value)
        : town.command('incident', { type: value, drill: true, district: ui.drillDistrict })
      if (!outcome) toast('已有同类事件处置中。')
      if (outcome && value !== 'storm') {
        stopFollowing()
        scene?.focusPoint(outcome.x, outcome.z, 3.15)
        if (value !== 'traffic') setMapLayer((value === 'pipe' ? 'water' : 'power') + '-network', true)
      }
      ui.drill = false
      renderClock()
      renderPanel()
      break
    }
    case 'incident-conversations':
      changeTab('events')
      ui.eventFilter = 'chat'
      ui.incidentId = value
      renderPanel(true)
      revealOnMobile($('.inspector'))
      break
    case 'conversation': selectConversation(value); break
    case 'conversation-back': ui.conversation = null; renderPanel(true); break
    case 'back': changeTab('map'); break
    case 'current': changeTab('map'); revealOnMobile($('.inspector')); break
    case 'panel': ui.panel = value; renderPanel(true); break
    case 'decision-tab': ui.decisionTab = value; ui.decisionOption = null; renderPanel(true); break
    case 'decision-option': ui.decisionOption = ui.decisionOption === value ? null : value; renderPanel(); break
    case 'decision-context': ui.decisionContext = !ui.decisionContext; renderPanel(); break
    case 'decision-dialogue': selectConversation(value); break
    case 'pause': town.command('pause', !state.paused); renderClock(); break
    case 'speed': town.command('speed', Number(value)); renderClock(); break
    case 'skip-time': {
      const minutes = state.time % 1440
      town.command('advance', skipPhase().target - minutes)
      renderClock()
      renderPanel()
      break
    }
    case 'follow': {
      const resident = selectedResident()
      if (!resident) break
      if (state.followingId === resident.id) stopFollowing()
      else {
        town.command('follow', resident.id)
        scene?.setFollow(resident.id)
        revealOnMobile(stage)
      }
      renderPanel()
      break
    }
    case 'reset-view':
      stopFollowing()
      ui.selectedDistrict = null
      scene?.selectDistrict(null)
      scene?.resetView()
      renderPanel()
      break
    case 'zoom-in': scene?.zoomBy(1.2); break
    case 'zoom-out': scene?.zoomBy(1 / 1.2); break
    case 'layers':
      ui.layerMenu = !ui.layerMenu
      $('#layer-menu').hidden = !ui.layerMenu
      button.setAttribute('aria-expanded', String(ui.layerMenu))
      break
    case 'composer': ui.eventComposer = !ui.eventComposer; renderPanel(); break
    case 'event-filter': ui.eventFilter = value; ui.incidentId = null; renderPanel(); break
    case 'publish': {
      const eventChoice = eventChoices.find((choice) => choice.kind === value)
      if (!eventChoice) break
      if (state.communityEvents.some((event) => event.kind === value && event.label === eventChoice.label)) {
        toast('这项活动正在进行。')
        break
      }
      const published = town.command('event', { kind: value, placeId: eventChoice.place, label: eventChoice.label })
      if (!published) break
      ui.eventComposer = false
      ui.eventFilter = 'all'
      ui.incidentId = null
      toast(`已发布「${eventChoice.label}」`)
      renderPanel()
      break
    }
  }
})

function closeLayers() {
  ui.layerMenu = false
  $('#layer-menu').hidden = true
  $('[data-action="layers"]').setAttribute('aria-expanded', 'false')
}

function setMapLayer(layer, enabled) {
  ui.layers[layer] = enabled
  const input = `[data-layer="${layer}"]`
  if ($(input)) $(input).checked = enabled
  if (layer === 'land-use') $('[data-action="land-layer"]').setAttribute('aria-pressed', String(enabled))
  if (layer !== 'labels' && layer !== 'stops') scene?.setLayer(layer, enabled)
  updateLabels()
}

app.addEventListener('change', (event) => {
  if (event.target.matches('[data-quality-item]')) {
    ui.qualityItem = event.target.value
    renderPanel(true)
    return
  }
  if (event.target.matches('.facility-district, .facility-kind')) {
    if (event.target.matches('.facility-district')) ui.facilityDistrict = event.target.value
    else ui.facilityKind = event.target.value
    renderPanel(true)
    return
  }
  if (event.target.matches('.roster-district')) {
    ui.rosterDistrict = event.target.value
    ui.rosterPage = 0
    renderPanel(true)
    return
  }
  if (event.target.matches('.drill-district select')) {
    ui.drillDistrict = event.target.value
    return
  }
  const layer = event.target.dataset.layer
  if (!layer) return
  setMapLayer(layer, event.target.checked)
})
app.addEventListener('input', (event) => {
  if (event.target.type !== 'search') return
  ui.search = event.target.value
  ui.rosterPage = 0
  setRoster()
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.layerMenu) {
    closeLayers()
    $('[data-action="layers"]').focus()
  }
})

let previousClock = ''
function renderClock() {
  const minutes = Math.floor(state.time) % 1440
  const key = `${Math.floor(state.time)}:${state.paused}:${state.speed}:${Boolean(state.era)}:${state.urban.weather.kind}`
  if (key === previousClock) return
  previousClock = key
  const phase = timePhase(minutes)
  clockUI.textContent = formatClock(state.time)
  dayUI.textContent = calendarAt(state.time).label
  phaseUI.textContent = phase.name
  phaseIcon.className = `sun-disc phase-${phase.className}`
  if (phaseIcon.dataset.icon !== phase.icon) {
    phaseIcon.dataset.icon = phase.icon
    phaseIcon.innerHTML = icon(phase.icon, 25)
  }
  track.style.setProperty('--progress', `${minutes / 1440 * 100}%`)
  track.setAttribute('aria-valuenow', String(minutes))
  track.setAttribute('aria-valuetext', formatClock(state.time))
  statusUI.textContent = state.era ? '长期推演中' : state.paused ? '模拟已暂停' : '模拟运行中'
  statusUI.closest('.status-pill').classList.toggle('is-paused', state.paused)
  const pause = $('[data-action="pause"]')
  const pauseLabel = state.paused ? '继续模拟' : '暂停模拟'
  if (pause.title !== pauseLabel) {
    pause.innerHTML = icon(state.paused ? 'Play' : 'Pause', 17)
    pause.setAttribute('aria-label', pauseLabel)
    pause.title = pauseLabel
  }
  const skip = $('[data-action="skip-time"]')
  pause.disabled = Boolean(state.era)
  skip.disabled = Boolean(state.era)
  const skipLabel = skipPhase().label
  skip.setAttribute('aria-label', skipLabel)
  skip.title = skipLabel
  $$('[data-action="speed"]').forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.value) === state.speed)))
  stage.classList.toggle('night-map', phase.className === 'night')
  stage.classList.toggle('evening-map', phase.className === 'sunset')
  stage.dataset.weather = state.urban.weather.kind
}

let previousPin = ''
let sampledResidents = []
let resampleAt = 0

function refreshMapSummary() {
  districtBreakdown = town.population().byDistrict
  const count = state.residents.length
  $('b', populationButton).textContent = count
  populationButton.setAttribute('aria-label', `查看全部 ${count} 位居民`)
  const weather = state.urban.weather
  const issues = state.urban.incidents.length
  const key = `${weather.kind}:${issues}`
  if (weatherButton.dataset.status !== key) {
    weatherButton.dataset.status = key
    weatherButton.innerHTML = `<span>${icon(weatherIcons[weather.kind], 16)}</span><strong>${weather.name}</strong>
      ${issues ? `<small>${issues} 件处置中</small>` : ''}`
    weatherButton.classList.toggle('weather-alert', weather.severity >= 0.65)
  }
  for (const [index, label] of districtLabels.entries()) {
    const district = districtBreakdown[index]
    const hectares = agriculturalHectares[label.dataset.value]
    const countText = hectares ? `${hectares.toFixed(1)} 公顷农用地` : district.beds ? `${district.count} 人` : `${district.positions} 岗位`
    if ($('small', label).textContent !== countText) $('small', label).textContent = countText
  }
}

function positionIncidentLabels(width, height) {
  const active = new Set()
  for (const incident of state.urban.incidents) {
    active.add(incident.id)
    let pin = incidentPins.get(incident.id)
    if (!pin) {
      pin = document.createElement('button')
      pin.type = 'button'
      pin.className = 'map-incident'
      pin.dataset.action = 'locate-incident'
      pin.dataset.value = incident.id
      pin.title = incident.title
      pin.innerHTML = `${icon(incident.type === 'pipe' ? 'Droplets' : incident.type === 'power' ? 'Zap' : 'TriangleAlert', 15)}<span>${incident.type === 'pipe' ? '管线抢修' : incident.type === 'power' ? '电网抢修' : '交通事故'}</span>`
      incidentLabels.append(pin)
      incidentPins.set(incident.id, pin)
    }
    const point = scene.project(incident.x, incident.z, 4)
    pin.hidden = !point.visible || point.x < 35 || point.x > width - 35 || point.y < 54 || point.y > height - 92
    if (!pin.hidden) pin.style.transform = `translate3d(${Math.round(point.x)}px,${Math.round(point.y)}px,0) translate(-50%,-100%)`
  }
  for (const [id, pin] of incidentPins) {
    if (active.has(id)) continue
    pin.remove()
    incidentPins.delete(id)
  }
}

function updateLabels() {
  if (!scene) return
  const width = stage.clientWidth
  const height = stage.clientHeight
  const zoom = scene.getZoom()
  const anchors = new Map()
  const resident = selectedResident()
  if (ui.layers.residents) {
    const checked = performance.now()
    if (checked >= resampleAt) {
      resampleAt = checked + 230
      sampledResidents = zoom < 1.58 ? [] : state.residents
        .map(person => [person.id, scene.projectResident(person.id)])
        .filter(([, point]) => point?.visible && !point.resting)
        .map(([id, point]) => [id, Math.hypot(point.x - width * 0.5, point.y - height * 0.48)])
        .sort((a, b) => a[1] - b[1]).slice(0, width > 700 ? 28 : 17).map(([id]) => id)
    }
    const ids = new Set([resident?.id, ...sampledResidents, ...state.conversations.flatMap(conversation => conversation.residentIds)])
    for (const id of ids) if (id) anchors.set(id, scene.projectResident(id))
  }
  const speaking = updateSpeech(anchors, width, height)
  const used = []
  function placeLabel(element, point, padding = 70, mayShift = false) {
    if (!point || point.visible === false || point.x < padding || point.x > width - padding) {
      element.hidden = true
      return
    }
    const horizontalClearance = width < 600 ? 65 : 86
    const verticalClearance = width < 600 ? 27 : 30
    const offsets = mayShift ? [0, -verticalClearance, verticalClearance] : [0]
    const offset = offsets.find((dy) => {
      const y = point.y + dy
      return y >= (width < 600 ? 60 : 82) && y <= height - (width < 600 ? 102 : 120)
        && !used.some((other) => Math.abs(point.x - other.x) < horizontalClearance && Math.abs(y - other.y) < verticalClearance)
    })
    if (offset === undefined) {
      element.hidden = true
      return
    }
    const y = point.y + offset
    used.push({ x: point.x, y })
    element.hidden = false
    element.style.transform = `translate3d(${Math.round(point.x)}px,${Math.round(y)}px,0) translate(-50%,-100%)`
  }
  if (ui.layers.residents && resident && !speaking.has(resident.id) && (!ui.layers['land-use'] || zoom >= 1.34)) {
    const tag = `${resident.id}:${Boolean(state.followingId)}`
    if (tag !== previousPin) {
      previousPin = tag
      mapResident.innerHTML = `${portrait(resident, true)}<strong>${safe(resident.name)}</strong><i></i>`
      mapResident.setAttribute('aria-label', `观察${resident.name}`)
    }
    placeLabel(mapResident, anchors.get(resident.id), 53)
  } else mapResident.hidden = true
  labels.forEach((element) => {
    const id = element.dataset.value
    const isStop = element.dataset.action === 'stop'
    const item = isStop ? stopList.find((stop) => stop.id === id) : places[id]
    const active = isStop ? ui.layers.stops : ui.layers.labels && (zoom >= 1.47 || !ui.layers['land-use'] && markedPlaces.indexOf(id) < 16)
    if (!active || !item) {
      element.hidden = true
      return
    }
    element.classList.toggle('is-poi-selected', (isStop ? ui.stop : ui.place) === id)
    placeLabel(element, scene.project(item.x, item.z, isStop ? 3.2 : (placeDetails[id] ?? facility[item.type]).lift), width < 600 ? 37 : 65, !isStop)
  })
  const districtPins = []
  const primary = ['grainbelt', 'rangeland', 'westborough', 'northborough', 'eastborough', 'southborough', 'greenbelt', 'estuarypark', 'center']
  const orderedLabels = districtLabels.slice().sort((a, b) => {
    const priority = label => label.dataset.value === ui.selectedDistrict ? -1 : primary.includes(label.dataset.value) ? primary.indexOf(label.dataset.value) : 20
    return priority(a) - priority(b)
  })
  for (const label of orderedLabels) {
    const district = districts[label.dataset.value]
    const point = scene.project(district.x, district.z, 12)
    const offscreen = !point.visible || point.x < 51 || point.x > width - 51 || point.y < 68 || point.y > height - 110
    const selected = ui.selectedDistrict === district.id
    const collision = districtPins.some(pin => Math.abs(pin.x - point.x) < (width < 600 ? 92 : 126) && Math.abs(pin.y - point.y) < 40)
    label.hidden = !ui.layers['land-use'] || zoom > 2.8 && !selected || offscreen || collision
    label.classList.toggle('is-district-selected', selected)
    if (!label.hidden) {
      districtPins.push(point)
      label.style.transform = `translate3d(${Math.round(point.x)}px,${Math.round(point.y)}px,0) translate(-50%,-50%)`
    }
  }
  for (const { label, area, x, z } of landLabels) {
    const show = ui.layers['land-use'] && ui.selectedDistrict === places[area.site].district
      && (area.use !== 'reserved' || !state.urban.assets[area.site].active)
    if (show) placeLabel(label, scene.project(x, z, 3), 45, true)
    else label.hidden = true
  }
  positionIncidentLabels(width, height)
  if (!mapResident.hidden) speaking.add(resident.id)
  updateResidentMarkers(width, height, used, anchors, speaking, new Set(sampledResidents))
}

function markerFor(resident) {
  if (mapMarkers.has(resident.id)) return mapMarkers.get(resident.id)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'resident-marker'
  button.dataset.action = 'marker'
  button.dataset.value = resident.id
  button.innerHTML = `${portrait(resident, true)}<b hidden></b>`
  $('.map-labels').prepend(button)
  const marker = { button, count: $(':scope > b', button), id: resident.id, members: [] }
  mapMarkers.set(resident.id, marker)
  return marker
}

function updateResidentMarkers(width, height, labelPositions, anchors, coveredResidents, sampled) {
  const groups = new Map()
  const occupied = []
  for (const [id, anchor] of anchors) {
    if (!sampled.has(id) || coveredResidents.has(id) || !anchor?.visible) continue
    const point = { x: anchor.x, y: anchor.y - 10 }
    if (point.x < 15 || point.x > width - 15 || point.y < 44 || point.y > height - 96) continue
    const resident = town.resident(id)
    if (!resident) continue
    const nearby = occupied.find((group) => Math.hypot(group.point.x - point.x, group.point.y - point.y) < 23)
    if (nearby) nearby.members.push(resident)
    else {
      const group = { point, members: [resident] }
      groups.set(id, group)
      occupied.push(group)
      markerFor(resident)
    }
  }
  for (const marker of mapMarkers.values()) {
    const group = groups.get(marker.id)
    marker.button.hidden = !group
    if (!group) {
      if (!sampled.has(marker.id)) {
        marker.button.remove()
        mapMarkers.delete(marker.id)
      }
      continue
    }

    const { point, members } = group
    const covered = labelPositions.some((label) => Math.abs(point.x - label.x) < 37 && point.y >= label.y - 32 && point.y <= label.y + 4)
    const x = covered ? Math.min(width - 14, point.x + 24) : point.x
    marker.button.style.transform = `translate3d(${Math.round(x)}px,${Math.round(point.y)}px,0) translate(-50%,-50%)`
    const ids = members.map(({ id }) => id)
    if (ids.length === marker.members.length && ids.every((id, index) => id === marker.members[index])) continue
    marker.members = ids
    const names = members.map(({ name }) => name).join('、')
    const clustered = members.length > 1
    marker.button.title = names
    marker.button.setAttribute('aria-label', clustered ? `查看附近 ${members.length} 位居民：${names}` : `观察${names}`)
    marker.count.hidden = !clustered
    marker.count.textContent = clustered ? String(members.length) : ''
  }
}

function speechButton(conversationId) {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = 'speech-bubble'
  element.dataset.action = 'conversation'
  element.dataset.value = conversationId
  element.title = '点击查看完整对话'
  element.innerHTML = `<strong>${icon('MessageCircle', 13)}<span></span></strong><span class="speech-text"></span>`
  element.hidden = true
  speechLayer.append(element)
  const bubble = { element, name: $('strong span', element), text: $('.speech-text', element), line: null }
  speechBubbles.set(conversationId, bubble)
  return bubble
}

function placeSpeech(bubble, anchor, width, height, boxes) {
  const { element } = bubble
  const top = Math.round(anchor.y - bubble.height - 8)
  if (top < 10 || anchor.y > height - 94) return false
  const options = [anchor.x - bubble.width / 2, anchor.x - bubble.width + 28, anchor.x - 28]
  for (const option of options) {
    const left = Math.round(Math.max(8, Math.min(width - bubble.width - 8, option)))
    const right = left + bubble.width
    const bottom = top + bubble.height
    if (left < 156 && top < 87) continue
    if (right > width - 63 && top < 185) continue
    if (boxes.some((box) => left < box.right + 8 && right > box.left - 8 && top < box.bottom + 8 && bottom > box.top - 8)) continue
    element.style.transform = `translate3d(${left}px,${top}px,0)`
    const tail = Math.max(14, Math.min(bubble.width - 14, anchor.x - left))
    element.style.setProperty('--speech-tail', `${tail}px`)
    boxes.push({ left, right, top, bottom })
    return true
  }
  return false
}

function updateSpeech(anchors, width, height) {
  const present = new Set()
  const speaking = new Set()
  const boxes = []
  const limit = width < 560 ? 2 : scene.getZoom() < 1.55 ? 3 : 6
  const worksite = ui.place && state.urban.projects.some(project => project.place === ui.place && project.status === 'building')
  const showingNetwork = ui.layers['water-network'] || ui.layers['power-network']
  const conversations = anchors.size ? state.conversations.filter(item => item.incidentId
    || !showingNetwork && (!worksite || item.location === ui.place)) : []
  const priority = conversation => 2 * Number(Boolean(conversation.incidentId)) + Number(conversation.residentIds.includes(state.selectedId))
  conversations.sort((a, b) => priority(b) - priority(a))
  for (const conversation of conversations) {
    if (boxes.length >= limit) break
    const line = conversation.lines.find((entry) => entry.startTime <= state.time && state.time < entry.endTime)
    if (!line) continue
    const bubble = speechBubbles.get(conversation.id) ?? speechButton(conversation.id)
    bubble.element.classList.toggle('speech-incident', Boolean(conversation.incidentId))
    present.add(conversation.id)
    const anchor = anchors.get(line.residentId)
    const resident = town.resident(line.residentId)
    if (!anchor?.visible || !anchor.onFoot || !resident) {
      bubble.element.hidden = true
      continue
    }
    bubble.element.hidden = false
    if (bubble.line !== line || bubble.mapWidth !== width) {
      bubble.line = line
      bubble.mapWidth = width
      bubble.name.textContent = resident.name
      bubble.text.textContent = line.text
      bubble.width = bubble.element.offsetWidth
      bubble.height = bubble.element.offsetHeight
    }
    const placed = placeSpeech(bubble, anchor, width, height, boxes)
    bubble.element.hidden = !placed
    if (placed) conversation.residentIds.forEach((id) => speaking.add(id))
  }
  for (const [id, bubble] of speechBubbles) {
    if (!present.has(id)) {
      bubble.element.remove()
      speechBubbles.delete(id)
    }
  }
  return speaking
}

scene?.selectResident(state.selectedId)
renderClock()
refreshMapSummary()
renderPanel()
window.addEventListener('pagehide', persist)
document.addEventListener('visibilitychange', () => { if (document.hidden) persist() })
setInterval(persist, 8000)
let previousFrame = performance.now()
const start = previousFrame
let nextLabelFrame = start
let tick = 0
function frame(now) {
  const delta = Math.min(0.1, (now - previousFrame) / 1000)
  previousFrame = now
  town.step(delta)
  scene?.render(state, delta, (now - start) / 1000, town.frameProgress())
  if (now >= nextLabelFrame) {
    nextLabelFrame = now + 28
    updateLabels()
  }
  tick += delta
  if (tick > 0.35) {
    tick = 0
    renderClock()
    refreshMapSummary()
    renderPanel()
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
