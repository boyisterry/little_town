import { busRoute, districts, places, riverBridges, routeBetween } from './world-data.js'
import { agriculturalHectares, districtPlan, mapAreaKm2 } from './city-planning.js'
import { calendarAt, DAY_MINUTES, populationSources, RETIREMENT_AGE, YEAR_DAYS } from './demographic-rates.js'
import { projectStatus, tradeNames } from './project-work.js'
import { resources, securityCondition, sourceRequirements, utilityOutput } from './town-economy.js'
import { availableFoodAmount, foodAmount, foodDemand, foodProcessors, foodProducers, foodRetailers, foodStockAt, foodStorageCapacity, foodSupplies, foodSupplyAlert,
  foodTypes, foodVolume, foodWarehouses, foodWorksites, foodWorkStatus, produceMarkets, retailCatchment } from './food-chain.js'
import { generationConnection, networkDistricts, substations, utilityLineRate, utilityLines, utilityServiceArea, utilitySources, utilityStateLabel, utilityStatus, utilityUnits } from './utility-network.js'
import { constructionConnection, operational, planningBlock, planningDuty, repairSupply } from './town-systems.js'
import { civicLevyBrackets, taxRates, treasuryReport, workingCapitalPolicy } from './town-finance.js'
import { communicationOnline, factories, factoryBlockers, goods, goodsMarkets, householdGoods, industryStock, landfillCapacity, wastePoints } from './urban-industry.js'
import { heatCapacity, powerPlants, riverCapacity, siteBatteries, storageLimits } from './urban-utilities.js'
import { watershedCapacity } from './watershed.js'
import { healthSites, medicalPrograms, medicalWarehouse } from './care-data.js'
import { careBlockers } from './healthcare.js'
import { zoningCheck } from './town-land-use.js'
import { harborId, harborImports, outsideAccount } from './port-data.js'
import { harborClosure, harborSupply } from './harbor.js'
import { digitalLink, serverCapacity } from './digital-services.js'
import { inspectionStages } from './quality-control.js'
import { adultPathNames, developmentLabels, developmentProfile, developmentTraits } from './resident-development.js'
import { laborRules, marketPostings, qualificationNames } from './career-market.js'
import { minimumHomeCondition } from './population-policy.js'
import { nurserySites } from './family-care.js'
import { conceptionAgeLimit, conceptionMinAge, fertilityReference } from './fertility.js'

export const weatherIcons = { clear: 'Sun', clouds: 'Cloud', rain: 'CloudRain', storm: 'CloudLightning', heat: 'Sun', snow: 'Snowflake' }
const roleLabels = { child: '学龄前', student: '在学', worker: '雇员', owner: '经营者', adult: '待业或其他', retired: '退休' }
export const moodTone = { 平静: 'grass', 愉快: 'amber', 孤独: 'blue', 焦虑: 'rose', 警觉: 'rose', 担忧: 'amber', 低落: 'violet', 悲伤: 'violet' }
const relationTone = { 伴侣: 'rose', 父母: 'violet', 子女: 'violet', 手足: 'violet', 家人: 'violet', 监护人: 'violet', 被照护人: 'violet', 朋友: 'grass', 同学: 'blue', 同事: 'blue', 邻居: 'amber' }
const number = new Intl.NumberFormat('zh-CN')
const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const currency = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const amount = value => currency.format(value ?? 0)
const rateLabel = (kind, perMinute) => `${decimal.format(perMinute * 60 * utilityUnits[kind].quantity)} ${utilityUnits[kind].rate}`
const storedLabel = (kind, units) => `${decimal.format(units * utilityUnits[kind].quantity)} ${utilityUnits[kind].storage}`
const facilityGroups = [
  { id: 'utility', name: '水务、能源与通信', glyph: 'Zap', tone: 'blue', includes: place => ['water', 'energy', 'telecom'].includes(place.service) },
  { id: 'health', name: '医疗与照护', glyph: 'Heart', tone: 'rose', includes: place => ['health', 'care', 'nursery', 'diagnostics', 'pharmacy'].includes(place.service) },
  { id: 'education', name: '教育与文化', glyph: 'GraduationCap', tone: 'blue', includes: place => ['school', 'library'].includes(place.service) },
  { id: 'food', name: '商业与餐饮', glyph: 'Utensils', tone: 'amber', includes: place => ['market', 'meal'].includes(place.service) },
  { id: 'industry', name: '生产与工程', glyph: 'Hammer', tone: 'amber', includes: place => ['industry', 'technology', 'repair', 'food', 'forestry', 'mining'].includes(place.service) },
  { id: 'transport', name: '交通、物流与环卫', glyph: 'Bus', tone: 'amber', includes: place => ['logistics', 'transport', 'sanitation'].includes(place.service) },
  { id: 'government', name: '政务与应急', glyph: 'Landmark', tone: 'violet', includes: place => ['civic', 'order', 'rescue'].includes(place.service) },
  { id: 'park', name: '公园与广场', glyph: 'Trees', tone: 'grass', includes: place => place.service === 'park' },
  { id: 'housing', name: '住宅社区', glyph: 'Building2', tone: 'grass', includes: place => place.beds > 0 },
]
const facilities = Object.values(places)
  .map(place => ({ place, group: facilityGroups.find(item => item.includes(place)) }))
  .sort((a, b) => facilityGroups.indexOf(a.group) - facilityGroups.indexOf(b.group))
const compactDate = (time) => {
  const { year, day } = calendarAt(time)
  return '第 ' + year + ' 年 · 第 ' + day + ' 日'
}

