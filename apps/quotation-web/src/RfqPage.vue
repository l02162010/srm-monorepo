<script setup lang="ts">
import { call, errorMessage, formatDateTime, formatMoney, formatNumber, session, StatusTag, usePolling } from '@srm/web-kit'
import { computed, reactive, ref } from 'vue'
import { api, type Rfq } from './api.ts'

const props = defineProps<{ id: string }>()
const path = { params: { path: { id: props.id } } }

const rfq = ref<Rfq | null>(null)
const form = reactive<{ amount: number | null; deliveryDays: number | null; note: string }>({ amount: null, deliveryDays: null, note: '' })
const error = ref('')
const saved = ref(false)
const busy = ref(false)
const open = computed(() => rfq.value?.status === 'open')

usePolling(async () => {
  if (busy.value) return
  const first = rfq.value === null
  try {
    rfq.value = await call(api.GET('/api/quotation/rfqs/{id}', path))
    if (first && rfq.value.mine) Object.assign(form, rfq.value.mine)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}, 3000)

async function run(action: Promise<Rfq>): Promise<boolean> {
  busy.value = true
  error.value = ''
  saved.value = false
  try {
    rfq.value = await action
    return true
  } catch (cause) {
    error.value = errorMessage(cause)
    return false
  } finally {
    busy.value = false
  }
}

async function submit() {
  const body = { amount: form.amount ?? 0, deliveryDays: form.deliveryDays ?? 0, note: form.note }
  saved.value = await run(call(api.PUT('/api/quotation/rfqs/{id}/quote', { ...path, body })))
}
</script>

<template>
  <RouterLink to="/">回詢價單列表</RouterLink>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <template v-if="rfq">
    <div class="head">
      <div>
        <h1>{{ rfq.title }}</h1>
        <p class="muted">{{ formatNumber(rfq.quantity) }} {{ rfq.unit }}，{{ formatDateTime(rfq.dueAt) }} 截止</p>
      </div>
      <StatusTag :tone="open ? 'active' : 'neutral'">{{ open ? '報價中' : '已截止' }}</StatusTag>
    </div>
    <section v-if="rfq.spec" class="panel"><h2>規格</h2><p class="spec">{{ rfq.spec }}</p></section>

    <form v-if="session.user?.role === 'supplier' && open" class="panel" @submit.prevent="submit">
      <h2>{{ rfq.mine ? '修改報價' : '填寫報價' }}</h2>
      <p class="muted">截止前可以修改。其他供應商看不到您的報價，採購也要到截止後才看得到。</p>
      <div class="fields">
        <label>總價（元）<input v-model.number="form.amount" type="number" min="1" step="1" required /></label>
        <label>交期（天）<input v-model.number="form.deliveryDays" type="number" min="1" step="1" required /></label>
      </div>
      <label>備註<textarea v-model="form.note" rows="3" maxlength="500"></textarea></label>
      <div class="head"><button :disabled="busy">{{ rfq.mine ? '更新報價' : '送出報價' }}</button><span v-if="saved" class="ok" role="status">報價已送出</span></div>
    </form>
    <section v-else-if="session.user?.role === 'supplier'" class="panel">
      <h2>我的報價</h2>
      <dl v-if="rfq.mine">
        <div><dt>總價</dt><dd>{{ formatMoney(rfq.mine.amount) }}</dd></div>
        <div><dt>交期</dt><dd>{{ rfq.mine.deliveryDays }} 天</dd></div>
        <div><dt>備註</dt><dd>{{ rfq.mine.note || '—' }}</dd></div>
      </dl>
      <p v-else class="muted">截止前沒有送出報價。</p>
    </section>

    <section v-if="rfq.invited && open" class="panel">
      <h2>報價進度</h2>
      <p class="muted">金額在截止後才會公開。</p>
      <dl>
        <div v-for="item in rfq.invited" :key="item.supplierName"><dt>{{ item.supplierName }}</dt><dd>{{ item.submitted ? '已報價' : '尚未報價' }}</dd></div>
      </dl>
      <div v-if="session.user?.role === 'buyer'">
        <button class="quiet" type="button" :disabled="busy" @click="run(call(api.POST('/api/quotation/rfqs/{id}/close', path)))">提前截止</button>
      </div>
    </section>
    <template v-if="rfq.quotes">
      <div class="scroll">
        <p v-if="rfq.quotes.length === 0" class="empty">沒有供應商報價。</p>
        <table v-else>
          <thead><tr><th>供應商</th><th class="num">總價</th><th class="num">交期</th><th>備註</th></tr></thead>
          <tbody>
            <tr v-for="quote in rfq.quotes" :key="quote.supplierId">
              <td>{{ quote.supplierName }}</td>
              <td class="num">{{ formatMoney(quote.amount) }}</td>
              <td class="num">{{ quote.deliveryDays }} 天</td>
              <td>{{ quote.note || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div><a class="button" :href="'/procurement/requests/' + rfq.requestId">回採購單決標或送競標</a></div>
    </template>
  </template>
</template>

<style scoped>
.spec { white-space: pre-wrap; }
.ok { color: var(--good); font-weight: 600; margin-right: auto; }
</style>
