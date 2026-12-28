// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { AUDIO_MODES, loadAudioMode, modeInfo, nextMode, pickList, pickNext, saveAudioMode } from '../../src/lib/audioQueue.js'

describe('pickNext: 다음 곡 고르기', () => {
  it('적힌 순서로 가고, 끝에서는 되풀이할 때만 처음으로 간다', () => {
    const names = ['가', '나', '다']
    expect(pickNext(names, '가', 1, false)).toBe('나')
    expect(pickNext(names, '다', 1, false)).toBeNull()
    expect(pickNext(names, '다', 1, true)).toBe('가')
    expect(pickNext(names, '가', -1, true)).toBe('다')
  })
  it('같은 곡이 여러 번 적혀 있어도 한 번만 센다', () => {
    expect(pickNext(['가', '나', '가', '다'], '가', 1, false)).toBe('나')
    expect(pickNext(['가', '나', '가', '다'], '나', 1, false)).toBe('다')
  })
  it('곡이 하나뿐이면 되풀이할 때 자기 자신, 지금 곡이 문서에 없으면 null', () => {
    expect(pickNext(['가'], '가', 1, true)).toBe('가')
    expect(pickNext(['가', '나'], '지운 곡', 1, true)).toBeNull()
    expect(pickNext([], '가', 1, true)).toBeNull()
  })
})

describe('pickList: 재생을 누른 재생목록 다시 찾기', () => {
  const lists = [{ title: '여름', names: ['가'] }, { title: '겨울', names: ['나', '다'] }, { title: '여름', names: ['라'] }]
  it('제목이 같은 목록이 여럿이면 몇 번째인지로 가린다', () => {
    expect(pickList(lists, { title: '여름', nth: 0 }, '가')).toEqual(['가'])
    expect(pickList(lists, { title: '여름', nth: 1 }, '라')).toEqual(['라'])
  })
  it('제목을 고쳤으면 지금 곡이 든 목록으로 보고, 목록이 없어졌으면 빈 목록', () => {
    expect(pickList(lists, { title: '옛 제목', nth: 0 }, '다')).toEqual(['나', '다'])
    expect(pickList(lists, { title: '옛 제목', nth: 0 }, '모름')).toEqual([])
  })
})

describe('재생 방식', () => {
  it('재생목록에서는 문서 대신 목록이라고 보여 준다', () => {
    expect([modeInfo('doc', false).label, modeInfo('doc', true).label, modeInfo('all', true).label, modeInfo('one', true).label]).toEqual(['문서 연속', '목록 연속', '목록 반복', '한 곡 반복'])
  })
  it('단추를 누를 때마다 한 번만 → 한 곡 반복 → 문서 연속 → 전체 반복 → 한 번만', () => {
    const seen = ['once']
    for (let i = 0; i < AUDIO_MODES.length; i += 1) seen.push(nextMode(seen.at(-1)))
    expect(seen).toEqual(['once', 'one', 'doc', 'all', 'once'])
  })
  it('저장한 방식을 되살리고, 없거나 모르는 값이면 한 번만', () => {
    const data = {}
    const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v) }
    expect(loadAudioMode(storage)).toBe('once')
    saveAudioMode('all', storage)
    expect(loadAudioMode(storage)).toBe('all')
    saveAudioMode('이상한 값', storage)
    expect(loadAudioMode(storage)).toBe('once')
    expect(loadAudioMode(null)).toBe('once')
  })
})
