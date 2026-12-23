import { onMounted, onUnmounted, ref } from 'vue'

/** 訂閱變動並自動重連；競標服務重新部署時畫面會恢復，不需要重新整理。 */
export function useLive(auctionId: string, onChange: () => void) {
  const connected = ref(false)
  let source: EventSource | undefined
  let retry: ReturnType<typeof setTimeout> | undefined

  function connect() {
    source = new EventSource('/api/bidding/live?auction=' + encodeURIComponent(auctionId))
    source.addEventListener('changed', () => {
      connected.value = true
      onChange()
    })
    source.onerror = () => {
      connected.value = false
      // 瀏覽器只會對斷線自動重連；收到 502 之類的回應時會直接關閉，要自己重試。
      if (source?.readyState === EventSource.CLOSED) retry = setTimeout(connect, 1500)
    }
  }

  onMounted(connect)
  onUnmounted(() => {
    clearTimeout(retry)
    source?.close()
  })
  return connected
}
