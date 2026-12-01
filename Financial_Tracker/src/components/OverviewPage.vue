<script setup>
import { ref, computed, inject, unref, isRef, onMounted } from 'vue'

const dashboard = inject('financeDashboard')
if (!dashboard) throw new Error('Dashboard state was not provided.')

/* ---------- helpers to read dashboard state whether it is refs or plain values ---------- */
const get = (key) => unref(dashboard[key])
const money = (v) => dashboard.money(v)

function goTo(tabName) {
  if (isRef(dashboard.tab)) dashboard.tab.value = tabName
  else dashboard.tab = tabName
}

/* ---------- budget numbers (already loaded by the dashboard) ---------- */
const income = computed(() => Number(get('income')) || 0)
const totalSubs = computed(() => Number(get('totalSubscriptions')) || 0)
const totalOut = computed(() => Number(get('totalOutgoings')) || 0)
const cycleGoalTotal = computed(() => Number(get('cycleGoalTotal')) || 0)
const commitments = computed(() => totalSubs.value + totalOut.value)
const commitmentsPct = computed(() => (income.value > 0 ? Math.min(100, (commitments.value / income.value) * 100) : 0))

const topOutgoings = computed(() =>
  [...(get('outgoings') || [])].sort((a, b) => b.amount - a.amount).slice(0, 4)
)
const topSubs = computed(() =>
  [...(get('subscriptions') || [])].sort((a, b) => b.amount - a.amount).slice(0, 4)
)
const outgoingsCount = computed(() => (get('outgoings') || []).length)
const subsCount = computed(() => (get('subscriptions') || []).length)

/* ---------- goals ---------- */
const goals = computed(() => (get('upcomingGoals') || []).slice(0, 3))
const goalsCount = computed(() => (get('upcomingGoals') || []).length)

/* ---------- savings ---------- */
const accounts = computed(() => (get('savingsAccounts') || []).slice(0, 4))
const accountsCount = computed(() => (get('savingsAccounts') || []).length)
const savedTotal = computed(() => Number(get('totalSavingsSaved')) || 0)
const savingsGoalTotal = computed(() => Number(get('totalSavingsGoal')) || 0)
const yearlyInterest = computed(() => Number(get('savingsYearlyInterest')) || 0)
const acctPct = (a) => (a.goal > 0 ? Math.min(100, (a.saved / a.goal) * 100) : 0)

/* ---------- investments (own fetch, same API as the Portfolio tab) ---------- */
const API = (() => {
  const fromEnv = import.meta.env?.VITE_INVESTMENTS_API
  if (fromEnv) return fromEnv
  const savings = unref(dashboard.SAVINGS_API)
  if (typeof savings === 'string' && /\/savings/.test(savings)) return savings.replace(/\/savings.*$/, '/investments')
  return 'http://localhost:3000/api/investments'
})()

function authHeaders() {
  const h = unref(dashboard.authHeaders)
  const out = typeof h === 'function' ? h() : h
  return out && typeof out === 'object' ? out : {}
}

async function api(path) {
  const res = await fetch(`${API}${path}`, { headers: { Accept: 'application/json', ...authHeaders() } })
  let data = null
  try { data = await res.json() } catch { /* no body */ }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

const invLoading = ref(true)
const invError = ref('')
const portfolio = ref({ holdings: [], totals: [] })
const history = ref({ points: [], gain: 0, gainPct: 0, currency: null })

const currency = computed(() => {
  const list = portfolio.value.totals.map((t) => t.currency)
  return list.includes('GBP') ? 'GBP' : list[0] || null
})
const totals = computed(() => portfolio.value.totals.find((t) => t.currency === currency.value) || null)
const holdings = computed(() =>
  portfolio.value.holdings
    .filter((h) => h.currency === currency.value)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, 4)
)
const holdingsCount = computed(() => portfolio.value.holdings.filter((h) => h.currency === currency.value).length)

async function loadInvestments() {
  invLoading.value = true
  invError.value = ''
  try {
    portfolio.value = await api('/portfolio')
    const q = `/history?range=1w` + (currency.value ? `&currency=${currency.value}` : '')
    try { history.value = await api(q) } catch { /* chart is optional */ }
  } catch (err) {
    invError.value = err.message
  } finally {
    invLoading.value = false
  }
}
onMounted(loadInvestments)

