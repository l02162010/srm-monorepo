import { goToLogin, loadSession } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import CreatePage from './CreatePage.vue'
import DetailPage from './DetailPage.vue'
import ListPage from './ListPage.vue'

const router = createRouter({
  history: createWebHistory('/procurement/'),
  routes: [
    { path: '/', component: ListPage },
    { path: '/new', component: CreatePage },
    { path: '/requests/:id', component: DetailPage, props: true },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

if (await loadSession()) createApp(App).use(router).mount('#app')
else goToLogin()
