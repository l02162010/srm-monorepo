<script setup lang="ts">
import type { components } from '@srm/contract-portal'
import { call, errorMessage, formatTime, portalApi, StatusTag } from '@srm/web-kit'
import { onMounted, onUnmounted, ref } from 'vue'

type Deployment = components['schemas']['Deployment']

const units = ref<Deployment[]>([])
const error = ref('')
const changed = ref(new Set<string>())
let timer: ReturnType<typeof setTimeout> | undefined
let stopped = false

async function refresh() {
  try {
    const latest = await call(portalApi.GET('/api/portal/deployments'))
    for (const unit of latest) {
      const before = units.value.find((item) => item.unit === unit.unit)
      if (before?.version && unit.version && before.version !== unit.version) changed.value.add(unit.unit)
    }
    // 重新部署期間暫時讀不到版本，保留上一次的版本方便對照。
    units.value = latest.map((unit) => ({ ...units.value.find((item) => item.unit === unit.unit && !unit.version), ...unit }))
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  }
  if (!stopped) timer = setTimeout(refresh, 2000)
}

onMounted(refresh)
onUnmounted(() => {
  stopped = true
  clearTimeout(timer)
})
</script>

<template>
  <div>
    <h1>部署狀態</h1>
    <p class="muted">每一列都是獨立的部署單元，每 2 秒更新。停在這一頁部署其中一個，只有那一列會變。</p>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div class="scroll">
    <table>
      <thead>
        <tr><th>系統</th><th>部署單元</th><th>技術</th><th>狀態</th><th>版本</th><th>建置時間</th></tr>
      </thead>
      <tbody>
        <tr v-for="unit in units" :key="unit.unit" :class="{ changed: changed.has(unit.unit) }">
          <td>{{ unit.system }}</td>
          <td>{{ unit.unit }}</td>
          <td>{{ unit.runtime }}</td>
          <td><StatusTag :tone="unit.healthy ? 'good' : 'bad'">{{ unit.healthy ? '正常' : '無回應' }}</StatusTag></td>
          <td>{{ unit.version ?? '—' }}<template v-if="changed.has(unit.unit)">　剛更新</template></td>
          <td>{{ unit.builtAt ? formatTime(unit.builtAt) : '—' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.changed { background: #e0f2e9; }
</style>
