// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { applyDictChange, isWritablePair, parseDictLine } from '../../shared/dictText.js'

const pair = (word, translation) => ({ word, translation })
const BASE = '동방(東方)\n서방(西方)\n'

describe('applyDictChange', () => {
  it('넣기: 맨 끝에 붙이고, 이미 있는 것과 겹친 것은 한 번만 센다', () => {
    const r = applyDictChange(BASE, { add: [pair('동방', '東方'), pair('남방', '南方'), pair('남방', '南方')] })
    expect(r).toEqual({ text: `${BASE}남방(南方)\n`, added: 1, removed: 0 })
  })

  it('빈 사전과, 끝에 줄바꿈이 없는 사전에도 넣는다', () => {
    expect(applyDictChange('', { add: [pair('가', '加')] }).text).toBe('가(加)\n')
    expect(applyDictChange('가(加)', { add: [pair('나', '羅')] }).text).toBe('가(加)\n나(羅)\n')
  })

  it('지우기: 그 쌍만 지우고 같은 원문의 다른 한자와 형식이 다른 줄은 그대로 둔다', () => {
    const text = '동방(東方)\n메모 줄\n동방(東邦)\n\n동방(東方)\n'
    expect(applyDictChange(text, { remove: pair('동방', '東方') })).toEqual({ text: '메모 줄\n동방(東邦)\n\n', added: 0, removed: 2 })
  })

  it('없는 것을 지우면 아무것도 바뀌지 않는다', () => {
    expect(applyDictChange(BASE, { remove: pair('북방', '北方') })).toEqual({ text: BASE, added: 0, removed: 0 })
  })

  it('고치기: 원래 자리에 넣는다. 같은 값이면 바뀌지 않고, 새 값이 이미 있으면 옛것만 지운다', () => {
    expect(applyDictChange(BASE, { remove: pair('동방', '東方'), add: [pair('동방', '東邦')] }).text).toBe('동방(東邦)\n서방(西方)\n')
    expect(applyDictChange(BASE, { remove: pair('동방', '東方'), add: [pair('동방', '東方')] })).toEqual({ text: BASE, added: 0, removed: 0 })
    expect(applyDictChange(BASE, { remove: pair('동방', '東方'), add: [pair('서방', '西方')] }).text).toBe('서방(西方)\n')
  })

  it('고치려던 항목이 그새 지워졌으면 새 값을 끝에 넣는다', () => {
    expect(applyDictChange('서방(西方)\n', { remove: pair('동방', '東方'), add: [pair('동방', '東邦')] }).text).toBe('서방(西方)\n동방(東邦)\n')
  })

  it('윈도우 줄바꿈(CRLF) 사전의 기존 줄을 바꾸지 않는다', () => {
    expect(applyDictChange('가(加)\r\n나(羅)\r\n', { remove: pair('가', '加') }).text).toBe('나(羅)\r\n')
  })

  it('쓸 수 없는 쌍이 섞이면 오류를 던진다', () => {
    for (const bad of [pair('가(나)', '加'), pair('가\n나', '加'), pair('', '加'), pair(' 가', '加'), pair('가', undefined), null]) {
      expect(isWritablePair(bad)).toBe(false)
      expect(() => applyDictChange(BASE, { add: [pair('남방', '南方'), bad] })).toThrow()
    }
  })
})

describe('parseDictLine', () => {
  it('원문(한자) 줄만 읽는다', () => {
    expect(parseDictLine(' 동방 (東方) \r')).toEqual(pair('동방', '東方'))
    for (const bad of ['', '동방', '동방()', '(東方)', '동방(東)(方)', undefined]) expect(parseDictLine(bad)).toBeNull()
  })
})
