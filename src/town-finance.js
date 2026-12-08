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
const accountNames = { treasury: '镇库', food: '农食合作社', shops: '零售合作社', industry: '制造合作社', materials: '建材与工程合作社',
  freight: '货运合作社', mobility: '车辆服务合作社', credit: '流动资金互助金', [outsideAccount]: '外港结算账户' }
const startingFunds = { food: 1250, shops: 1550, industry: 1550, materials: 1150, freight: 1400, mobility: 850, credit: 900 }
const treasuryKeys = ['wages', 'business', 'fees', 'refunds', 'services', 'emergency', 'projects']
const salePrices = { ore: 0.23, stone: 0.19, timber: 0.24, steel: 0.47, concrete: 0.54, pipes: 0.68, fixtures: 0.94,
  essentials: 0.62, paper_recovery: 0.04, paper_pulp: 0.14, furniture: 2.48, toys: 2.05, flax: 0.31, wool: 0.44, yarn: 0.49, fabric: 0.71, clothing: 1.87,
  textiles: 0.09, reclaimed_fiber: 0.24, parts: 0.62, circuits: 0.70, vehicles: 53,
  medkits: 0.29, pharma_inputs: 0.30, medicines: 0.42, devices: 1.65, compost: 0.08, scrap: 0.10,
  crude_oil: 0.52, noble_concentrate: 0.86, polymer: 0.83, metal_precise: 1.13, precision_modules: 2.4, firmware: 1.61 }
const cargoAccount = (place, item) => item === 'food' && places[place]?.foodWarehouse ? 'food' : operatingAccount(place)
const wholesalePrice = (item, origin) => item === 'food' ? cargoAccount(origin, item) === 'food' ? 0.046 : 0.053 : salePrices[item] ?? 0.034
const freightRate = (item, source, buyer) => item === 'food' && source === buyer ? 0 : 0.16
const vehicleOrderingReserve = 95

export function createFinance() {
  return { days: [], ledger: { accounts: { ...startingFunds, [outsideAccount]: outsideOpening }, entries: [], receipts: {}, lastByKind: {}, totals: {}, usage: {}, debt: {},
    guarantees: {}, continuityDay: null, wagesDue: {}, wageClaims: {}, saleDay: {}, sequence: 0, opening: null } }
}

export function operatingAccount(id) {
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
  return typeof holder === 'string' ? accountNames[holder] : holder.name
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
  const debt = book.debt
  const available = availableSettlementCredit(state, account)
  const amount = transfer(state, lender, account, Math.min(available, wanted - balanceOf(state, account)), '内部周转借款', detail)
  if (amount) debt[account] = money((debt[account] ?? 0) + amount)
  if (!guarantee || balanceOf(state, account) >= wanted) return
  const approved = Math.min(guaranteeCapacity(state, account), wanted - balanceOf(state, account))
  const funded = transfer(state, treasury, account, approved, '保供周转借款', detail)
  if (funded) {
    const balances = (book.guarantees ??= {})
    balances[account] = money((balances[account] ?? 0) + funded)
    const day = continuityActivity(state)
    day.lent = money(day.lent + funded)
  }
}

function availableSettlementCredit(state, account) {
  if (typeof account !== 'string' || account === treasury) return 0
  return Math.min(balanceOf(state, lender), Math.max(0, workingCapitalPolicy.mutualLimit - (ledger(state).debt[account] ?? 0)))
}

function continuityActivity(state, create = true) {
  const book = ledger(state)
  const day = Math.floor(state.time / DAY_MINUTES)
  if (book.continuityDay?.day === day) return book.continuityDay
  if (create) return book.continuityDay = { day, lent: 0, purchased: 0 }
  return null
}

function guaranteeCapacity(state, account) {
  if (!guaranteeSectors.has(account)) return 0
  const used = continuityActivity(state, false)?.lent ?? 0
  return Math.max(0, Math.min(balanceOf(state, treasury) - continuityReserve, workingCapitalPolicy.dailyGuarantee - used,
    workingCapitalPolicy.guaranteeLimit - (ledger(state).guarantees?.[account] ?? 0)))
}

