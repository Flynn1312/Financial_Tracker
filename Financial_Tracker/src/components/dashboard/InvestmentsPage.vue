<script setup>
import { ref, reactive, computed, watch, inject, unref, onMounted, onBeforeUnmount } from 'vue'

// Pulls helpers (auth headers, SAVINGS_API base URL) from the dashboard if it provides them.
const dashboard = inject('financeDashboard', null)

// Where the investments API lives. Set VITE_INVESTMENTS_API in .env to override, e.g.
// VITE_INVESTMENTS_API=http://localhost:3000/api/investments
const API = (() => {
  const fromEnv = import.meta.env?.VITE_INVESTMENTS_API
  if (fromEnv) return fromEnv
  const savings = unref(dashboard?.SAVINGS_API)
  if (typeof savings === 'string' && /\/savings/.test(savings)) return savings.replace(/\/savings.*$/, '/investments')
  return 'http://localhost:3000/api/investments'
})()

function authHeaders() {
  const h = unref(dashboard?.authHeaders)
  const out = typeof h === 'function' ? h() : h
  return out && typeof out === 'object' ? out : {}
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders(),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try {
    data = await res.json()
  } catch {
    /* no body */
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

/* ------------------------------ formatting ------------------------------ */
function fmtMoney(v, cur, dp = 2) {
  if (v == null || Number.isNaN(Number(v)) || !cur) return '—'
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: cur,
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.max(2, dp),
  }).format(v)
}
const fmtPrice = (v, cur) => fmtMoney(v, cur, Math.abs(v) > 0 && Math.abs(v) < 1 ? 4 : 2)
const rounded = (v) => Math.round((Number(v) || 0) * 100) / 100
function fmtSigned(v, cur) {
  const r = rounded(v)
  const s = fmtMoney(Math.abs(r), cur)
  return r > 0 ? `+${s}` : r < 0 ? `−${s}` : s
}
function fmtPct(p) {
  const r = rounded(p)
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}%`
}
const tone = (v) => (rounded(v) > 0 ? 'up' : rounded(v) < 0 ? 'down' : '')
const fmtQty = (q) => Number(q).toLocaleString('en-GB', { maximumFractionDigits: 6 })
const fmtDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtDateTime = (ms) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const pad2 = (n) => String(n).padStart(2, '0')
// "14:32" for today, "Fri 21:30" for an earlier day
const fmtAsOf = (ms) => {
  const d = new Date(ms)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`
}
const fmtWhen = (ms) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fmtDay = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
const nowTime = () => {
  const d = new Date()
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/* -------------------------------- state --------------------------------- */
const stocks = ref([])
const portfolio = ref({ holdings: [], totals: [] })
const transactions = ref([])
const history = ref({ points: [], gain: 0, gainPct: 0, currency: null })
const range = ref('1d')
const activeCurrency = ref(null)

const loading = ref(true)
const loadError = ref('')
const refreshing = ref(false)
const historyLoading = ref(false)
const historyError = ref('')
const lastUpdated = ref(null)
const actionError = ref('')
const notice = ref('')
const busy = ref(false)

// market watch side panel (the ticker list lives in backend/investments/watchlist.js)
const watchItems = ref([])
const watchLoading = ref(false)
const watchError = ref('')
const watchUpdated = ref(null)

const RANGES = [
  { key: '1d', label: 'Today', word: 'today' },
  { key: '1w', label: 'Week', word: 'this week' },
  { key: '1m', label: 'Month', word: 'this month' },
]

let noticeTimer = null
function flash(message) {
  notice.value = message
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 4000)
}

/* ------------------------------- loading -------------------------------- */
async function loadStocks() {
  stocks.value = (await api('/stocks')).stocks
}
async function loadPortfolio() {
  portfolio.value = await api('/portfolio')
}
async function loadTransactions() {
  transactions.value = (await api('/transactions')).transactions
}

let historyRequest = 0
async function loadHistory(quiet = false) {
  const id = ++historyRequest
  if (!quiet) historyLoading.value = true
  try {
    const q = `/history?range=${range.value}` + (activeCurrency.value ? `&currency=${activeCurrency.value}` : '')
    const data = await api(q)
    if (id !== historyRequest) return
    history.value = data
    historyError.value = ''
  } catch (err) {
    if (id === historyRequest && !quiet) historyError.value = err.message
  } finally {
    if (id === historyRequest) historyLoading.value = false
  }
}

function ensureCurrency() {
  const list = portfolio.value.totals.map((t) => t.currency)
  if (!list.includes(activeCurrency.value)) {
    activeCurrency.value = list.includes('GBP') ? 'GBP' : list[0] || null
  }
}

async function loadAll() {
  loading.value = true
  loadError.value = ''
  try {
    await Promise.all([loadStocks(), loadPortfolio(), loadTransactions()])
    ensureCurrency()
    await loadHistory()
    lastUpdated.value = new Date()
  } catch (err) {
    loadError.value = err.message
  } finally {
    loading.value = false
  }
}

