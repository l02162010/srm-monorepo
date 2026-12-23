<script setup lang="ts">
import { call, errorMessage, formatDateTime, formatMoney, formatNumber, session, StatusTag, usePolling } from '@srm/web-kit'
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { actionLabels, api, eventLabels, statusLabels, type ActionName, type ContractDetail } from './api.ts'

const props = defineProps<{ id: string }>()
const router = useRouter()
const path = { params: { path: { id: props.id } } }

const detail = ref<ContractDetail | null>(null)
const terms = reactive({ deliveryDate: '', paymentTerms: '', warrantyMonths: 0, note: '' })
const editing = ref(false)
const returning = ref(false)
const reason = ref('')
const error = ref('')
const busy = ref(false)

async function load() {
  detail.value = await call(api.GET('/api/contract/contracts/{id}', path))
}

usePolling(async () => {
  // 編輯或填退回原因時不更新，避免內容在使用者眼前改變。
  if (busy.value || editing.value || returning.value) return
  try {
    await load()
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 4000)

async function run(work: () => Promise<void>) {
  busy.value = true
  error.value = ''
  try {
    await work()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}

function edit() {
  Object.assign(terms, detail.value?.terms)
  editing.value = true
}

const save = () =>
  run(async () => {
    const body = { version: detail.value!.contract.version, terms }
    detail.value = await call(api.PUT('/api/contract/contracts/{id}/terms', { ...path, body }))
    editing.value = false
  })

const act = (action: ActionName) =>
  run(async () => {
    const body = { action, version: detail.value!.contract.version, note: action === 'return' ? reason.value : '' }
    await call(api.POST('/api/contract/contracts/{id}/actions', { ...path, body }))
    returning.value = false
    reason.value = ''
    if (action === 'return' && session.user?.role === 'supplier') await router.push('/')
    else await load()
  })
</script>

<template>
  <RouterLink to="/">回合約列表</RouterLink>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <template v-if="detail">
    <div class="head">
      <div>
        <p class="muted">{{ detail.contract.no }}，採購單 {{ detail.contract.requestNo }}</p>
        <h1>{{ detail.contract.title }}採購合約</h1>
      </div>
      <StatusTag :tone="statusLabels[detail.contract.status].tone">{{ statusLabels[detail.contract.status].text }}</StatusTag>
    </div>

    <section class="panel">
      <h2>合約內容</h2>
      <dl>
        <div><dt>供應商</dt><dd>{{ detail.contract.supplierName }}</dd></div>
        <div><dt>採購承辦</dt><dd>{{ detail.contract.buyerName }}</dd></div>
        <div><dt>數量</dt><dd>{{ formatNumber(detail.contract.quantity) }} {{ detail.contract.unit }}</dd></div>
        <div><dt>合約金額</dt><dd>{{ formatMoney(detail.contract.amount) }}</dd></div>
      </dl>
      <div v-if="detail.spec"><p class="muted">規格</p><p class="text">{{ detail.spec }}</p></div>
    </section>

    <form v-if="editing" class="panel" @submit.prevent="save">
      <h2>修改條款</h2>
      <div class="fields">
        <label>交貨日期<input v-model="terms.deliveryDate" type="date" required /></label>
        <label>保固（月）<input v-model.number="terms.warrantyMonths" type="number" min="0" max="120" step="1" required /></label>
      </div>
      <label>付款條件<input v-model="terms.paymentTerms" maxlength="200" required /></label>
      <label>其他約定<textarea v-model="terms.note" rows="4" maxlength="1000"></textarea></label>
      <div class="actions"><button :disabled="busy">儲存條款</button><button class="quiet" type="button" @click="editing = false">取消</button></div>
    </form>
    <section v-else class="panel">
      <h2>條款</h2>
      <dl>
        <div><dt>交貨日期</dt><dd>{{ detail.terms.deliveryDate }}</dd></div>
        <div><dt>保固</dt><dd>{{ detail.terms.warrantyMonths }} 個月</dd></div>
        <div><dt>付款條件</dt><dd>{{ detail.terms.paymentTerms }}</dd></div>
      </dl>
      <div v-if="detail.terms.note"><p class="muted">其他約定</p><p class="text">{{ detail.terms.note }}</p></div>
      <form v-if="returning" @submit.prevent="act('return')">
        <label>退回原因<textarea v-model="reason" rows="3" maxlength="500" required></textarea></label>
        <div class="actions"><button :disabled="busy">確定退回</button><button class="quiet" type="button" @click="returning = false">取消</button></div>
      </form>
      <div v-else-if="detail.canEdit || detail.contract.actions.length > 0" class="actions">
        <template v-for="action in detail.contract.actions" :key="action">
          <button v-if="action === 'return'" class="quiet" type="button" :disabled="busy" @click="returning = true">退回</button>
          <button v-else type="button" :disabled="busy" @click="act(action)">{{ actionLabels[action] }}</button>
        </template>
        <button v-if="detail.canEdit" class="quiet" type="button" @click="edit">修改條款</button>
      </div>
    </section>

    <section v-if="detail.events.length > 0" class="panel">
      <h2>簽核紀錄</h2>
      <ol>
        <li v-for="(event, index) in detail.events" :key="index">
          <span class="muted">{{ formatDateTime(event.createdAt) }}</span>
          <span><strong>{{ event.actorName }}</strong>　{{ eventLabels[event.action] }}<template v-if="event.note">：{{ event.note }}</template></span>
        </li>
      </ol>
    </section>
  </template>
</template>

<style scoped>
.text { white-space: pre-wrap; }
.actions { display: flex; flex-wrap: wrap; gap: 0.75rem; }
ol { display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
li { display: grid; grid-template-columns: 7rem 1fr; gap: 0.75rem; }
</style>