/* formatting */
const rounded = (v) => Math.round((Number(v) || 0) * 100) / 100
const tone = (v) => (rounded(v) > 0 ? 'up' : rounded(v) < 0 ? 'down' : '')
function fmtMoney(v, cur) {
  if (v == null || Number.isNaN(Number(v)) || !cur) return '—'
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur }).format(v)
}
function fmtSigned(v, cur) {
  const r = rounded(v)
  const s = fmtMoney(Math.abs(r), cur)
  return r > 0 ? `+${s}` : r < 0 ? `−${s}` : s
}
function fmtPct(p) {
  const r = rounded(p)
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}%`
}

/* sparkline */
const SW = 300
const SH = 64
const pts = computed(() => history.value.points || [])
const sparkPath = computed(() => {
  const p = pts.value
  if (p.length < 2) return ''
  let min = Infinity, max = -Infinity
  for (const x of p) { min = Math.min(min, x.value); max = Math.max(max, x.value) }
  if (min === max) { min -= 1; max += 1 }
  return p
    .map((x, i) => {
      const px = (i / (p.length - 1)) * SW
      const py = 4 + (1 - (x.value - min) / (max - min)) * (SH - 8)
      return `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`
    })
    .join(' ')
})
const sparkTrend = computed(() => (rounded(history.value.gain) < 0 ? 'down' : 'up'))

/* ---------- headline: everything you have set aside / invested ---------- */
const netPosition = computed(() => savedTotal.value + (totals.value && totals.value.currency === 'GBP' ? totals.value.worth : 0))
</script>

<template>
  <div class="ov">
    <!-- Headline numbers -->
    <section class="ov-kpis">
      <div class="ov-kpi">
        <p class="ov-kpi-label">Savings + investments</p>
        <strong>{{ money(netPosition) }}</strong>
        <small>{{ money(savedTotal) }} saved · {{ totals ? fmtMoney(totals.worth, totals.currency) : '—' }} invested</small>
      </div>
      <div class="ov-kpi">
        <p class="ov-kpi-label">Monthly commitments</p>
        <strong>{{ money(commitments) }}</strong>
        <small>{{ Math.round(commitmentsPct) }}% of {{ money(income) }} income</small>
      </div>
      <div class="ov-kpi">
        <p class="ov-kpi-label">Saving for goals</p>
        <strong>{{ money(cycleGoalTotal) }}<span class="ov-per">/pay</span></strong>
        <small>{{ goalsCount }} upcoming {{ goalsCount === 1 ? 'goal' : 'goals' }}</small>
      </div>
      <div class="ov-kpi">
        <p class="ov-kpi-label">Next payday</p>
        <strong class="ov-date">{{ get('nextPaydayLabel') }}</strong>
        <small>Est. {{ money(yearlyInterest) }} interest / year</small>
      </div>
    </section>

    <div class="ov-grid">
      <!-- ============ LEFT COLUMN ============ -->
      <div class="ov-col">
        <!-- Investments -->
        <section class="ov-card">
          <header class="ov-head">
            <h3>Investments</h3>
            <button class="ov-link" type="button" @click="goTo('portfolio')">View portfolio →</button>
          </header>

          <p v-if="invLoading" class="ov-muted">Loading investments…</p>
          <p v-else-if="invError" class="ov-error" role="alert">
            {{ invError }} <button class="ov-link" type="button" @click="loadInvestments">Retry</button>
          </p>
          <p v-else-if="!totals" class="ov-muted">No holdings yet. Log a purchase in the Portfolio tab.</p>
          <template v-else>
            <div class="ov-inv-top">
              <div>
                <p class="ov-big">{{ fmtMoney(totals.worth, totals.currency) }}</p>
                <p class="ov-sub" :class="tone(totals.profit)">
                  {{ fmtSigned(totals.profit, totals.currency) }} ({{ fmtPct(totals.profitPct) }}) all time
                </p>
                <p class="ov-sub" :class="tone(totals.dayProfit)">
                  {{ fmtSigned(totals.dayProfit, totals.currency) }} today
                </p>
              </div>
              <svg v-if="sparkPath" class="ov-spark" :viewBox="`0 0 ${SW} ${SH}`" preserveAspectRatio="none" role="img" aria-label="Portfolio value this week">
                <path :d="sparkPath" class="ov-spark-line" :class="sparkTrend" />
              </svg>
            </div>

            <ul class="ov-list">
              <li v-for="h in holdings" :key="h.symbol">
                <span class="ov-main">
                  <strong>{{ h.company }}</strong>
                  <small>{{ h.symbol }}</small>
                </span>
                <span class="ov-right">
                  <strong>{{ fmtMoney(h.worth, h.currency) }}</strong>
                  <small :class="tone(h.profit)">{{ fmtPct(h.profitPct) }}</small>
                </span>
              </li>
            </ul>
            <p v-if="holdingsCount > holdings.length" class="ov-more">+ {{ holdingsCount - holdings.length }} more</p>
          </template>
        </section>

        <!-- Savings -->
        <section class="ov-card">
          <header class="ov-head">
            <h3>Savings accounts</h3>
            <button class="ov-link" type="button" @click="goTo('savings')">View savings →</button>
          </header>

          <p v-if="get('savingsLoading')" class="ov-muted">Loading savings…</p>
          <p v-else-if="get('savingsLoadError')" class="ov-error" role="alert">{{ get('savingsLoadError') }}</p>
          <p v-else-if="!accountsCount" class="ov-muted">No savings accounts yet.</p>
          <template v-else>
            <div class="ov-sv-total">
              <p class="ov-big">{{ money(savedTotal) }}</p>
              <p class="ov-sub">of {{ money(savingsGoalTotal) }} total goal</p>
            </div>
            <ul class="ov-list">
              <li v-for="a in accounts" :key="a.id" class="ov-sv">
                <div class="ov-sv-row">
                  <span class="ov-main">
                    <strong>{{ a.name }}</strong>
                    <small>{{ get('rateLabel') ? get('rateLabel')(a.rate) : a.rate + '%' }} interest</small>
                  </span>
                  <span class="ov-right">
                    <strong>{{ money(a.saved) }}</strong>
                    <small>{{ a.goal > 0 ? 'of ' + money(a.goal) : 'No goal set' }}</small>
                  </span>
                </div>
                <div v-if="a.goal > 0" class="ov-bar" :class="{ done: acctPct(a) >= 100 }">
                  <span :style="{ width: acctPct(a) + '%' }"></span>
                </div>
              </li>
            </ul>
            <p v-if="accountsCount > accounts.length" class="ov-more">+ {{ accountsCount - accounts.length }} more</p>
          </template>
        </section>
      </div>

      <!-- ============ RIGHT COLUMN ============ -->
      <div class="ov-col">
        <!-- Monthly outgoings & extras -->
        <section class="ov-card">
          <header class="ov-head">
            <h3>Monthly outgoings &amp; extras</h3>
            <button class="ov-link" type="button" @click="goTo('your_month')">Manage →</button>
          </header>

          <div class="ov-split">
            <div class="ov-split-item">
              <p class="ov-kpi-label">Outgoings</p>
              <strong>{{ money(totalOut) }}</strong>
              <small>{{ outgoingsCount }} bills</small>
            </div>
            <div class="ov-split-item">
              <p class="ov-kpi-label">Subscriptions</p>
              <strong>{{ money(totalSubs) }}</strong>
              <small>{{ subsCount }} active</small>
            </div>
          </div>

          <div class="ov-bar thick" role="img" aria-label="Share of income going on commitments">
            <span :style="{ width: commitmentsPct + '%' }"></span>
          </div>
          <p class="ov-sub">{{ Math.round(commitmentsPct) }}% of income is committed before goals</p>

          <h4 class="ov-h4">Biggest bills</h4>
          <p v-if="!topOutgoings.length" class="ov-muted">No outgoings yet.</p>
          <ul v-else class="ov-list compact">
            <li v-for="o in topOutgoings" :key="o.id">
              <span class="ov-main">
                <strong>{{ o.name }}</strong>
                <small>{{ o.frequency }}<template v-if="o.renewalDate"> · {{ get('formatShort')(o.renewalDate) }}</template></small>
              </span>
              <strong>{{ money(o.amount) }}</strong>
            </li>
          </ul>

          <h4 class="ov-h4">Biggest subscriptions</h4>
          <p v-if="!topSubs.length" class="ov-muted">No subscriptions yet.</p>
          <ul v-else class="ov-list compact">
            <li v-for="s in topSubs" :key="s.id">
              <span class="ov-main">
                <strong>{{ s.name }}</strong>
                <small>{{ s.frequency }} · Day {{ s.day }}</small>
              </span>
              <strong>{{ money(s.amount) }}</strong>
            </li>
          </ul>
        </section>

        <!-- Goals -->
        <section class="ov-card">
          <header class="ov-head">
            <h3>Upcoming goals</h3>
            <button class="ov-link" type="button" @click="goTo('your_month')">View all →</button>
          </header>

          <p v-if="!goals.length" class="ov-muted">No upcoming goals yet.</p>
          <ul v-else class="ov-list">
            <li v-for="g in goals" :key="g.goal.id" class="ov-goal">
              <div class="ov-sv-row">
                <span class="ov-goal-icon" aria-hidden="true">{{ g.goal.icon }}</span>
                <span class="ov-main">
                  <strong>{{ g.goal.name }}</strong>
                  <small>{{ get('formatDate')(g.due) }} · {{ get('daysLabel')(g.daysLeft) }}</small>
                </span>
                <span class="ov-right">
                  <strong>{{ money(g.target) }}</strong>
                  <small>{{ money(g.perCycle) }}/pay</small>
                </span>
              </div>
              <div class="ov-bar">
                <span class="bought" :style="{ width: g.boughtPct + '%' }"></span>
                <span class="aside" :style="{ width: g.extraPct + '%' }"></span>
              </div>
            </li>
          </ul>
          <p v-if="goalsCount > goals.length" class="ov-more">+ {{ goalsCount - goals.length }} more</p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ov {
  --blue: #1e3a5f;
  --muted: #6b7280;
  --border: #e5e7eb;
  --green: #16a34a;
  --red: #dc2626;
  max-width: 1050px;
  margin: 0 auto;
  color: #111827;
}
.ov *, .ov *::before, .ov *::after { box-sizing: border-box; }
.ov p { margin: 0; }
.ov h3 { margin: 0; font-size: 1rem; }
.ov-muted { color: var(--muted); font-size: 0.9rem; }
.ov-error { padding: 9px 12px; color: #991b1b; background: #fee2e2; border-radius: 8px; font-size: 0.9rem; }
.up { color: var(--green); }
.down { color: var(--red); }

/* KPIs */
.ov-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}
.ov-kpi {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 14px 12px;
  text-align: center;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}
.ov-kpi-label { color: var(--muted); font-size: 0.82rem; }
.ov-kpi strong { color: #10233f; font-size: clamp(1.1rem, 2vw, 1.45rem); overflow-wrap: anywhere; }
.ov-kpi strong.ov-date { font-size: clamp(1rem, 1.6vw, 1.2rem); }
.ov-kpi small { color: var(--muted); font-size: 0.75rem; }
.ov-per { color: var(--muted); font-size: 0.75rem; font-weight: 600; margin-left: 2px; }

/* Layout */
.ov-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; }
.ov-col { display: grid; gap: 12px; min-width: 0; }
.ov-card {
  background: #fff;
  border-radius: 14px;
  padding: 16px 18px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
  min-width: 0;
}
.ov-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ov-link {
  padding: 4px 0;
  border: none;
  background: none;
  color: var(--blue);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.ov-link:hover { text-decoration: underline; }

/* Typography bits */
.ov-big { font-size: 1.6rem; font-weight: 700; color: #10233f; line-height: 1.2; }
.ov-sub { color: var(--muted); font-size: 0.82rem; margin-top: 2px; }
.ov-h4 { margin: 16px 0 4px; color: var(--muted); font-size: 0.78rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.ov-more { margin-top: 8px; color: var(--muted); font-size: 0.8rem; text-align: center; }

/* Lists */
.ov-list { margin: 0; padding: 0; list-style: none; }
.ov-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.ov-list li:last-child { border-bottom: none; }
.ov-list.compact li { padding: 7px 0; }
.ov-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
.ov-main strong { font-size: 0.92rem; }
.ov-main small, .ov-right small { color: var(--muted); font-size: 0.75rem; }
.ov-right { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; white-space: nowrap; font-size: 0.92rem; }
.ov-right small.up { color: var(--green); }
.ov-right small.down { color: var(--red); }

/* Investments */
.ov-inv-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.ov-spark { flex: 0 1 45%; min-width: 0; height: 64px; }
.ov-spark-line { fill: none; stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.ov-spark-line.up { stroke: var(--green); }
.ov-spark-line.down { stroke: var(--red); }

/* Savings & goals rows with a progress bar underneath */
.ov-sv, .ov-goal { flex-direction: column; align-items: stretch !important; gap: 8px !important; }
.ov-sv-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ov-sv-total { margin-bottom: 6px; }
.ov-goal-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 10px;
  background: #1e3a5f;
  font-size: 1.05rem;
}

/* Progress bars */
.ov-bar { display: flex; height: 8px; border-radius: 999px; background: var(--border); overflow: hidden; }
.ov-bar.thick { height: 12px; margin: 14px 0 6px; }
.ov-bar span { display: block; height: 100%; background: var(--blue); transition: width 0.3s; }
.ov-bar span.aside { background: #527bb0; }
.ov-bar.done span { background: var(--green); }

/* Outgoings split */
.ov-split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ov-split-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 12px;
  text-align: center;
  background: #f4f7fa;
  border-radius: 10px;
}
.ov-split-item strong { color: #10233f; font-size: 1.25rem; }
.ov-split-item small { color: var(--muted); font-size: 0.75rem; }

@media (max-width: 860px) {
  .ov-grid { grid-template-columns: 1fr; }
}
@media (max-width: 700px) {
  .ov-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ov-inv-top { flex-direction: column; align-items: stretch; }
  .ov-spark { flex-basis: auto; width: 100%; }
}
</style>