async function refresh({ manual = false } = {}) {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await Promise.all([loadStocks(), loadPortfolio()])
    ensureCurrency()
    if (manual || range.value === '1d') await loadHistory(!manual)
    lastUpdated.value = new Date()
  } catch (err) {
    if (manual) actionError.value = err.message
  } finally {
    refreshing.value = false
  }
}

async function afterChange() {
  await Promise.all([loadStocks(), loadPortfolio(), loadTransactions()])
  ensureCurrency()
  await loadHistory(true)
  lastUpdated.value = new Date()
}

function setRange(key) {
  if (range.value === key) return
  range.value = key
  hoverIndex.value = null
  loadHistory()
}
function setCurrency(cur) {
  if (activeCurrency.value === cur) return
  activeCurrency.value = cur
  hoverIndex.value = null
  loadHistory()
}

async function loadWatch() {
  if (watchLoading.value) return
  watchLoading.value = true
  try {
    watchItems.value = (await api('/watchlist')).items
    watchUpdated.value = new Date()
    watchError.value = ''
  } catch (err) {
    if (!watchItems.value.length) watchError.value = err.message
  } finally {
    watchLoading.value = false
  }
}

let timer = null
let watchTimer = null
onMounted(() => {
  loadAll()
  loadWatch() // separate from the main load so the page never waits on it
  timer = setInterval(() => {
    if (!document.hidden) refresh()
  }, 60000)
  watchTimer = setInterval(() => {
    if (!document.hidden) loadWatch()
  }, 180000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearInterval(watchTimer)
  clearTimeout(priceTimer)
  clearTimeout(noticeTimer)
  clearTimeout(searchTimer)
})

/* ------------------------------- summary -------------------------------- */
const currencies = computed(() => portfolio.value.totals.map((t) => t.currency))
const totals = computed(() => portfolio.value.totals.find((t) => t.currency === activeCurrency.value) || null)
const holdings = computed(() => portfolio.value.holdings.filter((h) => h.currency === activeCurrency.value))
const hasStale = computed(() => portfolio.value.holdings.some((h) => h.stale))

/* -------------------------------- chart --------------------------------- */
const W = 640
const H = 260
const pad = { l: 58, r: 14, t: 14, b: 26 }
const svgEl = ref(null)
const hoverIndex = ref(null)

const pts = computed(() => history.value.points || [])
const trend = computed(() => (rounded(history.value.gain) < 0 ? 'down' : 'up'))
const rangeWord = computed(() => RANGES.find((r) => r.key === range.value)?.word || '')

const lastSessionNote = computed(() => {
  if (range.value !== '1d' || !pts.value.length) return ''
  const last = new Date(pts.value[pts.value.length - 1].t)
  if (last.toDateString() === new Date().toDateString()) return ''
  return `Markets are closed - showing the last trading session (${last.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}).`
})

const bounds = computed(() => {
  if (!pts.value.length) return { min: 0, max: 1 }
  let min = Infinity
  let max = -Infinity
  for (const p of pts.value) {
    min = Math.min(min, p.value, p.invested)
    max = Math.max(max, p.value, p.invested)
  }
  if (min === max) {
    min -= 1
    max += 1
  }
  const margin = (max - min) * 0.08
  return { min: min - margin, max: max + margin }
})

const plotW = W - pad.l - pad.r
const plotH = H - pad.t - pad.b
const toX = (i) => pad.l + (pts.value.length > 1 ? (i / (pts.value.length - 1)) * plotW : plotW / 2)
const toY = (v) => pad.t + (1 - (v - bounds.value.min) / (bounds.value.max - bounds.value.min)) * plotH
const linePath = (key) => pts.value.map((p, i) => `${i ? 'L' : 'M'}${toX(i).toFixed(1)} ${toY(p[key]).toFixed(1)}`).join(' ')

const valuePath = computed(() => linePath('value'))
const investedPath = computed(() => linePath('invested'))
const areaPath = computed(() => {
  if (pts.value.length < 2) return ''
  const base = (pad.t + plotH).toFixed(1)
  return `${valuePath.value} L${toX(pts.value.length - 1).toFixed(1)} ${base} L${toX(0).toFixed(1)} ${base} Z`
})

const yTicks = computed(() => {
  const { min, max } = bounds.value
  const dp = max - min < 10 ? 2 : 0
  return [0, 1, 2, 3].map((k) => {
    const v = min + ((max - min) * k) / 3
    return {
      y: toY(v),
      label: v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }),
    }
  })
})

