<script setup lang="ts">
import { session, StatusTag } from '@srm/web-kit'
</script>

<template>
  <div class="head">
    <h1>{{ session.user?.name }}，要處理哪一項？</h1>
    <RouterLink to="/deployments">查看部署狀態</RouterLink>
  </div>
  <ul class="systems">
    <li v-for="app in session.apps" :key="app.key" :data-system="app.key">
      <component :is="app.available ? 'a' : 'div'" class="system" :href="app.available ? app.path : undefined">
        <h2>{{ app.name }}</h2>
        <p class="muted">{{ app.description }}</p>
        <StatusTag v-if="!app.available" tone="neutral">第二階段</StatusTag>
      </component>
    </li>
  </ul>
</template>

<style scoped>
.systems { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); margin: 0; padding: 0; list-style: none; }
.system { display: grid; gap: 0.5rem; align-content: start; justify-items: start; height: 100%; min-height: 9rem; padding: 1.25rem; background: var(--surface); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); text-decoration: none; }
a.system { border-top: 4px solid var(--accent); }
a.system h2 { color: var(--accent); }
a.system:hover { border-color: var(--accent); }
div.system { background: transparent; border-style: dashed; }
</style>
