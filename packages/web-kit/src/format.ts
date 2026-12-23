const number = new Intl.NumberFormat('zh-TW')
const dateTime = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const time = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

export const formatNumber = (value: number) => number.format(value)
export const formatMoney = (value: number) => 'NT$ ' + number.format(value)
export const formatDateTime = (value: string) => dateTime.format(new Date(value))
export const formatTime = (value: string) => time.format(new Date(value))

export function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const pad = (part: number) => String(part).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const rest = pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60)
  return hours > 0 ? pad(hours) + ':' + rest : rest
}
