import { busRoute, cityPoint, closestStop, drivingMinutes, parkingBays, parkTrails, places, routeBetween, segmentAt } from './world-data.js';
import { DAY_MINUTES as DAY, INITIAL_POPULATION, RETIREMENT_AGE, YEAR_DAYS } from './demographic-rates.js';
import { deepen, lifeState, noteLife, populationReport, preparePopulationDay, randomSource, seedOpeningStaff, seedPopulation,
  seedRelations, setMood, settleMeasuredAttendance, settlePopulation, updateMood } from './population.js';
import { addRepairLabor, announceIncident, canTakeRepairShift, changeWeather, civicDay, civicTick, commission, createUrban, creditPlanning,
  currentEnvironment, loadRepairPart, openBusiness, operational, planningDuty, planningOffers, refreshPlanning,
  repairDriveTime, repairSupply, repairVanSpeed, resolveCompletedIncidents, weatherExposed } from './town-systems.js';
import { activeProjectTask, allowedSiteTime, claimProjectTask, creditProjectWork, deliverMaterial, initProjectWork, loadMaterial,
  orderMaterial, projectOffers, projectSupplyDemand, projectTrades, releaseProjectTask, summarizeProjectDay, validProjectTask } from './project-work.js';
import { maintainFacility, patrol, productionShift, productionSites, resources, runProduction, securityCondition } from './town-economy.js';
import { accountHouseholds, availableUtility, drawUtility, kitchenPower, poweredShelters, refillNetwork, reserveHouseholdPower, utilityFault, utilityStatus, waterPoints } from './utility-network.js';
import { availableFoodAmount, bagAmount, basketPrice, buyFood, cancelFoodDelivery, checkFoodStorage, claimFoodDelivery, closeDietDay, closeFoodDay, collectWater, combinePantry,
  cookingLimit, createFoodChain, deliverFood, disposeProvisions, eatPackedLunch, foodAmount, foodDeliveryOffers, foodStockAt, foodSupplyAlert, foodTarget, freshAmount, freshStockAt, hasCookingSupply,
  householdFoodMembers, initProvisions, loadFood, maintainHydration, mealContents, maxFoodPrice, packedAmount, packLunch, pantryAmount, pantryOwner, projectFoodPortion, putFoodAway,
  portionsNeedingCooking, putWaterAway, reserveWaterForCooking, runDailyFoodFreight, schoolLunchUseBy, startFoodDay, upgradeFoodChain } from './food-chain.js';
import { canAttendCampus, canTeach, careDuty, escortAge, guardiansOf, nurseryCapacity, projectSchoolHandoff, schoolDay } from './family-care.js';
import { careCapacity, careContext, careOffers, carePriority, careTransition, finishCare, hasCareOrder, initHealthcare,
  inpatientBeds, minimumVisitMinutes, provideCare, treatmentProgram, upkeepMedicalEquipment } from './healthcare.js';
import { checkInEvacuees, evacuationOffers, habitableHome, liveEvacuationCompanions, safeEmergencyHome, settleDailyEvacuation } from './emergency-housing.js';
import { healthSites, medicalPrograms, medicalStaffCan } from './care-data.js';
import { circulationTotal, clearDailySales, householdPurchase, settleHouseholdServices, transferEstate } from './town-finance.js';
import { closeLandUseDay, fileNuisanceComplaint, nuisanceAt, nuisanceComplaint } from './town-land-use.js';
import { decisionProfile, decisionTreeStats, nodeForAction, sharedCandidates } from './decision-library.js';
import { searchResident } from './resident-search.js';
import { residentPreferences } from './resident-preferences.js';
import { addGrowthExperience, developmentProfile, developmentStage, developmentTuning, growthEvent, growthOutcome,
  growthSince, initDevelopment, recordGrowthOutcome, seededUnit, settleGrowthDay } from './resident-development.js';
import { archiveDecision, attachDecisionTrace, learnedPreference, learnFromAction, peerTrigger, traceDecisionOption } from './decision-trace.js';
import { eventUtterances, incidentTopic, markIncident, responseActions, seeIncident } from './resident-incidents.js';
import { createModelRuntime, checkBinding } from './model-runtime.js';
import { addSolidWaste, buyHouseholdGood, cancelIndustry, chargeCar, claimIndustry, communicationOnline, deliverHouseholdToys, deliverIndustry, driveCar, driveState, drivingEnergy,
  goods, goodsMarkets, householdGoodQuantity, householdGoods, industryOffers, industryStock, loadIndustry, powerTransit, recoverLegacyWaste, roadworthyCar, runDailyIndustryFreight, sellVehicle,
  serviceCar, vehicleChargeCapacity, vehicleDealer, vehicleInStock, vehicleNeedsReplacement, vehiclePrice, vehicleServicePrice } from './urban-industry.js';
import { harborId, outsideAccount, outsideOpening } from './port-data.js';
import { advanceLabor, canLeadCareerTraining, createCareerPlanner, enforceRetirement, executeCareerAction, initCareer, scheduleBusinessOpening } from './career-market.js';
import { powerPlants, settleWatershed, storageLimits } from './urban-utilities.js';
import { upgradeHarbor } from './harbor.js';
import { createPopulationPolicy } from './population-policy.js';

const START_TIME = 515;
const MINUTES_PER_SECOND = 2.4;
const TICK = 1;
const WALK_SPEED = 1.7;
const CAR_SPEED = 5.6;
const BUS_CAPACITY = 20;
const MAX_FEED = 460;
const SAVE_VERSION = 17;
const CITY_LAYOUT = 1;
const CONVERSATION_TURN_MINUTES = 8;
const civicPlaces = Object.values(places).filter(place => place.service && !place.beds);
const productionSet = new Set(productionSites);
const workActions = new Set(['work', 'study', 'project', 'planning', 'patrol', 'food-haul', 'industry-haul']);
const independentTasks = new Set(['repair', 'patrol', 'project', 'planning', 'food-haul', 'industry-haul', 'draw-water', 'escort', 'care-escort', 'school-wait', 'packed-meal', 'evacuation']);
const busFare = seats => Math.round(2.5 * seats) / 100;
const roundTripFare = busFare(1) * 2;
const drivingReserve = 1.28;
const householdMenus = [
  { id: 'staple', stock: '备谷物和豆类主食', meal: '煮一顿谷物豆饭', cook: true, minutes: 24 },
  { id: 'protein', stock: '选买蛋奶鱼肉和豆类', meal: '做一顿蛋肉或豆类菜', cook: true, minutes: 34 },
  { id: 'produce', stock: '挑选当季蔬果', meal: '吃家里可直接食用的蔬果', cook: false, minutes: 13 },
  { id: 'sealed', stock: '储备密封即食餐', meal: '打开一份密封即食餐', cook: false, minutes: 10 },
];
const patrolStops = ['plaza', 'park_west', 'shops_east', 'market_south', 'north_school', 'freight_hub', 'waterworks'];
const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const hourOf = time => (time % DAY) / 60;
const dayOf = time => Math.floor(time / DAY);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const frontage = new Map(Object.values(places).map(venue => {
  const outwardX = Math.sin(venue.heading);
  const outwardZ = Math.cos(venue.heading);
  const columns = Math.floor(venue.width / 3);
  const depth = Math.min(4.7, distance(venue.entrance, venue.roadAccess) - 4.15);
  const spots = [];
  for (const out of [0.42, 1.76, 3.1, 4.44]) {
    if (out > depth && spots.length) break;
    for (let column = -columns; column <= columns; column += 1) {
      const along = (column + (out === 1.76 ? 0.42 : 0)) * 1.46;
      spots.push({ x: venue.entrance.x + outwardZ * along + outwardX * out,
        z: venue.entrance.z - outwardX * along + outwardZ * out });
    }
  }
  return [venue.id, spots];
}));
const trailsByPark = new Map(Object.values(places).filter(place => place.type === 'park').map(venue => {
  const cos = Math.cos(venue.heading);
  const sin = Math.sin(venue.heading);
  const trails = parkTrails(venue).map(trail => [venue.entrance, ...trail.map(([x, z]) => ({
    x: venue.x + x * cos + z * sin, z: venue.z - x * sin + z * cos,
  }))]);
  return [venue.id, trails.flatMap(trail => trail.slice(2, -1).map((_, index) => trail.slice(0, index + 3)))];
}));

const activities = {
  career: { duration: 16, fulfillment: 0 },
  work: { duration: 66, energy: -9, fulfillment: 30, social: 7 },
  study: { duration: 58, energy: -6, fulfillment: 32, social: 8 },
  meal: { duration: 24, hunger: -66, energy: 8, fulfillment: 5 },
  'packed-meal': { duration: 17, hunger: -65, energy: 7, fulfillment: 6 },
  rest: { duration: 58, energy: 49, health: 9 },
  sleep: { duration: 170, energy: 82, health: 18, hunger: 4 },
  leisure: { duration: 34, energy: -2, fulfillment: 26, health: 10 },
  errand: { duration: 28, fulfillment: 18 },
  health: { duration: 32, health: 42, energy: 10 },
  invite: { duration: 23, social: 34, fulfillment: 12 },
  visit: { duration: 31, social: 39, fulfillment: 14 },
  opportunity: { duration: 33, social: 32, fulfillment: 20 },
  repair: { duration: 29, energy: -9, fulfillment: 30, social: 9 },
  support: { duration: 29, social: 36, fulfillment: 22, health: 5 },
  project: { duration: 74, energy: -13, fulfillment: 34, social: 7 },
  planning: { duration: 41, energy: -7, fulfillment: 30, social: 6 },
  patrol: { duration: 39, energy: -9, fulfillment: 29, social: 10 },
  shop: { duration: 15, fulfillment: 9 },
  'store-food': { duration: 6, fulfillment: 7 },
  development: { duration: 16, fulfillment: 12 },
  escort: { duration: 4, fulfillment: 12, social: 6 },
  'care-escort': { duration: 27, fulfillment: 12, social: 6, energy: -5 },
  evacuation: { duration: 12 },
  'school-wait': { duration: 12, social: 4, energy: 2 },
  'food-haul': { duration: 14, energy: -7, fulfillment: 27 },
  'industry-haul': { duration: 12, energy: -8, fulfillment: 28 },
  'draw-water': { duration: 10, fulfillment: 8 },
  charge: { duration: 24, energy: 23, fulfillment: 9 },
};
const eventTemplates = {
  market: { place: 'market', label: '街坊集市', detail: '摊主在集市准备了时令小吃，也欢迎居民来帮忙布置。', duration: 200, needs: { hunger: -24, social: 28 } },
  festival: { place: 'plaza', label: '广场联欢', detail: '广场开放了一个自由交流的聚会，居民可以参加或邀请朋友。', duration: 220, needs: { social: 44, fulfillment: 26 } },
  clinic: { place: 'hospital', label: '社区义诊', detail: '医院开放社区义诊。接诊需要在岗医护、水电和耗材。', duration: 210, needs: {} },
};
const placeByInterest = [
  { match: /书|读|历史|写作|诗/, place: 'library', label: '看看新到的书' },
  { match: /花|种|园艺|植物|手工|木工/, place: 'garden', label: '在花园做手工、照料植物' },
  { match: /烘焙|美食|厨|甜点|做菜/, place: 'bakery', label: '去面包房研究新口味' },
  { match: /摄影|运动|跑|骑|散步|观鸟|钓鱼/, place: 'park', label: '到公园走走' },
  { match: /咖啡|音乐|棋|绘画|手绘/, place: 'cafe', label: '在咖啡馆享受兴趣时间' },
];
const hobbyIdeas = {
  阅读: '找本书看看', 摄影: '拍几张小镇的照片', 跑步: '跑两圈', 园艺: '看看花苗',
  烘焙: '试试新口味的面包', 绘画: '找个地方画速写', 音乐: '坐下来听会儿音乐',
  手作: '看看别人做的小玩意', 运动: '活动活动筋骨', 美食: '尝点新菜',
  散步: '慢慢走一圈', 棋艺: '找人下一局棋', 公益: '问问街坊有什么需要帮忙的',
  自然: '看看植物又长高了没有', 咖啡: '尝一杯今天的咖啡', 科学: '翻翻有趣的科普书',
};

function greetingAt(first, second, venue, familiar) {
  if (venue.type === 'home') return `${second.name}，现在有空聊两句吗？`;
  if (venue.id === 'hospital' && first.work === venue.id && second.work === venue.id) {
    return `${second.name}，你今天也在医院值班呀。`;
  }
  if (venue.id === 'school' && second.activityKind === 'study') {
    return `${second.name}，今天是来上课的吧？`;
  }
  return familiar ? `${second.name}，刚好在${venue.name}遇到你。` : `${second.name}，你好呀。你也来${venue.name}？`;
}

function replyAboutPlans(resident, recommendation) {
  const currentPlan = {
    work: '我这边还得忙一会儿',
    study: '我得先上完课',
    meal: '我先吃完这顿',
    health: '我得先把检查做完',
    errand: '我还得把东西买齐',
  }[resident.activityKind];
  if (!recommendation) return currentPlan ? `${currentPlan}，你今天有什么安排？` : '正好有空，想听听你今天打算做什么。';
  if (currentPlan) return `${currentPlan}，忙完了我也想试试。`;
  if (resident.needs.hunger >= 65) return '听起来不错。我先找点吃的，回头再安排。';
  return '好呀。我把这个地方记下了，有空再来转转。';
}

function conversationLines(first, second, venue, familiar, topic, destination, startTime) {
  const idea = hobbyIdeas[topic] ?? (topic ? `聊聊${topic}` : '看看镇上有什么新活动');
  const here = destination?.id === venue.id;
  const lines = destination ? [
    [first.id, here
      ? `${second.name}，下次有空可以再来${destination.name}转转。`
      : `${second.name}，${familiar ? '空了去' : '有空可以去'}${destination.name}转转。`],
    [second.id, replyAboutPlans(second, true)],
    [first.id, `在${here ? '这儿' : '那儿'}可以${idea}。下回见面再聊！`],
  ] : [
    [first.id, greetingAt(first, second, venue, familiar)],
    [second.id, replyAboutPlans(second, false)],
    [first.id, `还没定。等空下来，我想${idea}。`],
  ];
  return lines.map(([residentId, text], index) => ({
    residentId, text,
    startTime: startTime + index * CONVERSATION_TURN_MINUTES,
    endTime: startTime + (index + 1) * CONVERSATION_TURN_MINUTES,
  }));
}

function drift(needs, minutes, time) {
  return {
    energy: clamp(needs.energy - (hourOf(time) >= 22 ? 0.24 : 0.13) * minutes),
    hunger: clamp(needs.hunger + 0.145 * minutes),
    social: clamp(needs.social - 0.11 * minutes),
    fulfillment: clamp(needs.fulfillment - 0.09 * minutes),
    health: clamp(needs.health - ((needs.energy < 20 ? 0.046 : 0.010) + (needs.hunger > 89 ? 0.017 : 0)) * minutes),
  };
}

function applyEffects(needs, effects) {
  return {
    energy: clamp(needs.energy + (effects.energy ?? 0)),
    hunger: clamp(needs.hunger + (effects.hunger ?? 0)),
    social: clamp(needs.social + (effects.social ?? 0)),
    fulfillment: clamp(needs.fulfillment + (effects.fulfillment ?? 0)),
    health: clamp(needs.health + (effects.health ?? 0)),
  };
}

function utility(needs, weights) {
  const satisfaction = value => value - value * value / 200;
  return weights.energy * satisfaction(needs.energy)
    + weights.hunger * satisfaction(100 - needs.hunger)
    + weights.social * satisfaction(needs.social)
    + weights.fulfillment * satisfaction(needs.fulfillment)
    + weights.health * satisfaction(needs.health);
}

function createResident(profile, index, seed, time = START_TIME, atHome = false) {
  const random = randomSource(seed + (index + 1) * 238481);
  const location = !atHome && index % 5 === 1 && profile.work && profile.age >= escortAge ? profile.work : profile.home;
  const entrance = places[location].entrance;
  const weights = {
    energy: 0.9 + random() * 0.52,
    hunger: 0.95 + random() * 0.48,
    social: 0.85 + random() * 0.75,
    fulfillment: 0.92 + random() * 0.55,
    health: 0.8 + random() * 0.55,
  };
  return {
    ...profile, ...lifeState(profile), random, weights, location, destination: location, mode: 'idle',
    x: entrance.x + Math.cos(index * 2.4) * (0.8 + random() * 2.25),
    z: entrance.z + Math.sin(index * 2.4) * (0.8 + random() * 1.65),
    heading: random() * Math.PI * 2,
    needs: {
      energy: 49 + random() * 48,
      hunger: 26 + random() * 59,
      social: 25 + random() * 60,
      fulfillment: 22 + random() * 54,
      health: 62 + random() * 35,
    },
    activity: '筹划今天',
    activityKind: 'idle',
    activityUntil: time,
    trip: null, parking: null,
    action: null,
    chatUntil: 0, contactAt: time + random() * 50,
    relationships: Object.fromEntries((profile.friendIds ?? []).map(id => [id, 30 + Math.round(random() * 35)])),
    opportunities: [],
    attended: [],
    jobMinutes: 0,
    jobDay: 0,
    lastAction: null,
    lastInviteAt: time - 220,
    transitPreference: random(),
    plan: null,
    tree: null,
    decisionSequence: 0,
    shiftPreference: random(),
  };
}

function action(id, label, kind, destination, more = {}) {
  const { duration, ...effects } = activities[kind];
  return { id, label, kind, destination, duration, effects, source: '自主安排', ...more };
}