function tickLabel(ms) {
  const d = new Date(ms)
  if (range.value === '1d') return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (range.value === '1w') return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
const xTicks = computed(() => {
  const n = pts.value.length
  if (n < 2) return []
  const idx = [...new Set([0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1])]
  return idx.map((i) => ({
    i,
    x: toX(i),
    label: tickLabel(pts.value[i].t),
    anchor: i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle',
  }))
})

function onMove(e) {
  const svg = svgEl.value
  if (!svg || pts.value.length < 2) return
  const rect = svg.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / rect.width) * W
  const i = Math.round(((x - pad.l) / plotW) * (pts.value.length - 1))
  hoverIndex.value = Math.max(0, Math.min(pts.value.length - 1, i))
}
const hoverPoint = computed(() => (hoverIndex.value != null ? pts.value[hoverIndex.value] : null))
const tipLeft = computed(() =>
  hoverIndex.value == null ? 50 : Math.max(18, Math.min(82, (toX(hoverIndex.value) / W) * 100))
)

/* ------------------------- track a stock (search) ------------------------ */
const searchQuery = ref('')
const searchResults = ref([])
const searching = ref(false)
const searchError = ref('')
let searchTimer = null

function onSearchInput() {
  clearTimeout(searchTimer)
  searchError.value = ''
  if (searchQuery.value.trim().length < 2) {
    searchResults.value = []
    return
  }
  searchTimer = setTimeout(runSearch, 300)
}
async function runSearch() {
  searching.value = true
  try {
    searchResults.value = (await api(`/search?q=${encodeURIComponent(searchQuery.value.trim())}`)).results
  } catch (err) {
    searchError.value = err.message
  } finally {
    searching.value = false
  }
}
const isTracked = (symbol) => stocks.value.some((s) => s.symbol === symbol)

async function trackStock(symbol) {
  if (!symbol || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await api('/stocks', { method: 'POST', body: { symbol } })
    await loadStocks()
    searchQuery.value = ''
    searchResults.value = []
    if (!form.symbol) pickStock(symbol, false)
    flash(`${symbol.toUpperCase()} is now being tracked.`)
  } catch (err) {
    actionError.value = err.message
  } finally {
    busy.value = false
  }
}
async function trackFromEnter() {
  const first = searchResults.value.find((r) => !isTracked(r.symbol))
  await trackStock(first ? first.symbol : searchQuery.value.trim().toUpperCase())
}
async function untrackStock(symbol) {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await api(`/stocks/${encodeURIComponent(symbol)}`, { method: 'DELETE' })
    if (form.symbol === symbol) form.symbol = ''
    await loadStocks()
  } catch (err) {
    actionError.value = err.message
  } finally {
    busy.value = false
  }
}

/* --------------------------- log a transaction --------------------------- */
const formEl = ref(null)
const form = reactive({ symbol: '', type: 'BUY', quantity: '', price: '', date: todayISO(), time: nowTime() })

const selectedStock = computed(() => stocks.value.find((s) => s.symbol === form.symbol) || null)
const owned = computed(() => portfolio.value.holdings.find((h) => h.symbol === form.symbol)?.quantity || 0)
const formTotal = computed(() => (Number(form.quantity) || 0) * (Number(form.price) || 0))

// The price box fills itself from the chosen stock, date and time, unless you type your own price.
const priceEdited = ref(false)
const priceNote = ref('')
let priceTimer = null
let priceRequest = 0

function setLivePrice() {
  const s = selectedStock.value
  if (s && s.price != null) {
    form.price = String(Math.round(s.price * 10000) / 10000)
    priceEdited.value = true
    priceNote.value = 'Live price'
  }
}
function onPriceInput() {
  priceEdited.value = true
  priceNote.value = ''
}
async function autoPrice() {
  if (!form.symbol || !form.date || priceEdited.value) return
  const id = ++priceRequest
  try {
    const q = `symbol=${encodeURIComponent(form.symbol)}&date=${form.date}&time=${encodeURIComponent(form.time || '12:00')}`
    const r = await api(`/price-on?${q}`)
    if (id !== priceRequest || priceEdited.value) return
    form.price = String(Math.round(r.price * 10000) / 10000)
    priceNote.value =
      r.kind === 'live' ? 'Live price' : r.kind === 'close' ? `Closing price on ${fmtDay(r.asOf)}` : `Price at ${fmtWhen(r.asOf)}`
  } catch {
    if (id === priceRequest) priceNote.value = "Couldn't look up the price for that time. Enter it yourself."
  }
}
function scheduleAutoPrice() {
  clearTimeout(priceTimer)
  priceTimer = setTimeout(autoPrice, 400)
}
watch(() => form.symbol, () => {
  priceEdited.value = false
})
watch([() => form.symbol, () => form.date, () => form.time], scheduleAutoPrice)

