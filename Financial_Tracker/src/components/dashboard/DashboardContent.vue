<script setup>
import { inject } from 'vue'
import InvestmentsPage from './InvestmentsPage.vue'
import OverviewPage from '../OverviewPage.vue'
const dashboard = inject('financeDashboard')
if (!dashboard) throw new Error('Dashboard state was not provided.')
const { today, toISO, daysAgoISO, lastMonthStart, lastMonthDay, PAY_CYCLE_DAYS, LAST_PAYDAY, DAY_MS, daysSinceLastPayday, daysToNextPayday, nextPayday, nextPaydayLabel, paydaysUntil, tab, router, storedUser, userId, authHeaders, endSession, income, subscriptions, outgoings, goals, categories, transactions, loading, loadError, categoryIcons, dbDateToISO, categoryId, loadOverviewData, incomeEditing, incomeDraft, savingChanges, actionError, newSubscription, newOutgoing, apiRequest, saveIncome, createSubscription, deleteSubscription, createOutgoing, deleteOutgoing, sum, totalSubscriptions, totalOutgoings, available, leftover, pct, subsPct, outPct, goalsPct, afterGoalsPct, availablePct, upcomingGoals, cycleGoalTotal, monthlyGoalTotal, afterGoals, addItem, removeItem, setItemPurchased, addSavings, newGoal, showNewGoalForm, addGoal, deleteGoal, viewMonth, monthKeyOf, monthKey, lastMonthKey, isLastMonth, monthLabel, monthStartISO, monthEndISO, canGoNext, shiftMonth, monthTransactions, categoryStats, totalSpent, totalBudget, overCategories, overTotal, totalWidth, categoryFilter, shownTransactions, categoryById, newTx, addTransaction, removeTransaction, buckets, presets, activePreset, applyPreset, totalPct, monthlyFor, goalsFundMonthly, futureValue, savedBuckets, monthlySaved, valueAt, contributedAt, horizons, selectedMonths, horizonCards, selectedLabel, bucketBreakdown, W, H, pad, maxVal, toX, toY, series, valuePath, contribPath, areaPath, compact, yTicks, axisLabel, xTicks, money, money0, formatDate, formatShort, daysLabel, statusLabel, SAVINGS_API, savingsAccounts, savingsLoading, savingsLoadError, savingsActionError, savingsBusy, showSavingsForm, newSavings, savingsDrafts, savingsReasons, savingsHistoryOpen, savingsHistory, savingsHistoryLoading, savingsApi, loadSavings, runSavings, createSavingsAccount, adjustSavingsBalance, deleteSavingsAccount, loadSavingsHistory, toggleSavingsHistory, totalSavingsSaved, totalSavingsGoal, savingsYearlyInterest, RING_RADIUS, RING_CIRCUMFERENCE, ringProgress, ringOffset, savingsComplete, savingsRemaining, rateLabel, formatDateTime } = dashboard
</script>

<template>
  <main class="dashboard ">
    <p v-if="loading" class="card load-message">Loading your dashboard data…</p>
    <section v-else-if="loadError" class="card load-message" role="alert">
      <p>{{ loadError }}</p>
      <button class="btn" type="button" @click="loadOverviewData">Try again</button>
    </section>
    <header class="top">
        
  <div class="top-copy">
    <h1>Dashboard</h1>
    <p class="subtitle">Your month at a glance</p>
    <nav class="tabs" role="tablist">
    <button role="tab" :aria-selected="tab === 'overview'"
            :class="{ active: tab === 'overview' }"
            @click="tab = 'overview'">Overview</button>
    
    <button role="tab" :aria-selected="tab === 'portfolio'"
        :class="{ active: tab === 'portfolio' }"
        @click="tab = 'portfolio'">Portfolio</button>

    <button role="tab" :aria-selected="tab === 'savings'"
            :class="{ active: tab === 'savings' }"
            @click="tab = 'savings'">Savings</button>

    <button role="tab" :aria-selected="tab === 'spending'"
            :class="{ active: tab === 'spending' }"
            @click="tab = 'spending'">Spending</button>

    <button role="tab" :aria-selected="tab === 'your_month'"
            :class="{ active: tab === 'your_month' }"
            @click="tab = 'your_month'">Your Month</button>
  </nav>
  </div>

</header>


    <template v-if="!loading && !loadError">
    <!-- Available budget -->
    <section v-if="tab !== 'savings' && tab !== 'portfolio'" class="card hero" :class="{ negative: afterGoals < 0 }">
  <p class="label">Available after subscriptions, outgoings &amp; goals</p>
  <p class="hero-amount">{{ money(afterGoals) }}</p>
  <p class="hero-note" v-if="afterGoals >= 0">of {{ money(income) }} monthly income</p>
  <p class="hero-note" v-else>You're over budget this month</p>
  <p class="hero-note">Next payday: <strong>{{ nextPaydayLabel }}</strong></p>

  <div class="bar" role="img" aria-label="Income breakdown">
    <span class="seg subs" :style="{ width: subsPct + '%' }"></span>
    <span class="seg out" :style="{ width: outPct + '%' }"></span>
    <span class="seg goals" :style="{ width: goalsPct + '%' }"></span>
    <span class="seg avail" :style="{ width: afterGoalsPct + '%' }"></span>
  </div>

  <ul class="legend">
    <li><i class="dot subs"></i>Subscriptions</li>
    <li><i class="dot out"></i>Outgoings</li>
    <li><i class="dot goals"></i>Goals</li>
    <li><i class="dot avail"></i>Available</li>
  </ul>
</section>

    <!-- ===================== OVERVIEW ===================== -->
    <template v-if="tab === 'your_month'">
      <section class="stats">
  <div class="summary-grid">

  <div class="summary-card">
  <p class="summary-label">Monthly income</p>
  <h2>{{ money(income) }}</h2>

  <form v-if="incomeEditing" class="income-edit" @submit.prevent="saveIncome">
    <input
      v-model="incomeDraft"
      class="income-edit-input"
      type="number"
      min="0"
      step="0.01"
      aria-label="Monthly income"
    />
    <button type="submit" class="income-edit-save" :disabled="savingChanges">Save</button>
  </form>

  <button
    class="income-change-btn"
    type="button"
    @click="incomeEditing = !incomeEditing; incomeDraft = String(income)"
  >
    {{ incomeEditing ? 'Cancel' : 'Change' }}
  </button>
</div>

  <div class="summary-card">
    <p class="summary-label">Subscriptions</p>
    <h2>{{ money(totalSubscriptions) }}</h2>
    <p class="summary-detail">
      {{ subscriptions.length }} active payments
    </p>
  </div>

  <div class="summary-card">
    <p class="summary-label">Outgoings</p>
    <h2>{{ money(totalOutgoings) }}</h2>
    <p class="summary-detail">
      {{ outgoings.length }} regular bills
    </p>
  </div>

  <div class="summary-card">
    <p class="summary-label">Goals</p>
    <h2>{{ money(monthlyGoalTotal) }}</h2>
    <p class="summary-detail">
      {{ upcomingGoals.length }} saving goals
    </p>
  </div>

