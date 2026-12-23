<script setup lang="ts">
import { call, errorMessage, formatMoney, formatNumber, session, StatusTag, usePolling } from '@srm/web-kit'
import { computed, ref } from 'vue'
import { api, statusLabels, type PurchaseRequest } from './api.ts'
import AuctionForm from './AuctionForm.vue'
import RfqForm from './RfqForm.vue'

const props = defineProps<{ id: string }>()
const path = { params: { path: { id: props.id } } }

const request = ref<PurchaseRequest | null>(null)
const error = ref('')
const busy = ref(false)
const isBuyer = computed(() => session.user?.role === 'buyer')

// 報價與競標的結果由其他系統非同步送回，所以定時更新。
usePolling(async () => {
  if (busy.value) return
  try {
    request.value = await call(api.GET('/api/procurement/requests/{id}', path))
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 3000)

async function run(action: Promise<PurchaseRequest>) {
  busy.value = true
  error.value = ''
  try {
    request.value = await action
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
      <div><a class="button" :href="'/contract/contracts/' + request.id">查看合約</a></div>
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
      <div v-if="request.rfqId || request.auctionId" class="links">
        <a v-if="request.rfqId" :href="'/quotation/rfqs/' + request.rfqId">查看詢價單</a>
        <a v-if="request.auctionId" :href="'/bidding/auctions/' + request.auctionId">查看競標</a>
      </div>
    </section>

    <section v-if="request.quotes" class="panel">
      <h2>報價比較</h2>
      <p v-if="request.quotes.length === 0" class="muted">沒有供應商報價，可以改用競標。</p>
      <div v-else class="scroll">
        <table>
          <thead><tr><th>供應商</th><th class="num">總價</th><th class="num">交期</th><th>備註</th><th v-if="isBuyer && request.status === 'quoted'"></th></tr></thead>
          <tbody>
            <tr v-for="quote in request.quotes" :key="quote.supplierId">
              <td>{{ quote.supplierName }}</td>
              <td class="num">{{ formatMoney(quote.amount) }}</td>
              <td class="num">{{ quote.deliveryDays }} 天</td>
              <td class="note">{{ quote.note || '—' }}</td>
              <td v-if="isBuyer && request.status === 'quoted'" class="num">
                <button class="quiet" type="button" :disabled="busy" @click="run(call(api.POST('/api/procurement/requests/{id}/award', { ...path, body: { supplierId: quote.supplierId } })))">
                  直接決標
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <template v-if="isBuyer">
      <RfqForm
        v-if="request.status === 'draft'"
        :busy="busy"
        @submit="(body) => run(call(api.POST('/api/procurement/requests/{id}/rfq', { ...path, body })))"
      />
      <AuctionForm
        v-if="request.status === 'draft' || request.status === 'quoted'"
        :key="request.status"
        :busy="busy"
        :start-price="request.quotes?.[0]?.amount ?? request.budget"
        :hint="request.quotes?.[0] ? '起標價已帶入最低報價。' : '不詢價，直接讓供應商競標。'"
        @submit="(body) => run(call(api.POST('/api/procurement/requests/{id}/auction', { ...path, body })))"
      />
    </template>
  </template>
</template>

<style scoped>
.spec { white-space: pre-wrap; }
.links { display: flex; gap: 1.25rem; }
.note { white-space: normal; min-width: 12rem; }
</style>
