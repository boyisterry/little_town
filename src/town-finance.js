import { places } from './world-data.js'
import { DAY_MINUTES } from './demographic-rates.js'
import { harborId, importDuty, outsideAccount, outsideOpening } from './port-data.js'

export const taxRates = { wages: 0.20, business: 0.16 }
export const civicLevyBrackets = [{ above: 120, rate: 0.013 }, { above: 420, rate: 0.011 }]
const civicLevyCap = 4
export const constructionReserve = 35
export const continuityReserve = 2600
const publicServices = new Set(['civic', 'order', 'school', 'health', 'care', 'nursery', 'library', 'park', 'diagnostics'])
const publicUtilities = new Set(['water', 'energy', 'rescue', 'sanitation', 'telecom', 'transport'])
const money = amount => Math.round(amount * 100) / 100
const treasury = 'treasury'
const lender = 'credit'
export const workingCapitalPolicy = Object.freeze({ mutualLimit: 105, guaranteeLimit: 180, dailyGuarantee: 36,
  dailyEssentialProcurement: 42, reserve: continuityReserve })
const guaranteeSectors = new Set(['food', 'shops', 'industry', 'materials', 'freight'])
const charteredPlants = ['spinning_mill', 'weaving_mill', 'garment_factory', 'furniture_works', 'tech_factory', 'vehicle_factory',
  'device_plant', 'precision_works', 'tech_company']
const enterprisePrefix = 'enterprise/'
const enterpriseSite = account => typeof account === 'string' && account.startsWith(enterprisePrefix) ? account.slice(enterprisePrefix.length) : null
const accountNames = { treasury: '镇库', food: '农食合作社', shops: '零售合作社', industry: '制造合作社', materials: '建材与工程合作社',
  freight: '货运合作社', mobility: '车辆服务合作社', credit: '流动资金互助金', [outsideAccount]: '外港结算账户' }
const startingFunds = { food: 1250, shops: 1550, industry: 1550, materials: 1150, freight: 1400, mobility: 850, credit: 900 }
const treasuryKeys = ['wages', 'business', 'fees', 'refunds', 'services', 'emergency', 'projects']
const salePrices = { ore: 0.23, stone: 0.19, timber: 0.24, steel: 0.47, concrete: 0.54, pipes: 0.68, fixtures: 0.94,
  essentials: 0.62, paper_recovery: 0.04, paper_pulp: 0.14, furniture: 2.48, toys: 2.05, flax: 0.31, wool: 0.44, yarn: 0.49, fabric: 0.71, clothing: 1.87,
  textiles: 0.09, reclaimed_fiber: 0.24, parts: 0.62, circuits: 0.70, vehicles: 53,
  medkits: 0.29, pharma_inputs: 0.30, medicines: 0.42, devices: 1.65, compost: 0.08, scrap: 0.10,
  crude_oil: 0.52, noble_concentrate: 0.86, polymer: 0.83, metal_precise: 1.13, precision_modules: 2.4, firmware: 1.61 }
const cargoAccount = (state, place, item) => item === 'food' && places[place]?.foodWarehouse ? 'food' : operatingAccount(place, state)
const wholesalePrice = (state, item, origin) => item === 'food' ? cargoAccount(state, origin, item) === 'food' ? 0.046 : 0.053 : salePrices[item] ?? 0.034
const freightRate = (item, source, buyer) => item === 'food' && source === buyer ? 0 : 0.16
const vehicleOrderingReserve = 95

export function createFinance() {
  return { days: [], ledger: { accounts: { ...startingFunds, [outsideAccount]: outsideOpening }, entries: [], receipts: {}, lastByKind: {}, totals: {}, usage: {}, debt: {},
    guarantees: {}, continuityDay: null, wagesDue: {}, wageClaims: {}, estateWages: {}, saleDay: {}, enterprises: {}, sequence: 0, opening: null } }
}

export function operatingAccount(id, state) {
  const company = state?.urban.finance.ledger.enterprises?.[id]
  if (company) return company.account
  const service = places[id]?.service
  if (id === 'car_dealer') return 'mobility'
  if (service === 'pharmacy' || publicServices.has(service) || publicUtilities.has(service)) return treasury
  if (service === 'food' || service === 'meal') return 'food'
  if (service === 'market') return 'shops'
  if (service === 'logistics') return 'freight'
  if (['repair', 'forestry', 'mining'].includes(service)) return 'materials'
  return 'industry'
}

function ledger(state) {
  return state.urban.finance.ledger
}

