// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { appendTocAndClearfix } from '../../src/lib/workDocHeader.js'

describe('appendTocAndClearfix', () => {
  it('분류 태그 아래에 빈 줄 하나를 두고 목차와 clearfix 를 붙인다', () => {
    expect(appendTocAndClearfix('[[분류:가]]\n[[분류:가/나]]\n')).toBe('[[분류:가]]\n[[분류:가/나]]\n\n[목차]\n[clearfix]\n')
  })

  it('끝의 여러 빈 줄은 정리하고 빈 줄은 하나만 둔다', () => {
    expect(appendTocAndClearfix('[[분류:가]]\n\n\n')).toBe('[[분류:가]]\n\n[목차]\n[clearfix]\n')
  })

  it('빈 글이면 두 줄만 만든다', () => {
    expect(appendTocAndClearfix('')).toBe('[목차]\n[clearfix]\n')
    expect(appendTocAndClearfix(undefined)).toBe('[목차]\n[clearfix]\n')
  })

  it('두 번 적용해도 결과가 같다', () => {
    const once = appendTocAndClearfix('[[분류:가]]\n')
    expect(appendTocAndClearfix(once)).toBe(once)
  })

  it('이미 있는 줄은 다시 넣지 않고 없는 줄만 채운다', () => {
    expect(appendTocAndClearfix('[[분류:가]]\n\n[목차]\n')).toBe('[[분류:가]]\n\n[목차]\n\n[clearfix]\n')
  })

  it('CRLF 줄바꿈의 기존 줄도 알아본다', () => {
    const text = '[[분류:가]]\r\n\r\n[목차]\r\n[clearfix]\r\n'
    expect(appendTocAndClearfix(text)).toBe(text)
  })
})