</div>
</section>

      <div class="columns">
        <!-- Upcoming goals -->
        <section class="card">
          <details class="manage-dropdown collection-dropdown goals-dropdown">
            <summary>
              <span class="manage-dropdown-title">Upcoming goals <span class="collection-count">({{ upcomingGoals.length }})</span></span>
              <span class="manage-dropdown-hint">View your targets, savings and goal breakdowns</span>
              <span class="manage-dropdown-plus" aria-hidden="true">＋</span>
            </summary>
            <div class="collection-content goals-content">
          <p v-if="!upcomingGoals.length" class="empty">No upcoming goals yet.</p>

          <ul class="goal-list">
            <li v-for="g in upcomingGoals" :key="g.goal.id" class="goal">
              <div class="goal-head">
                <span class="goal-icon" aria-hidden="true">{{ g.goal.icon }}</span>
                <div class="goal-title">
                  <strong>{{ g.goal.name }}</strong>
                  <small>{{ formatDate(g.due) }} · {{ daysLabel(g.daysLeft) }}</small>
                </div>
                <span class="goal-target">{{ money(g.target) }}</span>
                <button class="delete-btn goal-delete" type="button" :disabled="savingChanges" @click="deleteGoal(g.goal)">Delete goal</button>
              </div>

              <div class="progress" role="progressbar"
                   :aria-valuenow="Math.round(g.progress)" aria-valuemin="0" aria-valuemax="100">
                <span class="bought" :style="{ width: g.boughtPct + '%' }"></span>
                <span class="set-aside" :style="{ width: g.extraPct + '%' }"></span>
              </div>

              <p class="goal-foot">
                {{ money(g.covered) }} covered ·
                <strong>{{ money(g.perCycle) }}/pay</strong> to stay on track
              </p>
              <p class="goal-sub" v-if="g.setAside > 0 || g.bought > 0">
                {{ money(g.setAside) }} set aside · {{ money(g.bought) }} bought
              </p>

              <form class="save-row" @submit.prevent="addSavings(g.goal)">
                <input v-model="g.goal.saveDraft" type="number" min="0" step="0.01"
                       placeholder="Amount saved, £" :aria-label="`Add savings to ${g.goal.name}`" />
                <button type="submit" class="btn">Add savings</button>
              </form>

              <button class="link-btn" @click="g.goal.open = !g.goal.open" :aria-expanded="g.goal.open">
                {{ g.goal.open ? 'Hide breakdown' : 'Show breakdown' }}
                ({{ g.goal.items.filter((i) => i.done).length }}/{{ g.goal.items.length }} bought)
              </button>

              <div v-if="g.goal.open" class="checklist">
                <div class="checklist-heading">
                  <div>
                    <h3>Goal breakdown</h3>
                    <p>Track the things you need to buy for this goal.</p>
                  </div>
                  <span class="item-count">{{ g.goal.items.filter((i) => i.done).length }} of {{ g.goal.items.length }} bought</span>
                </div>

                <ul v-if="g.goal.items.length" class="checklist-items">
                  <li v-for="item in g.goal.items" :key="item.id" :class="{ done: item.done }">
                    <label>
                      <input type="checkbox" :checked="item.done" :disabled="savingChanges" @change="setItemPurchased(g.goal, item, $event.target.checked)" />
                      <span class="item-label">{{ item.label }}</span>
                    </label>
                    <span class="item-cost">{{ money(item.cost) }}</span>
                    <button class="icon-btn" type="button" @click="removeItem(g.goal, item.id)"
                            :aria-label="`Remove ${item.label}`">✕</button>
                  </li>
                </ul>
                <p v-else class="checklist-empty">No items added yet. Add the costs that make up this goal below.</p>

                <button
                  class="goal-input-toggle"
                  type="button"
                  :aria-expanded="g.goal.showItemForm"
                  @click="g.goal.showItemForm = !g.goal.showItemForm"
                >
                  <span>{{ g.goal.showItemForm ? '−' : '+' }}</span>
                  {{ g.goal.showItemForm ? 'Hide item form' : 'Add an item to this goal' }}
                </button>
                <form v-if="g.goal.showItemForm" class="add-row checklist-add" @submit.prevent="addItem(g.goal)">
                  <label class="item-input-label">Item name
                    <input v-model="g.goal.draft.label" placeholder="e.g. Merch" aria-label="Item name" />
                  </label>
                  <label class="cost-input-label">Cost (£)
                    <input v-model="g.goal.draft.cost" type="number" min="0" step="0.01"
                           placeholder="0.00" aria-label="Cost" />
                  </label>
                  <button type="submit" class="btn" :disabled="savingChanges">Add item</button>
                </form>

                <div class="total-saved-panel">
                  <div>
                    <h3>Total saved</h3>
                    <p>Money already put towards this goal.</p>
                  </div>
                  <strong>{{ money(g.goal.initialSaved) }}</strong>
                </div>
                <p class="hint">
                  Ticked items count as bought. Money you set aside counts too, and is treated as paying
                  for ticked items first, so nothing is counted twice.
                </p>
              </div>
            </li>
          </ul>

          <p v-if="upcomingGoals.length" class="goal-summary" :class="{ warn: afterGoals < 0 }">
            Saving for all goals needs {{ money(cycleGoalTotal) }}/pay (about {{ money(monthlyGoalTotal) }}/month), leaving
            <strong>{{ money(afterGoals) }}</strong> spare.
          </p>

          <div class="new-goal-dropdown">
            <button
              class="goal-input-toggle new-goal-toggle"
              type="button"
              :aria-expanded="showNewGoalForm"
              @click="showNewGoalForm = !showNewGoalForm"
            >
              <span>{{ showNewGoalForm ? '−' : '+' }}</span>
              {{ showNewGoalForm ? 'Close' : 'Create a new goal' }}
            </button>
            <form v-if="showNewGoalForm" class="add-row new-goal" @submit.prevent="addGoal">
              <label>Goal name
                <input v-model="newGoal.name" placeholder="e.g. Summer holiday" aria-label="Goal name" required />
              </label>
              <label>Target date
                <input v-model="newGoal.date" type="date" aria-label="Goal date" required />
              </label>
              <button type="submit" class="btn" :disabled="savingChanges">Add goal</button>
            </form>
          </div>
            </div>
          </details>
        </section>

        <!-- Subscriptions and outgoings -->
        <section class="card">
          <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>

          <details class="manage-dropdown collection-dropdown">
            <summary>
              <span class="manage-dropdown-title">Subscriptions <span class="collection-count">({{ subscriptions.length }})</span></span>
              <span class="manage-dropdown-hint">View and manage your recurring subscriptions</span>
              <span class="manage-dropdown-plus" aria-hidden="true">＋</span>
            </summary>
            <div class="collection-content">
              <ul class="rows">
                <li v-for="sub in subscriptions" :key="sub.id">
                  <span>{{ sub.name }}<small>{{ sub.frequency }} · Day {{ sub.day }}</small></span>
                  <span class="row-actions"><strong>{{ money(sub.amount) }}</strong>
                    <button class="delete-btn" type="button" :disabled="savingChanges" @click="deleteSubscription(sub.id)" :aria-label="`Delete ${sub.name}`">Delete</button>
                  </span>
                </li>
              </ul>
              <p v-if="!subscriptions.length" class="empty">No subscriptions yet.</p>

              <details class="manage-dropdown">
                <summary>
                  <span class="manage-dropdown-title">Add a subscription</span>
                  <span class="manage-dropdown-hint">Enter the details for a new recurring payment</span>
                  <span class="manage-dropdown-plus" aria-hidden="true">＋</span>
                </summary>
                <form class="manage-form stacked" @submit.prevent="createSubscription">
                  <label class="field-label">Subscription name
                    <input v-model="newSubscription.name" placeholder="e.g. Netflix" aria-label="Subscription name" />
                  </label>
                  <label class="field-label">Cost (£)
                    <input v-model="newSubscription.cost" type="number" min="0.01" step="0.01" placeholder="e.g. 10.99" aria-label="Subscription cost" />
                  </label>
                  <label class="field-label">Renewal date
                    <input v-model="newSubscription.renewalDate" type="date" aria-label="Renewal date" />
                  </label>
                  <label class="field-label">Frequency
                    <select v-model="newSubscription.frequency" aria-label="Subscription frequency">
                      <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                    </select>
                  </label>
                  <label class="field-label full-field">Category
                    <select v-model="newSubscription.type" aria-label="Subscription category">
                      <option>Entertainment</option><option>Music</option><option>TV &amp; streaming</option>
                      <option>Gaming</option><option>Software</option><option>Fitness</option><option>Other</option>
                    </select>
                  </label>
                  <button class="btn" type="submit" :disabled="savingChanges">Add subscription</button>
                </form>
              </details>
            </div>
          </details>

          <details class="manage-dropdown collection-dropdown">
            <summary>
              <span class="manage-dropdown-title">Outgoings <span class="collection-count">({{ outgoings.length }})</span></span>
              <span class="manage-dropdown-hint">View and manage your regular bills and expenses</span>
              <span class="manage-dropdown-plus" aria-hidden="true">＋</span>
            </summary>
            <div class="collection-content">
              <ul class="rows">
                <li v-for="item in outgoings" :key="item.id">
                  <span>{{ item.name }}<small>{{ item.frequency }}<template v-if="item.renewalDate"> · {{ formatShort(item.renewalDate) }}</template></small></span>
                  <span class="row-actions"><strong>{{ money(item.amount) }}</strong>
                    <button class="delete-btn" type="button" :disabled="savingChanges" @click="deleteOutgoing(item.id)" :aria-label="`Delete ${item.name}`">Delete</button>
                  </span>
                </li>
              </ul>
              <p v-if="!outgoings.length" class="empty">No outgoing bills yet.</p>

              <details class="manage-dropdown">
                <summary>
                  <span class="manage-dropdown-title">Add an outgoing</span>
                  <span class="manage-dropdown-hint">Add a bill or regular expense</span>
                  <span class="manage-dropdown-plus" aria-hidden="true">＋</span>
                </summary>
                <form class="manage-form stacked" @submit.prevent="createOutgoing">
                  <label class="field-label">Bill name
                    <input v-model="newOutgoing.name" placeholder="e.g. Rent or phone bill" aria-label="Outgoing name" />
                  </label>
                  <label class="field-label">Cost (£)
                    <input v-model="newOutgoing.cost" type="number" min="0.01" step="0.01" placeholder="e.g. 650.00" aria-label="Outgoing cost" />
                  </label>
                  <label class="field-label">Due date
                    <input v-model="newOutgoing.renewalDate" type="date" aria-label="Outgoing due date" />
                  </label>
                  <label class="field-label">Frequency
                    <select v-model="newOutgoing.frequency" aria-label="Outgoing frequency">
                      <option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                    </select>
                  </label>
                  <button class="btn" type="submit" :disabled="savingChanges">Add outgoing</button>
                </form>
              </details>
            </div>
          </details>
        </section>
      </div>
    </template>

    <!-- ===================== SPENDING ===================== -->
    <template v-else-if="tab === 'spending'">
      <section class="card month-card">
        <div class="month-nav">
          <button class="nav-btn" @click="shiftMonth(-1)" aria-label="Previous month">‹</button>
          <div class="month-title">
            <strong>{{ monthLabel }}</strong>
            <span v-if="isLastMonth" class="pill">Last month</span>
          </div>
          <button class="nav-btn" :disabled="!canGoNext" @click="shiftMonth(1)" aria-label="Next month">›</button>
        </div>

        <p class="spent-line">
          <strong>{{ money(totalSpent) }}</strong> spent of {{ money(totalBudget) }} budgeted
        </p>
        <div class="progress big">
          <span :class="totalSpent > totalBudget ? 'fill over' : 'fill ok'" :style="{ width: totalWidth + '%' }"></span>
        </div>

        <p v-if="!monthTransactions.length" class="empty">No transactions for this month yet.</p>
        <p v-else-if="overCategories.length" class="goal-summary warn">
          You went over budget in <strong>{{ overCategories.length }}
          {{ overCategories.length === 1 ? 'area' : 'areas' }}</strong>
          ({{ overCategories.map((s) => s.cat.name).join(', ') }}), by
          <strong>{{ money(overTotal) }}</strong> in total.
        </p>
        <p v-else class="goal-summary">Every area stayed within budget. Nice work.</p>
      </section>

      <div class="columns">
        <!-- Categories -->
        <section class="card">
          <h2>By category</h2>
          <ul class="cats">
            <li v-for="s in categoryStats" :key="s.cat.id" class="cat">
              <div class="cat-head">
                <span class="cat-icon" aria-hidden="true">{{ s.cat.icon }}</span>
                <div class="cat-title">
                  <strong>{{ s.cat.name }}</strong>
                  <small>{{ money(s.spent) }} of {{ money(s.budget) }}</small>
                </div>
                <span class="status" :class="s.status">{{ statusLabel(s) }}</span>
              </div>
              <div class="progress">
                <span class="fill" :class="s.status" :style="{ width: s.width + '%' }"></span>
              </div>
              <label class="budget-edit">
                Monthly budget £
                <input type="number" min="0" step="5" v-model.number="s.cat.budget" />
              </label>
            </li>
          </ul>
        </section>

        <!-- Transactions -->
        <section class="card">
          <h2>Transactions</h2>

          <div class="chips">
            <button class="chip" :class="{ active: categoryFilter === 'all' }"
                    @click="categoryFilter = 'all'">All</button>
            <button v-for="c in categories" :key="c.id" class="chip"
                    :class="{ active: categoryFilter === c.id }" @click="categoryFilter = c.id">
              {{ c.icon }} {{ c.name }}
            </button>
          </div>

          <div class="tx-scroll">
            <ul class="tx-list">
              <li v-for="t in shownTransactions" :key="t.id">
                <span class="cat-icon small" aria-hidden="true">{{ categoryById(t.category).icon }}</span>
                <span class="tx-main">
                  <strong>{{ t.description }}</strong>
                  <small>{{ formatShort(t.date) }} · {{ categoryById(t.category).name }}</small>
                </span>
                <span class="tx-amount">{{ money(t.amount) }}</span>
                <button class="icon-btn" @click="removeTransaction(t.id)"
                        :aria-label="`Remove ${t.description}`">✕</button>
              </li>
            </ul>
            <p v-if="!shownTransactions.length" class="empty">No transactions to show.</p>
          </div>

          <form class="tx-form" @submit.prevent="addTransaction">
            <input v-model="newTx.description" placeholder="What was it?" aria-label="Description" />
            <input v-model="newTx.amount" type="number" min="0" step="0.01" placeholder="£" aria-label="Amount" />
            <select v-model="newTx.category" aria-label="Category">
              <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
            <input v-model="newTx.date" type="date" :min="monthStartISO" :max="monthEndISO" aria-label="Date" />
            <button type="submit" class="btn">Add transaction</button>
          </form>
        </section>
      </div>
    </template>

    <!-- ===================== OVERVIEW ===================== -->
    <template v-else-if="tab === 'overview'">
      <OverviewPage />
    </template>


    <!-- ===================== PORTFOLIO ===================== -->
    <template v-else-if="tab === 'portfolio'">
      <InvestmentsPage />
    </template>


    <!-- ===================== SAVINGS ===================== -->
    <template v-else-if="tab === 'savings'">
      <div class="sv-wrap">
        <header class="card sv-top">
          <div>
            <h2>Savings</h2>
            <p class="sv-subtitle">Your savings accounts and how close you are to each goal</p>
          </div>
          <button class="btn" type="button" @click="showSavingsForm = !showSavingsForm"
                  :aria-expanded="showSavingsForm">
            {{ showSavingsForm ? 'Cancel' : '+ Add savings account' }}
          </button>
        </header>

        <p v-if="savingsActionError" class="action-error" role="alert">{{ savingsActionError }}</p>

        <!-- Add account form -->
        <form v-if="showSavingsForm" class="card sv-add-form" @submit.prevent="createSavingsAccount">
          <h3>New savings account</h3>
          <label class="sv-full">Account name
            <input v-model="newSavings.name" placeholder="e.g. Lloyds - General Saver" maxlength="100" />
          </label>
          <label>Interest rate (% per year)
            <input v-model="newSavings.rate" type="number" min="0" step="0.01" placeholder="e.g. 4.5" />
          </label>
          <label>Amount saved so far (£)
            <input v-model="newSavings.saved" type="number" min="0" step="0.01" placeholder="0.00" />
          </label>
          <label class="sv-full">Saving goal (£)
            <input v-model="newSavings.goal" type="number" min="0" step="0.01" placeholder="e.g. 5000" />
          </label>
          <button class="btn sv-full" type="submit" :disabled="savingsBusy">Add account</button>
        </form>

        <p v-if="savingsLoading" class="card sv-message">Loading your savings…</p>
        <section v-else-if="savingsLoadError" class="card sv-message" role="alert">
          <p>{{ savingsLoadError }}</p>
          <button class="btn" type="button" @click="loadSavings">Try again</button>
        </section>

        <template v-else>
          <!-- Summary -->
          <section class="sv-summary">
            <div class="sv-summary-card">
              <p class="sv-summary-label">Total saved</p>
              <strong>{{ money(totalSavingsSaved) }}</strong>
              <p class="sv-summary-detail">across {{ savingsAccounts.length }} {{ savingsAccounts.length === 1 ? 'account' : 'accounts' }}</p>
            </div>
            <div class="sv-summary-card">
              <p class="sv-summary-label">Total goal</p>
              <strong>{{ money(totalSavingsGoal) }}</strong>
              <p class="sv-summary-detail">{{ money(Math.max(0, totalSavingsGoal - totalSavingsSaved)) }} to go</p>
            </div>
            <div class="sv-summary-card">
              <p class="sv-summary-label">Est. interest / year</p>
              <strong>{{ money(savingsYearlyInterest) }}</strong>
              <p class="sv-summary-detail">at current balances</p>
            </div>
          </section>

          <p v-if="!savingsAccounts.length" class="card sv-message empty">
            No savings accounts yet. Use “Add savings account” to create your first one.
          </p>

          <!-- Accounts -->
          <section class="sv-accounts">
            <article v-for="a in savingsAccounts" :key="a.id" class="card sv-account"
                     :class="{ complete: savingsComplete(a) }">
              <div class="sv-account-head">
                <div class="sv-account-title">
                  <strong>{{ a.name }}</strong>
                  <small>Interest rate: {{ rateLabel(a.rate) }}</small>
                </div>
                <button class="delete-btn" type="button" :disabled="savingsBusy"
                        @click="deleteSavingsAccount(a)" :aria-label="`Delete ${a.name}`">Delete</button>
              </div>

              <div class="sv-ring-row">
                <div class="sv-ring" role="progressbar" :aria-valuenow="Math.round(ringProgress(a))"
                     aria-valuemin="0" aria-valuemax="100" :aria-label="`${a.name} progress`">
                  <svg viewBox="0 0 120 120">
                    <circle class="sv-ring-track" cx="60" cy="60" :r="RING_RADIUS" />
                    <circle class="sv-ring-fill" cx="60" cy="60" :r="RING_RADIUS"
                            :stroke-dasharray="RING_CIRCUMFERENCE" :stroke-dashoffset="ringOffset(a)" />
                  </svg>
                  <div class="sv-ring-label">
                    <strong>{{ Math.round(ringProgress(a)) }}%</strong>
                    <small>{{ savingsComplete(a) ? 'Goal reached' : 'of goal' }}</small>
                  </div>
                </div>

                <dl class="sv-figures">
                  <div><dt>Saved</dt><dd>{{ money(a.saved) }}</dd></div>
                  <div><dt>Saving goal</dt><dd>{{ a.goal > 0 ? money(a.goal) : 'Not set' }}</dd></div>
                  <div v-if="a.goal > 0 && !savingsComplete(a)"><dt>Still to save</dt><dd>{{ money(savingsRemaining(a)) }}</dd></div>
                  <div><dt>Interest / year</dt><dd>{{ money((a.saved * a.rate) / 100) }}</dd></div>
                </dl>
              </div>

              <form class="sv-adjust" @submit.prevent="adjustSavingsBalance(a, 1)">
                <input v-model="savingsDrafts[a.id]" type="number" min="0" step="0.01"
                       placeholder="Amount, £" :aria-label="`Amount to add to or remove from ${a.name}`" />
                <button type="submit" class="btn" :disabled="savingsBusy">Add</button>
                <button type="button" class="btn sv-btn-secondary" :disabled="savingsBusy"
                        @click="adjustSavingsBalance(a, -1)">Remove</button>
              </form>

              <button class="link-btn sv-history-toggle" type="button"
                      :aria-expanded="!!savingsHistoryOpen[a.id]" @click="toggleSavingsHistory(a)">
                {{ savingsHistoryOpen[a.id] ? 'Hide history' : 'Show history' }}
              </button>

              <div v-if="savingsHistoryOpen[a.id]" class="sv-history">
                <p v-if="savingsHistoryLoading[a.id] && !savingsHistory[a.id]" class="sv-history-empty">Loading history…</p>
                <p v-else-if="!(savingsHistory[a.id] || []).length" class="sv-history-empty">
                  No deposits or withdrawals recorded yet.
                </p>
                <ul v-else class="sv-history-list">
                  <li v-for="t in savingsHistory[a.id]" :key="t.id">
                    <span class="sv-history-main">
                      <strong>{{ t.reason || (t.amount > 0 ? 'Deposit' : 'Withdrawal') }}</strong>
                      <small>{{ formatDateTime(t.date) }}</small>
                    </span>
                    <span class="sv-history-amount" :class="t.amount > 0 ? 'in' : 'out'">
                      {{ t.amount > 0 ? '+' : '−' }}{{ money(Math.abs(t.amount)) }}
                    </span>
                  </li>
                </ul>
              </div>
            </article>
          </section>
        </template>
      </div>
    </template>
    </template>
  </main>