function rowFor(state) {
  const { urban } = state
  const day = Math.floor(state.time / DAY_MINUTES)
  const days = urban.finance.days
  if (days[0]?.day !== day) {
    days.unshift({ day, opening: urban.budget, ...Object.fromEntries(treasuryKeys.map(key => [key, 0])), payers: 0, closing: urban.budget })
    if (days.length > 30) days.pop()
  }
  return days[0]
}

function balanceOf(state, holder) {
  if (holder === treasury) return state.urban.budget
  if (typeof holder === 'string') return ledger(state).accounts[holder] ?? 0
  return holder.career ? holder.career.savings : holder.escrow ?? 0
}

function holderLabel(holder) {
  if (typeof holder !== 'string') return holder.name
  const site = enterpriseSite(holder)
  return site ? places[site].name : accountNames[holder]
}

function moveBalance(state, holder, amount, category) {
  if (typeof holder !== 'string') {
    if (holder.career) holder.career.savings = money(holder.career.savings + amount)
    else holder.escrow = money(holder.escrow + amount)
    return
  }
  if (holder === treasury) {
    const row = rowFor(state)
    row[category] = money((row[category] ?? 0) + Math.abs(amount))
    state.urban.budget = money(state.urban.budget + amount)
    row.closing = state.urban.budget
  } else ledger(state).accounts[holder] = money(balanceOf(state, holder) + amount)
}

function recordMove(state, kind, from, to, paid, detail = {}) {
  const book = ledger(state)
  const row = { id: ++book.sequence, time: state.time, kind, from: holderLabel(from), to: holderLabel(to), paid,
    fromAccount: typeof from === 'string' ? from : from.id, toAccount: typeof to === 'string' ? to : to.id, ...detail }
  book.entries.unshift(row)
  if (book.entries.length > 144) book.entries.pop()
  book.lastByKind[kind] = row
  if (detail.place) book.receipts[detail.place] = row
  const total = book.totals[kind] ??= { count: 0, amount: 0 }
  total.count++
  total.amount = money(total.amount + paid)
  if (paid) {
    const buyer = book.enterprises?.[enterpriseSite(from)]
    const seller = book.enterprises?.[enterpriseSite(to)]
    if (buyer) buyer.outflow = money(buyer.outflow + (detail.gross ?? paid))
    if (seller) seller.inflow = money(seller.inflow + paid)
  }
  return row
}

function transfer(state, from, to, requested, kind, detail = {}, account = from === treasury ? 'services' : 'fees') {
  if (!Number.isFinite(requested) || requested <= 0 || from === to) return 0
  const paid = money(Math.min(balanceOf(state, from), money(requested)))
  if (paid <= 0) return 0
  moveBalance(state, from, -paid, account)
  moveBalance(state, to, paid, account)
  recordMove(state, kind, from, to, paid, detail)
  return paid
}

function borrowForSettlement(state, account, wanted, guarantee = false, detail = {}) {
  if (account === treasury || balanceOf(state, account) >= wanted) return
  const book = ledger(state)
  const company = book.enterprises?.[enterpriseSite(account)]
  const debt = book.debt
  const available = availableSettlementCredit(state, account)
  const amount = transfer(state, lender, account, Math.min(available, wanted - balanceOf(state, account)), '内部周转借款', detail)
  if (amount) {
    debt[account] = money((debt[account] ?? 0) + amount)
    if (company) company.firstDebtDay ??= Math.floor(state.time / DAY_MINUTES)
  }
  if (!guarantee || balanceOf(state, account) >= wanted) return
  const approved = Math.min(guaranteeCapacity(state, account), wanted - balanceOf(state, account))
  const funded = transfer(state, treasury, account, approved, '保供周转借款', detail)
  if (funded) {
    const balances = (book.guarantees ??= {})
    balances[account] = money((balances[account] ?? 0) + funded)
    const day = continuityActivity(state)
    day.lent = money(day.lent + funded)
    if (company) company.firstDebtDay ??= Math.floor(state.time / DAY_MINUTES)
  }
}

function availableSettlementCredit(state, account) {
  if (typeof account !== 'string' || account === treasury) return 0
  const book = ledger(state)
  const company = book.enterprises?.[enterpriseSite(account)]
  if (company && company.status !== 'operating') return 0
  const limit = company ? 42 : workingCapitalPolicy.mutualLimit
  return Math.min(balanceOf(state, lender), Math.max(0, limit - (book.debt[account] ?? 0)))
}

