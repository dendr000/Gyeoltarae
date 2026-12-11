// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { EXPANDED_KEY, COLLAPSED_KEY, isFolderOpen, rememberFolderOpen } from '../../src/lib/treeOpenState.js'

function memory() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m }
}

describe('폴더 펼침 기억', () => {
  it('PC 는 기본 펼침이고 접은 폴더만 기억한다', () => {
    const s = memory()
    expect(isFolderOpen('a', false, s)).toBe(true)
    rememberFolderOpen('a', false, false, s)
    expect(isFolderOpen('a', false, s)).toBe(false)
    expect(isFolderOpen('b', false, s)).toBe(true)
    rememberFolderOpen('a', true, false, s)
    expect(isFolderOpen('a', false, s)).toBe(true)
    expect(JSON.parse(s.m.get(COLLAPSED_KEY))).toEqual([])
  })

  it('폰은 기본 접힘이고 펼친 폴더만 기억한다(PC 의 기억과 섞이지 않는다)', () => {
    const s = memory()
    expect(isFolderOpen('a', true, s)).toBe(false)
    rememberFolderOpen('a', true, true, s)
    expect(isFolderOpen('a', true, s)).toBe(true)
    expect(isFolderOpen('b', true, s)).toBe(false)
    rememberFolderOpen('a', false, true, s)
    expect(isFolderOpen('a', true, s)).toBe(false)
    expect(s.m.has(COLLAPSED_KEY)).toBe(false)
    expect(s.m.has(EXPANDED_KEY)).toBe(true)
  })

  it('저장소가 없거나 깨져 있어도 기본값으로 동작한다', () => {
    expect(isFolderOpen('a', true, null)).toBe(false)
    expect(isFolderOpen('a', false, null)).toBe(true)
    const broken = { getItem: () => '{not json', setItem: () => { throw new Error('x') } }
    expect(isFolderOpen('a', true, broken)).toBe(false)
    expect(() => rememberFolderOpen('a', true, true, broken)).not.toThrow()
    const notArray = { getItem: () => '{"a":1}', setItem() {} }
    expect(isFolderOpen('a', false, notArray)).toBe(true)
  })
})
