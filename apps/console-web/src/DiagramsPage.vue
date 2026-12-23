<script setup lang="ts">
import { computed } from 'vue'
import { diagrams } from './diagrams.ts'

const props = defineProps<{ name: string }>()
const current = computed(() => diagrams.find((diagram) => diagram.key === props.name) ?? diagrams[0]!)
</script>

<template>
  <h1>系統圖</h1>
  <nav class="tabs" aria-label="系統圖">
    <RouterLink v-for="diagram in diagrams" :key="diagram.key" :to="'/diagrams/' + diagram.key">{{ diagram.name }}</RouterLink>
  </nav>
  <div class="head">
    <p>{{ current.summary }}</p>
    <a :href="current.src" target="_blank">開啟原圖</a>
  </div>
  <a class="sheet" :href="current.src" target="_blank" :aria-label="'開啟原圖：' + current.name">
    <img :key="current.key" :src="current.src" :alt="current.name + '圖。' + current.summary" />
  </a>
</template>

<style scoped>
.tabs { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.tabs a { display: flex; align-items: center; min-height: 2.5rem; padding: 0 1rem; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); color: var(--ink); text-decoration: none; }
.tabs a:hover { border-color: var(--accent); }
.tabs a[aria-current] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); font-weight: 700; }
/* 大圖可以超出內文寬度，讓圖上的字維持可讀。 */
.sheet { --wide: min(100vw - 4rem, 96rem); display: block; width: max(100%, var(--wide)); margin-left: min(0px, (100% - var(--wide)) / 2); overflow-x: auto; background: #fff; border: 1px solid var(--line); border-radius: 6px; }
.sheet img { display: block; width: 100%; min-width: 48rem; height: auto; }
</style>
