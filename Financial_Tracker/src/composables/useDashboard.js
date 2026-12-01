import { ref, computed, reactive, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { API_URL } from '../config.js'

export function useDashboard() {

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const today = new Date()
today.setHours(0, 0, 0, 0)

const toISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const daysAgoISO = (n) => {
  const d = new Date(today)
  d.setDate(d.getDate() - n)
  return toISO(d)
}
const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
const lastMonthDay = (day) =>
  toISO(new Date(lastMonthStart.getFullYear(), lastMonthStart.getMonth(), day))

// Pay cycle: paid every 28 days. Set LAST_PAYDAY to any real past payday
// (month is 0-indexed, so 10 = November).
const PAY_CYCLE_DAYS = 28
const LAST_PAYDAY = new Date(2026, 10, 26)
const DAY_MS = 86400000
const daysSinceLastPayday = Math.round((today - LAST_PAYDAY) / DAY_MS)
const daysToNextPayday =
  PAY_CYCLE_DAYS - (((daysSinceLastPayday % PAY_CYCLE_DAYS) + PAY_CYCLE_DAYS) % PAY_CYCLE_DAYS)
const nextPayday = new Date(today)
nextPayday.setDate(nextPayday.getDate() + daysToNextPayday)
const nextPaydayLabel = `${nextPayday.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} (${
  daysToNextPayday === 1 ? 'tomorrow' : `in ${daysToNextPayday} days`
})`
// Number of paydays that land between today and the goal date
// A payday on the goal date itself doesn't count (too late to use it).
const paydaysUntil = (daysLeft) =>
  daysLeft > daysToNextPayday
    ? Math.floor((daysLeft - daysToNextPayday - 1) / PAY_CYCLE_DAYS) + 1
    : 0

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
const tab = ref('overview') // 'overview' | 'spending' | 'invest' | 'savings'

// ---------------------------------------------------------------------------
// Data loaded from the Express API
// ---------------------------------------------------------------------------
// The logged-in user. Login stores the user and a signed token in sessionStorage.
// The server reads the user from the token (not from this id), so changing the
// number here can't show anyone else's data.
const router = useRouter()
const storedUser = (() => {
  try { return JSON.parse(sessionStorage.getItem('user') || 'null') } catch { return null }
})()
const userId = storedUser?.id

const authHeaders = () => {
  const token = sessionStorage.getItem('token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function endSession() {
  sessionStorage.removeItem('user')
  sessionStorage.removeItem('token')
  router.replace('/')
}
if (!sessionStorage.getItem('token')) endSession()

const income = ref(0)
const subscriptions = ref([])
const outgoings = ref([])
const goals = ref([])
const categories = ref([])
const transactions = ref([])
const loading = ref(true)
const loadError = ref('')

const categoryIcons = {
  food: '🍔', 'food & drink': '🍔', groceries: '🛒', travel: '🚆', transport: '🚆',
  shopping: '🛍️', fun: '🎬', entertainment: '🎬', bills: '🧾', other: '📦',
}

const dbDateToISO = (value) => {
  if (!value) return ''
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  }
  return String(value).slice(0, 10)
}

const categoryId = (value) => String(value ?? 'other').trim().toLowerCase()

async function loadOverviewData({ silent = false } = {}) {
  if (!silent) loading.value = true
  loadError.value = ''

  try {
    const response = await fetch(`${API_URL}/api/overview?userId=${userId}`, { headers: authHeaders() })
    if (response.status === 401 || response.status === 403) { endSession(); return }
    if (!response.ok) throw new Error(`Could not load dashboard data (HTTP ${response.status}).`)

    const result = await response.json()
    const data = result.overview
    if (!data) throw new Error('The server response did not contain overview data.')

    income.value = (data.income ?? []).reduce(
      (total, item) => total + Number(item.income || 0), 0
    )

    subscriptions.value = (data.subscriptions ?? []).map((item) => {
      const cost = Number(item.sub_cost || 0)
      let monthlyAmount = cost
      if (item.sub_frequency === 'weekly') monthlyAmount = cost * 52 / 12
      else if (item.sub_frequency === 'yearly') monthlyAmount = cost / 12

      return {
        id: item.id,
        name: item.sub_name,
        amount: monthlyAmount,
        rawCost: cost,
        frequency: item.sub_frequency || 'monthly',
        renewalDate: dbDateToISO(item.renewal_date),
        type: item.sub_type || 'Other',
        day: dbDateToISO(item.renewal_date)
          ? Number(dbDateToISO(item.renewal_date).slice(8, 10))
          : '',
      }
    })

    outgoings.value = (data.outgoings ?? []).map((item) => {
      const cost = Number(item.cost || 0)
      return {
        id: item.id,
        name: item.outgoing_name,
        amount: item.frequency === 'yearly' ? cost / 12 : cost,
        rawCost: cost,
        frequency: item.frequency || 'monthly',
        renewalDate: dbDateToISO(item.renewal_date),
      }
    })

    goals.value = (data.goals ?? []).map((goal) => ({
      id: goal.id,
      name: goal.goal_name,
      icon: '🎯',
      date: dbDateToISO(goal.goal_date),
      targetAmount: Number(goal.amount || 0),
      initialSaved: Number(goal.amount_saved || 0),
      open: false,
      showItemForm: false,
      draft: { label: '', cost: '' },
      saveDraft: '',
      contributions: [],
      items: (data.goalProgress ?? [])
        .filter((item) => Number(item.goalid) === Number(goal.id))
        .map((item) => ({
          id: item.id,
          label: item.goal_item,
          cost: Number(item.item_cost || 0),
          done: Boolean(Number(item.item_purchased)),
          link: item.link,
        })),
    }))

    // Use the budget for the month currently displayed. If there is no exact
    // match, use the most recent budget row for that category.
    const spendingGoalRows = data.spendingGoals ?? []
    const wantedMonth = monthKeyOf(viewMonth.value)
    const budgetsByCategory = new Map()
    for (const row of spendingGoalRows) {
      const key = categoryId(row.category)
      const rowMonth = dbDateToISO(row.budget_month).slice(0, 7)
      const existing = budgetsByCategory.get(key)
      if (!existing || rowMonth === wantedMonth ||
          (existing.month !== wantedMonth && rowMonth > existing.month)) {
        budgetsByCategory.set(key, { month: rowMonth, budget: Number(row.budget || 0), name: row.category })
      }
    }

    // Include transaction categories too, even if a budget has not been set.
    for (const row of (data.spendingTransactions ?? [])) {
      const key = categoryId(row.category)
      if (!budgetsByCategory.has(key)) {
        budgetsByCategory.set(key, { month: '', budget: 0, name: row.category })
      }
    }

    categories.value = Array.from(budgetsByCategory.entries()).map(([id, item]) => ({
      id,
      name: item.name,
      icon: categoryIcons[id] || '📦',
      budget: item.budget,
    }))

    transactions.value = (data.spendingTransactions ?? []).map((item) => ({
      id: item.id,
      description: item.name,
      amount: Number(item.spent || 0),
      category: categoryId(item.category),
      date: dbDateToISO(item.transaction_date),
    }))

    if (categories.value.length && !categories.value.some((category) => category.id === newTx.category)) {
      newTx.category = categories.value[0].id
    }
  } catch (error) {
    console.error('Dashboard loading error:', error)
    loadError.value = error.message || 'Something went wrong while loading the dashboard.'
  } finally {
    loading.value = false
  }
}

// ---------------------------------------------------------------------------
// Income, subscriptions and outgoing bills (persisted through the API)
// ---------------------------------------------------------------------------
const incomeEditing = ref(false)
const incomeDraft = ref('')
const savingChanges = ref(false)
const actionError = ref('')

const newSubscription = reactive({
  name: '', cost: '', renewalDate: toISO(new Date()), type: 'Entertainment', frequency: 'monthly',
})
const newOutgoing = reactive({
  name: '', cost: '', renewalDate: toISO(new Date()), frequency: 'monthly',
})

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}/api/overview${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) },
  })
  if (response.status === 401) {
    endSession()
    throw new Error('Your session has expired. Please log in again.')
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.message || `Request failed (HTTP ${response.status}).`)
  return payload
}


