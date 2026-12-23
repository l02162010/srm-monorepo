import { goToLogin, loadSession, session } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import DiagramsPage from './DiagramsPage.vue'

const router = createRouter({
  history: createWebHistory('/console/'),
  routes: [
    { path: '/diagrams/:name', component: DiagramsPage, props: true },
    { path: '/:rest(.*)*', redirect: '/diagrams/architecture' },
  ],
})

// 正式的權限檢查在閘道；這裡只處理開發模式和登入過期。
if (!(await loadSession())) goToLogin()
else if (session.user?.role !== 'buyer') location.href = '/'
else createApp(App).use(router).mount('#app')
