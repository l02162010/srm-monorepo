// 建置並替換單一部署單元，其他容器不動；健康檢查沒過就自動退回上一版。
//   pnpm release bidding-api          部署指定單元（可列多個）
//   pnpm release --affected           只部署受 git 變更影響的單元
//   pnpm release --all                全部部署（第一次使用）
//   pnpm rollback bidding-api         退回上一版
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { affectedUnits, root, units } from './units.mjs'

const versionsFile = join(root, 'deploy/versions.env')
const historyFile = join(root, 'deploy/releases.json')

const args = process.argv.slice(2)
const flags = new Set(args.filter((arg) => arg.startsWith('--')))
const names = args.filter((arg) => !arg.startsWith('--'))
const targets = flags.has('--all') ? Object.keys(units) : flags.has('--affected') ? affectedUnits() : names

const unknown = targets.filter((name) => !(name in units))
if (unknown.length > 0) fail('不認得的部署單元：' + unknown.join('、') + '\n可用：' + Object.keys(units).join('、'))
if (targets.length === 0) {
  if (flags.has('--affected')) {
    console.log('沒有受影響的部署單元。')
    process.exit(0)
  }
  fail('請指定部署單元，例如：pnpm release bidding-api')
}

const history = existsSync(historyFile) ? JSON.parse(readFileSync(historyFile, 'utf8')) : {}
if (!existsSync(versionsFile)) saveVersions()

const before = containers()
if (flags.has('--rollback')) for (const unit of targets) rollback(unit)
else {
  run(process.execPath, ['scripts/db.mjs'])
  compose('up', '-d', 'gateway')
  for (const unit of targets) release(unit)
}
report()

function release(unit) {
  const now = new Date()
  const commit = gitCommit()
  const version = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '-' + commit
  console.log('\n▶ ' + unit + ' ' + version)
  run('docker', [
    'build', '--quiet', '-f', units[unit] + '/Dockerfile', '-t', 'srm/' + unit + ':' + version,
    '--build-arg', 'APP_VERSION=' + version, '--build-arg', 'GIT_SHA=' + commit, '--build-arg', 'BUILT_AT=' + now.toISOString(), '.',
  ])
  const previous = history[unit] ?? []
  if (activate(unit, [version, ...previous].slice(0, 10))) return
  run('docker', ['logs', '--tail', '20', containers()[unit]?.id ?? ''], { optional: true })
  if (previous.length === 0) fail(unit + ' 啟動失敗，而且沒有上一版可以退回。')
  console.error('✗ ' + unit + ' 健康檢查沒過，退回 ' + previous[0])
  fail(activate(unit, previous) ? '已退回上一版，服務正常。' : '退回後仍不正常，請檢查 docker logs。')
}

function rollback(unit) {
  const [, ...older] = history[unit] ?? []
  if (older.length === 0) fail(unit + ' 沒有上一版可以退回。')
  console.log('\n↩ ' + unit + ' 退回 ' + older[0])
  if (!activate(unit, older)) fail(unit + ' 退回後健康檢查沒過。')
}

function activate(unit, versions) {
  history[unit] = versions
  saveVersions()
  // --no-deps 確保只替換這一個容器。
  return compose('up', '-d', '--no-deps', '--wait', '--wait-timeout', '60', unit)
}

function saveVersions() {
  writeFileSync(historyFile, JSON.stringify(history, null, 2) + '\n')
  const lines = Object.entries(history).map(([unit, [version]]) => unit.toUpperCase().replaceAll('-', '_') + '_TAG=' + version)
  writeFileSync(versionsFile, lines.join('\n') + '\n')
}

function compose(...rest) {
  return run('docker', ['compose', '--progress', 'quiet', '--env-file', versionsFile, '-f', 'deploy/compose.yml', ...rest], { optional: true })
}

function containers() {
  const output = execFileSync('docker', ['ps', '--filter', 'label=com.docker.compose.project=srm', '--format', '{{.Label "com.docker.compose.service"}} {{.ID}}'], { encoding: 'utf8' })
  return Object.fromEntries(output.trim().split('\n').filter(Boolean).map((line) => line.split(' ')).map(([name, id]) => [name, { id }]))
}

function report() {
  const after = containers()
  console.log('')
  for (const unit of Object.keys(units)) {
    if (!after[unit]) continue
    const same = before[unit]?.id === after[unit].id
    console.log((same ? '  未變動  ' : '✓ 已替換  ') + unit.padEnd(17) + (history[unit]?.[0] ?? ''))
  }
  console.log('\nhttp://localhost:8080')
}

function gitCommit() {
  try {
    const git = (...rest) => execFileSync('git', rest, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain') ? '-dirty' : '')
  } catch {
    return 'nogit'
  }
}

function run(command, rest, { optional = false } = {}) {
  try {
    execFileSync(command, rest, { cwd: root, stdio: 'inherit' })
    return true
  } catch {
    if (!optional) fail(command + ' ' + rest[0] + ' 失敗')
    return false
  }
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
