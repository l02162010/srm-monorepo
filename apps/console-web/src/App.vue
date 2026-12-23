<script setup lang="ts">
import { AppShell } from '@srm/web-kit'
</script>

<template>
  <AppShell system="console">
    <nav class="sections" aria-label="內部平台">
      <RouterLink to="/reviews">審核台</RouterLink>
      <RouterLink to="/diagrams/architecture" :class="{ current: $route.path.startsWith('/diagrams') }">系統圖</RouterLink>
    </nav>
    <RouterView />
  </AppShell>
</template>

<style scoped>
.sections { display: flex; gap: 1.5rem; border-bottom: 1px solid var(--line); }
.sections a { padding: 0.5rem 0; color: var(--muted); text-decoration: none; border-bottom: 3px solid transparent; }
.sections a:hover { color: var(--ink); }
.sections a[aria-current], .sections a.current { color: var(--accent); font-weight: 700; border-color: var(--accent); }
</style>
