<script setup lang="ts">
import type { components } from '@srm/spec-procurement'
import { reactive } from 'vue'

const props = defineProps<{ busy: boolean; startPrice: number; hint: string }>()
const emit = defineEmits<{ submit: [terms: components['schemas']['StartAuction']] }>()

const terms = reactive({
  startPrice: props.startPrice,
  minDecrement: Math.max(1, Math.round(props.startPrice / 100)),
  durationSeconds: 180,
})
</script>

<template>
  <form class="panel" @submit.prevent="emit('submit', terms)">
    <h2>送出競標</h2>
    <p class="muted">{{ hint }}</p>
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
    <div><button :disabled="busy">送出競標</button></div>
  </form>
</template>
