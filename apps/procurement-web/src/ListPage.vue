<script setup lang="ts">
import { call, errorMessage, formatMoney, formatNumber, StatusTag } from '@srm/web-kit'
import { onMounted, ref } from 'vue'
import { api, statusLabels, type PurchaseRequest } from './api.ts'

const requests = ref<PurchaseRequest[] | null>(null)
const error = ref('')

onMounted(async () => {
  try {
    requests.value = await call(api.GET('/api/procurement/requests'))
  } catch (cause) {
    error.value = errorMessage(cause)
  }
})
</script>

<template>
  <div class="head">
    <h1>採購單</h1>
    <RouterLink class="button" to="/new">建立採購單</RouterLink>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div v-if="requests" class="scroll">
    <p v-if="requests.length === 0" class="empty">還沒有採購單。建立第一張後，就能送出競標。</p>
    <table v-else>
      <thead>
        <tr><th>單號</th><th>品名</th><th class="num">數量</th><th class="num">預算</th><th class="num">決標金額</th><th>狀態</th></tr>
      </thead>
      <tbody>
        <tr v-for="request in requests" :key="request.id">
          <td><RouterLink :to="'/requests/' + request.id">{{ request.no }}</RouterLink></td>
          <td>{{ request.title }}</td>
          <td class="num">{{ formatNumber(request.quantity) }} {{ request.unit }}</td>
          <td class="num">{{ formatMoney(request.budget) }}</td>
          <td class="num">{{ request.award ? formatMoney(request.award.amount) : '—' }}</td>
          <td><StatusTag :tone="statusLabels[request.status].tone">{{ statusLabels[request.status].text }}</StatusTag></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
