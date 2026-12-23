<script setup lang="ts">
import { call, errorMessage, formatMoney, formatNumber, StatusTag } from '@srm/web-kit'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { api, statusLabels, type PurchaseRequest } from './api.ts'

const props = defineProps<{ id: string }>()
const request = ref<PurchaseRequest | null>(null)
const terms = reactive({ startPrice: 0, minDecrement: 0, durationSeconds: 180 })
const error = ref('')
const busy = ref(false)
const path = { params: { path: { id: props.id } } }
let timer: ReturnType<typeof setInterval> | undefined

async function load() {
  try {
    request.value = await call(api.GET('/api/procurement/requests/{id}', path))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}

onMounted(async () => {
  await load()
  if (request.value) {
    terms.startPrice = request.value.budget
    terms.minDecrement = Math.max(1, Math.round(request.value.budget / 100))
  }
  // 決標結果由競標系統非同步送回，競標期間定時更新。
  timer = setInterval(() => request.value?.status === 'bidding' && load(), 3000)
})
onUnmounted(() => clearInterval(timer))

async function startAuction() {
  busy.value = true
  error.value = ''
  try {
    request.value = await call(api.POST('/api/procurement/requests/{id}/auction', { ...path, body: terms }))
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <RouterLink to="/">回採購單列表</RouterLink>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <template v-if="request">
    <div class="head">
      <div>
        <p class="muted">{{ request.no }}</p>
        <h1>{{ request.title }}</h1>
      </div>
      <StatusTag :tone="statusLabels[request.status].tone">{{ statusLabels[request.status].text }}</StatusTag>
    </div>

    <section v-if="request.award" class="panel">
      <h2>決標結果</h2>
      <dl>
        <div><dt>得標供應商</dt><dd>{{ request.award.supplierName }}</dd></div>
        <div><dt>決標金額</dt><dd>{{ formatMoney(request.award.amount) }}</dd></div>
        <div><dt>與預算差額</dt><dd>{{ formatMoney(request.budget - request.award.amount) }}</dd></div>
      </dl>
    </section>

    <section class="panel">
      <h2>採購內容</h2>
      <dl>
        <div><dt>數量</dt><dd>{{ formatNumber(request.quantity) }} {{ request.unit }}</dd></div>
        <div><dt>總預算</dt><dd>{{ formatMoney(request.budget) }}</dd></div>
        <div><dt>需求日期</dt><dd>{{ request.neededBy }}</dd></div>
        <div><dt>申請人</dt><dd>{{ request.requesterName }}</dd></div>
      </dl>
      <p v-if="request.spec" class="spec">{{ request.spec }}</p>
      <div v-if="request.auctionId"><a class="button" :href="'/bidding/auctions/' + request.auctionId">前往競標現場</a></div>
    </section>

    <form v-if="request.status === 'draft'" class="panel" @submit.prevent="startAuction">
      <h2>送出競標</h2>
      <div class="fields">
        <label>起標價（元）<input v-model.number="terms.startPrice" type="number" min="1" step="1" required /></label>
        <label>每次最少降價（元）<input v-model.number="terms.minDecrement" type="number" min="1" step="1" required /></label>
        <label>競標時間
          <select v-model.number="terms.durationSeconds">
            <option :value="60">1 分鐘</option>
            <option :value="180">3 分鐘</option>
            <option :value="600">10 分鐘</option>
            <option :value="3600">1 小時</option>
          </select>
        </label>
      </div>
      <div><button :disabled="busy">{{ busy ? '送出中…' : '送出競標' }}</button></div>
    </form>
  </template>
</template>

<style scoped>
.spec { white-space: pre-wrap; }
</style>
