<script setup lang="ts">
import { call, errorMessage, formatDateTime, formatMoney, formatNumber, StatusTag } from '@srm/web-kit'
import { ref } from 'vue'
import { api, type Auction } from './api.ts'
import { useLive } from './live.ts'

const auctions = ref<Auction[] | null>(null)
const error = ref('')

async function load() {
  try {
    auctions.value = await call(api.GET('/api/bidding/auctions'))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
useLive('', load)
</script>

<template>
  <h1>競標</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div v-if="auctions" class="scroll">
    <p v-if="auctions.length === 0" class="empty">目前沒有競標。採購人員送出採購單後會出現在這裡。</p>
    <table v-else>
      <thead>
        <tr><th>品名</th><th class="num">數量</th><th class="num">起標價</th><th class="num">目前最低價</th><th class="num">出價次數</th><th>截止時間</th><th>狀態</th></tr>
      </thead>
      <tbody>
        <tr v-for="auction in auctions" :key="auction.id">
          <td><RouterLink :to="'/auctions/' + auction.id">{{ auction.title }}</RouterLink></td>
          <td class="num">{{ formatNumber(auction.quantity) }} {{ auction.unit }}</td>
          <td class="num">{{ formatMoney(auction.startPrice) }}</td>
          <td class="num">{{ auction.leader ? formatMoney(auction.leader.amount) : '—' }}</td>
          <td class="num">{{ auction.bidCount }}</td>
          <td>{{ formatDateTime(auction.endsAt) }}</td>
          <td>
            <StatusTag :tone="auction.status === 'open' ? 'active' : 'neutral'">{{ auction.status === 'open' ? '進行中' : '已截標' }}</StatusTag>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
