// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

// 문서 이름을 바꾸거나 옮길 때 다른 문서의 [[링크]] 를 같이 고치는 흐름(가짜 api).
async function setup() {
  const ctx = await freshStore()
  const { api, store } = ctx
  const make = async (dir, name, text) => {
    const path = await api.createFile(dir, name)
    await api.writeFile(path, text)
    return path
  }
  const blue = await make(ROOT, '01 파랑', '파랑 문서')
  const linker = await make(ROOT, '링크문서', '본문 [[파랑]] 과 [[01 파랑|표시]] 그리고 `[[파랑]]` 예시\n')
  const other = await make(ROOT, '무관', '[[초록]] 만 있음')
  await store.getState().refreshTree()
  await store.getState().rebuildIndexes()
  return { ...ctx, blue, linker, other, make }
}

describe('이름 바꾸기와 링크 갱신', () => {
  it('updateLinks 를 켜면 다른 문서의 링크가 새 이름으로 바뀐다(코드 안은 그대로)', async () => {
    const { api, store, blue, linker } = await setup()
    const result = await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    expect(result).toEqual({ docs: 1, links: 2 })
    expect(await api.readFile(linker)).toBe('본문 [[빨강]] 과 [[01 빨강|표시]] 그리고 `[[파랑]]` 예시\n')
  })

  it('별칭으로 건 링크는 이름을 바꿔도 그대로 두고, 개수에도 넣지 않는다', async () => {
    const { api, store, blue, linker } = await setup()
    await api.writeFile(blue, '[[별칭:푸름]]\n파랑 문서')
    await api.writeFile(linker, '[[푸름]] 과 [[파랑]]')
    await store.getState().rebuildIndexes()
    const change = { kind: 'rename', filePath: blue, type: 'file', newName: '01 빨강' }
    expect(store.getState().planDocLinkUpdate(change)).toEqual({ docs: 1, links: 1 })
    await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    expect(await api.readFile(linker)).toBe('[[푸름]] 과 [[빨강]]')
  })

  it('옵션이 없으면 이름만 바뀌고 링크는 그대로다', async () => {
    const { api, store, blue, linker } = await setup()
    await store.getState().renameFile(blue, '01 빨강', 'file')
    expect(await api.readFile(linker)).toContain('[[파랑]]')
  })

  it('링크 없는 문서는 건드리지 않는다', async () => {
    const { api, store, blue, other } = await setup()
    await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    expect(await api.readFile(other)).toBe('[[초록]] 만 있음')
  })

  it('고치기 전의 글은 문서 기록에 사본으로 남는다', async () => {
    const { api, store, blue, linker } = await setup()
    await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    const list = await api.listDocHistory(linker)
    const texts = await Promise.all(list.map((s) => api.readDocHistory(linker, s.id)))
    expect(texts.some((t) => t.includes('[[파랑]] 과'))).toBe(true)
  })

  it('열려 있는 탭의 글도 새 글로 바뀌어 나중에 옛 링크로 되돌려 저장하지 않는다', async () => {
    const { api, store, state, blue, linker } = await setup()
    await store.getState().openFile(linker, '링크문서')
    await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    expect(state().rawText).toContain('[[빨강]]')
    expect(state().isDirty).toBe(false)
    expect(await api.readFile(linker)).toContain('[[빨강]]')
  })

  it('바꿀 링크 수는 planDocLinkUpdate 가 미리 센다(아무것도 바꾸지 않음)', async () => {
    const { api, store, blue, linker } = await setup()
    const plan = store.getState().planDocLinkUpdate({ kind: 'rename', filePath: blue, type: 'file', newName: '01 빨강' })
    expect(plan).toEqual({ docs: 1, links: 2 })
    expect(await api.readFile(linker)).toContain('[[파랑]]')
  })

  it('가리키는 링크가 없으면 plan 은 0개다', async () => {
    const { store, other } = await setup()
    expect(store.getState().planDocLinkUpdate({ kind: 'rename', filePath: other, type: 'file', newName: '새이름' })).toEqual({ docs: 0, links: 0 })
  })

  it('링크를 고친 뒤 색인도 새 글로 맞춰져, 이어서 바꿀 때 개수를 제대로 센다', async () => {
    const { store, blue } = await setup()
    await store.getState().renameFile(blue, '01 빨강', 'file', { updateLinks: true })
    const red = store.getState().tree.flatMap((n) => n.children ?? [n]).find((n) => n.name === '01 빨강').path
    const plan = store.getState().planDocLinkUpdate({ kind: 'rename', filePath: red, type: 'file', newName: '01 노랑' })
    expect(plan).toEqual({ docs: 1, links: 2 })
  })

  it('없는 경로는 plan 이 0개다', async () => {
    const { store } = await setup()
    expect(store.getState().planDocLinkUpdate({ kind: 'rename', filePath: `${ROOT}/없음.md`, type: 'file', newName: 'x' })).toEqual({ docs: 0, links: 0 })
  })
})

describe('폴더·이동과 (폴더) 링크', () => {
  it('폴더 이름을 바꾸면 안의 문서를 가리키는 (폴더) 링크가 바뀐다', async () => {
    const { api, store, make } = await setup()
    const dirA = await api.createFolder(ROOT, '가')
    const dirB = await api.createFolder(ROOT, '나')
    await make(dirA, '동명', 'A')
    await make(dirB, '동명', 'B')
    const linker = await make(ROOT, '모음', '[[동명(가)]] [[동명(나)]]')
    await store.getState().refreshTree()
    await store.getState().rebuildIndexes()
    await store.getState().renameFile(dirA, '다', 'dir', { updateLinks: true })
    expect(await api.readFile(linker)).toBe('[[동명(다)]] [[동명(나)]]')
  })

  it('이동해도 이름만으로 풀리는 링크는 그대로다', async () => {
    const { api, store, blue, linker } = await setup()
    const dest = await api.createFolder(ROOT, '보관')
    await store.getState().refreshTree()
    const result = await store.getState().moveFile(blue, dest, 'file', { updateLinks: true })
    expect(result).toEqual({ docs: 0, links: 0 })
    expect(await api.readFile(linker)).toContain('[[파랑]]')
  })

  it('이동하면 (폴더) 링크는 새 폴더 이름으로 바뀐다', async () => {
    const { api, store, make } = await setup()
    const dirA = await api.createFolder(ROOT, '가')
    const dirB = await api.createFolder(ROOT, '나')
    const dirC = await api.createFolder(ROOT, '다')
    const moved = await make(dirA, '동명', 'A')
    await make(dirB, '동명', 'B')
    const linker = await make(ROOT, '모음', '[[동명(가)]]')
    await store.getState().refreshTree()
    await store.getState().rebuildIndexes()
    await store.getState().moveFile(moved, dirC, 'file', { updateLinks: true })
    expect(await api.readFile(linker)).toBe('[[동명(다)]]')
  })
})
