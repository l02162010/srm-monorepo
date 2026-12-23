// 產生 GitLab 子流水線：每個受影響的部署單元一個 job，沒受影響的不會出現。
// 輸出 JSON，它同時也是合法的 YAML。
import { affectedUnits, units } from './units.mjs'

// 合併請求只驗證映像建得起來，進到預設分支才推送。
const push = Boolean(process.env.CI_COMMIT_BRANCH) && process.env.CI_COMMIT_BRANCH === process.env.CI_DEFAULT_BRANCH

const imageJob = (unit) => ({
  image: 'docker:28',
  services: ['docker:28-dind'],
  variables: { DOCKER_TLS_CERTDIR: '/certs', IMAGE: '$CI_REGISTRY_IMAGE/' + unit + ':$CI_COMMIT_SHORT_SHA' },
  script: [
    [
      'docker build -f ' + units[unit] + '/Dockerfile -t "$IMAGE"',
      '--build-arg APP_VERSION="$CI_COMMIT_SHORT_SHA"',
      '--build-arg GIT_SHA="$CI_COMMIT_SHA"',
      '--build-arg BUILT_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .',
    ].join(' '),
    ...(push
      ? ['echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin', 'docker push "$IMAGE"']
      : []),
    // 部署到實際環境的步驟接在這裡：把這個單元的映像版本改成 $IMAGE，其他單元不動。
  ],
})

const affected = affectedUnits()
const jobs = Object.fromEntries(affected.map((unit) => ['image ' + unit, imageJob(unit)]))
// 子流水線至少要有一個 job。
if (affected.length === 0) jobs['no images'] = { image: 'alpine:3.22', script: ['echo "沒有受影響的部署單元"'] }

console.log(JSON.stringify(jobs, null, 2))