</template>

<style scoped>
.dashboard {
  --bg: #f7f5ef;
  --card: #ffffff;
  --text: #111827;
  --muted: #6b7280;
  --border: #e5e7eb;
  --blue: #1e3a5f;
  --green: #1e3a5f;
  --orange: #f59e0b;
  --red: #dc2626;

  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  box-sizing: border-box;
}

.dashboard *,
.dashboard *::before,
.dashboard *::after {
  box-sizing: border-box;
}

.top,
.hero,
.tabs,
.stats,
.month-card,
.columns {
  max-width: 1100px;
  margin-left: auto;
  margin-right: auto;
}

.hero {
    max-width: 1100px;
  margin-left: auto;
  margin-right: auto;
  border: 3px solid var(--border);
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 16px;
  background: var(--card);
  border-radius: 16px;
  padding: 18px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}

.top-copy {
  flex-shrink: 0;
}

.top h1 {
  margin: 0;
  font-size: 1.6rem;
}

.subtitle {
  margin: 4px 0 0;
  color: var(--muted);
}

.tabs {
  display: flex;
  gap: 6px;
  height: 80px;
  width: 560px;
  max-width: 55%;
  margin: 0 0 0 auto;
  padding: 5px;
  border-radius: 8px;
}

.card {
  background: var(--card);
  border-radius: 16px;
  padding: 18px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}

