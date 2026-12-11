// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { parseOpenTabs, pickRestorable, serializeOpenTabs } from '../../src/lib/tabRestore.js'

const WS = '/w'

describe('serializeOpenTabs', () => {
  it('문서 탭만 저장하고 보던 탭을 기억한다', () => {
    const tabs = [
      { id: 'file:/w/a.md', openPath: '/w/a.md' },
      { id: 'category:분류', openPath: null },
      { id: 'file:/w/b.md', openPath: '/w/b.md' },
    ]
    const saved = JSON.parse(serializeOpenTabs({ tabs, activeTabId: 'file:/w/b.md', workspacePath: WS }))
    expect(saved).toEqual({ workspace: WS, paths: ['/w/a.md', '/w/b.md'], active: '/w/b.md' })
  })

  it('보던 탭이 문서 탭이 아니면 active 는 비운다', () => {
    const tabs = [{ id: 'file:/w/a.md', openPath: '/w/a.md' }, { id: 'category:x', openPath: null }]
    expect(JSON.parse(serializeOpenTabs({ tabs, activeTabId: 'category:x', workspacePath: WS })).active).toBeNull()
  })

  it('워크스페이스가 없으면 null, 탭이 없으면 빈 목록', () => {
    expect(serializeOpenTabs({ tabs: [], activeTabId: null, workspacePath: null })).toBeNull()
    expect(JSON.parse(serializeOpenTabs({ tabs: [], activeTabId: null, workspacePath: WS })).paths).toEqual([])
    expect(JSON.parse(serializeOpenTabs({ tabs: undefined, activeTabId: null, workspacePath: WS })).paths).toEqual([])
  })

  it('같은 경로가 둘이어도 한 번만 저장한다', () => {
    const tabs = [{ id: '1', openPath: '/w/a.md' }, { id: '2', openPath: '/w/a.md' }]
    expect(JSON.parse(serializeOpenTabs({ tabs, activeTabId: '1', workspacePath: WS })).paths).toEqual(['/w/a.md'])
  })
})

describe('parseOpenTabs', () => {
  const raw = JSON.stringify({ workspace: WS, paths: ['/w/a.md', '/w/b.md'], active: '/w/a.md' })

  it('같은 워크스페이스의 저장 값을 읽는다', () => {
    expect(parseOpenTabs(raw, WS)).toEqual({ paths: ['/w/a.md', '/w/b.md'], active: '/w/a.md' })
  })

  it('다른 워크스페이스·빈 값·깨진 글은 빈 값', () => {
    const empty = { paths: [], active: null }
    expect(parseOpenTabs(raw, '/other')).toEqual(empty)
    expect(parseOpenTabs(null, WS)).toEqual(empty)
    expect(parseOpenTabs('', WS)).toEqual(empty)
    expect(parseOpenTabs('{깨짐', WS)).toEqual(empty)
    expect(parseOpenTabs('{"workspace":"/w","paths":"x"}', WS)).toEqual(empty)
    expect(parseOpenTabs(raw, null)).toEqual(empty)
  })

  it('경로가 아닌 값과 목록에 없는 active 는 버린다', () => {
    const odd = JSON.stringify({ workspace: WS, paths: ['/w/a.md', 3, '', null], active: '/w/zzz.md' })
    expect(parseOpenTabs(odd, WS)).toEqual({ paths: ['/w/a.md'], active: null })
  })
})

describe('pickRestorable', () => {
  it('없어진 문서는 건너뛴다', () => {
    const saved = { paths: ['/w/a.md', '/w/gone.md', '/w/b.md'], active: '/w/a.md' }
    expect(pickRestorable(saved, new Set(['/w/a.md', '/w/b.md']))).toEqual({ paths: ['/w/a.md', '/w/b.md'], active: '/w/a.md' })
  })

  it('보던 탭이 없어졌으면 남은 마지막 탭을 보던 탭으로 한다', () => {
    const saved = { paths: ['/w/a.md', '/w/b.md'], active: '/w/b.md' }
    expect(pickRestorable(saved, new Set(['/w/a.md'])).active).toBe('/w/a.md')
  })

  it('전부 없어졌으면 빈 값', () => {
    expect(pickRestorable({ paths: ['/w/x.md'], active: '/w/x.md' }, new Set())).toEqual({ paths: [], active: null })
    expect(pickRestorable(undefined, new Set())).toEqual({ paths: [], active: null })
  })
})
