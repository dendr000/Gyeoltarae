// Copyright (c) dendr000. MIT License.
// 편집창(EditorPane)에 진짜 키보드·마우스 신호를 보내, 결과가 기록해 둔 것(expected.json)과 같은지 본다. 목록은 cases.js.
// 동작을 일부러 바꿨다면 아래로 다시 기록하고, 바뀐 줄이 의도한 것뿐인지 git diff 로 꼭 확인한다.
//   npm run test:editor:record
import fs from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { CASES } from './cases.js'
import { runEditorCases } from './run.js'

const EXPECTED = new URL('./expected.json', import.meta.url)

describe('편집창의 키와 단추', () => {
  let results = {}
  let expected = {}

  beforeAll(async () => {
    results = await runEditorCases(CASES)
    if (process.env.EDITOR_RECORD === '1') fs.writeFileSync(EXPECTED, `${JSON.stringify(results, null, 2)}\n`)
    expected = JSON.parse(fs.readFileSync(EXPECTED, 'utf8'))
  }, 150_000)

  it('시험 이름이 겹치지 않고, 기록과 목록이 같다', () => {
    expect(new Set(CASES.map((c) => c.name)).size).toBe(CASES.length)
    expect(Object.keys(expected).sort()).toEqual(CASES.map((c) => c.name).sort())
  })

  it.each(CASES.map((c) => c.name))('%s', (name) => {
    expect(results[name]).toBeDefined()
    expect(results[name]).not.toHaveProperty('실패')
    expect(results[name]).toEqual(expected[name])
  })
})