function continuityActivity(state, create = true) {
  const book = ledger(state)
  const day = Math.floor(state.time / DAY_MINUTES)
  if (book.continuityDay?.day === day) return book.continuityDay
  if (create) return book.continuityDay = { day, lent: 0, purchased: 0 }
  return null
}

function guaranteeCapacity(state, account) {
  const company = ledger(state).enterprises?.[enterpriseSite(account)]
  if (!guaranteeSectors.has(account) && !company) return 0
  if (company?.status === 'exited') return 0
  const used = continuityActivity(state, false)?.lent ?? 0
  return Math.max(0, Math.min(balanceOf(state, treasury) - continuityReserve, workingCapitalPolicy.dailyGuarantee - used,
    (company ? 55 : workingCapitalPolicy.guaranteeLimit) - (ledger(state).guarantees?.[account] ?? 0)))
}

export function essentialPurchaseCapacity(state, from, to, item, requested) {
  const unit = wholesalePrice(state, item, from) * (1 + freightRate(item, cargoAccount(state, from, item), treasury))
  const spent = continuityActivity(state, false)?.purchased ?? 0
  const available = Math.max(0, Math.min(balanceOf(state, treasury) - continuityReserve,
    workingCapitalPolicy.dailyEssentialProcurement - spent))
  return Math.min(requested, available / unit)
}

function repaySettlementCredit(state, account, receipts, detail = {}) {
  const book = ledger(state)
  const debt = book.debt[account] ?? 0
  const returned = transfer(state, account, lender, Math.min(debt, receipts), '随到货结款归还借款', detail)
  if (returned) book.debt[account] = money(debt - returned)
  const guaranteed = book.guarantees?.[account] ?? 0
  const repaid = transfer(state, account, treasury, Math.min(guaranteed, receipts - returned), '归还保供周转借款', detail, 'refunds')
  if (repaid) book.guarantees[account] = money(guaranteed - repaid)
  const company = book.enterprises?.[enterpriseSite(account)]
  if (company && !book.debt[account] && !book.guarantees[account]) company.firstDebtDay = null
}

export function bookHarborCargo(state, manifest, units, worker, price) {
  const operator = operatingAccount(harborId)
  const incoming = manifest.direction === 'import'
  const cost = money(units * price)
  const duty = incoming ? money(cost * importDuty) : 0
  if (!cost || balanceOf(state, incoming ? operator : outsideAccount) < cost + duty - 0.00001) return null
  const detail = { place: harborId, item: manifest.item, units, manifestId: manifest.id, residentId: worker.id, driver: worker.name }
  const paid = incoming ? transfer(state, operator, outsideAccount, cost, '港口进口付款', detail)
    : transfer(state, outsideAccount, operator, cost, '港口出口回款', detail)
  const tax = duty ? transfer(state, operator, treasury, duty, '港口关税', detail, 'fees') : 0
  return paid ? { paid, tax } : null
}

function coveredPayroll(state, place) {
  const sector = operatingAccount(place)
  return !places[place]?.privateLot && (['food', 'industry', 'materials', 'freight'].includes(sector) || sector === 'shops' && places[place]?.service === 'market')
    && state.urban.budget > continuityReserve
}

export function hiringFunds(state, place, reserved = 0) {
  const company = ledger(state).enterprises?.[place]
  if (company?.status === 'exited' || company?.status === 'workout' && !coveredPayroll(state, place)) return false
  const sector = operatingAccount(place, state)
  return balanceOf(state, sector) + (coveredPayroll(state, place) ? Math.min(8, state.urban.budget - continuityReserve) : 0) >= 0.65 + reserved * 0.65
}

export function householdAllowance(state, sponsor, resident, amount) {
  return transfer(state, sponsor, resident, Math.min(amount, Math.max(0, sponsor.career.savings - 4)),
    '家庭生活支持', { residentId: resident.id, place: resident.home })
}

export const familyFundAvailable = state => Math.max(0, state.urban.budget - continuityReserve - 400)

export function payFamilySupport(state, guardian, amount, kind, dependent = guardian, service = guardian.home) {
  const paid = transfer(state, treasury, guardian, Math.min(familyFundAvailable(state), amount),
    kind, { place: service, home: guardian.home, residentId: guardian.id, recipientId: dependent.id })
  if (paid) guardian.career.lastFamilySupport = { time: state.time, dependent: dependent.name, kind, place: service, paid }
  return paid
}

export function payReserveRepair(state, person, incident, minutes) {
  return transfer(state, treasury, person, minutes * 0.0035, '应急后备班次报酬',
    { residentId: person.id, place: incident.place, incidentId: incident.id, minutes }, 'emergency')
}

