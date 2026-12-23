<script setup lang="ts">
import type { components } from '@srm/spec-portal'
import { call, errorMessage, portalApi } from '@srm/web-kit'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const personas = ref<components['schemas']['User'][]>([])
const roleNames = { buyer: '採購人員', manager: '採購主管', supplier: '供應商' }
const error = ref('')
const busy = ref(false)

onMounted(async () => {
  try {
    personas.value = await call(portalApi.GET('/api/portal/personas'))
    if (personas.value.length === 0) error.value = '這個環境沒有開放 demo 登入。'
  } catch (cause) {
    error.value = errorMessage(cause)
  }
})

/** 只接受同網域路徑，避免登入後被導向外部網站。 */
function nextPath(): string {
  const next = new URL(String(route.query.next ?? '/'), location.origin)
  return next.origin === location.origin ? next.pathname + next.search : '/'
}

async function login(personaId: string) {
  busy.value = true
  error.value = ''
  try {
    const user = await call(portalApi.POST('/api/portal/session', { body: { personaId } }))
    const next = nextPath()
    location.href = user.role === 'supplier' && next.startsWith('/procurement') ? '/' : next
  } catch (cause) {
    error.value = errorMessage(cause)
    busy.value = false
  }
}
</script>

<template>
  <div class="login">
    <h1>選擇登入身分</h1>
    <p class="muted">登入一次即可使用所有系統。這是 demo 登入，正式環境會改接公司的單一登入。</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <ul>
      <li v-for="persona in personas" :key="persona.id">
        <button class="quiet" type="button" :disabled="busy" @click="login(persona.id)">
          <strong>{{ persona.name }}</strong>
          <span>{{ persona.company }}</span>
          <span class="muted">{{ roleNames[persona.role] }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.login { display: grid; gap: 1rem; max-width: 32rem; }
ul { display: grid; gap: 0.75rem; margin: 0.5rem 0 0; padding: 0; list-style: none; }
button { width: 100%; min-height: 3.75rem; justify-content: flex-start; gap: 1rem; background: var(--surface); border-color: var(--line); color: var(--ink); font-weight: 400; }
button .muted { margin-left: auto; }
</style>