/* Keep loading/error panels aligned with the dashboard content. */
.load-message {
  width: calc(100% - 32px);
  max-width: 1500px;
  margin: 0 auto 16px;
}
.load-message .btn {
  width: 100%;
}

.label {
  margin: 0;
  font-size: 0.85rem;
  color: var(--muted);
}
.empty {
  color: var(--muted);
}
h2 {
  margin: 0 0 12px;
  font-size: 1.1rem;
}
h2.spaced {
  margin-top: 24px;
}
.sub-head {
  margin: 16px 0 4px;
  font-size: 0.85rem;
  color: var(--muted);
  font-weight: 600;
}

/* Hero */
.hero {
  margin-bottom: 16px;
  background: linear-gradient(135deg, #1e3a5f, #3b6ea5);
  color: #fff;
}
.hero .label,
.hero .hero-note {
  color: rgba(255, 255, 255, 0.85);
}
.hero.negative {
  background: linear-gradient(135deg, #b91c1c, #ef4444);
}
.hero-amount {
  margin: 6px 0 2px;
  font-size: clamp(2rem, 8vw, 3rem);
  font-weight: 700;
  line-height: 1.1;
}
.hero-note {
  margin: 0 0 16px;
  font-size: 0.9rem;
}

.bar {
  display: flex;
  height: 12px;
  border: 3px solid #0a0a0a;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.25);
}
.seg.subs { background: #0f2238; }
.seg.out { background: #4d7fb5; }
.seg.goals { background: #97daf4; }
.seg.avail { background: #e8dcc0; }

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  font-size: 0.8rem;
}
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border: 1px solid #000000;
  border-radius: 50%;
  flex-shrink: 0;
}
.dot.subs { background: #0f2238; }
.dot.out { background: #5f8ab9; }
.dot.goals { background: #97daf4; }
.dot.avail { background: #e8dcc0; }

/* Tabs */
.tabs button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  padding: 10px 1px;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.tabs button.active {
  background: var(--card);
  color: var(--text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}

.hide-sm {
  display: none;
}

/* Stats */
/* Three wide summary cards */
.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  width: 100%;
  margin-bottom: 16px;
  align-items: stretch;
}

.stats .stat {
  width: 100%;
  min-width: 0;
  min-height: 150px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 22px;
}

.stat .label {
  margin: 0 0 8px;
}

.stat-amount {
  margin: 4px 0 0;
  font-size: 1.7rem;
  font-weight: 700;
}

/* Columns */
.columns {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}

/* Progress bars */
.progress {
  display: flex;
  height: 10px;
  margin: 10px 0 6px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}
.progress.big {
  height: 14px;
}
.progress span {
  display: block;
  height: 100%;
  transition: width 0.3s;
}
.progress .bought,
.progress .fill.ok {
  background: var(--blue);
}
.progress .set-aside {
  background: #527bb0;
}
.progress .fill {
  border-radius: 999px;
}
.progress .fill.near {
  background: var(--orange);
}
.progress .fill.over {
  background: var(--red);
}
.goal .progress .bought {
  background: #1e3a5f;
}

/* Goals */
.goal-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 24px;
}
.goal-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.goal-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 12px;
  background: #1e3a5f;
  font-size: 1.3rem;
}
.goal-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.goal-title small,
.rows small {
  color: var(--muted);
}
.goal-target {
  font-weight: 600;
}
.goal-foot {
  margin: 0;
  font-size: 0.85rem;
  color: var(--muted);
}
.goal-sub {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}
.save-row {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}
.save-row input {
  flex: 1;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  font: inherit;
}
.link-btn {
  margin-top: 10px;
  padding: 0;
  border: none;
  background: none;
  color: var(--blue);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.goal-summary {
  margin: 18px 0 0;
  padding: 12px;
  border-radius: 12px;
  background: #1e3a5f;
  color: #fff;
  font-size: 0.9rem;
}
.goal-summary.warn {
  background: #1e3a5f;
  color: #991b1b;
}

/* Checklist */
.checklist {
  margin-top: 10px;
  padding: 12px;
  border-radius: 12px;
  background: #1e3a5f;
}
.checklist ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.checklist li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}
.checklist li label {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  cursor: pointer;
}
.checklist input[type='checkbox'] {
  width: 20px;
  height: 20px;
  accent-color: var(--green);
}
.checklist li.done .item-label {
  text-decoration: line-through;
  color: var(--muted);
}
.item-cost {
  font-weight: 600;
}
.contrib-list li {
  justify-content: space-between;
}
.contrib-list li span {
  flex: 1;
  color: var(--muted);
}
.hint {
  margin: 12px 0 0;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--muted);
}
.icon-btn {
  padding: 4px 6px;
  border: none;
  background: none;
  color: var(--muted);
  font-size: 0.85rem;
  cursor: pointer;
}
.icon-btn:hover {
  color: var(--red);
}

.add-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.add-row input {
  flex: 1 1 120px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  font: inherit;
}
.add-row input[type='number'] {
  flex: 0 1 90px;
}
.btn {
  padding: 10px 16px;
  border: none;
  border-radius: 10px;
  background: var(--blue);
  color: #fff;
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.new-goal {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}


.manage-heading, .row-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.manage-heading .label { margin: 0; }
.manage-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.manage-form.stacked { display: grid; grid-template-columns: 1fr 1fr; padding: 12px 0 18px; border-bottom: 1px solid var(--border); }
.manage-form.stacked h3 { grid-column: 1 / -1; margin: 0; font-size: .95rem; }
.manage-form input, .manage-form select { min-width: 0; width: 100%; padding: 9px; border: 1px solid var(--border); border-radius: 9px; background: #fff; font: inherit; }
.manage-form label { display: flex; flex-direction: column; gap: 4px; color: var(--muted); font-size: .8rem; }
.manage-form .btn { grid-column: 1 / -1; }
.delete-btn { border: 1px solid #fecaca; color: #b91c1c; background: #fff; border-radius: 7px; padding: 5px 8px; cursor: pointer; font: inherit; font-size: .8rem; }
.delete-btn:disabled, .btn:disabled { opacity: .55; cursor: wait; }
.action-error { padding: 9px; color: #991b1b; background: #fee2e2; border-radius: 8px; }
@media (max-width: 560px) { .manage-form.stacked { grid-template-columns: 1fr; } }

/* Lists */
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
.rows li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.rows li:last-child {
  border-bottom: none;
}
.rows li > span:first-child {
  display: flex;
  flex-direction: column;
}
.rows .row-name {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 4px;
}
.row-name small {
  margin-left: 6px;
}

/* Spending tab */
.month-card {
  margin-bottom: 16px;
}
.month-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.month-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 1.1rem;
}
.pill {
  padding: 2px 10px;
  border-radius: 999px;
  background: #eff6ff;
  color: var(--green);
  font-size: 0.75rem;
  font-weight: 600;
}
.nav-btn {
  width: 36px;
  height: 36px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
}
.nav-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.spent-line {
  margin: 0;
}

.cats {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 22px;
}
.cat-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.cat-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 12px;
  background: #f1f5f9;
  font-size: 1.3rem;
}
.cat-icon.small {
  width: 34px;
  height: 34px;
  font-size: 1.05rem;
}
.cat-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.cat-title small,
.tx-main small {
  color: var(--muted);
}
.status {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}
.status.ok {
  background: #f0fdf4;
  color: #1e3a5f;
}
.status.near {
  background: #fffbeb;
  color: #92400e;
}
.status.over {
  background: #fef2f2;
  color: #991b1b;
}
.budget-edit {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  color: var(--muted);
}
.budget-edit input {
  width: 80px;
  padding: 4px 6px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
}

.tx-scroll {
  max-height: 420px;
  overflow-y: auto;
}
.tx-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.tx-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.tx-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.tx-amount {
  font-weight: 600;
}
.tx-form {
  display: grid;
  grid-template-columns: 1fr 100px;
  gap: 8px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.tx-form input,
.tx-form select {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  font: inherit;
}
.tx-form .btn {
  grid-column: 1 / -1;
}

/* Invest tab */
.intro {
  margin: 0 0 12px;
  color: var(--muted);
}
.warn-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: #fef2f2;
  color: #991b1b;
  font-size: 0.9rem;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}
.chip {
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: #fff;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}
.chip.active {
  background: var(--green);
  border-color: var(--green);
  color: #fff;
}

.buckets {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 18px;
}
.bucket-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bucket-head .dot {
  margin-right: 0;
}
.bucket-amt {
  margin-left: auto;
  font-weight: 600;
}
.bucket-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 6px 0 2px;
}
.bucket-controls input[type='range'] {
  flex: 1;
  min-width: 0;
}
.pct {
  width: 3rem;
  text-align: right;
  font-weight: 600;
}
.tip {
  display: block;
  color: var(--muted);
}
.rate {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 0.8rem;
  color: var(--muted);
}
.rate input {
  width: 64px;
  padding: 4px 6px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
}
.total {
  margin: 18px 0 0;
  font-weight: 600;
  color: var(--green);
}
.total.warn {
  color: var(--red);
}

.horizons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 16px;
}
.horizon {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border: 2px solid var(--border);
  border-radius: 12px;
  background: #fff;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.horizon strong {
  font-size: 1.15rem;
}
.horizon small {
  color: var(--muted);
  font-size: 0.75rem;
}
.horizon em {
  color: var(--green);
  font-style: normal;
  font-weight: 600;
}
.horizon.active {
  border-color: var(--green);
  background: #1e3a5f;
}

.chart-wrap svg {
  display: block;
  width: 100%;
  height: auto;
}
.grid { stroke: var(--border); stroke-width: 1; }
.axis { fill: var(--muted); font-size: 11px; }
.area { fill: rgba(37, 99, 235, 0.12); }
.line-value { fill: none; stroke: var(--green); stroke-width: 2.5; stroke-linejoin: round; }
.line-contrib { fill: none; stroke: var(--muted); stroke-width: 2; stroke-dasharray: 5 4; }
.chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 8px 0 16px;
  padding: 0;
  list-style: none;
  font-size: 0.8rem;
  color: var(--muted);
}
.swatch {
  display: inline-block;
  width: 22px;
  height: 0;
  margin-right: 6px;
  vertical-align: middle;
  border-top: 3px solid var(--green);
}
.swatch.dashed {
  border-top: 2px dashed var(--muted);
}
.disclaimer {
  margin: 14px 0 0;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--muted);
}

/* Small phones keep tabs compact; wider screens show the Premium pill */
@media (min-width: 600px) {
  .hide-sm {
    display: inline;
  }
  .pro {
    display: inline;
  }
  .pro-icon {
    display: none;
  }
}

/* Tablet and desktop */
@media (min-width: 768px) {
  .dashboard {
    padding: 32px;
  }
  @media (max-width: 767px) {
  .stats {
    grid-template-columns: 1fr;
  }
}
  .columns {
    grid-template-columns: 3fr 2fr;
    align-items: start;
  }
  .columns.invest {
    grid-template-columns: 2fr 3fr;
  }
  .card {
    padding: 24px;
  }
  .tabs {
    max-width: 560px;
    margin-left: max(0px, calc((100% - 1100px) / 2));
    margin-right: auto;
  }
  .horizons {
    grid-template-columns: repeat(4, 1fr);
  }
  .tx-form {
    grid-template-columns: 1fr 100px;
  }
}
@media (max-width: 767px) {
  .top {
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
  }

  .tabs {
    width: 100%;
    max-width: 100%;
    margin: 0;
  }
}


/* -------------------------------------------------------------------------
   Dashboard polish: clearer goal cards and cleaner entry forms
   ------------------------------------------------------------------------- */
.goal-list {
  gap: 14px;
}
.goal-list > .goal {
  min-width: 0;
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 15px;
  background: linear-gradient(180deg, #ffffff 0%, #fbfdfb 100%);
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.045);
}
.goal-head {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
}
.goal-head .goal-title {
  width: 100%;
  min-width: 0;
  flex: initial;
  overflow-wrap: anywhere;
}
.goal-head .goal-title strong {
  display: block;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.goal-head .goal-delete {
  grid-column: 2 / -1;
  justify-self: end;
  width: auto;
  min-width: 110px;
  white-space: nowrap;
}
.goal-icon {
  width: 44px;
  height: 44px;
  border: 1px solid #dcfce7;
  border-radius: 13px;
  background: #f0fdf4;
}
.goal-title {
  gap: 4px;
  padding-top: 2px;
}
.goal-title strong {
  font-size: 1rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.goal-title small {
  font-size: .78rem;
}
.goal-target {
  flex-shrink: 0;
  padding: 6px 9px;
  border: 1px solid #dcfce7;
  border-radius: 999px;
  background: #f0f3fd;
  color: #1e3a5f;
  font-size: .86rem;
}
.goal > .progress {
  height: 9px;
  margin: 14px 0 8px;
}
.goal-foot {
  font-size: .82rem;
  line-height: 1.5;
}
.goal-sub {
  margin-top: 4px;
  font-size: .76rem;
}
.save-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  margin-top: 14px;
}
.save-row input,
.add-row input,
.manage-form input,
.manage-form select {
  min-height: 42px;
  border: 1px solid #d7e1da;
  border-radius: 9px;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.dashboard input:focus,
.dashboard select:focus {
  outline: none;
  border-color: #1e3a5f;
  box-shadow: 0 0 0 3px rgba(35, 131, 75, .12);
}
.save-row .btn {
  min-width: 126px;
}
.goal > .link-btn {
  margin-top: 12px;
  padding: 5px 0;
}
.checklist {
  min-width: 0;
  margin-top: 14px;
  padding: 16px;
  border: 1px solid #e1e9e3;
  border-radius: 14px;
  background: #f8fbf9;
}
.checklist-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
.checklist-heading h3,
.total-saved-panel h3 {
  margin: 0;
  color: #1f2937;
  font-size: .92rem;
}
.checklist-heading p,
.total-saved-panel p {
  margin: 3px 0 0;
  color: #4970a4;
  font-size: .78rem;
}
.item-count {
  padding: 5px 9px;
  border-radius: 999px;
  background: #e8f5ec;
  color: #1e3a5f;
  font-size: .75rem;
  font-weight: 700;
}
.checklist ul.checklist-items {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.checklist ul.checklist-items li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 30px;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 12px 4px;
  border-bottom: 1px solid #e3ebe5;
}
.checklist ul.checklist-items li label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  width: 100%;
  cursor: pointer;
}
.checklist ul.checklist-items input[type='checkbox'] {
  display: block;
  flex: 0 0 18px;
  width: 18px;
  min-width: 18px;
  height: 18px;
  margin: 0;
  accent-color: #1e3a5f;
}
.item-label {
  display: block;
  min-width: 0;
  overflow-wrap: break-word;
  word-break: normal;
  line-height: 1.4;
}
.item-cost {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: .88rem;
  font-weight: 700;
}
.checklist li.done .item-label {
  text-decoration: line-through;
  color: #1e3a5f;
}
.checklist .icon-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 7px;
  color: #1e3a5f;
}
.checklist .icon-btn:hover {
  background: #feecec;
  color: #b91c1c;
}
.checklist-empty {
  margin: 0;
  padding: 14px;
  border: 1px dashed #cbd8ce;
  border-radius: 9px;
  color: #1e3a5f;
  font-size: .84rem;
  text-align: center;
}
.checklist .checklist-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px auto;
  align-items: end;
  gap: 10px;
  margin-top: 14px;
}
.checklist .checklist-add label {
  display: grid;
  gap: 5px;
  min-width: 0;
  color: #1e3a5f;
  font-size: .75rem;
  font-weight: 600;
}
.checklist .checklist-add input {
  width: 100%;
  min-width: 0;
  min-height: 42px;
  padding: 9px 11px;
  border: 1px solid #d7e1da;
  border-radius: 9px;
  background: #fff;
  font: inherit;
  font-weight: 400;
}
.checklist .checklist-add .btn {
  min-height: 42px;
  border-radius: 9px;
}
.total-saved-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  padding: 13px 15px;
  border: 1px solid #d8eadc;
  border-radius: 11px;
  background: #eff8f1;
}
.total-saved-panel > strong {
  color: #1e3a5f;
  font-size: 1.1rem;
  white-space: nowrap;
}
.checklist .hint {
  margin-top: 10px;
}
.goal-summary {
  line-height: 1.5;
}
.new-goal {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(145px, .8fr);
  gap: 9px;
  margin-top: 18px;
  padding: 16px;
  border: 1px dashed #b7d9c2;
  border-radius: 13px;
  background: #f8fcf9;
}
.new-goal .btn {
  grid-column: 1 / -1;
}

/* Subscription and outgoing lists */
.rows li {
  gap: 12px;
  padding: 12px 10px;
  border: 1px solid #edf0ee;
  border-radius: 10px;
  background: #fff;
  margin-bottom: 8px;
}
.rows li:last-child {
  border-bottom: 1px solid #edf0ee;
  margin-bottom: 0;
}
.rows li > span:first-child {
  min-width: 0;
  gap: 4px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.rows small {
  font-size: .75rem;
  font-weight: 400;
}
.row-actions {
  flex-shrink: 0;
}
.row-actions strong {
  white-space: nowrap;
  font-size: .9rem;
}
.delete-btn {
  padding: 6px 9px;
  border-radius: 8px;
  transition: background .15s ease, border-color .15s ease;
}
.delete-btn:hover {
  border-color: #fca5a5;
  background: #fef2f2;
}

/* Compact disclosure panels keep the dashboard tidy until a form is needed. */
.manage-dropdown {
  margin-top: 14px;
  border: 1px solid #dce9df;
  border-radius: 12px;
  background: #fbfefc;
  overflow: hidden;
}
.collection-dropdown { margin-top: 12px; }
.collection-dropdown:first-of-type { margin-top: 0; }
.collection-count { color: #718078; font-weight: 600; }
.collection-content { padding: 0 14px 14px; }
.collection-content > .rows { margin-bottom: 8px; }
.collection-content > .manage-dropdown { margin-top: 10px; }
.collection-content > .empty { margin: 10px 0; }
.manage-dropdown > summary {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 34px;
  align-items: center;
  gap: 3px 12px;
  min-height: 62px;
  padding: 12px 14px;
  cursor: pointer;
  list-style: none;
}
.manage-dropdown > summary::-webkit-details-marker { display: none; }
.manage-dropdown > summary::marker { content: ''; }
.manage-dropdown-title {
  color: #1f2937;
  font-size: .9rem;
  font-weight: 700;
}
.manage-dropdown-hint {
  grid-column: 1;
  color: #1e3a5f;
  font-size: .75rem;
}
.manage-dropdown-plus {
  grid-column: 2;
  grid-row: 1 / span 2;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: #1e3a5f;
  color: #eaf7ee;
  font-size: 1.25rem;
  transition: transform .18s ease;
}
.manage-dropdown[open] > summary {
  border-bottom: 1px solid #e3eee6;
  background: #f4f7fa;
}
.manage-dropdown[open] .manage-dropdown-plus { transform: rotate(45deg); }
.manage-dropdown .manage-form.stacked {
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 14px;
}
.field-label {
  display: flex;
  flex-direction: column;
  color: #1e3a5f;
  font-size: .76rem;
  font-weight: 600;
  height: 100%;
  max-height: 60px;
}
.field-label input,
.field-label select { width: 100%; min-width: 0; }
.manage-form .full-field { grid-column: 1 / -1; }
.manage-form.stacked > .field-label:not(.full-field) { grid-column: span 1; }

/* Form panels use a consistent two-column layout with clear labels. */
.manage-form.stacked {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
  padding: 14px;
  border: 1px solid #e7eee9;
  border-radius: 13px;
  background: #f8fbf9;
}
.manage-form.stacked h3 {
  margin: 0 0 2px;
  color: #1e3a5f;
  font-size: .92rem;
  font-weight: 700;
}
.manage-form.stacked > input,
.manage-form.stacked > select,
.manage-form.stacked > label {
  min-width: 0;
  grid-column: span 1;
}
.manage-form.stacked > label {
  gap: 6px;
  color: #526158;
  font-size: .76rem;
  font-weight: 600;
}
.manage-form.stacked > label input {
  width: 100%;
  color: var(--text);
  font-weight: 400;
}
.manage-form.stacked > input:nth-of-type(1) {
  grid-column: 1 / -1;
}
.manage-form.stacked > label {
  grid-column: 1 / -1;
}
.manage-form.stacked > input:last-of-type:not(:nth-of-type(1)) {
  grid-column: 1 / -1;
}
.manage-form.stacked > .btn {
  min-height: 43px;
  margin-top: 2px;
  border-radius: 9px;
  grid-column: 1 / -1;
}
.manage-form.stacked input::placeholder {
  color: #9ca3af;
}
.action-error {
  margin: 0 0 12px;
  line-height: 1.45;
}

@media (max-width: 560px) {
  .goal-list > .goal {
    padding: 13px;
  }
  .goal-target {
    padding: 5px 7px;
    font-size: .78rem;
  }
  .goal-head {
    grid-template-columns: 40px minmax(0, 1fr);
  }
  .goal-head .goal-target {
    grid-column: 2;
    grid-row: 2;
    justify-self: start;
  }
  .goal-head .goal-delete {
    grid-column: 2;
    grid-row: 3;
    justify-self: start;
  }
  .save-row {
    grid-template-columns: 1fr;
  }
  .save-row .btn {
    width: 100%;
  }
  .checklist .checklist-add {
    grid-template-columns: minmax(0, 1fr) 92px;
  }
  .checklist .checklist-add .btn {
    grid-column: 1 / -1;
    width: 100%;
  }
  .checklist ul.checklist-items li {
    grid-template-columns: minmax(0, 1fr) auto 28px;
    gap: 8px;
  }
  .new-goal {
    grid-template-columns: 1fr;
  }
  .new-goal .btn {
    grid-column: auto;
  }
  .manage-form.stacked {
    grid-template-columns: 1fr;
  }
  .manage-form.stacked > input,
  .manage-form.stacked > select,
  .manage-form.stacked > label,
  .manage-form.stacked > input:nth-of-type(1),
  .manage-form.stacked > input:last-of-type:not(:nth-of-type(1)) {
    grid-column: 1;
  }
  .rows li {
    align-items: flex-start;
    padding: 11px 8px;
  }
  .row-actions {
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
  }
}


/* Collapsible goal input panels */
.new-goal-dropdown {
  margin-top: 18px;
}
.goal-input-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  min-height: 46px;
  padding: 11px 15px;
  border: 1px solid #cfe4d5;
  border-radius: 11px;
  background: #f3faf5;
  color: #1e3a5f;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
  transition: background .18s ease, border-color .18s ease, transform .18s ease;
}
.goal-input-toggle:hover {
  background: #e8f5ec;
  border-color: #9bc9a9;
}
.goal-input-toggle > span {
  display: inline-grid;
  place-items: center;
  width: 23px;
  height: 23px;
  border-radius: 50%;
  background: #d4edf7;
  font-size: 1.15rem;
  line-height: 1;
}
.new-goal-toggle {
  border-style: dashed;
}
.new-goal {
  margin-top: 10px;
}
.new-goal label,
.checklist-add label {
  display: grid;
  gap: 6px;
  color: #52645a;
  font-size: .82rem;
  font-weight: 600;
}
.new-goal label input,
.checklist-add label input {
  width: 100%;
  min-width: 0;
}
.checklist .goal-input-toggle {
  margin: 12px 0;
}
.checklist .checklist-add {
  margin-top: 0;
}
@media (max-width: 560px) {
  .new-goal label,
  .checklist-add label {
    grid-column: 1 / -1;
  }
}

/* More compact dashboard layout */
@media (min-width: 768px) {
  .dashboard {
    padding: 24px;
  }

  .top,
  .hero,
  .tabs,
  .stats,
  .month-card,
  .columns {
    max-width: 1200px;
  }

  .card {
    padding: 18px;
    border-radius: 14px;
  }

  .columns {
    gap: 12px;
  }

  .stats {
    gap: 10px;
    margin-bottom: 12px;
  }

  .top {
    padding: 16px;
    margin-bottom: 12px;
  }

  .hero {
    margin-bottom: 12px;
  }

  h2 {
    font-size: 1rem;
    margin-bottom: 10px;
  }

  .goal-list {
    gap: 14px;
  }

  .goal-icon {
    width: 36px;
    height: 36px;
    font-size: 1.1rem;
  }

  .save-row {
    margin-top: 8px;
  }

  .manage-form.stacked {
    gap: 7px;
    padding: 10px 0 14px;
  }

  .manage-form input,
  .manage-form select {
    padding: 8px;
  }

  .btn {
    padding: 8px 12px;
    font-size: 0.9rem;
  }
}

/* Centre and tidy the three summary cards */
.stats .stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 115px;
  gap: 6px;
}

/* Keep the income heading centred, with Change at the right */
.stat-heading {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 28px;
}

.stat-heading .label {
  text-align: center;
}

.stat-amount {
  margin: 2px 0 0;
  font-size: 1.5rem;
  font-weight: 700;
  text-align: center;
}

/* Neater Change button */
.stat-heading .link-btn {
  position: absolute;
  right: 0;
  padding: 5px 10px;
  border: 1px solid #cfe5d7;
  border-radius: 8px;
  background: #f0faf3;
  color: var(--green);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s;
}

.stat-heading .link-btn:hover {
  background: #dcf3e4;
  border-color: #1e3a5f;
}

/* Keep the income edit form tidy */
.stats .stat .manage-form {
  width: 100%;
  justify-content: center;
}

.stats .stat .manage-form input {
  flex: 1;
  min-width: 0;
}

@media (max-width: 767px) {
  .stats .stat {
    min-height: 100px;
  }
}

.income-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 24px;
}

.income-card .summary-label {
  margin: 0;
  color: #64748b;
  font-size: 15px;
}

.income-card .summary-value {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  color: #10233f;
}

.income-change-btn {
  padding: 8px 24px;
  border: 1px solid #cce8d7;
  border-radius: 8px;
  background: #eff0fa;
  color: #1e3a5f;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s ease;
}

.income-change-btn:hover {
  background: #dff3e6;
}
.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 18px 0;
  align-items: stretch;
}

