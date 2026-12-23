<script setup lang="ts">
import { call, errorMessage } from '@srm/web-kit'
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from './api.ts'

const router = useRouter()
const inOneMonth = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
const form = reactive({ title: '', spec: '', quantity: 1, unit: '台', budget: 100_000, neededBy: inOneMonth })
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const created = await call(api.POST('/api/procurement/requests', { body: form }))
    await router.push('/requests/' + created.id)
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1>建立採購單</h1>
  <form class="panel" @submit.prevent="submit">
    <label>品名<input v-model="form.title" required maxlength="100" placeholder="例如：14 吋商用筆電" /></label>
    <label>規格說明<textarea v-model="form.spec" rows="4" maxlength="1000"></textarea></label>
    <div class="fields">
      <label>數量<input v-model.number="form.quantity" type="number" min="1" step="1" required /></label>
      <label>單位<input v-model="form.unit" required maxlength="10" /></label>
      <label>總預算（元）<input v-model.number="form.budget" type="number" min="1" step="1" required /></label>
      <label>需求日期<input v-model="form.neededBy" type="date" required /></label>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div><button :disabled="busy">{{ busy ? '建立中…' : '建立採購單' }}</button></div>
  </form>
</template>
