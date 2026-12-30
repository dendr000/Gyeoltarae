// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { hasPasteText } from '../../shared/clipboardPaste.js'

describe('hasPasteText', () => {
  it('글이 없으면(그림만 복사한 경우 등) 붙이지 않는다', () => {
    expect(hasPasteText('', false)).toBe(false)
    expect(hasPasteText('', true)).toBe(false)
  })

  it('줄바꿈뿐인 글은 여러 줄 칸에만 붙인다', () => {
    expect(hasPasteText('\r\n', false)).toBe(true)
    expect(hasPasteText('\r\n', true)).toBe(false)
  })

  it('글이나 공백이 있으면 한 줄 칸에도 붙인다', () => {
    expect(hasPasteText('가\r\n', true)).toBe(true)
    expect(hasPasteText(' ', true)).toBe(true)
  })
})