export function civilSettlement(state, from, to, amount, kind, caseId) {
  return transfer(state, from, to, amount, kind, { caseId, residentId: from.id })
}

function personWageClaims(state, person) {
  const book = ledger(state)
  const claims = (book.wageClaims ??= {})
  if (!claims[person.id] && book.wagesDue[person.id]) {
    const place = person.career.lastPay?.place ?? person.work ?? 'unattributed'
    claims[person.id] = { [place]: { amount: book.wagesDue[person.id], business: person.kind === 'owner' } }
  }
  return claims[person.id] ?? {}
}

function setWageClaims(state, person, claims) {
  const book = ledger(state)
  const total = money(Object.values(claims).reduce((sum, claim) => sum + claim.amount, 0))
  if (total) {
    book.wageClaims[person.id] = claims
    book.wagesDue[person.id] = total
  } else {
    delete book.wageClaims[person.id]
    delete book.wagesDue[person.id]
  }
}

function settleWage(state, person, place, business, owed, earned, minutes = 0) {
  const category = business ? 'business' : 'wages'
  const sector = operatingAccount(place, state)
  const book = ledger(state)
  if (places[place]?.privateLot && book.enterprises?.[place] && owed > balanceOf(state, sector)) {
    const ownerId = state.urban.assets[place].ownerId
    const owner = ownerId && state.residents.find(resident => resident.id === ownerId)
    if (owner) transfer(state, owner, sector, Math.min(owed - balanceOf(state, sector), Math.max(0, owner.career.savings - 18)),
      '经营者补足应付工资', { place, residentId: person.id })
  }
  if (earned > 0 && coveredPayroll(state, place) && owed > balanceOf(state, sector)) {
    const covered = Math.min(owed - balanceOf(state, sector), earned, state.urban.budget - continuityReserve)
    transfer(state, treasury, sector, covered, '保供岗位工资垫付', { place, residentId: person.id })
  }
  if (earned > 0) borrowForSettlement(state, sector, owed)
  const gross = money(Math.min(owed, balanceOf(state, sector)))
  if (!gross) return { due: owed }
  const tax = money(gross * taxRates[category])
  const net = money(gross - tax)
  moveBalance(state, sector, -gross, 'services')
  moveBalance(state, person, net)
  moveBalance(state, treasury, tax, category)
  rowFor(state).payers++
  recordMove(state, earned > 0 ? business ? '经营收入与税款' : '工资与代扣税' : '补发原单位工资', sector, person, net,
    { place, residentId: person.id, gross, tax, minutes })
  if (tax > 0) {
    const total = book.totals['代扣税款'] ??= { count: 0, amount: 0 }
    total.amount = money(total.amount + tax)
    total.count++
  }
  return { time: state.time, gross, net, tax, place, minutes, due: money(owed - gross), employer: holderLabel(sector) }
}

export function payTaxedIncome(state, person) {
  const place = person.work
  const business = person.kind === 'owner'
  const sales = ledger(state).saleDay[place] ?? 0
  const earned = money(Math.min(390, person.workAttendance) * (0.00125 + person.career.level * 0.00012) + (business ? sales * 0.065 : 0))
  const claims = personWageClaims(state, person)
  const paid = settleWage(state, person, place, business, money(earned + (claims[place]?.amount ?? 0)), earned, person.workAttendance)
  if (paid.due) claims[place] = { amount: paid.due, business }
  else delete claims[place]
  setWageClaims(state, person, claims)
  if (paid.gross) person.career.lastPay = { ...paid, due: ledger(state).wagesDue[person.id] ?? 0 }
}

export function preserveWageClaims(state, person) {
  personWageClaims(state, person)
}

export function settleFormerWages(state, person) {
  if (!ledger(state).wagesDue[person.id]) return
  const claims = personWageClaims(state, person)
  for (const [place, claim] of Object.entries(claims)) {
    if (place === person.work || !places[place]) continue
    const { due } = settleWage(state, person, place, claim.business, claim.amount, 0)
    if (due) claim.amount = due
    else delete claims[place]
  }
  setWageClaims(state, person, claims)
}

export function spendTownFunds(state, account, requested, recipient = 'materials', detail = {}) {
  return transfer(state, treasury, recipient, requested, account === 'projects' ? '工程拨款' : '公共采购支出', detail, account)
}

