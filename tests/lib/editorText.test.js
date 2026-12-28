// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { toEditorOffset, toEditorText } from '../../src/lib/editorText.js'

describe('편집창의 글과 자리', () => {
  it('줄바꿈을 한 글자로 바꾸고, 이미 한 글자면 그대로다', () => {
    expect(toEditorText('가\r\n나\r다\n라')).toBe('가\n나\n다\n라')
    expect(toEditorText('가\n나')).toBe('가\n나')
    expect(toEditorText('')).toBe('')
  })
  it('원문의 자리를 편집창의 자리로 바꾼다', () => {
    const raw = '가\r\n나\r\n다'
    for (const ch of ['가', '나', '다']) expect(toEditorOffset(raw, raw.indexOf(ch))).toBe(toEditorText(raw).indexOf(ch))
    expect(toEditorOffset('가\n나', 2)).toBe(2)
    expect(toEditorOffset(raw, 999)).toBe(5)
  })
})
