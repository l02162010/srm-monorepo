// 用法：node with-env.mjs <env 檔> <指令...>，讓非 Node 的程式也能讀同一種 .env 檔。
import { spawn } from 'node:child_process'

const [file, command, ...args] = process.argv.slice(2)
process.loadEnvFile(file)
const child = spawn(command, args, { stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => process.exit(code ?? 1))
