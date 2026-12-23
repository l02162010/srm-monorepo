// 輸出 JSON 陣列，GitHub Actions 直接拿來當 matrix。
import { affectedUnits } from './units.mjs'

console.log(JSON.stringify(affectedUnits()))
