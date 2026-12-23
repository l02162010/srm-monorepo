<script setup lang="ts">
import type { components, paths } from '@srm/spec-contract'
import { call, createApi, errorMessage, formatDateTime, formatMoney, session, usePolling } from '@srm/web-kit'
import { ref } from 'vue'

type Contract = components['schemas']['Contract']

const api = createApi<paths>()
const pending = ref<Contract[] | null>(null)
const returning = ref('')
const reason = ref('')
const error = ref('')
const busy = ref(false)

async function load() {
  const contracts = await call(api.GET('/api/contract/contracts'))
  pending.value = contracts.filter((contract) => contract.status === 'reviewing')
}

usePolling(async () => {
  if (busy.value || returning.value) return
  try {
    await load()
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 4000)

async function act(contract: Contract, action: 'approve' | 'return') {
  busy.value = true
  error.value = ''
  try {
    const body = { action, version: contract.version, note: action === 'return' ? reason.value : '' }
    await call(api.POST('/api/contract/contracts/{id}/actions', { params: { path: { id: contract.id } }, body }))
    returning.value = ''
    reason.value = ''
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1>審核台</h1>
  <p v-if="session.user?.role !== 'manager'" class="muted">這裡列出等待主管核准的合約。只有採購主管可以核准或退回。</p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-if="pending?.length === 0" class="panel empty">沒有待核准的合約。</p>
  <article v-for="contract in pending" :key="contract.id" class="panel">
    <div class="head">
      <div>
        <p class="muted">{{ contract.no }}，{{ formatDateTime(contract.updatedAt) }} 送審</p>
        <h2>{{ contract.title }}</h2>
      </div>
      <a :href="'/contract/contracts/' + contract.id">查看完整合約</a>
    </div>
    <dl>
      <div><dt>供應商</dt><dd>{{ contract.supplierName }}</dd></div>
      <div><dt>合約金額</dt><dd>{{ formatMoney(contract.amount) }}</dd></div>
      <div><dt>採購承辦</dt><dd>{{ contract.buyerName }}</dd></div>
    </dl>
    <form v-if="returning === contract.id" @submit.prevent="act(contract, 'return')">
      <label>退回原因<textarea v-model="reason" rows="3" maxlength="500" required></textarea></label>
      <div class="actions"><button :disabled="busy">確定退回</button><button class="quiet" type="button" @click="returning = ''">取消</button></div>
    </form>
    <div v-else-if="contract.actions.includes('approve')" class="actions">
      <button type="button" :disabled="busy" @click="act(contract, 'approve')">核准</button>
      <button class="quiet" type="button" :disabled="busy" @click="returning = contract.id">退回</button>
    </div>
  </article>
</template>

<style scoped>
.actions { display: flex; gap: 0.75rem; }
</style>
