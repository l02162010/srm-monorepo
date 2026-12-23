import architecture from '@srm/docs/architecture.svg?no-inline'
import businessFlow from '@srm/docs/business-flow.svg?no-inline'
import dependencies from '@srm/docs/dependencies.svg?no-inline'
import releaseFlow from '@srm/docs/release-flow.svg?no-inline'

export const diagrams = [
  { key: 'architecture', name: '系統架構', src: architecture, summary: '請求怎麼進來、各系統怎麼互相呼叫、資料放在哪裡。' },
  { key: 'business-flow', name: '業務流程', src: businessFlow, summary: '從建立採購單、報價、競標到合約生效的完整過程。' },
  { key: 'dependencies', name: '專案相依', src: dependencies, summary: '改動一個專案時，哪些單元需要重新部署。' },
  { key: 'release-flow', name: '獨立部署', src: releaseFlow, summary: '單一單元怎麼上線，失敗時怎麼退回。' },
]
