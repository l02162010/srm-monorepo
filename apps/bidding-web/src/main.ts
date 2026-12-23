import { goToLogin, loadSession } from '@srm/web-kit'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import AuctionPage from './AuctionPage.vue'
import ListPage from './ListPage.vue'

const router = createRouter({
  history: createWebHistory('/bidding/'),
  routes: [
    { path: '/', component: ListPage },
    { path: '/auctions/:id', component: AuctionPage, props: true },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

if (await loadSession()) createApp(App).use(router).mount('#app')
else goToLogin()
