// Copyright (c) dendr000. MIT License.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OPEN_TABS_STORAGE_KEY, openTabsKey } from '../../src/lib/tabRestore.js'
import { ROOT, freshStore } from '../helpers/store.js'

// 시작 시 탭 복원: 저장된 탭 목록을 읽어 문서 탭과 보던 탭을 되살린다(설정으로 끌 수 있다).
function installStorage(initial = {}) {
  const data = { ...initial }
  vi.stubGlobal('localStorage', {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v)
    },
    removeItem: (k) => {
      delete data[k]
    },
  })
  return data
}

// 시험용 문서 두 개를 만들어 돌려준다(가짜 작업 폴더에 문서가 하나뿐일 수 있어서).
async function firstTwoDocs(store) {
  const { getApi } = await import('../../src/lib/api.js')
  const api = getApi()
  const pa = await api.createFile(ROOT, '복원A')
  const pb = await api.createFile(ROOT, '복원B')
  await store.getState().refreshTree()
  return [
    { path: pa, name: '복원A' },
    { path: pb, name: '복원B' },
  ]
}

describe('시작 시 탭 복원', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('저장된 탭과 보던 탭을 되살린다', async () => {
    const { store, state } = await freshStore()
    const [a, b] = await firstTwoDocs(store)
    installStorage({ [OPEN_TABS_STORAGE_KEY]: JSON.stringify({ workspace: ROOT, paths: [a.path, b.path], active: a.path }) })

    await state().restoreOpenTabs()

    expect(state().tabs.map((t) => t.openPath)).toEqual([a.path, b.path])
    expect(state().openPath).toBe(a.path)
  })

  it('설정을 끄면 복원하지 않는다', async () => {
    const { store, state, api } = await freshStore()
    const [a] = await firstTwoDocs(store)
    installStorage({ [OPEN_TABS_STORAGE_KEY]: JSON.stringify({ workspace: ROOT, paths: [a.path], active: a.path }) })
    api.__setSettings({ restoreTabs: false })

    await state().restoreOpenTabs()

    expect(state().tabs).toHaveLength(0)
  })

  it('없어진 문서는 건너뛰고 남은 것만 연다', async () => {
    const { store, state } = await freshStore()
    const [a] = await firstTwoDocs(store)
    installStorage({
      [OPEN_TABS_STORAGE_KEY]: JSON.stringify({ workspace: ROOT, paths: [`${ROOT}/없는문서.md`, a.path], active: `${ROOT}/없는문서.md` }),
    })

    await state().restoreOpenTabs()

    expect(state().tabs.map((t) => t.openPath)).toEqual([a.path])
    expect(state().openPath).toBe(a.path)
  })

  it('다른 워크스페이스에서 저장한 것은 쓰지 않는다', async () => {
    const { store, state } = await freshStore()
    const [a] = await firstTwoDocs(store)
    installStorage({ [OPEN_TABS_STORAGE_KEY]: JSON.stringify({ workspace: '/other', paths: [a.path], active: a.path }) })

    await state().restoreOpenTabs()

    expect(state().tabs).toHaveLength(0)
  })

  it('이미 탭이 열려 있으면 건드리지 않는다', async () => {
    const { store, state } = await freshStore()
    const [a, b] = await firstTwoDocs(store)
    await state().openFile(a.path, a.name)
    installStorage({ [OPEN_TABS_STORAGE_KEY]: JSON.stringify({ workspace: ROOT, paths: [b.path], active: b.path }) })

    await state().restoreOpenTabs()

    expect(state().tabs.map((t) => t.openPath)).toEqual([a.path])
  })

  it('저장 항목이 없거나 깨져도 오류 없이 빈 화면이다', async () => {
    const { state } = await freshStore()
    installStorage({ [OPEN_TABS_STORAGE_KEY]: '{깨짐' })
    await expect(state().restoreOpenTabs()).resolves.toBeUndefined()
    expect(state().tabs).toHaveLength(0)
  })

  it('탭을 열면 잠시 뒤 저장 항목에 기록된다', async () => {
    const data = installStorage()
    const { store, state } = await freshStore()
    const [a] = await firstTwoDocs(store)
    await state().openFile(a.path, a.name)
    // 0.3초 모아서 저장하므로 실제 시간으로 기다린다(가짜 시계는 모듈을 불러오는 시간이 길 때 어긋나 흔들렸다)
    // 작업 폴더를 불러올 때 먼저 빈 목록이 저장될 수 있어서, 탭이 든 값이 될 때까지 기다린다
    await vi.waitFor(() => expect(JSON.parse(data[openTabsKey(ROOT)] ?? '{}')).toEqual({ workspace: ROOT, paths: [a.path], active: a.path }), {
      timeout: 3000,
      interval: 50,
    })
  })
})

describe('창마다 따로 저장하는 탭 키', () => {
  it('작업 폴더마다 다른 키이고 대소문자·구분자·끝 슬래시 차이는 같은 키다', () => {
    expect(openTabsKey('D:\\Wiki\\A')).toBe(openTabsKey('d:/wiki/a/'))
    expect(openTabsKey('D:\\Wiki\\A')).not.toBe(openTabsKey('D:\\Wiki\\B'))
    expect(openTabsKey('D:\\Wiki\\A').startsWith(OPEN_TABS_STORAGE_KEY + ':')).toBe(true)
  })
})
