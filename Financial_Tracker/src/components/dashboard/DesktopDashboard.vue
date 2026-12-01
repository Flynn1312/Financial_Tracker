<script setup>
import { inject } from 'vue'
import DashboardContent from '../../components/dashboard/DashboardContent.vue'
const { tab } = inject('financeDashboard')
const links = [
  { id: 'overview', label: 'Overview', icon: '◫' },
  { id: 'your_month', label: 'Your Month', icon: '▤' },
  { id: 'spending', label: 'Spending', icon: '£' },
  { id: 'portfolio', label: 'Portfolio', icon: '↗' },
  { id: 'savings', label: 'Savings', icon: '◉' },
]
</script>

<template>
  <div class="desktop-dashboard">
    <aside class="sidebar">
      <nav aria-label="Main navigation">
        <button v-for="link in links" :key="link.id" :class="{ active: tab === link.id }"
          @click="tab = link.id">
          <span class="nav-icon">{{ link.icon }}</span>{{ link.label }}
        </button>
      </nav>
      <div class="sidebar-foot"><span class="status-dot"></span>Your finances, at a glance</div>
    </aside>
    <div class="desktop-main">
      <div class="desktop-topbar">
        <div><span class="eyebrow">PERSONAL FINANCE</span><strong>Dashboard</strong></div>
        <span class="today">{{ new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }}</span>
      </div>
      <DashboardContent />
    </div>
  </div>
</template>

<style>
.desktop-dashboard { min-height:100vh; background:#f4f6fa; color:#172033; }
.desktop-dashboard .sidebar { position:fixed; inset:0 auto 0 0; width:244px; padding:28px 18px; display:flex; flex-direction:column; background:#101c33; color:#d8e1f0; z-index:30; }
.desktop-dashboard .brand { display:flex; align-items:center; gap:12px; padding:4px 10px 38px; font-size:1.1rem; font-weight:800; color:#fff; }
.desktop-dashboard .brand-mark { display:grid; place-items:center; width:34px; height:34px; border-radius:11px; background:#60a5fa; color:#10203a; font-size:1.2rem; }
.desktop-dashboard .nav-caption { padding:0 12px; color:#8090aa; font-size:.68rem; letter-spacing:.14em; font-weight:800; }
.desktop-dashboard .sidebar nav { display:grid; gap:8px; flex:1; align-content:center; }
.desktop-dashboard .sidebar nav button { display:flex; align-items:center; gap:13px; border:0; border-radius:10px; padding:13px 12px; background:transparent; color:#b9c6d9; text-align:left; font:inherit; font-weight:600; cursor:pointer; }
.desktop-dashboard .sidebar nav button.active,.desktop-dashboard .sidebar nav button:hover { color:#fff; background:#243653; }
.desktop-dashboard .sidebar nav button.active { box-shadow:inset 3px 0 #60a5fa; }
.desktop-dashboard .nav-icon { width:22px; text-align:center; font-size:1.15rem; }
.desktop-dashboard .sidebar-foot { margin-top:auto; padding:14px 10px; color:#9eacc1; font-size:.78rem; border-top:1px solid #2a3b56; }
.desktop-dashboard .status-dot { display:inline-block; width:7px; height:7px; margin-right:7px; border-radius:50%; background:#34d399; }
.desktop-dashboard .desktop-main { margin-left:244px; min-width:0; }
.desktop-dashboard .desktop-topbar { height:78px; padding:0 34px; display:flex; align-items:center; justify-content:space-between; background:#fff; border-bottom:1px solid #e6eaf0; }
.desktop-dashboard .desktop-topbar div { display:flex; flex-direction:column; gap:3px; }
.desktop-dashboard .eyebrow { color:#8290a5; font-size:.65rem; letter-spacing:.13em; font-weight:800; }
.desktop-dashboard .desktop-topbar strong { font-size:1.15rem; }
.desktop-dashboard .today { color:#778399; font-size:.85rem; }
.desktop-dashboard .dashboard { max-width:none; padding:28px 34px 50px; }
.desktop-dashboard .dashboard > header.top { display:none; }
.desktop-dashboard .tabs { display:none !important; }
.desktop-dashboard .summary-grid { grid-template-columns:repeat(4,minmax(0,1fr)); }
.desktop-dashboard .columns { grid-template-columns:repeat(2,minmax(0,1fr)); }
.desktop-dashboard .card { box-shadow:0 4px 18px rgba(18,35,61,.045); }
@media (max-width:1050px) {
 .desktop-dashboard .sidebar { width:205px; }
 .desktop-dashboard .desktop-main { margin-left:205px; }
 .desktop-dashboard .dashboard { padding:22px; }
 .desktop-dashboard .summary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
</style>