export function createSimulation(seed = 14573, saved = null, { inspectDecision } = {}) {
  const state = {};
  const random = randomSource(seed);
  let accumulator = 0;
  let nextId = 0;
  let nextContactAt = START_TIME;
  let blocked = new Set();
  let routeRevision = -1;
  let busPositions = [];
  let busLoads = [];
  const socialMemory = new Map();
  const residentById = new Map();
  const distanceCache = new Map();
  const venueIndex = new Map();
  const parkingIndex = new Map();
  const present = new Map();
  const campusChildren = new Map();
  const lookup = id => residentById.get(id);
  const modelRuntime = createModelRuntime();
  const modelPending = new Map();
  let allowExternal = false;
  let nextIncidentPass = 0;

  function record(kind, title, detail, residentIds = [], attributes = {}) {
    const entry = { id: `log-${++nextId}`, time: state.time, kind, title, detail, residentIds, ...attributes };
    state.events.unshift(entry);
    if (state.events.length > MAX_FEED) state.events.pop();
    if (['town', 'project', 'incident', 'weather', 'life', 'death', 'event'].includes(kind) || entry.incidentId) {
      state.chronicle.unshift(entry);
      if (state.chronicle.length > 180) state.chronicle.pop();
    }
    return entry;
  }

  function milestone(person, title, detail, ids = [person.id]) {
    noteLife(person, state.time, title, detail);
    record('life', `${person.name} · ${title}`, detail, ids);
  }

  function parkingAt(placeId, ownerId) {
    if (!parkingIndex.has(placeId)) {
      const entrance = places[placeId].entrance;
      const nearby = parkingBays.map(bay => ({ bay, length: distance(entrance, bay) }))
        .filter(item => item.length < 29).sort((a, b) => a.length - b.length).map(item => item.bay);
      parkingIndex.set(placeId, nearby);
    }
    const occupied = new Set();
    for (const person of state.residents) {
      if (person.id === ownerId) continue;
      if (person.parking?.slot) occupied.add(person.parking.slot);
      if (person.trip?.parking?.slot) occupied.add(person.trip.parking.slot);
    }
    const bay = parkingIndex.get(placeId).find(item => !occupied.has(item.id) && !blocked.has(item.segmentId));
    if (!bay) return null;
    return { x: bay.x, z: bay.z, heading: bay.heading, roadAccess: bay.roadAccess,
      place: placeId, slot: bay.id, segmentId: bay.segmentId };
  }

  function add(profile, atHome) {
    const identity = Number(profile.id.slice(1)) || state.residents.length;
    const resident = createResident(profile, identity, seed, state.time, atHome);
    const opening = state.time === START_TIME;
    const newborn = !opening && resident.age === 0 && resident.birthDay === dayOf(state.time);
    initDevelopment(resident, state.time, seed, newborn);
    if (resident.age < 3) {
      resident.interests = [];
      resident.interestPlaces = [];
      resident.weights = { energy: 1.16, hunger: 1.24, social: 1.09, fulfillment: 1.11, health: 1.02 };
      if (newborn) resident.needs = { energy: 66, hunger: 54, social: 47, fulfillment: 42, health: 82 };
    }
    if (!opening) resident.career.savings = 0;
    initProvisions(resident, state.time, opening);
    initHealthcare(resident);
    if (!opening) initCareer(resident);
    if (resident.car) resident.parking = parkingAt(resident.home, resident.id);
    state.residents.push(resident);
    residentById.set(resident.id, resident);
    return resident;
  }

  function remove(person) {
    unlinkEscort(person);
    unlinkCareEscort(person, person.trip?.option ?? person.action);
    unlinkEvacuation(person);
    releaseProjectTask(context, person, true);
    cancelFoodDelivery(state, person, true);
    cancelIndustry(state, person, true);
    modelRuntime.cancel(person.id);
    modelPending.delete(person.id);
    const heir = [person.partnerId, ...person.children, ...person.parents].map(id => residentById.get(id)).find(candidate => candidate && candidate !== person);
    transferEstate(state, person, heir);
    if (heir?.home === person.home) combinePantry(person, heir, state.time, state);
    disposeProvisions(state, person);
    state.residents.splice(state.residents.indexOf(person), 1);
    residentById.delete(person.id);
    for (const asset of Object.values(state.urban.assets)) {
      if (asset.ownerId === person.id) asset.ownerId = null;
    }
    if (state.selectedId === person.id) state.selectedId = state.residents[0]?.id ?? null;
    if (state.followingId === person.id) state.followingId = null;
  }

  function rehouse(placeId) {
    const target = places[placeId];
    const candidates = state.residents.filter(person => places[person.home].district === target.district && person.age >= 23)
      .sort((a, b) => distance(places[b.home], target) - distance(places[a.home], target));
    let moved = 0;
    for (const person of candidates) {
      if (person.home === placeId || moved >= 11) continue;
      const oldHome = person.home;
      const family = [person, residentById.get(person.partnerId),
        ...person.children.map(id => residentById.get(id)).filter(child => child?.age < 18)]
        .filter(member => member?.home === oldHome);
      if (moved + family.length > 14) continue;
      for (const member of family) {
        member.home = placeId;
        if (member.age < escortAge && member.location !== member.home && !['school', 'walking'].includes(member.schoolCare?.phase)) {
          member.schoolCare = { ...member.schoolCare, phase: 'stranded', claim: null, note: '搬家后需要监护人陪同前往新居' };
          member.activityUntil = state.time;
        }
      }
      moved += family.length;
      setMood(person, 8, -6, '搬进新居');
      milestone(person, '搬家', `家人搬到${target.name}。`, family.map(member => member.id));
    }
  }

  function publishProjectOrders() {
    for (const resident of state.residents) {
      if (resident.mode !== 'idle' || ['sleep', 'health', 'repair', 'project'].includes(resident.activityKind)
        || !projectTrades(resident).length) continue;
      resident.activityUntil = Math.min(resident.activityUntil, state.time + 5 + resident.random() * 12);
    }
  }

  const context = { state, random, record, milestone, add, remove, rehouse, onIncident: handleIncident,
    reassignIncident: dispatch, onProject: publishProjectOrders, commission: project => commission(context, project),
    lookup: id => residentById.get(id), routeDistance, employmentCommute, openBusiness: person => openBusiness(context, person),
    careerSiteOpen: (id, time) => operational(state, id, time),
    scheduleOwnership: (owner, id) => scheduleBusinessOpening(context, owner, id),
    employmentBusy: person => !state.era && (person.trip || ['escort', 'repair', 'food-haul', 'industry-haul', 'project'].includes(person.action?.kind)
      || person.action?.id === 'school-duty'
      || canTeach(person) && person.location === person.work && campusChildren.has(person.work) && !schoolStaffAt(person.work, person.id)),
    releaseEmployment: person => {
      releaseProjectTask(context, person);
      cancelFoodDelivery(state, person);
      cancelIndustry(state, person);
      if (person.action) finishActivity(person, true);
      person.activityUntil = state.time + TICK;
    },
    homeCare: (person, child, time, minutes) => {
      if (!state.era && (person.location !== child.home || child.location !== child.home || child.mode !== 'idle')) return false;
      supportChild(person, child, time, 'watch', minutes, Boolean(state.era));
      return true;
    },
  };
  const careerPlan = createCareerPlanner(context);

  function venueChoices(home) {
    if (!venueIndex.has(home)) {
      const sorted = civicPlaces.slice().sort((a, b) => distance(a, places[home]) - distance(b, places[home]));
      const kinds = {};
      for (const place of sorted) (kinds[place.service] ??= []).push(place.id);
      venueIndex.set(home, kinds);
    }
    return venueIndex.get(home);
  }

  function rebuildPresence() {
    present.clear();
    for (const resident of state.residents) {
      if (resident.mode !== 'idle') continue;
      if (!present.has(resident.location)) present.set(resident.location, []);
      present.get(resident.location).push(resident);
    }
  }

  function staffedAt(id, time, qualified) {
    return (present.get(id) ?? []).some(person => person.location === id && person.work === id
      && person.mode === 'idle' && person.activityKind === 'work' && person.activityStarted <= time
      && person.activityUntil > time && person.chatUntil <= time && (!qualified || qualified(person)));
  }

  function careerRoster(people, eligible) {
    const roster = new Map();
    for (const person of people) {
      if (!person.work || !['worker', 'owner'].includes(person.kind) || !eligible(person)) continue;
      if (!roster.has(person.work)) roster.set(person.work, []);
      roster.get(person.work).push(person);
    }
    return roster;
  }

  function canSupervise(person, id, except, onDuty) {
    return person.id !== except && canTeach(person) && person.work === id
      && person.mode === 'idle' && person.location === id && person.needs.health >= 35
      && (!onDuty || ['work', 'school-duty'].includes(person.action?.id) || person.activityKind === 'work');
  }

  function schoolStaffAt(id, except, onDuty = false) {
    return present.get(id)?.find(person => canSupervise(person, id, except, onDuty));
  }

  function refreshCampus() {
    campusChildren.clear();
    for (const child of state.residents) {
      if (child.schoolCare?.phase !== 'school') continue;
      const id = child.schoolCare.school;
      campusChildren.set(id, (campusChildren.get(id) ?? 0) + 1);
    }
  }

  function syncHouseholdPantries() {
    for (const person of state.residents) combinePantry(person, pantryOwner(person, lookup), state.time, state);
  }

  function publish(kind, input = {}) {
    const template = eventTemplates[kind] ?? eventTemplates.festival;
    const place = places[input.placeId] ? input.placeId : template.place;
    if (!places[place] || !state.urban.assets[place]?.active) return null;
    const event = {
      id: `event-${++nextId}`,
      kind,
      place,
      label: input.label || template.label,
      start: state.time,
      end: state.time + template.duration,
      effects: template.needs,
    };
    state.communityEvents.unshift(event);
    record('event', event.label, template.detail);
    for (const resident of state.residents) {
      if (resident.mode === 'idle' && distance(resident, places[place]) < 66 && (!resident.action || ['leisure', 'errand'].includes(resident.action.kind))) {
        resident.activityUntil = Math.min(resident.activityUntil, state.time + 2 + resident.random() * 5);
      }
    }
    return event;
  }

  function carVehicle(resident) {
    const driving = resident.mode === 'car' && resident.trip?.phase !== 'freight';
    const pose = driving ? resident : resident.parking;
    return {
      id: `car-${resident.id}`, kind: 'car', x: pose.x, z: pose.z, heading: pose.heading,
      color: resident.color, stopId: null, passengers: driving ? [resident.id, ...escortedRiders(resident)] : [], parked: !driving,
    };
  }

  function syncVehicles() {
    const previous = new Map((state.vehicles ?? []).map(vehicle => [vehicle.id, vehicle]));
    const riders = Array.from({ length: busRoute.busCount }, () => []);
    for (const resident of state.residents) {
      if (resident.mode === 'bus' && resident.trip) riders[resident.trip.journey.bus].push(resident.id, ...escortedRiders(resident));
    }
    const trucks = state.residents.filter(person => ['freight', 'service-van'].includes(person.trip?.phase)).map(person => ({
      id: person.trip.truck, kind: 'truck', x: person.x, z: person.z, heading: person.heading,
      color: person.trip.phase === 'service-van' ? '#d6aa55' : { 'food-haul': '#629764', 'industry-haul': '#648395' }[person.trip.option.kind] ?? '#c18a53',
      passengers: [person.id], parked: false,
    }));
    state.vehicles = busPositions.map((bus, index) => ({
      id: `${busRoute.id}-${index}`, kind: 'bus', x: bus.x, z: bus.z, heading: bus.angle,
      color: ['#e7993b', '#65a8a2', '#d97865', '#dcb86e', '#5f90b3', '#9a86ad'][index], stopId: bus.stopId, passengers: riders[index],
    })).concat(state.residents.filter(item => item.parking).map(carVehicle), trucks).map(vehicle => {
      const prior = previous.get(vehicle.id);
      return { ...vehicle, prevX: prior?.x ?? vehicle.x, prevZ: prior?.z ?? vehicle.z, prevHeading: prior?.heading ?? vehicle.heading };
    });
    state.busLoads = riders.map(list => list.length);
  }

  function syncRouteClosures() {
    if (routeRevision !== state.urban.revision) {
      routeRevision = state.urban.revision;
      if (blocked.size !== state.urban.blocked.length || state.urban.blocked.some(id => !blocked.has(id))) distanceCache.clear();
      blocked = new Set(state.urban.blocked);
    }
  }

  function prepareTransit(minutes = 0) {
    syncRouteClosures();
    const transit = state.urban.industry.services.transit;
    state.busRate = busRoute.available(blocked)
      ? state.urban.weather.speed * (0.46 + transit * 0.0054) * powerTransit(state, minutes, busRoute.busCount) : 0;
    state.busClock += minutes * state.busRate;
    busPositions = Array.from({ length: busRoute.busCount }, (_, index) => busRoute.positionAt(state.busClock, index));
    busLoads = busPositions.map((_, index) => state.busLoads?.[index] ?? 0);
  }

  function routeDistance(from, to, mode = 'walk') {
    syncRouteClosures();
    if (typeof from !== 'string' || typeof to !== 'string') return routeBetween(from, to, mode, blocked).distance;
    const key = `${mode}:${from}:${to}`;
    if (!distanceCache.has(key)) distanceCache.set(key, from === to ? 0 : routeBetween(from, to, mode, blocked).distance);
    return distanceCache.get(key);
  }

  function transitBetween(from, to, clock, rate, outside) {
    const lines = outside ? busRoute.lines : [busRoute.lines[0]];
    let best;
    for (const line of lines) {
      const departure = closestStop(from, line);
      const arrival = closestStop(to, line);
      if (departure.id === arrival.id) continue;
      const first = routeDistance(from, departure.id) / WALK_SPEED;
      const last = routeDistance(arrival.id, to) / WALK_SPEED;
      if (!Number.isFinite(first + last)) continue;
      const journey = busRoute.trip(departure.id, arrival.id, clock + first * rate + TICK, line.name);
      const duration = (journey.arriveAt - clock) / rate + last;
      if (journey.wait / rate > (outside ? 95 : 47) || duration >= (best?.duration ?? Infinity)) continue;
      best = { departure, arrival, journey, duration };
    }
    return best;
  }

  function suburbanCommute(person, work) {
    const { home } = person;
    const length = routeDistance(home, work);
    const walking = { minutes: length / 2.2, mode: 'walk', length };
    if (!places[work].urbanExtension && !places[home].urbanExtension || !Number.isFinite(length)) return walking;
    const weather = state.urban.weather.speed;
    let best = walking;
    if (person.car && roadworthyCar(state, person)) {
      const road = routeBetween(home, work, 'car', blocked);
      const minutes = drivingMinutes(road, CAR_SPEED, weather);
      if (driveState(person).charge >= drivingEnergy(road.distance * 2) && minutes < best.minutes) {
        best = { minutes, mode: 'car', length: road.distance };
      }
    }
    const rate = (state.urban.industry.services.traction ?? 1) * weather;
    if (rate > 0.4 && busRoute.available(blocked) && person.career.savings >= roundTripFare) {
      for (const minute of [385, 425, 465]) {
        const bus = transitBetween(home, work, dayOf(state.time) * DAY + minute, rate, true);
        if (bus && bus.duration < best.minutes) best = { minutes: bus.duration, mode: 'bus', length };
      }
    }
    return best;
  }

  function employmentCommute(person, work) {
    return suburbanCommute(person, work).minutes * 2.2;
  }

  function settleCommute(person, journey) {
    if (journey.mode === 'car') driveCar(person, journey.length * 2);
    if (journey.mode === 'bus' && person.career.savings >= roundTripFare) {
      householdPurchase(state, person, 'transit_depot', roundTripFare, '公交车票', 2);
    }
  }

  function vehicleShift() {
    const day = dayOf(state.time);
    const { services } = state.urban.industry;
    if (services.garageShift?.day !== day) {
      const staff = state.residents.filter(person => person.work === vehicleDealer && ['worker', 'owner'].includes(person.kind)
        && person.needs.health >= 38 && !(person.medicalLeaveDay > day));
      services.garageShift = { day, residentId: staff.length ? staff[day % staff.length].id : null };
    }
    return services.garageShift.residentId;
  }

  function withinShift(resident, hour) {
    if (resident.kind === 'student') return hour >= 7.5 && hour < 16.3;
    if (resident.work === vehicleDealer) return resident.id === vehicleShift() && hour >= 13 && hour < 19;
    if (resident.work === harborId) return hour >= 6 && hour < (state.urban.harbor.order ? 22 : 19);
    if (resident.career.flexible) return hour >= 9 && hour < 15;
    const service = places[resident.work]?.service;
    const preference = resident.shiftPreference ?? 0.5;
    if (resident.work === 'hospital' && preference < 0.24) return hour >= 20 || hour < 7;
    if (['health', 'meal', 'diagnostics', 'pharmacy'].includes(service) && preference < 0.43) return hour >= 12 && hour < 22;
    if (service === 'repair' && preference < 0.19 && state.urban.incidents.length) return true;
    return hour >= 7 && hour < 19;
  }

  const kitchenReady = (situation, projected) => hasCookingSupply(situation.homePower, situation.homeWater,
    projected.homeWater + projected.water);

  const retailFood = (projected, id) => projected.food.retail[id] ?? state.urban.food.sites[id]?.batches ?? [];
  const foodSummaries = new WeakMap();

  function foodSummary(food, time) {
    const cached = foodSummaries.get(food);
    if (cached && time >= cached.time && time < cached.nextExpiry) return cached.summary;
    let nextExpiry = Infinity;
    for (const stock of [food.pantry, food.bag, food.packed]) {
      for (const batch of stock) if (batch.expires > time) nextExpiry = Math.min(nextExpiry, batch.expires);
    }
    const summary = {
      food, pantry: availableFoodAmount(food.pantry, time), bag: availableFoodAmount(food.bag, time),
      freshPantry: availableFoodAmount(food.pantry, time, true), freshBag: availableFoodAmount(food.bag, time, true),
      packed: availableFoodAmount(food.packed, time),
    };
    foodSummaries.set(food, { time, nextExpiry, summary });
    return summary;
  }

  const careTravelMinutes = length => length / (WALK_SPEED * state.urban.weather.speed);

  function escortTravelTime(resident, from, to, carPlace) {
    const length = routeDistance(from, to);
    const car = driveState(resident);
    const driving = length > 34 && carPlace && routeDistance(from, carPlace) < 18
      && roadworthyCar(state, resident) && car.charge >= drivingEnergy(length) * drivingReserve;
    return length / ((driving ? 3.2 : WALK_SPEED) * state.urban.weather.speed);
  }

  const childInPlan = (projected, child) => projected.children?.[child.id] ?? child;
  const childAtHome = (resident, child) => child?.mode === 'idle' && child.location === resident.home && !child.onRoad
    && !['walking', 'school', 'stranded'].includes(child.schoolCare?.phase);

  function campusCount(projected, campus) {
    let count = campusChildren.get(campus) ?? 0;
    if (projected.children) for (const child of Object.values(projected.children)) {
      const atCampus = care => care?.phase === 'school' && care.school === campus;
      count += Number(atCampus(child.schoolCare)) - Number(atCampus(lookup(child.id)?.schoolCare));
    }
    return count;
  }

  function schoolDuties(resident, projected, situation) {
    if (!situation.escortDependents.length) return [];
    if (!situation.duties.has(projected)) {
      const duties = projected.needs.health < 42 || resident.medicalLeaveDay > dayOf(projected.time) ? []
        : situation.escortDependents.flatMap(({ child, alternatives }) => {
          const duty = schoolDuty(childInPlan(projected, child), projected.time, resident, projected);
          return duty ? [{ ...duty, alternatives }] : [];
        });
      situation.duties.set(projected, duties);
    }
    return situation.duties.get(projected);
  }

  function escortLegs(resident, projected, kind, campus, home, ready) {
    const drop = kind === 'drop';
    const from = drop ? home : campus;
    const to = drop ? campus : home;
    const first = escortTravelTime(resident, projected.location, from, projected.carPlace);
    const second = escortTravelTime(resident, from, to, projected.carPlace);
    const handoff = projected.time + first + (drop ? second : 0);
    const arrival = Math.max(ready, handoff);
    return { handoff, arrival, travel: arrival - projected.time + (drop ? 0 : second) };
  }

  function schoolOptions(resident, projected, situation) {
    const at = projected.time;
    return schoolDuties(resident, projected, situation).flatMap(duty => {
      const { kind, child, place, ready, due, emergency, alternatives } = duty;
      const safeReturn = kind === 'drop' || !unsafeEscortHome(child);
      const home = safeReturn ? child.home : place;
      const { handoff, arrival, travel } = escortLegs(resident, projected, kind, place, home, ready);
      if (!Number.isFinite(travel) || handoff + 15 < ready) return [];
      if (kind === 'drop' && (arrival >= due || !situation.isOpen(place, arrival))) return [];
      const label = kind === 'drop' ? `送${child.name}去${places[place].name}`
        : !safeReturn ? `到${places[place].name}接管${child.name}的照护`
        : kind === 'recover' ? `去接暂时离开照护的${child.name}` : `去${places[place].name}接${child.name}回家`;
      const source = kind === 'drop' ? `${child.name}已到入园或上学年龄，今天需要监护人交接`
        : !safeReturn ? '住处暂不安全，先由监护人到场照护，再另行安置'
        : kind === 'recover' ? `${child.name}在等监护人接回` : emergency ? `${child.name}需要提前接回` : `${child.name}正在校内，已进入放学接回时段`;
      return [action(`school-${kind}:${child.id}`, label, 'escort', place, {
        nodeId: `school-${kind}`, source, escortChild: child.id, escortName: child.name, escortAge: child.age, escortStage: kind,
        escortSchool: place, escortHome: home, escortSafeReturn: safeReturn, ready, due, emergency, alternatives,
        trigger: kind === 'pickup' ? child.schoolCare?.drop?.trigger : undefined,
        bonus: (kind === 'drop' ? 101 : 133) + (emergency ? 24 : 0) + Math.min(32, Math.max(0, (arrival - due + 32) * 1.15))
          - (withinShift(resident, hourOf(at)) && resident.work && alternatives ? 14 : 0),
      })];
    });
  }

  const urgentChildCare = (child, time) => child.needs.health < 55 || child.exposure.injury >= 12 || child.medical?.order?.expires > time;
  const needsChildCare = (child, time) => urgentChildCare(child, time) || child.needs.health < 68 || child.exposure.injury >= 6
    || child.age >= 3 && child.needs.health < 86 && child.medical.nextScreen <= time;

  function carePickup(child, time) {
    if (child.age >= escortAge || child.healthTrip?.guardian || child.healthTrip?.retryAt > time
      || child.evacuation || child.schoolCare?.claim || child.mode !== 'idle' || child.onRoad) return null;
    if (child.schoolCare?.phase === 'school') {
      return (child.needs.health < 48 || child.exposure.injury > 21) && schoolStaffAt(child.location, null, true)
        ? child.location : null;
    }
    return childAtHome(child, child) && !unsafeEscortHome(child) ? child.home : null;
  }

  function careEscortTrip(adult, projected, pickup, clinic, home) {
    const meetAt = projected.time + escortTravelTime(adult, projected.location, pickup, projected.carPlace);
    const arrival = meetAt + escortTravelTime(adult, pickup, clinic, projected.carPlace);
    const returnTravel = escortTravelTime(adult, clinic, home, projected.carPlace);
    return { meetAt, arrival, returnTravel };
  }

  function childCareContext(child, adult, pickup, situation) {
    const key = `${child.id}:${pickup}`;
    if (!situation.childCare.has(key)) {
      situation.childCare.set(key, careContext(state, { ...child, location: pickup, car: adult.car }, routeDistance,
        (id, program) => staffedAt(id, state.time, person => medicalStaffCan(person, id, program)), careTravelMinutes));
    }
    return situation.childCare.get(key);
  }

  function childCareOptions(adult, projected, situation) {
    if (projected.needs.health < 42 || adult.medicalLeaveDay > dayOf(projected.time)) return [];
    return situation.dependents.flatMap(dependent => {
      const child = childInPlan(projected, dependent);
      if (!needsChildCare(child, projected.time)) return [];
      const pickup = carePickup(child, projected.time);
      if (!pickup) return [];
      const meetAt = projected.time + escortTravelTime(adult, projected.location, pickup, projected.carPlace);
      if (!Number.isFinite(meetAt)) return [];
      const medical = { time: meetAt, needs: child.needs, medical: child.medical };
      const context = childCareContext(child, adult, pickup, situation);
      return careOffers(child, medical, context, situation.isOpen, { alternatives: true }).flatMap(visit => {
        const { arrival, returnTravel } = careEscortTrip(adult, projected, pickup, visit.destination, child.home);
        const end = arrival + visit.duration;
        if (!Number.isFinite(end + returnTravel) || !situation.isOpen(visit.destination, arrival)
          || !situation.isOpen(visit.destination, end) || visit.expires && end >= visit.expires) return [];
        return [action(`care-escort:${child.id}:${visit.id}`, `陪${child.name}去${places[visit.destination].name} · ${medicalPrograms[visit.medicalProgram].name}`,
          'care-escort', visit.destination, { nodeId: 'care-escort', careChild: child.id, carePickup: pickup, careSite: visit.destination,
            careStage: 'meet', visit, duration: visit.duration, bonus: 27 + visit.bonus + Math.max(0, 75 - child.needs.health) * 0.53
              + Math.max(0, 50 - child.needs.health) * 2.2 + Math.max(0, child.exposure.injury - 15),
            source: `${child.name}需要监护人陪诊 · ${visit.source}`, trigger: visit.trigger })];
      });
    });
  }

  function lessonAt(resident, campus, time) {
    const hours = canAttendCampus(resident, campus) && schoolDay(resident, time, campus);
    return hours && time >= hours.admission && time < hours.release ? hours : null;
  }

  function campusCandidates(resident, projected, situation, lunchReady) {
    const campus = situation.atSchool;
    const at = projected.time;
    const nursery = places[campus].service === 'nursery';
    const hours = lessonAt(resident, campus, at);
    const open = situation.isOpen(campus, at);
    const learning = open && hours;
    const supervised = resident.age < escortAge || resident.schoolCare?.phase === 'school';
    const source = supervised ? '已和校方交接，可在校内照看范围内活动' : '已抵达学校，校内允许自主安排';
    const atSchool = (id, label, duration, effects, more = {}) => action(id, label, 'school-wait', campus,
      { duration, effects, source, nodeId: id, ...more });
    const options = [
      atSchool('school-wait', learning ? '等下一项课堂安排' : supervised ? '在校内等监护人来接' : '整理物品，准备离校', 12, { social: 4, energy: 2 }),
      atSchool('school-break', '在老师照看的地方休息', 14, { energy: 16 }, { motive: (48 - projected.needs.energy) * 0.43 }),
      atSchool('school-quiet', '找个安静的位置独处一会儿', 12, { energy: 8, fulfillment: 5 },
        { relief: 'quiet', moodChange: [5, -15], motive: -22 }),
    ];
    if (open) {
      options.push(
        atSchool('school-read', nursery ? '自己翻看图画书' : '在座位上读几页书', 18, { energy: 2, fulfillment: 19 },
          { interest: '阅读', motive: situation.interests.has('阅读') ? 4 : -15, growthAxis: 'curiosity', growthPractice: true }),
        atSchool('school-draw', '在座位上画一幅画', 18, { energy: -1, fulfillment: 19 },
          { interest: '绘画', motive: situation.interests.has('绘画') ? 4 : -16, growthAxis: 'agency', growthPractice: true }),
        atSchool('school-organize', nursery ? '把自己的东西放回原处' : '整理书包和当天的笔记', 11,
          { fulfillment: 12 }, { motive: -10 + resident.traits.caution * 12, growthAxis: 'agency' }),
        atSchool('school-practice', nursery ? '自己做一会儿拼图' : '自己练习刚学的内容', 20,
          { fulfillment: 23, energy: -6 }, { commitment: 'training', motive: -15 + resident.traits.ambition * 18,
            growthAxis: 'agency', growthPractice: true }),
      );
    }
    if (learning && projected.jobMinutes < 360 && !(resident.medicalLeaveDay > dayOf(at))) {
      options.push(action('study', nursery ? '参加托育活动' : resident.development.program ? '跟教师做职业工坊实训' : '在教室上课', 'study', campus,
        { nodeId: 'school-shift', duration: Math.min(58, hours.release - at), bonus: 17,
          source: '当前为校内教学时段', trigger: resident.schoolCare?.drop?.trigger, growthPractice: true }));
    }
    if (lunchReady) options.push(action('school-lunch', '在学校吃家里带来的午饭', 'packed-meal', campus,
      { nodeId: 'school-lunch', source: '监护人出发前已从家中食材备好午饭',
        bonus: 11 + Math.max(0, 23 - Math.abs(at % DAY - 725) * 0.16) }));
    for (const peer of situation.campusPeers) {
      options.push(atSchool(`school-friend:${peer.id}`, `在校内和${peer.name}聊一会儿`, 12, { social: 19, fulfillment: 8 }, {
        nodeId: 'school-friend', source: `${peer.name}也在校内`, target: peer.id, schoolContact: 'peer',
        trigger: peer.trigger, moodChange: [5, -6], motive: -9,
      }));
    }
    for (const staff of situation.campusStaff) {
      options.push(atSchool(`school-help:${staff.id}`, `找${staff.name}说说自己需要什么`, 12, { social: 13, fulfillment: 9 }, {
        nodeId: 'school-help', source: `${staff.name}正在校内值班`, target: staff.id, schoolContact: 'staff',
        trigger: staff.trigger, moodChange: [6, -13], motive: -30 + 0.52 * projected.stress + (50 - projected.moodValue) * 0.23,
      }));
    }
    if (!supervised) {
      options.push(action('rest', '离校回家休息', 'rest', resident.home, { bonus: learning ? -12 : 18 }));
      if (open && resident.age < 18) {
        for (const [intent, label, axis] of [
          ['furtherStudy', '查阅职业工坊的课程和升学要求', 'curiosity'],
          ['employment', '了解本镇的岗位和学徒机会', 'agency'],
          ['exploration', '列出想尝试的方向，暂缓确定去向', 'agency'],
        ]) {
          options.push(atSchool(`future:${intent}`, label, 22, { fulfillment: 16 },
            { nodeId: 'growth-future', growthIntent: intent, growthAxis: axis, growthPractice: true, motive: -9 }));
        }
      }
    }
    return options;
  }

  function childActivities(resident, projected, situation, night) {
    const stage = situation.lifeStage;
    const infant = stage === 'infant';
    const adult = situation.cookHelper;
    const options = [];
    const develop = (id, label, axis, duration, effects, more = {}) => action(id, label, 'development', resident.home, {
      nodeId: infant ? 'growth-infant' : stage === 'preschool' ? 'growth-preschool' : 'growth-primary',
      growthAxis: axis, duration, effects, ...more,
    });
    if (infant) {
      options.push(
        develop('infant-calm', '安静一会儿，自己慢慢平静', 'security', 13, { energy: 12, fulfillment: 8 }),
        develop('infant-observe', '看光影，听家里的声音', 'curiosity', 13, { fulfillment: 14 }, { growthPractice: true }),
        develop('infant-signal', '用声音或动作示意需要照看', 'trust', 12, { social: 15 },
          { growthRequest: true, bonus: Math.max(0, projected.needs.hunger - 49) * 0.23 }),
      );
      if (!night && adult) options.push(develop('infant-imitate', '跟照护者模仿声音和动作', 'trust', 15, { social: 18, fulfillment: 14 },
        { growthCompanion: adult.id, growthPractice: true, source: `${adult.name}现在在家` }));
      if (!night && adult) options.push(develop('infant-movement', resident.age < 1 ? '在照护者身边练习翻身和抬头' : '在照护者身边练习站稳和走动',
        'agency', 12, { fulfillment: 15, energy: -4, health: 2 },
        { nodeId: 'growth-movement', growthCompanion: adult.id, growthPractice: true, source: `${adult.name}可在家看护` }));
      if (!night && resident.age >= 1) options.push(develop('infant-touch', '摸一摸熟悉的东西，试着重复动作', 'agency', 14,
        { fulfillment: 16 }, { growthPractice: true }));
      if (!night && resident.age >= 1 && adult) options.push(develop('infant-name', '试着说出熟悉的人或物品的名字', 'curiosity', 12,
        { fulfillment: 14, social: 12 }, { nodeId: 'growth-language', growthCompanion: adult.id, growthPractice: true, source: `${adult.name}可回应孩子` }));
    } else if (!night) {
      const young = stage === 'preschool';
      options.push(
        develop('child-make', young ? '在家画画或拼摆图案' : '在家画图并做自己的小手工', 'agency', 26,
          { fulfillment: 28, energy: -2 }, { growthPractice: true }),
        develop('child-read', young ? '翻图画书，给图里的东西取名字' : '读故事或课外书，记下想问的问题', 'curiosity', 24,
          { fulfillment: 24 }, { growthPractice: true, interest: '阅读' }),
      );
      if (!young) options.push(develop('child-homework', '自己试着做完今天的练习', 'agency', 30, { fulfillment: 26, energy: -4 },
        { growthPractice: true, bonus: schoolDay(resident, projected.time) ? 10 : 0 }));
      if (young && resident.provisions.clothing > 0.13) options.push(develop('child-dress', '试着自己穿衣服，再把衣物收好', 'agency', 13,
        { fulfillment: 16, energy: -2 }, { nodeId: 'growth-self-care', growthPractice: true, source: '家中有可用衣物' }));
      if (young) options.push(develop('child-movement', '在家做简单的平衡游戏', 'security', 16,
        { health: 3, energy: -5, fulfillment: 13 }, { nodeId: 'growth-movement', growthPractice: true }));
      if (!young && schoolDay(resident, projected.time + DAY)) options.push(develop('child-prepare', '整理明天上学要带的东西', 'security', 12,
        { fulfillment: 13, energy: 4 }, { nodeId: 'growth-school-prep', growthPractice: true, moodChange: [2, -5], source: '明天有课' }));
      if (adult) options.push(develop('child-ask', `和${adult.name}聊聊遇到的问题`, 'trust', 17,
        { social: 21, fulfillment: 12 }, { growthRequest: true, growthCompanion: adult.id, growthPractice: true, source: `${adult.name}现在在家` }));
      if (adult) options.push(develop('child-share-mood', `告诉${adult.name}今天什么事让自己开心或不安`, 'trust', 14,
        { social: 19, fulfillment: 8 }, { nodeId: 'growth-talk-feelings', growthCompanion: adult.id, moodChange: [5, -8],
          source: `${adult.name}现在在家` }));
    }
    if (!night && situation.toys > 0.12 && (!infant || resident.age >= 1 && adult)) {
      const companion = infant ? adult.id : undefined;
      options.push(develop('child-toys', infant ? '在照护者身边用家里的玩具玩' : '用家里已有的玩具搭建和试验', 'curiosity', 21,
        { fulfillment: 32, social: infant ? 10 : 0 }, { growthToy: true, growthCompanion: companion, growthPractice: true,
          source: '家中已经收到并保留了可用玩具', trigger: resident.provisions.householdPurchases?.toys?.trigger }));
    }
    return options;
  }

  function candidates(resident, projected, situation, projectedSearch = false) {
    const hour = hourOf(projected.time);
    const night = hour >= 22 || hour < 6;
    const needs = projected.needs;
    const at = projected.time;
    const { local } = situation;
    const available = (kind) => local[kind]?.find(id => situation.isOpen(id, at));
    const stocked = (id, minimum, freshOnly = false, profile) => availableFoodAmount(retailFood(projected, id), at, freshOnly, profile) >= minimum;
    const minor = resident.age < escortAge;
    const canCook = kitchenReady(situation, projected) && (!minor || situation.cookHelper);
    const lunchReady = projected.packed > 0.045;
    if (situation.atSchool && (minor || projected.location === situation.atSchool)) return campusCandidates(resident, projected, situation, lunchReady);
    if (situation.stranded) return [action('school-wait', '在安全地点等监护人来接', 'school-wait', resident.location,
      { nodeId: 'school-wait', source: '原照护安排中断，等待监护人来接' })];
    if (minor && resident.evacuation && (resident.evacuation.placedAt == null || resident.location !== resident.home)) {
      return [action('fire-wait', '在原处等监护人陪同安置', 'school-wait', resident.location,
        { nodeId: 'school-wait', source: '未达到独自出行年龄，不能自行前往临时住处' })];
    }
    const options = [action('rest', '回家休息', 'rest', resident.home)];
    if (lunchReady) options.push(action('school-lunch', '在家吃仍可食用的便当', 'packed-meal', resident.home,
      { nodeId: 'school-lunch', source: '今天预备的便当仍在保质时段内', bonus: 18 }));
    const storeWater = situation.homeWaterOff && projected.water > 0.4 && projected.homeWater < 0.8;
    if (projected.bag > 0.05 || storeWater) {
      const label = projected.bag > 0.05 ? '把买到的食材带回家' : '把取到的水带回家';
      options.push(action('put-groceries-away', label, 'store-food', resident.home,
        { nodeId: 'food-home', source: projected.bag > 0.05 ? '正在随身携带采购的食材' : '住处缺水，正在携带从取水点取得的水',
          storeWater, bonus: 62 + needs.hunger * 0.28 }));
    }
    options.push(action('sleep', '回家睡觉', 'sleep', resident.home, { motive: night ? 3 : (34 - needs.energy) * 0.65 }));
    {
      if ((canCook ? projected.pantry : projected.freshPantry) > 0.055 && (resident.age >= 6 || situation.cookHelper)) {
        const homeMeal = resident.age < 3 ? `由${situation.cookHelper.name}在家照应进食`
          : canCook ? situation.cookHelper ? `和${situation.cookHelper.name}在家吃饭` : '用家里的食材做饭'
          : '在家吃水果等即食食物';
        options.push(action('home-meal', homeMeal, 'meal', resident.home,
          { bonus: 10, duration: minor && situation.cookHelper ? 18 : 29, freshOnly: !canCook,
            cookHelper: minor && (canCook || resident.age < 6) ? situation.cookHelper?.id : undefined,
            source: canCook ? '家中有食材，厨具有电且有水' : '家中有可直接食用的食物',
            trigger: situation.restock?.time >= at - 180 ? situation.restock.trigger : undefined }));
      }
      if (!minor && projected.savings >= 0.008) {
        for (const eatery of situation.eateries) {
          if (!stocked(eatery, 0.06) || !situation.isOpen(eatery, at) || !situation.canServe(eatery)) continue;
          options.push(action('meal-' + eatery, '到' + places[eatery].name + '用餐', 'meal', eatery,
            { bonus: projected.pantry < 0.18 ? 25 : 3, source: '餐厅食材和营业状况' }));
        }
      }
      if (!minor) for (const menu of householdMenus) {
        const freshOnly = !menu.cook;
        if (menu.cook && !canCook || availableFoodAmount(projected.food.pantry, at, freshOnly, menu.id) < 0.11) continue;
        options.push(action(`home-menu:${menu.id}`, menu.meal, 'meal', resident.home,
          { nodeId: `home-menu-${menu.id}`, source: '家中仍可使用的同类食材', foodProfile: menu.id, freshOnly,
            duration: menu.minutes, bonus: menu.id === 'sealed' ? canCook ? -9 : 21 : menu.id === 'produce' ? 1 : 7 }));
      }
    }
    const edibleSoon = canCook ? projected.pantry + projected.bag : projected.freshPantry + projected.freshBag;
    if (minor) {
      options.push(...childActivities(resident, projected, situation, night));
      if (situation.lifeStage === 'infant') return options;
      return options.concat(sharedCandidates(situation.library, projected, situation.isOpen, projectedSearch,
        option => option.destination === resident.home && option.kind !== 'meal'));
    }
    if (situation.shopsOwnFood && edibleSoon < situation.shoppingTarget && projected.savings >= 0.015 && !situation.otherShopper) {
      for (const id of situation.markets) {
        const freshOnly = !canCook;
        if (!stocked(id, 0.12, freshOnly) || !situation.isOpen(id, at) || projected.lastAction === 'shop-' + id) continue;
        const crosses = places[id].district !== places[resident.home].district;
        options.push(action('shop-' + id, `到${places[id].name}${crosses ? '跨区采购' : '选购'}${freshOnly ? '即食食物' : '食材'}`, 'shop', id,
          { nodeId: 'food-purchase', source: crosses ? '附近供给与可达范围' : '家庭库存与市场供货',
            bonus: (edibleSoon < 0.25 ? 70 : 44) + needs.hunger * 0.15 + situation.familyHunger * 0.13
              + (situation.marketVariety.get(id) ?? 0) * (resident.provisions.dietScore < 0.56 ? 1.5 : 0.55),
            freshOnly, duration: state.urban.assets[id].condition < 43 ? 23 : 15,
            purchases: Math.min(3.8, Math.max(0.6, situation.shoppingTarget - edibleSoon + 0.58)) }));
        for (const menu of householdMenus) {
          if (freshOnly && menu.cook || !stocked(id, 0.20, freshOnly, menu.id) || projected.lastAction === `shop-${menu.id}:${id}`) continue;
          const already = availableFoodAmount(projected.food.pantry, at, freshOnly, menu.id)
            + availableFoodAmount(projected.food.bag, at, freshOnly, menu.id);
          options.push(action(`shop-${menu.id}:${id}`, `去${places[id].name}${menu.stock}`, 'shop', id,
            { nodeId: `buy-menu-${menu.id}`, source: '该门店有对应的可售批次', foodProfile: menu.id, freshOnly,
              duration: state.urban.assets[id].condition < 43 ? 19 : 12,
              purchases: clamp(situation.shoppingTarget * 0.64 - already + 0.22, 0.32, 2.5),
              bonus: (edibleSoon < 0.25 ? 64 : 34) + needs.hunger * 0.16 + situation.familyHunger * 0.12
                - already * 11 + (menu.id === 'sealed' && !canCook ? 15 : 0) }));
        }
      }
    }
    for (const need of situation.householdNeeds) {
      if (projected.lastAction !== need.id && !projected.purchases?.includes(need.id) && operational(state, need.place, at)) {
        const forChild = need.recipient === resident ? '' : `为${need.recipient.name}`;
        options.push(action(need.id, `到${places[need.place].name}${forChild}购买${need.label}`, 'errand', need.place,
          { householdItem: need.item, householdRecipient: need.recipient.id, source: '家庭余量与商店实际库存', nodeId: 'buy-essentials', bonus: need.bonus }));
      }
    }
    if (situation.carryingToys) options.push(action('deliver-toys-home', '把买到的玩具带给家里的孩子', 'development', resident.home,
      { nodeId: 'growth-toy-delivery', deliverToys: true, source: '随身带着已经付款的玩具', bonus: 57, duration: 8 }));
    if (situation.vehicleMarket && projected.lastAction !== 'shop-vehicle' && !projected.purchases?.includes('shop-vehicle') && operational(state, vehicleDealer, at)) {
      options.push(action('shop-vehicle', resident.car ? '到交付站更换旧车' : '到交付站买一辆本地生产的车', 'errand', vehicleDealer,
        { vehicle: true, source: resident.car ? '车辆寿命、钱包余额和整车库存' : '通勤距离和整车库存', nodeId: 'buy-vehicle', bonus: 39 }));
    }
    if (!night && resident.age >= 18 && !situation.schoolCover) {
      const stages = {
        transition: ['整理自己的作品与工作计划', 'agency'],
        adult: ['在家练习一项想长期坚持的技能', 'curiosity'],
        later: ['写下想保留的生活经验', 'agency'],
      };
      const [label, axis] = stages[situation.lifeStage];
      options.push(action(`growth-self:${situation.lifeStage}`, label, 'development', resident.home,
        { nodeId: 'growth-self', growthPractice: true, growthAxis: axis, duration: 25, effects: { fulfillment: 24, energy: -3 }, motive: -5 }));
      if (!projected.careerActed) for (const item of situation.careerOptions) {
        if (item.expires && item.expires <= at || projected.lastAction === item.id || !situation.isOpen(item.destination, at)) continue;
        options.push(action(item.id, item.label, 'career', item.destination, { ...item, bonus: item.score }));
      }
    }
    if (situation.vehicleService && projected.lastAction !== 'service-car'
      && !projected.purchases?.some(id => id === 'service-car' || id === 'shop-vehicle') && operational(state, vehicleDealer, at)) {
      options.push(action('service-car', '到车辆服务站检修私家车', 'errand', vehicleDealer,
        { personalVehicleService: true, nodeId: 'local-errand', source: '车况下降且交付站有备件', bonus: 42 }));
    }
    if (resident.age >= 6) {
      if ((situation.homeWaterOff || projected.thirst > 45) && projected.water < 0.56) {
        for (const id of situation.taps) if (operational(state, id, at)) {
          options.push(action('water-' + id, `到${places[id].name}取饮用水`, 'draw-water', id,
            { nodeId: 'utility-water', source: situation.homeWaterOff ? '住处供水不足' : '补充随身饮水',
              bonus: 30 + projected.thirst * 0.72 }));
        }
      }
      if (situation.homePowerOff && projected.powerRestUntil <= at) {
        for (const shelter of situation.shelters) if (operational(state, shelter, at)) {
          options.push(action('power-' + shelter, `去有电的${places[shelter].name}休息和充电`, 'charge', shelter,
            { nodeId: 'utility-power', source: '住处供电中断，公共设施尚有可用电量', bonus: hour >= 17 || night ? 57 : 42 }));
        }
      }
    }
    options.push(...schoolOptions(resident, projected, situation));
    options.push(...childCareOptions(resident, projected, situation));
    for (const child of situation.dependents) {
      const dependent = childInPlan(projected, child);
      if (!childAtHome(resident, dependent)) continue;
      const request = dependent.development.request;
      const asked = request?.time >= at - 100 && request?.time <= at;
      if (night && !asked) continue;
      const role = dependent.age < 6 ? '照看' : '陪陪';
      const source = asked ? `${dependent.name}刚发出了需要陪伴的信号` : `${dependent.name}目前在家，需要安排可用的陪伴时间`;
      const trigger = asked ? request.trigger : undefined;
      if (projected.lastAction !== `care-home:${dependent.id}`) options.push(action(`care-home:${dependent.id}`,
        `回家${role}${dependent.name}`, 'support', resident.home,
        { nodeId: 'home-childcare', source, trigger, watchChild: dependent.id, duration: 32,
          bonus: (dependent.age < 6 ? 28 : 12) + (asked ? 14 : 0) - (situation.otherCaregiver ? 12 : 0) }));
      if (night || resident.development.lastCare?.time >= at - 140) continue;
      if (dependent.age < 12 && (dependent.activityKind !== 'sleep' || dependent.activityUntil <= at)) options.push(action(`growth-play:${dependent.id}`,
        dependent.provisions.toys > 0.12 ? `用家里的玩具和${dependent.name}一起玩` : `和${dependent.name}玩一个不需要玩具的游戏`,
        'development', resident.home, { nodeId: 'growth-parent-play', source, trigger, watchChild: dependent.id, growthCare: 'play',
          duration: 23, effects: { social: 18, fulfillment: 16 }, bonus: asked ? 20 : 9 }));
      if (dependent.age >= 3 && dependent.development.outcome && at - dependent.development.outcome.time < 420) {
        options.push(action(`growth-guide:${dependent.id}`, `和${dependent.name}回顾刚才的尝试，商量下次怎么做`,
          'development', resident.home, { nodeId: 'growth-parent-guide', source, trigger, watchChild: dependent.id, growthCare: 'guide',
            duration: 20, effects: { social: 17, fulfillment: 12 }, bonus: asked ? 18 : 5 }));
      }
    }
    if (situation.schoolCover) options.push(action('school-duty', '留校值班，等孩子的监护人来接', 'school-wait', situation.schoolCover,
      { nodeId: 'school-duty', source: '校内还有孩子等待接走，需要有一名当值教职工', bonus: 52 }));
    const student = resident.kind === 'student';
    const campusArrival = (situation.schoolStaff || resident.work === harborId) && hour >= 5 && hour < 7
      ? at + escortTravelTime(resident, projected.location, resident.work, projected.carPlace) : at;
    if (resident.work && !(resident.medicalLeaveDay > dayOf(at)) && operational(state, resident.work, campusArrival)
      && withinShift(resident, hourOf(campusArrival)) && (!student || lessonAt(resident, resident.work, at)) && projected.jobMinutes < 360) {
      const kind = student ? 'study' : 'work';
      const production = situation.production;
      options.push(action(kind, production ? `去${places[resident.work].name}${production.label}`
        : (student ? '到' : '去') + places[resident.work].name + (student ? '学习' : '工作'), kind, resident.work,
      production ? { source: production.source, bonus: production.bonus } : situation.schoolStaff && hour < 10.1
        ? { source: '校园开放，需要教职工在场接收学生', bonus: 43, duration: 57 } : {}));
    }
    if (projected.jobMinutes < 360) {
      for (const offer of situation.planningOffers) {
        if (hour >= 8 && hour < 17.5 && projected.lastAction !== offer.id
          && (offer.duty === 'review' ? operational(state, 'townhall', at) : state.urban.weather.kind !== 'storm')) {
          options.push(action(offer.id, offer.label, 'planning', offer.destination, offer));
        }
      }
      for (const offer of situation.foodOffers) if (at % DAY >= 330 && at % DAY < 1200 && projected.lastAction !== offer.id) {
        options.push(action(offer.id, offer.label, 'food-haul', offer.destination, offer));
      }
      for (const offer of situation.industryOffers) if (at % DAY >= 340 && at % DAY < 1260 && projected.lastAction !== offer.id) {
        options.push(action(offer.id, offer.label, 'industry-haul', offer.destination, offer));
      }
      for (const offer of situation.projectOffers) {
        if (allowedSiteTime(state, at, offer.projectType === 'build') && projected.lastAction !== offer.id) {
          options.push(action(offer.id, offer.label, 'project', offer.destination, offer));
        }
      }
      for (const id of situation.patrolPlaces) {
        if (hour >= 6 && hour < 22 && projected.lastAction !== 'patrol-' + id) {
          options.push(action('patrol-' + id, `到${places[id].name}巡查街区`, 'patrol', id, {
            nodeId: 'order-patrol', source: '治安站巡查班次', bonus: 22 + (1 - securityCondition(state, places[id].district)) * 31,
          }));
        }
      }
    }
    const medical = careOffers(resident, projected, situation.care, situation.isOpen, { alternatives: true });
    options.push(...medical);
    if (situation.nuisance && projected.lastAction !== 'nuisance-report' && situation.isOpen('townhall', at)) {
      options.push(action('nuisance-report', '到镇政厅反映街区扰民问题', 'errand', 'townhall', {
        fileNuisance: true, source: `${places[situation.nuisance.source].name}附近连续多日有噪声或扬尘`, bonus: 43,
      }));
    }
    if (situation.outreach && at < situation.outreach.end && needs.health < 84 && situation.isOpen(situation.outreach.place, at)
      && careCapacity(state, situation.outreach.place, 'prevention') > 1 && projected.lastAction !== 'outreach') {
      options.push(action('outreach', `到${places[situation.outreach.place].name}参加义诊`, 'health', situation.outreach.place,
        { medicalProgram: 'prevention', nodeId: 'health-prevention', duration: 23, bonus: 9,
          effects: { health: 12, energy: 1 }, source: '社区义诊开放时段' }));
    }
    if (night && needs.social < 49 && resident.partnerId) {
      options.push(action('home-family', '回家和家人聊聊', 'support', resident.home, { bonus: 6, source: '家庭关系' }));
    }
    if (!night) {
      const park = available('park');
      const market = available('market');
      const library = available('library');
      const favorites = new Map();
      for (const [index, interest] of resident.interests.entries()) {
        const match = placeByInterest.find(item => item.match.test(interest));
        const original = places[resident.interestPlaces[index] ?? match?.place];
        if (!original) continue;
        const venue = available(original.service) ?? (operational(state, original.id, at) ? original.id : null);
        if (venue && !favorites.has(venue)) favorites.set(venue, { label: '到' + places[venue].name + '安排' + interest + '时间', interest });
      }
      if (park && !favorites.size) favorites.set(park, { label: '在公园散步' });
      for (const [id, item] of favorites) options.push(action('leisure-' + id, item.label, 'leisure', id,
        { interest: item.interest, source: item.interest ? '个人兴趣与设施开放' : '附近公园开放', bonus: 7 }));
      if (market) options.push(action('market-visit', '逛市场，看看附近有什么货', 'leisure', market,
        { source: '附近市场开放', motive: (66 - needs.fulfillment) * 0.29 }));
      const support = available('care') || library || resident.home;
      options.push(action('support', '找安静的地方调整状态', 'support', support,
        { source: '有可以静下来休息的地方', relief: 'quiet', motive: -23, moodChange: [7, -18] }));
      if (hour >= 9 && hour < 16 && projected.lastAction !== 'civic' && situation.civic && operational(state, 'townhall', at)) {
        options.push(action('civic', '去镇政厅了解社区事务', 'errand', 'townhall', { bonus: 4 }));
      }
      if (park && situation.projectCompleted && !projected.attended.includes('park-project')) {
        options.push(action('park-project', '去公园看看新步道', 'opportunity', 'park', {
          source: '工程站完工', effects: { social: 18, fulfillment: 33, health: 5 }, bonus: 9,
        }));
      }
      if (projected.time >= projected.invitedAt + 160) {
        for (const friend of situation.friends.filter(item => item.age >= escortAge && item.id !== projected.lastTarget)) {
          const venues = [...new Set([park, library, resident.home].filter(Boolean))].filter(id =>
            routeDistance(friend.location, id) <= (friend.car ? 230 : 158));
          for (const [index, meeting] of venues.slice(0, 2).entries()) {
            const id = `invite-${friend.id}${index ? ':' + meeting : ''}`;
            const indoor = places[meeting].beds || places[meeting].service === 'library';
            options.push(action(id, `约${friend.name}在${places[meeting].name}见面`, 'invite', meeting, {
              target: friend.id, source: '关系网络和双方可达的见面地点', duration: indoor ? 37 : 43,
              bonus: (resident.relationships[friend.id] ?? 24) * 0.14 - (indoor ? 0 : 12 * situation.severity),
            }));
          }
        }
      }
      for (const contact of situation.nearby) {
        if (contact.id === projected.lastTarget || contact.until < at + 5) continue;
        options.push(action('meet-' + contact.id, '去找' + contact.name + '聊聊', 'visit', contact.place, {
          target: contact.id, source: contact.name + '正在这里', duration: 24,
          nodeId: 'peer-presence', trigger: contact.trigger, expires: contact.until,
          bonus: (resident.relationships[contact.id] ?? 10) * 0.12,
        }));
      }
    }
    for (const response of situation.responses) {
      if (response.expires <= at || response.id === projected.lastAction) continue;
      options.push(action(response.id, response.label, response.kind, response.destination, {
        ...response, duration: { report: 7, relay: 8, aid: 16, repair: 24, 'collect-repair': 12, avoid: 32 }[response.effect] ?? 29,
      }));
    }
    for (const option of situation.evacuation) {
      if (option.id !== projected.lastAction) options.push(action(option.id, option.label, option.kind, option.destination, option));
    }
    for (const opportunity of situation.opportunities) {
      if (at >= opportunity.end || projected.attended.includes(opportunity.id) || !operational(state, opportunity.place, at)) continue;
      options.push(action(opportunity.id, opportunity.label, 'opportunity', opportunity.place, {
        source: opportunity.source, target: opportunity.target, meet: opportunity.meet,
        nodeId: opportunity.nodeId ?? 'event-attend', trigger: opportunity.trigger, respondsTo: opportunity.respondsTo,
        expires: opportunity.end, duration: opportunity.duration ?? 34,
        effects: { ...activities.opportunity, ...opportunity.effects }, bonus: opportunity.bonus ?? 7,
      }));
    }
    const fireDamage = state.urban.assets[resident.home].fireDamage;
    const cover = situation.schoolCover;
    const allowed = option => (!fireDamage || option.destination !== resident.home || option.effect === 'repair')
      && (!cover || option.destination === cover && (!option.escortChild || option.escortStage === 'pickup' && campusCount(projected, cover) === 1));
    return options.filter(allowed).concat(sharedCandidates(situation.library, projected, situation.isOpen, projectedSearch, option => {
      if (!allowed(option)) return false;
      if (option.kind === 'health') return medical.some(offer => offer.destination === option.destination && offer.medicalProgram === option.medicalProgram);
      if (option.kind === 'study') return Boolean(lessonAt(resident, option.destination, at));
      if (option.kind !== 'meal') return true;
      return option.destination !== resident.home && projected.savings >= 0.008
        && situation.eateries.includes(option.destination) && stocked(option.destination, 0.06) && situation.canServe(option.destination);
    }));
  }

  function forecastFood(resident, previous, option, situation, time, want, child) {
    const current = previous.food;
    const result = { next: current, child, meal: 0, packedMeal: 0, bought: 0, stored: 0, cookedAtHome: 0, cost: 0 };
    const place = option.destination;
    if (option.kind === 'meal') {
      const home = place === resident.home;
      const power = home ? situation.homePower : availableUtility(state, 'power', place);
      const water = home ? situation.homeWater : availableUtility(state, 'water', place);
      const reserve = home ? previous.homeWater + previous.water : 0;
      const cooked = !option.freshOnly && hasCookingSupply(power, water, reserve);
      if (!home && !cooked) return result;
      const limit = cooked ? cookingLimit(power, water, reserve) : Infinity;
      const quantity = home ? want : Math.min(want, previous.savings / 0.11);
      const serving = projectFoodPortion(home ? current.pantry : retailFood(previous, place), Math.min(quantity, limit), time, resident, !cooked, option.foodProfile);
      result.meal = serving.quantity;
      result.cookedAtHome = home && cooked ? portionsNeedingCooking(serving.portions, time) : 0;
      result.cost = home ? 0 : Math.round(serving.quantity * 11) / 100;
      result.next = home ? { ...current, pantry: serving.stock } : { ...current, retail: { ...current.retail, [place]: serving.stock } };
    } else if (option.kind === 'packed-meal') {
      const serving = projectFoodPortion(current.packed, want, time, resident);
      result.packedMeal = serving.quantity;
      result.next = { ...current, packed: serving.stock };
    } else if (option.kind === 'shop') {
      const room = 6.3 - availableFoodAmount(current.pantry, time) - availableFoodAmount(current.bag, time);
      const basket = projectFoodPortion(retailFood(previous, place), Math.min(option.purchases, previous.savings / maxFoodPrice, room), time, resident,
        option.freshOnly, option.foodProfile);
      result.bought = basket.quantity;
      result.cost = Math.round(basketPrice(basket.portions) * 100) / 100;
      result.next = { ...current, bag: [...current.bag, ...basket.portions], retail: { ...current.retail, [place]: basket.stock } };
    } else if (option.kind === 'store-food') {
      const stored = current.bag.filter(batch => batch.expires > time);
      result.stored = availableFoodAmount(stored, time);
      result.next = { ...current, bag: [], pantry: [...current.pantry, ...stored] };
    } else if (option.escortStage === 'drop' && child) {
      const packingAt = previous.time + escortTravelTime(resident, previous.location, option.escortHome, previous.carPlace);
      const useBy = schoolLunchUseBy(packingAt);
      if (packingAt >= useBy || packedAmount(child, packingAt) > 0.04) return result;
      const cooked = kitchenReady(situation, previous);
      const reserve = previous.homeWater + previous.water;
      const amount = child.age < 6 ? 0.23 : 0.31;
      const limit = cooked ? cookingLimit(situation.homePower, situation.homeWater, reserve) : Infinity;
      const box = projectFoodPortion(current.pantry, Math.min(amount, limit), packingAt, child, !cooked);
      result.cookedAtHome = cooked ? portionsNeedingCooking(box.portions, packingAt) : 0;
      result.next = { ...current, pantry: box.stock };
      result.child = { ...child, provisions: { ...child.provisions,
        packedLunch: [...(child.provisions.packedLunch ?? []), ...box.portions.map(batch => ({ ...batch, expires: Math.min(batch.expires, useBy) }))] } };
    }
    return result;
  }

  function forecast(resident, previous, option, situation, detailed = false) {
    const escort = option.kind === 'escort';
    const accompaniedCare = option.kind === 'care-escort';
    const drop = option.escortStage === 'drop';
    const firstLeg = routeDistance(previous.location, drop ? option.escortHome : accompaniedCare ? option.carePickup : option.destination);
    const distanceToTravel = firstLeg;
    const mayDrive = !escort && !accompaniedCare && previous.carPlace && previous.carCharge > 0 && roadworthyCar(state, resident)
      && routeDistance(previous.location, previous.carPlace) < 19 && distanceToTravel > 34;
    const drivingDistance = mayDrive ? routeDistance(previous.location, option.destination, 'car') : Infinity;
    const canDrive = mayDrive && previous.carCharge >= drivingEnergy(drivingDistance) * drivingReserve;
    const speed = (canDrive ? 3.2 : WALK_SPEED) * state.urban.weather.speed;
    const legs = escort ? escortLegs(resident, previous, option.escortStage, option.escortSchool, option.escortHome, option.ready) : null;
    let transit = Infinity;
    if (!escort && !accompaniedCare && !canDrive && option.kind === 'work' && distanceToTravel > 105 && (!resident.car || resident.transitPreference > 0.56)
      && previous.savings >= busFare(1) && state.busRate > 0.1 && !blocked.size) {
      const clock = state.busClock + (previous.time - state.time) * state.busRate;
      transit = transitBetween(previous.location, option.destination, clock, state.busRate,
        places[previous.location]?.urbanExtension || places[option.destination].urbanExtension)?.duration ?? Infinity;
    }
    const response = vanAssignment(resident, option);
    const direct = response ? repairDriveTime(state, previous.location, response.point)
      : canDrive && (places[previous.location]?.urbanExtension || places[option.destination].urbanExtension)
      ? drivingMinutes(routeBetween(previous.location, option.destination, 'car', blocked), CAR_SPEED, state.urban.weather.speed)
      : (canDrive ? drivingDistance : distanceToTravel) / speed;
    const dependent = (escort || accompaniedCare) && lookup(option.escortChild ?? option.careChild);
    const child = dependent && childInPlan(previous, dependent);
    const careTrip = accompaniedCare && child ? careEscortTrip(resident, previous, option.carePickup, option.careSite, child.home) : null;
    const arrival = careTrip?.arrival ?? legs?.arrival ?? previous.time + Math.min(direct, transit);
    const travelTime = legs?.travel ?? arrival - previous.time + (careTrip?.returnTravel ?? 0);
    const lesson = option.kind === 'study' && lessonAt(resident, option.destination, arrival);
    const dutyMinutes = option.kind === 'study' ? lesson ? Math.min(option.duration, lesson.release - arrival) : 0 : option.duration;
    const time = previous.time + travelTime + option.duration;
    const before = drift(previous.needs, travelTime + option.duration, previous.time);
    const home = option.destination === resident.home;
    const supplyKey = option.destination;
    const want = 0.34 * clamp(before.hunger / 45, 0.12, 1);
    const food = forecastFood(resident, previous, option, situation, time, want, child);
    const { meal, packedMeal, bought } = food;
    const householdItem = option.householdItem;
    const goodsCount = householdItem ? householdGoodQuantity(state, resident, supplyKey, householdItem,
      lookup(option.householdRecipient), previous.savings) : 0;
    const fare = transit < direct ? busFare(1) : 0;
    const carPlace = canDrive ? option.destination : previous.carPlace;
    const afterDrive = canDrive ? previous.carCharge - drivingEnergy(drivingDistance) : previous.carCharge;
    const charge = home && carPlace === resident.home && afterDrive < 0.73
      ? Math.min(availableUtility(state, 'power', resident.home), vehicleChargeCapacity - afterDrive) : 0;
    const walletCost = food.cost + fare
      + (option.vehicle ? vehiclePrice : option.personalVehicleService ? vehicleServicePrice
        : householdItem ? Math.round(goodsCount * householdGoods[householdItem].price * 100) / 100 : 0);
    const refill = option.kind === 'draw-water'
      ? Math.min(availableUtility(state, 'water', supplyKey), Math.max(0, 1.25 - previous.water)) : 0;
    const waterStored = option.kind === 'store-food' && option.storeWater
      ? Math.min(Math.max(0, previous.water - 0.2), Math.max(0, 2.5 - previous.homeWater)) : 0;
    const waterUsed = reserveWaterForCooking(food.cookedAtHome, situation.homeWater);
    const fromReserve = Math.min(previous.homeWater, waterUsed);
    const program = option.kind === 'health' ? treatmentProgram(option, option.destination) : null;
    const siteReady = program && situation.care.sites[program]?.find(site => site.id === option.destination);
    const care = siteReady && situation.isOpen(option.destination, time) ? careTransition({ medical: previous.medical, injury: previous.injury,
      health: before.health, time, place: option.destination, program, minutes: Math.min(option.duration, siteReady.capacity) }) : null;
    const treatmentEnd = arrival + option.duration;
    const childProgram = option.visit?.medicalProgram;
    const childSite = accompaniedCare && child && childCareContext(child, resident, option.carePickup, situation)
      .sites[childProgram].find(site => site.id === option.careSite);
    const childCare = childSite && Number.isFinite(time) && situation.isOpen(option.careSite, arrival) && situation.isOpen(option.careSite, treatmentEnd)
      ? careTransition({ medical: child.medical, injury: child.exposure.injury, health: child.needs.health,
        time: treatmentEnd, place: option.careSite, program: childProgram, minutes: Math.min(option.duration, childSite.capacity) }) : null;
    let effects = care ? { ...option.effects, health: care.healing } : option.effects;
    if (lesson && dutyMinutes < option.duration) {
      effects = Object.fromEntries(Object.entries(effects).map(([need, points]) => [need, points * dutyMinutes / option.duration]));
    }
    if (option.kind === 'meal' || option.kind === 'packed-meal') {
      const served = (meal + packedMeal) / want;
      effects = { ...effects, hunger: (effects.hunger ?? 0) * served, energy: (effects.energy ?? 0) * served,
        fulfillment: (effects.fulfillment ?? 0) * served };
    }
    const needs = applyEffects(before, effects);
    const work = workActions.has(option.kind);
    const jobMinutes = dayOf(time) === dayOf(previous.time) ? previous.jobMinutes : 0;
    const shiftRemaining = Math.max(0, (resident.kind === 'student' ? 240 : 280) - jobMinutes);
    const benefit = utility(needs, resident.weights) - utility(before, resident.weights);
    const timeCost = -travelTime * 0.52 - option.duration * 0.095;
    const unmet = -Math.max(0, needs.hunger - 79) * 0.34 - Math.max(0, 19 - needs.energy) * 0.4;
    const duty = work ? Math.min(dutyMinutes, shiftRemaining) * (resident.kind === 'student' ? 0.54 : 0.44 + resident.traits.ambition * 0.08)
      + (hourOf(previous.time) < 10 && jobMinutes < 60 ? 9 : 0) : 0;
    const hour = hourOf(previous.time);
    const restTiming = (option.kind === 'sleep' ? hour >= 22 || hour < 5 ? 27 : hour >= 6 && hour < 21 ? -23 : 0 : 0)
      - (['rest', 'sleep'].includes(option.kind) && previous.needs.energy > 76 ? 16 : 0);
    const repeated = previous.lastAction === option.id ? -13 : 0;
    const experience = learnedPreference(resident, option, previous.time);
    const destination = state.urban.assets[option.destination];
    const onSite = state.services[option.destination]?.visitors;
    const congestion = destination?.capacity && onSite ? -Math.min(19, Math.max(0, onSite - destination.capacity) * 0.8) : 0;
    const exposure = option.kind === 'leisure' && weatherExposed(places[option.destination]) ? -state.urban.weather.severity * 8 : 0;
    const incentive = (option.bonus ?? 0) * (option.kind === 'draw-water' ? 0.48 + 0.52 * Math.min(1, refill / 0.65) : 1);
    const nextLocation = accompaniedCare && child ? child.home : escort && !drop ? option.escortHome : option.destination;
    const missedCare = -schoolDuties(resident, previous, situation).reduce((penalty, job) => {
      const id = `school-${job.kind}:${job.child.id}`;
      if (option.id === id || option.careChild === job.child.id && option.carePickup === job.place
        || previous.time >= job.due) return penalty;
      const next = { time, location: nextLocation, carPlace };
      const earliest = escortLegs(resident, next, job.kind, job.place, job.child.home, job.ready).arrival;
      if (earliest < job.due) return penalty;
      return penalty + (job.alternatives ? 18 : 42);
    }, 0);
    const preferences = residentPreferences(resident, previous, option, situation, travelTime, arrival, time, walletCost);
    const preference = Object.values(preferences).reduce((sum, value) => sum + value, 0);
    const reward = benefit + timeCost + unmet + duty + restTiming + repeated + experience + congestion + exposure + incentive + missedCare + preference;

    let chance = 1;
    let risk = '';
    if (escort) {
      if (!child || !Number.isFinite(travelTime)) {
        chance = 0;
        risk = '接送需要两段可通行的路线';
      } else if (drop) {
        const open = arrival < option.due && situation.isOpen(option.destination, arrival);
        const staff = schoolStaffAt(option.destination, null, true);
        const capacity = places[option.destination].service === 'nursery' && staff
          ? nurseryCapacity(state, option.destination, present.get(option.destination).filter(person => canSupervise(person, option.destination, null, true)).length)
          : destination.capacity;
        const full = campusCount(previous, option.destination) >= capacity;
        chance = !open || full ? 0 : staff ? 0.98 : 0.87;
        risk = !open ? '到校时已错过入校时段，或校园暂停服务' : full ? '校内照护名额已满' : '到校须由当班教职工接收';
      } else {
        chance = 0.99;
        risk = option.escortSafeReturn === false ? '暂不返家，仅在现场接管照护' : '须见到孩子并陪同回家，路况变化会推迟交接';
      }
    } else if (accompaniedCare) {
      chance = !childCare ? 0 : childSite.staffed ? 0.94 : 0.71;
      risk = childCare ? '须完成监护交接、实际接诊和返家，诊所可能须等候' : '陪诊路线、服务时段或医嘱已失效';
    } else if (option.kind === 'packed-meal' && packedMeal < want * 0.4) {
      chance = 0;
      risk = '预计用餐时仍在保质期内的便当不足';
    } else if (option.kind === 'meal' && home && meal < want * 0.4) {
      chance = 0;
      risk = '预计用餐时可用的食材或水电不足';
    } else if (option.kind === 'project' && !allowedSiteTime(state, arrival, option.projectType === 'build')) {
      chance = 0;
      risk = '预计抵达时已经过了工程工单的作业时段';
    } else if (option.kind === 'study') {
      const open = lesson && situation.isOpen(option.destination, arrival);
      chance = !open ? 0 : staffedAt(option.destination, state.time, canTeach) ? 0.99 : 0.62;
      risk = open ? '只有老师实际在岗的时间才会计入学习' : '到达时不是所分配校区的教学时段，或校区暂停服务';
    } else if (option.expires && arrival >= option.expires) {
      chance = 0;
      risk = '预计到达时机会已经过期';
    } else if (!home && !independentTasks.has(option.kind) && !situation.isOpen(option.destination, arrival)) {
      chance = 0;
      risk = '预计到达时设施暂停服务';
    } else if (householdItem || option.vehicle || option.personalVehicleService) {
      const available = householdItem ? goodsCount > 0 : option.vehicle ? vehicleInStock(state, resident, previous.savings)
        : previous.savings >= vehicleServicePrice && availableUtility(state, 'power', supplyKey) >= 0.13;
      chance = !available ? 0 : staffedAt(supplyKey, state.time) ? 0.95 : 0.78;
      risk = !available ? '余额、库存或维修用电不足' : '交易需要门店实际在岗，库存可能变化';
    } else if (option.kind === 'store-food' && food.stored <= 0 && waterStored <= 0) {
      chance = 0;
      risk = '预计抵家时所携食材已过期，且没有可存入的水';
    } else if (option.kind === 'shop' || option.kind === 'meal' && !home) {
      const portion = option.kind === 'shop' ? bought : meal;
      const minimum = option.kind === 'shop' ? 0.04 : want * 0.4;
      chance = portion < minimum ? 0 : clamp(0.63 + portion * 0.28 - Math.max(0, (onSite ?? 0) - 3) * 0.012, 0.35, 0.98);
      risk = portion < minimum ? '预计食材、可用余额或水电不足' : '门店库存可能在路上被其他顾客消耗';
    } else if (option.kind === 'draw-water' && refill < 0.65) {
      chance = refill > 0 ? 0.78 + refill * 0.25 : 0;
      risk = '取水点余量偏低，抵达后可能只能取到部分饮水';
    } else if (option.kind === 'charge' && availableUtility(state, 'power', supplyKey) < 0.35) {
      chance = 0.82;
      risk = '该设施可用电量偏低，高峰时可能无法充电';
    } else if (option.schoolContact) {
      const target = lookup(option.target);
      const available = campusContactAt(option, target);
      chance = !available ? 0 : target.activityUntil > arrival + option.duration ? 0.94 : 0.78;
      risk = '交谈要在对方仍在校内且能回应时完成';
    } else if (option.kind === 'career' && option.type === 'apply') {
      chance = option.odds;
      risk = '申请后由单位审核资格、空缺和预算，此处估计的是获邀概率';
    } else if (option.kind === 'career' && option.type === 'train') {
      chance = staffedAt(option.destination, state.time, person => canLeadCareerTraining(person, option)) ? 0.94 : 0.68;
      risk = '实训须有带教在岗，按实际完成的课时记账';
    } else if (option.kind === 'development' || option.watchChild) {
      chance = developmentChance(resident, option, previous, situation.development);
      risk = option.growthCompanion || option.watchChild ? '需要对方仍在家，并有空完成这段互动'
        : option.growthPractice ? '练习可能受疲劳或当时状态影响' : '';
    } else if (option.meet || option.kind === 'visit' && option.target) {
      const contact = residentById.get(option.target);
      chance = contact?.location === option.destination && contact.mode === 'idle' ? 0.94
        : clamp((option.trigger?.type === 'accepted' ? 0.85 : 0.62) + (resident.relationships[option.target] ?? 0) * 0.002, 0.55, 0.97);
      risk = '对方的安排可能变化';
    } else if (option.kind === 'health') {
      const queued = (state.urban.healthcare.facilities[option.destination]?.waiting ?? 0) >= 3;
      chance = !care ? 0 : queued ? 0.63 : siteReady.staffed ? 0.94 : 0.73;
      risk = !care ? '服务容量不足、疗程太短，或医嘱无法在到期前完成'
        : queued ? '当前等候人数较多' : '接诊依赖合格人员、器械和在库医疗物资';
    } else if (travelTime > 14 && state.urban.weather.severity > 0.62) {
      chance = 0.86;
      risk = '恶劣天气可能打断较长的行程';
    }

    const next = {
      time, location: option.destination, jobMinutes,
      stress: previous.stress, moodValue: previous.moodValue,
      attended: option.kind === 'opportunity' ? [...previous.attended, option.id] : previous.attended,
      lastAction: option.id, lastTarget: option.target, carPlace, carCharge: afterDrive + charge,
      savings: Math.max(0, previous.savings - fare), purchases: previous.purchases, children: previous.children,
      medical: previous.medical, injury: previous.injury,
      water: previous.water, homeWater: previous.homeWater, thirst: Math.min(100, previous.thirst + (travelTime + option.duration) * 0.08),
      powerRestUntil: previous.powerRestUntil,
      invitedAt: option.kind === 'invite' ? previous.time : previous.invitedAt,
      careerActed: previous.careerActed || option.kind === 'career',
    };
    const treatedChild = childCare ? { ...child, location: child.home, onRoad: false, schoolCare: { ...child.schoolCare, phase: 'home' },
      medical: childCare.medical, exposure: { ...child.exposure, injury: childCare.injury }, needs: { ...child.needs,
        health: clamp(child.needs.health + childCare.healing) } } : null;
    const success = {
      reward,
      projected: {
        ...next, needs, growthOutcome: growthOutcome(time, option, 1, true, chance),
        stress: clamp(previous.stress + (option.moodChange?.[1] ?? (option.kind === 'support' ? -18 : 0))),
        moodValue: clamp(previous.moodValue + (option.moodChange?.[0] ?? (option.kind === 'support' ? 12 : 0))),
        location: nextLocation,
        jobMinutes: jobMinutes + (work ? dutyMinutes : 0),
        ...foodSummary(food.next, time),
        savings: Math.max(0, previous.savings - walletCost),
        purchases: householdItem || option.vehicle || option.personalVehicleService ? [...(previous.purchases ?? []), option.id] : previous.purchases,
        children: treatedChild ? { ...previous.children, [child.id]: treatedChild }
          : escort && child ? { ...previous.children, [child.id]: projectSchoolHandoff(food.child, option, time, true) } : previous.children,
        medical: care?.medical ?? previous.medical, injury: care?.injury ?? previous.injury,
        water: Math.max(0, previous.water + refill - waterStored - (waterUsed - fromReserve)),
        homeWater: previous.homeWater + waterStored - fromReserve,
        thirst: Math.max(0, next.thirst - refill * 23),
        powerRestUntil: option.kind === 'charge' ? time + 200 : previous.powerRestUntil,
      },
    };
    // Refused admission consumes the return journey, but leaves the child available for home care.
    const returnTravel = drop && chance > 0 ? escortTravelTime(resident, option.escortSchool, option.escortHome, previous.carPlace) : 0;
    const returned = drop && child && chance > 0 && Number.isFinite(returnTravel);
    const failureTime = returned ? time + returnTravel : time;
    const failure = chance < 1 ? {
      reward: timeCost + unmet + missedCare - (returned ? returnTravel * 0.52 : 0) - (option.kind === 'shop' || option.kind === 'meal' ? 13 : 9),
      projected: { ...next, time: failureTime, location: accompaniedCare && child ? child.home : returned ? option.escortHome : next.location,
        ...foodSummary(returned ? food.next : previous.food, failureTime),
        water: returned ? previous.water - (waterUsed - fromReserve) : previous.water,
        homeWater: returned ? previous.homeWater - fromReserve : previous.homeWater,
        needs: returned ? drift(before, returnTravel, time) : before,
        jobMinutes: dayOf(failureTime) === dayOf(time) ? jobMinutes : 0,
        children: returned ? { ...previous.children, [child.id]: projectSchoolHandoff(food.child, option, failureTime, false) } : previous.children,
        growthOutcome: growthOutcome(failureTime, option, 0, false, chance) },
    } : null;
    return {
      chance, success, failure,
      detail: detailed ? {
        chance, risk, arrival, travel: travelTime, duration: option.duration, pantry: previous.pantry, meal: meal + packedMeal, bought,
        probabilityLabel: option.kind === 'career' && option.type === 'apply' ? '预计单位发出录用概率' : undefined,
        walletCost, terms: [
          ['生活需求改善', benefit], ['出行与耗时', timeCost], ['剩余需求压力', unmet], ['班次与职责', duty],
          ['休息时机', restTiming], ['重复活动', repeated], ['过往结果', experience],
          ['地点拥挤', congestion], ['天气影响', exposure], ['照护时段冲突', missedCare], ['行动动因', incentive],
          ...Object.entries(preferences),
        ].filter(([, points]) => Math.abs(points) >= 0.15).map(([label, points]) => [label, Math.round(points * 10) / 10]),
      } : null,
    };
  }


  function developmentChance(resident, option, projected, profile) {
    const livePartner = lookup(option.growthCompanion ?? option.watchChild);
    if (option.growthCompanion && !canHelpWithMeal(livePartner, resident)) return 0;
    if (option.watchChild) {
      if (!livePartner || livePartner.age >= 18 || !guardiansOf(livePartner, lookup).includes(resident)) return 0;
      if (!childAtHome(resident, childInPlan(projected, livePartner))) return 0;
    }
    if (!option.growthPractice) return livePartner ? 0.91 : 1;
    return clamp(0.91 + (profile[option.growthAxis] ?? 0) * 0.14
      + (projected.needs.energy - 60) * 0.0016 - Math.max(0, projected.stress - 40) * 0.0023, 0.64, 0.98);
  }

  function situationFor(resident) {
    const friends = Object.keys(resident.relationships).sort((a, b) => resident.relationships[b] - resident.relationships[a])
      .slice(0, 6).map(id => residentById.get(id)).filter(Boolean);
    const contacts = friends.concat((present.get(resident.location) ?? []).slice(0, 4));
    const nearby = [...new Set(contacts)].filter(other => other.id !== resident.id && other.mode === 'idle'
      && !places[other.location].beds && !['work', 'study', 'sleep', 'health'].includes(other.activityKind)
      && other.activityUntil > state.time + 8)
      .slice(0, 2).map(other => ({
        id: other.id, name: other.name, place: other.location, until: other.activityUntil,
        trigger: peerTrigger(other, other.plan?.chosen ?? other.activity, 'presence', other.plan?.time ?? other.activityStarted ?? state.time,
          { place: other.location }),
      }));
    const local = venueChoices(resident.home);
    const openByMinute = new Map();
    const isOpen = (id, time) => {
      const key = id + ':' + Math.floor(time);
      if (!openByMinute.has(key)) openByMinute.set(key, operational(state, id, time));
      return openByMinute.get(key);
    };
    const supplies = pantryOwner(resident, lookup);
    const family = householdFoodMembers(resident, lookup);
    const otherShopper = family.find(person => person !== resident && (bagAmount(person, state.time) > 0.05
      || (person.trip?.option ?? person.action)?.kind === 'shop'));
    const customers = resident.age >= 12 ? householdCustomers(resident) : [];
    const pantry = pantryAmount(supplies, state.time);
    const range = resident.car ? 245 : resident.age >= 68 ? 112 : 171;
    const from = resident.location;
    const canReach = id => state.urban.assets[id]?.active && routeDistance(from, id) <= range;
    const reachable = ids => ids.filter(canReach);
    const library = decisionProfile(resident, local, state, time => withinShift(resident, hourOf(time)), canReach);
    const markets = reachable(local.market ?? []).filter(id => foodAmount(state, id) >= 0.12).slice(0, 3);
    const eateries = reachable(local.meal ?? []).filter(id => foodAmount(state, id) >= 0.08).slice(0, 3);
    const marketVariety = new Map(markets.map(id => [id, Object.values(foodStockAt(state, id)).filter(units => units >= 0.1).length]));
    const near = ids => ids.slice().sort((a, b) => routeDistance(from, a) - routeDistance(from, b));
    const homeWater = availableUtility(state, 'water', resident.home);
    const homePower = kitchenPower(state, resident.home);
    const schoolStaff = canTeach(resident);
    const schoolCover = schoolStaff && from === resident.work && campusChildren.has(from) && !schoolStaffAt(from, resident.id) ? from : null;
    const onCampus = person => person.schoolCare?.phase === 'school' ? person.schoolCare.school === from
      : person.work === from && canAttendCampus(person, from) && Boolean(schoolDay(person, state.time));
    const atSchool = onCampus(resident) ? from : null;
    const campusOccupants = atSchool ? (present.get(atSchool) ?? []).filter(person => person.id !== resident.id
      && person.location === atSchool && person.mode === 'idle') : [];
    campusOccupants.sort((a, b) => (resident.relationships[b.id] ?? 0) - (resident.relationships[a.id] ?? 0));
    const schoolContact = person => ({ id: person.id, name: person.name,
      trigger: peerTrigger(person, person.plan?.chosen ?? person.activity, 'presence', person.plan?.time ?? state.time, { place: atSchool }) });
    const campusPeers = campusOccupants.filter(person => onCampus(person) && Math.abs(person.age - resident.age) <= 4)
      .slice(0, 3).map(schoolContact);
    const campusStaff = campusOccupants.filter(person => person.work === atSchool && canTeach(person)
      && (person.activityKind === 'work' || person.action?.id === 'school-duty')).slice(0, 2).map(schoolContact);
    const communityConcerns = new Map();
    for (const memory of resident.incidentMemory) {
      const event = memory.source && state.urban.incidents.find(incident => incident.id === memory.id);
      if (!event || state.time > memory.time + 270) continue;
      const known = communityConcerns.get(event.district);
      const affinity = resident.relationships[memory.source] ?? 15;
      const strength = 3.6 + affinity * 0.086;
      if (!known || strength > known.strength) communityConcerns.set(event.district,
        { strength, name: memory.sourceName, title: memory.title, until: memory.time + 270 });
    }
    const concernSite = nuisanceAt(state, resident.home)?.source;
    const neighbors = (state.urban.landUse.complaints[concernSite] ?? [])
      .filter(entry => entry.residentId !== resident.id && state.time - entry.time < 16 * DAY
        && places[entry.home]?.district === places[resident.home].district);
    const communityPetition = neighbors.length ? { place: concernSite, count: neighbors.length, names: neighbors.slice(-3).map(entry => entry.name) } : null;
    const lastPay = resident.career.lastPay;
    const recentPay = lastPay && state.time - lastPay.time <= 3 * DAY ? lastPay.net : 0;
    const dividend = resident.career.lastDividend;
    const recentDividend = dividend && state.time - dividend.time <= 30 * DAY ? dividend.paid : 0;
    const schoolLimits = [];
    const dependents = resident.age >= 18 ? resident.children.map(lookup).filter(child => child && child.age < 18
      && guardiansOf(child, lookup).includes(resident)) : [];
    const escortDependents = dependents.flatMap(child => {
      if (child.age >= escortAge && !['school', 'stranded'].includes(child.schoolCare?.phase)) return [];
      const assigned = lookup(child.schoolCare?.claim);
      if (assigned) {
        if (assigned !== resident) schoolLimits.push(`${assigned.name}已经承担${child.name}的本次接送`);
        return [];
      }
      const duty = schoolDuty(child, state.time);
      if (duty?.kind === 'drop' && state.time >= duty.ready && !isOpen(duty.place, state.time)) {
        schoolLimits.push(`${places[duty.place].name}暂不接收学生，继续评估迟到或在家安排`);
      }
      if (!canEscort(resident)) {
        if (duty) schoolLimits.push(`${child.name}的接送由能出门的监护人评估`);
        return [];
      }
      const alternatives = guardiansOf(child, lookup)
        .filter(adult => adult !== resident && canEscort(adult)).map(adult => adult.name).join('、');
      return [{ child, alternatives }];
    });
    return {
      friends, nearby, local, library, isOpen, severity: state.urban.weather.severity, ...currentEnvironment(state, resident, undefined, supplies),
      careerOptions: resident.age >= 18 && resident.age < 60 && state.time % DAY >= 480 && state.time % DAY < 1280
        && !schoolCover && ((!resident.work || !withinShift(resident, hourOf(state.time)) || resident.career.applications.some(id =>
          state.urban.labor.applications[id]?.status === 'offered'))
        && !['project', 'repair', 'escort', 'health'].includes(resident.activityKind)) ? careerPlan(resident) : [],
      schoolStaff, schoolCover, escortDependents, duties: new WeakMap(), schoolLimits, atSchool, campusPeers, campusStaff,
      traits: resident.traits, interests: library.interests,
      development: developmentProfile(resident), lifeStage: resident.development.stage, caregiverFeedback: resident.development.feedback,
      toys: resident.provisions.toys ?? 0, carryingToys: Boolean(resident.provisions.carriedToys?.length),
      growth: library.newRole ?? resident.timeline.find(entry => ['入学', '升学', '转学', '复学', '搬家', '监护变更', '生活转折'].includes(entry.title)),
      communityConcerns, communityPetition, restrictions: state.urban.landUse.restrictions,
      recentPay, recentDividend, wagesDue: state.urban.finance.ledger.wagesDue[resident.id] ?? 0,
      stranded: resident.schoolCare?.phase === 'stranded',
      civic: resident.interests.includes('公益'),
      projectCompleted: state.urban.projects.some(project => project.kind === 'park' && project.status === 'complete'),
      projectOffers: projectOffers(state, resident),
      planningOffers: planningOffers(state, resident),
      foodOffers: foodDeliveryOffers(state, resident),
      industryOffers: industryOffers(state, resident),
      householdNeeds: customers.length ? Object.entries(householdGoods).flatMap(([item, spec]) => {
        const recipient = customers.find(person => (spec.maxAge === undefined || person.age <= spec.maxAge && person !== resident)
          && !resident.provisions.carriedToys?.some(parcel => item === 'toys' && parcel.recipientId === person.id)
          && (person.provisions[item] ?? 0) < spec.reorder);
        const reserve = item === 'toys' ? Math.max(0.28, foodTarget(family) * maxFoodPrice) : 0;
        if (!recipient || resident.career.savings < reserve + spec.price * 0.15) return [];
        const place = reachable(local.market ?? []).find(id => goodsMarkets.includes(id) && industryStock(state, id, item) >= 0.16);
        return place ? [{ id: `shop-${item}${recipient === resident ? '' : `:${recipient.id}`}`, item, place, recipient,
          label: spec.label, bonus: item === 'clothing' ? 40 : item === 'essentials' ? 29 : item === 'toys' ? 21 + resident.traits.family * 13 : 24 }] : [];
      }) : [],
      vehicleMarket: vehicleInStock(state, resident) && (vehicleNeedsReplacement(state, resident) || routeDistance(resident.home, resident.work) > 104),
      vehicleService: roadworthyCar(state, resident) && driveState(resident).condition < 0.56 && industryStock(state, vehicleDealer, 'parts') >= 0.29
        && resident.career.savings >= vehicleServicePrice && routeDistance(resident.location, vehicleDealer) < 295,
      pantry, markets, eateries, marketVariety, homeWater, homePower, homeWaterOff: homeWater < 0.035, homePowerOff: homePower < 0.028,
      canServe: id => hasCookingSupply(availableUtility(state, 'power', id), availableUtility(state, 'water', id)),
      shopsOwnFood: resident.age >= 18 || supplies === resident,
      shoppingTarget: foodTarget(family),
      familyHunger: Math.max(0, ...family.filter(person => person !== resident).map(person => person.needs.hunger - 30)),
      otherShopper, restock: supplies.provisions.lastRestock,
      cookHelper: resident.age < escortAge ? guardiansOf(resident, lookup).find(adult => canHelpWithMeal(adult, resident)) : null,
      dependents, childCare: new Map(),
      otherCaregiver: family.some(person => person !== resident && person.age >= 18 && person.mode === 'idle' && person.location === resident.home),
      taps: reachable(near(waterPoints).filter(id => availableUtility(state, 'water', id) >= 0.16)).slice(0, 2),
      shelters: reachable(near(poweredShelters).filter(id => availableUtility(state, 'power', id) >= 0.22)).slice(0, 2),
      production: productionShift(state, resident.work),
      patrolPlaces: resident.work === 'order_station' ? patrolStops.slice().sort((a, b) =>
        securityCondition(state, places[a].district) - securityCondition(state, places[b].district)).slice(0, 3) : [],
      care: careContext(state, resident, routeDistance,
        (id, program) => staffedAt(id, state.time, person => medicalStaffCan(person, id, program)), careTravelMinutes),
      evacuation: evacuationOffers(context, resident, resident),
      nuisance: nuisanceComplaint(state, resident),
      outreach: state.communityEvents.find(event => event.kind === 'clinic' && event.end > state.time),
      responses: responseActions(resident, state, local.health?.find(id => isOpen(id, state.time)
        && healthSites[id]?.programs.some(program => ['emergency', 'primary'].includes(program)))),
      opportunities: [
        ...resident.opportunities.slice(-8),
        ...state.communityEvents.filter(event => event.kind !== 'clinic' && event.end > state.time && distance(places[event.place], resident) < 76).slice(0, 3).map(event => ({
          id: event.id, place: event.place, label: '参加' + event.label, end: event.end, effects: event.effects,
          source: '社区活动', bonus: event.kind === 'clinic' && resident.needs.health < 68 ? 15 : 8,
        })),
      ],
    };
  }

  function onClosedRoad(point) {
    if (!blocked.size) return false;
    const segment = segmentAt(point);
    const { axis, from, to } = segment;
    const across = axis === 'x' ? 'z' : 'x';
    // A person on the closed span cannot use the router's access leg to jump to a parallel road.
    return blocked.has(segment.id) && point[axis] > from[axis] + 0.001 && point[axis] < to[axis] - 0.001
      && Math.abs(point[across] - from[across]) <= 3.2;
  }

  function walkPoints(from, to) {
    return onClosedRoad(from) ? [] : routeBetween(from, to, 'walk', blocked).points;
  }

  function walkingLeg(trip, from, to) {
    trip.points = walkPoints(from, to);
    trip.index = 0;
    trip.routeRevision = routeRevision;
  }

  function canEscort(resident) {
    return resident.needs.health >= 42 && !(resident.medicalLeaveDay > dayOf(state.time))
      && !['health', 'care-escort', 'repair', 'food-haul', 'industry-haul', 'project'].includes(resident.activityKind)
      && !['freight', 'incident'].includes(resident.trip?.phase);
  }

  function canHelpWithMeal(adult, child) {
    return adult?.age >= 18 && adult.mode === 'idle' && adult.location === child.home && adult.needs.health >= 35
      && !['escort', 'sleep', 'health'].includes(adult.activityKind);
  }

  function campusContactAt(option, target) {
    const campus = option.destination;
    return target?.mode === 'idle' && target.location === campus
      && (option.schoolContact === 'staff' ? target.work === campus && canTeach(target)
        && (target.activityKind === 'work' || target.action?.id === 'school-duty')
        : canAttendCampus(target, campus) && (target.schoolCare?.phase === 'school' || Boolean(schoolDay(target, state.time, campus))));
  }

  function unsafeEscortHome(child, id = child.home) {
    return !habitableHome(state, id) || Boolean(child.evacuation && !safeEmergencyHome(state, id));
  }

  function schoolDuty(child, at, guardian, projected) {
    const duty = careDuty(child, at);
    if (!duty || child.healthTrip?.guardian || child.evacuation?.following || child.schoolCare?.retryAt > at) return null;
    const unsafe = unsafeEscortHome(child);
    if (duty.kind === 'drop' && (unsafe || child.needs.health < 51 || child.medicalLeaveDay > dayOf(at))) return null;
    if (duty.kind === 'pickup' && unsafe && schoolStaffAt(duty.place, null, true)) return null;
    if (duty.kind === 'recover' && unsafe && guardiansOf(child, lookup).some(adult => adult === guardian
      ? projected.location === child.location && (!child.onRoad || adult.location === child.location && distance(adult, child) <= 8)
      : canEscort(adult) && adult.mode === 'idle' && adult.location === child.location && distance(adult, child) <= 8)) return null;
    if (duty.kind === 'pickup' && (!operational(state, duty.place, at) || child.needs.health < 48)) {
      return { ...duty, ready: at, due: at + 24, emergency: true };
    }
    return duty;
  }

  function needsCampusCoverage(adult, duty) {
    return canTeach(adult) && campusChildren.has(adult.work) && adult.location === adult.work && !schoolStaffAt(adult.work, adult.id)
      && !(duty?.kind === 'pickup' && duty.place === adult.work && campusChildren.get(adult.work) === 1);
  }

  function nudgeFamilyDecisions() {
    for (const child of state.residents) {
      if (child.age < escortAge && urgentChildCare(child, state.time) && !(child.healthTrip?.wakeAt > state.time)
        && carePickup(child, state.time)) {
        for (const adult of guardiansOf(child, lookup)) {
          if (!canEscort(adult) || adult.mode !== 'idle' || ['escort', 'evacuation'].includes(adult.action?.kind)
            || needsCampusCoverage(adult)) continue;
          adult.activityUntil = Math.min(adult.activityUntil, state.time + 1);
          adult.chatUntil = Math.min(adult.chatUntil, state.time + 1);
        }
        (child.healthTrip ??= {}).wakeAt = state.time + 45;
      }
      if (child.age >= escortAge && !child.schoolCare) continue;
      const duty = schoolDuty(child, state.time);
      if (!duty || child.schoolCare?.claim || duty.ready - state.time > 125) continue;
      if (child.schoolCare?.wakeAt > state.time) continue;
      let prompted = false;
      for (const adult of guardiansOf(child, lookup)) {
        if (!canEscort(adult) || adult.mode !== 'idle' || ['escort', 'evacuation'].includes(adult.action?.kind)
          || needsCampusCoverage(adult, duty)) continue;
        const home = duty.kind !== 'drop' && unsafeEscortHome(child) ? duty.place : child.home;
        const { handoff, arrival, travel } = escortLegs(adult, { time: state.time, location: adult.location, carPlace: adult.parking?.place },
          duty.kind, duty.place, home, duty.ready);
        if (!Number.isFinite(travel) || duty.ready > handoff + 15) continue;
        if (duty.kind === 'drop' && (!operational(state, duty.place, arrival) || arrival >= duty.due)) continue;
        adult.activityUntil = Math.min(adult.activityUntil, state.time + 1);
        adult.chatUntil = Math.min(adult.chatUntil, state.time + 1);
        prompted = true;
      }
      if (prompted) (child.schoolCare ??= {}).wakeAt = state.time + 30;
    }
  }

  function escortPassenger(child, adult) {
    child.x = adult.x + Math.cos(adult.heading) * 0.85;
    child.z = adult.z - Math.sin(adult.heading) * 0.85;
    child.heading = adult.heading;
    child.location = adult.location;
    child.destination = adult.destination;
    child.mode = adult.mode;
    child.onRoad = adult.onRoad;
  }

  function evacuationFollowers(adult, option) {
    if (option?.kind !== 'evacuation') return [];
    return option.companions.map(lookup).filter(child => child?.evacuation?.following === adult.id);
  }

  function finishEvacuationFollower(child, succeeded) {
    if (child.evacuation) child.evacuation.following = null;
    child.mode = 'idle';
    child.activityKind = 'idle';
    child.activity = succeeded ? '已和监护人到达住处' : '等待监护人重新安排安置';
    child.activityUntil = state.time + TICK;
    if (!succeeded && child.onRoad) {
      child.schoolCare = { ...child.schoolCare, phase: 'stranded', claim: null, note: child.activity };
    }
  }

  function unlinkEvacuation(adult, option = adult.trip?.option ?? adult.action) {
    for (const child of evacuationFollowers(adult, option)) finishEvacuationFollower(child, false);
  }

  function escortedRiders(adult, option = adult.trip?.option) {
    if (option?.kind === 'evacuation') return evacuationFollowers(adult, option).map(child => child.id);
    if (option?.kind === 'care-escort') {
      const child = lookup(option.careChild);
      return child?.healthTrip?.guardian === adult.id && child.healthTrip.pickedAt != null ? [child.id] : [];
    }
    if (!option?.escortChild) return [];
    const child = lookup(option.escortChild);
    return child?.schoolCare?.phase === 'walking' && child.schoolCare.claim === adult.id ? [child.id] : [];
  }

  function unlinkEscort(person) {
    const option = person.trip?.option ?? person.action;
    const child = option?.escortChild && lookup(option.escortChild);
    if (child?.schoolCare?.claim === person.id) {
      child.schoolCare.claim = null;
      if (child.schoolCare.phase === 'walking') {
        child.schoolCare.phase = 'stranded';
        child.schoolCare.note = '陪同中断，等待另一位监护人接回';
        child.mode = 'idle';
        child.activityUntil = state.time;
        child.onRoad = true;
      }
    }
  }

  function finishEscort(adult, child, option, succeeded, reason) {
    adult.mode = 'idle';
    adult.trip = null;
    adult.action = null;
    adult.activityKind = 'idle';
    adult.activity = reason;
    adult.activityUntil = state.time + 2;
    adult.lastAction = option.id;
    if (child?.schoolCare?.claim === adult.id) {
      child.schoolCare.claim = null;
      child.schoolCare.note = reason;
      if (!succeeded) child.schoolCare.retryAt = state.time + 12;
    }
    if (succeeded) {
      adult.needs = applyEffects(adult.needs, option.effects);
      deepen(adult, child, 1.6);
      setMood(child, 2.5, -3, reason);
      growthEvent(child, state.time, '接送交接', reason, adult.id);
      addGrowthExperience(child, 'care', Math.min(16, Math.max(0, state.time - (adult.plan?.committedAt ?? state.time))));
    }
    observeDecisionOutcome(adult, option, 1, succeeded, reason);
  }

  function pauseEscort(adult, option, label, until) {
    adult.mode = 'idle';
    adult.trip = null;
    adult.action = option;
    adult.activityKind = 'escort';
    adult.activity = label;
    adult.activityUntil = until;
  }

  function startEscort(adult, option) {
    const child = lookup(option.escortChild);
    const duty = child && schoolDuty(child, state.time);
    if (!canEscort(adult) || duty?.kind !== option.escortStage || duty.place !== option.escortSchool
      || !guardiansOf(child, lookup).includes(adult) || child.schoolCare?.claim || needsCampusCoverage(adult, duty)) {
      finishEscort(adult, child, option, false, '接送分工或校方情况已变化，重新安排');
      return;
    }
    (child.schoolCare ??= {}).claim = adult.id;
    if (duty.kind === 'drop') {
      reach(adult, { ...option, escortStage: 'meet', destination: child.home });
    } else if (duty.kind === 'recover') {
      localWalk(adult, option, walkPoints(adult, child), 'escort-recover');
    } else {
      reach(adult, option);
    }
  }

  function finishCareEscort(adult, child, option, home, reason) {
    const trip = child?.healthTrip;
    const claimed = trip?.guardian === adult.id;
    const succeeded = Boolean(home && claimed && trip.treatedAt != null);
    if (claimed && trip.pickedAt != null) {
      child.action = null;
      child.mode = 'idle';
      child.destination = child.location;
      child.activityKind = 'idle';
      child.activity = home ? '已由监护人陪同返家' : '等待监护人接回';
      child.activityUntil = state.time + 1;
      child.onRoad = !home;
      child.schoolCare = { ...child.schoolCare, claim: null, phase: home ? 'home' : 'stranded' };
      child.medical.lastEscort = { guardianId: adult.id, guardianName: adult.name, pickup: trip.pickup, pickedAt: trip.pickedAt,
        site: option.careSite, arrivedAt: trip.arrivedAt, treatedAt: trip.treatedAt, returnedAt: home ? state.time : null, reason };
      if (succeeded) {
        addGrowthExperience(child, 'care', Math.min(25, state.time - trip.pickedAt));
        growthEvent(child, state.time, '陪诊返家', reason, adult.id);
        deepen(adult, child, 2);
      }
      record('health', `${adult.name}陪${child.name}就医`, reason, [adult.id, child.id]);
    }
    if (claimed) child.healthTrip = succeeded ? null : { retryAt: state.time + 25 };
    adult.trip = null;
    adult.action = null;
    adult.mode = 'idle';
    adult.activityKind = 'idle';
    adult.activity = reason;
    adult.activityUntil = state.time + 2;
    adult.lastAction = option.id;
    if (succeeded) adult.needs = applyEffects(adult.needs, option.effects);
    observeDecisionOutcome(adult, option, Number(home), succeeded, reason);
  }

  function unlinkCareEscort(adult, option) {
    if (option?.kind !== 'care-escort') return;
    const child = lookup(option.careChild);
    if (child?.healthTrip?.guardian !== adult.id) return;
    finishCareEscort(adult, child, option, false, '陪诊中断，等待其他监护人接手');
  }

  function startCareEscort(adult, option) {
    const child = lookup(option.careChild);
    if (!child || !canEscort(adult) || !guardiansOf(child, lookup).includes(adult) || carePickup(child, state.time) !== option.carePickup
      || !needsChildCare(child, state.time) || needsCampusCoverage(adult)) {
      finishCareEscort(adult, child, option, false, '监护分工、孩子的状况或接收地点已变化');
      return;
    }
    child.healthTrip = { guardian: adult.id, pickup: option.carePickup, site: option.careSite };
    reach(adult, { ...option, destination: option.carePickup, label: `去接${child.name}陪诊` });
  }

  function careEscortArrived(adult, option) {
    const child = lookup(option.careChild);
    const trip = child?.healthTrip;
    adult.mode = 'idle';
    adult.trip = null;
    adult.location = adult.destination = option.destination;
    adult.onRoad = false;
    if (trip?.guardian !== adult.id || !guardiansOf(child, lookup).includes(adult)) {
      finishCareEscort(adult, child, option, false, '监护人或孩子的安排已变化');
      return;
    }
    if (option.careStage === 'meet') {
      const staff = child.schoolCare?.phase === 'school' && schoolStaffAt(option.carePickup, adult.id, true);
      const atPickup = child.mode === 'idle' && !child.onRoad && child.location === option.carePickup
        && !child.schoolCare?.claim && !child.evacuation;
      if (!canEscort(adult) || !atPickup || (child.schoolCare?.phase === 'school' ? !staff : !childAtHome(adult, child))
        || !needsChildCare(child, state.time) || option.visit.expires && option.visit.expires <= state.time) {
        finishCareEscort(adult, child, option, false, '孩子未能交接或医嘱已过期');
        return;
      }
      if (staff) {
        const count = (campusChildren.get(option.carePickup) ?? 1) - 1;
        if (count <= 0) campusChildren.delete(option.carePickup);
        else campusChildren.set(option.carePickup, count);
        child.schoolCare.phase = 'home';
        child.schoolCare.pickup = { time: state.time, adultId: adult.id, name: adult.name, school: option.carePickup, staffId: staff.id, reason: '陪诊' };
      }
      finishActivity(child, true);
      modelRuntime.cancel(child.id);
      modelPending.delete(child.id);
      child.chatUntil = 0;
      child.activityKind = 'travel';
      child.activity = '和监护人一起前往医疗设施';
      child.trip = child.parkPath = null;
      trip.pickedAt = state.time;
      reach(adult, { ...option, careStage: 'outbound', destination: option.careSite });
    } else if (option.careStage === 'outbound') {
      escortPassenger(child, adult);
      trip.arrivedAt = state.time;
      const program = option.visit.medicalProgram;
      const end = state.time + option.visit.duration;
      if (!hasCareOrder(child.medical, program, end) || !operational(state, option.careSite)
        || !operational(state, option.careSite, end) || careCapacity(state, option.careSite, program) < minimumVisitMinutes(program)) {
        returnFromCare(adult, child, option, '到诊时设施、耗材或医嘱已变化');
        return;
      }
      const visit = { ...option.visit, careGuardian: adult.id };
      startActivity(child, visit, true);
      adult.action = { ...option, careStage: 'visit' };
      adult.activityKind = 'care-escort';
      adult.activity = `陪${child.name}等候接诊`;
      adult.activityUntil = child.activityUntil;
    } else {
      escortPassenger(child, adult);
      if (option.destination !== child.home && !unsafeEscortHome(child)) returnFromCare(adult, child, option, option.careNote);
      else finishCareEscort(adult, child, option, !unsafeEscortHome(child), unsafeEscortHome(child)
        ? '住处暂不安全，需要重新安排安置' : `${option.careNote}，已陪孩子到家`);
    }
    if (child.healthTrip?.guardian === adult.id && adult.trip) escortPassenger(child, adult);
  }

  function returnFromCare(adult, child, option, note) {
    if (unsafeEscortHome(child)) {
      finishCareEscort(adult, child, option, false, '住处暂不安全，需要重新安排安置');
      return;
    }
    child.activityKind = 'travel';
    child.activity = '和监护人一起返家';
    reach(adult, { ...option, careStage: 'return', destination: child.home, label: `陪${child.name}返家`, careNote: note });
  }

  function takeChild(adult, child, option, destination, stage, label) {
    finishActivity(child, true);
    if (modelPending.has(child.id)) {
      modelRuntime.cancel(child.id);
      modelPending.delete(child.id);
    }
    child.chatUntil = 0;
    child.trip = null;
    child.parkPath = null;
    child.schoolCare.phase = 'walking';
    child.activity = label;
    child.activityKind = 'travel';
    adult.onRoad = false;
    reach(adult, { ...option, destination, escortStage: stage, label });
    if (child.schoolCare.phase === 'walking') escortPassenger(child, adult);
  }

  function preventUnsafeEscortArrival(adult, option) {
    if (option.kind !== 'escort' || !['home', 'meet'].includes(option.escortStage)) return false;
    const child = lookup(option.escortChild);
    if (!child || !unsafeEscortHome(child, option.destination)) return false;
    const reason = '住处暂不安全，不办理返家交接';
    const travelling = adult.mode !== 'idle';
    adult.onRoad ||= travelling || option.escortStage === 'home' && child.onRoad;
    adult.destination = adult.location;
    if (child.schoolCare?.claim === adult.id && child.schoolCare.phase === 'walking') {
      if (travelling) escortPassenger(child, adult);
      child.destination = child.location;
      child.mode = 'idle';
      child.schoolCare.phase = 'stranded';
      child.activity = '住处暂不安全，等待监护人安排住处';
      child.activityKind = 'idle';
      child.activityUntil = state.time + TICK;
    }
    finishEscort(adult, child, option, false, reason);
    return true;
  }

  function escortArrived(adult, option) {
    if (preventUnsafeEscortArrival(adult, option)) return;
    const child = lookup(option.escortChild);
    adult.trip = null;
    adult.mode = 'idle';
    adult.location = adult.destination = option.destination;
    adult.onRoad = false;
    if (!child || child.schoolCare?.claim !== adult.id) {
      finishEscort(adult, child, option, false, '接送对象的安排已变化');
      return;
    }
    const care = child.schoolCare;
    if (care.phase === 'walking') escortPassenger(child, adult);
    if (care.phase !== 'walking' && !canEscort(adult)) {
      finishEscort(adult, child, option, false, '原监护人暂时无法交接，请另一位监护人接手');
      return;
    }
    const school = places[option.escortSchool];
    const escortTime = { time: state.time, adultId: adult.id, name: adult.name };
    if (option.escortStage === 'meet') {
      if (child.location !== child.home || child.mode !== 'idle' || care.phase === 'school'
        || child.work !== school.id || child.needs.health < 51 || state.time >= option.due) {
        finishEscort(adult, child, option, false, '孩子的状态或上学时间已变化，未出发');
        return;
      }
      packLunch(state, adult, child, pantryOwner(child, lookup));
      takeChild(adult, child, option, school.id, 'admit', `陪${child.name}去${school.name}`);
    } else if (option.escortStage === 'admit') {
      const staff = schoolStaffAt(school.id, null, true);
      const open = operational(state, school.id);
      const capacity = school.service === 'nursery'
        ? nurseryCapacity(state, school.id, present.get(school.id)?.filter(person => canSupervise(person, school.id, null, true)).length ?? 0)
        : state.urban.assets[school.id].capacity;
      const full = capacity > 0 && (campusChildren.get(school.id) ?? 0) >= capacity;
      if (state.time < option.due && child.needs.health >= 51 && open && !full) {
        if (state.time < option.ready || !staff) {
          const waitUntil = Math.min(option.due, option.waitUntil ?? Math.max(option.ready, state.time) + 22);
          const teacherOnTheWay = state.time >= waitUntil && state.residents.some(person => person.id !== adult.id
            && person.work === school.id && person.needs.health >= 35 && !(person.medicalLeaveDay > dayOf(state.time))
            && person.trip?.option?.kind === 'work' && person.trip.option.destination === school.id && canTeach(person));
          if (state.time < waitUntil || teacherOnTheWay) {
            pauseEscort(adult, { ...option, waitUntil }, `陪${child.name}等教职工交接`, state.time + 3);
            return;
          }
        } else {
          Object.assign(care, {
            phase: 'school', school: school.id, drop: { ...escortTime, school: school.id, staffId: staff.id, staffName: staff.name,
              trigger: peerTrigger(adult, adult.plan?.chosen ?? option.label, 'school-handoff', state.time, { place: school.id }) },
            retryAt: 0,
          });
          campusChildren.set(school.id, (campusChildren.get(school.id) ?? 0) + 1);
          escortPassenger(child, adult);
          child.activityUntil = state.time + 1;
          child.activity = '已由监护人交接给校方';
          child.activityKind = 'idle';
          finishEscort(adult, child, option, true, `已把${child.name}交给${staff.name}`);
          record('study', `${adult.name}送${child.name}到校`, `在${school.name}由${staff.name}接收。`, [adult.id, child.id, staff.id]);
          return;
        }
      }
      const reason = full ? '照护名额已满' : !open ? '校方临时暂停服务' : state.time >= option.due ? '已过入校时段' : '没有可接收的教职工或孩子需要休息';
      reach(adult, { ...option, destination: child.home, escortStage: 'home', refusal: reason, label: `陪${child.name}返回家中` });
    } else if (option.escortStage === 'pickup' || option.escortStage === 'recover') {
      if (option.escortStage === 'pickup' && care.phase !== 'school' || option.escortStage === 'recover' && care.phase !== 'stranded') {
        finishEscort(adult, child, option, false, '孩子已由其他照护人接走');
        return;
      }
      if (option.escortStage === 'pickup' && !option.emergency && state.time < option.ready
        && operational(state, school.id) && child.needs.health >= 48) {
        pauseEscort(adult, option, `在校门口等${child.name}放学`, option.ready);
        return;
      }
      if (option.escortStage === 'pickup' && unsafeEscortHome(child) && schoolStaffAt(school.id, null, true)) {
        finishEscort(adult, child, option, false, '住处暂不安全，由在岗教职工继续照护');
        return;
      }
      const staff = schoolStaffAt(school.id, adult.id);
      care.pickup = { ...escortTime, school: school.id, staffId: staff?.id };
      const remaining = (campusChildren.get(school.id) ?? 0) - 1;
      if (care.phase === 'school' && remaining <= 0) campusChildren.delete(school.id);
      else if (care.phase === 'school') campusChildren.set(school.id, remaining);
      if (option.escortSafeReturn === false && unsafeEscortHome(child)) {
        const reason = `住处暂不安全，${adult.name}已在现场接管${child.name}的照护`;
        finishActivity(child, true);
        adult.onRoad = child.onRoad;
        care.phase = 'stranded';
        escortPassenger(child, adult);
        child.activity = '和监护人一起等待安全安置';
        child.activityKind = 'idle';
        child.activityUntil = state.time + TICK;
        finishEscort(adult, child, option, true, reason);
        return;
      }
      takeChild(adult, child, option, child.home, 'home', `陪${child.name}回家`);
    } else {
      if (option.destination !== child.home) {
        reach(adult, { ...option, destination: child.home, label: `陪${child.name}去新家` });
        return;
      }
      care.phase = 'home';
      escortPassenger(child, adult);
      child.activity = '已和监护人一起到家';
      child.activityKind = 'idle';
      child.activityUntil = state.time + 1;
      care.homeAt = state.time;
      finishEscort(adult, child, option, !option.refusal, option.refusal
        ? `${option.refusal}，已陪${child.name}返回家中` : `已陪${child.name}到家`);
      if (!option.refusal) record('study', `${adult.name}接${child.name}回家`, `已共同到达${places[child.home].name}。`, [adult.id, child.id]);
    }
  }

  function localWalk(resident, option, points, phase) {
    if (!points.length) {
      waitForRoad(resident, option);
      return;
    }
    resident.activity = option.label;
    resident.activityKind = 'travel';
    resident.destination = option.destination;
    resident.mode = 'walk';
    resident.trip = { option, points, index: 0, phase, routeRevision };
  }

  function waitForRoad(resident, option = resident.trip?.option) {
    unlinkEvacuation(resident, option);
    if (option?.kind === 'care-escort') {
      const child = lookup(option.careChild);
      if (child?.healthTrip?.guardian === resident.id && child.healthTrip.pickedAt != null) {
        resident.onRoad = true;
        resident.mode = 'idle';
        resident.trip = null;
        resident.action = { ...option, waitingRoad: true };
        resident.activityKind = 'care-escort';
        resident.activity = `和${child.name}等道路恢复`;
        resident.activityUntil = state.time + 8;
      } else finishCareEscort(resident, child, option, false, '道路中断，请其他监护人重新评估陪诊');
      return;
    }
    if (option?.kind === 'escort') {
      const child = lookup(option.escortChild);
      if (child?.schoolCare?.phase === 'walking' && child.schoolCare.claim === resident.id) {
        resident.onRoad = true;
        pauseEscort(resident, { ...option, waitingRoad: true }, `和${child.name}在安全位置等道路恢复`, state.time + 8);
      } else {
        finishEscort(resident, child, option, false, '道路暂时不通，请其他监护人评估接送');
      }
      return;
    }
    releaseProjectTask(context, resident);
    cancelFoodDelivery(state, resident);
    cancelIndustry(state, resident);
    resident.trip = null;
    resident.action = null;
    resident.mode = 'idle';
    resident.activityKind = 'idle';
    resident.activity = '道路暂时不通，等待重新安排';
    resident.activityUntil = state.time + 8;
    if (option) observeDecisionOutcome(resident, option, 0, false, '道路中断，暂时无法到达目的地。');
  }

  function arrive(resident, option) {
    if (option.kind === 'care-escort') {
      careEscortArrived(resident, option);
      return;
    }
    if (option.kind === 'escort') {
      escortArrived(resident, option);
      return;
    }
    const trails = trailsByPark.get(option.destination);
    if (!trails || option.effect || resident.parkPath || !operational(state, option.destination)) {
      startActivity(resident, option, option.kind === 'evacuation' || Boolean(resident.parkPath));
      return;
    }
    const visitors = state.residents.filter(person => (person.location === option.destination && person.mode === 'idle')
      || (person.trip?.phase === 'park' && person.destination === option.destination));
    const trailsWithSpace = trails.filter(trail => visitors.every(person => person === resident
      || distance(trail.at(-1), person.trip?.phase === 'park' ? person.trip.points.at(-1) : person) > 1.3));
    if (!trailsWithSpace.length) {
      startActivity(resident, option);
      return;
    }
    const trail = trailsWithSpace[Math.floor(resident.random() * trailsWithSpace.length)];
    localWalk(resident, option, trail, 'park');
  }

  function reach(resident, option) {
    if (preventUnsafeEscortArrival(resident, option)) return;
    const responding = option.effect === 'aid' || option.effect === 'repair';
    if (['fire-wait', 'wait-for-access'].includes(option.id) || option.kind === 'school-wait' && resident.schoolCare?.phase === 'stranded') {
      startActivity(resident, option, true);
      return;
    }
    if (resident.parkPath && (option.destination !== resident.location || responding)) {
      localWalk(resident, option, resident.parkPath.slice().reverse(), 'leave-park');
      resident.parkPath = null;
      return;
    }
    const response = vanAssignment(resident, option);
    if (response && routeDistance(resident, response.point) > 120) {
      resident.mode = 'car';
      resident.activity = option.label;
      resident.activityKind = 'travel';
      resident.destination = option.destination;
      resident.trip = { option, phase: 'service-van', vanTo: response.point, truck: `repair-${response.slot}` };
      drivingLeg(resident.trip, resident, response.point, repairVanSpeed);
      return;
    }
    if (responding) {
      const incident = state.urban.incidents.find(item => item.id === option.incidentId);
      if (incident) {
        const segment = segmentAt(incident);
        const axis = segment.axis === 'x' ? 'z' : 'x';
        const side = Math.sign(resident[axis] - segment.from[axis]) || 1;
        const point = incident.networkEdge ? { x: incident.x + 0.38, z: incident.z + 0.49 }
          : { x: incident.x, z: incident.z, [axis]: segment.from[axis] + side * 3.95 };
        localWalk(resident, option, walkPoints(resident, point), 'incident');
        if (resident.trip) resident.trip.incidentPoint = point;
        return;
      }
    }
    if ((!resident.onRoad && resident.location === option.destination)
      || (resident.location === option.destination && ['report', 'relay'].includes(option.effect))
      || distance(resident, places[option.destination].entrance) < 1.6) {
      arrive(resident, option);
      return;
    }
    const closedUnderfoot = onClosedRoad(resident);
    const road = closedUnderfoot ? null : routeBetween(resident, option.destination, 'walk', blocked);
    if (!road?.points.length) {
      resident.onRoad = closedUnderfoot || resident.onRoad;
      waitForRoad(resident, option);
      return;
    }
    resident.onRoad = false;
    resident.activity = option.label;
    resident.activityKind = 'travel';
    resident.destination = option.destination;
    const directTime = road.distance / (WALK_SPEED * state.urban.weather.speed);
    const canUseCar = Boolean(resident.car && roadworthyCar(state, resident)
      && driveState(resident).charge >= drivingEnergy(routeDistance(resident.location, option.destination, 'car')) * drivingReserve);
    const fare = busFare(1 + escortedRiders(resident, option).length);
    const bus = resident.career.savings >= fare && state.busRate > 0.1 && road.distance >= 32 && (!canUseCar || resident.transitPreference > 0.56)
      ? transitBetween(resident, option.destination, state.busClock, state.busRate,
        places[resident.location]?.urbanExtension || places[option.destination].urbanExtension) : null;
    if (bus) {
      const { departure: departureStop, arrival: arrivalStop, journey, duration: transitTime } = bus;
      const escortTime = option.kind === 'escort'
        ? Math.min(option.escortStage === 'admit' ? option.due - state.time - 4 : Infinity,
          escortTravelTime(resident, resident.location, option.destination, resident.parking?.place) + 6) : Infinity;
      if (transitTime <= escortTime && transitTime <= directTime * (1.55 + 0.62 * resident.transitPreference) + 14) {
        const departure = routeBetween(resident, departureStop, 'walk', blocked);
        resident.mode = 'walk';
        resident.trip = { option, points: departure.points, index: 0, phase: 'first', departureStop, arrivalStop, journey, routeRevision };
        return;
      }
    }
    if (resident.parking?.slot && !(resident.carUnavailableUntil > state.time) && road.distance > 34 && canUseCar
      && (['work', 'escort'].includes(option.kind) || resident.transitPreference < 0.71 || resident.needs.energy < 45)) {
      const pickup = routeBetween(resident, resident.parking, 'walk', blocked);
      const parking = pickup.distance < 22 && !blocked.has(resident.parking.segmentId) ? parkingAt(option.destination, resident.id) : null;
      if (parking) {
        resident.mode = 'walk';
        resident.trip = { option, points: pickup.points, index: 0, phase: 'pickup', parking, routeRevision };
        return;
      }
    }
    resident.mode = 'walk';
    resident.trip = { option, points: road.points, index: 0, phase: 'direct', routeRevision };
  }

  function vanAssignment(resident, option) {
    if (!['repair', 'collect-repair'].includes(option.effect)) return null;
    const incident = state.urban.incidents.find(item => item.id === option.incidentId);
    if (!incident?.networkEdge || !incident.dispatched.includes(resident.id) || !canTakeRepairShift(state, resident, incident)) return null;
    const point = option.effect === 'repair' ? { x: incident.x + 0.38, z: incident.z + 0.49 } : option.destination;
    const slot = [0, 1, 2].find(id => !state.residents.some(person => person.trip?.phase === 'service-van' && person.trip.truck === `repair-${id}`));
    return slot === undefined ? null : { point, slot };
  }

  function sendOpportunity(target, opportunity) {
    if (!target || target.age < 6 || opportunity.end <= state.time || target.opportunities.some(item => item.id === opportunity.id)) return false;
    target.opportunities = target.opportunities.filter(item => item.end > state.time).slice(-7);
    target.opportunities.push(opportunity);
    const confirmedCurrentInvite = target.action?.invitationId && opportunity.id === `confirm-${target.action.invitationId}`;
    if (target.mode === 'idle' && (!target.action || confirmedCurrentInvite || ['leisure', 'errand', 'rest', 'support'].includes(target.action.kind))) {
      target.activityUntil = Math.min(target.activityUntil, state.time + 3 + target.random() * 4);
    }
    return true;
  }

  function invite(resident, option) {
    const friend = residentById.get(option.target);
    if (!friend) return;
    resident.lastInviteAt = state.time;
    const inviteId = `invite-${resident.id}-${++nextId}`;
    const end = state.time + 115;
    if (!sendOpportunity(friend, {
      id: inviteId,
      target: resident.id,
      meet: true,
      place: option.destination,
      label: `赴${resident.name}的邀约`,
      source: `${resident.name}发来的邀请`,
      nodeId: 'peer-invitation',
      trigger: peerTrigger(resident, option.label, 'invite', state.time, { place: option.destination, opportunityId: inviteId }),
      respondsTo: inviteId,
      end,
      effects: { social: 48, fulfillment: 14 },
      bonus: 12 + (friend.relationships[resident.id] ?? 12) * 0.1,
    })) return;
    option.invitationId = inviteId;
    record('social', `${resident.name}约了${friend.name}`, `${friend.name}接到邀请，获得前往${places[option.destination].name}见面的新选项。`, [resident.id, friend.id]);
  }

  function confirmInvitation(resident, option) {
    const invitation = resident.opportunities.find(item => item.id === option.respondsTo && !item.confirmed && state.time < item.end);
    const inviter = residentById.get(invitation?.target);
    if (!invitation || !inviter) return;
    const end = Math.min(invitation.end, state.time + 82);
    const id = 'confirm-' + invitation.id;
    if (!sendOpportunity(inviter, {
      id, place: invitation.place, target: resident.id, meet: true, end, nodeId: 'peer-confirmation',
      label: `赴${resident.name}已确认的会面`, source: `${resident.name}已经选了赴邀`,
      trigger: peerTrigger(resident, option.label, 'accepted', state.time, { place: invitation.place, opportunityId: invitation.id }),
      effects: { social: 41, fulfillment: 16 }, bonus: 27,
    })) return;
    invitation.confirmed = state.time;
    record('social', `${resident.name}确认了${inviter.name}的邀请`, `${inviter.name}可以选择前往${places[invitation.place].name}会面。`, [resident.id, inviter.id]);
  }

  function decisionState(resident) {
    const owner = pantryOwner(resident, lookup);
    const food = { pantry: owner.provisions.pantry, bag: resident.provisions.bag, packed: resident.provisions.packedLunch ?? [], retail: {} };
    return {
      time: state.time, needs: resident.needs, location: resident.location,
      stress: resident.mood.stress, moodValue: resident.mood.value,
      jobMinutes: resident.jobMinutes, attended: resident.attended,
      lastAction: resident.lastAction, lastTarget: resident.lastTarget, carPlace: resident.parking?.place,
      carCharge: resident.car ? driveState(resident).charge : 0,
      ...foodSummary(food, state.time), water: resident.provisions.water, homeWater: owner.provisions.homeWater,
      thirst: resident.provisions.thirst,
      powerRestUntil: resident.provisions.powerRestUntil,
      invitedAt: resident.lastInviteAt,
      savings: resident.career.savings,
      medical: initHealthcare(resident), injury: resident.exposure.injury,
      growthOutcome: resident.development.outcome,
    };
  }

  function chooseAction(resident, option, choice = null) {
    if (!option) {
      resident.activityUntil = state.time + 12;
      return;
    }
    if (option.kind === 'project' && !claimProjectTask(state, resident, option)
      || option.kind === 'food-haul' && !claimFoodDelivery(state, resident, option)
      || option.kind === 'industry-haul' && !claimIndustry(state, resident, option)) {
      observeDecisionOutcome(resident, option, 0, false, '工单被同事接走，或其供给条件已经变化。');
      resident.activityUntil = state.time + 2;
      return;
    }
    if (choice) {
      resident.plan = {
        ...resident.plan, chosen: option.label, chosenId: option.id, location: option.destination,
        engine: 'model', reason: choice.reason, model: resident.modelBinding?.model,
        options: resident.plan.options.map(offer => ({ ...offer, selected: offer.id === option.id })),
      };
    }
    resident.plan.status = 'committed';
    resident.plan.committedAt = state.time;
    if (option.kind === 'escort') {
      startEscort(resident, option);
      return;
    }
    if (option.kind === 'care-escort') {
      startCareEscort(resident, option);
      return;
    }
    if (option.kind === 'evacuation') {
      const companions = liveEvacuationCompanions(context, resident);
      if (!companions || companions.length !== option.companions.length || companions.some(child => !option.companions.includes(child.id))) {
        observeDecisionOutcome(resident, option, 0, false, '同行监护安排已变化，未出发。');
        resident.activityUntil = state.time + TICK;
        return;
      }
      for (const child of companions) {
        child.evacuation.following = resident.id;
        child.action = null;
        child.parkPath = null;
        child.chatUntil = 0;
        if (modelPending.has(child.id)) {
          modelRuntime.cancel(child.id);
          modelPending.delete(child.id);
        }
      }
    }
    if (option.kind === 'shop' && householdFoodMembers(resident, lookup).some(person => person !== resident
      && (bagAmount(person, state.time) > 0.05 || (person.trip?.option ?? person.action)?.kind === 'shop'))) {
      observeDecisionOutcome(resident, option, 0, false, '家人已出发采购或正在送菜回家，将先等家中补货。');
      resident.activityUntil = state.time + 3;
      return;
    }
    if (option.kind === 'invite') invite(resident, option);
    if (option.respondsTo) confirmInvitation(resident, option);
    reach(resident, option);
  }

  function modelContext(resident, offered, ranked, situation) {
    const contacts = Object.entries(resident.relationships).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([id, affinity]) => ({ id, name: residentById.get(id)?.name, affinity, relation: resident.relationTypes[id] }));
    const owner = pantryOwner(resident, lookup);
    return {
      resident: {
        id: resident.id, name: resident.name, age: resident.age, stage: resident.kind, occupation: resident.role,
        development: { stage: resident.development.stage, profile: situation.development,
          priorStage: resident.development.transitions[0] ?? null, events: resident.development.events.slice(0, 4),
          outcome: resident.development.outcome, feedback: resident.development.feedback, adultPath: resident.development.path },
        employment: { skills: { ...resident.career.skills }, contract: resident.career.contract ?? null,
          history: (resident.career.history ?? []).slice(0, 5) },
        home: resident.home, job: resident.work, place: resident.location, needs: { ...resident.needs },
        mood: { ...resident.mood }, personality: { ...resident.traits }, interests: resident.interests.slice(),
        relationships: contacts, biography: resident.timeline.slice(0, 8).map(item => ({ ...item })),
        memories: (resident.incidentMemory ?? []).slice(-6).map(item => ({ ...item })),
        finances: { savings: resident.career.savings, recentPay: situation.recentPay,
          recentDividend: situation.recentDividend, wagesDue: situation.wagesDue },
        provisions: { food: pantryAmount(owner, state.time), bag: bagAmount(resident, state.time),
          water: resident.provisions.water, homeWater: owner.provisions.homeWater, thirst: resident.provisions.thirst,
          diet: resident.provisions.dietScore, essentials: resident.provisions.essentials, lastPurchase: resident.provisions.lastPurchase,
          familyRestock: owner.provisions.lastRestock },
        commitments: { ...resident.commitments }, family: { partnerId: resident.partnerId, children: resident.children.slice(),
          guardians: resident.parents.slice(), schoolCare: resident.schoolCare && { ...resident.schoolCare } },
      },
      world: {
        time: state.time, minuteOfDay: state.time % DAY, weather: state.urban.weather.kind,
        district: places[resident.location].district, supplies: { ...state.urban.economy.stock },
        localUtilities: {
          water: availableUtility(state, 'water', resident.location), power: availableUtility(state, 'power', resident.location),
          powerStatus: utilityStatus(state, 'power', resident.location), waterStatus: utilityStatus(state, 'water', resident.location),
          heatCoverage: state.urban.network.loads.heat?.[resident.location] ?? null,
        },
        localFood: foodStockAt(state, resident.location),
        localGoods: { ...state.urban.industry.stock[resident.location] },
        communication: communicationOnline(state),
      },
      options: offered.map(option => ({
        id: option.id, nodeId: nodeForAction(option), label: option.label,
        kind: option.kind, destination: option.destination, duration: option.duration,
        source: option.source, effects: { ...option.effects },
        localProbability: ranked.get(option.id).probability,
        project: option.projectId ? { id: option.projectId, stage: option.stage, task: option.projectType, material: option.material } : undefined,
        industrialRoute: option.industryRoute,
        escort: option.escortChild ? { childId: option.escortChild, stage: option.escortStage, school: option.escortSchool,
          home: option.escortHome, ready: option.ready, due: option.due } : undefined,
        careEscort: option.careChild ? { childId: option.careChild, pickup: option.carePickup, service: option.visit.medicalProgram,
          clinic: option.careSite, expires: option.visit.expires } : undefined,
        trigger: option.trigger ?? null,
      })),
    };
  }

  function resolveModel(resident, pending) {
    modelRuntime.cancel(resident.id);
    modelPending.delete(resident.id);
    const projected = decisionState(resident);
    const situation = situationFor(resident);
    const offers = candidates(resident, projected, situation);
    const actionId = pending.result?.actionId ?? pending.fallback?.id;
    const canExecute = option => pending.ranked.has(option.id) && Number.isFinite(routeDistance(resident.location, option.destination))
      && forecast(resident, projected, option, situation).chance > 0;
    const choice = offers.find(option => option.id === actionId && canExecute(option));
    const fallback = offers.find(option => option.id === pending.fallback?.id && canExecute(option));
    if (!pending.result || !choice) resident.plan.modelFallback = true;
    if (choice && pending.result && !resident.plan.options.some(option => option.id === choice.id)) {
      const row = traceDecisionOption(state, resident, situation, pending.ranked.get(choice.id), choice,
        forecast(resident, projected, choice, situation, true).detail);
      resident.plan.options = [...resident.plan.options, row].sort((a, b) => b.probability - a.probability);
    }
    if (choice) chooseAction(resident, choice, pending.result);
    else if (fallback) chooseAction(resident, fallback);
    else decide(resident, true);
  }

  function decide(resident, localOnly = false) {
    if (resident.schoolCare?.phase === 'walking' || resident.healthTrip?.pickedAt != null) return;
    resident.opportunities = resident.opportunities.filter(item => item.end > state.time && !resident.attended.includes(item.id));
    const projected = decisionState(resident);
    const situation = situationFor(resident);
    const sequence = resident.decisionSequence = (resident.decisionSequence ?? 0) + 1;
    const identity = [...resident.id].reduce((hash, letter) => (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0, seed);
    const exploresFreely = !resident.evacuation && !situation.stranded && !situation.schoolCover && !situation.atSchool
      && projected.needs.health >= 51 && projected.needs.hunger < 78 && projected.needs.energy >= 25 && projected.thirst < 74
      && !situation.dependents.some(child => child.age < escortAge && (child.needs.health < 48 || child.exposure.injury > 21))
      && !schoolDuties(resident, projected, situation).some(duty => duty.emergency || duty.due - state.time <= 45);
    const decision = searchResident({
      initial: projected, actionsFor: model => {
        const options = candidates(resident, model, situation, model !== projected);
        if (!blocked.size) return options;
        const reachable = options.filter(option => Number.isFinite(routeDistance(model.location, option.destination)));
        if (reachable.length) return reachable;
        return [action('wait-for-access', '在原处稍等，等道路恢复', 'rest', model.location, {
          nodeId: 'recovery', source: '当前没有可达的候选目的地', duration: 10, effects: { energy: 2 },
        })];
      },
      assess: (model, option) => forecast(resident, model, option, situation),
      random: randomSource(identity ^ Math.imul(sequence, 0x85ebca6b)),
      choiceRandom: randomSource(identity ^ Math.imul(sequence, 0x27d4eb2d)),
      temperature: resident.age < 3 ? 12 : 7.5 - resident.traits.caution * 2.3 + resident.traits.sociability * 0.8 + Number(exploresFreely) * 1.6,
      perturb: option => (seededUnit(resident.development.seed, `choice:${sequence}:${option.id}`) * 2 - 1) * developmentTuning.decisionNoise,
    });
    inspectDecision?.(resident, decision.summary, state.time);
    archiveDecision(resident, resident.plan);
    resident.tree = decision.root;
    resident.plan = {
      ...attachDecisionTrace(state, resident, projected, situation, decision, option => forecast(resident, projected, option, situation, true).detail),
      id: `${resident.id}:${sequence}`, engine: 'mcts', time: state.time, location: decision.action?.destination,
      status: 'evaluated', mctsId: decision.action?.id,
    };
    state.decisionCount += 1;
    if (resident.modelBinding && decision.action && allowExternal && !localOnly && state.speed <= 5) {
      const ranked = new Map(decision.summary.options.filter(row => row.probability > 0).map(row => [row.id, row]));
      const offerMap = new Map(decision.offered.map(option => [option.id, option]));
      const offered = [...ranked.keys()].map(id => offerMap.get(id));
      const token = modelRuntime.submit(resident.id, resident.modelBinding, modelContext(resident, offered, ranked, situation),
        (requestId, result) => {
          const pending = modelPending.get(resident.id);
          if (pending?.token !== requestId) return;
          pending.done = true;
          pending.result = result;
        });
      if (token) {
        modelPending.set(resident.id, { token, fallback: decision.action, ranked, deadline: state.time + 9, done: false });
        resident.activity = '正在评估接下来的安排';
        resident.activityKind = 'idle';
        resident.activityUntil = state.time + 9;
        resident.plan.status = 'awaiting-model';
        return;
      }
    }
    chooseAction(resident, decision.action);
  }

  function startActivity(resident, option, holdsPosition = false) {
    resident.mode = 'idle';
    resident.trip = null;
    resident.action = option;
    resident.activity = option.label;
    resident.activityKind = option.kind;
    resident.location = option.destination;
    resident.destination = option.destination;
    resident.activityStarted = state.time;
    resident.activityUntil = state.time + (option.projectType === 'haul' ? 11 : option.duration);
    resident.servedMinutes = 0;
    resident.growthContactMinutes = 0;
    resident.medicalVisit = null;
    resident.activityWork = 0;
    resident.metForAction = false;
    const venue = places[option.destination];
    const stationaryResponse = ['report', 'relay'].includes(option.effect) || option.id === 'fire-wait' || option.id === 'wait-for-access'
      || (holdsPosition && option.kind === 'school-wait' && resident.schoolCare?.phase === 'stranded');
    if (option.expires && state.time >= option.expires) {
      resident.action = null;
      resident.activityUntil = state.time + TICK;
      resident.activity = '机会已过期，重新安排';
      resident.activityKind = 'idle';
      if (!stationaryResponse) resident.onRoad = false;
      unlinkEvacuation(resident, option);
      observeDecisionOutcome(resident, option, 0, false, '实际到达时机会已经过期。');
      return;
    }
    if (option.invitationId && resident.opportunities.some(item => item.id === `confirm-${option.invitationId}` && item.end > state.time)) {
      resident.activityUntil = Math.min(resident.activityUntil, state.time + 7);
    }
    if (option.kind === 'project' && !validProjectTask(state, resident, option)) {
      releaseProjectTask(context, resident);
      resident.activityKind = 'idle';
      resident.activity = '工单待重新安排';
      resident.activityUntil = state.time + 3;
      resident.action = null;
      observeDecisionOutcome(resident, option, 0, false, '抵达时工单已发生变化。');
      return;
    }
    if (!operational(state, venue.id) && !venue.beds && !independentTasks.has(option.kind) && !stationaryResponse) {
      resident.activity = `${venue.name}暂未营业，重新安排`;
      resident.activityKind = 'idle';
      resident.activityUntil = state.time + 3;
      resident.action = null;
      observeDecisionOutcome(resident, option, 0, false, '抵达时设施暂停服务。');
      return;
    }
    if (option.cookHelper) {
      const adult = lookup(option.cookHelper);
      if (canHelpWithMeal(adult, resident)) adult.activityUntil = Math.max(adult.activityUntil, resident.activityUntil + 1);
    }
    if (!present.has(venue.id)) present.set(venue.id, []);
    const occupants = present.get(venue.id);
    const gathering = occupants.filter(other => other !== resident && other.mode === 'idle' && other.location === venue.id);
    const spots = frontage.get(venue.id);
    const hasSpot = spots.some(position => distance(position, resident) < 0.3);
    const target = option.schoolContact && lookup(option.target);
    const spot = campusContactAt(option, target) ? { x: target.x + Math.cos(target.heading) * 1.2, z: target.z - Math.sin(target.heading) * 1.2 }
      : stationaryResponse || holdsPosition || hasSpot ? null
      : spots.find(position => gathering.every(other => distance(position, other) > 1.1));
    if (spot) {
      resident.x = spot.x;
      resident.z = spot.z;
      resident.heading = venue.heading;
    }
    if (!stationaryResponse) resident.onRoad = false;
    // Same-site activity changes can happen after the presence rebuild in this tick.
    if (!occupants.includes(resident)) occupants.push(resident);
    if (venue.id === resident.home && resident.parking?.place === venue.id && driveState(resident).charge < 0.73) chargeCar(state, resident, venue.id);
    if (option.kind === 'opportunity') {
      resident.attended.push(option.id);
      record(option.target ? 'social' : 'event', `${resident.name}${option.label}`, `前往${places[option.destination].name}，这项安排来自${option.source}。`, [resident.id, option.target].filter(Boolean));
    } else if (['work', 'study', 'health'].includes(option.kind) && resident.lastAction !== option.id
      && (resident.random() < 0.095 || resident.id === state.selectedId)) {
      record(option.kind, `${resident.name}${option.label}`, `抵达${places[option.destination].name}。`, [resident.id]);
    }
  }

  function finishActivity(resident, interrupted = false) {
    const option = resident.action;
    if (!option) return;
    const minutes = state.time - resident.activityStarted;
    const fraction = clamp(minutes / (option.projectType === 'haul' ? 11 : option.duration), 0, 1);
    let succeeded = !interrupted && fraction >= 0.56;
    let execution = interrupted ? '实际条件变化，行动提前结束。' : '';
    let effects = option.effects;
    let treatment = 1;
    if (option.kind === 'evacuation') {
      const companions = evacuationFollowers(resident, option);
      succeeded = succeeded && fraction >= 1 && checkInEvacuees(context, resident, option, companions) > 0;
      for (const child of companions) finishEvacuationFollower(child, succeeded);
      execution = succeeded ? '已到场登记并核对床位和水电。' : '未能完成登记，仍需重新安排安置。';
    }
    if (option.kind === 'career' && succeeded) {
      const roster = careerRoster(present.get(resident.location) ?? [], other => other.location === other.work
        && other.mode === 'idle' && other.activityKind === 'work' && other.activityUntil > state.time);
      const result = executeCareerAction(context, resident, option, roster, option.type === 'train' ? resident.servedMinutes : minutes);
      succeeded = result.ok;
      execution = result.detail;
      if (!succeeded) effects = {};
    }
    if (option.kind === 'store-food' && !interrupted && fraction >= 0.7) {
      const owner = pantryOwner(resident, lookup);
      const delivered = putFoodAway(state, resident, false, owner);
      const water = option.storeWater && resident.location === resident.home ? putWaterAway(resident, owner) : 0;
      succeeded = delivered > 0 || water > 0;
      if (delivered > 0) {
        owner.provisions.lastRestock = {
          time: state.time, quantity: delivered, buyerId: resident.id, buyer: resident.name,
          trigger: peerTrigger(resident, option.label, 'household-restock', state.time, { place: resident.home }),
        };
        for (const person of householdFoodMembers(resident, lookup)) {
          if (person === resident || person.mode !== 'idle' || person.location !== person.home || person.needs.hunger < 38
            || ['health', 'escort'].includes(person.activityKind) || person.activityKind === 'sleep' && person.needs.hunger < 65) continue;
          person.activityUntil = Math.min(person.activityUntil, state.time + (person.age < escortAge ? 1 : 4));
        }
      }
      execution = succeeded ? [delivered > 0 && `已将 ${delivered.toFixed(2)} 份食材放进家中储备`,
        water > 0 && `已补充 ${water.toFixed(2)} 户用储水`].filter(Boolean).join('，') + '。' : '食材已过期或目前无需补水。';
    }
    if (option.kind === 'health' && fraction > 0) {
      const visit = resident.medicalVisit;
      const result = visit && (!interrupted || fraction >= 0.55)
        ? finishCare(context, resident, option.destination, visit.program, visit.staffId, resident.servedMinutes, false, option.careGuardian) : null;
      effects = result ? { ...effects, health: result.health / fraction } : {};
      treatment = result ? fraction : 0;
      succeeded = Boolean(result);
      execution = result?.detail ?? '等候期间接诊不足，或所需药品、器械及水电未能到位。';
      if (!result) setMood(resident, -1.5, 5, '这次就医还没有完成');
    }
    if (['meal', 'packed-meal'].includes(option.kind) && fraction > 0) {
      const wanted = 0.34 * fraction * clamp(resident.needs.hunger / 45, 0.12, 1);
      const owner = pantryOwner(resident, id => residentById.get(id));
      const serviceShare = option.destination === resident.home ? 1 : Math.min(1, (resident.servedMinutes ?? 0) / 12);
      const needsHelp = option.cookHelper && !canHelpWithMeal(lookup(option.cookHelper), resident);
      const portion = needsHelp ? 0 : option.kind === 'packed-meal' ? eatPackedLunch(state, resident, option.destination, wanted)
        : mealContents(state, resident, owner, option.destination, wanted * serviceShare, false, resident, option.freshOnly, option.foodProfile);
      const served = portion / wanted;
      effects = { ...effects, hunger: (effects.hunger ?? -40) * served, energy: (effects.energy ?? 0) * served,
        fulfillment: (effects.fulfillment ?? 0) * served };
      if (served < 0.4) setMood(resident, -2, 3, '食材或水电供应不足，这餐没吃饱');
      if (served < 0.4) {
        succeeded = false;
        execution = needsHelp ? '照护人临时离开，没能在家吃上这顿饭。' : '食材或水电供应不足，未能吃饱。';
      }
    }
    if (option.kind === 'shop' && !interrupted && fraction >= 0.62) {
      const quantity = (resident.servedMinutes ?? 0) >= 2
        ? buyFood(state, resident, option.destination, false, option.purchases, pantryOwner(resident, lookup), option.freshOnly, option.foodProfile) : 0;
      if (quantity > 0) {
        if (resident.id === state.selectedId || resident.random() < 0.045) record('supply', `${resident.name}买了食材`,
          `在${places[option.destination].name}购买 ${quantity.toFixed(1)} 份，带回家中储备。`, [resident.id]);
        execution = `实际买到 ${quantity.toFixed(1)} 份食材。`;
      } else {
        setMood(resident, -1, 4, '到了市场，但这次没有买到食材');
        succeeded = false;
        execution = '当班售货、可用食材或余额不足。';
      }
    }
    const householdItem = option.householdItem ?? (option.essentials ? 'essentials' : null);
    if (householdItem && !interrupted && fraction >= 0.65) {
      const recipient = householdCustomers(resident).find(person => person.id === (option.householdRecipient ?? resident.id));
      const units = recipient && (resident.servedMinutes ?? 0) >= 2 ? buyHouseholdGood(state, resident, option.destination, householdItem, recipient, true) : 0;
      if (units <= 0) {
        succeeded = false;
        execution = '当班人员、库存或余额不足，采购未成交。';
      } else execution = `实际购买 ${units.toFixed(2)} ${goods[householdItem].unit}${goods[householdItem].name}${householdItem === 'toys' ? '，随身带回前孩子还没收到' : ''}。`;
    }
    if (option.personalVehicleService) {
      succeeded = !interrupted && fraction >= 0.7 && staffedAt(vehicleDealer, state.time) && serviceCar(state, resident);
      execution = succeeded ? '车辆已用本镇备件完成检修并付费。' : '车辆检修条件不足。';
    }
    if (option.effect === 'collect-repair') {
      const incident = state.urban.incidents.find(item => item.id === option.incidentId);
      succeeded = !interrupted && fraction >= 0.56 && loadRepairPart(context, resident, incident, option.destination);
      execution = succeeded ? '已领到随身抢修件，可前往故障点。' : '这次没有领到抢修件。';
    }
    if (option.fileNuisance && !interrupted && fraction >= 0.6) {
      succeeded = fileNuisanceComplaint(context, resident);
      execution = succeeded ? '镇务已收到这位居民的意见。' : '现已无需提交，或近期已提交意见。';
    }
    if (option.vehicle) {
      succeeded = !interrupted && fraction >= 0.8 && staffedAt(vehicleDealer, state.time)
        && sellVehicle(state, resident, parkingAt(vehicleDealer, resident.id));
      if (succeeded) {
        record('supply', resident.name + '购买了一辆本地整车', places[vehicleDealer].name + '出库交付。', [resident.id]);
        execution = '整车已交付。';
      } else execution = '交付条件变化，未能提车。';
    }
    if (option.kind === 'draw-water' && fraction >= 0.55) {
      if (!collectWater(state, resident, option.destination)) {
        setMood(resident, -1, 4, '取水点暂时没有足够的水');
        succeeded = false;
        execution = '抵达时取水点余量不足。';
      }
    }
    if (option.kind === 'charge' && fraction >= 0.6) {
      const received = drawUtility(state, 'power', option.destination, 0.18);
      if (received < 0.15) {
        effects = {};
        succeeded = false;
        execution = '抵达时可用电量不足。';
      }
      else {
        resident.provisions.powerRestUntil = state.time + 280;
        setMood(resident, 3, -8, `在${places[option.destination].name}用了电并休息`);
      }
    }
    if (option.target && (option.meet || ['visit', 'invite'].includes(option.kind))) {
      const partner = residentById.get(option.target);
      if (!resident.metForAction && (!partner || partner.location !== resident.location || partner.mode !== 'idle')) {
        effects = { ...effects, social: Math.min(effects.social ?? 0, 8) };
        if (option.meet || option.kind === 'visit') {
          succeeded = false;
          execution = '抵达后未能与对方见面。';
        }
      }
    }
    if (option.kind === 'invite' && option.invitationId && !interrupted) {
      succeeded = true;
      execution = '已发出邀约。';
    }
    if (option.kind === 'study' && (resident.servedMinutes ?? 0) >= 12) {
      effects = { ...effects, fulfillment: (effects.fulfillment ?? 0) + 8 };
    } else if (option.kind === 'study') {
      succeeded = false;
      effects = { ...effects, fulfillment: 0 };
      execution = '实际授课时间不足。';
    }
    if (option.schoolContact) {
      const target = lookup(option.target);
      succeeded = succeeded && campusContactAt(option, target) && distance(resident, target) < 6;
      if (succeeded) {
        deepen(resident, target, option.schoolContact === 'staff' ? 2 : 3.5);
        execution = `在校内与${target.name}交流过。`;
        if (resident.id === state.selectedId) record('social', `${resident.name}和${target.name}聊了一会儿`, execution, [resident.id, target.id]);
      } else {
        effects = {};
        execution = '对方临时有事，这次交流没有完成。';
      }
    }
    if (option.deliverToys && succeeded) {
      const delivered = deliverHouseholdToys(state, resident, lookup);
      succeeded = delivered > 0;
      execution = succeeded ? `已把 ${delivered.toFixed(2)} 套玩具带回家。` : '孩子已搬离当前住处，暂未交付。';
    }
    if (option.watchChild) {
      const child = lookup(option.watchChild);
      const contact = resident.growthContactMinutes ?? 0;
      succeeded = succeeded && child?.age < 18 && guardiansOf(child, lookup).includes(resident) && contact >= option.duration * 0.55;
      if (succeeded) {
        const care = option.growthCare ?? 'watch';
        execution = supportChild(resident, child, state.time, care, contact);
      } else {
        if (child && contact > 0) addGrowthExperience(child, 'care', contact);
        effects = {};
        execution = '本次在家实际相处的时间不足，陪伴提前结束。';
      }
    } else if (option.kind === 'development' && succeeded) {
      const companion = lookup(option.growthCompanion);
      const contact = resident.growthContactMinutes ?? 0;
      const enoughContact = !option.growthCompanion || contact >= option.duration * 0.55 && canHelpWithMeal(companion, resident);
      const chance = developmentChance(resident, option, { needs: resident.needs, stress: resident.mood.stress }, developmentProfile(resident));
      const attempt = seededUnit(resident.development.seed, `practice:${resident.plan?.id ?? resident.activityStarted}:${option.id}`);
      succeeded = enoughContact && (!option.growthPractice || attempt < chance);
      if (enoughContact && companion && contact > 0) addGrowthExperience(resident, 'care', contact);
      if (succeeded && (option.growthToy || option.growthCompanion)) addGrowthExperience(resident, 'play', minutes);
      if (!succeeded) {
        effects = {};
        execution = enoughContact ? '这次尝试没有达到目标，可以换一种方式再试。' : '照护者临时离开，互动中断。';
      }
    }
    if (option.growthIntent && succeeded) {
      resident.development.intent = option.growthIntent;
      growthEvent(resident, state.time, '探索成年去向', option.label, resident.id);
    }
    if (option.growthRequest && succeeded && (resident.development.request?.time ?? -Infinity) < state.time - 90) {
      resident.development.request = { time: state.time, trigger: peerTrigger(resident, option.label, 'care-request', state.time, { place: resident.home }) };
      for (const adult of guardiansOf(resident, lookup)) {
        if (canHelpWithMeal(adult, resident) && (!adult.action || ['sleep', 'rest', 'leisure'].includes(adult.activityKind))) {
          adult.activityUntil = Math.min(adult.activityUntil, state.time + 3);
        }
      }
    }
    resident.needs = applyEffects(resident.needs, Object.fromEntries(
      Object.entries(effects).map(([key, value]) => [key, value * fraction]),
    ));
    if (option.kind === 'support') {
      resident.grief = Math.max(0, resident.grief - 4 * fraction);
      resident.setback = Math.max(0, resident.setback - 7 * fraction);
      if (!option.moodChange) setMood(resident, 12 * fraction, -18 * fraction, '抽空照顾自己的状态');
    }
    if (succeeded && option.moodChange) {
      setMood(resident, option.moodChange[0] * fraction, option.moodChange[1] * fraction, option.label);
    }
    if (option.commitment && fraction >= 0.6) {
      resident.commitments ??= {};
      resident.commitments[option.commitment] = state.time + DAY * (option.commitment === 'parenting' ? 7 : 45);
      if (option.commitment === 'training') resident.education = clamp(resident.education + 0.35 * fraction);
      if (option.commitment === 'return-study') resident.setback = Math.max(0, resident.setback - 12 * fraction);
      if (option.commitment === 'parenting') {
        for (const id of resident.children) {
          const child = residentById.get(id);
          if (!child || child.age >= 18 || child.mode !== 'idle' || distance(child, resident) >= 8
            || resident.location !== child.home || !guardiansOf(child, lookup).includes(resident)) continue;
          deepen(resident, child, 4 * fraction);
          setMood(child, 6 * fraction, -8 * fraction, '家人抽时间陪伴');
        }
      }
    }
    if (option.effect && fraction * treatment >= 0.34) completeResponse(resident, option);
    if (['work', 'study', 'project', 'planning', 'patrol'].includes(option.kind)) {
      resident.jobMinutes += option.kind === 'study' ? (resident.servedMinutes ?? 0) : minutes;
    }
    const service = state.services[resident.location];
    if (service && option.kind !== 'work' && minutes >= 12) service.visits += 1;
    resident.lastAction = option.id;
    resident.lastTarget = option.target;
    resident.action = null;
    if (option.kind === 'project') {
      if (!interrupted && fraction >= 0.7 && option.projectType === 'haul' && loadMaterial(state, resident, option)) {
        const { project, task } = activeProjectTask(state, resident);
        startFreight(resident, option, task.truck, project.place, `运送${resources[task.material].name}去${project.name}`);
        return;
      }
      if (!interrupted && fraction >= 0.7 && option.projectType === 'order' && orderMaterial(context, resident, option)) {
        resident.workAttendance += 19;
        execution = '已在供应点下单。';
      } else succeeded = option.projectType === 'build' && resident.activityWork > 0;
      releaseProjectTask(context, resident);
    }
    if (option.kind === 'food-haul') {
      const claim = !interrupted && fraction >= 0.7 ? loadFood(state, resident) : null;
      if (claim) {
        startFreight(resident, option, claim.truck, claim.to, `运送食材去${places[claim.to].name}`);
        return;
      }
      cancelFoodDelivery(state, resident);
      succeeded = false;
    }
    if (option.kind === 'industry-haul') {
      const claim = !interrupted && fraction >= 0.7 ? loadIndustry(state, resident) : null;
      if (claim) {
        startFreight(resident, option, claim.truck, claim.to, `运送${goods[claim.item].name}到${places[claim.to].name}`);
        return;
      }
      cancelIndustry(state, resident);
      succeeded = false;
    }
    if (option.kind === 'planning') succeeded = resident.activityWork > 0;
    observeDecisionOutcome(resident, option, fraction, succeeded, execution);
  }

  function supportChild(adult, child, time, care, minutes, summarized = false) {
    const growth = child.development;
    addGrowthExperience(child, 'care', minutes);
    const duration = Math.round(minutes);
    let detail = `${adult.name}在家陪伴 ${duration} 分钟`;
    let kind = '家庭陪伴';
    const hasToy = (child.provisions.toys ?? 0) > 0.12;
    if (care === 'play') {
      addGrowthExperience(child, 'play', minutes);
      kind = hasToy ? '共玩已有玩具' : '不依赖玩具的游戏';
      detail = `${adult.name}${hasToy ? '一起用家中的玩具' : '一起游戏'} ${duration} 分钟`;
    } else if (care === 'guide') {
      const result = growth.outcome;
      const effort = result?.succeeded;
      const stressed = adult.mood.stress > 56 && seededUnit(adult.development.seed, `feedback:${child.id}:${time}`) < 0.32;
      const feedback = effort ? 0.36 : stressed ? -0.34 : 0.20;
      addGrowthExperience(child, 'feedback', feedback * Math.min(1, minutes / 16));
      if (!effort) addGrowthExperience(child, 'boundaries', stressed ? 0.68 : 0.25);
      if (stressed && !effort) addGrowthExperience(child, 'adverse', 0.24);
      kind = effort ? '鼓励与奖励' : stressed ? '批评与限制' : '协助调整与约定';
      detail = `${adult.name}${effort ? '肯定孩子完成了尝试' : stressed ? '因尝试失败给出批评，并限制下一次尝试的方式'
        : '一起复盘结果，约定下一次可以如何尝试'}${result?.label ? ` · ${result.label}` : ''}`;
      growth.feedback = { time, by: adult.id, name: adult.name, label: kind, signal: feedback, axis: result?.axis ?? 'agency' };
    }
    adult.development.lastCare = { time, childId: child.id };
    if (!summarized || kind !== '家庭陪伴' || growth.events.every(item => item.kind !== kind || item.actorId !== adult.id || time - item.time >= 7 * DAY)) {
      growthEvent(child, time, kind, detail, adult.id, duration);
    }
    deepen(adult, child, Math.min(2.5, minutes * (summarized ? 0.016 : 0.075)));
    setMood(child, Math.min(4, minutes * (summarized ? 0.035 : 0.14)), -Math.min(6, minutes * (summarized ? 0.05 : 0.19)), detail);
    return detail + '。';
  }

  function observeDecisionOutcome(resident, option, fraction, succeeded, execution) {
    if (state.era) return;
    learnFromAction(resident, option, state.time, fraction, succeeded);
    const evaluated = resident.plan?.options?.find(item => item.id === option.id);
    recordGrowthOutcome(resident, state.time, option, fraction, succeeded, evaluated?.forecast?.chance,
      execution || (succeeded ? '行动已完成' : '行动中断或未达成预期'));
    if (resident.plan?.id && resident.plan.chosenId === option.id) {
      resident.plan.status = succeeded ? 'completed' : 'interrupted';
      resident.plan.execution = execution || (succeeded ? '行动已完成。' : '行动提前结束或未达成目标。');
    }
  }

  function startFreight(resident, option, truck, destination, label) {
    resident.mode = 'car';
    resident.activityKind = 'travel';
    resident.activity = label;
    resident.destination = destination;
    resident.trip = { option, phase: 'freight',
      truck, freightTo: destination, departedAt: state.time, routeRevision };
    drivingLeg(resident.trip, resident, destination, CAR_SPEED * 0.77);
  }

  function drivingLeg(trip, from, to, speed = CAR_SPEED) {
    const road = routeBetween(from, to, 'car', blocked);
    trip.points = road.points;
    trip.roadSpeed = road.distance > 0 && Number.isFinite(road.distance) ? road.distance / drivingMinutes(road, speed) : speed;
    trip.index = 0;
    trip.routeRevision = routeRevision;
  }

  function travelAlong(resident, trip, budget) {
    while (trip.index < trip.points.length) {
      const point = trip.points[trip.index];
      const length = distance(resident, point);
      if (length < 0.001) {
        trip.index += 1;
        continue;
      }
      resident.heading = Math.atan2(point.x - resident.x, point.z - resident.z);
      const ratio = Math.min(1, budget / length);
      resident.x += (point.x - resident.x) * ratio;
      resident.z += (point.z - resident.z) * ratio;
      if (ratio < 1) return false;
      budget -= length;
      trip.index += 1;
    }
    return true;
  }

  function walkDirect(resident, trip) {
    resident.mode = 'walk';
    trip.phase = 'direct';
    delete trip.parking;
    walkingLeg(trip, resident, trip.option.destination);
  }

  function replanWalkingLeg(resident, trip) {
    if (trip.phase === 'first' && state.busRate <= 0.1
      || trip.phase === 'pickup' && (!resident.parking || blocked.has(resident.parking.segmentId))) {
      walkDirect(resident, trip);
    } else {
      const target = trip.phase === 'first' ? trip.departureStop
        : trip.phase === 'pickup' ? resident.parking
        : trip.phase === 'incident' ? (trip.incidentPoint ??= trip.points.at(-1))
        : trip.phase === 'escort-recover' ? lookup(trip.option.escortChild)
        : trip.option.destination;
      if (!target) {
        waitForRoad(resident, trip.option);
        return false;
      }
      walkingLeg(trip, resident, target);
      if (!trip.points.length && ['first', 'pickup'].includes(trip.phase)) walkDirect(resident, trip);
    }
    if (trip.points.length) {
      resident.mode = 'walk';
      resident.activity = trip.option.label;
    }
    return true;
  }

  function travel(resident, minutes) {
    const trip = resident.trip;
    // Already boarded riders leave at the existing stop/bay; they do not get off mid-road.
    if (!['car', 'bus'].includes(resident.mode) && preventUnsafeEscortArrival(resident, trip.option)) return;
    if (resident.mode === 'waiting') {
      const seats = 1 + escortedRiders(resident, trip.option).length;
      const fare = busFare(seats);
      if (state.busRate <= 0.1 || resident.career.savings < fare) {
        walkDirect(resident, trip);
        return;
      }
      if (state.busClock < trip.journey.boardAt) return;
      const bus = trip.journey.bus;
      const atStop = busPositions[bus].stopId === trip.departureStop.id;
      if (!atStop || busLoads[bus] + seats > BUS_CAPACITY) {
        const route = busRoute.trip(trip.departureStop.id, trip.arrivalStop.id, state.busClock + 2);
        if (route && route.wait <= 30) {
          trip.journey = route;
          return;
        }
        walkDirect(resident, trip);
        return;
      }
      resident.mode = 'bus';
      busLoads[bus] += seats;
      householdPurchase(state, resident, 'transit_depot', fare, '公交车票', seats);
      if (resident.random() < 0.18 || resident.id === state.selectedId) record('transit', `${resident.name}上了公交车`, `从${trip.departureStop.name}前往${trip.arrivalStop.name}。`, [resident.id]);
    }
    if (resident.mode === 'bus') {
      if (state.busClock < trip.journey.arriveAt) {
        const bus = busPositions[trip.journey.bus];
        resident.x = bus.x;
        resident.z = bus.z;
        resident.heading = bus.angle;
        return;
      }
      busLoads[trip.journey.bus] = Math.max(0, busLoads[trip.journey.bus] - 1 - escortedRiders(resident, trip.option).length);
      resident.mode = 'walk';
      resident.x = trip.arrivalStop.x;
      resident.z = trip.arrivalStop.z;
      trip.phase = 'last';
      if (preventUnsafeEscortArrival(resident, trip.option)) return;
      walkingLeg(trip, trip.arrivalStop, trip.option.destination);
    }
    const roadWalk = (resident.mode === 'walk' || resident.mode === 'road-wait') && !['park', 'leave-park'].includes(trip.phase);
    if (roadWalk && trip.routeRevision !== routeRevision) {
      if (!replanWalkingLeg(resident, trip)) return;
    } else if (trip.phase === 'freight' && trip.routeRevision !== routeRevision) {
      drivingLeg(trip, resident, trip.freightTo, CAR_SPEED * 0.77);
    } else if (trip.phase === 'service-van' && trip.routeRevision !== routeRevision) {
      drivingLeg(trip, resident, trip.vanTo, repairVanSpeed);
    } else if (resident.mode === 'car' && trip.routeRevision !== routeRevision) {
      if (blocked.has(trip.parking.segmentId)) {
        trip.parking = parkingAt(trip.option.destination, resident.id) ?? trip.parking;
      }
      drivingLeg(trip, resident, trip.parking);
    }
    if (!trip.points.length) {
      if (trip.phase === 'service-van') {
        waitForRoad(resident, trip.option);
        return;
      }
      if (resident.mode === 'car') resident.activity = trip.phase === 'freight' ? '货车等待道路恢复' : '停车等待道路恢复';
      else if (roadWalk && !['escort', 'care-escort', 'project', 'food-haul', 'industry-haul'].includes(trip.option.kind)) {
        resident.mode = 'road-wait';
        resident.onRoad = true;
        resident.activity = '道路暂时不通，在原地等候恢复';
      } else {
        if (roadWalk) resident.onRoad = true;
        waitForRoad(resident);
      }
      return;
    }
    const speed = (resident.mode === 'car' ? trip.roadSpeed ?? (trip.phase === 'freight' ? CAR_SPEED * 0.77 : CAR_SPEED) : WALK_SPEED)
      * state.urban.weather.speed;
    const fromX = resident.x;
    const fromZ = resident.z;
    const arrived = travelAlong(resident, trip, minutes * speed);
    if (trip.phase === 'drive') driveCar(resident, Math.hypot(resident.x - fromX, resident.z - fromZ));
    if (!arrived) return;
    if (trip.phase === 'service-van') {
      resident.mode = 'idle';
      resident.trip = null;
      resident.onRoad = true;
      if (trip.option.effect === 'repair' && !state.urban.incidents.some(item => item.id === trip.option.incidentId)) {
        resident.activityUntil = state.time;
        return;
      }
      startActivity(resident, trip.option, true);
      return;
    }
    if (trip.phase === 'first') {
      if (state.busClock > trip.journey.boardAt + state.busRate) {
        trip.journey = busRoute.trip(trip.departureStop.id, trip.arrivalStop.id, state.busClock);
      }
      resident.mode = 'waiting';
      return;
    }
    if (trip.phase === 'pickup') {
      if (blocked.has(trip.parking.segmentId)) trip.parking = parkingAt(trip.option.destination, resident.id);
      if (!trip.parking) {
        walkDirect(resident, trip);
        return;
      }
      resident.mode = 'car';
      trip.phase = 'drive';
      drivingLeg(trip, resident.parking, trip.parking);
      return;
    }
    if (trip.phase === 'drive') {
      resident.parking = trip.parking;
      resident.mode = 'walk';
      trip.phase = 'last';
      if (preventUnsafeEscortArrival(resident, trip.option)) return;
      walkingLeg(trip, resident.parking, trip.option.destination);
      return;
    }
    if (trip.phase === 'freight') {
      resident.mode = 'idle';
      resident.location = resident.destination = trip.freightTo;
      resident.trip = null;
      resident.activityKind = 'idle';
      const groceries = trip.option.kind === 'food-haul';
      const industrial = trip.option.kind === 'industry-haul';
      resident.activity = industrial ? '已到仓库或设施交货' : groceries ? '已到收货点交付食材' : '已到工地交付材料';
      resident.activityUntil = state.time + 8;
      resident.onRoad = false;
      const delivered = industrial ? deliverIndustry(context, resident) : groceries
        ? deliverFood(context, resident) : deliverMaterial(context, resident, trip.option);
      if (delivered) {
        const worked = state.time - trip.departedAt + (industrial ? 12 : groceries ? 14 : 11);
        resident.workAttendance += worked;
        resident.jobMinutes += worked;
      }
      observeDecisionOutcome(resident, trip.option, 1, delivered, delivered ? '货物已在目的地签收。' : '货物未能签收入库。');
      if (industrial) cancelIndustry(state, resident);
      else if (groceries) cancelFoodDelivery(state, resident);
      else releaseProjectTask(context, resident);
      return;
    }
    if (trip.phase === 'leave-park') {
      reach(resident, trip.option);
      return;
    }
    if (trip.phase === 'escort-recover') {
      escortArrived(resident, trip.option);
      return;
    }
    if (trip.phase === 'park') {
      resident.parkPath = trip.points;
      startActivity(resident, trip.option, true);
      return;
    }
    if (trip.phase === 'incident') {
      if (!state.urban.incidents.some(item => item.id === trip.option.incidentId)) {
        resident.trip = null;
        resident.mode = 'idle';
        resident.activityKind = 'idle';
        resident.activity = '确认道路或管网已恢复';
        resident.location = trip.option.destination;
        resident.activityUntil = state.time + 2;
        resident.onRoad = true;
        return;
      }
      startActivity(resident, trip.option, true);
      resident.onRoad = true;
      return;
    }
    arrive(resident, trip.option);
  }

  function publishConversation(first, second, venue, lines, detail, incident = null) {
    const endTime = lines.at(-1).endTime;
    first.chatUntil = second.chatUntil = endTime;
    const residentIds = [first.id, second.id];
    const title = incident ? `${first.name}和${second.name}谈起${incident.type === 'traffic' ? '车祸' : incident.type === 'power' ? '停电故障' : '停水故障'}`
      : `${first.name}和${second.name}聊了会儿`;
    const entry = record('social', title, detail, residentIds, incident
      ? { incidentId: incident.id, incidentTitle: incident.title } : {});
    entry.conversationId = `chat-${entry.id}`;
    entry.location = venue.id;
    for (const line of lines) line.speakerName = (line.residentId === first.id ? first : second).name;
    entry.lines = lines;
    state.conversations.push({
      id: entry.conversationId, residentIds, location: venue.id, startTime: state.time, endTime, lines,
      incidentId: incident?.id, incidentTitle: incident?.title,
    });
    return entry;
  }

  function buildConversation(first, second, forced = null) {
    // The family must finish checking in before ambient conversations can occupy their time.
    if ([first, second].some(person => person.action?.kind === 'evacuation' || person.evacuation?.following)) return false;
    const key = [first.id, second.id].sort().join(':');
    const topic = incidentTopic(first, second, state, forced);
    if (forced && !topic) return false;
    if (!forced && (socialMemory.get(key) ?? -Infinity) + 82 > state.time) return false;
    socialMemory.set(key, state.time);
    const venue = places[first.location];
    const familiar = Math.max(first.relationships[second.id] ?? 0, second.relationships[first.id] ?? 0) >= 42;
    if (distance(first, second) > 0.01) {
      first.heading = Math.atan2(second.x - first.x, second.z - first.z);
      second.heading = first.heading + Math.PI;
    }
    for (const [one, other] of [[first, second], [second, first]]) {
      one.needs = applyEffects(one.needs, { social: 12 });
      if (one.action?.target === other.id) one.metForAction = true;
      if (!topic) setMood(one, 5.5, -4, `和${other.name}聊了一会儿`);
      one.contactAt = state.time + 50 + one.random() * 64;
    }
    deepen(first, second, 5.5);
    if (topic) {
      const lines = eventUtterances(topic, state.time).map(([residentId, text], index) => ({
        residentId, text, startTime: state.time + index * 7, endTime: state.time + (index + 1) * 7,
      }));
      publishConversation(topic.speaker, topic.listener, venue, lines,
        `${topic.speaker.name}把自己知道的情况告诉了${topic.listener.name}。`, topic.incident);
      return true;
    }
    const hobbyIndex = Math.floor(first.random() * (first.interests?.length ?? 0));
    const recommendation = first.interests?.[hobbyIndex];
    const matched = recommendation && placeByInterest.find(item => item.match.test(recommendation));
    const leadPlace = first.interestPlaces?.[hobbyIndex] ?? matched?.place ?? (first.work === 'construction' ? 'construction' : 'plaza');
    const destination = second.age >= 6 && places[leadPlace] && first.random() > 0.24
      && !second.opportunities.some(item => item.place === leadPlace && item.target === first.id) ? places[leadPlace] : null;
    const lines = conversationLines(first, second, venue, familiar, recommendation, destination, state.time);
    const detail = destination
      ? `在${venue.name}相遇时，${first.name}推荐了${destination.name}，给${second.name}增加了一个出行选项。`
      : `在${venue.name}相遇，聊起了${recommendation ?? '今天的安排'}。`;
    const conversation = publishConversation(first, second, venue, lines, detail);
    if (destination) {
      sendOpportunity(second, {
        id: `tip-${++nextId}`, place: leadPlace, target: first.id,
        label: `去${destination.name}看看${first.name}的推荐`,
        source: `${first.name}聊天时分享`, end: state.time + 155, nodeId: 'peer-recommendation',
        trigger: peerTrigger(first, `聊天时推荐${destination.name}`, 'recommendation', state.time,
          { place: leadPlace, decisionId: null, conversationId: conversation.conversationId }),
        effects: { social: 12, fulfillment: 32 }, bonus: 10, duration: 24,
      });
    }
    return true;
  }

  function dispatch(incident) {
    const types = incident.type === 'fire' ? ['rescue', 'rescue', 'rescue'] : incident.type === 'traffic' ? ['rescue', 'order', 'health', 'repair']
      : incident.type === 'power' ? ['energy', 'repair', 'energy', 'repair'] : ['water', 'water', 'repair', 'repair'];
    const eligible = person => canTakeRepairShift(state, person, incident) || incident.type === 'traffic'
      && places[person.work]?.service === 'health' && person.age >= 18 && person.age < RETIREMENT_AGE && person.needs.health >= 38;
    const available = state.residents.filter(person => eligible(person)
      && person.mode === 'idle' && person.activityKind !== 'sleep' && !incident.affected.includes(person.id)
      && !incident.dispatched.includes(person.id) && person.needs.energy >= 28
      && !(person.medicalLeaveDay > dayOf(state.time)))
      .sort((a, b) => distance(a, incident) - distance(b, incident));
    const delay = communicationOnline(state) ? 2 : 14;
    for (const service of types) {
      const specialist = available.findIndex(person => places[person.work]?.service === service);
      const index = specialist < 0 && incident.networkEdge && available.length ? 0 : specialist;
      if (index < 0) continue;
      const [person] = available.splice(index, 1);
      markIncident(person, incident, 'responder', state.time);
      person.activityUntil = Math.min(person.activityUntil, state.time + delay + person.random() * 5);
    }
  }

  function noticeIncident(incident) {
    for (const person of state.residents) {
      if (incident.affected.includes(person.id)) continue;
      const role = seeIncident(person, incident);
      if (!role || !markIncident(person, incident, role, state.time)) continue;
      if ((role === 'witness' || role === 'affected') && person.mode === 'idle'
        && !['sleep', 'health', 'project', 'food-haul', 'industry-haul', 'repair'].includes(person.activityKind)) {
        person.activityUntil = Math.min(person.activityUntil, state.time + 3 + person.random() * 9);
      }
    }
  }

  function reconsiderFireDeparture(person, origin) {
    // A routine departure can still be changed while the guardian is beside dependents.
    // Do not stop anyone already on a bus, driving, or carrying out another handoff or committed task.
    const trip = person.trip;
    if (person.mode !== 'walk' || person.location !== origin || !trip || !['direct', 'first', 'pickup'].includes(trip.phase)
      || !['work', 'study', 'shop', 'errand', 'meal', 'leisure', 'visit', 'invite', 'opportunity'].includes(trip.option.kind)
      || trip.option.effect) return;
    if (!evacuationOffers(context, person, person).some(option => option.companions.length) || onClosedRoad(person)) return;
    person.trip = null;
    person.action = null;
    person.mode = 'idle';
    person.destination = person.location;
    person.onRoad = true;
    person.activityKind = 'idle';
    person.activity = '在原处重新安排与孩子同行安置';
    person.activityUntil = person.chatUntil = state.time + TICK;
    observeDecisionOutcome(person, trip.option, 0, false, '住处火警，暂停普通出行并重新评估同行安置。');
  }

  function handleIncident(incident, summarized) {
    for (const id of incident.affected) {
      const person = residentById.get(id);
      if (!person) continue;
      if (incident.type === 'fire') {
        markIncident(person, incident, 'affected', state.time);
        if (!summarized) {
          person.activityUntil = Math.min(person.activityUntil, state.time + 3);
          person.chatUntil = Math.min(person.chatUntil, state.time + 2);
          reconsiderFireDeparture(person, incident.place);
        }
        continue;
      }
      markIncident(person, incident, 'injured', state.time);
      if (summarized) continue;
      modelRuntime.cancel(id);
      modelPending.delete(id);
      const escort = person.trip?.option ?? person.action;
      const patient = escort?.kind === 'care-escort' ? lookup(escort.careChild) : null;
      const child = escort?.kind === 'escort' ? lookup(escortedRiders(person, escort)[0])
        : patient?.healthTrip?.pickedAt != null && patient.healthTrip.guardian === id ? patient : null;
      const driving = person.mode === 'car' && person.trip?.phase === 'drive';
      unlinkEvacuation(person, escort);
      unlinkCareEscort(person, escort);
      if (escort?.kind === 'escort') {
        unlinkEscort(person);
        observeDecisionOutcome(person, escort, 0, false, '交通事故中断了本次接送。');
      }
      if (child) {
        child.location = child.destination = incident.place;
        markIncident(child, incident, 'witness', state.time);
        setMood(child, -9, 19, '陪同途中遇到事故，等待其他监护人');
      }
      const freight = person.trip?.phase === 'freight';
      releaseProjectTask(context, person, freight);
      cancelFoodDelivery(state, person, freight);
      cancelIndustry(state, person, freight);
      if (driving && person.parking) {
        person.parking = { x: person.x, z: person.z, heading: person.heading, place: incident.place };
        person.carUnavailableUntil = incident.until + 15;
      }
      person.trip = null;
      person.action = null;
      person.parkPath = null;
      person.mode = 'idle';
      person.location = person.destination = incident.place;
      person.activityKind = 'idle';
      person.activity = '在现场等待协助';
      person.activityUntil = state.time + 4;
      person.onRoad = true;
      person.prevX = person.x;
      person.prevZ = person.z;
    }
    if (summarized) {
      if (incident.networkEdge) {
        for (const person of state.residents) {
          if (incident.affectedLots.includes(person.home) || incident.affectedLots.includes(person.work)) {
            markIncident(person, incident, 'affected', state.time);
          }
        }
      }
      return;
    }
    noticeIncident(incident);
    dispatch(incident);
    const use = new Set();
    const replaced = new Set();
    for (const conversation of state.conversations.slice()) {
      if (conversation.incidentId === incident.id) continue;
      const [first, second] = conversation.residentIds.map(id => residentById.get(id));
      if (!first || !second || first.mode !== 'idle' || second.mode !== 'idle'
        || Math.min(distance(first, incident), distance(second, incident)) > 25) continue;
      if (buildConversation(first, second, incident)) {
        replaced.add(conversation.id);
        conversation.residentIds.forEach(id => use.add(id));
        const previousLog = state.events.find(event => event.conversationId === conversation.id);
        conversation.lines = conversation.lines.filter(line => line.startTime < state.time);
        if (previousLog) previousLog.lines = conversation.lines;
      }
    }
    if (replaced.size) state.conversations = state.conversations.filter(conversation => !replaced.has(conversation.id));
    const nearby = state.residents.filter(person => !use.has(person.id) && person.age >= 6
      && person.mode === 'idle' && person.activityKind !== 'sleep' && person.chatUntil <= state.time
      && distance(person, incident) <= 24);
    for (const first of nearby) {
      if (use.size >= 8 || use.has(first.id)) continue;
      const second = nearby.find(person => person !== first && !use.has(person.id) && distance(person, first) < 4.4);
      if (second && buildConversation(first, second, incident)) {
        use.add(first.id);
        use.add(second.id);
      }
    }
  }

  function completeResponse(person, option) {
    const incident = state.urban.incidents.find(item => item.id === option.incidentId)
      ?? state.urban.archive.find(item => item.id === option.incidentId);
    if (!incident) return;
    const memory = person.incidentMemory.find(item => item.id === incident.id);
    if (memory) memory.acted = true;
    const attributes = { incidentId: incident.id, incidentTitle: incident.title };
    if (option.effect === 'report' && !incident.reportedBy && !incident.resolved) {
      incident.reportedBy = person.id;
      if (!incident.dispatched.length) dispatch(incident);
      record('incident', `${person.name}提供了现场信息`, `镇务收到${places[incident.place].name}附近的情况。`, [person.id], attributes);
    }
    if (option.effect === 'aid' || option.effect === 'repair' || option.effect === 'care') {
      incident.responded ??= [];
      if (!incident.responded.includes(person.id)) incident.responded.push(person.id);
      if (option.effect === 'care') {
        person.exposure.injury *= 0.5;
        person.mood.alarm *= 0.28;
        setMood(person, 12, -18, '受伤后已获得检查与照护');
      }
      if (option.effect === 'aid') {
        for (const id of incident.affected) {
          const affected = residentById.get(id);
          if (!affected) continue;
          if (distance(affected, incident) <= 18) {
            affected.needs.health = clamp(affected.needs.health + 10);
            affected.exposure.injury *= 0.73;
            affected.mood.alarm *= 0.65;
            setMood(affected, 6, -11, '现场人员到场协助');
          }
        }
      }
      record('incident', `${person.name}完成${option.effect === 'care' ? '伤情检查' : '现场处置'}`, incident.title, [person.id], attributes);
    }
    if (option.effect === 'relay') {
      const family = residentById.get(person.partnerId);
      if (family && markIncident(family, incident, 'heard', state.time, person)) {
        record('incident', `${person.name}提醒了${family.name}`, `这条消息来自${incident.title}。`, [person.id, family.id], attributes);
      }
    }
  }

  function conversations() {
    for (const group of present.values()) {
      const ready = group.filter(resident => resident.mode === 'idle' && resident.age >= 5
        && resident.activityKind !== 'sleep' && resident.chatUntil <= state.time && resident.contactAt <= state.time);
      for (let index = 0; index < ready.length; index += 1) {
        const first = ready[index];
        if (first.chatUntil > state.time || first.random() < 0.26) continue;
        for (let partner = index + 1; partner < ready.length; partner += 1) {
          const second = ready[partner];
          if (second !== first && second.chatUntil <= state.time && first.location === second.location
            && distance(first, second) <= 4.1 && buildConversation(first, second)) break;
        }
      }
    }
    if (socialMemory.size > 3400) {
      for (const [pair, time] of socialMemory) if (time < state.time - 180) socialMemory.delete(pair);
    }
  }

  function settleLiveWork(minutes, from) {
    settleWatershed(state, from, state.time);
    refillNetwork(state, minutes);
    reserveHouseholdPower(state, minutes);
    if (state.time % 60 === 0) checkFoodStorage(state, 60);
    const materialDemand = projectSupplyDemand(state);
    const careQueue = [];
    for (const resident of state.residents) {
      const { action, activityKind, location } = resident;
      if (!action || resident.mode !== 'idle' || resident.activityStarted > from || resident.chatUntil > from
        || resident.activityUntil <= from) continue;
      if (action.watchChild || action.growthCompanion) {
        const partner = lookup(action.watchChild ?? action.growthCompanion);
        const childAtHome = partner?.mode === 'idle' && partner.location === resident.home && !partner.onRoad
          && (action.growthCare !== 'play' || partner.activityKind !== 'sleep');
        if (location === resident.home && (action.watchChild ? childAtHome : canHelpWithMeal(partner, resident))) {
          resident.growthContactMinutes = (resident.growthContactMinutes ?? 0) + minutes;
        }
      }
      if (activityKind === 'career' && action.type === 'train' && staffedAt(location, from, person => canLeadCareerTraining(person, action))) {
        resident.servedMinutes = (resident.servedMinutes ?? 0) + minutes;
      }
      if (activityKind === 'project' && action.projectType === 'build') {
        resident.activityWork = (resident.activityWork ?? 0) + creditProjectWork(context, resident, action, minutes, false, from);
      } else if (activityKind === 'planning') {
        const credited = creditPlanning(context, resident, action, minutes);
        resident.activityWork = (resident.activityWork ?? 0) + credited;
        if (credited <= 0) resident.activityUntil = state.time;
      } else if (activityKind === 'repair') {
        addRepairLabor(context, action.incidentId, resident, minutes);
      } else if (activityKind === 'patrol' && location === action.destination) {
        patrol(state, resident, places[location].district, minutes);
        resident.workAttendance += minutes;
      } else if (activityKind === 'work' && location === resident.work && operational(state, location, from)) {
        resident.workAttendance += minutes;
        state.services[location].worked += minutes;
        if (productionSet.has(location)) runProduction(state, resident, minutes, from % DAY, materialDemand);
        else maintainFacility(state, resident, minutes);
        if (healthSites[location]) upkeepMedicalEquipment(state, resident, minutes);
      } else if (activityKind === 'health') careQueue.push(resident);
      else if (action.id === 'school-duty' && resident.work === location && campusChildren.has(location) && resident.age >= 18) {
        resident.workAttendance += minutes;
        state.services[location].worked += minutes;
      } else if (activityKind === 'study' || activityKind === 'shop' || action.householdItem || activityKind === 'meal' && location !== resident.home) {
        if ((activityKind !== 'study' || lessonAt(resident, location, from)) && operational(state, location, from)
          && staffedAt(location, from, activityKind === 'study' ? canTeach : null)) {
          let delivered = minutes;
          if (activityKind === 'study' && availableUtility(state, 'power', location) < 0.02) {
            delivered *= 0.66;
          }
          resident.servedMinutes = (resident.servedMinutes ?? 0) + delivered;
          if (activityKind === 'study' && location === resident.work) resident.workAttendance += delivered;
        }
      }
    }
    settleLiveCare(careQueue, minutes, from);
    accountHouseholds(state, minutes);
    addSolidWaste(state, minutes);
    resolveCompletedIncidents(context);
  }

  function settleLiveCare(queue, minutes, from) {
    const facilities = state.urban.healthcare.facilities;
    for (const site of Object.values(facilities)) {
      site.waiting = 0;
      site.beds = 0;
    }
    const canTreat = patient => {
      if (patient.age >= escortAge && !patient.action.careGuardian) return true;
      const adult = lookup(patient.action.careGuardian);
      return adult?.action?.kind === 'care-escort' && adult.action.careStage === 'visit' && adult.location === patient.location
        && adult.action.careChild === patient.id && patient.healthTrip?.guardian === adult.id && guardiansOf(patient, lookup).includes(adult);
    };
    const eligible = queue.filter(canTreat);
    for (const patient of eligible) {
      if (patient.medicalVisit?.program === 'inpatient' && facilities[patient.location]) facilities[patient.location].beds++;
    }
    const used = new Set();
    eligible.sort((a, b) => carePriority(b, from) - carePriority(a, from));
    for (const patient of eligible) {
      const id = patient.location;
      const site = facilities[id];
      const program = treatmentProgram(patient.action, id);
      const spec = medicalPrograms[program];
      if (!site || !spec || !operational(state, id, from)) continue;
      if (!hasCareOrder(initHealthcare(patient), program, state.time) || program === 'prenatal' && !patient.pregnancy) {
        patient.activityUntil = state.time;
        continue;
      }
      const admitted = patient.medicalVisit?.program === 'inpatient';
      const worker = (present.get(id) ?? []).find(person => !used.has(person.id) && person.mode === 'idle' && person.location === id
        && person.activityKind === 'work' && person.activityStarted <= from && person.activityUntil > from && person.chatUntil <= from
        && medicalStaffCan(person, id, program));
      if (!worker || (spec.bed && !admitted && site.beds >= inpatientBeds(state, id)) || careCapacity(state, id, program) < 0.36) {
        site.waiting += 1;
        continue;
      }
      const delivered = provideCare(state, id, program, minutes);
      if (delivered <= 0) continue;
      if (spec.bed && !admitted) site.beds += 1;
      used.add(worker.id);
      patient.medicalVisit = { program, staffId: worker.id };
      patient.servedMinutes = (patient.servedMinutes ?? 0) + delivered;
    }
  }

  function syncServices() {
    const park = state.urban.projects.find(project => project.kind === 'park');
    for (const [id, service] of Object.entries(state.services)) {
      service.open = operational(state, id);
      service.staff = 0;
      service.visitors = 0;
    }
    for (const resident of state.residents) {
      if (resident.mode !== 'idle') continue;
      const service = state.services[resident.location];
      if (!service) continue;
      if ((['work', 'planning'].includes(resident.activityKind) || resident.action?.id === 'school-duty') && resident.work === resident.location) {
        service.staff += 1;
      } else {
        service.visitors += 1;
      }
    }
    state.services.construction.progress = park?.progress ?? 0;
    state.services.construction.completed = park?.status === 'complete';
  }

  function closeGrowth(resident, sessionTime, summarized) {
    const time = state.time;
    const since = growthSince(resident.development);
    if (time <= since) return;
    const { daily } = resident.development;
    const session = schoolDay(resident, sessionTime);
    const schoolShare = !session ? 0 : summarized ? 1 : Math.max(0, Math.min(time, session.release) - Math.max(since, session.admission))
      / (session.release - session.admission);
    const attendance = session ? resident.workAttendance : 0;
    if (attendance > 0) addGrowthExperience(resident, 'supervised', attendance);
    if (!summarized && resident.exposure.injury > 11) addGrowthExperience(resident, 'adverse', Math.min(2, resident.exposure.injury / 22));
    const disruption = daily.utilitySamples ? daily.disruption / daily.utilitySamples : homeDisruption(resident);
    const foodShare = daily.meals / (dailyMealTarget(resident) * Math.max(0.25, (time - since) / DAY));
    settleGrowthDay(resident, time, { attendance, schoolShare, foodShare, disruption,
      stress: resident.mood.stress, social: resident.needs.social, toys: Math.min(1, resident.provisions.toys ?? 0) });
  }

  function dayBoundary(summarized) {
    const day = dayOf(state.time);
    const reviewers = careerRoster(state.residents, person => person.workAttendance >= 48 && !(person.medicalLeaveDay > day));
    const shifts = summarized ? new Map([...reviewers.values()].flat().map(person => [person.id, person.workAttendance])) : undefined;
    const sessionTime = summarized ? state.time : state.time - 1;
    for (const resident of state.residents) {
      closeGrowth(resident, sessionTime, summarized);
      closeDietDay(resident, state.time, state);
      const use = resident.age < 12 ? 0.54 : 1;
      for (const [item, spec] of Object.entries(householdGoods)) resident.provisions[item] = Math.max(0,
        (resident.provisions[item] ?? 0) - spec.wear * (item === 'toys' && resident.age <= spec.maxAge ? 1 : use));
    }
    closeFoodDay(state);
    closeLandUseDay(state);
    civicDay(context);
    settlePopulation(context, summarized);
    syncHouseholdPantries();
    refreshCampus();
    settleHouseholdServices(state);
    clearDailySales(state);
    advanceLabor(context, reviewers, summarized, shifts);
    if (day % 30 === 0) {
      state.demography.history.push({ day, people: state.residents.length, births: state.demography.births, deaths: state.demography.deaths });
      if (state.demography.history.length > 144) state.demography.history.shift();
    }
    if (day % YEAR_DAYS === 0) {
      record('town', '小镇进入第 ' + (Math.floor(day / YEAR_DAYS) + 1) + ' 年',
        '现有人口 ' + state.residents.length + ' 人，累计出生 ' + state.demography.births + ' 人。');
    }
  }

  function tick(minutes) {
    const before = state.time;
    state.time += minutes;
    settleLiveWork(minutes, before);
    for (const resident of state.residents) {
      resident.prevX = resident.x;
      resident.prevZ = resident.z;
      resident.prevHeading = resident.heading;
    }
    const day = dayOf(state.time);
    if (dayOf(before) < day) dayBoundary(false);
    if (hourOf(before) < 8 && hourOf(state.time) >= 8 && !state.communityEvents.some(event => event.kind === 'market' && event.end > state.time)) publish('market');
    if (state.communityEvents.some(event => event.end <= state.time)) state.communityEvents = state.communityEvents.filter(event => event.end > state.time);
    if (state.conversations.some(conversation => conversation.endTime <= state.time)) {
      state.conversations = state.conversations.filter(conversation => conversation.endTime > state.time);
    }
    if (Math.floor(state.time) % 3 === 0) civicTick(context);
    if (state.time >= nextIncidentPass && state.urban.incidents.length) {
      for (const incident of state.urban.incidents) noticeIncident(incident);
      nextIncidentPass = state.time + 4;
    }
    prepareTransit(minutes);
    rebuildPresence();
    if (state.time % 5 === 0) nudgeFamilyDecisions();
    let traffic = 0;
    for (const resident of state.residents) {
      if (resident.car && !resident.parking?.slot && !resident.trip && resident.age < 83
        && !(resident.carUnavailableUntil > state.time) && state.time % 11 === 0) {
        resident.parking = parkingAt(resident.parking?.place ?? resident.home, resident.id) ?? resident.parking;
      }
      if (resident.jobDay !== day) {
        resident.jobMinutes = 0;
        resident.jobDay = day;
        resident.attended = resident.attended.filter(id => id === 'park-project' || resident.opportunities.some(item => item.id === id));
      }
      const supplyHome = pantryOwner(resident, lookup);
      const env = currentEnvironment(state, resident, undefined, supplyHome);
      resident.needs = drift(resident.needs, minutes, state.time);
      maintainHydration(state, resident, minutes, supplyHome, resident.mode === 'idle' ? resident.location : null);
      if (state.urban.weather.kind === 'heat' && resident.age >= 65 && resident.mode === 'walk') {
        resident.needs.energy = clamp(resident.needs.energy - 0.13 * minutes);
      }
      if (resident.mode !== 'idle' || !places[resident.location].beds) resident.exposure.outside += minutes;
      if (resident.mode === 'car' || resident.mode === 'bus') resident.exposure.road += minutes;
      if (resident.mode === 'car' && resident.trip) traffic += 1;
      updateMood(resident, minutes, env);
      if (state.time % 30 === 0) {
        addGrowthExperience(resident, 'utilitySamples', 1);
        addGrowthExperience(resident, 'disruption', homeDisruption(resident, resident.location === resident.home ? env : null));
      }
      if (resident.schoolCare?.phase === 'walking' || resident.evacuation?.following || resident.healthTrip?.pickedAt != null) continue;
      const modelPlan = modelPending.get(resident.id);
      if (modelPlan) {
        if (modelPlan.done || state.time >= modelPlan.deadline || !allowExternal) resolveModel(resident, modelPlan);
        continue;
      }
      if (resident.trip) travel(resident, minutes);
      else if (state.time >= resident.chatUntil) {
        const option = resident.action;
        if (option?.kind === 'care-escort') {
          const child = lookup(option.careChild);
          if (child?.healthTrip?.guardian !== resident.id) finishCareEscort(resident, child, option, false, '陪诊安排已中断');
          else if (option.waitingRoad && state.time >= resident.activityUntil) {
            if (option.careStage === 'outbound' && option.visit.expires && option.visit.expires <= state.time) {
              returnFromCare(resident, child, { ...option, waitingRoad: false }, '路阻期间医嘱已过期');
            } else reach(resident, { ...option, waitingRoad: false });
          } else if (option.careStage === 'visit' && (state.time >= child.activityUntil || !operational(state, option.careSite))) {
            const lastVisit = child.medical.last;
            finishActivity(child, state.time < child.activityUntil);
            const completed = child.medical.last !== lastVisit;
            if (completed) child.healthTrip.treatedAt = child.medical.last.time;
            returnFromCare(resident, child, option, completed ? '已完成接诊' : '到场后未完成接诊');
          }
          continue;
        }
        if (option?.kind === 'escort') {
          if (state.time >= resident.activityUntil) {
            if (option.waitingRoad) {
              const child = lookup(option.escortChild);
              const changed = option.escortStage === 'admit' && (state.time >= option.due || !operational(state, option.escortSchool));
              reach(resident, changed && child ? { ...option, waitingRoad: false, escortStage: 'home', destination: child.home,
                refusal: '停课或路阻使入校时段已过', label: `陪${child.name}返回家中` } : { ...option, waitingRoad: false });
            } else escortArrived(resident, option);
          }
          continue;
        }
        const ended = option?.kind === 'project' ? !validProjectTask(state, resident, option)
          : option && !independentTasks.has(option.kind) && !operational(state, resident.location);
        if (state.time >= resident.activityUntil || ended) {
          finishActivity(resident, ended);
          if (!resident.trip) decide(resident);
        }
      }
    }
    for (const child of state.residents) {
      if (child.healthTrip?.pickedAt != null) {
        const adult = lookup(child.healthTrip.guardian);
        const option = adult?.trip?.option ?? adult?.action;
        if (adult && option?.kind === 'care-escort' && option.careChild === child.id) {
          escortPassenger(child, adult);
        } else {
          child.schoolCare = { ...child.schoolCare, phase: 'stranded', claim: null };
          Object.assign(child, { healthTrip: null, mode: 'idle', onRoad: true, action: null, activityKind: 'idle',
            activity: '等待另一位监护人接回', activityUntil: state.time + 1 });
        }
        continue;
      }
      if (child.evacuation?.following) {
        const adult = lookup(child.evacuation.following);
        const option = adult?.trip?.option ?? adult?.action;
        if (option?.kind === 'evacuation' && option.companions.includes(child.id)
          && child.evacuation.incidentId === option.incidentId && guardiansOf(child, lookup).includes(adult)) escortPassenger(child, adult);
        else finishEvacuationFollower(child, false);
        continue;
      }
      if (child.schoolCare?.phase !== 'walking') continue;
      const adult = lookup(child.schoolCare.claim);
      if (adult) escortPassenger(child, adult);
    }
    state.urban.trafficIndex = traffic;
    if (state.time >= nextContactAt) {
      conversations();
      nextContactAt = state.time + 4;
    }
    syncServices();
    syncVehicles();
  }

  function advance(minutes) {
    if (!Number.isFinite(minutes) || minutes <= 0 || state.era) return;
    accumulator += Math.min(DAY, minutes);
    while (accumulator >= TICK) {
      tick(TICK);
      accumulator -= TICK;
    }
  }

  function beginEra(total) {
    const days = Math.trunc(total);
    if (state.era || !Number.isFinite(days) || days < 1 || days > YEAR_DAYS * 50) return false;
    modelRuntime.cancelAll();
    modelPending.clear();
    state.era = { total: days, done: 0, wasPaused: state.paused };
    state.paused = true;
    state.communityEvents = [];
    state.conversations = [];
    for (const resident of state.residents) {
      if (resident.action?.kind === 'health' && resident.action.careGuardian) finishActivity(resident, true);
    }
    for (const resident of state.residents) {
      if (!resident.trip) finishActivity(resident, true);
      releaseProjectTask(context, resident);
      cancelFoodDelivery(state, resident);
      cancelIndustry(state, resident);
      resident.trip = null;
      resident.healthTrip = null;
      if (resident.evacuation) resident.evacuation.following = null;
      resident.chatUntil = 0;
      resident.mode = 'idle';
      resident.action = null;
      if (resident.schoolCare) {
        resident.schoolCare.phase = 'home';
        resident.schoolCare.claim = null;
      }
      resident.activityKind = 'idle';
      resident.activity = '长期推演中';
    }
    refreshCampus();
    prepareTransit();
    syncVehicles();
    return true;
  }

  function settleDayWork() {
    const dayStart = dayOf(state.time) * DAY;
    const noon = dayStart + 720;
    refillNetwork(state, DAY);
    reserveHouseholdPower(state, DAY);
    const evacuationMinutes = settleDailyEvacuation(context);
    syncRouteClosures();
    if (busRoute.available(blocked)) powerTransit(state, DAY, busRoute.busCount);
    checkFoodStorage(state, DAY);
    const garageWorker = vehicleShift();
    const powerLow = state.urban.economy.stock.power < storageLimits.reserve;
    const waterLow = state.urban.economy.stock.water < 190;
    const activeFire = state.urban.incidents.find(incident => incident.type === 'fire');
    const restartDuty = person => powerLow && Object.hasOwn(powerPlants, person.work)
      || waterLow && ['river_intake', 'well_north', 'waterworks'].includes(person.work)
      || activeFire && canTakeRepairShift(state, person, activeFire);
    const workers = state.residents.filter(person => person.work && person.needs.health >= 38
      && (person.age < RETIREMENT_AGE || person.kind === 'student')
      && !(person.medicalLeaveDay > dayOf(state.time))
      && (person.work !== vehicleDealer || person.id === garageWorker)
      && (restartDuty(person) || random() < 0.78 + person.traits.ambition * 0.18));
    const budgets = new Map(workers.map(person => {
      const regular = 310 + person.traits.ambition * 62;
      const scheduled = person.career.flexible ? Math.min(regular, 150 + routeDistance(person.home, person.work) / 2.2) : regular;
      return [person.id, (person.work === vehicleDealer ? 200 : scheduled) - (evacuationMinutes.get(person.id) ?? 0)];
    }));
    const commutes = new Map();
    const shiftTravel = person => {
      if (!commutes.has(person.id)) {
        if (person.car && roadworthyCar(state, person) && (places[person.home].urbanExtension || places[person.work].urbanExtension)) {
          chargeCar(state, person, person.home);
        }
        commutes.set(person.id, suburbanCommute(person, person.work));
      }
      return commutes.get(person.id);
    };
    const pupils = new Set(workers.filter(person => schoolDay(person, noon)));
    const escorts = scheduleSchoolDay(pupils, workers, budgets, noon);
    const faults = [...state.urban.incidents].sort((a, b) => Number(Boolean(b.networkEdge)) - Number(Boolean(a.networkEdge)) || a.start - b.start);
    const reserves = faults.some(event => event.networkEdge)
      ? state.residents.filter(person => !budgets.has(person.id) && (person.career.skills?.utility ?? 0) >= 32 && person.kind !== 'student') : [];
    for (const person of reserves) budgets.set(person.id, 145 + person.traits.ambition * 45);
    const remainingService = new Map();
    for (const incident of faults) {
      const pool = incident.networkEdge ? [...workers, ...reserves] : workers;
      const candidates = pool.filter(person => (budgets.get(person.id) ?? 0) > 70 && canTakeRepairShift(state, person, incident));
      candidates.sort((a, b) => distance(places[a.home], incident) - distance(places[b.home], incident));
      let responders = 0;
      let completion = Math.max(dayStart + 360, incident.start);
      const dispatchAt = completion;
      for (const person of candidates) {
        if (responders >= 3 || incident.labor >= incident.goal) break;
        const load = incident.networkEdge && !incident.partsUsed && person.repairPart?.item !== (incident.type === 'pipe' ? 'pipes' : 'fixtures')
          ? repairSupply(state, incident, person.home) : null;
        if (incident.networkEdge && !incident.partsUsed && !load && person.repairPart?.item !== (incident.type === 'pipe' ? 'pipes' : 'fixtures')) continue;
        const trip = load ? 8 + load.minutes
          : incident.networkEdge ? 7 + repairDriveTime(state, person.home, incident)
          : incident.type === 'fire' ? routeDistance(person.home, person.work) / 2.35
            + routeDistance(person.work, incident.place, 'car') / (4.65 * state.urban.weather.speed) + 7
            : routeDistance(person.home, incident.place) / 2.1;
        const available = budgets.get(person.id) - trip;
        if (available <= 0 || load && !loadRepairPart(context, person, incident, load.source, true)) continue;
        const minutes = addRepairLabor(context, incident.id, person, Math.min(90, available), true);
        if (!minutes) continue;
        completion = Math.max(completion, dispatchAt + trip + minutes);
        responders++;
        markIncident(person, incident, 'responder', state.time);
        if (!incident.responded.includes(person.id)) incident.responded.push(person.id);
        budgets.set(person.id, available - minutes);
      }
      if (incident.networkEdge && incident.labor >= incident.goal) {
        remainingService.set(incident.id, clamp(dayStart + DAY - completion, 0, DAY));
      }
    }
    resolveCompletedIncidents(context, remainingService);
    for (const duty of ['survey', 'review']) {
      for (const person of workers) {
        if (planningDuty(person, state) !== duty) continue;
        const travel = destination => routeDistance(person.home, destination) / 2.2;
        const [offer] = planningOffers(state, person,
          (destination, duration) => budgets.get(person.id) - travel(destination) >= duration);
        if (!offer) continue;
        const available = budgets.get(person.id) - travel(offer.destination);
        const worked = creditPlanning(context, person, offer, offer.duration, true);
        if (worked) budgets.set(person.id, available - worked);
      }
    }
    const freightPositions = new Map();
    const retailStaff = new Set(workers.filter(person => ['market', 'meal'].includes(places[person.work].service)
      && budgets.get(person.id) - shiftTravel(person).minutes >= 45
      && operational(state, person.work, noon)).map(person => person.work));
    const foodDispatch = (minute, rounds) =>
      runDailyFoodFreight(context, workers, budgets, routeDistance, dayStart + minute, rounds, freightPositions, retailStaff);
    runDailyIndustryFreight(context, workers, budgets, routeDistance, dayStart + 420, freightPositions);
    foodDispatch(475, 1);
    summarizeProjectDay(context, workers, budgets, routeDistance, noon);
    const materialDemand = projectSupplyDemand(state);
    const produce = new Map(productionSites.map(id => [id, []]));
    for (const person of workers) {
      if (!produce.has(person.work) || !operational(state, person.work, noon)) continue;
      const commute = shiftTravel(person);
      const duration = budgets.get(person.id) - commute.minutes;
      if (duration < 45) continue;
      budgets.set(person.id, 0);
      settleCommute(person, commute);
      person.workAttendance += duration;
      produce.get(person.work).push({ person, duration: duration * (0.74 - person.mood.stress * 0.003) });
    }
    for (const [id, workersAtSite] of produce) {
      for (const { person, duration } of workersAtSite) {
        runProduction(state, person, duration * 0.61, 690, materialDemand);
      }
    }
    const foodAlert = foodSupplyAlert(state);
    if (foodAlert) foodDispatch(710, 1);
    runDailyIndustryFreight(context, workers, budgets, routeDistance, dayStart + 720, freightPositions);
    foodDispatch(735, foodAlert ? 1 : 2);
    for (const workersAtSite of produce.values()) {
      for (const { person, duration } of workersAtSite) runProduction(state, person, duration * 0.39, 963, materialDemand);
    }
    runDailyIndustryFreight(context, workers, budgets, routeDistance, dayStart + 975, freightPositions);
    foodDispatch(995, foodSupplyAlert(state) ? 3 : 2);
    const students = [];
    const staffed = new Set();
    const teaching = new Map();
    const careWorkers = {};
    for (const person of workers) {
      const commutePlan = shiftTravel(person);
      const duration = (budgets.get(person.id) ?? 0) - commutePlan.minutes;
      if (duration < 45 || !operational(state, person.work, noon)) continue;
      const commute = routeDistance(person.home, person.work);
      if (places[person.work].urbanExtension || places[person.home].urbanExtension) {
        settleCommute(person, commutePlan);
      } else if (person.car && commute > 54) {
        chargeCar(state, person, person.home);
        const driving = routeDistance(person.home, person.work, 'car');
        if (driveState(person).charge >= drivingEnergy(driving * 2) && roadworthyCar(state, person)) driveCar(person, driving * 2);
        else if (person.career.savings >= roundTripFare && busRoute.available(blocked) && state.urban.industry.services.traction > 0.5) {
          householdPurchase(state, person, 'transit_depot', roundTripFare, '公交车票', 2);
        }
      } else if (commute > 64 && person.career.savings >= roundTripFare && busRoute.available(blocked)
        && state.urban.industry.services.traction > 0.5 && person.transitPreference > 0.43) {
        householdPurchase(state, person, 'transit_depot', roundTripFare, '公交车票', 2);
      }
      if (person.age < 18 || person.kind === 'student') {
        if (pupils.has(person) && (person.age >= escortAge || escorts.has(person.id))) students.push({ person, duration });
        continue;
      }
      if (person.work === 'order_station') {
        const target = patrolStops.slice().sort((a, b) => securityCondition(state, places[a].district) - securityCondition(state, places[b].district))[0];
        patrol(state, person, places[target].district, Math.max(0, duration - routeDistance(person.home, target) / 2.2) * 0.47);
      }
      staffed.add(person.work);
      if (canTeach(person)) teaching.set(person.work, (teaching.get(person.work) ?? 0) + 1);
      person.workAttendance += duration;
      if (healthSites[person.work]) {
        upkeepMedicalEquipment(state, person, duration);
        if (medicalStaffCan(person, person.work)) (careWorkers[person.work] ??= []).push({ person, time: duration * 0.57 });
      }
      maintainFacility(state, person, duration * 0.68);
    }
    const taught = new Map();
    for (const { person, duration } of students) {
      const teachers = teaching.get(person.work) ?? 0;
      const capacity = places[person.work].service === 'nursery' ? nurseryCapacity(state, person.work, teachers)
        : state.urban.assets[person.work].capacity;
      if (!teachers || (taught.get(person.work) ?? 0) >= capacity) continue;
      taught.set(person.work, (taught.get(person.work) ?? 0) + 1);
      person.workAttendance += duration;
      if (escorts.has(person.id)) {
        const guardian = escorts.get(person.id);
        (person.schoolCare ??= {}).summary = { time: state.time, school: person.work, adultId: guardian.id, name: guardian.name, minutes: duration };
      }
    }
    accountHouseholds(state, DAY);
    addSolidWaste(state, DAY);
    return { careWorkers, staffed };
  }

  function scheduleSchoolDay(pupils, workers, budgets, noon) {
    const campuses = new Set(workers.filter(person => canTeach(person)
      && operational(state, person.work, noon) && (budgets.get(person.id) ?? 0) - routeDistance(person.home, person.work) / 2.2 >= 75)
      .map(person => person.work));
    const escorts = new Map();
    const travelBooked = new Map();
    for (const child of pupils) {
      if (child.age >= escortAge || child.needs.health < 51 || !campuses.has(child.work)) continue;
      const school = child.work;
      const hours = schoolDay(child, noon);
      const guardians = guardiansOf(child, lookup).filter(canEscort).map(adult => {
        const speed = (adult.car ? 3.5 : state.urban.industry.services.traction > 0.5 ? 2.35 : WALK_SPEED) * state.urban.weather.speed;
        const homeLeg = routeDistance(child.home, school) / speed;
        const job = budgets.has(adult.id) ? adult.work : child.home;
        const workLeg = routeDistance(school, job) / speed;
        const normal = routeDistance(child.home, job) / speed;
        const dayLimit = budgets.get(adult.id) ?? 330;
        const sameTrip = travelBooked.get(adult.id)?.has(school);
        const time = sameTrip ? 4 : 12 + Math.max(0, (homeLeg + workLeg - normal) * 2);
        const remaining = dayLimit - time;
        return { adult, time, remaining, feasible: Number.isFinite(time) && remaining >= 60 && homeLeg <= hours.lastAdmission - hours.admission + 30 };
      }).filter(entry => entry.feasible).sort((a, b) => Number(budgets.has(a.adult.id)) - Number(budgets.has(b.adult.id)) || b.remaining - a.remaining);
      const chosen = guardians[0];
      if (!chosen) continue;
      if (budgets.has(chosen.adult.id)) budgets.set(chosen.adult.id, chosen.remaining);
      if (!travelBooked.has(chosen.adult.id)) travelBooked.set(chosen.adult.id, new Set());
      travelBooked.get(chosen.adult.id).add(school);
      addGrowthExperience(chosen.adult, 'escortMinutes', chosen.time);
      escorts.set(child.id, chosen.adult);
    }
    return escorts;
  }

  function householdPayer(person) {
    if (person.age >= 18) return person;
    return person.parents.map(id => residentById.get(id)).find(parent => parent?.age >= 18 && parent.home === person.home) ?? person;
  }

  function householdCustomers(person) {
    if (householdPayer(person) !== person) return [];
    return [person, ...person.children.map(id => residentById.get(id)).filter(child => child && child.age < 18 && householdPayer(child) === person)];
  }

  function dailyShopping(staffed) {
    const date = dayOf(state.time);
    const at = date * DAY + 1020;
    const population = state.residents.length;
    const shopped = new Set();
    for (let index = 0; index < population; index++) {
      const person = state.residents[(index + date * 29) % population];
      const owner = pantryOwner(person, lookup);
      if (bagAmount(person, state.time) > 0) putFoodAway(state, person, true, owner);
      if (person.age < escortAge || person.age < 18 && owner !== person) continue;
      const range = person.car ? 235 : person.age >= 68 ? 104 : 158;
      if (index % 17 === date % 17 && staffed.has(vehicleDealer) && vehicleInStock(state, person)
        && (vehicleNeedsReplacement(state, person) || routeDistance(person.home, person.work) > 104) && routeDistance(person.home, vehicleDealer) < 344) {
        sellVehicle(state, person, parkingAt(person.home, person.id));
      }
      if (person.car && driveState(person).condition < 0.55 && staffed.has(vehicleDealer)
        && operational(state, vehicleDealer, at) && routeDistance(person.home, vehicleDealer) <= 250) serviceCar(state, person);
      if (person.age >= 12) {
        for (const recipient of householdCustomers(person)) {
          for (const [item, spec] of Object.entries(householdGoods)) {
            if (item === 'toys') continue;
            if ((recipient.provisions[item] ?? 0) >= spec.reorder) continue;
            const local = venueChoices(person.home).market?.find(id => goodsMarkets.includes(id) && staffed.has(id) && operational(state, id, at)
              && industryStock(state, id, item) > 0.15 && routeDistance(person.home, id) <= range);
            if (local) buyHouseholdGood(state, person, local, item, recipient);
          }
        }
      }
      if (shopped.has(owner.id)) continue;
      const family = householdFoodMembers(person, lookup);
      const freshOnly = !hasCookingSupply(kitchenPower(state, person.home), availableUtility(state, 'water', person.home),
        owner.provisions.homeWater + person.provisions.water);
      const target = foodTarget(family) * (freshOnly ? 0.72 : 1);
      const current = freshOnly ? freshAmount(owner.provisions.pantry, state.time) : pantryAmount(owner, state.time);
      if (current >= target * 0.71) continue;
      const foodRange = current < 0.55 ? range + 35 : range;
      for (const market of venueChoices(person.home).market ?? []) {
        if (!staffed.has(market) || !operational(state, market, at)
          || (freshOnly ? freshStockAt(state, market) : foodAmount(state, market)) <= 0.16 || routeDistance(person.home, market) > foodRange) continue;
        const bought = buyFood(state, person, market, true, Math.min(4.4, Math.max(1.7, target - current + 0.68)), owner, freshOnly);
        if (!bought) continue;
        putFoodAway(state, person, true, owner);
        shopped.add(owner.id);
        owner.provisions.lastRestock = { time: state.time, quantity: bought, buyer: person.name, buyerId: person.id, summarized: true };
        break;
      }
    }
    for (const person of state.residents) {
      deliverHouseholdToys(state, person, lookup, true);
      const family = householdCustomers(person).slice(1);
      if (!family.length || person.career.savings < 1.15 || pantryAmount(pantryOwner(person, lookup), state.time) < 0.38
        || seededUnit(person.development.seed, `daily-shop:${date}`) > 0.20 + person.traits.family * 0.15) continue;
      const recipient = family.find(child => child.age <= householdGoods.toys.maxAge && (child.provisions.toys ?? 0) < householdGoods.toys.reorder);
      if (!recipient) continue;
      const source = venueChoices(person.home).market?.find(id => goodsMarkets.includes(id) && staffed.has(id) && operational(state, id, at)
        && industryStock(state, id, 'toys') > 0.15 && routeDistance(person.home, id) <= (person.car ? 205 : 135));
      if (source) buyHouseholdGood(state, person, source, 'toys', recipient);
    }
  }

  const dailyMealTarget = person => person.age < 6 ? 0.54 : person.age < 12 ? 0.72 : 0.96;

  function homeDisruption(person, environment) {
    const env = environment ?? currentEnvironment(state, person, person.home, pantryOwner(person, lookup));
    return Math.min(1, 0.28 * Number(env.waterOff) + 0.26 * Number(env.powerOff) + 0.18 * Number(env.cold)
      + 0.26 * env.nuisance + 0.24 * env.housingWear);
  }

  function dailyDevelopment() {
    const date = dayOf(state.time);
    const remaining = new Map();
    for (const child of state.residents) {
      if (child.age >= 18) {
        if (child.workAttendance >= 48) {
          const student = child.kind === 'student';
          recordGrowthOutcome(child, state.time, { id: student ? 'study' : 'work',
            label: student ? '在职业工坊学习' : '完成实际工作班次', kind: student ? 'study' : 'work',
            growthPractice: true, duration: Math.min(62, child.workAttendance * 0.23) }, 1, true, 0.9,
          `已累计 ${Math.round(child.workAttendance)} 分钟有效在岗时间`);
        }
        continue;
      }
      const stage = developmentStage(child.age);
      const attendance = child.workAttendance;
      const sample = seededUnit(child.development.seed, `practice-day:${date}`);
      const practice = { id: attendance >= 48 ? 'study' : 'child-practice', label: attendance >= 48 ? '完成实际课程' : '在家尝试年龄相符的活动',
        kind: attendance >= 48 ? 'study' : 'development', growthAxis: sample < 0.57 ? 'curiosity' : 'agency',
        growthPractice: true, duration: attendance >= 48 ? Math.min(64, attendance * 0.32) : 17 + sample * 17 };
      if (attendance >= 48) recordGrowthOutcome(child, state.time, practice, 1, true, 0.90, `有教师实际在岗，学习 ${Math.round(attendance)} 分钟`);
      else if (child.needs.energy >= 32 && sample < 0.72) {
        const chance = developmentChance(child, practice, { needs: child.needs, stress: child.mood.stress }, developmentProfile(child));
        const succeeds = seededUnit(child.development.seed, `success-day:${date}`) < chance;
        recordGrowthOutcome(child, state.time, practice, succeeds ? 1 : 0.7, succeeds, chance,
          succeeds ? '在家完成了自主练习' : '在家尝试后仍需练习');
      }
      for (const adult of guardiansOf(child, lookup)) {
        if (!canEscort(adult)) continue;
        if (!remaining.has(adult.id)) {
          const commute = adult.work && adult.workAttendance > 0 ? routeDistance(adult.home, adult.work) * 2 / (adult.car ? 3.5 : 2.15) : 0;
          const chores = 62 + 1.05 * adult.mood.stress + (adult.needs.energy < 50 ? 45 : 0);
          const afterWork = 550 - adult.workAttendance - commute - (adult.development.daily.escortMinutes ?? 0) - chores;
          remaining.set(adult.id, Math.max(0, Math.min(108, afterWork)));
        }
        const budget = remaining.get(adult.id);
        const available = Math.min(budget, stage.care * 0.83 + 7);
        const draw = seededUnit(adult.development.seed, `schedule:${date}:${child.id}`);
        const chance = clamp(0.21 + adult.traits.family * 0.67 - adult.mood.stress * 0.002 + (child.age < 3 ? 0.18 : 0), 0.14, 0.92);
        if (available < 7 || draw > chance) continue;
        const minutes = available * (0.54 + draw * 0.55);
        remaining.set(adult.id, budget - minutes);
        const mode = seededUnit(adult.development.seed, `interaction:${date}:${child.id}`);
        const care = child.age >= 3 && mode < 0.23 && child.development.outcome ? 'guide'
          : child.age < 12 && mode > 0.48 ? 'play' : 'watch';
        supportChild(adult, child, state.time, care, minutes, true);
        recordGrowthOutcome(adult, state.time, { id: `care:${child.id}`, label: `在家照看${child.name}`,
          kind: 'support', growthAxis: 'trust' }, 1, true, chance, `实际分配了 ${Math.round(minutes)} 分钟`);
      }
    }
  }

  function dailyProvisions(person, staffed) {
    const owner = pantryOwner(person, lookup);
    const at = dayOf(state.time) * DAY + 705;
    const wanted = dailyMealTarget(person);
    const diner = person.age >= escortAge ? person : guardiansOf(person, lookup).find(canEscort);
    if (availableUtility(state, 'water', person.home) < 0.02 && owner.provisions.homeWater < 0.8 && diner) {
      const tap = waterPoints.filter(id => availableUtility(state, 'water', id) > 0.12
        && state.urban.assets[id].active && routeDistance(owner.home, id) < 142)
        .sort((a, b) => routeDistance(owner.home, a) - routeDistance(owner.home, b))[0];
      if (tap) {
        collectWater(state, diner, tap, true);
        putWaterAway(diner, owner);
      }
    }
    let received = mealContents(state, person, owner, person.home, wanted, true, person, !diner);
    if (diner && received < wanted) received += mealContents(state, person, owner, person.home, wanted - received, true, person, true);
    if (diner && received < wanted * 0.75) {
      const meal = venueChoices(person.home).meal?.find(id => staffed.has(id) && operational(state, id, at)
        && foodAmount(state, id) > 0.075 && routeDistance(person.home, id) <= (person.age > 67 ? 93 : 145));
      if (meal) received += mealContents(state, person, owner, meal, wanted - received, true, diner);
    }
    maintainHydration(state, person, DAY, owner, person.home);
    return received / wanted;
  }

  function dailyCare(person, roster, bedUse, guardianAgenda) {
    const medical = initHealthcare(person);
    const screeningDue = person.needs.health < 86 && medical.nextScreen <= state.time
      && (person.age >= 3 && person.age < 16 || person.age > 62);
    if (person.needs.health >= 79 && person.exposure.injury < 6 && !person.pregnancy
      && !screeningDue && !(medical.order?.expires > state.time)) return;
    const noon = dayOf(state.time) * DAY + 720;
    const child = person.age < escortAge;
    const schoolRelease = child && person.workAttendance > 0 ? schoolDay(person, noon)?.release ?? noon : noon;
    const visitState = { time: schoolRelease, needs: person.needs, lastAction: null };
    const canAttend = (id, program) => roster[id]?.some(member => member.time >= minimumVisitMinutes(program) && medicalStaffCan(member.person, id, program));
    const options = careOffers(person, visitState, careContext(state, person, (_from, to) => routeDistance(person.home, to), canAttend, careTravelMinutes),
      (id, at) => operational(state, id, at), { alternatives: child });
    options.sort((a, b) => b.bonus - a.bonus);
    for (const option of options) {
      const id = option.destination;
      const { medicalProgram: program, duration } = option;
      const minimum = minimumVisitMinutes(program);
      const worker = roster[id]?.find(member => member.time >= minimum && medicalStaffCan(member.person, id, program));
      const bed = medicalPrograms[program].bed;
      const reserved = bedUse.get(id) ?? 0;
      if (!worker || !hasCareOrder(medical, program, Math.max(state.time, schoolRelease) + duration) || careCapacity(state, id, program) < minimum
        || bed && reserved + duration > inpatientBeds(state, id) * DAY) continue;
      const appointment = child ? dailyGuardianVisit(person, option, schoolRelease, guardianAgenda, noon) : null;
      if (child && !appointment) continue;
      const minutes = provideCare(state, id, program, Math.min(worker.time, duration));
      worker.time -= minutes;
      const care = finishCare(context, person, id, program, worker.person.id, minutes, true, appointment?.guardian.id);
      if (care) {
        if (bed) bedUse.set(id, reserved + duration);
        if (appointment) {
          const { guardian, pickedAt, arrivedAt, returnedAt } = appointment;
          guardianAgenda.set(guardian.id, returnedAt);
          medical.lastEscort = { guardianId: guardian.id, guardianName: guardian.name, pickup: person.home, pickedAt, site: id,
            arrivedAt, treatedAt: arrivedAt + minutes, returnedAt, summarized: true, reason: '经监护人陪诊、实际接诊并返家' };
          addGrowthExperience(person, 'care', Math.min(25, returnedAt - pickedAt));
        }
        person.needs.health = clamp(person.needs.health + care.health * 0.36);
        return;
      }
    }
  }

  function dailyGuardianVisit(child, option, schoolRelease, agenda, noon) {
    if (unsafeEscortHome(child)) return null;
    const travel = careTravelMinutes(routeDistance(child.home, option.destination));
    if (!Number.isFinite(travel)) return null;
    const available = guardiansOf(child, lookup).filter(canEscort).flatMap(guardian => {
      const commute = guardian.workAttendance > 0 && guardian.work ? suburbanCommute(guardian, guardian.work).minutes : 0;
      const offWork = noon - 240 + commute * 2 + guardian.workAttendance;
      const schoolEscort = guardian.development.daily.escortMinutes ?? 0;
      const pickedAt = Math.max(schoolRelease, offWork + schoolEscort, agenda.get(guardian.id) ?? noon);
      const arrivedAt = pickedAt + travel;
      const end = arrivedAt + option.duration;
      const returnedAt = end + travel;
      if (returnedAt > noon + 610 || option.expires && end >= option.expires || !operational(state, option.destination, arrivedAt)
        || !operational(state, option.destination, end)) return [];
      return [{ guardian, pickedAt, arrivedAt, returnedAt }];
    });
    return available.sort((a, b) => a.returnedAt - b.returnedAt)[0] ?? null;
  }

  function eraBatch(count) {
    if (!state.era || !Number.isFinite(count)) return;
    const days = Math.max(0, Math.min(42, Math.trunc(count), state.era.total - state.era.done));
    if (days && state.era.done === 0) {
      // Close the already-observed live segment at its own timestamp and weekday.
      // Keep receipts and stocks, but don't use its minutes or sales as simulated-day evidence.
      for (const person of state.residents) closeGrowth(person, state.time, false);
      settleMeasuredAttendance(context);
      clearDailySales(state);
      startFoodDay(state);
    }
    for (let index = 0; index < days; index += 1) {
      // Integrate the elapsed day before assigning weather for the next day.
      settleWatershed(state, state.time, state.time + DAY);
      state.time += DAY;
      state.busClock += DAY;
      preparePopulationDay(context);
      civicTick(context, true);
      const { careWorkers, staffed } = settleDayWork();
      dailyShopping(staffed);
      const bedUse = new Map();
      const guardianAgenda = new Map();
      for (const person of state.residents) {
        const foodShare = dailyProvisions(person, staffed);
        const stress = person.mood.stress;
        person.needs.energy = clamp(person.needs.energy + (stress > 66 ? -0.28 : 0.31));
        person.needs.health = clamp(person.needs.health + (stress > 67 ? -0.37 : 0.28 - state.urban.weather.severity * 0.3));
        person.needs.hunger = clamp(person.needs.hunger * (0.95 - foodShare * 0.06) + 4.1 + (1 - foodShare) * 11);
        if (person.needs.hunger > 89) person.needs.health = clamp(person.needs.health - 0.65);
        dailyCare(person, careWorkers, bedUse, guardianAgenda);
        if (nuisanceComplaint(state, person) && staffed.has('townhall') && routeDistance(person.home, 'townhall') < 167
          && person.random() < 0.28 + person.traits.sociability * 0.32) fileNuisanceComplaint(context, person, true);
        person.needs.social = clamp(person.needs.social * 0.97 + (person.partnerId ? 2.3 : 1.65));
        person.needs.fulfillment = clamp(person.needs.fulfillment * 0.982 + (person.work ? 1.48 : 0.93));
        updateMood(person, DAY, currentEnvironment(state, person, person.home, pantryOwner(person, id => residentById.get(id))));
      }
      dailyDevelopment();
      state.urban.infrastructure.grid.householdReserve = 0;
      dayBoundary(true);
      state.era.done += 1;
    }
  }

  function endEra() {
    if (!state.era) return;
    const era = state.era;
    state.era = null;
    state.paused = era.wasPaused;
    prepareTransit();
    for (const resident of state.residents) resident.parking = null;
    for (const resident of state.residents) {
      const home = places[resident.home];
      const jitter = 1.2 + resident.random() * 4.1;
      resident.x = home.entrance.x + Math.cos(resident.random() * 6.283) * jitter;
      resident.z = home.entrance.z + Math.sin(resident.random() * 6.283) * jitter;
      resident.prevX = resident.x;
      resident.prevZ = resident.z;
      resident.prevHeading = resident.heading;
      resident.onRoad = false;
      resident.parkPath = null;
      resident.location = resident.destination = home.id;
      resident.jobMinutes = 0;
      resident.attended = [];
      resident.opportunities = [];
      resident.lastInviteAt = state.time - 140;
      resident.contactAt = state.time + resident.random() * 47;
      resident.parking = resident.car && resident.age < 83 ? parkingAt(home.id, resident.id) : null;
    }
    nextContactAt = state.time + 6;
    socialMemory.clear();
    rebuildPresence();
    planFromHome();
    syncServices();
    syncVehicles();
    record('town', '长期推演结束', '已结算 ' + era.done + ' 个模拟日。当前常住人口 ' + state.residents.length + ' 人。');
  }

  function initialize() {
    random.value = seed >>> 0;
    accumulator = 0;
    nextId = 0;
    nextContactAt = START_TIME;
    routeRevision = -1;
    blocked = new Set();
    distanceCache.clear();
    nextIncidentPass = 0;
    modelRuntime.cancelAll();
    modelPending.clear();
    socialMemory.clear();
    residentById.clear();
    campusChildren.clear();
    Object.assign(state, {
      layout: CITY_LAYOUT,
      time: START_TIME, speed: 1, paused: false, era: null, busClock: START_TIME, busRate: 1, busLoads: [],
      residents: [], events: [], chronicle: [], vehicles: [], communityEvents: [], conversations: [], decisionCount: 0, deathReports: [],
      selectedId: null, followingId: null,
      urban: createUrban(START_TIME, random),
      demography: { births: 0, deaths: 0, marriages: 0, arrivals: 0, accidentalDeaths: 0, nextResident: INITIAL_POPULATION + 1,
        history: [{ day: 0, people: INITIAL_POPULATION, births: 0, deaths: 0 }] },
      services: Object.fromEntries(civicPlaces.map(place => [place.id, newService(place.id)])),
    });
    const profiles = seedPopulation(random);
    for (const profile of profiles) add(profile);
    seedOpeningStaff(context);
    for (const resident of state.residents) initCareer(resident);
    seedRelations(state.residents, context.lookup);
    syncHouseholdPantries();
    state.selectedId = state.residents[0]?.id ?? null;
    record('town', '松风市的第一个早晨', INITIAL_POPULATION + ' 位居民在松溪两岸开始各自的生活。');
    record('transit', busRoute.name + '开始运行', `${busRoute.busCount} 辆公交车在 ${busRoute.lines.length} 条线路轮班。`);
    publish('market', { label: '晨间集市' });
    civicDay(context, true);
    state.urban.finance.ledger.opening = circulationTotal(state);
    prepareTransit();
    rebuildPresence();
    planFromHome();
    syncServices();
    syncVehicles();
  }

  function planFromHome() {
    for (const resident of state.residents) if (resident.age < escortAge) decide(resident);
    for (const resident of state.residents) if (resident.age >= escortAge) decide(resident);
  }

  function newService(id) {
    return { id, open: false, staff: 0, visitors: 0, worked: 0, visits: 0, progress: 0, completed: false };
  }

  function relocateLegacyLayout() {
    const repositioned = new WeakSet();
    function move(point) {
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z) || repositioned.has(point)) return false;
      repositioned.add(point);
      Object.assign(point, cityPoint(point));
      return true;
    }
    for (const person of state.residents) {
      move(person);
      for (const point of [person.parking, person.trip?.parking]) {
        move(point);
        move(point?.roadAccess);
        if (point) delete point.slot;
      }
      for (const list of [person.trip?.points, person.trip?.arrivalPoints, person.parkPath]) list?.forEach(move);
      if (person.trip) {
        person.trip.routeRevision = -1;
        for (const stop of [person.trip.departureStop, person.trip.arrivalStop]) {
          if (move(stop) && Number.isFinite(stop.roadX) && Number.isFinite(stop.roadZ)) {
            const road = cityPoint({ x: stop.roadX, z: stop.roadZ });
            Object.assign(stop, { roadX: road.x, roadZ: road.z });
          }
        }
      }
      if (person.regionalDuty) {
        const location = places[person.work] ?? places[person.home];
        Object.assign(person, location.entrance, { location: location.id, destination: location.id,
          mode: 'idle', trip: null, action: null, activityKind: 'idle', activityUntil: state.time });
      }
      for (const key of ['regionalDuty', 'regionalBooking', 'regionalWorked', 'regionalTravel', 'regionVisit']) delete person[key];
      if (person.role === '城际公交司机') person.role = '公交调度员';
    }
    for (const incident of [...state.urban.incidents, ...state.urban.archive]) {
      move(incident);
      incident.district = places[incident.place]?.district ?? incident.district;
      if (incident.affectedLots) incident.affectedDistricts = [...new Set(incident.affectedLots.map(id => places[id]?.district).filter(Boolean))];
    }
    for (const project of [...state.urban.projects, ...state.urban.planning.proposals]) project.district = places[project.place]?.district ?? project.district;
    if (state.cityId) {
      const book = state.urban.finance.ledger;
      const escrow = book.accounts['region/escrow'] ?? 0;
      delete book.accounts['region/escrow'];
      state.urban.budget = Math.round((state.urban.budget + escrow) * 100) / 100;
      book.opening = circulationTotal(state);
      delete state.cityId;
      delete state.regionalCoach;
    }
    state.layout = CITY_LAYOUT;
  }

  function restore(snapshot) {
    const input = snapshot?.world;
    if (![2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, SAVE_VERSION].includes(snapshot?.version) || !input || !Array.isArray(input.residents)
      || !input.urban?.assets
      || input.residents.some(person => !places[person.home] || !places[person.location] || !person.traits)) return false;
    Object.assign(state, structuredClone(input));
    state.era = null;
    state.chronicle ??= [];
    state.demography.arrivals ??= 0;
    state.urban.populationPolicy = createPopulationPolicy(state.urban.populationPolicy ?? {});
    random.value = snapshot.random >>> 0;
    accumulator = snapshot.accumulator ?? 0;
    nextId = snapshot.nextId ?? 0;
    nextContactAt = snapshot.nextContactAt ?? state.time;
    const defaults = createUrban(state.time, randomSource(seed ^ 91729));
    for (const id of Object.keys(places)) state.urban.assets[id] ??= defaults.assets[id];
    state.urban.finance ??= defaults.finance;
    state.urban.finance.ledger ??= defaults.finance.ledger;
    state.urban.finance.ledger.lastByKind ??= {};
    if (state.urban.finance.ledger.accounts[outsideAccount] == null) {
      state.urban.finance.ledger.accounts[outsideAccount] = outsideOpening;
      if (state.urban.finance.ledger.opening != null) state.urban.finance.ledger.opening += outsideOpening;
    }
    state.urban.quality ??= defaults.quality;
    state.urban.labor ??= defaults.labor;
    state.urban.justice ??= defaults.justice;
    state.urban.harbor = upgradeHarbor(state.urban.harbor, state.time);
    state.urban.digital ??= defaults.digital;
    state.urban.planning ??= defaults.planning;
    state.urban.infrastructure ??= defaults.infrastructure;
    state.urban.industry ??= defaults.industry;
    recoverLegacyWaste(state);
    state.urban.industry.productionRecords ??= [];
    state.urban.industry.recentProduction ??= {};
    state.urban.industry.deliveryRecords ??= {};
    state.urban.industry.retail ??= {};
    state.urban.industry.blockedInvoices ??= 0;
    state.urban.infrastructure.grid.backups ??= defaults.infrastructure.grid.backups;
    for (const [id, battery] of Object.entries(defaults.infrastructure.grid.backups)) state.urban.infrastructure.grid.backups[id] ??= battery;
    const river = state.urban.infrastructure.river;
    const openingRiver = defaults.infrastructure.river;
    for (const [key, value] of Object.entries(openingRiver)) river[key] ??= value;
    // Unknown basin history starts at the saved time. Do not recompute old rainfall or bills.
    for (const [key, value] of Object.entries(openingRiver.watershed)) river.watershed[key] ??= value;
    for (const [id, sewer] of Object.entries(openingRiver.sewers)) river.sewers[id] ??= sewer;
    state.urban.infrastructure.heat ??= defaults.infrastructure.heat;
    state.urban.industry.research ??= 0;
    state.urban.industry.assembly ??= 0;
    state.urban.industry.services.privateSales ??= 0;
    state.urban.economy ??= defaults.economy;
    state.urban.economy.lastMaintenance ??= {};
    state.urban.food = upgradeFoodChain(state.urban.food ?? createFoodChain(state.urban.economy.stock.food, state.time), state.time);
    state.urban.healthcare ??= defaults.healthcare;
    state.urban.landUse ??= defaults.landUse;
    state.urban.utilities ??= {};
    for (const [id, service] of Object.entries(defaults.utilities)) state.urban.utilities[id] ??= service;
    state.urban.economy.security ??= {};
    for (const [id, patrol] of Object.entries(defaults.economy.security)) state.urban.economy.security[id] ??= patrol;
    if (state.layout !== CITY_LAYOUT) relocateLegacyLayout();
    for (const [id, facility] of Object.entries(defaults.healthcare.facilities)) state.urban.healthcare.facilities[id] ??= facility;
    state.urban.network ??= defaults.network;
    for (const [id, line] of Object.entries(defaults.network.lines)) state.urban.network.lines[id] ??= line;
    if (snapshot.version < 10) {
      Object.assign(state.urban.network.lines, { ...defaults.network.lines, ...state.urban.network.lines });
      Object.assign(state.urban.utilities, { ...defaults.utilities, ...state.urban.utilities });
      Object.assign(state.urban.economy.security, { ...defaults.economy.security, ...state.urban.economy.security });
      for (const [id, stock] of Object.entries(defaults.industry.stock)) {
        if (!input.urban.assets[id]) state.urban.industry.stock[id] ??= stock;
      }
      if (input.urban.economy && !input.urban.infrastructure) state.urban.economy.deposit += defaults.economy.deposit - 5500;
    }
    state.urban.nextPowerAt ??= defaults.nextPowerAt;
    for (const project of state.urban.projects) {
      initProjectWork(project);
      project.escrow ??= project.status === 'building' ? Math.round(project.funds * (1 - project.progress) * 100) / 100 : 0;
      const asset = state.urban.assets[project.place];
      if (places[project.place].planned && project.status === 'complete' && !['renovation', 'home-repair'].includes(project.kind)) {
        asset.initialBuild ??= project;
      }
    }
    state.services ??= {};
    for (const place of civicPlaces) state.services[place.id] ??= newService(place.id);
    for (const incident of [...state.urban.incidents, ...state.urban.archive]) {
      incident.affected ??= [];
      incident.witnesses ??= [];
      incident.dispatched ??= [];
      incident.responded ??= [];
      if (incident.type === 'pipe' && !incident.networkEdge && !incident.resolved) {
        const fault = utilityFault(state, 'water', incident.district);
        incident.networkEdge = fault?.line.id;
        incident.affectedLots = fault?.lots ?? [];
        incident.affectedDistricts = fault?.districts ?? [];
      }
    }
    for (const person of state.residents) {
      person.career.savings = Math.round(person.career.savings * 100) / 100;
      person.random = randomSource(person.randomState);
      delete person.randomState;
      person.incidentMemory ??= [];
      person.commitments ??= {};
      initProvisions(person, state.time, true);
      initHealthcare(person);
      initDevelopment(person, state.time, seed);
      initCareer(person);
      if (snapshot.version < 10) {
        releaseProjectTask(context, person);
        cancelFoodDelivery(state, person);
        cancelIndustry(state, person);
        Object.assign(person, places[person.location].entrance, {
          mode: 'idle', destination: person.location, trip: null, action: null, chatUntil: 0, parkPath: null,
          onRoad: false, activityKind: 'idle', activityUntil: state.time,
          parking: person.car ? parkingAt(person.home, person.id) : null,
        });
      }
      if (snapshot.version < 11 && person.age < escortAge && (person.location !== person.home || person.trip || person.onRoad)) {
        person.schoolCare = { phase: 'stranded', note: '原有行程已暂停，请监护人到场接回。' };
        Object.assign(person, { mode: 'idle', destination: person.location, trip: null, action: null, chatUntil: 0, parkPath: null,
          onRoad: true, activityKind: 'idle', activityUntil: state.time });
      }
      person.prevX = person.x;
      person.prevZ = person.z;
      person.prevHeading = person.heading;
      residentById.set(person.id, person);
    }
    state.urban.finance.ledger.opening ??= circulationTotal(state);
    if (snapshot.version < 10) {
      refreshPlanning(state);
      state.conversations = [];
    }
    syncHouseholdPantries();
    refreshCampus();
    rebuildPresence();
    for (const [pair, time] of snapshot.socialMemory ?? []) socialMemory.set(pair, time);
    prepareTransit();
    for (const person of state.residents) {
      if (person.trip?.parking && !person.trip.parking.slot) {
        person.trip.parking = parkingAt(person.trip.parking.place, person.id) ?? person.trip.parking;
        person.trip.routeRevision = -1;
      }
      if (person.car && !person.parking?.slot && person.mode !== 'car'
        && person.trip?.phase !== 'pickup' && !(person.carUnavailableUntil > state.time)) {
        person.parking = parkingAt(person.parking?.place ?? person.home, person.id) ?? person.parking;
      }
    }
    for (const person of state.residents) enforceRetirement(context, person);
    syncServices();
    syncVehicles();
    return true;
  }

  function bindModel(id, binding) {
    const person = residentById.get(id);
    if (!person) throw new RangeError('Unknown resident ID.');
    const config = checkBinding(binding);
    if (modelPending.has(id)) {
      modelRuntime.cancel(id);
      const pending = modelPending.get(id);
      pending.done = true;
      pending.result = null;
    }
    person.modelBinding = config;
    return config && { ...config };
  }

  function snapshot() {
    const { residents, vehicles, era, ...world } = state;
    return {
      version: SAVE_VERSION, random: random.value, accumulator, nextId, nextContactAt,
      socialMemory: [...socialMemory],
      world: { ...world, residents: residents.map(({ random, ...person }) => ({
        ...person, randomState: random.value,
      })) },
    };
  }

  function command(type, payload) {
    switch (type) {
      case 'speed':
        if (Number.isFinite(payload) && payload > 0) state.speed = clamp(payload, 0.25, 24);
        break;
      case 'pause':
        if (!state.era) state.paused = typeof payload === 'boolean' ? payload : !state.paused;
        break;
      case 'select':
        state.selectedId = residentById.has(payload) ? payload : null;
        if (state.followingId !== state.selectedId) state.followingId = null;
        break;
      case 'follow':
        state.followingId = residentById.has(payload) ? payload : null;
        if (state.followingId) state.selectedId = state.followingId;
        break;
      case 'event':
        return publish(typeof payload === 'string' ? payload : payload?.kind, typeof payload === 'object' && payload !== null ? payload : {});
      case 'incident':
        return announceIncident(context, payload?.type, payload);
      case 'weather':
        return changeWeather(context, payload);
      case 'advance':
        advance(payload);
        break;
      case 'era-begin':
        return beginEra(payload);
      case 'era-step':
        eraBatch(payload);
        break;
      case 'era-end':
        endEra();
        break;
      case 'reset':
        initialize();
        break;
    }
    return state;
  }

  if (!restore(saved)) initialize();
  return {
    state, command, snapshot, routeDistance,
    tree: decisionTreeStats,
    frameProgress: () => clamp(accumulator / TICK, 0, 1),
    models: Object.freeze({
      registerAdapter: modelRuntime.register,
      bind: bindModel,
      list: () => state.residents.map(person => ({ id: person.id, name: person.name, age: person.age, occupation: person.role })),
      get: id => {
        const binding = residentById.get(id)?.modelBinding;
        return binding ? { ...binding, ready: modelRuntime.available(binding.provider) } : null;
      },
    }),
    resident: id => residentById.get(id),
    population: () => populationReport(state),
    step(realSeconds) {
      if (!state.paused) {
        allowExternal = true;
        try {
          advance(realSeconds * MINUTES_PER_SECOND * state.speed);
        } finally {
          allowExternal = false;
        }
      }
      return state;
    },
  };
}
