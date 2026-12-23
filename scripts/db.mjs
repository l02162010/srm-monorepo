// 啟動資料庫，並確保每個服務的角色與 schema 都存在。
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './units.mjs'

const compose = (args, options) =>
  execFileSync('docker', ['compose', '--progress', 'quiet', '-f', 'deploy/compose.yml', ...args], { cwd: root, stdio: 'inherit', ...options })

compose(['up', '-d', '--wait', 'db'])
compose(['exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'srm', '-q', '-v', 'ON_ERROR_STOP=1'], {
  input: readFileSync(join(root, 'deploy/init.sql')),
  stdio: ['pipe', 'inherit', 'inherit'],
})
