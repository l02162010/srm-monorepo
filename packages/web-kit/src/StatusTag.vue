<script setup lang="ts">
defineProps<{ tone: 'neutral' | 'active' | 'good' | 'bad' }>()
</script>

<template>
  <span class="tag" :data-tone="tone"><slot /></span>
</template>
