import { createRouter, createWebHistory } from 'vue-router'

import LoginView from '../views/loginView.vue'
import PremiumView from '../views/premiumDashView.vue'
import DashboardView from '../views/DashboardView.vue'

const router = createRouter({
  history: createWebHistory(),
  // Define the routes for the application
  routes: [
    {
      path: '/',
      component: LoginView
    },
    {
      path: '/premium',
      component: DashboardView,
      meta: { plan: 'premium' }
    }
  ]
})

// Send logged-out visitors back to the login page.
router.beforeEach((to) => {
  if (to.path === '/') return true
  return sessionStorage.getItem('token') ? true : '/'
})

export default router