.summary-card {
  background: #fff;
  border-radius: 16px;
  min-height: 175px;
  padding: 22px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  box-sizing: border-box;
}

.summary-label {
  color: #64748b;
  font-size: 15px;
  margin: 0 0 10px;
}

.summary-card h2 {
  color: #10233f;
  font-size: 27px;
  font-weight: 700;
  margin: 0;
}

.summary-detail {
  color: #64748b;
  font-size: 13px;
  margin: 9px 0 0;
}

.income-change-btn {
  margin-top: 12px;
  padding: 9px 28px;
  background: #cee7fe;
  color: #1e3a5f;
  border: 1px solid #ccd3e8;
  border-radius: 9px;
  font-weight: 600;
  cursor: pointer;
}

.income-change-btn:hover {
  background: #cde7f7;
}

@media (max-width: 700px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .summary-card {
    min-height: 145px;
  }
}


/* Final summary-card layout fix:
   .stats contains one .summary-grid, so it must not itself be a 3-column grid. */
.dashboard .stats {
  display: block;
  width: 100%;
  max-width: 1200px;
  margin: 18px auto 16px;
}

.dashboard .stats > .summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  width: 100%;
  max-width: none;
  gap: 16px;
  margin: 0;
  align-items: stretch;
}

.dashboard .summary-card {
  width: 100%;
  min-width: 0;
  min-height: 150px;
  padding: 22px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.dashboard .summary-card h2 {
  max-width: 100%;
  font-size: clamp(1.35rem, 2vw, 1.8rem);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.dashboard .income-change-btn {
  min-width: 120px;
  margin-top: 12px;
}

@media (max-width: 700px) {
  .dashboard .stats > .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dashboard .summary-card {
    min-height: 130px;
  }
}
/* Mobile only: consistent side margin + compact summary cards */
@media (max-width: 700px) {
  .dashboard {
    padding: 12px 14px;
  }

  .dashboard .stats {
    margin: 12px 0;
  }

  .dashboard .stats > .summary-grid {
    gap: 10px;
  }

  .dashboard .summary-card {
    min-height: 0;
    padding: 12px 14px;
    border-radius: 12px;
  }

  .dashboard .summary-label {
    margin: 0 0 4px;
    font-size: 13px;
  }

  .dashboard .summary-card h2 {
    font-size: 1.15rem;
  }

  .dashboard .summary-detail {
    margin: 4px 0 0;
    font-size: 12px;
  }

  .dashboard .income-change-btn {
    min-width: 0;
    margin-top: 8px;
    padding: 6px 20px;
    font-size: 0.85rem;
  }
}
/* Desktop only (768px+): tighter, less oversized dashboard */
@media (min-width: 768px) {
  .dashboard {
    padding: 20px;
  }

  .dashboard .top,
  .dashboard .hero,
  .dashboard .stats,
  .dashboard .month-card,
  .dashboard .columns {
    max-width: 1050px;
  }

  /* Header: shorter tabs, less padding */
  .dashboard .top {
    padding: 14px 18px;
    margin-bottom: 10px;
  }
  .dashboard .top h1 {
    font-size: 1.35rem;
  }
  .dashboard .subtitle {
    margin-top: 2px;
    font-size: 0.9rem;
  }
  .dashboard .tabs {
    height: auto;
    width: 360px;
    padding: 0;
    gap: 4px;
  }
  .dashboard .tabs button {
    border-radius: 8px;
    font-size: 0.9rem;
  }

  /* Hero card */
  .dashboard .hero {
    padding: 16px 20px;
    margin-bottom: 10px;
    border-width: 2px;
  }
  .dashboard .hero-amount {
    margin: 4px 0 0;
    font-size: 2.2rem;
  }
  .dashboard .hero-note {
    margin-bottom: 10px;
    font-size: 0.85rem;
  }
  .dashboard .bar {
    height: 10px;
    border-width: 2px;
  }
  .dashboard .legend {
    margin-top: 8px;
    font-size: 0.75rem;
  }

  /* Summary cards */
  .dashboard .stats {
    margin: 10px auto;
  }
  .dashboard .stats > .summary-grid {
    gap: 10px;
  }
  .dashboard .summary-card {
    min-height: 0;
    max-height: 300px;
    height: 100%;
    padding: 14px 16px;
    border-radius: 12px;
  }
  .dashboard .summary-label {
    margin: 0 0 4px;
    font-size: 0.85rem;
  }
  .dashboard .summary-card h2 {
    font-size: 1.4rem;
  }
  .dashboard .summary-detail {
    margin-top: 4px;
    font-size: 0.78rem;
  }
  .dashboard .income-change-btn {
    min-width: 0;
    margin-top: 8px;
    padding: 6px 24px;
    font-size: 0.85rem;
  }

  /* Cards below */
  .dashboard .card {
    padding: 14px;
  }
  .dashboard .columns {
    gap: 10px;
  }
  .dashboard .manage-dropdown > summary {
    min-height: 52px;
    padding: 8px 12px;
  }
}
.dashboard .income-edit {
  display: flex !important;
  flex-direction: row !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 8px !important;
  width: 100% !important;
  max-width: 260px !important;
  margin: 8px auto 0 !important;
  padding: 0 !important;
}
.dashboard .income-edit-input {
  flex: 1 1 auto !important;
  width: 0 !important;
  min-width: 0 !important;
  max-width:100px !important;
  height: 24px !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 10px !important;
  font-family: inherit !important;
  font-size: 0.95rem !important;
  border: 1px solid #d3dfec !important;
  border-radius: 8px !important;
  background: #fff !important;
}
.dashboard .income-edit-save {
  flex: 0 0 auto !important;
  width: auto !important;
  height: 30px !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 16px !important;
  font-family: inherit !important;
  font-size: 0.9rem !important;
  font-weight: 600 !important;
  color: #fff !important;
  background: #1e3a5f !important;
  border: none !important;
  border-radius: 8px !important;
  cursor: pointer;
}

/* Change / Cancel: small and centred, not full width */
.dashboard .summary-card .income-change-btn {
  width: auto !important;
  min-width: 0 !important;
  margin-top: 10px !important;
  padding: 6px 22px !important;
  font-family: inherit !important;
  font-size: 0.85rem !important;
  font-weight: 600 !important;
  color: #1e3a5f !important;
  background: #eaf0f7 !important;
  border: 1px solid #d3dfec !important;
  border-radius: 8px !important;
}

/* Edit mode shouldn't stretch the other cards */
.dashboard .stats > .summary-grid {
  align-items: start;
}

/* -------------------------------------------------------------------------
   Savings tab (all classes prefixed sv-)
   ------------------------------------------------------------------------- */
.sv-wrap {
  max-width: 1050px;
  margin: 0 auto;
}
.sv-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}
.sv-top h2 { margin: 0; font-size: 1.25rem; }
.sv-subtitle { margin: 4px 0 0; color: var(--muted); font-size: 0.9rem; }
.sv-message { margin-bottom: 12px; }
.sv-message.empty { text-align: center; }
.sv-wrap .action-error { margin-bottom: 12px; }

.sv-btn-secondary {
  background: #eaf0f7;
  color: var(--blue);
  border: 1px solid #d3dfec;
}

/* Add form */
.sv-add-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.sv-add-form h3 { grid-column: 1 / -1; margin: 0; font-size: 1.05rem; }
.sv-add-form label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--blue);
  font-size: 0.78rem;
  font-weight: 600;
}
.sv-full { grid-column: 1 / -1; }
.sv-add-form input,
.sv-adjust input {
  width: 100%;
  min-width: 0;
  min-height: 42px;
  padding: 9px 11px;
  border: 1px solid #d3dfec;
  border-radius: 9px;
  background: #fff;
  font: inherit;
  font-weight: 400;
  color: var(--text);
}

