import { goToLogin, loadSession } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import ContractPage from './ContractPage.vue'
import ListPage from './ListPage.vue'

const router = createRouter({
  history: createWebHistory('/contract/'),
  routes: [
    { path: '/', component: ListPage },
    { path: '/contracts/:id', component: ContractPage, props: true },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

if (await loadSession()) createApp(App).use(router).mount('#app')
else goToLogin()
