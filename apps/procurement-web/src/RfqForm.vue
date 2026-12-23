<script setup lang="ts">
import type { components } from '@srm/spec-procurement'
import { call, errorMessage, portalApi } from '@srm/web-kit'
import { onMounted, ref } from 'vue'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ submit: [terms: components['schemas']['StartRfq']] }>()

const suppliers = ref<{ id: string; name: string }[]>([])
const selected = ref<string[]>([])
const durationSeconds = ref(600)
const error = ref('')

onMounted(async () => {
  try {
    suppliers.value = await call(portalApi.GET('/api/portal/suppliers'))
    selected.value = suppliers.value.map((supplier) => supplier.id)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
})

const submit = () =>
  emit('submit', {
    suppliers: suppliers.value.filter((supplier) => selected.value.includes(supplier.id)),
    durationSeconds: durationSeconds.value,
  })
</script>

<template>
  <form class="panel" @submit.prevent="submit">
    <h2>邀請報價</h2>
    <p class="muted">截止前看不到任何金額，截止後再比價。</p>
    <fieldset>
      <legend>邀請對象</legend>
      <label v-for="supplier in suppliers" :key="supplier.id" class="check">
        <input v-model="selected" type="checkbox" :value="supplier.id" />{{ supplier.name }}
      </label>
    </fieldset>
    <div class="fields">
      <label>報價時間
        <select v-model.number="durationSeconds">
          <option :value="60">1 分鐘</option>
          <option :value="600">10 分鐘</option>
          <option :value="86400">1 天</option>
          <option :value="604800">7 天</option>
        </select>
      </label>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div><button :disabled="busy || selected.length === 0">送出邀請</button></div>
  </form>
</template>
