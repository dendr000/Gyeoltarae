// Copyright (c) dendr000. MIT License.
// 사전이 통째로 사라지던 버그의 재현 시험. 실제 디스크 함수(electron/)를 스토어에 이어 임시 폴더에서 돌린다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as files from '../../electron/fileSystem.js'
import * as dictStore from '../../electron/dictStore.js'

let roots = []
let dictDelay = 0

function makeWorkspace(dictText) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-dict-'))
  roots.push(root)
  fs.mkdirSync(path.join(root, '.wikidesk-dict'))
  fs.writeFileSync(files.dictFilePath(root), dictText, 'utf-8')
  return root
}

const readDict = (root) => fs.readFileSync(files.dictFilePath(root), 'utf-8')

async function openStore() {
  vi.resetModules()
  globalThis.window = {
    api: {
      scanWorkspace: async (r) => files.scanTree(r),
      readFile: async (p) => files.readDoc(p),
      readFiles: async (p) => files.readManyFiles(p),
      scanCategories: async (r) => files.scanCategoryPages(r),
      scanData: async (r) => files.scanDataEntries(r),
      scanTemplates: async (r) => files.scanTemplates(r),
      scanImages: async (r) => files.scanImages(r),
      scanSnippets: async (r) => files.scanSnippets(r),
      readDict: async (r) => {
        const text = files.readDictFile(r)
        if (dictDelay) await new Promise((resolve) => setTimeout(resolve, dictDelay))
        return text
      },
      updateDict: async (r, change) => dictStore.updateDictFile(r, change),
    },
  }
  const { useAppStore } = await import('../../src/store/useAppStore.js')
  return useAppStore
}

beforeEach(() => {
  dictDelay = 0
})

afterEach(() => {
  delete globalThis.window
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
  roots = []
})

describe('사전 저장은 디스크의 최신 사전 위에만 쓴다', () => {
  it('사전을 다 읽기 전에 등록해도 기존 항목이 남는다', async () => {
    const root = makeWorkspace('동방(東方)\n서방(西方)\n')
    const store = await openStore()
    dictDelay = 100
    const loading = store.getState().loadWorkspace(root)
    await vi.waitFor(() => expect(store.getState().workspacePath).toBe(root))
    expect(await store.getState().bulkAddDictEntries('남방(南方)')).toBe(1)
    await loading
    expect(readDict(root)).toBe('동방(東方)\n서방(西方)\n남방(南方)\n')
  })

  it('사전을 다 읽기 전에 삭제해도 그 항목만 지워진다', async () => {
    const root = makeWorkspace('동방(東方)\n서방(西方)\n')
    const store = await openStore()
    dictDelay = 100
    const loading = store.getState().loadWorkspace(root)
    await vi.waitFor(() => expect(store.getState().workspacePath).toBe(root))
    await store.getState().deleteDictEntry('동방', '東方')
    await loading
    expect(readDict(root)).toBe('서방(西方)\n')
  })

  it('작업 폴더를 바꾼 직후 등록해도 이전 폴더의 사전이 섞이지 않는다', async () => {
    const first = makeWorkspace('가(加)\n')
    const second = makeWorkspace('나(羅)\n')
    const store = await openStore()
    await store.getState().loadWorkspace(first)
    dictDelay = 100
    const loading = store.getState().loadWorkspace(second)
    await vi.waitFor(() => expect(store.getState().workspacePath).toBe(second))
    await store.getState().bulkAddDictEntries('다(多)')
    await loading
    expect(readDict(second)).toBe('나(羅)\n다(多)\n')
    expect(readDict(first)).toBe('가(加)\n')
  })

  it('다른 창이 등록한 항목을 지우지 않는다', async () => {
    const root = makeWorkspace('동방(東方)\n')
    const store = await openStore()
    await store.getState().loadWorkspace(root)
    fs.appendFileSync(files.dictFilePath(root), '서방(西方)\n')
    await store.getState().bulkAddDictEntries('남방(南方)')
    expect(readDict(root)).toBe('동방(東方)\n서방(西方)\n남방(南方)\n')
  })

  it('등록·삭제한 결과가 화면의 사전(dictMap)에 바로 보인다', async () => {
    const root = makeWorkspace('동방(東方)\n')
    const store = await openStore()
    await store.getState().loadWorkspace(root)
    await store.getState().bulkAddDictEntries('남방(南方)')
    expect(store.getState().dictMap.get('남방')).toEqual(['南方'])
    await store.getState().deleteDictEntry('동방', '東方')
    expect(store.getState().dictMap.has('동방')).toBe(false)
  })
})

describe('사전 항목 수정', () => {
  it('새 값이 규칙에 어긋나면 원래 항목이 그대로 남는다', async () => {
    const root = makeWorkspace('동방(東方)\n서방(西方)\n')
    const store = await openStore()
    await store.getState().loadWorkspace(root)
    expect(await store.getState().replaceDictEntry({ word: '동방', translation: '東方' }, '동방(구)', '東方')).toBe(false)
    expect(readDict(root)).toBe('동방(東方)\n서방(西方)\n')
  })

  it('고친 항목은 원래 자리에 남는다(Alt+H 순환 순서 유지)', async () => {
    const root = makeWorkspace('동방(東方)\n서방(西方)\n')
    const store = await openStore()
    await store.getState().loadWorkspace(root)
    expect(await store.getState().replaceDictEntry({ word: '동방', translation: '東方' }, '동방', '東邦')).toBe(true)
    expect(readDict(root)).toBe('동방(東邦)\n서방(西方)\n')
  })
})
