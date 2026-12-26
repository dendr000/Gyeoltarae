// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const DIR = new URL('../../src/store/', import.meta.url)
const parts = readdirSync(DIR).map((name) => ({ name, text: readFileSync(new URL(name, DIR), 'utf8') }))
const code = (text) => text.replace(/^\s*\/\/.*$/gm, '')

// 기능별 조각을 한 스토어로 펼쳐 합치므로, 같은 이름이 두 조각에 있으면 뒤엣것이 말없이 앞엣것을 덮는다.
function namesReturned(text) {
  const start = text.indexOf('\n  return {\n')
  if (start < 0) return []
  const body = text.slice(start, text.indexOf('\n  }\n', start))
  return [...body.matchAll(/^ {4}(?:async )?([A-Za-z]\w*)(?=[:(,])/gm)].map((m) => m[1])
}

describe('앱 상태를 나눈 조각들(src/store)', () => {
  it('조각은 합치는 파일(useAppStore.js)을 불러오지 않는다', () => {
    const bad = parts.filter((p) => p.name !== 'useAppStore.js' && /useAppStore/.test(code(p.text))).map((p) => p.name)
    expect(bad).toEqual([])
  })

  it('두 조각이 같은 이름의 상태나 동작을 만들지 않는다', () => {
    const names = parts.filter((p) => /^export function create\w+\(set, get/m.test(p.text)).flatMap((p) => namesReturned(p.text))
    expect(names.length).toBeGreaterThan(100)
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([])
  })

  it('한 파일이 다시 600줄을 넘게 커지지 않는다', () => {
    expect(parts.filter((p) => p.text.split('\n').length > 600).map((p) => p.name)).toEqual([])
  })
})
