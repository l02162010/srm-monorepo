<script setup lang="ts">
import { computed } from 'vue'
import { logout, session } from './session.ts'

const props = defineProps<{ system: string }>()

const links = computed(() => session.apps.filter((app) => app.available))
</script>

<template>
  <div class="shell" :data-system="props.system">
    <header class="bar">
      <a class="brand" href="/">供應鏈入口</a>
      <nav aria-label="系統">
        <a v-for="app in links" :key="app.key" :href="app.path" :aria-current="app.key === props.system ? 'page' : undefined">
          {{ app.name }}
        </a>
      </nav>
      <div v-if="session.user" class="who">
        <span>{{ session.user.company }}　{{ session.user.name }}</span>
        <button class="link" type="button" @click="logout">登出</button>
      </div>
    </header>
    <main><slot /></main>
  </div>
</template>
