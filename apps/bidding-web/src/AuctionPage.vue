<script setup lang="ts">
import { call, errorMessage, formatCountdown, formatMoney, formatNumber, formatTime, session, StatusTag } from '@srm/web-kit'
import { computed, onUnmounted, ref } from 'vue'
import { api, type AuctionDetail } from './api.ts'
import { useLive } from './live.ts'

const props = defineProps<{ id: string }>()
const path = { params: { path: { id: props.id } } }

const detail = ref<AuctionDetail | null>(null)
const amount = ref<number | null>(null)
const error = ref('')
const busy = ref(false)
const now = ref(Date.now())
let clockOffset = 0

const auction = computed(() => detail.value?.auction)
const remaining = computed(() => (auction.value ? Date.parse(auction.value.endsAt) - now.value : 0))
const open = computed(() => auction.value?.status === 'open' && remaining.value > 0)

function apply(next: AuctionDetail) {
  clockOffset = Date.parse(next.serverTime) - Date.now()
  now.value = Date.now() + clockOffset
  // 使用者沒有改過金額時，跟著最新的出價上限走。
  if (amount.value === null || amount.value === detail.value?.auction.maxBid) amount.value = next.auction.maxBid
  detail.value = next
}

async function load() {
  try {
    apply(await call(api.GET('/api/bidding/auctions/{id}', path)))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}

async function submit(action: () => Promise<AuctionDetail>) {
  busy.value = true
  error.value = ''
  try {
    apply(await action())
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}

const placeBid = () =>
  submit(async () => {
    const next = await call(api.POST('/api/bidding/auctions/{id}/bids', { ...path, body: { amount: amount.value ?? 0 } }))
    amount.value = next.auction.maxBid
    return next
  })
const closeNow = () => submit(() => call(api.POST('/api/bidding/auctions/{id}/close', path)))

const connected = useLive(props.id, load)
const clock = setInterval(() => (now.value = Date.now() + clockOffset), 250)
onUnmounted(() => clearInterval(clock))
</script>

<template>
  <RouterLink to="/">回競標列表</RouterLink>
  <template v-if="detail && auction">
    <div class="head">
      <div>
        <h1>{{ auction.title }}</h1>
        <p class="muted">{{ formatNumber(auction.quantity) }} {{ auction.unit }}，起標價 {{ formatMoney(auction.startPrice) }}，每次至少降 {{ formatMoney(auction.minDecrement) }}</p>
      </div>
      <StatusTag v-if="auction.status === 'open'" :tone="connected ? 'good' : 'bad'">{{ connected ? '即時更新中' : '重新連線中' }}</StatusTag>
    </div>

    <div class="floor">
      <section class="panel" aria-live="polite">
        <h2>{{ auction.status === 'closed' ? '決標金額' : '目前最低價' }}</h2>
        <p class="price">{{ auction.leader ? formatMoney(auction.leader.amount) : auction.status === 'closed' ? '流標' : '尚無出價' }}</p>
        <p v-if="auction.leader" :class="{ mine: auction.leader.mine }">
          {{ auction.leader.mine ? (auction.status === 'closed' ? '恭喜，由您得標' : '目前由您領先') : auction.leader.supplierName }}
        </p>
      </section>

      <section class="panel">
        <h2>剩餘時間</h2>
        <p class="price" :class="{ urgent: open && remaining < 30_000 }">
          {{ auction.status === 'closed' ? '已截標' : open ? formatCountdown(remaining) : '結算中' }}
        </p>
        <form v-if="open && session.user?.role === 'supplier'" @submit.prevent="placeBid">
          <label>
            出價（元）
            <input v-model.number="amount" type="number" min="1" :max="auction.maxBid" step="1" required />
            <small>最高可出 {{ formatMoney(auction.maxBid) }}</small>
          </label>
          <div><button :disabled="busy">{{ busy ? '送出中…' : '送出出價' }}</button></div>
        </form>
        <div v-if="open && session.user?.role === 'buyer'">
          <button class="quiet" type="button" :disabled="busy" @click="closeNow">提前截標</button>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </section>
    </div>

    <div class="scroll">
      <p v-if="detail.bids.length === 0" class="empty">還沒有人出價。</p>
      <table v-else>
        <thead><tr><th>時間</th><th>供應商</th><th class="num">出價</th></tr></thead>
        <tbody>
          <tr v-for="bid in detail.bids" :key="bid.id">
            <td>{{ formatTime(bid.createdAt) }}</td>
            <td :class="{ mine: bid.mine }">{{ bid.supplierName }}</td>
            <td class="num">{{ formatMoney(bid.amount) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>
  <p v-else-if="error" class="error" role="alert">{{ error }}</p>
</template>

<style scoped>
.floor { display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); }
.price { font-size: clamp(2rem, 5vw, 3rem); font-weight: 700; line-height: 1.15; }
.urgent { color: var(--bad); }
.mine { color: var(--good); font-weight: 700; }
</style>
