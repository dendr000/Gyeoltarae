// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// 이름 바꾸기·이동이 링크 갱신 확인을 거쳐 저장소에 updateLinks 로 전달되는지 지킨다. 규칙은 tests/lib/docLinkRewrite.test.js.
const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8')

describe('링크 갱신 연결(App)', () => {
  it('이름 바꾸기는 먼저 plan 으로 개수를 세고, 고른 결과를 updateLinks 로 넘긴다', () => {
    expect(app).toMatch(/planDocLinkUpdate\(\{ kind: 'rename'/)
    expect(app).toMatch(/renameFile\(filePath, newName, type, \{ updateLinks: choice === 'update' \}\)/)
  })

  it('이동도 같은 흐름이다', () => {
    expect(app).toMatch(/planDocLinkUpdate\(\{ kind: 'move'/)
    expect(app).toMatch(/moveFile\(filePath, destDirPath, type, \{ updateLinks: choice === 'update' \}\)/)
  })

  it('"그만둠" 을 고르면 이름을 바꾸거나 옮기기 전에 끝낸다', () => {
    expect(app.match(/if \(choice === 'abort'\) return/g) ?? []).toHaveLength(2)
  })

  it('묻는 일은 앱 안의 창을 쓰는 askLinkUpdate 가 한다(규칙은 tests/lib/askLinkUpdate.test.js)', () => {
    expect(app.match(/await askLinkUpdate\(requestConfirm, plan, '(rename|move)'\)/g) ?? []).toHaveLength(2)
  })
})
