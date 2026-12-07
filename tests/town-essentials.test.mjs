import test from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation } from '../src/simulation.js'
import { places } from '../src/world-data.js'
import { foodTypes, foodDemand, runFoodProduction, checkFoodStorage, claimFoodDelivery, loadFood, deliverFood } from '../src/food-chain.js'
import { careCapacity, finishCare, provideCare, upkeepMedicalEquipment } from '../src/healthcare.js'
import { medicalStaffCan } from '../src/care-data.js'
import { claimIndustry, deliverIndustry, industryStock, loadIndustry, runIndustry } from '../src/urban-industry.js'

const put = (resident, id) => Object.assign(resident, { location: id, mode: 'idle', ...places[id].entrance })
const employee = (state, id) => state.residents.find(person => person.work === id && person.kind === 'worker')
const contextFor = town => ({ state: town.state, lookup: town.resident, record() {} })

test('feed, local aquaculture, powered cold storage and finished food have separate physical stocks', () => {
  const town = createSimulation()
  const { state } = town
  const { food } = state.urban
  const context = contextFor(town)
  const producer = employee(state, 'fishery_river')
  food.sites.fishery_river.batches = []
  assert.equal(runFoodProduction(state, producer, 100), 0)
  food.claims = {}
  const driver = employee(state, 'food_depot')
  const forward = (from, to) => {
    assert(claimFoodDelivery(state, driver, { destination: from, foodTo: to }))
    put(driver, from)
    const load = loadFood(state, driver)
    assert(load)
    const cargo = load.cargo.map(batch => ({ ...batch }))
    assert.equal(deliverFood(context, driver), false)
    put(driver, to)
    assert(deliverFood(context, driver))
    return cargo
  }
  assert(forward('feed_mill', 'fishery_river').every(batch => batch.group === 'feed'))
  assert(runFoodProduction(state, producer, 120) > 8)
  assert(food.sites.fishery_river.batches.some(batch => batch.group === 'fish' && batch.raw))
  forward('fishery_river', 'food_processor')
  const processor = employee(state, 'food_processor')
  assert(runFoodProduction(state, processor, 130) > 7)
  assert(food.sites.food_processor.batches.some(batch => batch.group === 'fish' && !batch.raw))
  if (food.sites.food_processor.batches.filter(batch => !batch.raw).reduce((total, batch) => total + batch.units, 0) < 12) {
    runFoodProduction(state, producer, 200)
    forward('fishery_river', 'food_processor')
    runFoodProduction(state, processor, 140)
  }
  assert(forward('food_processor', 'food_depot'))
  const landed = food.sites.food_depot.batches.find(batch => batch.group === 'fish' && batch.units > 0)
  landed.expires = state.time + 35
  const oldLoss = food.spoilage
  state.urban.economy.stock.power = 0
  checkFoodStorage(state, 60)
  assert(!food.sites.food_depot.batches.includes(landed))
  assert(food.spoilage > oldLoss)
})

test('local ingredients, manufactured medicine, named referrers and actual pharmacies close the care transaction', () => {
  const town = createSimulation()
  const { state } = town
  const context = contextFor(town)
  const { industry, healthcare } = state.urban
  const patient = town.resident('bo')
  const qualified = (id, program) => state.residents.find(person => medicalStaffCan(person, id, program))
  function complete(id, program, minutes) {
    const staff = qualified(id, program)
    put(patient, id)
    put(staff, id)
    const provided = provideCare(state, id, program, minutes)
    return finishCare(context, patient, id, program, staff.id, provided)
  }
  assert.equal(complete('pharmacy_south', 'pharmacy', 14), null)
  assert.equal(healthcare.filled, 0)
  patient.needs.health = 52
  assert(complete('clinic_south', 'primary', 27))
  assert.equal(patient.medical.order.program, 'testing')
  assert.equal(patient.medical.order.trigger.actorId, qualified('clinic_south', 'primary').id)
  assert(complete('lab_central', 'testing', 26))
  assert.equal(patient.medical.order.program, 'specialist')
  assert(complete('hospital', 'specialist', 38))
  assert.equal(patient.medical.order.program, 'pharmacy')

  industry.claims = {}
  state.urban.food.claims = {}
  const courier = state.residents.find(person => person.work === 'medical_store' && /货运司机/.test(person.role))
  function deliver(item, from, to) {
    assert(claimIndustry(state, courier, { industryRoute: `${item}:${from}:${to}` }))
    put(courier, from)
    assert(loadIndustry(state, courier))
    assert.equal(deliverIndustry(context, courier), false)
    put(courier, to)
    assert(deliverIndustry(context, courier))
  }
  industry.stock.pharma_plant.pharma_inputs = 0
  industry.stock.pharma_plant.medicines = 0
  industry.stock.medical_store.medicines = 0
  industry.stock.pharmacy_south.medicines = 0
  const maker = employee(state, 'pharma_plant')
  runIndustry(state, maker, 60, 515)
  assert.equal(industryStock(state, 'pharma_plant', 'medicines'), 0)
  assert.equal(careCapacity(state, 'pharmacy_south', 'pharmacy'), 0)
  runIndustry(state, employee(state, 'materials_plant'), 70, 515)
  deliver('pharma_inputs', 'materials_plant', 'pharma_plant')
  runIndustry(state, maker, 95, 515)
  deliver('medicines', 'pharma_plant', 'medical_store')
  deliver('medicines', 'medical_store', 'pharmacy_south')
  const previous = industryStock(state, 'pharmacy_south', 'medicines')
  assert(complete('pharmacy_south', 'pharmacy', 14))
  assert(industryStock(state, 'pharmacy_south', 'medicines') < previous)
  assert.equal(patient.medical.order, null)
  assert.equal(healthcare.filled, 1)

  const lab = healthcare.facilities.lab_central
  const technician = qualified('lab_central', 'testing')
  lab.equipment = 17
  industry.stock.lab_central.parts = 0
  industry.stock.lab_central.devices = 0
  assert.equal(careCapacity(state, 'lab_central', 'testing'), 0)
  upkeepMedicalEquipment(state, technician, 60)
  assert.equal(lab.equipment, 17)
  industry.stock.lab_central.devices = 1
  upkeepMedicalEquipment(state, technician, 60)
  assert(lab.equipment >= 90)
  assert.equal(industryStock(state, 'lab_central', 'devices'), 0)
  assert.equal(lab.lastMaintenance.residentId, technician.id)
})

test('a town month delivers every food group and runs the local health and recycling supply chains', () => {
  const town = createSimulation()
  const { state } = town
  town.command('advance', 480)
  assert(town.command('era-begin', 35))
  let meals = 0
  let demand = 0
  for (let day = 0; day < 35; day++) {
    town.command('era-step', 1)
    if (day < 4) continue
    meals += state.urban.food.lastDay.meals
    demand += foodDemand(state)
  }
  town.command('era-end')
  const { food, industry, healthcare } = state.urban
  assert(meals / demand > 0.84, `Actual meal fulfillment was ${(meals / demand * 100).toFixed(1)}%`)
  assert(Object.keys(foodTypes).every(group => food.retailDelivered[group] > 1))
  assert(food.sites.processing_south.totalOutput.beef > 1 && food.sites.food_processor.totalOutput.fish > 1)
  assert(industry.produced.pharma_plant.medicines > 1 && industry.produced.device_plant.devices > 1)
  assert(industry.moved.compost > 1 && industry.clinicalTreated > 1)
  assert(healthcare.tested > 0 && healthcare.filled > 0)
})
