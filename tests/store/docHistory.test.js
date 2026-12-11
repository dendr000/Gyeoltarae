// Copyright (c) dendr000. MIT License.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MIN_INTERVAL_MS } from '../../shared/docHistory.js'
import { ROOT, freshStore } from '../helpers/store.js'

// 저장할 때 옛 글이 이력으로 남고, 문서 기록 창의 "되돌리기"가 글을 옛 글로 바꾸는지 가짜 api 로 확인한다.
async function openNewDoc(ctx, name = '이력시험') {
  const path = await ctx.api.createFile(ROOT, name)
  await ctx.store.getState().refreshTree()
  await ctx.store.getState().openFile(path, name)
  return path
}

// 5분 간격 규칙 때문에, 사본이 생기게 하려면 저장 사이에 시간을 앞당긴다.
const later = (minutes) => vi.setSystemTime(Date.now() + minutes * 60 * 1000)

describe('문서 이력(가짜 api)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 1, 9, 0, 0))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('두 번째 저장부터 덮어쓰기 직전의 글이 사본으로 남는다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx)
    await ctx.api.writeFile(path, '첫 글')
    later(6)
    await ctx.api.writeFile(path, '둘째 글')
    const list = await ctx.api.listDocHistory(path)
    const texts = await Promise.all(list.map((s) => ctx.api.readDocHistory(path, s.id)))
    expect(texts).toContain('첫 글')
  })

  it('5분 안의 연속 저장은 사본을 늘리지 않고 5분이 지나면 늘린다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx)
    await ctx.api.writeFile(path, 'v1')
    await ctx.api.writeFile(path, 'v2')
    const before = (await ctx.api.listDocHistory(path)).length
    await ctx.api.writeFile(path, 'v3')
    expect((await ctx.api.listDocHistory(path)).length).toBe(before)
    vi.setSystemTime(new Date(2026, 0, 1, 9, 0, 0).getTime() + MIN_INTERVAL_MS + 1000)
    await ctx.api.writeFile(path, 'v4')
    expect((await ctx.api.listDocHistory(path)).length).toBe(before + 1)
  })

  it('사본 이름 형식이 틀리면 읽지 않는다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx)
    await ctx.api.writeFile(path, 'a')
    await ctx.api.writeFile(path, 'b')
    expect(await ctx.api.readDocHistory(path, '../x.md')).toBeNull()
  })

  it('이름을 바꾸면 이력이 따라간다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx, '옛이름')
    await ctx.api.writeFile(path, 'a')
    await ctx.api.writeFile(path, 'b')
    const newPath = await ctx.api.renameFile(path, '새이름')
    expect(await ctx.api.listDocHistory(path)).toEqual([])
    expect((await ctx.api.listDocHistory(newPath)).length).toBe(1)
  })

  it('되돌리기: 글이 옛 글로 바뀌고 되돌리기 전의 글도 사본으로 남는다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx)
    await ctx.api.writeFile(path, '옛 글')
    later(6)
    await ctx.api.writeFile(path, '지금 글')
    await ctx.store.getState().openFile(path, '이력시험')
    const list = await ctx.api.listDocHistory(path)
    const texts0 = await Promise.all(list.map((s) => ctx.api.readDocHistory(path, s.id)))
    const target = list[texts0.indexOf('옛 글')]
    expect(target).toBeDefined()
    const ok = await ctx.state().restoreHistoryVersion(target.id)
    expect(ok).toBe(true)
    expect(ctx.state().rawText).toBe('옛 글')
    expect(await ctx.api.readFile(path)).toBe('옛 글')
    const texts = await Promise.all((await ctx.api.listDocHistory(path)).map((s) => ctx.api.readDocHistory(path, s.id)))
    expect(texts).toContain('지금 글')
  })

  it('열린 문서가 없으면 되돌리지 않는다', async () => {
    const ctx = await freshStore()
    expect(await ctx.state().restoreHistoryVersion('20260101-090000-000.md')).toBe(false)
  })

  it('없는 사본이면 글을 바꾸지 않는다', async () => {
    const ctx = await freshStore()
    const path = await openNewDoc(ctx)
    await ctx.api.writeFile(path, '그대로')
    await ctx.store.getState().openFile(path, '이력시험')
    expect(await ctx.state().restoreHistoryVersion('20990101-000000-000.md')).toBe(false)
    expect(ctx.state().rawText).toBe('그대로')
  })
})
