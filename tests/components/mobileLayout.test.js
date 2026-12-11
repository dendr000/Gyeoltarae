// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/App.css', import.meta.url), 'utf8')

// 폰은 읽기 전용이라 쓰기 버튼이 눈에 보이면 안 된다(눌러도 거절되지만 보이는 것 자체가 혼란).
describe('폰 모드 화면 규칙', () => {
  it.each(['.mobile-mode .tree-actions', '.mobile-mode .tree-delete-btn', '.mobile-mode .wiki-heading-edit-link'])(
    '%s 는 숨긴다',
    (selector) => {
      const i = css.indexOf(selector)
      expect(i).toBeGreaterThan(-1)
      const block = css.slice(i, css.indexOf('}', i))
      expect(block).toMatch(/display:\s*none/)
    },
  )

  it('목록은 화면을 덮는 서랍(fixed)이다', () => {
    const i = css.indexOf('.mobile-mode .app-sidebar {')
    expect(css.slice(i, css.indexOf('}', i))).toMatch(/position:\s*fixed/)
  })
})