async function saveIncome() {
  const amount = Number(incomeDraft.value)

  if (!Number.isFinite(amount) || amount < 0) {
    actionError.value = 'Enter a valid income amount.'
    return
  }

  savingChanges.value = true
  actionError.value = ''

  try {
    await apiRequest(`/income?userId=${userId}`, {
      method: 'PUT',
      body: JSON.stringify({ income: amount }),
    })

    await loadOverviewData({ silent: true })
    incomeEditing.value = false
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}


async function createSubscription() {
  const cost = Number(newSubscription.cost)
  if (!newSubscription.name.trim() || !(cost > 0) || !newSubscription.renewalDate) {
    actionError.value = 'Enter a subscription name, positive cost and renewal date.'
    return
  }
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest('/subscriptions', {
      method: 'POST', body: JSON.stringify({
        userId, name: newSubscription.name.trim(), cost,
        renewalDate: newSubscription.renewalDate,
        type: newSubscription.type, frequency: newSubscription.frequency,
      }),
    })
    Object.assign(newSubscription, { name: '', cost: '', renewalDate: toISO(new Date()), type: 'Entertainment', frequency: 'monthly' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function deleteSubscription(id) {
  if (!window.confirm('Delete this subscription?')) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/subscriptions/${id}?userId=${userId}`, { method: 'DELETE' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function createOutgoing() {
  const cost = Number(newOutgoing.cost)
  if (!newOutgoing.name.trim() || !(cost > 0) || !newOutgoing.renewalDate) {
    actionError.value = 'Enter a bill name, positive cost and due date.'
    return
  }
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest('/outgoings', {
      method: 'POST', body: JSON.stringify({
        userId, name: newOutgoing.name.trim(), cost,
        renewalDate: newOutgoing.renewalDate, frequency: newOutgoing.frequency,
      }),
    })
    Object.assign(newOutgoing, { name: '', cost: '', renewalDate: toISO(new Date()), frequency: 'monthly' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function deleteOutgoing(id) {
  if (!window.confirm('Delete this outgoing bill?')) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/outgoings/${id}?userId=${userId}`, { method: 'DELETE' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

onMounted(loadOverviewData)

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------
const sum = (list) => list.reduce((total, item) => total + Number(item.amount), 0)

const totalSubscriptions = computed(() => sum(subscriptions.value))
const totalOutgoings = computed(() => sum(outgoings.value))
const available = computed(() => income.value - totalSubscriptions.value - totalOutgoings.value)
const leftover = computed(() => Math.max(0, available.value))

const pct = (part) =>
  income.value > 0 ? Math.min(100, Math.max(0, (part / income.value) * 100)) : 0

const subsPct = computed(() => pct(totalSubscriptions.value))
const outPct = computed(() => pct(totalOutgoings.value))
const goalsPct = computed(() => pct(monthlyGoalTotal.value))
const afterGoalsPct = computed(() => pct(Math.max(0, afterGoals.value)))
const availablePct = computed(() => pct(Math.max(0, afterGoals.value)))

// --------------------------------------------------S-------------------------
// Goals, checklists and savings
// ---------------------------------------------------------------------------
const upcomingGoals = computed(() =>
  goals.value
    .map((g) => {
      const itemTotal = g.items.reduce((t, i) => t + Number(i.cost), 0)
      const target = itemTotal > 0 ? itemTotal : Number(g.targetAmount || 0)
      const bought = g.items.filter((i) => i.done).reduce((t, i) => t + Number(i.cost), 0)
      const setAside = Number(g.initialSaved || 0) +
        g.contributions.reduce((t, c) => t + Number(c.amount), 0)
      const covered = Math.max(bought, setAside)
      const remaining = Math.max(0, target - covered)
      const due = new Date(g.date)
      const daysLeft = Math.ceil((due - today) / 86400000)
      const cyclesLeft = Math.max(1, paydaysUntil(daysLeft))
      const boughtPct = target > 0 ? Math.min(100, (bought / target) * 100) : 0
      const extraPct =
        target > 0 ? Math.min(100 - boughtPct, (Math.max(0, setAside - bought) / target) * 100) : 0
      return {
        goal: g,
        target,
        bought,
        setAside,
        covered,
        remaining,
        due,
        daysLeft,
        boughtPct,
        extraPct,
        progress: boughtPct + extraPct,
        perCycle: remaining / cyclesLeft,
      }
    })
    .filter((g) => g.daysLeft >= 0)
    .sort((a, b) => a.due - b.due)
)

const cycleGoalTotal = computed(() =>
  upcomingGoals.value.reduce((total, g) => total + g.perCycle, 0)
)
// 28-day cycles: 13 pays a year, so convert to a monthly figure for the
// hero bar and summary cards, which use monthly income and bills.
const monthlyGoalTotal = computed(() => (cycleGoalTotal.value * 13) / 12)
const afterGoals = computed(() => available.value - monthlyGoalTotal.value)

async function addItem(goal) {
  const cost = Number(goal.draft.cost)
  const label = goal.draft.label.trim()
  if (!label || !(cost > 0)) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/goals/${goal.id}/items`, {
      method: 'POST',
      body: JSON.stringify({ userId, label, cost }),
    })
    goal.draft.label = ''
    goal.draft.cost = ''
    goal.showItemForm = false
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function removeItem(goal, itemId) {
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/goals/${goal.id}/items/${itemId}?userId=${userId}`, { method: 'DELETE' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function setItemPurchased(goal, item, purchased) {
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/goals/${goal.id}/items/${item.id}/purchased?userId=${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ purchased }),
    })
    item.done = purchased
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
    await loadOverviewData({ silent: true })
  } finally {
    savingChanges.value = false
  }
}

async function addSavings(goal) {
  const amount = Number(goal.saveDraft)
  if (!(amount > 0)) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/goals/${goal.id}/savings`, {
      method: 'POST',
      body: JSON.stringify({ userId, amount }),
    })
    goal.saveDraft = ''
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

const newGoal = reactive({ name: '', date: '' })
const showNewGoalForm = ref(false)
async function addGoal() {
  if (!newGoal.name.trim() || !newGoal.date) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest('/goals', {
      method: 'POST',
      body: JSON.stringify({ userId, name: newGoal.name.trim(), date: newGoal.date }),
    })
    newGoal.name = ''
    newGoal.date = ''
    showNewGoalForm.value = false
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

async function deleteGoal(goal) {
  if (!window.confirm(`Delete the goal "${goal.name}" and all its checklist items?`)) return
  savingChanges.value = true
  actionError.value = ''
  try {
    await apiRequest(`/goals/${goal.id}?userId=${userId}`, { method: 'DELETE' })
    await loadOverviewData({ silent: true })
  } catch (error) {
    actionError.value = error.message
  } finally {
    savingChanges.value = false
  }
}

// ---------------------------------------------------------------------------
// Spending: transactions vs category budgets for a chosen month
// ---------------------------------------------------------------------------
const viewMonth = ref(new Date(lastMonthStart)) // starts on last month

const monthKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const monthKey = computed(() => monthKeyOf(viewMonth.value))
const lastMonthKey = monthKeyOf(lastMonthStart)
const isLastMonth = computed(() => monthKey.value === lastMonthKey)
const monthLabel = computed(() =>
  viewMonth.value.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
)
const monthStartISO = computed(() => `${monthKey.value}-01`)
const monthEndISO = computed(() =>
  toISO(new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth() + 1, 0))
)
const canGoNext = computed(
  () =>
    viewMonth.value.getFullYear() * 12 + viewMonth.value.getMonth() <
    today.getFullYear() * 12 + today.getMonth()
)

function shiftMonth(delta) {
  viewMonth.value = new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth() + delta, 1)
}

const monthTransactions = computed(() =>
  transactions.value
    .filter((t) => t.date.slice(0, 7) === monthKey.value)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
)

const categoryStats = computed(() =>
  categories.value.map((c) => {
    const spent = monthTransactions.value
      .filter((t) => t.category === c.id)
      .reduce((total, t) => total + Number(t.amount), 0)
    const budget = Number(c.budget) || 0
    const ratio = budget > 0 ? spent / budget : spent > 0 ? Infinity : 0
    const status = ratio > 1 ? 'over' : ratio >= 0.85 ? 'near' : 'ok'
    return {
      cat: c,
      spent,
      budget,
      diff: budget - spent,
      status,
      width: Math.min(100, ratio * 100),
    }
  })
)

const totalSpent = computed(() => categoryStats.value.reduce((t, s) => t + s.spent, 0))
const totalBudget = computed(() => categoryStats.value.reduce((t, s) => t + s.budget, 0))
const overCategories = computed(() => categoryStats.value.filter((s) => s.status === 'over'))
const overTotal = computed(() => overCategories.value.reduce((t, s) => t + (s.spent - s.budget), 0))
const totalWidth = computed(() =>
  totalBudget.value > 0 ? Math.min(100, (totalSpent.value / totalBudget.value) * 100) : 0
)

const categoryFilter = ref('all')
const shownTransactions = computed(() =>
  categoryFilter.value === 'all'
    ? monthTransactions.value
    : monthTransactions.value.filter((t) => t.category === categoryFilter.value)
)
const categoryById = (id) => categories.value.find((c) => c.id === id) || {
  id: 'other', name: 'Other', icon: '📦', budget: 0,
}

const newTx = reactive({
  description: '',
  amount: '',
  category: categories.value[0]?.id || 'other',
  date: monthStartISO.value,
})
watch(monthKey, () => {
  newTx.date = monthStartISO.value
})

function addTransaction() {
  const amount = Number(newTx.amount)
  if (!newTx.description.trim() || !(amount > 0) || !newTx.date) return
  const nextId = transactions.value.reduce((m, t) => Math.max(m, t.id), 0) + 1
  transactions.value.push({
    id: nextId,
    description: newTx.description.trim(),
    amount,
    category: newTx.category,
    date: newTx.date,
  })
  newTx.description = ''
  newTx.amount = ''
}

function removeTransaction(id) {
  transactions.value = transactions.value.filter((t) => t.id !== id)
}

// ---------------------------------------------------------------------------
// Invest the rest: how to split leftover money
// rate = assumed annual growth %, saved = counts towards projections
// ---------------------------------------------------------------------------
const buckets = ref([
  { id: 'emergency', name: 'Emergency fund', pct: 20, rate: 4, saved: true, color: '#0ea5e9',
    tip: 'Aim for 3-6 months of essentials in an easy-access account.' },
  { id: 'invest', name: 'Investments', pct: 20, rate: 7, saved: true, color: '#8b5cf6',
    tip: 'Stocks & shares ISA or low-cost index funds. Value can go down as well as up.' },
  { id: 'pension', name: 'Pension top-up', pct: 10, rate: 6, saved: true, color: '#f59e0b',
    tip: 'Long-term. Tax relief can boost what you put in.' },
  { id: 'goals', name: 'Goals fund', pct: 30, rate: 3, saved: true, color: '#22c55e',
    tip: 'Short-term pot for concerts, trips and other plans.' },
  { id: 'spend', name: 'Guilt-free spending', pct: 20, rate: 0, saved: false, color: '#94a3b8',
    tip: 'Money to enjoy. Not included in the projections.' },
])

const presets = {
  Cautious: { emergency: 40, invest: 10, pension: 10, goals: 30, spend: 10 },
  Balanced: { emergency: 20, invest: 20, pension: 10, goals: 30, spend: 20 },
  Growth: { emergency: 10, invest: 35, pension: 15, goals: 25, spend: 15 },
}
const activePreset = ref('Balanced')

function applyPreset(name) {
  activePreset.value = name
  buckets.value.forEach((b) => (b.pct = presets[name][b.id]))
}

const totalPct = computed(() => buckets.value.reduce((t, b) => t + Number(b.pct || 0), 0))
const monthlyFor = (b) => (leftover.value * Number(b.pct || 0)) / 100
const goalsFundMonthly = computed(() => {
  const goalsBucket = buckets.value.find((b) => b.id === 'goals')
  return goalsBucket ? monthlyFor(goalsBucket) : 0
})

// Monthly compounding, contributions at the end of each month
function futureValue(monthly, annualRate, months) {
  const r = annualRate / 100 / 12
  if (r === 0) return monthly * months
  return monthly * ((Math.pow(1 + r, months) - 1) / r)
}

const savedBuckets = computed(() => buckets.value.filter((b) => b.saved))
const monthlySaved = computed(() => savedBuckets.value.reduce((t, b) => t + monthlyFor(b), 0))

const valueAt = (months) =>
  savedBuckets.value.reduce((t, b) => t + futureValue(monthlyFor(b), Number(b.rate || 0), months), 0)
const contributedAt = (months) => monthlySaved.value * months

const horizons = [
  { label: '6 months', months: 6 },
  { label: '1 year', months: 12 },
  { label: '5 years', months: 60 },
  { label: '10 years', months: 120 },
]
const selectedMonths = ref(60)

const horizonCards = computed(() =>
  horizons.map((h) => {
    const value = valueAt(h.months)
    const contributed = contributedAt(h.months)
    return { ...h, value, contributed, growth: value - contributed }
  })
)

const selectedLabel = computed(() => horizons.find((h) => h.months === selectedMonths.value)?.label)

const bucketBreakdown = computed(() =>
  savedBuckets.value.map((b) => ({
    ...b,
    monthly: monthlyFor(b),
    value: futureValue(monthlyFor(b), Number(b.rate || 0), selectedMonths.value),
  }))
)

// ---------------------------------------------------------------------------
// Chart (plain SVG, no libraries)
// ---------------------------------------------------------------------------
const W = 600
const H = 260
const pad = { l: 58, r: 16, t: 16, b: 32 }

const maxVal = computed(() => Math.max(1, valueAt(selectedMonths.value)))
const toX = (m) => pad.l + (m / selectedMonths.value) * (W - pad.l - pad.r)
const toY = (v) => pad.t + (1 - v / maxVal.value) * (H - pad.t - pad.b)

const series = computed(() => {
  const out = []
  for (let m = 0; m <= selectedMonths.value; m++) {
    out.push({ m, value: valueAt(m), contrib: contributedAt(m) })
  }
  return out
})

const valuePath = computed(() => 'M' + series.value.map((p) => `${toX(p.m)},${toY(p.value)}`).join(' L'))
const contribPath = computed(() => 'M' + series.value.map((p) => `${toX(p.m)},${toY(p.contrib)}`).join(' L'))
const areaPath = computed(
  () => `${valuePath.value} L${toX(selectedMonths.value)},${toY(0)} L${toX(0)},${toY(0)} Z`
)

const compact = new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1,
})
const yTicks = computed(() =>
  [0, 0.5, 1].map((f) => ({ y: toY(maxVal.value * f), label: compact.format(maxVal.value * f) }))
)
const axisLabel = (m) => {
  if (m === 0) return 'Now'
  if (m < 12) return `${m} mo`
  return `${+(m / 12).toFixed(1)} yr`
}
const xTicks = computed(() =>
  [0, 0.5, 1].map((f) => {
    const m = Math.round(selectedMonths.value * f)
    return { x: toX(m), label: axisLabel(m) }
  })
)

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
const money = (v) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(v)
const money0 = (v) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(v)
const formatDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const formatShort = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const daysLabel = (d) => {
  if (d === 0) return 'Today'
  if (d === 1) return '1 day left'
  if (d < 60) return `${d} days left`
  return `${Math.round(d / 30)} months left`
}
const statusLabel = (s) =>
  s.status === 'over'
    ? `Over by ${money(s.spent - s.budget)}`
    : s.status === 'near'
      ? 'Near limit'
      : `${money(s.diff)} left`

// ---------------------------------------------------------------------------
// Savings accounts (own API: /api/savings, tables savings_accounts and
// savings_transactions). Names are prefixed "savings" to avoid clashes above.
// ---------------------------------------------------------------------------
const SAVINGS_API = `${API_URL}/api/savings`

const savingsAccounts = ref([])
const savingsLoading = ref(true)
const savingsLoadError = ref('')
const savingsActionError = ref('')
const savingsBusy = ref(false)

const showSavingsForm = ref(false)
const newSavings = reactive({ name: '', rate: '', saved: '', goal: '' })
const savingsDrafts = reactive({}) // per-account add/remove amount, keyed by id
const savingsReasons = reactive({}) // per-account reason for the next change
const savingsHistoryOpen = reactive({}) // which accounts show their history
const savingsHistory = reactive({}) // account id -> list of transactions
const savingsHistoryLoading = reactive({})

async function savingsApi(path = '', options = {}) {
  const response = await fetch(`${SAVINGS_API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) },
  })
  if (response.status === 401) {
    endSession()
    throw new Error('Your session has expired. Please log in again.')
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.message || `Request failed (HTTP ${response.status}).`)
  return payload
}

async function loadSavings({ silent = false } = {}) {
  if (!silent) savingsLoading.value = true
  savingsLoadError.value = ''
  try {
    const result = await savingsApi(`?userId=${userId}`)
    savingsAccounts.value = (result.savings ?? []).map((row) => ({
      id: row.id,
      name: row.account_name,
      rate: Number(row.interest_rate || 0),
      saved: Number(row.saved || 0),
      goal: Number(row.saving_goal || 0),
    }))
  } catch (error) {
    console.error('Savings loading error:', error)
    savingsLoadError.value = error.message || 'Could not load your savings accounts.'
  } finally {
    savingsLoading.value = false
  }
}

onMounted(loadSavings)

// Runs a write, then refreshes the list. Keeps busy/error handling in one place.
async function runSavings(task) {
  savingsBusy.value = true
  savingsActionError.value = ''
  try {
    await task()
    await loadSavings({ silent: true })
    return true
  } catch (error) {
    savingsActionError.value = error.message
    return false
  } finally {
    savingsBusy.value = false
  }
}

async function createSavingsAccount() {
  const rate = Number(newSavings.rate || 0)
  const saved = Number(newSavings.saved || 0)
  const goal = Number(newSavings.goal || 0)

  if (!newSavings.name.trim()) {
    savingsActionError.value = 'Enter an account name, e.g. "Lloyds - General Saver".'
    return
  }
  if (![rate, saved, goal].every((n) => Number.isFinite(n) && n >= 0)) {
    savingsActionError.value = 'Interest rate, saved and goal must be zero or more.'
    return
  }

  const ok = await runSavings(() =>
    savingsApi('', {
      method: 'POST',
      body: JSON.stringify({ userId, name: newSavings.name.trim(), interestRate: rate, saved, goal }),
    })
  )
  if (ok) {
    Object.assign(newSavings, { name: '', rate: '', saved: '', goal: '' })
    showSavingsForm.value = false
  }
}

async function adjustSavingsBalance(account, direction) {
  const amount = Number(savingsDrafts[account.id])
  if (!(amount > 0)) {
    savingsActionError.value = 'Enter an amount greater than zero.'
    return
  }
  if (direction < 0 && amount > account.saved) {
    savingsActionError.value = `You can't remove more than the ${money(account.saved)} saved in ${account.name}.`
    return
  }
  const ok = await runSavings(() =>
    savingsApi(`/${account.id}/balance?userId=${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        delta: direction * amount,
        reason: String(savingsReasons[account.id] ?? '').trim(),
      }),
    })
  )
  if (ok) {
    savingsDrafts[account.id] = ''
    savingsReasons[account.id] = ''
    if (savingsHistoryOpen[account.id]) await loadSavingsHistory(account.id)
  }
}

async function deleteSavingsAccount(account) {
  if (!window.confirm(`Delete "${account.name}" and its history? This can't be undone.`)) return
  await runSavings(() => savingsApi(`/${account.id}?userId=${userId}`, { method: 'DELETE' }))
}

async function loadSavingsHistory(id) {
  savingsHistoryLoading[id] = true
  try {
    const result = await savingsApi(`/${id}/history?userId=${userId}`)
    savingsHistory[id] = (result.history ?? []).map((row) => ({
      id: row.id,
      amount: Number(row.amount || 0),
      reason: row.reason || '',
      date: row.created_at,
    }))
  } catch (error) {
    savingsActionError.value = error.message
  } finally {
    savingsHistoryLoading[id] = false
  }
}

async function toggleSavingsHistory(account) {
  savingsHistoryOpen[account.id] = !savingsHistoryOpen[account.id]
  if (savingsHistoryOpen[account.id]) await loadSavingsHistory(account.id)
}

// Totals
const totalSavingsSaved = computed(() => savingsAccounts.value.reduce((t, a) => t + a.saved, 0))
const totalSavingsGoal = computed(() => savingsAccounts.value.reduce((t, a) => t + a.goal, 0))
const savingsYearlyInterest = computed(() =>
  savingsAccounts.value.reduce((t, a) => t + (a.saved * a.rate) / 100, 0)
)

// Progress ring geometry
const RING_RADIUS = 52
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
const ringProgress = (a) => (a.goal > 0 ? Math.min(100, (a.saved / a.goal) * 100) : 0)
const ringOffset = (a) => RING_CIRCUMFERENCE * (1 - ringProgress(a) / 100)
const savingsComplete = (a) => a.goal > 0 && a.saved >= a.goal
const savingsRemaining = (a) => Math.max(0, a.goal - a.saved)

const rateLabel = (r) => `${+r.toFixed(2)}%`
const formatDateTime = (value) =>
  new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  return {
    today,
    toISO,
    daysAgoISO,
    lastMonthStart,
    lastMonthDay,
    PAY_CYCLE_DAYS,
    LAST_PAYDAY,
    DAY_MS,
    daysSinceLastPayday,
    daysToNextPayday,
    nextPayday,
    nextPaydayLabel,
    paydaysUntil,
    tab,
    router,
    storedUser,
    userId,
    authHeaders,
    endSession,
    income,
    subscriptions,
    outgoings,
    goals,
    categories,
    transactions,
    loading,
    loadError,
    categoryIcons,
    dbDateToISO,
    categoryId,
    loadOverviewData,
    incomeEditing,
    incomeDraft,
    savingChanges,
    actionError,
    newSubscription,
    newOutgoing,
    apiRequest,
    saveIncome,
    createSubscription,
    deleteSubscription,
    createOutgoing,
    deleteOutgoing,
    sum,
    totalSubscriptions,
    totalOutgoings,
    available,
    leftover,
    pct,
    subsPct,
    outPct,
    goalsPct,
    afterGoalsPct,
    availablePct,
    upcomingGoals,
    cycleGoalTotal,
    monthlyGoalTotal,
    afterGoals,
    addItem,
    removeItem,
    setItemPurchased,
    addSavings,
    newGoal,
    showNewGoalForm,
    addGoal,
    deleteGoal,
    viewMonth,
    monthKeyOf,
    monthKey,
    lastMonthKey,
    isLastMonth,
    monthLabel,
    monthStartISO,
    monthEndISO,
    canGoNext,
    shiftMonth,
    monthTransactions,
    categoryStats,
    totalSpent,
    totalBudget,
    overCategories,
    overTotal,
    totalWidth,
    categoryFilter,
    shownTransactions,
    categoryById,
    newTx,
    addTransaction,
    removeTransaction,
    buckets,
    presets,
    activePreset,
    applyPreset,
    totalPct,
    monthlyFor,
    goalsFundMonthly,
    futureValue,
    savedBuckets,
    monthlySaved,
    valueAt,
    contributedAt,
    horizons,
    selectedMonths,
    horizonCards,
    selectedLabel,
    bucketBreakdown,
    W,
    H,
    pad,
    maxVal,
    toX,
    toY,
    series,
    valuePath,
    contribPath,
    areaPath,
    compact,
    yTicks,
    axisLabel,
    xTicks,
    money,
    money0,
    formatDate,
    formatShort,
    daysLabel,
    statusLabel,
    SAVINGS_API,
    savingsAccounts,
    savingsLoading,
    savingsLoadError,
    savingsActionError,
    savingsBusy,
    showSavingsForm,
    newSavings,
    savingsDrafts,
    savingsReasons,
    savingsHistoryOpen,
    savingsHistory,
    savingsHistoryLoading,
    savingsApi,
    loadSavings,
    runSavings,
    createSavingsAccount,
    adjustSavingsBalance,
    deleteSavingsAccount,
    loadSavingsHistory,
    toggleSavingsHistory,
    totalSavingsSaved,
    totalSavingsGoal,
    savingsYearlyInterest,
    RING_RADIUS,
    RING_CIRCUMFERENCE,
    ringProgress,
    ringOffset,
    savingsComplete,
    savingsRemaining,
    rateLabel,
    formatDateTime
  }
}