export function createTownPanels({ state, town, icon, safe, portrait, placeName, formatClock, empty }) {
  const heading = (title, extra = '') => `<header class="section-heading"><h3>${title}</h3>${extra}</header>`
  const stat = (value, label) => `<div class="civic-stat"><strong>${typeof value === 'number' ? number.format(value) : safe(value)}</strong><span>${label}</span></div>`
  const tag = (label, tone) => `<span class="urban-tag tone-${tone}">${label}</span>`
  const percent = (value) => Math.round(value * 100)
  const bar = (value) => `<div class="urban-meter" aria-hidden="true"><i style="width:${Math.min(100, value)}%"></i></div>`
  const labelFor = (id) => districts[id]?.name ?? ''
  const linkFacility = (id, label = places[id].name, glyph = 'ChevronRight') =>
    `<button type="button" class="text-button" data-action="inspect-facility" data-value="${id}">${safe(label)}${icon(glyph, 13)}</button>`
  const mapLayer = (kind, layers, label = '在地图显示') =>
    `<button class="text-button utility-toggle" type="button" data-action="utility-layer" data-value="${kind}" aria-pressed="${layers[kind + '-network']}">${icon('Layers3', 13)}${layers[kind + '-network'] ? '隐藏图层' : label}</button>`
  const residentLink = ({ residentId, name }) => town.resident(residentId)
    ? `<button class="text-button" type="button" data-action="resident" data-value="${safe(residentId)}">${safe(name)}</button>` : safe(name)
  const paneTabs = (items, current, action) => `<div class="civic-tabs${action === 'city-tab' ? ' city-tabs' : ''}">${items.map(([id, label]) =>
    `<button type="button" data-action="${action}" data-value="${id}" aria-pressed="${current === id}">${label}</button>`).join('')}</div>`

  function regionRows(report, showBeds = true) {
    return `<div class="district-list">${report.byDistrict.map(district => `<button data-action="district" data-value="${district.id}" type="button">
      <i style="--district:${district.color}"></i><strong>${safe(district.name)}</strong>
      <span>${district.count} 人${showBeds ? ` · ${district.beds} 位` : ''}</span>${icon('ChevronRight', 15)}
    </button>`).join('')}</div>`
  }

  function projectCard(project) {
    const ongoing = project.status === 'building'
    const status = projectStatus(state, project)
    const progress = (project.progress * 100).toFixed(project.progress < 0.10 && project.progress > 0 ? 1 : 0)
    return `<article class="city-item project-item">
      <div class="city-item-title"><span class="city-item-icon tone-${ongoing ? 'amber' : 'grass'}">${icon(ongoing ? 'Hammer' : 'Building2', 17)}</span>
        <div><strong>${safe(project.title)}</strong><small>${safe(labelFor(project.district))} · ${compactDate(project.start)}</small></div>
        ${tag(status.label, !ongoing || status.working.length ? 'grass' : 'amber')}</div>
      ${ongoing ? bar(percent(project.progress)) : ''}
      ${ongoing ? `<p class="project-summary">${safe(status.phase?.name)} · ${progress}% · ${status.working.length} 人在场施工
        ${status.incoming.length ? ` · ${status.incoming.length} 人在途` : ''}</p>` : ''}
      <p>${safe(project.reason)}</p>
      ${project.planning ? `<p class="project-proof">${safe(project.planning.survey.name)}勘查 · ${safe(project.planning.approval.name)}审议</p>` : ''}
      <button class="text-button" type="button" data-action="locate-place" data-value="${safe(project.place)}">${icon('MapPin', 13)}在地图查看</button>
    </article>`
  }

  function projectDetails(project) {
    const { phase, working, incoming, label } = projectStatus(state, project)
    const roles = working.map(person => `<button class="text-button" type="button" data-action="resident" data-value="${safe(person.id)}">${safe(person.name)} · ${safe(person.role)}</button>`)
    const milestones = project.work.stages.map(item => {
      const done = item.labor >= item.goal - 0.00001
      return `<div class="project-phase"><span>${safe(item.name)}<small>${safe(tradeNames[item.trade])}</small></span>
        ${tag(done ? '已完成' : item === phase ? label : '待开始', done ? 'grass' : item === phase ? 'amber' : 'blue')}</div>`
    }).join('')
    const materials = phase ? Object.entries(phase.materials).map(([id, units]) => {
      const resource = resources[id]
      const received = phase.received[id] ?? 0
      const canSupply = Math.floor(state.urban.economy.stock[id])
      const delivery = incoming.find(item => item.task.material === id && item.task.cargo)
      const waiting = delivery ? `${delivery.task.cargo} 批在途` : received >= units ? '材料齐备'
        : phase.ordered[id] ? canSupply > 0 ? '待提货' : '待本地生产' : '待采购员下单'
      return `<div class="project-material"><div><strong>${safe(resource.name)}</strong><span>${received}／${units} 批已送达</span></div>
        ${bar((received / units) * 100)}<small>${safe(places[resource.source].name)} · ${safe(waiting)}</small></div>`
    }).join('') : ''
    const receipts = project.work.receipts.slice(0, 5).map(entry => `<div class="project-phase">
      <span>${safe(entry.name)} ${entry.type === 'order' ? '下单' : '送达'} ${entry.units} 批${safe(resources[entry.material].name)}
      <small>${safe(places[entry.source].name)} · ${compactDate(entry.time)}${entry.summarized ? ' · 按日结算' : ''}</small></span></div>`).join('')
    const crew = Object.values(project.work.contributors)
    const worked = crew.reduce((sum, item) => sum + item.minutes, 0)
    const summarized = crew.reduce((sum, item) => sum + item.summarized, 0)
    return `<section class="project-site">
      ${!project.ownerId ? heading('立项与拨款', `<span class="section-meta">拨款 ${amount(project.funds)} · 托管 ${amount(project.escrow)}</span>`)
        + (project.planning ? '<div class="project-phases">' + planningProof(project.planning.survey, '勘查提交')
          + planningProof(project.planning.approval, '审议拨款') + '</div>'
          : '<p class="project-proof">既有立项</p>') : ''}
      ${heading('施工工序', tag(label, working.length || project.status === 'complete' ? 'grass' : 'amber'))}
      <div class="project-phases">${milestones}</div>
      ${phase ? `<div class="project-crew">
        <div><strong>${working.length}／${phase.slots}</strong> 人在场出工</div>
        ${roles.length ? roles.join('') : '<small>当前没有工人在场出工。</small>'}
        ${incoming.length ? incoming.map(({ person, task }) => `<small>${safe(person.name)} · ${task.cargo ? '运往工地' : task.projectType === 'build' ? '前往工地' : '前往供应点'}${task.material ? ' · ' + safe(resources[task.material].name) : ''}</small>`).join('') : ''}
      </div>` : ''}
      ${materials ? heading('本工序用料') + '<div class="project-materials">' + materials + '</div>' : ''}
      ${receipts ? heading('采购与签收') + '<div class="project-phases">' + receipts + '</div>' : ''}
      ${worked || summarized || project.work.carriedEffort ? `<p class="project-proof">${crew.length} 位居民有出工记录 · 现场 ${number.format(Math.floor(worked))} 人分钟${summarized ? ' · 推演 ' + number.format(Math.floor(summarized)) + ' 人分钟' : ''}${project.work.carriedEffort ? ' · 含旧存档累计进度' : ''}</p>` : ''}
      ${crew.length ? `<p class="project-proof">出工工种 ${[...new Set(crew.map(item => safe(item.role)))].join('、')}</p>` : ''}
    </section>`
  }

  function economyPanel() {
    const economy = state.urban.economy
    const day = calendarAt(state.time).dayIndex
    const stocks = Object.entries(resources).filter(([id]) => !['food', 'power', 'water'].includes(id)).map(([id, resource]) => {
      const latest = economy.lastProduction[id]
      const low = economy.stock[id] < (resource.minimum ?? 3)
      const { inputs, blocked } = sourceRequirements(state, id)
      const supplies = blocked.length ? '待供应 ' + blocked.map(item => resources[item].name).join('、')
        : inputs.length ? '投入 ' + inputs.map(item => resources[item].name).join('、') : ''
      return `<article class="city-item economy-item">
        <div class="economy-item-title"><strong>${safe(resource.name)}</strong><b>${number.format(Math.floor(economy.stock[id]))} ${safe(resource.unit)}</b>${tag(low ? '库存偏低' : '有库存', low ? 'amber' : 'grass')}</div>
        ${bar(economy.stock[id] / resource.capacity * 100)}
        <button type="button" class="text-button" data-action="locate-place" data-value="${resource.source}">${icon('MapPin', 13)}${safe(places[resource.source].name)}</button>
        ${latest ? `<small>${latest.day === day ? '今日本地入库 ' + number.format(Math.floor(latest.amount)) : '最近生产'} · ${safe(latest.name)}</small>` : '<small>开局储备</small>'}
        ${supplies ? `<small>${safe(supplies)}</small>` : ''}
      </article>`
    }).join('')
    const security = Object.values(districts).map(district => {
      const last = economy.security[district.id].last
      return `<div class="project-phase"><strong>${safe(district.name)}</strong><span>${last ? safe(last.name) + ' · ' + formatClock(last.time) : '等待巡查'}</span>
        ${tag(securityCondition(state, district.id) >= 1 ? '近期巡查' : '待巡', securityCondition(state, district.id) >= 1 ? 'grass' : 'amber')}</div>`
    }).join('')
    const justice = state.urban.justice
    const cases = justice.cases.slice(0, 8)
    return heading('本地生产与库存') + stocks + heading('街区巡查') + '<div class="project-phases">' + security + '</div>'
      + heading('治安案件', `<span class="section-meta">累计登记 ${justice.opened} 起 · 已处理 ${justice.resolved} 起</span>`)
      + (cases.length ? `<ol class="life-list">${cases.map(item => `<li><div>
        <strong>${safe(labelFor(item.district))} · 财物损失</strong><small>${compactDate(item.time)}</small>
        </div><p>${item.status === 'open' ? '等待当班巡查员核查' : `${safe(item.officerName)}已处理 · 实际返还 ${amount(item.returned)} 镇币 · 罚款 ${amount(item.fine)} 镇币`}</p></li>`).join('')}</ol>`
        : empty('暂无治安案件记录。'))
  }

  function foodPanel() {
    const { food, assets } = state.urban
    const coverage = retailCatchment(state, (from, to) => routeBetween(from, to).distance, id => operational(state, id))
    const current = Object.entries(food.claims).map(([id, claim]) => ({ person: town.resident(id), claim }))
      .filter(item => item.person).map(({ person, claim }) =>
        `<div class="supply-entry"><button class="text-button" data-action="resident" data-value="${person.id}" type="button">${safe(person.name)}</button>
        <span>${safe(places[claim.from].name)} → ${safe(places[claim.to].name)}</span>
        ${tag(claim.cargo ? '已装车' : '前往装货点', claim.cargo ? 'grass' : 'blue')}</div>`).join('')
    const receipts = food.receipts.slice(0, 8).map(entry => `<div class="supply-entry"><strong>${safe(entry.name)}送达 ${Math.round(entry.units)} 份</strong>
      <span>${linkFacility(entry.from)} → ${linkFacility(entry.to)}</span><small>${compactDate(entry.time)} · ${foodGoods(entry.goods)}${entry.prepared > 0 ? ` · 其中密封即食 ${decimal.format(entry.prepared)} 份` : ''}${foodProducers[entry.from] && places[entry.to].service === 'market' ? ' · 产地直供' : ''}${entry.summarized ? ' · 按日结算' : ''}</small></div>`).join('')
    const stores = foodRetailers.filter(place => assets[place.id].active)
    const last = food.lastDay
    return `<div class="civic-stats supply-stats">${stat(Math.round(foodDemand(state)), '每日用餐需求')}${stat(food.lastDay ? Math.round(food.lastDay.meals) : '—', '最近一日实吃份数')}${stat(coverage, '短程步行可采购')}</div>
      ${foodSupplyAlert(state) ? `<p class="network-note">供餐不足，已提高紧缺菜场和产地直供运单的调度优先级。</p>` : ''}
      ${heading('买菜、在家做饭和外出用餐')}
      <div class="civic-stats">${stat(last?.marketBaskets == null ? '—' : Math.round(last.marketBaskets), '最近一日菜场采购')}
        ${stat(last?.homeCooked == null ? '—' : Math.round(last.homeCooked), '在家做饭份数')}
        ${stat(last?.packedLunch == null ? '—' : Math.round(last.packedLunch), '吃掉的便当份数')}
        ${stat(last?.dineOut == null ? '—' : Math.round(last.dineOut), '外出用餐份数')}</div>
      ${last?.prepared == null ? '' : `<p class="network-note">最近一日密封即食餐生产 ${decimal.format(last.prepared)} 份，居民吃了 ${decimal.format(last.preparedMeals)} 份。</p>`}
      <div class="supply-ledger">${produceMarkets.map(place => `<div class="system-row"><div>${linkFacility(place.id)}
        <small>居民付费买菜并带回家</small></div><b>${decimal.format(foodVolume(state, place.id))} 份<small>当下库存</small></b></div>`).join('')}</div>
      <p class="network-note">${Object.keys(foodProducers).length} 处产地 · ${Object.keys(foodTypes).length} 类食材 · ${foodWarehouses.length} 座冷链仓</p>
      ${last ? `<p class="network-note">最近一日：流通环节过期 ${decimal.format(last.spoilage)} 份${last.householdSpoilage == null ? ''
        : ` · 家庭过期 ${decimal.format(last.householdSpoilage)} 份 · 家庭其余报废 ${decimal.format(last.householdDiscarded)} 份`}</p>` : ''}
      ${heading('产地与加工')}${[...Object.keys(foodProducers), ...foodProcessors].map(id => foodSite(id)).join('')}
      ${heading('冷链仓储')}${foodWarehouses.map(id => foodSite(id)).join('')}
      ${current || receipts ? heading('正在配送与到货') + '<p class="network-note">门店货款不足时可先代销，实际卖出后再给供货方和配送方分账。</p><div class="supply-ledger">' + current + receipts + '</div>' : ''}
      ${heading('菜场、食杂店和餐饮库存')}${stores.map(place => foodSite(place.id)).join('')}`
  }

  const foodGoods = stock => Object.entries(stock ?? {}).filter(([item, units]) => foodSupplies[item] && units >= 0.03)
    .map(([item, units]) => `${foodSupplies[item].name} ${decimal.format(units)}`).join(' · ')

  function foodSite(id, standalone = false) {
    const place = places[id]
    const site = state.urban.food.sites[id]
    if (!site) return ''
    const filled = foodVolume(state, id)
    const amounts = Object.entries(foodStockAt(state, id)).filter(([item, units]) => foodSupplies[item] && units >= 0.02)
    const ready = availableFoodAmount(site.batches, state.time, true, 'sealed')
    const workforce = state.services[id]?.staff ?? 0
    const work = foodWorksites.includes(id)
    const { needs, output } = work ? foodWorkStatus(state, id) : { needs: [], output: [] }
    const receipt = site.lastShipment
    const assigned = place.agriculture ? state.residents.filter(person => person.work === id && ['worker', 'owner'].includes(person.kind)).length : 0
    const status = !operational(state, id) ? '暂停开放' : work && !workforce ? '待上工' : needs.length ? '缺少投入' : work ? `${workforce} 人在岗` : filled < 1 ? '缺货' : '有库存'
    return `<article class="city-item food-site"><div class="economy-item-title"><strong>${standalone ? '食品库存' : linkFacility(id)}</strong>
      <b>${decimal.format(filled)}／${foodStorageCapacity(id, state).toFixed(0)} 份</b>${tag(status, needs.length ? 'amber' : 'grass')}</div>
      ${place.agriculture ? `<p>${decimal.format(place.landHectares)} 公顷 · 排岗 ${assigned}/${place.jobs} 人</p>
        <p>日最高产量 ${number.format(foodProducers[id].dailyYield)} 份，实际产量受班次、季节、天气和投入品限制。</p>` : ''}
      ${work ? `<p>产出 ${output.map(item => foodSupplies[item].name).join('、')}${needs.length ? ' · 待补 ' + safe(needs.join('、')) : ''}</p>` : ''}
      ${bar(filled / foodStorageCapacity(id, state) * 100)}
      ${amounts.length ? `<div class="supply-ingredients">${amounts.map(([item, units]) => `<span>${safe(foodSupplies[item].name)} <b>${decimal.format(units)}</b></span>`).join('')}</div>` : '<p>当前无库存</p>'}
      ${ready >= 0.02 ? `<p>其中密封即食餐 ${decimal.format(ready)} 份，可直接食用。</p>` : ''}
      ${site.last ? `<small>最近生产 ${residentLink(site.last)} · ${foodGoods(site.last.types)} · ${compactDate(site.last.time)} ${formatClock(site.last.time)}</small>` : ''}
      ${receipt ? `<p>最近发运至 ${linkFacility(receipt.to)} · ${foodGoods(receipt.goods)} · ${number.format(receipt.meters)} 米 · ${residentLink({ residentId: receipt.driverId, name: receipt.name })}承运</p>` : ''}
      ${site.lost ? `<p>累计损耗 ${decimal.format(site.lost)} 份</p>` : ''}</article>`
  }

  function careSite(id, standalone = false) {
    const spec = healthSites[id]
    if (!spec) return ''
    const asset = state.urban.assets[id]
    const clinic = state.urban.healthcare.facilities[id]
    const work = Object.keys(state.urban.industry.stock[id] ?? {}).filter(item => ['medkits', 'medicines', 'devices', 'parts'].includes(item))
    const blockers = [...new Set(spec.programs.flatMap(program => careBlockers(state, id, program)))].filter(Boolean)
    return `<article class="city-item medical-site"><div class="system-row"><div><strong>${standalone ? spec.name : linkFacility(id)}</strong>
      <small>${standalone ? '' : spec.name + ' · '}${asset.active ? (state.services[id]?.staff ?? 0) + ' 人在岗' : '预留门诊'}</small></div>
      ${asset.active ? `<b>${clinic.waiting} 人<small>正在等候</small></b>` : ''}</div>
      <p>${spec.programs.map(program => medicalPrograms[program].name).join('、')}</p>
      ${spec.beds ? `<p>住院床位 ${clinic.beds}／${spec.beds + (asset.level - 1) * 4}</p>` : ''}
      ${clinic.equipment != null ? `<p>在用器械状态 ${Math.round(clinic.equipment)}%${clinic.lastMaintenance
        ? ' · 最近维护 ' + residentLink(clinic.lastMaintenance) : ''}</p>` : ''}
      <div class="supply-ingredients">${work.map(item => `<span>${goods[item].name} <b>${decimal.format(industryStock(state, id, item))}</b></span>`).join('')}</div>
      ${asset.active && blockers.length ? `<p class="network-fault">${blockers.join('、')}</p>` : ''}
      ${clinic.lastCare ? `<p>最近接诊 ${residentLink(clinic.lastCare)} · ${medicalPrograms[clinic.lastCare.program].name}</p>` : ''}</article>`
  }

  function medicalPanel() {
    const { healthcare, industry } = state.urban
    const stock = ['medicines', 'medkits', 'devices', 'parts']
    const recent = healthcare.visits.slice(0, 7).map(item => `<div class="supply-entry"><strong>${safe(item.patient)} · ${medicalPrograms[item.program].name}</strong>
      <span>${linkFacility(item.place)} · ${residentLink(item)}</span><small>${compactDate(item.time)} · ${Math.round(item.minutes)} 分钟${item.guardianId ? ` · ${residentLink({ residentId: item.guardianId, name: item.guardianName })}陪诊` : ''}${item.next ? ' · 下一步 ' + medicalPrograms[item.next].name : ''}</small></div>`).join('')
    const receipts = industry.receipts.filter(entry => stock.includes(entry.item) && (entry.to === medicalWarehouse || healthSites[entry.to])).slice(0, 7)
      .map(entry => `<div class="supply-entry"><strong>${safe(entry.name)}签收 ${decimal.format(entry.amount)} ${goods[entry.item].unit}${goods[entry.item].name}</strong>
        <span>${linkFacility(entry.from)} → ${linkFacility(entry.to)}</span><small>${compactDate(entry.time)} · ${formatClock(entry.time)}</small></div>`).join('')
    return `<div class="civic-stats">${stat(healthcare.referrals, '转诊或检验单')}${stat(healthcare.tested, '检验报告')}${stat(healthcare.filled, '已发药处方')}${stat(healthcare.escortedVisits ?? 0, '监护人陪诊')}</div>
      ${heading('本地制造与补货')}
      <div class="supply-ledger">${['materials_plant', 'pharma_plant', 'medical_factory', 'device_plant'].map(id => {
        const recipe = factories[id]
        const blocked = factoryBlockers(state, id)
        return `<div class="system-row"><div>${linkFacility(id)}<small>投入 ${Object.keys(recipe.materials).map(item => goods[item].name).join('、')} · ${blocked.length ? '待补 ' + blocked.map(item => goods[item].name).join('、') : '可生产'}</small></div>
          <b>${decimal.format(industryStock(state, id, recipe.good))}<small>${goods[recipe.good].name}库存</small></b></div>`
      }).join('')}</div>
      <article class="city-item"><strong>${linkFacility(medicalWarehouse)}</strong><div class="supply-ingredients">
        ${stock.map(item => `<span>${goods[item].name} <b>${decimal.format(industryStock(state, medicalWarehouse, item))}</b></span>`).join('')}</div></article>
      ${receipts ? heading('配送签收') + '<div class="supply-ledger">' + receipts + '</div>' : ''}
      ${heading('各级医疗设施')}${Object.keys(healthSites).map(id => careSite(id)).join('')}
      ${recent ? heading('最近接诊与转诊') + '<div class="supply-ledger">' + recent + '</div>' : ''}`
  }

  function networksPanel(layers) {
    return ['water', 'power'].map(kind => {
      const districtsWithService = networkDistricts(state, kind)
      const faults = utilityLines[kind].filter(line => state.urban.network.lines[line.id]?.fault)
      const table = districtsWithService.map(row => `<div class="supply-coverage">
        <strong>${safe(districts[row.id].name)}</strong><small>接入 ${row.connected}／${row.total} 人${row.backup ? ' · ' + row.backup + ' 人用备用线' : ''}${row.sampled ? ` · 实供 ${row.received} 人 · 达标 ${row.fulfilled}／${row.sampled} 人` : ''}</small><b class="${row.affected || row.fulfilled < row.sampled ? 'is-disrupted' : ''}">尚可供给 ${row.served} 人</b>
      </div>`).join('')
      const trunk = utilityLines[kind].find(line => line.port === 'west' && line.tier === 'main')
      return `<section class="network-section">
        ${heading(kind === 'water' ? '供水管网' : '配电网络',
          `<button class="text-button utility-toggle" type="button" data-action="utility-layer" data-value="${kind}" aria-pressed="${layers[kind + '-network']}">${icon('Layers3', 13)}${layers[kind + '-network'] ? '隐藏图层' : '在地图显示'}</button>`)}
        <div class="network-source"><button type="button" class="text-button" data-action="inspect-facility" data-value="${utilitySources[kind]}">${icon(kind === 'water' ? 'Droplets' : 'Zap', 14)}${safe(places[utilitySources[kind]].name)}${icon('ChevronRight', 12)}</button>
          <span>源站余量 ${storedLabel(kind, state.urban.economy.stock[kind])}</span></div>
        <p class="network-note">总干线额定 ${rateLabel(kind, trunk.rate)} · 当前限额 ${rateLabel(kind, utilityLineRate(state, trunk))}</p>
        <p class="network-note">实供按最近一次住宅分配统计，达标门槛为基础用量的 75%。尚可供给由剩余库存和线路容量决定。</p>
        <div class="supply-ledger">${table}</div>
        ${faults.length ? `<p class="network-fault">${safe(faults.map(line => line.name + '故障').join('、'))}</p>` : '<p class="network-note">接入距离与线路容量共同限制供给。</p>'}
      </section>`
    }).join('')
  }

  function facilityDirectory(district, kind) {
    const matches = facilities.filter(({ place, group }) => (!district || place.district === district) && (!kind || group.id === kind))
    const option = (id, label, value) => `<option value="${id}" ${id === value ? 'selected' : ''}>${safe(label)}</option>`
    const cards = matches.map(({ place, group }) => {
      const asset = state.urban.assets[place.id]
      const project = state.urban.projects.find(item => item.place === place.id && item.status === 'building')
      const label = project ? asset.active ? '翻修中' : '施工中'
        : asset.active ? asset.condition < 45 ? '待检修' : operational(state, place.id) ? '开放' : '暂停服务' : '预留地'
      const cap = place.beds ? `${asset.capacity} 个居住名额` : asset.capacity ? `${asset.capacity} 人服务容量` : `${place.jobs} 个岗位`
      return `<button class="facility-item" type="button" data-action="inspect-facility" data-value="${place.id}" aria-label="查看${safe(place.name)}">
        <span class="city-item-icon tone-${group.tone}">${icon(group.glyph, 17)}</span>
        <span class="facility-name"><strong>${safe(place.name)}</strong><small>${safe(labelFor(place.district))} · ${safe(group.name)}</small>
          <small>${asset.active ? `状况 ${Math.round(asset.condition)}% · ` : ''}${safe(cap)}</small></span>
        <span class="facility-state">${tag(label, label === '开放' ? 'grass' : asset.active || project ? 'amber' : 'blue')}${icon('ChevronRight', 13)}</span>
      </button>`
    }).join('')
    return heading('设施目录', `<span class="section-meta">${matches.length} 处</span>`) + `
      <div class="facility-filters">
        <select class="facility-district" aria-label="按街区筛选设施">${option('', '所有街区', district)}
          ${Object.values(districts).map(item => option(item.id, item.name, district)).join('')}</select>
        <select class="facility-kind" aria-label="按类型筛选设施">${option('', '所有类型', kind)}
          ${facilityGroups.map(item => option(item.id, item.name, kind)).join('')}</select>
      </div>
      <div class="facility-list">${cards || empty('这个街区没有该类型的设施。')}</div>`
  }

  function facilityMaintenance(place, project) {
    const asset = state.urban.assets[place.id]
    if (!asset.active) return ''
    const upkeep = state.urban.economy.lastMaintenance[place.id]
    const isRepair = item => ['renovation', 'home-repair'].includes(item?.kind)
    const renovation = state.urban.projects.find(item => item.place === place.id && isRepair(item) && item.status === 'complete')
    const condition = Math.round(asset.condition)
    const stateTag = condition >= 70 ? tag('良好', 'grass') : condition >= 45 ? tag('老化', 'amber') : tag('待检修', 'rose')
    return `<section class="facility-section">
      ${heading('设施维护', stateTag)}
      <div class="facility-condition"><span>当前状况</span><strong>${condition}%</strong></div>
      ${bar(condition)}
      <div class="facility-notes">
        ${place.beds ? `<p>住房状况验收 · ${asset.condition >= minimumHomeCondition ? '合格' : '待修缮'}</p>` : ''}
        <p>${upkeep ? `最近检修 ${residentLink(upkeep)} · ${compactDate(upkeep.time)} ${formatClock(upkeep.time)}${upkeep.summarized ? ' · 按日结算' : ''}` : '暂无日常检修记录'}</p>
        ${renovation ? `<p>最近修缮验收 ${compactDate(renovation.completedAt)}</p>` : ''}
        ${project?.status === 'building' && isRepair(project) ? `<p>修缮工程 ${(project.progress * 100).toFixed(1)}%</p>` : ''}
      </div>
    </section>`
  }

  function utilityPlant(place, layers) {
    if (powerPlants[place.id]) {
      const output = utilityOutput(state, 'power', place.id)
      const spec = utilityLines.power.find(line => line.id === 'power-generator-' + place.id)
      const line = generationConnection(state, place.id)
      return `<section class="facility-section">
        ${heading('发电与送出', tag(line.fault ? '送出线路中断' : '送出线路接通', line.fault ? 'rose' : 'grass'))}
        <div class="civic-stats utility-capacity">
          ${stat(rateLabel('power', output.rated), '满员额定发电')}${stat(rateLabel('power', output.current), output.summarized ? '当日平均发电' : '上一分钟发电')}
          ${stat(rateLabel('power', utilityLineRate(state, spec)), '送出线路限额')}
        </div>
        ${linkFacility('battery_hub', '查看储能与配电')}
      </section>`
    }
    const kind = Object.keys(utilitySources).find(key => utilitySources[key] === place.id)
    if (!kind) return ''
    const isPower = kind === 'power'
    const output = utilityOutput(state, kind)
    const trunk = utilityLines[kind].find(line => line.port === 'west' && line.tier === 'main')
    const area = utilityServiceArea(state, kind)
    const rows = area.map(tap => {
      const tie = isPower ? utilityLines.power.find(line => line.id === 'power-tie-' + tap.port) : null
      const lines = [tap.upstream, tap.spec, tie].filter(Boolean).map(spec => {
        const line = state.urban.network.lines[spec.id]
        const last = line.lastRepair
        return `<div class="network-line">
          <strong>${safe(spec.name)}</strong><span>${line.fault ? '线路故障' : `状况 ${Math.round(line.condition)}%`}</span>
          <small>额定 ${rateLabel(kind, spec.rate)} · 当前限额 ${rateLabel(kind, utilityLineRate(state, spec))}</small>
          ${last ? `<small class="line-repair">最近抢修 ${safe(last.crew.map(person => person.name).join('、'))} · ${compactDate(last.time)} ${formatClock(last.time)}${last.parts ? ' · 使用' + safe(last.parts) : ''}</small>` : ''}
          ${last?.supplied ? `<small>领料 ${residentLink(last.supplied)} · ${linkFacility(last.supplied.source)} · ${decimal.format(last.supplied.units)} 批</small>` : ''}
        </div>`
      }).join('')
      return `<article class="city-item utility-branch">
        <strong>${safe(tap.name)}接入点</strong><small>${safe(labelFor(tap.district))} · ${tap.lots} 处已接入 · ${tap.served}／${tap.people} 人在供</small>
        <small>已接入最远用地 ${Math.round(tap.reach)} 米</small>
        ${lines}
      </article>`
    }).join('')
    return `<section class="facility-section">
      ${heading(isPower ? '供电能力' : '供水能力')}
      <div class="civic-stats utility-capacity">
        ${stat(isPower ? storedLabel(kind, resources.power.capacity) : rateLabel(kind, output.rated), isPower ? '电池容量' : '满员额定净化')}
        ${stat(isPower ? rateLabel(kind, storageLimits.discharge) : rateLabel(kind, output.current),
          isPower ? '电池放电限额' : output.summarized ? '当日平均产出' : '上一模拟分钟净化')}
        ${stat(storedLabel(kind, state.urban.economy.stock[kind]), isPower ? '现有储能' : '净水库存')}
        ${stat(rateLabel(kind, utilityLineRate(state, trunk)), '总干线当前限额')}
      </div>
    </section>
    <section class="facility-section">
      ${heading('供给范围与线路维护', mapLayer(kind, layers))}
      ${rows}
    </section>`
  }

  function facilityInventory(place) {
    const ledger = state.urban.industry.stock[place.id]
    const local = (state.urban.food.sites[place.id] ? foodSite(place.id, true) : '') + careSite(place.id, true)
      + (place.id === harborId ? harborPanel() : place.id === 'server_room' ? serverPanel()
        : substations[place.id] ? transformerPanel([place.id]) : '')
    if (!ledger || !Object.keys(ledger).length) return local
    const recipe = factories[place.id]
    return local + `<section class="facility-section">
      ${heading(recipe ? '生产与库存' : '本地仓存')}
      ${recipe ? `<p class="network-note">投入 ${(recipe.fiber ?? Object.keys(recipe.materials)).map(id => goods[id].name).join(recipe.fiber ? '或' : '、')}${recipe.compute ? '、机房计算工时' : ''}及水电，生产${goods[recipe.good].name}。</p>` : ''}
      <div class="supply-ingredients inventory-chips">${Object.entries(ledger).map(([id, quantity]) =>
        `<span>${goods[id].name} <b>${decimal.format(quantity)} ${goods[id].unit}</b></span>`).join('')}</div>
    </section>`
  }

  function districtDetails(id) {
    const zone = districts[id]
    const plan = districtPlan(state, id)
    const shortSites = plan.active.filter(place => !place.beds).slice(0, 9)
    const legends = { park: '公园', woodland: '林地', quarry: '采掘用地', reserved: '待规划',
      grain: '粮豆轮作', vegetable: '蔬菜种植', fruit: '果树种植', dairy: '牧草与奶牛', pork: '畜牧养殖', poultry: '家禽养殖' }
    return `<section class="district-plan-detail" style="--zone:${zone.color}">
      ${heading(zone.name, '<button type="button" class="text-button" data-action="clear-district">查看全市</button>')}
      <p class="city-context">${safe(zone.use)} · ${decimal.format(plan.area / 10000)} 公顷</p>
      <div class="civic-stats">${stat(plan.people, '常住居民')}${stat(plan.employees, '工作在本区')}${stat(plan.active.length, '已启用地块')}
        ${stat(plan.planned.length, '预留地块')}</div>
      <p class="district-flow">通勤入区 ${plan.inboundWorkers} 人 · 通勤出区 ${plan.outboundWorkers} 人${plan.people
        ? ` · 供水 ${plan.water}/${plan.people} 人 · 供电 ${plan.power}/${plan.people} 人` : ''}</p>
      ${plan.people ? `<button class="text-button" type="button" data-action="district-residents" data-value="${id}">${icon('Users', 14)}查看本区居民</button>` : ''}
      ${plan.open.length ? heading('区内用地') + `<div class="supply-ledger">${plan.open.map(area =>
        `<div class="supply-entry"><strong>${linkFacility(area.site, area.name)}</strong><span>${legends[area.use]} · ${decimal.format(area.hectares)} 公顷</span></div>`).join('')}</div>` : ''}
      ${shortSites.length ? heading('主要设施') + `<div class="district-facilities">${shortSites.map(place => linkFacility(place.id)).join('')}</div>` : ''}
      ${plan.cargo.length ? heading('近期跨区签收') + `<div class="supply-ledger">${plan.cargo.map(row => {
        const route = town.routeDistance(row.from, row.to, 'car')
        const item = row.item === 'food' ? '食材' : goods[row.item]?.name ?? row.item
        return `<div class="supply-entry"><strong>${safe(places[row.from].name)} → ${safe(places[row.to].name)}</strong>
          <span>${safe(item)} ${decimal.format(row.units)} · ${safe(row.name ?? '')}承运</span>
          <small>${Number.isFinite(route) ? `按当前路网 ${number.format(route)} 米` : '当前道路暂不可达'} · ${compactDate(row.time)}</small></div>`
      }).join('')}</div>` : ''}
    </section>`
  }

  function cityLayout(selectedDistrict) {
    const examples = [['plaza', 'factory', '在中央广场设厂'], ['workshop_east', 'factory', '河东建材厂'],
      ['wind_ridge', 'wind', '西岭风电场'], ['waterworks', 'water', '上游净水厂'], ['hydro_river', 'hydro', '松溪小水电站'],
      [harborId, 'port', '松溪河口港'], ['quarry_west', 'quarry', '石岭采石场'], ['wastewater_plant', 'sewage', '下游污水处理厂']]
    const affected = Object.entries(state.urban.landUse.readings).filter(([, row]) => row.source && row.value > 0.12)
      .sort(([, a], [, b]) => b.value - a.value).slice(0, 3)
    return `${selectedDistrict ? districtDetails(selectedDistrict) : ''}${heading('全市用地')}
      <div class="civic-stats">${stat(mapAreaKm2.toFixed(2), '平方公里')}${stat(Object.keys(districts).length, '功能分区')}${stat(Object.keys(places).length, '地块与设施')}</div>
      <div class="civic-stats">${stat(decimal.format(agriculturalHectares.grainbelt), '公顷连片种植')}${stat(decimal.format(agriculturalHectares.rangeland), '公顷连片养殖')}${stat(busRoute.stops.length, '公交站')}</div>
      <div class="city-zones">${Object.values(districts).map(district => `
        <button type="button" data-action="focus-area" data-value="${district.id}" aria-pressed="${selectedDistrict === district.id}">
          <i style="background:${district.color}"></i><span><strong>${district.name}</strong><small>${district.use}</small></span>${icon('MapPin', 15)}
        </button>`).join('')}</div>
      ${heading('生产设施选址校验')}
      <div class="supply-ledger">${examples.map(([id, kind, title]) => {
        const result = zoningCheck(state, id, kind)
        return `<div class="supply-entry"><strong>${linkFacility(id, title)}</strong>
          <span>距最近敏感用地 ${number.format(Math.round(result.distance))} 米 · 模拟缓冲带 ${result.radius} 米</span>
          ${tag(result.allowed ? '符合选址条件' : '不予立项', result.allowed ? 'grass' : 'rose')}${result.reasons.length ? `<small>${safe(result.reasons.join('、'))}</small>` : ''}</div>`
      }).join('')}</div>
      ${heading('居民扰民意见')}
      ${state.urban.landUse.petitions.length ? '<div class="supply-ledger">' + state.urban.landUse.petitions.slice(0, 6).map(item =>
        `<div class="supply-entry"><strong>${linkFacility(item.place)}</strong><span>${safe(item.residents.map(person => person.name).join('、'))}</span>
          <small>${compactDate(item.time)} · ${safe(item.status)}</small></div>`).join('') + '</div>'
        : empty('当前没有联名扰民意见。夜间噪声和扬尘会影响附近居民情绪及后续审批。')}
      ${affected.length ? heading('居民区噪声与扬尘') + '<div class="supply-ledger">' + affected.map(([id, row]) =>
        `<div class="supply-entry"><strong>${safe(placeName(id))}</strong><span>主要来源 ${linkFacility(row.source)}</span>
        <small>模拟扰民指数 ${decimal.format(row.value * 100)} · 连续超线 ${row.sustained} 日</small></div>`).join('') + '</div>' : ''}`
  }

  function cityUtilities(layers) {
    const { grid, river } = state.urban.infrastructure
    const basin = river.watershed
    const stock = state.urban.economy.stock
    const energyPlants = Object.keys(powerPlants).map(id => {
      const output = utilityOutput(state, 'power', id)
      return `<div class="system-row">
        <div>${linkFacility(id)}<small>${generationConnection(state, id).fault ? '送出线路故障' : id === 'solar_west' ? '日照发电'
          : id === 'hydro_river' ? '河流水量驱动' : id === 'wind_ridge' ? '西岭高地 · 随风况发电' : '有机物与污泥供燃料'}</small></div>
        <b>${rateLabel('power', output.current)}<small>额定 ${rateLabel('power', output.rated)}</small></b>
      </div>`
    }).join('')
    return `<section class="facility-section systems-section">
      ${heading('电源与储能', mapLayer('power', layers, '看电网'))}
      <div class="civic-stats utility-capacity">${stat(storedLabel('power', stock.power), '储能余量')}
        ${stat(storedLabel('power', resources.power.capacity), '电池总容量')}
        ${stat(rateLabel('power', storageLimits.charge), '充电上限')}${stat(rateLabel('power', storageLimits.discharge), '放电上限')}</div>
      <div class="supply-ledger system-ledger">${energyPlants}</div>
      ${transformerPanel()}
      ${linkFacility('battery_hub', '查看干支线、接入范围和维护')}
      <p class="network-note">联络线绕开部分干线故障。镇级储能低于 ${storageLimits.reserve} kWh 时优先保供。</p>
      <div class="supply-ledger system-ledger">${Object.entries(siteBatteries).map(([id, spec]) =>
        `<div class="system-row"><div>${linkFacility(id)}<small>现场应急电池</small></div>
          <b>${storedLabel('power', grid.backups[id].stock)}<small>上限 ${storedLabel('power', spec.capacity)}</small></b></div>`).join('')}</div>
      <div class="system-actions">
        <button type="button" class="text-button" data-action="grid-drill" data-value="power-generator-solar_west">演练光伏断线</button>
        <button type="button" class="text-button" data-action="grid-drill" data-value="power-main-west">演练主干断线</button>
      </div>
      ${grid.losses > 1 ? `<p class="network-note">累计放电 ${storedLabel('power', grid.delivered)} · 充电损耗 ${storedLabel('power', grid.losses)}</p>` : ''}
    </section>
    <section class="facility-section systems-section">
      ${heading('取水、净水与排污', mapLayer('sewer', layers, '看排污与再生水'))}
      <div class="civic-stats utility-capacity">${stat(storedLabel('water', basin.reach), '可抽河水')}${stat(storedLabel('water', river.raw), '已抽原水')}
        ${stat(storedLabel('water', river.well), '应急井储备')}${stat(storedLabel('water', stock.water), '净水储备')}
        ${stat(storedLabel('water', river.sewage), '待处理污水')}${stat(storedLabel('water', river.reclaimed), '河东再生水')}
        ${stat(storedLabel('water', river.stormwater), '湿地雨洪暂存')}</div>
      <div class="system-ledger supply-ledger">
        <div class="system-row"><div>${linkFacility('river_intake')}<small>取水池容量 ${storedLabel('water', watershedCapacity.reach)} · 浊度 ${Math.round(river.turbidity * 100)}%</small></div><b>${storedLabel('water', river.pumped)}<small>累计从河道抽取</small></b></div>
        <div class="system-row"><div>${linkFacility('waterworks')}<small>净化后经管网分配</small></div><b>${storedLabel('water', resources.water.capacity)}<small>净水容量</small></b></div>
        <div class="system-row"><div>${linkFacility('wastewater_plant')}<small>再生水只沿专管送往${linkFacility('tech_factory')}，尾水由下游排放</small></div><b>${storedLabel('water', river.treated)}<small>累计处理</small></b></div>
        <div class="system-row"><div>${linkFacility('wetland_park')}<small>累计排涝 ${storedLabel('water', river.stormDrained)} · 雨洪溢流 ${storedLabel('water', basin.stormOverflow)}</small></div><b>${storedLabel('water', riverCapacity.stormwater)}<small>调蓄容量</small></b></div>
      </div>
      <p class="network-note">累计末端使用 ${storedLabel('water', river.endUse)} · 储水弃置 ${storedLabel('water', river.storedDiscarded)}
        · 污水收集 ${storedLabel('water', river.sewerCollected)} · 未收集或溢流 ${storedLabel('water', river.overflow)}</p>
      <p class="network-note">工业回用 ${storedLabel('water', river.reused)} · 下游尾水 ${storedLabel('water', river.returned)}
        · 净水与污水处理损耗 ${storedLabel('water', river.potableLoss + river.treatmentLoss)}</p>
      <p class="network-note">南桥一带回收热能 ${storedLabel('power', state.urban.infrastructure.heat.stock)}／${heatCapacity} kWh 热量。邻近建筑冬季取暖。</p>
    </section>`
  }

  function transformerPanel(ids = Object.keys(substations)) {
    return heading('变电站与备用联络') + `<div class="supply-ledger">${ids.map(id => {
      const spec = substations[id]
      const meter = state.urban.network.lines[spec.id]
      const line = utilityLines.power.find(item => item.id === spec.id)
      const last = meter.lastRepair
      return `<div class="supply-entry"><strong>${linkFacility(id)} · ${spec.voltageIn} → ${spec.voltageOut} kV</strong>
        <span>${meter.fault ? '变压器停用' : '当前限额 ' + rateLabel('power', utilityLineRate(state, line))} · 额定 ${rateLabel('power', spec.rate)}</span>
        <small>累计通过 ${storedLabel('power', meter.flow)}${last?.supplied ? ` · 抢修领件来自${safe(placeName(last.supplied.source))}` : ''}</small>
        ${id === 'substation_east' && !meter.fault ? `<button class="text-button" data-action="grid-drill" data-value="${spec.id}" type="button">演练主变电站停用</button>` : ''}</div>`
    }).join('')}</div>`
  }

  const goodName = id => foodSupplies[id]?.name ?? goods[id]?.name ?? id

  function harborPanel() {
    const { harbor, finance } = state.urban
    const order = harbor.order
    const supply = harborSupply(harbor, state.time)
    const closed = harborClosure(state)
    const crew = state.residents.filter(person => person.kind === 'worker' && person.work === harborId)
    const receipts = [...new Map(harbor.recent.map(row => [row.id, row])).values()].slice(0, 8)
    return heading('特殊原料入境', `<button class="text-button" type="button" data-action="locate-place" data-value="${harborId}">${icon('MapPin', 14)}定位河口港</button>`)
      + `<article class="city-item"><div class="system-row"><div><strong>${order ? safe(order.vessel) : '待派船'}</strong>
      <small>${order ? `${safe(order.id)} · ${safe(goodName(order.item))} ${decimal.format(order.units)} ${goods[order.item]?.unit ?? '批'}` : '按本地库存与加工需求发出船单'}</small></div>
      ${tag(closed || order?.phase || '开放', closed ? 'rose' : 'blue')}</div>
      ${order ? `<p>预计靠泊 ${compactDate(order.eta)} ${formatClock(order.eta)}${order.inspector ? ` · 检验员 ${safe(order.inspector)}` : ''}</p>` : ''}
      <p>已任职 ${crew.filter(person => person.role.includes('海关')).length} 位检验员 · ${crew.filter(person => person.role.includes('装卸')).length} 位装卸员</p></article>
      <div class="supply-ledger">${Object.entries(harborImports).map(([id, spec]) => {
        const lot = supply[id]
        return `<div class="supply-entry"><strong>${safe(spec.name)} · ${spec.berth}</strong>
          <span>码头 ${decimal.format(industryStock(state, harborId, id))}／${spec.capacity} 批 · 外埠 ${decimal.format(lot.stock)}／${lot.capacity} 批${lot.suspended ? '（暂停发货）' : ''}</span>
          <small>运往本港 ${decimal.format(lot.inTransit)} 批 · 返航 ${decimal.format(lot.returning)} 批</small>
          <small>累计进口 ${decimal.format(harbor.imported[id] ?? 0)} 批 · 送往 ${linkFacility(spec.buyer)}</small></div>`
      }).join('')}</div>
      ${heading('船单、查验与交易')}
      <div class="civic-stats">${stat(harbor.refused, '累计拦截批次')}${stat(harbor.exported.firmware ?? 0, '累计外销固件载板')}
        ${stat(amount(finance.ledger.accounts[outsideAccount]), '外港结算余额')}</div>
      ${receipts.length ? '<div class="supply-ledger">' + receipts.map(row => `<div class="supply-entry">
        <strong>${safe(row.id)} · ${safe(row.vessel)} · ${safe(goodName(row.item))}</strong><span>${safe(row.phase)} · ${decimal.format(row.units)} ${goods[row.item]?.unit ?? '批'}</span>
        <small>${row.inspector ? '查验 ' + safe(row.inspector) : ''}${row.signedBy ? ' · 装卸签收 ' + safe(row.signedBy) : ''}${row.paid ? ' · 结算 ' + amount(row.paid) + ' 镇币' : ''}${row.tax ? ' · 关税 ' + amount(row.tax) : ''}</small></div>`).join('') + '</div>' : empty('等待首个到港批次。')}`
  }

  function serverPanel() {
    const { digital, infrastructure } = state.urban
    const backup = infrastructure.grid.backups.server_room
    const power = utilityStatus(state, 'power', 'server_room')
    return heading('机房运行与备用电源') + `<div class="civic-stats">
      ${stat(utilityStateLabel[power], '当前供电')}${stat(storedLabel('power', backup.stock), 'UPS 余量')}
      ${stat(decimal.format(digital.temperature) + ' °C', '机柜温度')}</div>
      <article class="city-item"><div class="system-row"><div>${linkFacility('server_room')}<small>${digitalLink(state) ? '调度通信连通' : '调度通信中断'} · 机柜状况 ${Math.round(digital.racks)}%</small></div>
      <b>${decimal.format(digital.compute)}／${serverCapacity}<small>待用计算工时</small></b></div>
      ${digital.last ? `<p>最近值班 ${residentLink(digital.last)} · 实耗 ${storedLabel('power', digital.last.power)} · 冷却用水 ${storedLabel('water', digital.last.water)}</p>` : ''}
      <p>累计提供 ${decimal.format(digital.processed)} 批计算工时 · ${digital.installed ? `已更新 ${decimal.format(digital.installed)} 次控制固件` : '等待本地固件'}</p>
      ${digital.lastUpgrade ? `<p>最近更新 ${residentLink(digital.lastUpgrade)} · 优化服务至 ${compactDate(digital.supportedUntil)}</p>` : ''}
      ${digital.maintenance ? `<p>最近检修 ${residentLink(digital.maintenance)} · 使用${safe(goodName(digital.maintenance.item))}</p>` : ''}</article>`
  }

  function infrastructureTrade() {
    const industry = state.urban.industry
    return harborPanel() + serverPanel() + heading('本地精密制造与软件')
      + ['polymer_works', 'metal_refinery', 'tech_factory', 'precision_works', 'tech_company'].map(id => {
        const recipe = factories[id]
        const part = industry.recentProduction[`${id}:${recipe.good}`]
        const blocked = factoryBlockers(state, id)
        return `<article class="city-item"><div class="system-row"><div>${linkFacility(id)}<small>生产${goods[recipe.good].name}</small></div>
          <b>${decimal.format(industryStock(state, id, recipe.good))} ${goods[recipe.good].unit}<small>现货</small></b></div>
          <p>投入 ${Object.keys(recipe.materials).map(goodName).join('、')}${recipe.compute ? '、机房计算工时' : ''}及水电。</p>
          ${part ? `<small>最近批次 ${safe(part.lotId)} · ${safe(Object.values(part.staff).map(person => person.name).join('、'))}</small>` : ''}
          ${blocked.length ? `<p class="network-fault">待补充 ${blocked.map(goodName).join('、')}</p>` : ''}</article>`
      }).join('')
  }

  function cityIndustry() {
    const industry = state.urban.industry
    const collection = [...new Set(Object.values(wastePoints))].map(id => ({ id, refuse: industryStock(state, id, 'refuse'),
      organics: industryStock(state, id, 'organics') })).filter(site => site.refuse + site.organics > 0.05)
      .sort((a, b) => (b.refuse + b.organics) - (a.refuse + a.organics)).slice(0, 6)
    const rows = Object.entries(factories).map(([id, recipe]) => {
      const missing = factoryBlockers(state, id)
      const stock = industryStock(state, id, recipe.good)
      return `<article class="city-item">
        <div class="system-row"><div>${linkFacility(id)}<small>${state.services[id]?.staff ?? 0} 人在岗 · ${goods[recipe.good].name}</small></div>
          <b>${decimal.format(stock)} ${goods[recipe.good].unit}<small>成品库存</small></b></div>
        <p>投入 ${(recipe.fiber ?? Object.keys(recipe.materials)).map(material => goods[material].name).join(recipe.fiber ? '或' : '、')}${recipe.supplement ? `（可掺入${goods[recipe.supplement].name}）` : ''}及水电。</p>
        ${id === 'tech_factory' ? `<p>研发工艺使机械和电子环节产率提高 ${decimal.format(Math.min(0.17, industry.research / 2500) * 100)}%。</p>` : ''}
        ${missing.length ? `<p class="network-fault">待补充 ${missing.map(key => goods[key].name).join('、')}</p>` : ''}
      </article>`
    }).join('')
    const receipts = industry.receipts.slice(0, 8).map(entry =>
      `<div class="supply-entry"><strong>${safe(entry.name)}送达 ${decimal.format(entry.amount)} ${goods[entry.item].unit}${goods[entry.item].name}</strong>
        <span>${safe(placeName(entry.from))} → ${safe(placeName(entry.to))}</span><small>${compactDate(entry.time)} · ${formatClock(entry.time)}${entry.reserve ? ' · 保供支援班次' : ''}${entry.summarized ? ' · 按日结算' : ''}</small></div>`).join('')
    return heading('河东制造与物流', linkFacility('freight_hub', '货运中心'))
      + rows + heading('最近货运签收')
      + (receipts ? '<div class="supply-ledger">' + receipts + '</div>' : empty('等待第一批货车签收。'))
      + heading('环卫与资源回收')
      + `<div class="supply-ledger"><div class="system-row"><div>${linkFacility('waste_sort')}<small>分类回收原料和沼气燃料</small></div><b>${decimal.format(industry.moved.refuse ?? 0)} 批<small>收到垃圾</small></b></div>
        <div class="system-row"><div>${linkFacility('landfill_east')}<small>${decimal.format(industry.disposed)}／${number.format(landfillCapacity(state))} 批已用</small></div><b>${decimal.format(industryStock(state, 'landfill_east', 'residue'))} 批<small>等待处置</small></b></div>
        ${collection.map(site => `<div class="system-row"><div>${linkFacility(site.id)}<small>待清运</small></div><b>${decimal.format(site.refuse)} 批<small>有机物 ${decimal.format(site.organics)} 批</small></b></div>`).join('')}
      </div>`
  }

  function cityServices() {
    const { services } = state.urban.industry
    return heading('市内交通与应急') + `
      <div class="civic-stats">${stat(busRoute.busCount, '环线公交车')}${stat(busRoute.stops.length, '公交站')}
        ${stat(Math.round(services.transit) + '%', '公交车况')}</div>
      <div class="system-ledger supply-ledger">${[
        ['transit_depot', '由维修工消耗备件和整车库存维持车辆'],
        ['fire_station', '救援员在岗并接受交通事故调度'],
        ['data_exchange', communicationOnline(state) ? '调度通信在线' : '通信待恢复，现场调度延迟'],
        ['hospital', '急诊、住院、妇幼和专科复诊由合格人员和器械支撑'],
        ['clinic_south', '基层问诊可开出处方、检验单或急诊转诊'],
        ['lab_central', '开单后完成检验，报告用于专科复诊'],
        ['car_dealer', '实际交车并消耗整车库存'],
        ['south_school', '面向中学生的教学空间和职业工坊'],
        ['west_service', '便民镇务和邮驿服务'],
      ].map(([id, note]) => `<div class="system-row"><div>${linkFacility(id)}<small>${note}</small></div>
        <b>${state.services[id]?.staff ?? 0} 人<small>在岗</small></b></div>`).join('')}</div>
      <p class="network-note">车辆状态会影响班次周转。已更换 ${services.replacements} 辆公交车，交付 ${services.privateSales} 辆私家车。</p>`
  }

  function planningProof(proof, label) {
    return `<div class="project-phase"><span>${label} · ${residentLink(proof)}
      <small>${compactDate(proof.time)} · ${proof.minutes} 分钟工时${proof.summarized ? ' · 按日结算' : ''}</small></span></div>`
  }

  function planningPanel() {
    const team = state.residents.filter(person => planningDuty(person, state))
    const { proposals } = state.urban.planning
    const day = Math.floor(state.time / DAY_MINUTES)
    const staff = team.map(person => {
      const task = person.trip?.option.kind === 'planning' ? person.trip.option : person.action?.kind === 'planning' ? person.action : null
      const label = person.medicalLeaveDay > day ? '休养中' : task?.label ?? person.role
      return `<div class="project-phase"><strong>${residentLink({ residentId: person.id, name: person.name })}</strong><span>${safe(label)}</span></div>`
    }).join('')
    const plans = proposals.map(plan => {
      const place = places[plan.place]
      const label = plan.survey ? planningBlock(state, plan) || '待审议' : constructionConnection(plan.place, plan.kind, state) || '待勘查'
      return `<article class="city-item planning-item">
        <div class="city-item-title"><span class="city-item-icon tone-blue">${icon('Landmark', 16)}</span>
          <div><strong>${safe(place.name)}</strong><small>${safe(plan.title)} · ${labelFor(place.district)}</small></div>${tag(label, 'amber')}</div>
        <p>${safe(plan.reason)}</p>
        <p class="project-proof">预计拨款 ${amount(plan.funds)} 镇币</p>
        ${plan.survey ? planningProof(plan.survey, '已勘查') : plan.surveyMinutes ? `<p>累计勘查 ${plan.surveyMinutes} 分钟</p>` : ''}
        <button class="text-button" type="button" data-action="inspect-facility" data-value="${plan.place}">${icon('Building2', 13)}查看设施</button>
      </article>`
    }).join('')
    const approval = state.urban.projects.find(project => project.planning)
    return heading('镇政厅规划人员', `<span class="section-meta">${team.length} 人</span>`)
      + (staff ? `<div class="project-phases planning-staff">${staff}</div>` : empty('当前暂无规划和审议人员。'))
      + (approval ? heading('最近审议拨款', `<button class="text-button" type="button" data-action="city-tab" data-value="projects">查看工程${icon('ChevronRight', 13)}</button>`)
        + projectCard(approval) : '')
      + heading('扩建与翻修议案', `<span class="section-meta">${proposals.length} 项</span>`)
      + (plans || empty('当前暂无需要立项的设施。'))
  }

  function treasuryPanel() {
    const { balance, today, recent, days, ledger, total, accountNames, enterprises } = treasuryReport(state)
    const estateDue = Object.values(ledger.estateWages ?? {}).reduce((sum, claim) => sum + claim.amount, 0)
    const taxes = row => (row?.wages ?? 0) + (row?.business ?? 0)
    const revenue = row => taxes(row) + (row?.fees ?? 0) + (row?.refunds ?? 0)
    const expenses = row => (row?.services ?? 0) + (row?.emergency ?? 0) + (row?.projects ?? 0)
    const accounts = [
      ['工资所得税', recent.wages], ['经营所得税', recent.business], ['水电、住房及服务收入', recent.fees - recent.civicLevy],
      ['公共服务调节费', recent.civicLevy], ['工程结余及周转借款归还', recent.refunds], ['公共服务运行', -recent.services],
      ['应急处置', -recent.emergency], ['公共工程拨款', -recent.projects],
    ]
    return heading('市政账本', '<span class="section-meta">单位 · 镇币</span>') + `
      <div class="civic-stats treasury-stats">
        ${stat(amount(balance), '可用余额')}${stat(amount(taxes(today)), '今日税收')}${stat(amount(expenses(today)), '今日支出')}
      </div>
      <div class="network-note treasury-note"><div>工资税 ${percent(taxRates.wages)}% · 经营所得税 ${percent(taxRates.business)}% · 今日纳税 ${today?.payers ?? 0} 人</div>
        <div>每 30 日结算公共服务调节费 · 基准费率 ${civicLevyBrackets.map((band, index) =>
          `${band.above} 镇币以上的部分${index ? '加收' : '缴纳'} ${(band.rate * 100).toFixed(1)}%`).join(' · ')}</div>
        ${ledger.civicPolicy ? `<div>按近期收支和保供储备调整 · 本期费率为基准的 ${ledger.civicPolicy.factor.toFixed(2)} 倍</div>` : ''}
        <div>全镇账户合计 ${amount(total - ledger.accounts[outsideAccount])} 镇币 · 外港账户 ${amount(ledger.accounts[outsideAccount])} 镇币</div>
        <div>含外港账面差 ${amount(total - ledger.opening)} 镇币</div></div>
      ${heading('企业经营与内部周转', `<span class="section-meta">待清工资 ${Object.keys(ledger.wagesDue).length} 人</span>`)}
      ${estateDue > 0 ? `<p class="network-note">待结清的工资遗产债权 ${amount(estateDue)} 镇币。</p>` : ''}
      <p class="network-note">合作社周转借款上限 ${workingCapitalPolicy.mutualLimit} 镇币，保供借款上限 ${workingCapitalPolicy.guaranteeLimit} 镇币。独立经营单位分别结算资本、经营款和债务，并按月计提折旧及复核偿付状态。</p>
      <div class="supply-ledger">${Object.entries(ledger.accounts).filter(([id]) => !enterprises.some(company => company.account === id))
    .map(([id, coins]) => `<div class="system-row"><div>${safe(accountNames[id])}</div>
        <b>${amount(coins)}<small>${ledger.debt[id] ? `互助金待还 ${amount(ledger.debt[id])}` : '可用余额'}
        ${ledger.guarantees?.[id] ? ` · 镇库待还 ${amount(ledger.guarantees[id])}` : ''}</small></b></div>`).join('')}</div>
      ${enterprises.length ? heading('单位分账') + enterprises.map(company => `<details class="city-item"><summary>
        ${safe(places[company.place].name)} · ${company.status === 'workout' ? '债务重组' : company.status === 'exited' ? '已退出' : '经营中'}</summary>
        <p>现金 ${amount(company.cash)} · 待还本金 ${amount(company.principal)} · 资产账面值 ${amount(company.bookValue)}</p>
        <p>累计入账 ${amount(company.inflow)} · 累计付出 ${amount(company.outflow)} · 累计折旧 ${amount(company.depreciation)}</p>
        ${company.reviews.slice(0, 3).map(review => `<p>${compactDate(review.day * DAY_MINUTES)} · 余额 ${amount(review.balance)} · 折旧 ${amount(review.depreciation)}</p>`).join('')}
      </details>`).join('') : ''}
      ${heading('最近实际结算')}
      <div class="supply-ledger">${Object.values(ledger.lastByKind).sort((a, b) => b.time - a.time).slice(0, 20).map(moneyReceipt).join('')}
      </div>
      ${heading('近 30 日收支分类')}
      <div class="project-phases treasury-accounts">${accounts.map(([label, value]) =>
        `<div class="project-phase"><span>${label}</span><strong class="${value < 0 ? 'expense' : 'income'}">${value > 0 ? '+' : ''}${amount(value)}</strong></div>`).join('')}</div>
      ${heading('每日入账')}
      ${days.length ? `<table class="treasury-log"><thead><tr><th scope="col">日期</th><th scope="col">收入</th><th scope="col">支出</th><th scope="col">结余</th></tr></thead>
        <tbody>${days.map(row => `<tr><th scope="row">${compactDate(row.day * DAY_MINUTES)}</th><td>${amount(revenue(row))}</td><td>${amount(expenses(row))}</td><td>${amount(row.closing)}</td></tr>`).join('')}</tbody></table>`
      : empty('账本从本版首次入账开始记录。')}`
  }

  function laborEntries(events, showResident = true) {
    return `<ol class="life-list">${events.map(item => `<li><div><strong>${showResident ? residentLink(item) + ' · ' : ''}${safe(item.type)}</strong>
      <small>${compactDate(item.time)}</small></div><p>${safe(item.detail)}</p></li>`).join('')}</ol>`
  }

  function laborPanel() {
    const market = state.urban.labor
    const postings = marketPostings(state)
    const units = new Map()
    for (const posting of postings) {
      if (!units.has(posting.place)) units.set(posting.place, [])
      units.get(posting.place).push(posting)
    }
    return heading('城镇用工规则') + `
      <ul class="life-list">
        <li><strong>投递与审核</strong><p>居民自行选择投递或继续当前安排。单位在岗审核人先核对资格、空缺和工资资金，再比较发出录用与继续招聘。每位居民可同时办理 ${laborRules.applicationLimit} 份申请。</p></li>
        <li><strong>录用与签约</strong><p>单位发出录用后预留名额 ${laborRules.offerDays} 天。居民可以接受、拒绝或保留录用继续考虑。合同在约定日期生效，实际出勤产生工资。</p></li>
        <li><strong>带薪试岗与转正</strong><p>适用岗位可申请 ${laborRules.trialDays} 天带薪试岗。单位复核实际出工和考核表现，正式合同需要本人再次确认。</p></li>
        <li><strong>离岗与转行</strong><p>居民可在职求职、申请改班、辞职或复学。到期交接后释放岗位，欠薪由原付款账户结算。</p></li>
        <li><strong>退休与接班</strong><p>年满 ${RETIREMENT_AGE} 岁结束雇佣和经营班次。单位按交接年内的退休人数提前调整招聘和实训优先级。</p></li>
        <li><strong>资助与治安</strong><p>家庭生活费由同住家人实际同意并支付。财物损失由在岗治安人员核查并执行实际返还或罚款。</p></li>
      </ul>
      <div class="civic-stats">${stat(postings.length, '发布职位')}${stat(market.totals['获得录用'] ?? 0, '累计录用通知')}
        ${stat((market.totals['入职'] ?? 0) + (market.totals['转岗'] ?? 0), '已生效入职或转岗')}</div>
      ${heading('单位在招岗位', `<span class="section-meta">${units.size} 家单位</span>`)}
      ${units.size ? [...units.entries()].sort(([, a], [, b]) => b[0].priority - a[0].priority).map(([place, rows]) =>
        `<details class="city-item"><summary><strong>${safe(places[place].name)}</strong> · 各工种共用 ${rows[0].unitSeats} 个名额</summary>
        ${rows[0].retiring ? `<small>${rows[0].retiring} 位职员进入退休交接年</small>` : ''}
        ${rows.map(row => `<p>${safe(row.role)} · ${row.openings} 个 · ${row.hours ? `${safe(qualificationNames[row.field])} ${row.hours} 小时` : '可申请入门岗位'}${row.trial ? ' · 可申请试岗' : ''}</p>`).join('')}</details>`).join('')
        : empty('当前没有已发布的岗位。')}
      ${heading('近期招聘与生涯记录')}
      ${market.events.length ? laborEntries(market.events.slice(0, 12)) : empty('暂无生涯变动记录。')}`
  }

  function moneyReceipt(row) {
    return `<div class="supply-entry"><strong>${safe(row.kind)} · ${amount(row.paid)} 镇币</strong>
      <span>${safe(row.from)} → ${safe(row.to)}</span>
      <small>${row.place ? safe(placeName(row.place)) + ' · ' : ''}${row.item ? safe(goods[row.item]?.name ?? row.item) + ' · ' : ''}${row.tax ? '纳税 ' + amount(row.tax) + ' · ' : ''}${compactDate(row.time)}</small></div>`
  }

  function livelihoodPanel() {
    const { industry, finance } = state.urban
    const stages = [['flax_farm', '亚麻种植及纤维初加工'], ['wool_ranch', '用粮食坊饲料饲养和产毛'], ['waste_sort', '从旧衣回收纤维，从废纸回收纸浆'],
      ['spinning_mill', '亚麻、羊毛或再生料纺成纱'], ['weaving_mill', '织布、整理，消耗水电和清洁物料'], ['garment_factory', '裁剪缝制及质检'],
      ['daily_factory', '用木材和再生纸浆生产卫生纸品与包装'], ['furniture_works', '用木材和备件加工家用器具，用木材和布料加工儿童玩具'],
      ['workshop_east', '用本地岩矿、木材和备件生产建材与设备'], ['machine_works', '消耗钢材并替用回收原料制备备件'] ]
    const stitched = ['flax', 'wool', 'yarn', 'fabric', 'clothing', 'textiles', 'reclaimed_fiber', 'paper_recovery', 'paper_pulp',
      'timber', 'furniture', 'toys', 'essentials', 'parts', 'pipes', 'fixtures']
    const receipts = Object.values(industry.deliveryRecords).filter(entry => stitched.includes(entry.item))
      .sort((a, b) => b.time - a.time).filter((entry, index, entries) => entries.findIndex(other => other.item === entry.item) === index)
    const retail = Object.entries(industry.retail).filter(([id, item]) => householdGoods[id] && item.last)
    return heading('家庭用品与衣物', '<button class="text-button" type="button" data-action="supply-tab" data-value="quality">查看质检与批次</button>') + `<div class="civic-stats">${Object.entries(householdGoods).map(([id, spec]) =>
      stat(industry.retail[id]?.occasions ?? 0, `${spec.label}成交`)).join('')}</div>
      <div class="supply-ledger">${goodsMarkets.map(id => `<div class="system-row"><div>${linkFacility(id)}</div><small>${Object.keys(householdGoods).map(item =>
        `${goods[item].name} ${decimal.format(industryStock(state, id, item))}`).join(' · ')}</small></div>`).join('')}</div>
      ${heading('从原料到成品')}
      ${stages.map(([id, description]) => {
        const records = Object.values(industry.recentProduction).filter(item => item.place === id).sort((a, b) => b.time - a.time)
        return `<article class="city-item"><div class="system-row"><div>${linkFacility(id)}<small>${safe(description)}</small></div>
          <b>${state.residents.filter(person => person.work === id && ['worker', 'owner'].includes(person.kind)).length} 人<small>登记岗位</small></b></div>
          ${records.map(record => `<p>最近生产 ${goods[record.item].name} ${decimal.format(record.amount)} ${goods[record.item].unit} · ${compactDate(record.time)}
          <small>${safe(Object.values(record.staff).map(person => person.name).join('、'))}${record.lotId ? ' · 批次 ' + safe(record.lotId) : ''}</small></p>
          ${Object.keys(record.inputs).length ? `<small>实际投入 ${Object.entries(record.inputs).map(([item, units]) => `${goods[item]?.name ?? item} ${decimal.format(units)}`).join(' · ')}</small>` : ''}`).join('')}</article>`
      }).join('')}
      ${heading('实名签收')}
      ${receipts.length ? '<div class="supply-ledger">' + receipts.map(entry => `<div class="supply-entry"><strong>${residentLink(entry)} · ${goods[entry.item].name}
        ${decimal.format(entry.amount)} ${goods[entry.item].unit}</strong><span>${linkFacility(entry.from)} → ${linkFacility(entry.to)}</span><small>${compactDate(entry.time)}${entry.publicPurchase ? ' · 镇库保供采购' : ''}${entry.reserve ? ' · 保供支援班次' : ''}${entry.consigned ? ' · ' + decimal.format(entry.consigned) + ' 箱代销' : ''}</small></div>`).join('') + '</div>' : empty('尚无签收记录。')}
      ${retail.length ? heading('居民购买记录') + '<div class="supply-ledger">' + retail.map(([id, { last }]) =>
        `<div class="supply-entry"><strong>${residentLink(last)} · ${goods[id].name} ${decimal.format(last.amount)} ${goods[id].unit}</strong>
        <span>${linkFacility(last.place)} · 实付 ${amount(last.paid)} 镇币</span><small>${compactDate(last.time)}${last.recipientId !== last.residentId ? ' · 家人代购' : ''}</small></div>`).join('') + '</div>' : ''}
      ${heading('居住与出行的资金流')}
      <div class="supply-ledger">${['居民购买', '居住与水电费', '乘车付费', '工资与代扣税', '合作社盈余分红'].map(kind => finance.ledger.lastByKind[kind])
        .filter(Boolean).map(moneyReceipt).join('')}</div>`
  }

  function qualityPanel(category) {
    const filters = {
      clothing: ['衣物', ['flax', 'wool', 'yarn', 'fabric', 'clothing', 'reclaimed_fiber']],
      food: ['菜场与食品', ['food', 'feed', ...Object.keys(foodTypes)]],
      household: ['日用品与家具', ['paper_pulp', 'timber', 'essentials', 'furniture', 'toys']],
      construction: ['建材与备件', ['ore', 'stone', 'steel', 'concrete', 'fixtures', 'pipes', 'parts']],
      care: ['药品与器械', ['medicines', 'pharma_inputs', 'medkits', 'devices']],
      industry: ['港口与精密器件', ['crude_oil', 'noble_concentrate', 'polymer', 'metal_precise', 'circuits', 'precision_modules', 'firmware']],
    }
    const selected = filters[category] ?? filters.clothing
    const { quality } = state.urban
    const latest = Object.values(quality.latest).filter(row => selected[1].includes(row.item) || selected === filters.industry && row.stage === 'border')
      .sort((a, b) => b.time - a.time)
    const held = Object.entries(quality.quarantine).flatMap(([id, items]) => Object.entries(items)
      .filter(([item]) => selected[1].includes(item)).map(([item, units]) => `<small>${linkFacility(id)} · ${safe(goodName(item))} ${decimal.format(units)}</small>`))
    const displayBatch = value => value.startsWith('存量-') ? '期初或旧档库存' : value.startsWith('合批-') ? '合批库存' : value
    const rowMarkup = row => `<div class="supply-entry"><strong>${safe(goodName(row.item))} · ${decimal.format(row.units)} ${goods[row.item]?.unit ?? '份'}</strong>
      <span>${linkFacility(row.place)}${row.name ? ' · ' + residentLink({ name: row.name, residentId: row.personId }) : ''}
      ${tag(row.passed ? '放行' : '拦截', row.passed ? 'grass' : 'rose')}</span>
      <small>${safe(row.reason)} · ${compactDate(row.time)}</small>
      ${row.sources.length ? `<small>来源 ${row.sources.map(id => linkFacility(id)).join(' ')}</small>` : ''}
      <small>查验编号 ${safe(row.id)}${row.batches.length ? ' · 来货批号 ' + safe([...new Set(row.batches.map(displayBatch))].join('、')) : ''}</small></div>`
    const stages = selected === filters.industry ? ['border', 'production', 'dispatch', 'arrival'] : ['raw', 'production', 'dispatch', 'arrival', 'retail']
    return heading('民生质量与来源追溯') + `<select class="roster-district quality-filter" aria-label="选择要检查的物资" data-quality-item>
      ${Object.entries(filters).map(([id, [label]]) => `<option value="${id}" ${selected === filters[id] ? 'selected' : ''}>${label}</option>`).join('')}</select>`
      + (held.length ? heading('隔离库存') + `<div class="supply-ledger">${held.join('')}</div>` : '')
      + stages.map(stage => {
        const checks = latest.filter(row => row.stage === stage)
        const passed = checks.filter(row => row.passed).slice(0, 3)
        const rejected = checks.find(row => !row.passed)
        return heading(inspectionStages[stage]) + (checks.length ? '<div class="supply-ledger">' + [...(rejected ? [rejected] : []), ...passed].map(rowMarkup).join('') + '</div>'
          : empty('暂无本环节的查验记录。'))
      }).join('')
  }

  function incidentCard(incident) {
    const type = incident.type === 'pipe' ? 'Droplets' : incident.type === 'power' ? 'Zap' : 'TriangleAlert'
    const ongoing = !incident.resolved
    const related = state.chronicle.some(event => event.incidentId === incident.id && event.lines?.length)
      || state.events.some(event => event.incidentId === incident.id && event.lines?.length)
    const log = [[incident.affected, '涉事'], [incident.witnesses, '目击'], [incident.dispatched, '接警'], [incident.responded, '参与处置']]
      .filter(([people]) => people?.length).map(([people, label]) => label + ' ' + people.length + ' 人')
    const reporter = town.resident(incident.reportedBy)
    const reserve = ongoing && !incident.partsUsed ? repairSupply(state, incident) : null
    const stage = incident.networkEdge && !incident.partsUsed
      ? reserve ? `可到${places[reserve.source].name}领取${goodName(reserve.item)}` : '待补充有库存的抢修领料点'
      : incident.labor > 0 ? '按现场出工结算恢复进度' : '等待有资质的人员到场'
    return `<article class="city-item incident-item">
      <div class="city-item-title"><span class="city-item-icon tone-${ongoing ? 'rose' : 'blue'}">${icon(type, 17)}</span>
        <div><strong>${safe(incident.title)}</strong><small>${compactDate(incident.start)} · ${formatClock(incident.start)}</small></div>
        ${tag(ongoing ? '处置中' : incident.type === 'fire' ? '火情已控制' : '已恢复', ongoing ? 'rose' : 'grass')}</div>
      <p>${safe(incident.detail)}</p>
      ${incident.affectedDistricts?.length ? `<p class="incident-people">受影响街区 ${safe(incident.affectedDistricts.map(id => districts[id].name).join('、'))}</p>` : ''}
      ${log.length ? `<p class="incident-people">${log.join(' · ')}</p>` : ''}
      ${reporter ? `<p>由 <button class="text-button" type="button" data-action="resident" data-value="${safe(reporter.id)}">${safe(reporter.name)}</button> 报告现场情况</p>` : ''}
      ${ongoing ? `<div class="incident-progress">${bar(percent(incident.labor / incident.goal))}<small>${safe(stage)}</small></div>` : ''}
      ${incident.partProof ? `<p class="incident-people">${safe(incident.partProof.name)}从${safe(places[incident.partProof.source]?.name ?? '抢修领料点')}领取后到场安装。</p>` : ''}
      ${incident.waterSource ? `<p class="incident-people">从${safe(placeName(incident.waterSource))}使用 ${amount(incident.waterUsed)} 水量。</p>` : ''}
      ${(incident.shelterLog ?? []).slice(-5).map(entry => `<p class="incident-people">${residentLink(entry)} · ${entry.returning ? '验收后返家' : '入住临时安置点'} ${safe(placeName(entry.place))} · ${entry.members.length} 人</p>`).join('')}
      <div class="incident-actions">
        ${ongoing ? `<button class="text-button" type="button" data-action="locate-incident" data-value="${safe(incident.id)}">${icon('MapPin', 13)}在地图查看</button>` : ''}
        ${related ? `<button class="text-button" type="button" data-action="incident-conversations" data-value="${safe(incident.id)}">${icon('MessageCircle', 13)}查看相关对话</button>` : ''}
      </div>
    </article>`
  }

  function city({ cityTab: tab, systemsTab, drill, supplyTab: supply, drillDistrict, layers, facilityId, facilityDistrict, facilityKind, governanceTab, qualityItem, selectedDistrict }, details) {
    const { urban } = state
    const openProjects = urban.projects.filter(project => project.status === 'building')
    const report = town.population()
    const pressure = report.byDistrict.reduce((total, district) => total + district.beds, 0)
    const weather = urban.weather
    const serviceStatus = urban.incidents.filter(incident => incident.networkEdge).length
    const summary = `<div class="city-hero">
      <div class="city-weather"><span>${icon(weatherIcons[weather.kind], 22)}</span><div><strong>${weather.name}</strong><small>${calendarAt(state.time).season}季 · 通行速度 ${percent(weather.speed)}%</small></div>
        ${tag(serviceStatus ? serviceStatus + ' 处水电故障' : '水电运行中', serviceStatus ? 'rose' : 'grass')}</div>
      <div class="civic-stats">${stat(Math.floor(urban.budget), '市政预算')}${stat(pressure, '居住名额')}${stat(openProjects.length, '在建项目')}</div>
    </div>`
    let body
    if (tab === 'systems') {
      body = paneTabs([['layout', '分区规划'], ['utilities', '水电与环境'], ['industry', '产业与民生'], ['trade', '港口与科技'], ['services', '公共服务']], systemsTab, 'systems-tab')
        + (systemsTab === 'utilities' ? cityUtilities(layers) : systemsTab === 'industry' ? cityIndustry()
          : systemsTab === 'trade' ? infrastructureTrade() : systemsTab === 'services' ? cityServices() : cityLayout(selectedDistrict))
    } else if (tab === 'facilities') {
      body = facilityId ? heading('设施详情', `<button class="text-button" type="button" data-action="facility-back">${icon('ArrowLeft', 13)}返回设施目录</button>`)
        + `<div class="facility-location"><button class="text-button" type="button" data-action="locate-place" data-value="${facilityId}">${icon('MapPin', 14)}在地图定位</button></div>`
        + details
        : facilityDirectory(facilityDistrict, facilityKind)
    } else if (tab === 'governance') {
      body = paneTabs([['planning', '扩建规划'], ['treasury', '市政账本'], ['labor', '用工规则']], governanceTab, 'governance-tab')
        + (governanceTab === 'treasury' ? treasuryPanel() : governanceTab === 'labor' ? laborPanel() : planningPanel())
    } else if (tab === 'alerts') {
      body = `
        <button class="drill-button" type="button" data-action="drill" aria-expanded="${drill}">${icon('TriangleAlert', 15)}事件演练${icon('ChevronDown', 13)}</button>
        ${drill ? `<div class="drill-options"><button type="button" data-action="drill-kind" data-value="storm">暴雨</button><button type="button" data-action="drill-kind" data-value="traffic">交通事故</button>
          <button type="button" data-action="drill-kind" data-value="pipe">支管破裂</button><button type="button" data-action="drill-kind" data-value="power">馈线停电</button><button type="button" data-action="drill-kind" data-value="fire">住宅火情</button></div>
          <label class="drill-district">演练街区<select aria-label="演练街区">${Object.values(districts).map(district =>
          `<option value="${district.id}" ${district.id === drillDistrict ? 'selected' : ''}>${safe(district.name)}</option>`).join('')}</select></label>` : ''}
        ${heading('正在处置', `<span class="section-meta">${urban.incidents.length} 件</span>`)}
        ${urban.incidents.length ? urban.incidents.map(incidentCard).join('') : empty('当前没有未处理的事件。')}
        ${heading('近期处置记录')}
        ${urban.archive.length ? urban.archive.slice(0, 10).map(incidentCard).join('') : empty('暂无恢复记录。')}`
    } else if (tab === 'supply') {
      body = paneTabs([['food', '食物配送'], ['livelihood', '民生链路'], ['quality', '质检追溯'], ['medical', '医疗体系'], ['networks', '水电网络'], ['other', '材料治安']], supply, 'supply-tab')
        + (supply === 'networks' ? networksPanel(layers) : supply === 'other' ? economyPanel() : supply === 'medical' ? medicalPanel()
          : supply === 'livelihood' ? livelihoodPanel() : supply === 'quality' ? qualityPanel(qualityItem) : foodPanel())
    } else if (tab === 'districts') {
      body = regionRows(report, true)
    } else {
      const complete = urban.projects.filter(project => project.status === 'complete')
      body = `${heading('在建项目')}${openProjects.length ? openProjects.map(projectCard).join('') : empty('当前没有在建项目。')}
        ${heading('已验收项目')}${complete.length ? complete.map(projectCard).join('') : empty('暂无竣工项目。')}`
    }
    return summary + paneTabs([
      ['systems', '城市系统'], ['facilities', '设施'], ['projects', '工程'], ['supply', '供给与治安'],
      ['governance', '规划与财政'], ['alerts', '突发事件'], ['districts', '街区'],
    ], tab, 'city-tab') + body
  }

  function residentSummary(resident) {
    const mood = resident.mood
    return `<div class="resident-life-summary">
      <div><strong>${resident.age} 岁</strong><span>${safe(resident.sex)} · ${resident.age < 18 ? '未成年' : resident.partnerId ? '有伴侣' : resident.widowedDay != null ? '丧偶' : '未婚'}</span></div>
      <div class="mood-sample tone-${moodTone[mood.label] ?? 'grass'}"><strong>${icon('Heart', 14)}${safe(mood.label)}</strong><span>${safe(mood.reason)}</span></div>
    </div>
    <div class="resident-life-nav">
      <button type="button" data-action="panel" data-value="relations">${icon('Network', 16)}关系图谱${icon('ChevronRight', 14)}</button>
      <button type="button" data-action="panel" data-value="life">${icon('Clock3', 16)}人生记录${icon('ChevronRight', 14)}</button>
    </div>`
  }

  function relations(resident) {
    const contacts = Object.entries(resident.relationships)
      .map(([id, strength]) => ({ person: town.resident(id), strength, kind: resident.relationTypes[id] || '熟人' }))
      .filter(item => item.person)
      .sort((a, b) => b.strength - a.strength)
    const nodes = contacts.slice(0, 8).map((item, index, group) => {
      const angle = index * Math.PI * 2 / group.length - Math.PI / 2
      const dx = Math.cos(angle) * 0.36
      const dy = Math.sin(angle) * 0.355
      const rotation = Math.atan2(dy * 0.73, dx) * 180 / Math.PI
      return { ...item, x: 50 + dx * 100, y: 50 + dy * 100, angle: rotation, length: Math.hypot(dx, dy * 0.73) * 100 }
    })
    const rows = contacts.map(({ person, strength, kind }) => `<button class="relation-row" type="button" data-action="relation-resident" data-value="${safe(person.id)}">
      ${portrait(person, true)}<div><strong>${safe(person.name)}</strong><small>${person.age} 岁 · ${safe(person.role)}</small></div>
      ${tag(safe(kind), relationTone[kind] ?? 'grass')}<b>${Math.round(strength)}</b>
    </button>`).join('')
    return `<div class="relation-graph" aria-label="${safe(resident.name)}的主要关系">
      ${nodes.map(node => `<i class="relation-edge tone-${relationTone[node.kind] ?? 'grass'}" style="--length:${node.length}%;--angle:${node.angle}deg" aria-hidden="true"></i>`).join('')}
      ${nodes.map(({ person, kind, x, y }) => `<button class="relation-node tone-${relationTone[kind] ?? 'grass'}" data-action="relation-resident" data-value="${safe(person.id)}" style="--x:${x}%;--y:${y}%" type="button">${portrait(person, true)}<strong>${safe(person.name)}</strong><small>${safe(kind)}</small></button>`).join('')}
      <div class="relation-node relation-root">${portrait(resident, true)}<strong>${safe(resident.name)}</strong></div>
    </div>
    ${heading('当前关系', `<span class="section-meta">${contacts.length} 位</span>`)}
    ${rows || empty('暂未建立关系。')}`
  }

  function growthHistory(resident) {
    const growth = resident.development
    if (!growth) return ''
    const signed = value => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`
    const metrics = profile => Object.entries(developmentTraits).map(([key, label]) => `${label} ${signed(profile[key])}`).join(' · ')
    const observed = (totals = {}, days = 0) => days > 0 && Number.isFinite(totals.food)
      ? `日均家庭照护 ${((totals.care ?? 0) / days).toFixed(0)} 分钟 · 受教 ${((totals.school ?? 0) / days).toFixed(0)} 分钟 · 饮食达成 ${Math.round(totals.food / days * 100)}%` : '尚无观察记录'
    const observedDays = days => days > 0 && days < 0.01 ? '不足 0.01 天' : `${Number(days.toFixed(2))} 天`
    const path = growth.path
    const pathName = id => id === 'employment' && !path.scheme ? '进入就业' : adultPathNames[id] ?? id
    const program = growth.program
    const outcome = growth.outcome
    return `${heading('成长阶段', `<span class="section-meta">${developmentLabels[growth.stage]}</span>`)}
      <p class="network-note">${growth.origin === 'birth' ? '从出生开始记录' : '从小镇开局或旧存档导入时开始记录'} · ${observedDays(growth.days)}</p>
      <p class="network-note">${metrics(developmentProfile(resident))}</p>
      <p class="network-note">${observed(growth.observations, growth.days)}</p>
      ${path ? `<div class="city-item"><strong>18 岁时的去向 · ${safe(pathName(path.chosen))}</strong>
        <p class="network-note">${Object.entries(path.probabilities).filter(([, chance]) => chance > 0)
          .map(([key, chance]) => `${safe(pathName(key))} ${(chance * 100).toFixed(1)}%`).join(' · ')}</p>
        <p class="network-note">可达范围内有 ${path.nearbyVacancies} 处用人单位还有岗位</p>
        ${path.reason ? `<p class="network-note">${safe(path.reason)}</p>` : ''}
        ${program ? `<p class="network-note">${safe(places[program.place].name)} · 有效学习 ${program.creditDays} 天${program.completedAt ? ' · 已结业' : program.leftAt ? ' · 已离开' : ''}</p>` : ''}</div>` : ''}
      ${outcome ? `<p class="network-note">最近行动 · ${safe(outcome.label)} · ${outcome.succeeded ? '完成' : '未达成'} · 反馈 ${signed(outcome.reinforcement)}</p>` : ''}
      ${growth.transitions.length ? `${heading('阶段交接')}<ol class="life-list">${growth.transitions.map(item => `<li>
        <div><strong>${developmentLabels[item.from]} → ${developmentLabels[item.to]}</strong><small>${compactDate(item.time)}</small></div>
        <p>${observedDays(item.days)} · ${observed(item.observations, item.days)}</p>
        <details><summary>查看带入值和阶段随机量</summary><p>带入 ${metrics(item.inherited)}</p><p>其中随机量 ${metrics(item.disturbance)}</p></details>
        </li>`).join('')}</ol>` : ''}
      ${growth.events.length || growth.loss ? `${heading('成长经历')}<ol class="life-list">${growth.events.map(item => `<li>
        <div><strong>${safe(item.kind)}</strong><small>${compactDate(item.time)}</small></div><p>${safe(item.detail)}</p>
        </li>`).join('')}
        ${growth.loss && !growth.events.some(item => item.kind === '照护者离世' && item.time === growth.loss.time)
          ? `<li><div><strong>照护者离世</strong><small>${compactDate(growth.loss.time)}</small></div><p>${safe(growth.loss.name)} · ${safe(growth.loss.cause)}</p></li>` : ''}</ol>` : ''}`
  }

  function careerHistory(resident) {
    if (resident.age < 18) return ''
    const { career } = resident
    const rows = (career.history ?? []).slice(0, 9)
    const status = { submitted: '单位审核中', offered: '待本人答复', accepted: '已签约，等待生效' }
    const applications = (career.applications ?? []).map(id => state.urban.labor.applications[id])
      .filter(item => item && status[item.status])
    const contract = career.contract
    const decision = career.lastDecision
    const qualifications = Object.entries(career.skills ?? {}).filter(([, value]) => value > 0)
    return heading('用工与生涯')
      + (contract ? `<p class="network-note">${safe(places[contract.place].name)} · ${safe(contract.role)} · ${contract.mode === 'trial'
        ? `带薪试岗，已有效出工 ${contract.worked} 天，至 ${compactDate(contract.endsAt)}` : '正式岗位'}${contract.firstWorkedAt ? ` · 首次出工 ${compactDate(contract.firstWorkedAt)}` : ' · 等待首次出工'}</p>` : '')
      + (qualifications.length ? `<p class="network-note">${qualifications.map(([field, hours]) =>
        `${safe(qualificationNames[field])} ${decimal.format(hours)} 小时`).join(' · ')}</p>` : '')
      + (applications.length ? `<div class="supply-ledger">${applications.map(item => `<div class="supply-entry">
        <strong>${safe(places[item.place].name)} · ${safe(item.role)}</strong>
        <small>${status[item.status]}${item.reviewerName ? ' · 由' + safe(item.reviewerName) + '审核' : ''} · ${compactDate(item.expires)}前有效</small>
        ${item.review ? `<small>审核人的发出录用概率 ${(item.review.probabilities['make-offer'] * 100).toFixed(1)}%</small>` : ''}</div>`).join('')}</div>` : '')
      + (decision ? `<details class="city-item"><summary>最近一次按日生涯决策 · ${decision.count} 项</summary>
        <p>选中 ${safe(decision.chosen ?? '')}</p>${decision.options.filter(item => item.probability > 0).slice(0, 6)
          .map(item => `<small>${safe(item.label)} ${(item.probability * 100).toFixed(1)}%</small>`).join('<br>')}</details>` : '')
      + (rows.length ? laborEntries(rows, false) : empty('暂无新的用工记录。'))
  }

  function life(resident) {
    const birthday = resident.birthDay >= 0 ? compactDate(resident.birthDay * DAY_MINUTES) : '开镇前'
    const entries = resident.timeline.map(item => `<li><div><strong>${safe(item.title)}</strong><small>${compactDate(item.time)}</small></div><p>${safe(item.detail)}</p></li>`).join('')
    const origin = resident.timeline.some(item => item.title === '出生') ? '' : `<li><div><strong>出生</strong><small>${birthday}</small></div></li>`
    const moods = [['心情', resident.mood.value], ['压力', resident.mood.stress], ['警觉', resident.mood.alarm ?? 0], ['担忧', resident.mood.worry ?? 0]]
    const memories = (resident.incidentMemory ?? []).slice().reverse().slice(0, 8)
    const pay = resident.career.lastPay
    const levy = resident.career.lastCivicLevy
    const plan = resident.career.familyPlan
    const support = resident.career.lastFamilySupport
    return `<div class="profile-card"><div class="identity">${portrait(resident)}<div><h3>${safe(resident.name)}</h3><p>${resident.age} 岁 · ${safe(resident.role)}</p></div></div></div>
      ${residentSummary(resident)}
      ${pay ? heading('最近收入', `<span class="section-meta">${compactDate(pay.time)} · 镇币</span>`)
        + `<div class="civic-stats">${stat(amount(pay.gross), '税前')}${stat(amount(pay.tax), '代扣税额')}${stat(amount(pay.net), '到账')}</div>
        <p class="network-note">${safe(pay.employer ?? '')}${pay.minutes ? ` · 计薪 ${number.format(Math.round(pay.minutes))} 分钟` : ''}${pay.due ? ` · 尚待 ${amount(pay.due)} 镇币` : ''}</p>` : ''}
      ${levy ? `<p class="network-note">${compactDate(levy.time)} · 已缴公共服务调节费 ${amount(levy.paid)} 镇币</p>` : ''}
      ${heading('情绪状态')}
      <div class="mood-meters">${moods.map(([label, value]) => `<div><span>${label}</span>${bar(value)}<b>${Math.round(value)}</b></div>`).join('')}</div>
      ${growthHistory(resident)}
      ${careerHistory(resident)}
      ${plan || support ? heading('家庭安排') : ''}
      ${plan ? `<details class="city-item"><summary>${safe(plan.chosen)} · ${compactDate(plan.time)}</summary>
        <p>住房供给系数 ${decimal.format(plan.outlook.housing)} · 家庭可用存款 ${amount(plan.outlook.liquid)} 镇币 · 压力 ${Math.round(plan.outlook.pressure)}</p>
        <p>${plan.outlook.care ? linkFacility(plan.outlook.care, '查看当时可用的托育站') : '当时附近暂缺可用托育名额'} · ${plan.outlook.support ? '符合家庭补助预算条件' : '按现有家庭收入安排'}</p>
        ${plan.options.map(option => `<small>${safe(option.label)} ${(100 * option.probability).toFixed(1)}% · 得分 ${option.score}</small>`).join('<br>')}</details>` : ''}
      ${support?.kind ? `<p class="network-note">${safe(support.kind)}到账 ${amount(support.paid)} 镇币 · ${compactDate(support.time)}</p>` : ''}
      ${memories.length ? `${heading('事件见闻')}<ol class="life-list">${memories.map(memory => `<li>
        <div><strong>${safe(memory.title)}</strong><small>${compactDate(memory.time)}</small></div>
        <p>${safe(memory.label)}${memory.sourceName ? ' · 从' + safe(memory.sourceName) + '听说' : ''}</p>
      </li>`).join('')}</ol>` : ''}
      ${heading('生涯轨迹')}<ol class="life-list">${entries}${origin}</ol>`
  }

  function familyPolicyPanel(policy) {
    const care = policy?.care
    const totals = state.urban.finance.ledger.totals
    const grants = ['孕产家庭补助', '婴幼儿照护补助', '托育家庭补助', '幼儿养育补助', '家庭安居补助']
    const paid = grants.reduce((sum, kind) => sum + (totals[kind]?.amount ?? 0), 0)
    const sites = new Map(care?.sites.map(site => [site.place, site]) ?? [])
    const rows = nurserySites.map(place => {
      const site = sites.get(place.id)
      const building = state.urban.projects.some(project => project.place === place.id && project.status === 'building')
      const status = site ? `${site.staff} 名照护员 · 已分配 ${site.enrolled}／${site.seats}` : building ? '施工中'
        : state.urban.assets[place.id].active ? '等待排班或供给' : '预留地'
      return `<div class="supply-entry">${linkFacility(place.id)}<small>${safe(status)}</small></div>`
    }).join('')
    return heading('家庭与托育', policy?.recovery ? tag('家庭支持启动', 'grass') : '')
      + `<div class="civic-stats">${stat(care?.enrolled ?? 0, '已分配托育名额')}${stat(care ? Math.max(0, care.preschool - care.enrolled) : 0, '待安排托育')}
        ${stat((state.urban.healthcare.prenatal ?? 0), '已完成孕期服务')}</div>
      <div class="supply-ledger">${rows}</div>
      <p class="network-note">家庭补助累计实付 ${amount(paid)} 镇币 · 镇内安居 ${number.format(policy?.moves ?? 0)} 户次</p>
      ${grants.some(kind => totals[kind]?.count) ? `<p class="network-note">${grants.filter(kind => totals[kind]?.count)
        .map(kind => `${kind} ${number.format(totals[kind].count)} 笔`).join(' · ')}</p>` : ''}`
  }

  function fertilityPanel(report) {
    const period = report.firstYear === report.lastYear ? `第 ${report.lastYear} 年` : `第 ${report.firstYear}–${report.lastYear} 年`
    const details = report.days ? `${period} · ${number.format(report.days)} 个统计日` : '等待首次按日结算'
    const rows = report.bands.filter(band => band.townTarget > 0 || band.births > 0).map(band => `<div class="system-row">
      <div><strong>${band.label}</strong><small>${band.townTarget ? `校准目标 ${decimal.format(band.townTarget)} · ` : ''}实际出生 ${number.format(band.births)} 人</small></div>
      <b>${band.rate === null ? '—' : decimal.format(band.rate)}<small>小镇实测</small></b></div>`).join('')
    return heading('生育率', `<span class="section-meta">${details}</span>`)
      + `<div class="civic-stats">${stat(report.tfr?.toFixed(2) ?? '—', '小镇总和生育率')}
        ${stat(fertilityReference.tfr.toFixed(2), `${fertilityReference.year} 年全球基准`)}</div>
        <p class="network-note">分年龄值以每千名同龄女性每年的活产数计。总和生育率至少累计一年后计算。</p>
        <div class="supply-ledger">${rows}</div>`
  }

  function population(tab) {
    const report = town.population()
    const tabs = paneTabs([['distribution', '人口分布'], ['deaths', '死亡报告'], ['sources', '数据口径']], tab, 'population-tab')
    const era = state.era
    const changes = report.total - report.original
    const policy = state.urban.populationPolicy
    const timeline = `
      <div class="population-hero">
        <div><strong>${number.format(report.total)}</strong><span>常住人口</span></div>
        ${tag(changes ? `较开局 ${changes > 0 ? '+' : ''}${changes}` : '开局 500 人', changes < 0 ? 'amber' : 'grass')}
      </div>
      <div class="civic-stats">${stat(report.births, '累计出生')}${stat(report.deaths, '累计死亡')}
        ${stat(report.naturalChange > 0 ? '+' + number.format(report.naturalChange) : report.naturalChange, '自然增减')}</div>
      ${report.arrivals ? `<p class="network-note">旧版存档累计曾迁入 ${number.format(report.arrivals)} 人。从此次加载起按封闭人口结算。</p>` : ''}
      <div class="era-control">${era ? `
        ${bar(percent(era.done / era.total))}
        <div><span>已结算 ${era.done}／${era.total} 天</span><button type="button" data-action="era-cancel">停止推演</button></div>` : `
        <div><strong>长期推演</strong><span>按日结算</span></div>
        <div class="era-options">${[[30, '1 个月'], [365, '1 年'], [3650, '10 年']].map(([days, name]) =>
          `<button type="button" data-action="era" data-value="${days}">+${name}</button>`).join('')}</div>`}</div>`
    if (tab === 'deaths') return timeline + tabs + deathList()
    if (tab === 'sources') return timeline + tabs + sourceNotes()
    const high = Math.max(1, ...report.bands.map(item => item.count))
    return timeline + tabs + `
      ${heading('封闭人口')}
      <p class="network-note">常住人口随出生和死亡变化。满 ${RETIREMENT_AGE} 岁退休，关键岗位提前安排接班。</p>
      ${fertilityPanel(report.fertility)}
      ${familyPolicyPanel(policy)}
      ${heading('年龄分布', `<span class="section-meta">平均 ${report.meanAge.toFixed(1)} 岁</span>`)}
      <div class="population-bars">${report.bands.map(item => `<div><span>${item.label}</span>${bar(100 * item.count / high)}<b>${item.count}</b></div>`).join('')}</div>
      ${heading('生活阶段')}
      <div class="role-breakdown">${Object.entries(report.roles).map(([role, count]) => `<div><span>${roleLabels[role] || role}</span><strong>${count}</strong></div>`).join('')}</div>
      <div class="population-details"><span>女性 ${report.women} · 男性 ${report.men}</span><span>有伴侣 ${report.married} 人 · 新登记 ${report.marriages} 对</span></div>
      ${heading('街区分布')}
      ${regionRows(report)}
      ${heading('当前情绪')}
      <div class="mood-breakdown">${Object.entries(report.moods).map(([mood, count]) => tag(`${safe(mood)} ${count}`, moodTone[mood] ?? 'grass')).join('')}</div>`
  }

  function deathList() {
    const reports = state.deathReports
    return heading('死亡报告', `<span class="section-meta">最新 ${reports.length}／100 份</span>`) + (reports.length
      ? `<div class="death-list">${reports.map(report => `<button type="button" data-action="death" data-value="${safe(report.id)}">
        <span><strong>${safe(report.name)} · ${report.age} 岁</strong><small>${compactDate(report.time)} · ${safe(report.cause)}</small></span>${icon('ChevronRight', 17)}
      </button>`).join('')}</div>`
      : empty('目前没有死亡报告。'))
  }

  function death(report) {
    const age = report.age === 0 ? '不足 1 岁' : report.age + ' 岁'
    const expiry = compactDate(report.time)
    return `<div class="death-hero"><span>${icon('FileText', 22)}</span><div><strong>${safe(report.name)}</strong><p>${age} · ${safe(report.sex)} · ${safe(report.role)}</p></div></div>
      <dl class="death-facts">
        <div><dt>去世时间</dt><dd>${expiry} · ${formatClock(report.time)}</dd></div>
        <div><dt>模拟死因</dt><dd>${safe(report.cause)}</dd></div>
        <div><dt>居住地</dt><dd>${safe(placeName(report.home))}</dd></div>
        <div><dt>事发地</dt><dd>${safe(placeName(report.location))}</dd></div>
        ${report.event ? `<div><dt>相关事件</dt><dd>${safe(report.event)}</dd></div>` : ''}
        <div><dt>基线来源</dt><dd>${safe(report.source)}</dd></div>
        <div><dt>当日综合模型概率</dt><dd>${(report.dailyRisk * 100).toFixed(5)}%</dd></div>
        <div><dt>镇上亲属</dt><dd>${safe(report.relatives.join('、') || '暂无记录')}</dd></div>
      </dl>
      ${report.timeline.length ? heading('近期生涯记录') + '<ol class="life-list">' + report.timeline.map(item => `<li><div><strong>${safe(item.title)}</strong><small>${compactDate(item.time)}</small></div><p>${safe(item.detail)}</p></li>`).join('') + '</ol>' : ''}`
  }

  function sourceNotes() {
    const fertility = { ...fertilityReference,
      note: `${fertilityReference.year} 年全球估计，每名女性 ${fertilityReference.tfr.toFixed(2)} 个活产。小镇在 ${conceptionMinAge}–${conceptionAgeLimit - 1} 岁的受孕年龄范围内按年龄别曲线校准。` }
    return `${heading('参考数据')}${[...populationSources, fertility].map(source =>
      `<article class="source-row"><p>${safe(source.note)}</p><a href="${safe(source.url)}" target="_blank" rel="noopener noreferrer">${safe(source.title)}${icon('ArrowRight', 13)}</a></article>`).join('')}
      ${heading('模拟口径')}
      <p class="population-explainer">死亡按日抽样。年龄段概率换成每日风险，扣除基础意外份额后，再根据健康、天气、交通和当日暴露合并。事故发生、管网故障、婚育意愿和工程进度使用模拟参数。长期推演按日结算，普通速度下逐分钟演算道路、活动和对话。</p>`
  }

  return { city, population, death, relations, life, residentSummary, projectDetails, facilityMaintenance, utilityPlant, facilityInventory }
}