export function essentialPurchaseCapacity(state, from, to, item, requested) {
  const unit = wholesalePrice(item, from) * (1 + freightRate(item, cargoAccount(from, item), treasury))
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
  return (['food', 'industry', 'materials', 'freight'].includes(sector) || sector === 'shops' && places[place]?.service === 'market')
    && state.urban.budget > continuityReserve
}

export function hiringFunds(state, place, reserved = 0) {
  const sector = operatingAccount(place)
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
  const sector = operatingAccount(place)
  const book = ledger(state)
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
  const amount = transfer(state, person, operatingAccount(place), price, kind, { place, item, units, residentId: person.id, recipientId })
  const book = ledger(state)
  book.saleDay[place] = money((book.saleDay[place] ?? 0) + amount)
  return amount
}

export function recordConsignment(state, from, to, item, units, driver) {
  const kind = item === 'food' ? '食品代销签收' : item === 'essentials' ? '日用品代销签收' : '民生商品代销签收'
  recordMove(state, kind, cargoAccount(from, item), cargoAccount(to, item), 0,
    { place: to, origin: from, units, item, residentId: driver.id, driver: driver.name })
}

export function settleConsignment(state, person, place, origin, item, gross, units) {
  if (gross <= 0) return
  const seller = cargoAccount(place, item)
  const supplier = cargoAccount(origin, item)
  const detail = { place, origin, item, units, residentId: person.id }
  const paid = transfer(state, seller, supplier, gross * (item === 'food' ? 0.74 : 0.78), item === 'food' ? '食品代销回款' : '日用品代销回款', detail)
  const freight = transfer(state, seller, 'freight', gross * (item === 'food' ? 0.12 : 0.06), item === 'food' ? '冷链配送分账' : '日用品配送分账', detail)
  repaySettlementCredit(state, supplier, paid * 0.07, detail)
  repaySettlementCredit(state, 'freight', freight * 0.07, detail)
}

export function wholesaleCapacity(state, from, to, item, requested, customer, quoteOnly = false, guarantee = false) {
  const buyer = customer ?? cargoAccount(to, item)
  const source = cargoAccount(from, item)
  const price = wholesalePrice(item, from)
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
  const buyer = customer ?? cargoAccount(to, item)
  const source = cargoAccount(from, item)
  const meta = { place: to, origin: from, item, units, residentId: driver?.id, driver: driver?.name, projectId: customer?.id }
  const goods = units * wholesalePrice(item, from)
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
  const paid = transfer(state, project, operatingAccount(person.work), payable, '工地劳务结算',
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
      const account = operatingAccount(id)
      borrowForSettlement(state, account, charge)
      transfer(state, account, treasury, charge, '经营水电费', { place: id, ...amounts })
    }
  }
  book.usage = {}
  for (const account of new Set([...Object.keys(book.debt), ...Object.keys(book.guarantees ?? {})])) {
    repaySettlementCredit(state, account, Math.max(0, balanceOf(state, account) - 55) * 0.09)
  }
  if (Math.floor(state.time / DAY_MINUTES) % 30 === 0) {
    const families = Object.values(households).flat()
    for (const account of Object.keys(startingFunds).filter(id => id !== lender)) {
      const reserve = Math.max(275, startingFunds[account] * 0.64)
      const excess = Math.max(0, balanceOf(state, account) - reserve - (book.debt[account] ?? 0) - (book.guarantees?.[account] ?? 0))
      const members = state.residents.filter(person => person.career.lastPay && state.time - person.career.lastPay.time <= DAY_MINUTES * 42
        && operatingAccount(person.career.lastPay.place) === account)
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

export function transferEstate(state, resident, heir) {
  transfer(state, resident, heir ?? treasury, resident.career.savings, '遗产结转', { residentId: resident.id })
  delete ledger(state).wagesDue[resident.id]
  if (ledger(state).wageClaims) delete ledger(state).wageClaims[resident.id]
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
  return { days, recent, balance: state.urban.budget, today: days.find(row => row.day === today), ledger: ledger(state),
    total: circulationTotal(state), accountNames }
}
