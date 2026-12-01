<script setup>
import { provide } from 'vue'
import { useDashboard } from '../composables/useDashboard.js'
import MobileDashboard from '../components/dashboard/MobileDashboard.vue'
import DesktopDashboard from '../components/dashboard/DesktopDashboard.vue'

const dashboard = useDashboard()
provide('financeDashboard', dashboard)
</script>

<template>
  <div class="responsive-dashboard">
    <MobileDashboard class="mobile-layout" />
    <DesktopDashboard class="desktop-layout" />
  </div>
</template>

<style>
.responsive-dashboard .desktop-layout { display:none; }
.responsive-dashboard .mobile-layout { display:block; }
@media (min-width:900px) {
  .responsive-dashboard .desktop-layout { display:block; }
  .responsive-dashboard .mobile-layout { display:none; }
}
</style>
