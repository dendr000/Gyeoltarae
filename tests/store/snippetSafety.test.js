// Copyright (c) dendr000. MIT License.
// 제목이 같은 상용구를 경고 없이 덮어쓰던 문제의 재현 시험. 있는지는 화면의 목록이 아니라 디스크로 판단해야 한다.
import { describe, expect, it, vi } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

const pathOf = (title, folder = 'SQL') => `${ROOT}/.wikidesk-snippets/${folder}/${title}.md`

// SQL/가 = '가의 글', SQL/나 = '나의 글'. off 면 SQL 폴더를 꺼서 화면의 상용구 목록에 없는 상태로 만든다.
async function setup({ off = false } = {}) {
  const ctx = await freshStore()
  await ctx.state().createSnippetWithContent('SQL', '가', '가의 글')
  await ctx.state().createSnippetWithContent('SQL', '나', '나의 글')
  if (off) {
    ctx.store.setState({ disabledSnippetFolders: ['SQL'] })
    await ctx.state().rebuildIndexes({ snippets: 'reload' })
    expect(ctx.state().snippetIndex['SQL/가']).toBeUndefined()
  }
  const read = (title) => ctx.api.readFile(pathOf(title))
  return { ...ctx, read }
}

async function answer(state, yes) {
  await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull())
  const request = state().confirmRequest
  state().resolveConfirm(yes)
  return request
}

describe('하나씩 등록', () => {
  it.each([false, true])('같은 제목이 있으면 묻고, 취소하면 원래 글이 남는다(꺼 둔 폴더: %s)', async (off) => {
    const { state, read } = await setup({ off })
    const saving = state().createSnippetWithContent('SQL', '가', '새 글')
    const request = await answer(state, false)
    expect(request.focusCancel).toBe(true)
    expect(request.message).toContain('가의 글')
    expect(await saving).toBe(false)
    expect(await read('가')).toBe('가의 글')
    if (off) expect(state().disabledSnippetFolders).toEqual(['SQL'])
  })

  it('확인하면 덮어쓴다', async () => {
    const { state, read } = await setup()
    const saving = state().createSnippetWithContent('SQL', '가', '새 글')
    await answer(state, true)
    expect(await saving).toBe(true)
    expect(await read('가')).toBe('새 글')
  })

  it('없는 제목은 묻지 않고 등록한다', async () => {
    const { state, read } = await setup()
    expect(await state().createSnippetWithContent('SQL', '다', '다의 글')).toBe(true)
    expect(state().confirmRequest).toBeNull()
    expect(await read('다')).toBe('다의 글')
  })
})

describe('수정', () => {
  it('본문만 고치면 묻지 않는다', async () => {
    const { state, read } = await setup()
    const editing = state().snippetIndex['SQL/가']
    expect(await state().createSnippetWithContent('SQL', '가', '고친 글', { editing })).toBe(true)
    expect(state().confirmRequest).toBeNull()
    expect(await read('가')).toBe('고친 글')
  })

  it('이미 있는 제목으로 바꾸다가 취소하면 두 상용구가 모두 그대로다', async () => {
    const { state, read } = await setup()
    const editing = state().snippetIndex['SQL/가']
    const saving = state().createSnippetWithContent('SQL', '나', '가의 글', { editing })
    await answer(state, false)
    expect(await saving).toBe(false)
    expect(await read('가')).toBe('가의 글')
    expect(await read('나')).toBe('나의 글')
  })

  it('새 제목으로 바꾸면 옛 제목은 없어진다', async () => {
    const { state, read } = await setup()
    const editing = state().snippetIndex['SQL/가']
    expect(await state().createSnippetWithContent('SQL', '다', '가의 글', { editing })).toBe(true)
    expect(await read('다')).toBe('가의 글')
    expect(state().snippetIndex['SQL/가']).toBeUndefined()
  })

  it('새 제목으로 쓰지 못하면 옛 상용구를 지우지 않는다', async () => {
    const { state, api, read } = await setup()
    const editing = state().snippetIndex['SQL/가']
    api.writeFile = async () => {
      throw new Error('ENOSPC')
    }
    await expect(state().createSnippetWithContent('SQL', '다', '가의 글', { editing })).rejects.toThrow('ENOSPC')
    expect(await read('가')).toBe('가의 글')
    expect(state().snippetIndex['SQL/가']).toBeDefined()
  })
})

describe('일괄 등록', () => {
  it.each([false, true])('이미 있는 것은 건너뛰고 개수를 알려 준다(꺼 둔 폴더: %s)', async (off) => {
    const { state, read } = await setup({ off })
    expect(await state().bulkCreateSnippets('SQL', '가::::덮으면 안 됨\n다::::다의 글')).toEqual({ added: 1, skipped: 1 })
    expect(await read('가')).toBe('가의 글')
    expect(await read('다')).toBe('다의 글')
  })

  it('붙여 넣은 글 안에서 제목이 겹치면 앞의 것이 남는다', async () => {
    const { state, read } = await setup()
    expect(await state().bulkCreateSnippets('SQL', '다::::처음\n다::::나중')).toEqual({ added: 1, skipped: 1 })
    expect(await read('다')).toBe('처음')
  })
})

it('덮어쓴 상용구가 탭에 열려 있으면 그 글도 바뀐다(나중에 저장되며 옛 글로 되돌아가지 않게)', async () => {
  const { state } = await setup()
  await state().openSnippet('SQL', '가')
  const saving = state().createSnippetWithContent('SQL', '가', '새 글')
  await answer(state, true)
  await saving
  expect(state().rawText).toBe('새 글')
})
