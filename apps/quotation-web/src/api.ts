import type { components, paths } from '@srm/spec-quotation'
import { createApi } from '@srm/web-kit'

export type Rfq = components['schemas']['Rfq']
export const api = createApi<paths>()