export function householdPurchase(state, person, place, price, item, units, recipientId = person.id) {
  const kind = item === '公交车票' ? '乘车付费' : '居民购买'
  const amount = transfer(state, person, operatingAccount(place, state), price, kind, { place, item, units, residentId: person.id, recipientId })
  const book = ledger(state)
  book.saleDay[place] = money((book.saleDay[place] ?? 0) + amount)
  return amount
}

export function recordConsignment(state, from, to, item, units, driver) {
  const kind = item === 'food' ? '食品代销签收' : item === 'essentials' ? '日用品代销签收' : '民生商品代销签收'
  recordMove(state, kind, cargoAccount(state, from, item), cargoAccount(state, to, item), 0,
    { place: to, origin: from, units, item, residentId: driver.id, driver: driver.name })
}

export function settleConsignment(state, person, place, origin, item, gross, units) {
  if (gross <= 0) return
  const seller = cargoAccount(state, place, item)
  const supplier = cargoAccount(state, origin, item)
  const detail = { place, origin, item, units, residentId: person.id }
  const paid = transfer(state, seller, supplier, gross * (item === 'food' ? 0.74 : 0.78), item === 'food' ? '食品代销回款' : '日用品代销回款', detail)
  const freight = transfer(state, seller, 'freight', gross * (item === 'food' ? 0.12 : 0.06), item === 'food' ? '冷链配送分账' : '日用品配送分账', detail)
  repaySettlementCredit(state, supplier, paid * 0.07, detail)
  repaySettlementCredit(state, 'freight', freight * 0.07, detail)
}

export function wholesaleCapacity(state, from, to, item, requested, customer, quoteOnly = false, guarantee = false) {
  const buyer = customer ?? cargoAccount(state, to, item)
  const source = cargoAccount(state, from, item)
  const price = wholesalePrice(state, item, from)
  const unit = (buyer === source ? 0 : price) + (buyer === 'freight' ? 0 : price * freightRate(item, source, buyer))
  if (!unit) return requested
  if (buyer === 'mobility' && item === 'vehicles') {
    return Math.min(requested, Math.max(0, balanceOf(state, buyer) - vehicleOrderingReserve) / unit)
  }
  if (!quoteOnly && typeof buyer === 'string') {
    borrowForSettlement(state, buyer, requested * unit, guarantee, { place: to, origin: from, item, units: requested })
  }
  const extra = quoteOnly ? availableSettlementCredit(state, buyer) + (guarantee ? guaranteeCapacity(state, buyer) : 0) : 0
  const funds = balanceOf(state, buyer) + extra
  return Math.min(requested, funds / unit)
}

export function settleWholesale(state, from, to, item, units, driver, customer) {
  const buyer = customer ?? cargoAccount(state, to, item)
  const source = cargoAccount(state, from, item)
  const meta = { place: to, origin: from, item, units, residentId: driver?.id, driver: driver?.name, projectId: customer?.id }
  const goods = units * wholesalePrice(state, item, from)
  let received = 0
  if (source === buyer) recordMove(state, '合作社内部划拨', buyer, source, 0, meta)
  else {
    received = transfer(state, buyer, source, goods, customer === treasury ? '保供物料采购' : '到货结算', meta)
  }
  const freight = transfer(state, buyer, 'freight', goods * freightRate(item, source, buyer), '配送费', meta)
  if (customer === treasury) {
    const day = continuityActivity(state)
    day.purchased = money(day.purchased + received + freight)
  }
  repaySettlementCredit(state, source, received * 0.09, meta)
  repaySettlementCredit(state, 'freight', freight * 0.07, meta)
  return freight
}

export function investInProject(state, owner, project, amount) {
  return transfer(state, owner, project, amount, '商铺投资', { place: project.place, projectId: project.id })
}

export function payProjectWork(state, project, person, minutes) {
  const settlement = project.laborSettlement ??= {}
  const accrued = settlement[person.id] ??= { amount: 0, minutes: 0 }
  accrued.amount += minutes * 0.0024
  accrued.minutes += minutes
  const payable = Math.floor(accrued.amount * 100 + 0.00001) / 100
  if (payable <= 0) return 0
  const paid = transfer(state, project, operatingAccount(person.work, state), payable, '工地劳务结算',
    { place: project.place, projectId: project.id, residentId: person.id, minutes: accrued.minutes })
  accrued.amount = Math.max(0, accrued.amount - paid)
  accrued.minutes = 0
  return paid
}

export function closeProjectFunds(state, project, owner) {
  return transfer(state, project, owner ?? treasury, project.escrow, '工程结余退回',
    { place: project.place, projectId: project.id }, 'refunds')
}

