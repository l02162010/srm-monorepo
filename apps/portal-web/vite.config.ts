import { defineWebApp } from '@srm/web-kit/vite'

export default defineWebApp({ base: '/', port: 5173, apps: { '/procurement': 5174, '/bidding': 5175, '/console': 5176, '/quotation': 5177, '/contract': 5178 } })
