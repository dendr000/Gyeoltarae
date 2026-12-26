// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'

const APP_CSS = new URL('../../src/App.css', import.meta.url)

// App.css 가 불러오는 파일 이름들(적힌 순서).
export function appCssParts() {
  return [...readFileSync(APP_CSS, 'utf8').matchAll(/^@import '([^']+)';$/gm)].map((m) => m[1])
}

// 앱이 쓰는 모양 전체를 적힌 순서대로 이어 붙인 글.
export function readAppCss() {
  return appCssParts().map((name) => readFileSync(new URL(name, APP_CSS), 'utf8')).join('\n')
}