export function recordUtilityUse(state, place, kind, units) {
  if (units <= 0.000001) return
  const usage = ledger(state).usage[place] ??= { power: 0, water: 0 }
  usage[kind] += units
}

function settleCivicLevy(state, families) {
  const day = Math.floor(state.time / DAY_MINUTES)
  const monthlyBills = families.map(person => {
    const savings = person.career.savings
    const base = civicLevyBrackets.reduce((sum, band) => sum + Math.max(0, savings - band.above) * band.rate, 0)
    return { person, savings, base }
  }).filter(bill => bill.base >= 0.005)
  const taxBase = monthlyBills.reduce((sum, bill) => sum + bill.base, 0)
  const recorded = state.urban.finance.days.filter(row => row.day > day - 30 && row.day <= day)
  const operatingGap = recorded.reduce((total, row) =>
    total + row.services + row.emergency + row.projects - row.wages - row.business - row.fees - row.refunds + (row.civicLevy ?? 0), 0)
  const reserveGap = Math.max(0, continuityReserve * 2.8 - state.urban.budget)
  const monthNeed = Math.max(0, operatingGap) * 1.1 + reserveGap * 0.12
  const factor = recorded.length >= 20 && taxBase > 0 ? Math.max(1, Math.min(civicLevyCap, monthNeed / taxBase)) : 1
  const book = ledger(state)
  book.civicPolicy = { day, factor, operatingGap: money(operatingGap), reserveTarget: continuityReserve * 2.8 }
  for (const { person, savings, base } of monthlyBills) {
    const paid = transfer(state, person, treasury, base * factor, '公共服务调节费', { residentId: person.id, place: person.home, savings, factor })
    if (paid) {
      person.career.lastCivicLevy = { time: state.time, paid, savings }
      const row = rowFor(state)
      row.civicLevy = money((row.civicLevy ?? 0) + paid)
    }
  }
}

export function settleHouseholdServices(state) {
  const book = ledger(state)
  settleEstateWages(state, book.estateWages ?? {})
  const households = {}
  for (const resident of state.residents) {
    if (resident.age >= 18) (households[resident.home] ??= []).push(resident)
    const pension = resident.kind === 'retired' ? (resident.career.savings < 24 ? 0.185 : 0.125) : resident.career.savings < 1.2 ? 0.105 : 0
    if (pension && state.urban.budget > 45) transfer(state, treasury, resident, pension, '基本生活补助', { residentId: resident.id })
  }
  for (const [id, amounts] of Object.entries(book.usage)) {
    const charge = amounts.power * 0.078 + amounts.water * 0.055
    const residents = households[id]
    if (residents?.length) {
      for (const person of residents) {
        const paid = transfer(state, person, treasury, Math.max(0, Math.min(charge / residents.length + 0.041, person.career.savings - 0.45)),
          '居住与水电费', { place: id, residentId: person.id, water: amounts.water / residents.length, power: amounts.power / residents.length })
        if (paid) person.provisions.lastHomeBill = { time: state.time, place: id, paid, water: amounts.water / residents.length, power: amounts.power / residents.length }
      }
    } else if (places[id]?.service && charge > 0.005) {
      const account = operatingAccount(id, state)
      borrowForSettlement(state, account, charge)
      transfer(state, account, treasury, charge, '经营水电费', { place: id, ...amounts })
    }
  }
  book.usage = {}
  for (const account of new Set([...Object.keys(book.debt), ...Object.keys(book.guarantees ?? {})])) {
    repaySettlementCredit(state, account, Math.max(0, balanceOf(state, account) - 55) * 0.09)
  }
  if (Math.floor(state.time / DAY_MINUTES) % 30 === 0) {
    settleEnterprises(state)
    const families = Object.values(households).flat()
    for (const account of Object.keys(startingFunds).filter(id => id !== lender)) {
      const reserve = Math.max(275, startingFunds[account] * 0.64)
      const excess = Math.max(0, balanceOf(state, account) - reserve - (book.debt[account] ?? 0) - (book.guarantees?.[account] ?? 0))
      const members = state.residents.filter(person => person.career.lastPay && state.time - person.career.lastPay.time <= DAY_MINUTES * 42
        && operatingAccount(person.career.lastPay.place, state) === account)
      const share = money(Math.min(16, excess * 0.42 / Math.max(1, members.length)))
      if (share < 0.12) continue
      for (const person of members) {
        const tax = money(share * taxRates.business)
        transfer(state, account, treasury, tax, '合作社分红税', { place: person.career.lastPay.place, residentId: person.id }, 'business')
        const paid = transfer(state, account, person, money(share - tax), '合作社盈余分红', { place: person.career.lastPay.place, residentId: person.id, tax })
        person.career.lastDividend = { time: state.time, paid, tax, account: holderLabel(account) }
      }
    }
    settleCivicLevy(state, families)
    const recentCosts = state.urban.finance.days.reduce((sum, row) => sum + row.services + row.emergency, 0)
    const available = Math.max(0, state.urban.budget - Math.max(1100, recentCosts * 1.65))
    const operatingSurplus = Math.max(0, state.urban.budget - (state.urban.finance.days.at(-1)?.opening ?? state.urban.budget))
    const share = money(Math.min(2.8, Math.min(available * 0.30, operatingSurplus * 0.39) / Math.max(1, families.length)))
    if (share > 0) for (const person of families) {
      const support = person.career.savings < 25 ? share : share * 0.63
      transfer(state, treasury, person, support, '结余返还居民', { residentId: person.id, place: person.home })
    }
  }
}

