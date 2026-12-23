import { loadSession, session } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import DeploymentsPage from './DeploymentsPage.vue'
import HomePage from './HomePage.vue'
import LoginPage from './LoginPage.vue'

const router = createRouter({
  history: createWebHistory('/'),
  routes: [
    { path: '/', component: HomePage },
    { path: '/deployments', component: DeploymentsPage },
    { path: '/login', component: LoginPage, meta: { public: true } },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

await loadSession()
router.beforeEach((to) => (to.meta.public || session.user ? true : { path: '/login', query: { next: to.fullPath } }))
createApp(App).use(router).mount('#app')