function pickStock(symbol, scroll = true) {
  form.date = todayISO()
  form.time = nowTime()
  form.symbol = symbol
  priceEdited.value = false
  scheduleAutoPrice()
  if (scroll) formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function submitTransaction() {
  actionError.value = ''
  if (!form.symbol) return (actionError.value = 'Choose a stock first.')
  if (!(Number(form.quantity) > 0)) return (actionError.value = 'Enter how many units.')
  if (!(Number(form.price) > 0)) return (actionError.value = 'Enter the price per unit.')
  if (form.type === 'SELL' && Number(form.quantity) > owned.value + 1e-6) {
    return (actionError.value = `You only own ${fmtQty(owned.value)} of ${form.symbol}.`)
  }
  busy.value = true
  try {
    await api('/transactions', {
      method: 'POST',
      body: {
        symbol: form.symbol,
        type: form.type,
        quantity: Number(form.quantity),
        price: Number(form.price),
        date: form.date,
        time: form.time,
      },
    })
    flash(`${form.type === 'BUY' ? 'Purchase' : 'Sale'} of ${form.symbol} logged.`)
    form.quantity = ''
    form.date = todayISO()
    form.time = nowTime()
    priceEdited.value = false
    priceNote.value = ''
    scheduleAutoPrice()
    await afterChange()
  } catch (err) {
    actionError.value = err.message
  } finally {
    busy.value = false
  }
}

async function deleteTransaction(t) {
  if (busy.value) return
  if (!window.confirm(`Delete this ${t.type.toLowerCase()} of ${t.symbol} on ${fmtDate(t.date)}?`)) return
  busy.value = true
  actionError.value = ''
  try {
    await api(`/transactions/${t.id}`, { method: 'DELETE' })
    await afterChange()
  } catch (err) {
    actionError.value = err.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="inv">
    <p v-if="loading" class="card inv-msg">Loading your investments…</p>

    <section v-else-if="loadError" class="card inv-msg" role="alert">
      <p>{{ loadError }}</p>
      <button class="btn" type="button" @click="loadAll">Try again</button>
    </section>

    <template v-else>
      <!-- Header -->
      <header class="card inv-top">
        <div>
          <h2>Investments</h2>
          <p class="muted">
            Live prices<span v-if="lastUpdated"> · updated {{ lastUpdated.toLocaleTimeString('en-GB') }}</span>
          </p>
        </div>
        <div class="inv-top-actions">
          <div v-if="currencies.length > 1" class="pills" role="group" aria-label="Currency">
            <button
              v-for="c in currencies"
              :key="c"
              type="button"
              class="pill"
              :class="{ active: c === activeCurrency }"
              @click="setCurrency(c)"
            >{{ c }}</button>
          </div>
          <button class="btn secondary" type="button" :disabled="refreshing" @click="refresh({ manual: true })">
            {{ refreshing ? 'Refreshing…' : 'Refresh' }}
          </button>
        </div>
      </header>

      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="hasStale" class="action-error">
        Some prices couldn't be fetched, so those holdings show their last known value.
      </p>

      <div class="inv-grid">
      <div class="inv-main">
      <!-- Summary -->
      <section v-if="totals" class="inv-summary">
        <div class="stat">
          <p class="muted">Portfolio value</p>
          <strong>{{ fmtMoney(totals.worth, totals.currency) }}</strong>
          <small class="muted">{{ holdings.length }} {{ holdings.length === 1 ? 'holding' : 'holdings' }}</small>
        </div>
        <div class="stat">
          <p class="muted">Money invested</p>
          <strong>{{ fmtMoney(totals.cost, totals.currency) }}</strong>
          <small class="muted">cost of what you own</small>
        </div>
        <div class="stat">
          <p class="muted">Profit / loss</p>
          <strong :class="tone(totals.profit)">{{ fmtSigned(totals.profit, totals.currency) }}</strong>
          <small :class="tone(totals.profit)">{{ fmtPct(totals.profitPct) }}
            <span v-if="rounded(totals.realised)" class="muted"> · {{ fmtSigned(totals.realised, totals.currency) }} realised</span>
          </small>
        </div>
        <div class="stat">
          <p class="muted">Today's change</p>
          <strong :class="tone(totals.dayProfit)">{{ fmtSigned(totals.dayProfit, totals.currency) }}</strong>
          <small class="muted">since the last close</small>
        </div>
      </section>

      <!-- Chart -->
      <section class="card">
        <div class="chart-head">
          <div>
            <h3>Performance</h3>
            <p v-if="pts.length > 1" class="chart-gain" :class="tone(history.gain)">
              {{ fmtSigned(history.gain, history.currency) }} ({{ fmtPct(history.gainPct) }})
              <span class="muted">{{ rangeWord }}</span>
            </p>
            <p v-else class="muted">&nbsp;</p>
          </div>
          <div class="pills" role="group" aria-label="Chart range">
            <button
              v-for="r in RANGES"
              :key="r.key"
              type="button"
              class="pill"
              :class="{ active: range === r.key }"
              @click="setRange(r.key)"
            >{{ r.label }}</button>
          </div>
        </div>

        <p v-if="historyError" class="action-error">{{ historyError }}</p>
        <p v-else-if="historyLoading && !pts.length" class="muted chart-empty">Loading chart…</p>
        <p v-else-if="pts.length < 2" class="muted chart-empty">
          Log a purchase and your portfolio's progress will appear here.
        </p>

        <div v-else class="chart" :class="{ dim: historyLoading }" @pointerleave="hoverIndex = null">
          <svg
            ref="svgEl"
            :viewBox="`0 0 ${W} ${H}`"
            role="img"
            aria-label="Portfolio value over time"
            @pointermove="onMove"
            @pointerdown="onMove"
          >
            <g v-for="t in yTicks" :key="t.y">
              <line :x1="pad.l" :x2="W - pad.r" :y1="t.y" :y2="t.y" class="grid" />
              <text :x="pad.l - 8" :y="t.y + 4" text-anchor="end" class="axis">{{ t.label }}</text>
            </g>
            <text v-for="t in xTicks" :key="t.i" :x="t.x" :y="H - 6" :text-anchor="t.anchor" class="axis">{{ t.label }}</text>
            <path :d="areaPath" class="area" :class="trend" />
            <path :d="investedPath" class="line-invested" />
            <path :d="valuePath" class="line-value" :class="trend" />
            <g v-if="hoverPoint">
              <line :x1="toX(hoverIndex)" :x2="toX(hoverIndex)" :y1="pad.t" :y2="pad.t + plotH" class="cursor" />
              <circle :cx="toX(hoverIndex)" :cy="toY(hoverPoint.value)" r="4.5" class="dot-value" :class="trend" />
            </g>
          </svg>

          <div v-if="hoverPoint" class="tip" :style="{ left: tipLeft + '%' }">
            <strong>{{ fmtMoney(hoverPoint.value, history.currency) }}</strong>
            <span>{{ fmtDateTime(hoverPoint.t) }}</span>
            <span :class="tone(hoverPoint.value - hoverPoint.invested)">
              {{ fmtSigned(hoverPoint.value - hoverPoint.invested, history.currency) }} vs money in
            </span>
          </div>
        </div>

        <ul v-if="pts.length > 1" class="legend">
          <li><i class="swatch" :class="trend"></i>Portfolio value</li>
          <li><i class="swatch dashed"></i>Money you put in</li>
        </ul>
        <p v-if="lastSessionNote" class="muted small">{{ lastSessionNote }}</p>
      </section>

      <!-- Holdings -->
      <section class="card">
        <h3>Your holdings</h3>
        <p v-if="!holdings.length" class="muted">
          Nothing here yet. Track a stock below, then log your first purchase.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>Stock</th><th>Owned</th><th>Avg buy price</th><th>Price now</th><th>Value</th><th>Profit / loss</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in holdings" :key="h.symbol">
              <td data-label="Stock" class="name-cell">
                <div class="cell"><strong>{{ h.company }}</strong><small class="muted">{{ h.symbol }}</small></div>
              </td>
              <td data-label="Owned"><div class="cell">{{ fmtQty(h.quantity) }}</div></td>
              <td data-label="Avg buy price"><div class="cell">{{ fmtPrice(h.avgCost, h.currency) }}</div></td>
              <td data-label="Price now">
                <div class="cell">
                  {{ fmtPrice(h.price, h.currency) }}
                  <small v-if="h.stale" class="warn">last known</small>
                  <small v-else :class="tone(h.dayChangePct)">{{ fmtPct(h.dayChangePct) }} today</small>
                  <small v-if="h.asOf" class="muted">price as of {{ fmtAsOf(h.asOf) }}</small>
                </div>
              </td>
              <td data-label="Value"><div class="cell"><strong>{{ fmtMoney(h.worth, h.currency) }}</strong></div></td>
              <td data-label="Profit / loss">
                <div class="cell" :class="tone(h.profit)">
                  <strong>{{ fmtSigned(h.profit, h.currency) }}</strong>
                  <small>{{ fmtPct(h.profitPct) }}</small>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      </div>

      <!-- Market watch -->
      <aside class="card watch">
        <div class="watch-head">
          <h3>Market watch</h3>
          <small v-if="watchUpdated" class="muted">updated {{ watchUpdated.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }}</small>
        </div>
        <p v-if="watchLoading && !watchItems.length" class="muted small">Loading prices…</p>
        <p v-else-if="watchError" class="muted small">{{ watchError }}</p>
        <ul v-else class="watch-list">
          <li v-for="w in watchItems" :key="w.symbol">
            <span class="tx-main">
              <strong>{{ w.symbol }}</strong>
              <small class="muted">{{ w.name }}</small>
            </span>
            <span class="tracked-price">
              <strong>{{ fmtPrice(w.price, 'GBP') }}</strong>
              <small :class="tone(w.changePct)">{{ fmtPct(w.changePct) }}</small>
            </span>
            <button v-if="!isTracked(w.symbol)" class="link-btn" type="button" :disabled="busy" @click="trackStock(w.symbol)">+ Track</button>
          </li>
        </ul>
      </aside>
      </div>

      <div class="inv-cols">
        <!-- Transaction history -->
        <section class="card">
          <h3>What you've bought &amp; sold</h3>
          <p v-if="!transactions.length" class="muted">No transactions logged yet.</p>
          <ul v-else class="tx-list">
            <li v-for="t in transactions" :key="t.id">
              <span class="tag" :class="t.type === 'BUY' ? 'buy' : 'sell'">{{ t.type === 'BUY' ? 'Bought' : 'Sold' }}</span>
              <span class="tx-main">
                <strong>{{ t.company }} <small class="muted">{{ t.symbol }}</small></strong>
                <small class="muted">
                  {{ fmtDate(t.date) }} at {{ t.time }} · {{ fmtQty(t.quantity) }} × {{ fmtPrice(t.price, t.currency) }}
                </small>
              </span>
              <strong class="tx-total">{{ fmtMoney(t.total, t.currency) }}</strong>
              <button class="icon-btn" type="button" :disabled="busy" :aria-label="`Delete ${t.type.toLowerCase()} of ${t.symbol}`" @click="deleteTransaction(t)">✕</button>
            </li>
          </ul>
        </section>

        <div class="stack">
          <!-- Log a transaction -->
          <section ref="formEl" class="card">
            <h3>Log a transaction</h3>
            <p v-if="!stocks.length" class="muted">Track a stock below first, then you can log it here.</p>
            <form v-else class="form" @submit.prevent="submitTransaction">
              <div class="seg" role="group" aria-label="Type">
                <button type="button" :class="{ active: form.type === 'BUY' }" @click="form.type = 'BUY'">Buy</button>
                <button type="button" :class="{ active: form.type === 'SELL' }" @click="form.type = 'SELL'">Sell</button>
              </div>

              <label class="full">Stock
                <select v-model="form.symbol">
                  <option value="" disabled>Choose a tracked stock</option>
                  <option v-for="s in stocks" :key="s.symbol" :value="s.symbol">{{ s.company }} ({{ s.symbol }})</option>
                </select>
              </label>

              <label>Quantity
                <input v-model="form.quantity" type="number" min="0" step="any" placeholder="e.g. 5" />
              </label>
              <label>Price per unit{{ selectedStock ? ` (${selectedStock.currency})` : '' }}
                <input v-model="form.price" type="number" min="0" step="any" placeholder="0.00" @input="onPriceInput" />
              </label>

              <button
                v-if="selectedStock && selectedStock.price != null"
                type="button"
                class="link-btn full"
                @click="setLivePrice"
              >Use live price ({{ fmtPrice(selectedStock.price, selectedStock.currency) }})</button>

              <small v-if="priceNote" class="muted full">{{ priceNote }}</small>

              <label>Date
                <input v-model="form.date" type="date" :max="todayISO()" />
              </label>
              <label>Time
                <input v-model="form.time" type="time" />
              </label>

              <p v-if="form.type === 'SELL' && form.symbol" class="muted small full">You own {{ fmtQty(owned) }} of {{ form.symbol }}.</p>
              <p v-if="formTotal > 0" class="form-total full">
                Total: <strong>{{ fmtMoney(formTotal, selectedStock?.currency || totals?.currency) }}</strong>
              </p>

              <button type="submit" class="btn full" :disabled="busy">
                {{ form.type === 'BUY' ? 'Log purchase' : 'Log sale' }}
              </button>
            </form>
          </section>

          <!-- Track a stock -->
          <section class="card">
            <h3>Stocks you track</h3>
            <form class="search" @submit.prevent="trackFromEnter">
              <input
                v-model="searchQuery"
                type="search"
                placeholder="Search a company or ticker, e.g. Apple or AAPL"
                aria-label="Search for a stock"
                @input="onSearchInput"
              />
            </form>
            <p v-if="searching" class="muted small">Searching…</p>
            <p v-if="searchError" class="action-error">{{ searchError }}</p>
            <ul v-if="searchResults.length" class="results">
              <li v-for="r in searchResults" :key="r.symbol">
                <span class="tx-main">
                  <strong>{{ r.name }}</strong>
                  <small class="muted">{{ r.symbol }} · {{ r.exchange }}</small>
                </span>
                <button class="btn small-btn" type="button" :disabled="busy || isTracked(r.symbol)" @click="trackStock(r.symbol)">
                  {{ isTracked(r.symbol) ? 'Tracked' : 'Track' }}
                </button>
              </li>
            </ul>

            <ul v-if="stocks.length" class="tracked">
              <li v-for="s in stocks" :key="s.symbol">
                <span class="tx-main">
                  <strong>{{ s.company }}</strong>
                  <small class="muted">{{ s.symbol }}</small>
                </span>
                <span class="tracked-price">
                  <strong>{{ fmtPrice(s.price, s.currency) }}</strong>
                  <small v-if="s.stale" class="warn">last known</small>
                  <small v-else :class="tone(s.changePct)">{{ fmtPct(s.changePct) }}</small>
                </span>
                <button class="link-btn" type="button" @click="pickStock(s.symbol)">Buy</button>
                <button class="icon-btn" type="button" :disabled="busy" :aria-label="`Stop tracking ${s.symbol}`" @click="untrackStock(s.symbol)">✕</button>
              </li>
            </ul>
            <p v-else class="muted small">No stocks yet. Search above and press Track.</p>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.inv {
  --blue: #1e3a5f;
  --muted: #6b7280;
  --border: #e5e7eb;
  --green: #16a34a;
  --red: #dc2626;
  max-width: 1400px;
  margin: 0 auto;
  color: #111827;
}
.inv *, .inv *::before, .inv *::after { box-sizing: border-box; }

.card {
  background: #fff;
  border-radius: 14px;
  padding: 18px;
  margin-bottom: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}
h2 { margin: 0; font-size: 1.25rem; }
h3 { margin: 0 0 10px; font-size: 1.02rem; }
.muted { color: var(--muted); }
.small { font-size: 0.8rem; }
.up { color: var(--green); }
.down { color: var(--red); }
.warn { color: #b45309; }
p { margin: 0; }
.inv-msg { text-align: center; }
.inv-msg .btn { margin-top: 12px; }

/* buttons & inputs */
.btn {
  padding: 10px 16px;
  border: none;
  border-radius: 10px;
  background: var(--blue);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.btn.secondary { background: #eaf0f7; color: var(--blue); border: 1px solid #d3dfec; }
.btn.small-btn { padding: 6px 12px; font-size: 0.85rem; }
.btn:disabled { opacity: 0.55; cursor: default; }
.link-btn {
  padding: 4px 6px;
  border: none;
  background: none;
  color: var(--blue);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.icon-btn {
  padding: 4px 8px;
  border: none;
  background: none;
  color: var(--muted);
  cursor: pointer;
}
.icon-btn:hover { color: var(--red); }
input, select {
  width: 100%;
  min-width: 0;
  min-height: 42px;
  padding: 9px 11px;
  border: 1px solid #d3dfec;
  border-radius: 9px;
  background: #fff;
  font: inherit;
  color: #111827;
}
input:focus, select:focus { outline: none; border-color: var(--blue); box-shadow: 0 0 0 3px rgba(30, 58, 95, 0.12); }
.action-error { margin-bottom: 12px; padding: 9px 12px; color: #991b1b; background: #fee2e2; border-radius: 8px; }
.notice { margin-bottom: 12px; padding: 9px 12px; color: #14532d; background: #dcfce7; border-radius: 8px; }

/* header */
.inv-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.inv-top-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.pills { display: inline-flex; gap: 4px; padding: 3px; border-radius: 10px; background: #f1f5f9; }
.pill {
  padding: 6px 14px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.pill.active { background: #fff; color: #111827; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12); }

/* summary */
.inv-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 16px 12px;
  text-align: center;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}
.stat p { font-size: 0.85rem; }
.stat strong { font-size: clamp(1.15rem, 2vw, 1.5rem); color: #10233f; overflow-wrap: anywhere; }
.stat strong.up { color: var(--green); }
.stat strong.down { color: var(--red); }
.stat small { font-size: 0.78rem; }

/* chart */
.chart-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
.chart-head h3 { margin-bottom: 2px; }
.chart-gain { font-weight: 700; }
.chart-empty { padding: 48px 0; text-align: center; }
.chart { position: relative; transition: opacity 0.2s; }
.chart.dim { opacity: 0.55; }
.chart svg { display: block; width: 100%; height: auto; touch-action: pan-y; }
.grid { stroke: var(--border); stroke-width: 1; }
.axis { fill: var(--muted); font-size: 11px; }
.area.up { fill: rgba(22, 163, 74, 0.1); }
.area.down { fill: rgba(220, 38, 38, 0.1); }
.line-value { fill: none; stroke-width: 2.5; stroke-linejoin: round; }
.line-value.up { stroke: var(--green); }
.line-value.down { stroke: var(--red); }
.line-invested { fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-dasharray: 5 4; }
.cursor { stroke: #9ca3af; stroke-width: 1; stroke-dasharray: 3 3; }
.dot-value { stroke: #fff; stroke-width: 2; }
.dot-value.up { fill: var(--green); }
.dot-value.down { fill: var(--red); }
.tip {
  position: absolute;
  top: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  transform: translateX(-50%);
  pointer-events: none;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.12);
  font-size: 0.78rem;
  white-space: nowrap;
}
.tip strong { font-size: 0.95rem; }
.legend { display: flex; flex-wrap: wrap; gap: 16px; margin: 6px 0 0; padding: 0; list-style: none; font-size: 0.8rem; color: var(--muted); }
.swatch { display: inline-block; width: 22px; height: 0; margin-right: 6px; vertical-align: middle; border-top: 3px solid var(--green); }
.swatch.down { border-top-color: var(--red); }
.swatch.dashed { border-top: 2px dashed var(--muted); }

/* holdings table */
.table { width: 100%; border-collapse: collapse; }
.table th { padding: 8px 10px; text-align: right; color: var(--muted); font-size: 0.78rem; font-weight: 600; border-bottom: 1px solid var(--border); }
.table th:first-child, .table td:first-child { text-align: left; }
.table td { padding: 12px 10px; text-align: right; border-bottom: 1px solid var(--border); vertical-align: top; }
.table tr:last-child td { border-bottom: none; }
.cell { display: flex; flex-direction: column; gap: 2px; }
.table td:not(:first-child) .cell { align-items: flex-end; }
.cell small { font-size: 0.75rem; }

/* layout */
/* Three cards in one row: log a transaction | bought & sold | stocks you track.
   Own class name + .inv prefix so the dashboard's global .columns rule can't override it. */
.inv .inv-cols { display: grid; grid-template-columns: 1fr; gap: 12px; align-items: start; }
.inv .inv-cols > .card { margin-bottom: 0; order: 2; }
.inv .stack { display: contents; }
.inv .stack > .card { margin-bottom: 0; }
.inv .stack > .card:first-child { order: 1; }
.inv .stack > .card:last-child { order: 3; }

/* transactions */
.tx-list, .tracked, .results { margin: 0; padding: 0; list-style: none; }
.inv .tx-list,
.inv .tracked { max-height: 480px; overflow-y: auto; overscroll-behavior: contain; padding-right: 6px; }
.inv .results { max-height: 280px; overflow-y: auto; }
.tx-list li, .tracked li, .results li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.tx-list li:last-child, .tracked li:last-child, .results li:last-child { border-bottom: none; }
.tx-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
.tx-total { white-space: nowrap; }
.tag { padding: 3px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; white-space: nowrap; }
.tag.buy { background: #dcfce7; color: #166534; }
.tag.sell { background: #fee2e2; color: #991b1b; }
.tracked-price { display: flex; flex-direction: column; align-items: flex-end; font-size: 0.9rem; }
.tracked-price small { font-size: 0.75rem; }
.results { margin-bottom: 10px; border: 1px solid var(--border); border-radius: 10px; padding: 0 10px; background: #fafbfc; }
.search { margin-bottom: 8px; }

/* form */
.form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form label { display: flex; flex-direction: column; gap: 5px; color: var(--blue); font-size: 0.78rem; font-weight: 600; }
.full { grid-column: 1 / -1; }
.seg { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px; background: #f1f5f9; border-radius: 10px; }
.seg button { padding: 9px; border: none; border-radius: 8px; background: transparent; color: var(--muted); font: inherit; font-weight: 700; cursor: pointer; }
.seg button.active { background: #fff; color: var(--blue); box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12); }
.form .link-btn { justify-self: start; }
.form-total { padding: 10px 12px; background: #f1f5f9; border-radius: 9px; }

@media (min-width: 768px) {
  .inv .inv-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1100px) {
  /* three equal-height boxes; the two lists fill the space and scroll inside it */
  .inv .inv-cols { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: 680px; align-items: stretch; }
  .inv .inv-cols > .card,
  .inv .inv-cols .stack > .card { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
  .inv .inv-cols .tx-list,
  .inv .inv-cols .tracked { flex: 1 1 0; min-height: 0; max-height: none; }
  .inv .inv-cols .form { flex: 1 1 auto; align-content: start; overflow-y: auto; }
}
@media (max-width: 767px) {
  .inv-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stat { padding: 12px 10px; }
}
@media (max-width: 700px) {
  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; }
  .table tr { padding: 10px 0; border-bottom: 1px solid var(--border); }
  .table tr:last-child { border-bottom: none; }
  .table td { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 4px 0; border: none; text-align: right; }
  .table td::before { content: attr(data-label); color: var(--muted); font-size: 0.8rem; text-align: left; }
  .table td.name-cell { padding-bottom: 6px; }
  .table td.name-cell::before { display: none; }
  .table td:not(:first-child) .cell { align-items: flex-end; }
}
@media (max-width: 480px) {
  .tip { font-size: 0.72rem; }
}

/* main area with the market watch panel down the side */
.inv .inv-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: stretch; margin-bottom: 12px; }
.inv .inv-main { min-width: 0; }
.inv .inv-main > :last-child { margin-bottom: 0; }
.inv .watch { margin-bottom: 0; }
.inv .watch-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.inv .watch-head h3 { margin: 0; }
.inv .watch-list { margin: 0; padding: 0 6px 0 0; list-style: none; max-height: 420px; overflow-y: auto; }
.inv .watch-list li { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border); }
.inv .watch-list li:last-child { border-bottom: none; }
.inv .watch-list .tx-main strong,
.inv .watch-list .tx-main small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inv .watch-list .link-btn { width: auto; flex: 0 0 auto; }
@media (min-width: 1250px) {
  .inv .inv-grid { grid-template-columns: minmax(0, 1fr) 300px; }
  .inv .watch { position: relative; min-height: 420px; }
  .inv .watch-list { position: absolute; left: 18px; right: 12px; top: 56px; bottom: 14px; max-height: none; }
}

/* stop the dashboard's global button styles stretching small buttons */
.inv .results .btn,
.inv .tracked .link-btn,
.inv .tracked .icon-btn,
.inv .tx-list .icon-btn {
  width: auto;
  flex: 0 0 auto;
}
.inv .tx-main {
  flex: 1 1 0;
  min-width: 0;
}
</style>