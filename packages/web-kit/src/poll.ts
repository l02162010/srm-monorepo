import { onMounted, onUnmounted } from 'vue'

/** 進入頁面時先讀一次，之後定時更新；分頁在背景時暫停。 */
export function usePolling(load: () => Promise<void>, milliseconds: number): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  async function tick() {
    if (!document.hidden) await load()
    if (!stopped) timer = setTimeout(tick, milliseconds)
  }
  onMounted(tick)
  onUnmounted(() => {
    stopped = true
    clearTimeout(timer)
  })
}
