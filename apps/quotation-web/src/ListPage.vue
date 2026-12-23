<script setup lang="ts">
import { call, errorMessage, formatDateTime, formatNumber, session, StatusTag, usePolling } from '@srm/web-kit'
import { ref } from 'vue'
import { api, type Rfq } from './api.ts'

const rfqs = ref<Rfq[] | null>(null)
const error = ref('')
const isSupplier = session.user?.role === 'supplier'

usePolling(async () => {
  try {
    rfqs.value = await call(api.GET('/api/quotation/rfqs'))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 5000)

function progress(rfq: Rfq): string {
  if (isSupplier) return rfq.mine ? '已報價' : rfq.status === 'open' ? '待報價' : '未報價'
  return `${rfq.invited?.filter((item) => item.submitted).length ?? 0} / ${rfq.invited?.length ?? 0}`
}
</script>

<template>
  <h1>詢價單</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div v-if="rfqs" class="scroll">
    <p v-if="rfqs.length === 0" class="empty">{{ isSupplier ? '目前沒有邀請您報價的項目。' : '目前沒有詢價單。從採購單送出邀請後會出現在這裡。' }}</p>
    <table v-else>
      <thead>
        <tr><th>品名</th><th class="num">數量</th><th>截止時間</th><th>{{ isSupplier ? '我的報價' : '已報價' }}</th><th>狀態</th></tr>
      </thead>
      <tbody>
        <tr v-for="rfq in rfqs" :key="rfq.id">
          <td><RouterLink :to="'/rfqs/' + rfq.id">{{ rfq.title }}</RouterLink></td>
          <td class="num">{{ formatNumber(rfq.quantity) }} {{ rfq.unit }}</td>
          <td>{{ formatDateTime(rfq.dueAt) }}</td>
          <td>{{ progress(rfq) }}</td>
          <td><StatusTag :tone="rfq.status === 'open' ? 'active' : 'neutral'">{{ rfq.status === 'open' ? '報價中' : '已截止' }}</StatusTag></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
