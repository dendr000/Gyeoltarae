// Copyright (c) dendr000. MIT License.
// 열어 둔 문서를 다른 창이나 다른 편집기에서 고쳤을 때, 옛 글로 덮어쓰던 문제의 재현 시험.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

// 문서 A·B 를 "처음 글"로 만들어 탭에 열고 A 를 보고 있는 상태. outside 는 다른 창이 파일을 고친 것, fire 는 폴더 감시기의 알림이다.
async function setup() {
  const ctx = await freshStore()
  let listener = null
  ctx.api.onWatchEvent = (callback) => {
    listener = callback
    return () => {}
  }
  await ctx.state().loadWorkspace(ROOT)
  for (const name of ['문서A', '문서B']) {
    await ctx.state().createDoc(`${ROOT}/만화`, name)
    ctx.state().updateText('처음 글')
    await ctx.state().flushActiveTabToDisk()
  }
  const [tabA, tabB] = ctx.state().tabs
  await ctx.state().switchTab(tabA.id)
  const a = tabA.openPath
  const b = tabB.openPath
  const outside = (path, text) => ctx.api.writeFile(path, text)
  const kept = async (path) => {
    const list = await ctx.api.listDocHistory(path)
    return Promise.all(list.map((item) => ctx.api.readDocHistory(path, item.id)))
  }
  const fire = (path) => listener({ eventType: 'change', path })
  return { ...ctx, tabA, tabB, a, b, outside, kept, fire, disk: (path) => ctx.api.readFile(path) }
}

async function asked(state) {
  await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull(), { timeout: 500 })
  return state().confirmRequest
}

afterEach(() => vi.useRealTimers())

describe('고치지 않은 탭', () => {
  it('밖에서 바뀌면 보고 있는 탭과 뒤쪽 탭 모두 새 글로 다시 읽는다', async () => {
    const { state, a, b, outside, fire } = await setup()
    await outside(a, '밖에서 고친 A')
    await outside(b, '밖에서 고친 B')
    fire(a)
    await vi.waitFor(() => expect(state().rawText).toBe('밖에서 고친 A'), { timeout: 3000 })
    expect(state().tabs.find((t) => t.openPath === b).rawText).toBe('밖에서 고친 B')
    expect(state().isDirty).toBe(false)
  })

  it('고치던 탭의 글은 알림이 와도 건드리지 않는다', async () => {
    const { state, a, b, outside, fire } = await setup()
    state().updateText('내가 친 글')
    await outside(a, '밖에서 고친 A')
    await outside(b, '밖에서 고친 B')
    fire(a)
    await vi.waitFor(() => expect(state().tabs.find((t) => t.openPath === b).rawText).toBe('밖에서 고친 B'), { timeout: 3000 })
    expect(state().rawText).toBe('내가 친 글')
  })
})

