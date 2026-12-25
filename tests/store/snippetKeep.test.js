// Copyright (c) dendr000. MIT License.
// 문서를 저장하거나 분류·이미지를 다룰 때 상용구(1만 개가 넘을 수 있다)를 처음부터 다시 읽던 문제의 재현 시험.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

const FOLDER = '시험'
const keyOf = (title) => `${FOLDER}/${title}`

let ctx
let scans // 상용구 폴더 전체를 훑은 횟수
let reads // 읽은 상용구 파일 경로
let watch // 감시기 알림을 흉내 낸다: watch(종류, 경로)

beforeEach(async () => {
  ctx = await freshStore()
  const { api, state } = ctx
  api.onWatchEvent = (callback) => {
    watch = (eventType, path) => callback({ eventType, path })
    return () => {}
  }
  for (const title of ['하나', '둘', '셋']) {
    await api.writeFile(await api.ensureSnippet(ROOT, FOLDER, title), `${title} 본문`)
  }
  await state().createDoc(`${ROOT}/만화`, '문서A')
  await state().loadWorkspace(ROOT)
  scans = 0
  reads = []
  const { scanSnippets, readFiles } = api
  api.scanSnippets = (...args) => {
    scans += 1
    return scanSnippets.apply(api, args)
  }
  api.readFiles = (paths) => {
    reads.push(...paths)
    return readFiles.call(api, paths)
  }
})
afterEach(() => vi.useRealTimers())

const content = (title) => ctx.state().snippetIndex[keyOf(title)]?.content
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))

describe('상용구와 상관없는 일에는 상용구를 읽지 않는다', () => {
  it('문서 저장', async () => {
    const { state } = ctx
    state().updateText('새 글 [[분류:저장시험]]')
    await state().saveOpenFile()
    await vi.waitFor(() => expect(state().categoryIndex['저장시험']).toBeTruthy())
    await settle()
    expect(scans).toBe(0)
    expect(content('하나')).toBe('하나 본문')
  })

  it.each([
    ['새 문서', (s) => s().createDoc(`${ROOT}/만화`, '문서B')],
    ['분류 문서 만들기', (s) => s().createCategoryPage('새 분류')],
    ['자료 만들기', (s) => s().createDataEntry('유형', '이름')],
    ['틀 만들기', (s) => s().createTemplate('새 틀')],
    ['문서 이름 바꾸기', (s) => s().renameFile(s().openPath, '문서C', 'file', { updateLinks: true })],
  ])('%s', async (_name, act) => {
    await act(ctx.state)
    await settle()
    expect(scans).toBe(0)
    expect(Object.keys(ctx.state().snippetIndex).filter((key) => key.startsWith(FOLDER))).toHaveLength(3)
  })
})

describe('상용구가 바뀌면 색인에 바로 보인다', () => {
  it('탭에서 고쳐 저장하면 전체를 읽지 않고 그 상용구만 바뀐다', async () => {
    const { state } = ctx
    await state().openSnippet(FOLDER, '하나')
    state().updateText('고친 본문')
    await state().saveOpenFile()
    await settle()
    expect(content('하나')).toBe('고친 본문')
    expect(content('둘')).toBe('둘 본문')
    expect(scans).toBe(0)
  })

  it('밖에서 한 개를 고치면 그 파일만 읽는다', async () => {
    const { state, api } = ctx
    const { path } = state().snippetIndex[keyOf('둘')]
    await api.writeFile(path, '밖에서 고침')
    watch('change', path)
    await vi.waitFor(() => expect(content('둘')).toBe('밖에서 고침'), { timeout: 2000 })
    expect(scans).toBe(0)
    expect(reads).toEqual([path])
  })

  it.each(['add', 'unlink'])('밖에서 만들거나 지우면(%s) 전체를 다시 읽는다', async (eventType) => {
    watch(eventType, `${ROOT}/.wikidesk-snippets/${FOLDER}/넷.md`)
    await vi.waitFor(() => expect(scans).toBe(1), { timeout: 2000 })
  })

  it('순서 파일이 바뀌면 전체를 다시 읽는다', async () => {
    watch('change', `${ROOT}/.wikidesk-snippets/${FOLDER}/_순서.txt`)
    await vi.waitFor(() => expect(scans).toBe(1), { timeout: 2000 })
  })

  it('등록·일괄 등록·삭제', async () => {
    const { state } = ctx
    await state().createSnippetWithContent(FOLDER, '넷', '넷 본문')
    expect(content('넷')).toBe('넷 본문')
    await state().bulkCreateSnippets(FOLDER, '다섯::::다섯 본문')
    expect(content('다섯')).toBe('다섯 본문')
    await state().deleteSnippet(FOLDER, '넷')
    expect(content('넷')).toBeUndefined()
  })

  it('전체를 읽는 도중 고친 상용구는 읽기가 끝나도 옛 글로 돌아가지 않는다', async () => {
    const { state, api } = ctx
    await state().openSnippet(FOLDER, '하나')
    const readFiles = api.readFiles
    let release
    api.readFiles = async (paths) => {
      const old = await readFiles(paths)
      await new Promise((resolve) => (release = resolve))
      return old
    }
    watch('add', `${ROOT}/.wikidesk-snippets/${FOLDER}/넷.md`)
    await vi.waitFor(() => expect(release).toBeTruthy(), { timeout: 2000 })
    state().updateText('읽는 도중 고침')
    await state().saveOpenFile()
    release()
    await settle()
    expect(content('하나')).toBe('읽는 도중 고침')
  })
})