export function clearDailySales(state) {
  ledger(state).saleDay = {}
}

export function openEnterprise(state, place, owner) {
  const book = ledger(state)
  const companies = (book.enterprises ??= {})
  if (companies[place] && companies[place].status !== 'exited') return companies[place]
  const account = enterprisePrefix + place
  if (!companies[place] && Object.values(book.wageClaims ?? {}).some(claims => claims[place]?.amount > 0)) return null
  const sponsor = owner ?? operatingAccount(place)
  const funds = Math.min(46, Math.max(0, balanceOf(state, sponsor) - (owner ? 9 : 340)))
  if (funds < 12) return null
  const prior = companies[place]
  if (prior && (book.debt[account] || book.guarantees[account])) return null
  const company = { account, status: 'operating', opened: Math.floor(state.time / DAY_MINUTES), firstDebtDay: null,
    bookValue: Math.round(places[place].width * places[place].depth * 0.8), depreciation: 0, inflow: 0, outflow: 0, arrearsPeriods: 0, reviews: [] }
  companies[place] = company
  transfer(state, sponsor, account, funds, '企业实缴资本', { place, residentId: owner?.id })
  return company
}

function enterpriseDividend(state, place, company) {
  const previous = company.reviews[0]
  if (!previous || company.status !== 'operating') return 0
  const { account } = company
  const book = ledger(state)
  const debt = (book.debt[account] ?? 0) + (book.guarantees[account] ?? 0)
  const reserve = Math.max(48, (company.outflow - (previous.outflow ?? 0)) * 1.28) + debt
  const distribution = money(Math.max(0, balanceOf(state, account) - reserve) * 0.62)
  if (distribution < 1) return 0
  const owner = state.residents.find(person => person.id === state.urban.assets[place].ownerId)
  const memberCoop = owner ?? operatingAccount(place)
  const workers = state.residents.filter(person => person.career.lastPay?.place === place && state.time - person.career.lastPay.time <= 33 * DAY_MINUTES)
  const tax = transfer(state, account, treasury, distribution * taxRates.business, '企业盈余分红税', { place }, 'business')
  const net = distribution - tax
  const pool = workers.length ? net * 0.60 : net
  let distributed = transfer(state, account, memberCoop, pool, '股东取得经营盈余', { place, residentId: owner?.id })
  const share = money((net - pool) / Math.max(1, workers.length))
  for (const person of workers) {
    const paid = transfer(state, account, person, share, '职工按实际出工分享企业盈余', { place, residentId: person.id })
    if (paid) person.career.lastDividend = { time: state.time, paid, tax: 0, account: places[place].name }
    distributed += paid
  }
  return money(distributed)
}

