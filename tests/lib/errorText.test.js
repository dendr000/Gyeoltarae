// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { errorText } from '../../src/lib/errorText.js'

describe('errorText', () => {
  it('Electron 이 붙인 영어 머리말을 떼고 안내만 남긴다', () => {
    expect(errorText(new Error("Error invoking remote method 'file:rename': Error: 이미 있습니다."))).toBe('이미 있습니다.')
  })

  it('머리말이 없거나 오류 객체가 아니면 그대로 둔다', () => {
    expect(errorText(new Error('이미 있습니다.'))).toBe('이미 있습니다.')
    expect(errorText('글')).toBe('글')
  })
})
