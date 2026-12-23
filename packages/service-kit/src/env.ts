export function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`缺少環境變數 ${name}`)
  return value
}
