<script setup lang="ts">
import { call, errorMessage, formatDateTime, formatMoney, StatusTag, usePolling } from '@srm/web-kit'
import { ref } from 'vue'
import { api, statusLabels, type Contract } from './api.ts'

const contracts = ref<Contract[] | null>(null)
const error = ref('')

usePolling(async () => {
  try {
    contracts.value = await call(api.GET('/api/contract/contracts'))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 5000)
</script>

<template>
  <h1>合約</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div v-if="contracts" class="scroll">
    <p v-if="contracts.length === 0" class="empty">目前沒有合約。決標後會自動產生。</p>
    <table v-else>
      <thead>
        <tr><th>合約編號</th><th>品名</th><th>供應商</th><th class="num">金額</th><th>更新時間</th><th>狀態</th></tr>
      </thead>
      <tbody>
        <tr v-for="contract in contracts" :key="contract.id">
          <td><RouterLink :to="'/contracts/' + contract.id">{{ contract.no }}</RouterLink></td>
          <td>{{ contract.title }}</td>
          <td>{{ contract.supplierName }}</td>
          <td class="num">{{ formatMoney(contract.amount) }}</td>
          <td>{{ formatDateTime(contract.updatedAt) }}</td>
          <td><StatusTag :tone="statusLabels[contract.status].tone">{{ statusLabels[contract.status].text }}</StatusTag></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
