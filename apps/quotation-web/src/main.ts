import { goToLogin, loadSession } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import RfqPage from './RfqPage.vue'
import ListPage from './ListPage.vue'

const router = createRouter({
  history: createWebHistory('/quotation/'),
  routes: [
    { path: '/', component: ListPage },
    { path: '/rfqs/:id', component: RfqPage, props: true },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

if (await loadSession()) createApp(App).use(router).mount('#app')
else goToLogin()
