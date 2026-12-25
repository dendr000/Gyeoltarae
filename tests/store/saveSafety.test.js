// Copyright (c) dendr000. MIT License.
// 저장하는 사이 친 글, 저장 실패, 닫기 때 글이 사라지던 버그의 재현 시험. 쓰기를 늦추거나 실패하게 만든 가짜 디스크로 돌린다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

const ERROR_LOG = 'Failed to save file'

// 문서 A·B 를 만들고 A 를 열어 둔 상태. gate.fail 이면 쓰기 실패, gate.hold 가 약속이면 그것이 풀릴 때까지 쓰기가 멈춘다.
async function setup() {
  const ctx = await freshStore()
  await ctx.state().createDoc(`${ROOT}/만화`, '문서A')
  await ctx.state().createDoc(`${ROOT}/만화`, '문서B')
  const [tabA, tabB] = ctx.state().tabs
  await ctx.state().switchTab(tabA.id)
  const gate = { fail: false, hold: null, writes: 0 }
  const realWrite = ctx.api.writeFile.bind(ctx.api)
  ctx.api.writeFile = async (path, text) => {
    gate.writes += 1
    if (gate.hold) await gate.hold
    if (gate.fail) throw new Error('EBUSY')
    return realWrite(path, text)
  }
  const onDisk = (tab) => ctx.api.readFile(tab.openPath)
  return { ...ctx, tabA, tabB, gate, onDisk }
}

function holdWrites(gate) {
  let release
  gate.hold = new Promise((resolve) => {
    release = () => {
      gate.hold = null
      resolve()
    }
  })
  return release
}

beforeEach(() => {
  const log = console.error
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    if (args[0] !== ERROR_LOG) log(...args)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('저장하는 사이에 친 글', () => {
  it('저장이 끝나도 "저장됨"으로 보지 않고, 이어서 저장한다', async () => {
    const { state, tabA, gate, onDisk } = await setup()
    state().updateText('첫 문장')
    const release = holdWrites(gate)
    const saving = state().saveOpenFile()
    state().updateText('첫 문장 둘째 문장')
    release()
    await saving
    await state().closeTab(tabA.id)
    expect(await onDisk(tabA)).toBe('첫 문장 둘째 문장')
  })

  it('다른 문서로 넘어가는 사이에 친 글도 저장된다', async () => {
    const { state, tabA, tabB, gate, onDisk } = await setup()
    state().updateText('하나')
    const release = holdWrites(gate)
    const switching = state().openFile(tabB.openPath, tabB.openName)
    state().updateText('하나 둘')
    release()
    await switching
    expect(state().openPath).toBe(tabB.openPath)
    await state().closeTab(tabA.id)
    expect(await onDisk(tabA)).toBe('하나 둘')
  })

  it('문서를 여는 읽기를 기다리는 사이에 친 글은 뒤쪽 탭이 되어도 자동 저장된다', async () => {
    const { state, api, tabA, tabB, onDisk } = await setup()
    const realRead = api.readFile.bind(api)
    let release
    api.readFile = async (path) => {
      if (path === tabB.openPath && !release) await new Promise((resolve) => (release = resolve))
      return realRead(path)
    }
    const switching = state().openFile(tabB.openPath, tabB.openName)
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    state().updateText('읽는 사이 친 글')
    release()
    await switching
    expect(state().openPath).toBe(tabB.openPath)
    await vi.waitFor(async () => expect(await onDisk(tabA)).toBe('읽는 사이 친 글'), { timeout: 3000 })
  })

  it('다른 문서로 넘어갈 때 색인을 다 만들 때까지 기다리지 않는다', async () => {
    const { state, api, tabB } = await setup()
    api.scanImages = () => new Promise(() => {}) // 끝나지 않는 색인
    state().updateText('글')
    await state().switchTab(tabB.id)
    expect(state().activeTabId).toBe(tabB.id)
  })
})

describe('저장 실패', () => {
  it('저장하지 못한 탭은 묻고, 취소하면 글과 함께 그대로 남는다', async () => {
    const { state, tabA, gate } = await setup()
    gate.fail = true
    state().updateText('지키고 싶은 글')
    const closing = state().closeTab(tabA.id)
    await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull())
    expect(state().confirmRequest.focusCancel).toBe(true)
    state().resolveConfirm(false)
    await closing
    expect(state().activeTabId).toBe(tabA.id)
    expect(state().rawText).toBe('지키고 싶은 글')
    expect(state().isDirty).toBe(true)
    expect(state().saveStatus).toBe('error')
  })

  it('묻는 창에서 확인하면 저장하지 않고 닫는다', async () => {
    const { state, tabA, gate } = await setup()
    gate.fail = true
    state().updateText('버릴 글')
    const closing = state().closeTab(tabA.id)
    await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull())
    state().resolveConfirm(true)
    await closing
    expect(state().tabs.some((t) => t.id === tabA.id)).toBe(false)
  })

  it('실패한 문서를 다른 문서로 넘어갔다가 다시 열어도 친 글이 남아 있다', async () => {
    const { state, tabA, tabB, gate } = await setup()
    gate.fail = true
    state().updateText('아직 저장 못 한 글')
    await state().openFile(tabB.openPath, tabB.openName)
    await state().openFile(tabA.openPath, tabA.openName)
    expect(state().rawText).toBe('아직 저장 못 한 글')
    expect(state().isDirty).toBe(true)
  })

  it('잠시 뒤 저절로 다시 저장한다(뒤쪽 탭도)', async () => {
    const { state, tabA, tabB, gate, onDisk } = await setup()
    vi.useFakeTimers()
    gate.fail = true
    state().updateText('다시 저장될 글')
    await state().switchTab(tabB.id)
    expect(state().notice).toContain('저장하지 못했습니다')
    gate.fail = false
    await vi.advanceTimersByTimeAsync(6000)
    expect(await onDisk(tabA)).toBe('다시 저장될 글')
    expect(state().tabs.find((t) => t.id === tabA.id).isDirty).toBe(false)
    const writes = gate.writes
    await vi.advanceTimersByTimeAsync(20000)
    expect(gate.writes).toBe(writes) // 성공한 뒤에는 되풀이하지 않는다
  })

  it('문서 기록으로 되돌리기 전에 지금 글을 저장하지 못하면 되돌리지 않는다', async () => {
    const { state, api, gate } = await setup()
    api.readDocHistory = async () => '옛 글'
    gate.fail = true
    state().updateText('지금 글')
    expect(await state().restoreHistoryVersion('x')).toBe(false)
    expect(state().rawText).toBe('지금 글')
  })
})

