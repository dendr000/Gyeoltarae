// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import {
  MAX_SNAPSHOTS,
  MIN_INTERVAL_MS,
  formatSnapshotTime,
  isSnapshotId,
  pickSnapshotsToPrune,
  relativeDocPath,
  shouldSnapshot,
  snapshotId,
  snapshotTimeMs,
  uniqueSnapshotId,
} from '../../shared/docHistory.js'

const NOW = 10_000_000

describe('shouldSnapshot', () => {
  it('처음 저장(사본이 아직 없음)이면 옛 글을 남긴다', () => {
    expect(shouldSnapshot({ previous: '옛 글', next: '새 글', lastSnapshotMs: null, nowMs: NOW })).toBe(true)
  })

  it('디스크에 옛 글이 없거나 비어 있으면 남기지 않는다', () => {
    expect(shouldSnapshot({ previous: null, next: '새 글', nowMs: NOW })).toBe(false)
    expect(shouldSnapshot({ previous: undefined, next: '새 글', nowMs: NOW })).toBe(false)
    expect(shouldSnapshot({ previous: '', next: '새 글', nowMs: NOW })).toBe(false)
  })

  it('글이 그대로면 남기지 않는다(force 여도)', () => {
    expect(shouldSnapshot({ previous: '같음', next: '같음', nowMs: NOW })).toBe(false)
    expect(shouldSnapshot({ previous: '같음', next: '같음', nowMs: NOW, force: true })).toBe(false)
  })

  it('최근 사본이 5분 안이면 건너뛰고 5분 이상이면 남긴다', () => {
    const base = { previous: '가'.repeat(10), next: '가'.repeat(11) }
    expect(shouldSnapshot({ ...base, lastSnapshotMs: NOW - MIN_INTERVAL_MS + 1, nowMs: NOW })).toBe(false)
    expect(shouldSnapshot({ ...base, lastSnapshotMs: NOW - MIN_INTERVAL_MS, nowMs: NOW })).toBe(true)
  })

  it('글이 절반 아래로 확 줄면 간격과 상관없이 남긴다', () => {
    const previous = '가'.repeat(400)
    expect(shouldSnapshot({ previous, next: '가'.repeat(100), lastSnapshotMs: NOW - 1000, nowMs: NOW })).toBe(true)
    expect(shouldSnapshot({ previous, next: '', lastSnapshotMs: NOW - 1000, nowMs: NOW })).toBe(true)
  })

  it('조금 줄거나 짧은 글은 큰 삭제로 보지 않는다', () => {
    expect(shouldSnapshot({ previous: '가'.repeat(400), next: '가'.repeat(300), lastSnapshotMs: NOW - 1000, nowMs: NOW })).toBe(false)
    expect(shouldSnapshot({ previous: '가'.repeat(100), next: '가', lastSnapshotMs: NOW - 1000, nowMs: NOW })).toBe(false)
  })

  it('force 이면 간격과 상관없이 남긴다', () => {
    expect(shouldSnapshot({ previous: '옛', next: '새', lastSnapshotMs: NOW - 1, nowMs: NOW, force: true })).toBe(true)
  })
})

describe('사본 이름', () => {
  const date = new Date(2026, 11, 11, 20, 40, 12, 345)

  it('시각이 들어간 이름을 만들고 다시 시각으로 읽는다', () => {
    const id = snapshotId(date)
    expect(id).toBe('20261211-204012-345.md')
    expect(snapshotTimeMs(id)).toBe(date.getTime())
    expect(formatSnapshotTime(id)).toBe('2026-12-11 20:40')
  })

  it('형식이 틀린 이름은 null·빈 글이다', () => {
    expect(isSnapshotId('abc.md')).toBe(false)
    expect(isSnapshotId('../20261211-204012-345.md')).toBe(false)
    expect(isSnapshotId(null)).toBe(false)
    expect(snapshotTimeMs('abc')).toBeNull()
    expect(formatSnapshotTime('abc')).toBe('')
  })

  it('같은 밀리초 이름이 있으면 한 칸 뒤로 민다', () => {
    const first = snapshotId(date)
    expect(uniqueSnapshotId(date, [first])).toBe('20261211-204012-346.md')
    expect(uniqueSnapshotId(date, [])).toBe(first)
  })
})

describe('pickSnapshotsToPrune', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => snapshotId(new Date(2026, 0, 1, 0, 0, i)))

  it('한도 이하면 지울 것이 없다', () => {
    expect(pickSnapshotsToPrune(ids(MAX_SNAPSHOTS))).toEqual([])
    expect(pickSnapshotsToPrune([])).toEqual([])
  })

  it('한도를 넘으면 가장 오래된 것부터 넘친 만큼 고른다', () => {
    const all = ids(MAX_SNAPSHOTS + 3)
    expect(pickSnapshotsToPrune([...all].reverse())).toEqual(all.slice(0, 3))
  })

  it('형식이 틀린 파일은 세지도 지우지도 않는다', () => {
    const all = ids(5)
    expect(pickSnapshotsToPrune([...all, 'memo.txt'], 3)).toEqual(all.slice(0, 2))
  })
})

describe('relativeDocPath', () => {
  it('작업 폴더 안의 문서는 /로 된 상대 경로', () => {
    expect(relativeDocPath('D:\\Wiki', 'D:\\Wiki\\강의\\문서.md')).toBe('강의/문서.md')
    expect(relativeDocPath('/w', '/w/a/b.md')).toBe('a/b.md')
  })

  it('작업 폴더 밖·같은 경로·.. 이 든 경로는 null', () => {
    expect(relativeDocPath('/w', '/other/a.md')).toBeNull()
    expect(relativeDocPath('/w', '/w')).toBeNull()
    expect(relativeDocPath('/w', '/w/../x.md')).toBeNull()
    expect(relativeDocPath('/w', '/wiki/a.md')).toBeNull()
    expect(relativeDocPath('', '/w/a.md')).toBeNull()
  })
})