/* Summary */
.sv-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}
.sv-summary-card {
  padding: 16px;
  text-align: center;
  background: var(--card);
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}
.sv-summary-label { margin: 0 0 4px; color: var(--muted); font-size: 0.85rem; }
.sv-summary-card strong { display: block; color: #10233f; font-size: 1.4rem; overflow-wrap: anywhere; }
.sv-summary-detail { margin: 4px 0 0; color: var(--muted); font-size: 0.78rem; }

/* Accounts */
.sv-accounts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.sv-account-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.sv-account-title { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.sv-account-title strong { font-size: 1.02rem; overflow-wrap: anywhere; }
.sv-account-title small { color: var(--muted); }

.sv-ring-row {
  display: flex;
  align-items: center;
  gap: 18px;
  margin: 16px 0;
}
.sv-ring { position: relative; width: 130px; height: 130px; flex-shrink: 0; }
.sv-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.sv-ring-track, .sv-ring-fill { fill: none; stroke-width: 11; }
.sv-ring-track { stroke: var(--border); }
.sv-ring-fill {
  stroke: var(--blue);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.5s ease;
}
.sv-account.complete .sv-ring-fill { stroke: #16a34a; }
.sv-ring-label {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.sv-ring-label strong { font-size: 1.5rem; color: #10233f; }
.sv-ring-label small { color: var(--muted); font-size: 0.72rem; }

.sv-figures { flex: 1; min-width: 0; margin: 0; display: grid; gap: 8px; }
.sv-figures div { display: flex; justify-content: space-between; gap: 8px; }
.sv-figures dt { color: var(--muted); font-size: 0.85rem; }
.sv-figures dd { margin: 0; font-weight: 600; font-size: 0.9rem; }

.sv-adjust {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.sv-adjust .sv-reason { grid-column: 1 / -1; }
.sv-history-toggle { margin-top: 12px; padding: 5px 0; }

/* History */
.sv-history {
  margin-top: 10px;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fafbfc;
}
.sv-history-empty { margin: 8px 0; color: var(--muted); font-size: 0.85rem; }
.sv-history-list {
  margin: 0;
  padding: 0;
  max-height: 260px;
  overflow-y: auto;
  list-style: none;
}
.sv-history-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.sv-history-list li:last-child { border-bottom: none; }
.sv-history-main { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.sv-history-main strong { font-size: 0.9rem; overflow-wrap: anywhere; }
.sv-history-main small { color: var(--muted); font-size: 0.75rem; }
.sv-history-amount { flex-shrink: 0; font-weight: 700; font-size: 0.9rem; white-space: nowrap; }
.sv-history-amount.in { color: #16a34a; }
.sv-history-amount.out { color: var(--red); }

@media (max-width: 800px) {
  .sv-accounts { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .sv-top { flex-direction: column; align-items: stretch; }
  .sv-summary { grid-template-columns: 1fr; }
  .sv-add-form { grid-template-columns: 1fr; }
  .sv-ring-row { flex-direction: column; align-items: stretch; }
  .sv-ring { align-self: center; }
}
</style>