describe('다른 문서의 고침과 저장 안 된 글', () => {
  it('이미지 이름을 바꿀 때 저장하지 못한 글은 디스크의 옛 글로 덮이지 않고, 이름만 바뀐다', async () => {
    const { state, api, tabA } = await setup()
    state().updateText('[[파일:옛.png]]')
    await state().saveOpenFile()
    const realWrite = api.writeFile
    let first = true
    api.writeFile = async (path, text) => {
      if (first) {
        first = false
        throw new Error('EBUSY')
      }
      return realWrite(path, text)
    }
    state().updateText('[[파일:옛.png]] 더 쓴 글')
    await state().flushActiveTabToDisk()
    await state().rewriteImageReferences('옛.png', '새.png')
    expect(state().openPath).toBe(tabA.openPath)
    expect(state().rawText).toBe('[[파일:새.png]] 더 쓴 글')
    expect(state().isDirty).toBe(true)
  })
})

describe('창 닫기·작업 폴더 바꾸기', () => {
  it('닫기 전에 모든 탭의 글을 저장하고, 다 됐으면 닫아도 된다고 답한다', async () => {
    const { state, tabA, tabB, gate, onDisk } = await setup()
    gate.fail = true
    state().updateText('A 글')
    await state().switchTab(tabB.id)
    state().updateText('B 글')
    gate.fail = false
    const asking = vi.fn()
    expect(await state().prepareToClose(asking)).toBe(true)
    expect(asking).not.toHaveBeenCalled()
    expect(await onDisk(tabA)).toBe('A 글')
    expect(await onDisk(tabB)).toBe('B 글')
  })

  it('저장하지 못하면 묻고, 취소하면 닫지 않는다', async () => {
    const { state, gate } = await setup()
    gate.fail = true
    state().updateText('글')
    const asking = vi.fn()
    const closing = state().prepareToClose(asking)
    await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull())
    expect(asking).toHaveBeenCalledTimes(1)
    state().resolveConfirm(false)
    expect(await closing).toBe(false)
  })

  it('작업 폴더를 바꾸기 전에 저장하고, 저장하지 못하면 바꾸지 않는다', async () => {
    const { state, api, tabA, gate, onDisk } = await setup()
    const choose = vi.fn(async () => null)
    api.chooseWorkspace = choose
    gate.fail = true
    state().updateText('옮기기 전 글')
    await state().chooseWorkspace()
    expect(choose).not.toHaveBeenCalled()
    gate.fail = false
    await state().chooseWorkspace()
    expect(choose).toHaveBeenCalledTimes(1)
    expect(await onDisk(tabA)).toBe('옮기기 전 글')
  })
})