function settleEnterprises(state) {
  const book = ledger(state)
  const day = Math.floor(state.time / DAY_MINUTES)
  for (const place of charteredPlants) {
    if (!book.enterprises?.[place] && state.urban.assets[place].active) openEnterprise(state, place)
  }
  for (const [place, company] of Object.entries(book.enterprises ?? {})) {
    if (company.status === 'exited' || company.reviews[0]?.day === day) continue
    const { account } = company
    const principal = (book.debt[account] ?? 0) + (book.guarantees[account] ?? 0)
    const due = company.firstDebtDay != null && day - company.firstDebtDay >= 120
    const paid = Math.max(0, balanceOf(state, account) - 18) * 0.23
    if (principal > 0 && paid > 0) repaySettlementCredit(state, account, paid, { place })
    company.arrearsPeriods = due && principal >= 8 && balanceOf(state, account) < 7 ? company.arrearsPeriods + 1 : 0
    const depreciation = money(company.bookValue * 0.006)
    company.bookValue = money(company.bookValue - depreciation)
    company.depreciation = money(company.depreciation + depreciation)
    if (company.arrearsPeriods >= 2) company.status = 'workout'
    else if (company.status === 'workout' && balanceOf(state, account) >= 24) company.status = 'operating'
    if (company.arrearsPeriods >= 4 && places[place].privateLot) {
      company.status = 'exited'
      state.urban.assets[place].active = false
      state.urban.revision++
      repaySettlementCredit(state, account, balanceOf(state, account), { place })
      recordMove(state, '企业退出并保留债权', account, lender, 0, { place })
    }
    const dividends = enterpriseDividend(state, place, company)
    company.reviews.unshift({ day, balance: balanceOf(state, account), principal, depreciation, dividends,
      inflow: company.inflow, outflow: company.outflow, status: company.status })
    if (company.reviews.length > 12) company.reviews.pop()
  }
}

function settleEstateWages(state, claims) {
  if (!Object.keys(claims).length) return
  const living = new Map(state.residents.map(person => [person.id, person]))
  for (const [id, claim] of Object.entries(claims)) {
    if (!places[claim.place]) continue
    const heir = living.get(claim.heirId)
    const employer = operatingAccount(claim.place, state)
    if (heir) {
      claim.amount = settleWage(state, heir, claim.place, claim.business, claim.amount, 0).due
    } else if (employer !== treasury) {
      const amount = transfer(state, employer, treasury, claim.amount, '无继承人工资遗产结清', { place: claim.place })
      claim.amount = money(claim.amount - amount)
    } else {
      recordMove(state, '无继承人市政工资债权抵销', treasury, treasury, 0, { place: claim.place, settled: claim.amount })
      claim.amount = 0
    }
    if (!claim.amount) delete claims[id]
  }
}

export function transferEstate(state, resident, heir) {
  const book = ledger(state)
  const claims = (book.estateWages ??= {})
  const inherited = Object.entries(claims).filter(([, claim]) => claim.heirId === resident.id)
  const pending = Object.entries(personWageClaims(state, resident)).map(([place, claim]) => ({ ...claim, place }))
  for (const [id] of inherited) delete claims[id]
  for (const { place, business, amount } of [...pending, ...inherited.map(([, claim]) => claim)]) {
    const heirId = heir?.id ?? null
    const id = `${heirId ?? treasury}/${place}/${business ? 'business' : 'wages'}`
    const claim = (claims[id] ??= { heirId, place, business, amount: 0 })
    claim.amount = money(claim.amount + amount)
    recordMove(state, '工资债权随遗产结转', resident, heir ?? treasury, 0, { residentId: resident.id, place, due: amount })
  }
  transfer(state, resident, heir ?? treasury, resident.career.savings, '遗产结转', { residentId: resident.id })
  setWageClaims(state, resident, {})
}

export function circulationTotal(state) {
  return money(state.urban.budget + Object.values(ledger(state).accounts).reduce((sum, n) => sum + n, 0)
    + state.residents.reduce((sum, person) => sum + person.career.savings, 0)
    + state.urban.projects.reduce((sum, item) => sum + (item.escrow ?? 0), 0))
}

export function treasuryReport(state) {
  const today = Math.floor(state.time / DAY_MINUTES)
  const days = state.urban.finance.days.filter(row => row.day > today - 30)
  const recent = Object.fromEntries(treasuryKeys.map(key => [key, 0]))
  for (const row of days) {
    for (const key of treasuryKeys) recent[key] += row[key] ?? 0
  }
  recent.civicLevy = money(days.reduce((sum, row) => sum + (row.civicLevy ?? 0), 0))
  const book = ledger(state)
  const enterprises = Object.entries(book.enterprises ?? {}).map(([place, company]) => ({ place, ...company,
    cash: balanceOf(state, company.account), principal: (book.debt[company.account] ?? 0) + (book.guarantees[company.account] ?? 0) }))
  return { days, recent, balance: state.urban.budget, today: days.find(row => row.day === today), ledger: book, enterprises,
    total: circulationTotal(state), accountNames: { ...accountNames, ...Object.fromEntries(enterprises.map(row => [row.account, places[row.place].name])) } }
}