describe('고치던 탭을 저장할 때 밖에서 바뀌어 있으면', () => {
  async function conflict() {
    const ctx = await setup()
    ctx.state().updateText('내 글')
    await ctx.outside(ctx.a, '남의 글')
    expect(await ctx.state().flushActiveTabToDisk()).toBe(false)
    return { ...ctx, request: await asked(ctx.state) }
  }

  it('덮지 않고 묻는다', async () => {
    const { state, a, disk, request } = await conflict()
    expect(await disk(a)).toBe('남의 글')
    expect(state().rawText).toBe('내 글')
    expect(request.message).toContain('문서A')
    expect(request.focusCancel).toBe(true)
  })

  it('"내 글로 저장"이면 내 글을 쓰고, 남의 글은 문서 기록에 남는다', async () => {
    const { state, a, disk, kept } = await conflict()
    state().resolveConfirm(true)
    await vi.waitFor(async () => expect(await disk(a)).toBe('내 글'))
    await vi.waitFor(() => expect(state().isDirty).toBe(false))
    expect(await kept(a)).toContain('남의 글')
  })

  it('"바뀐 글 불러오기"면 남의 글을 보여 주고, 내 글은 문서 기록에 남는다', async () => {
    const { state, a, disk, kept } = await conflict()
    state().resolveConfirm('alt')
    await vi.waitFor(() => expect(state().rawText).toBe('남의 글'))
    expect(state().isDirty).toBe(false)
    expect(await disk(a)).toBe('남의 글')
    expect(await kept(a)).toContain('내 글')
  })

  it('내 글을 기록에 남기지 못하면 불러오지 않는다', async () => {
    const { state, api } = await conflict()
    api.snapshotDocNow = async () => null
    state().resolveConfirm('alt')
    await vi.waitFor(() => expect(state().notice).toContain('문서 기록'))
    expect(state().rawText).toBe('내 글')
    expect(state().isDirty).toBe(true)
  })

  it('"나중에"면 둘 다 그대로 두고 자동 저장 때마다 다시 묻지 않으며, 직접 저장하면 다시 묻는다', async () => {
    const { state, a, disk } = await conflict()
    state().resolveConfirm(false)
    await vi.waitFor(() => expect(state().notice).toContain('Ctrl+S'))
    state().updateText('내 글 더')
    expect(await state().flushActiveTabToDisk()).toBe(false)
    expect(state().confirmRequest).toBeNull()
    expect(await disk(a)).toBe('남의 글')
    const saving = state().saveOpenFile()
    await asked(state)
    state().resolveConfirm(true)
    await saving
    expect(await disk(a)).toBe('내 글 더')
  })

  it('묻는 사이 밖에서 또 바뀌면 그 글도 덮지 않고 다시 묻는다', async () => {
    const { state, a, outside, disk } = await conflict()
    await outside(a, '남의 글 둘')
    state().resolveConfirm(true)
    await asked(state)
    expect(await disk(a)).toBe('남의 글 둘')
  })

  it('탭을 닫으려 하면 어느 글을 남길지 고르게 하고, "나중에"면 닫지 않는다', async () => {
    const { state, a, tabA } = await conflict()
    const closing = state().closeTab(tabA.id)
    await new Promise((resolve) => setTimeout(resolve, 10)) // 닫기가 이미 떠 있는 물음을 함께 기다리게 된 뒤에 답한다
    state().resolveConfirm(false)
    await closing
    expect(state().openPath).toBe(a)
    const again = state().closeTab(tabA.id)
    await asked(state)
    state().resolveConfirm(true)
    await again
    expect(state().tabs.some((t) => t.id === tabA.id)).toBe(false)
  })
})

it('창을 닫을 때 처음 알게 된 충돌도 묻고, "나중에"면 창을 닫지 않는다', async () => {
  const { state, a, outside, disk } = await setup()
  state().updateText('내 글')
  await outside(a, '남의 글')
  const onAsking = vi.fn()
  const closing = state().prepareToClose(onAsking)
  await asked(state)
  expect(onAsking).toHaveBeenCalled()
  state().resolveConfirm(false)
  expect(await closing).toBe(false)
  const again = state().prepareToClose()
  await asked(state)
  state().resolveConfirm(true)
  expect(await again).toBe(true)
  expect(await disk(a)).toBe('내 글')
})

it('저장한 뒤 이어서 고치고 저장해도 묻지 않는다', async () => {
  const { state, a, disk } = await setup()
  for (const text of ['하나', '하나 둘', '하나 둘 셋']) {
    state().updateText(text)
    expect(await state().flushActiveTabToDisk()).toBe(true)
  }
  expect(state().confirmRequest).toBeNull()
  expect(await disk(a)).toBe('하나 둘 셋')
})

it('뒤쪽 탭에 남은 글도 옮겨 다닌 뒤에 밖의 글을 덮지 않는다', async () => {
  const { state, api, a, tabA, tabB, outside, disk } = await setup()
  const write = api.writeFile
  state().updateText('내 글')
  api.writeFile = async () => {
    throw new Error('잠김')
  }
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await state().switchTab(tabB.id)
  api.writeFile = write
  await outside(a, '남의 글')
  await state().switchTab(tabA.id)
  expect(await state().flushActiveTabToDisk()).toBe(false)
  expect(await disk(a)).toBe('남의 글')
  vi.restoreAllMocks()
})
