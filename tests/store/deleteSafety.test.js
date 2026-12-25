// Copyright (c) dendr000. MIT License.
// 휴지통으로 보내지 못했을 때 묻지 않고 완전히 삭제하던 문제와, 실패해도 안내가 없던 문제의 재현 시험.
import { describe, expect, it, vi } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

// trash: 'ok' | 'fail'(휴지통으로 못 보냄) | 'error'(삭제 자체가 실패). calls 에 실제로 완전 삭제한 경로가 쌓인다.
async function setup(trash) {
  const ctx = await freshStore()
  await ctx.state().createDoc(`${ROOT}/만화`, '지울 문서')
  const path = ctx.state().openPath
  const realDelete = ctx.api.deleteFile.bind(ctx.api)
  const permanent = []
  ctx.api.deleteFile = async (target, options) => {
    if (trash === 'error') throw new Error("Error invoking remote method 'file:delete': Error: 파일이 사용 중입니다")
    if (options?.permanent) {
      permanent.push(target)
      return realDelete(target)
    }
    if (trash === 'fail') return { trashed: false }
    return realDelete(target)
  }
  return { ...ctx, path, permanent }
}

async function answer(state, yes) {
  await vi.waitFor(() => expect(state().confirmRequest).not.toBeNull())
  const request = state().confirmRequest
  state().resolveConfirm(yes)
  return request
}

describe('휴지통으로 보내지 못했을 때', () => {
  it('완전히 삭제할지 묻고, 취소하면 문서와 탭이 그대로 남는다', async () => {
    const { state, api, path, permanent } = await setup('fail')
    const deleting = state().deleteFile(path)
    const request = await answer(state, false)
    expect(request.focusCancel).toBe(true)
    expect(request.message).toContain('지울 문서')
    expect(await deleting).toBe(false)
    expect(permanent).toEqual([])
    expect(await api.readFile(path)).toBeDefined()
    expect(state().openPath).toBe(path)
  })

  it('확인하면 완전히 삭제하고 탭을 닫는다', async () => {
    const { state, path, permanent } = await setup('fail')
    const deleting = state().deleteFile(path)
    await answer(state, true)
    expect(await deleting).toBe(true)
    expect(permanent).toEqual([path])
    expect(state().openPath).not.toBe(path)
  })

  it('휴지통으로 갔으면 더 묻지 않는다', async () => {
    const { state, path, permanent } = await setup('ok')
    expect(await state().deleteFile(path)).toBe(true)
    expect(state().confirmRequest).toBeNull()
    expect(permanent).toEqual([])
  })
})

describe('삭제하지 못했을 때의 안내', () => {
  // [이름, 색인에 넣을 항목, 삭제 실행]
  const targets = [
    ['문서', () => ({}), (s, path) => s.deleteFile(path)],
    ['분류', (path) => ({ categoryIndex: { x: { pagePath: path } } }), (s) => s.deleteCategoryPage('x')],
    ['자료', (path) => ({ dataIndex: { 'x/y': { path } } }), (s) => s.deleteDataEntry('x', 'y')],
    ['틀', (path) => ({ templateIndex: { x: { path } } }), (s) => s.deleteTemplate('x')],
    ['이미지', (path) => ({ imageIndex: { x: { path } } }), (s) => s.deleteImage('x')],
    ['상용구', (path) => ({ snippetIndex: { 'x/y': { path } } }), (s) => s.deleteSnippet('x', 'y')],
  ]
  it.each(targets)('%s: 오류를 던지는 대신 알리고, 열린 탭을 닫지 않는다', async (_name, index, run) => {
    const { store, state, path } = await setup('error')
    store.setState(index(path))
    expect(await run(state(), path)).toBe(false)
    expect(state().notice).toContain('삭제하지 못했습니다')
    expect(state().notice).toContain('파일이 사용 중입니다')
    expect(state().notice).not.toContain('remote method')
    expect(state().openPath).toBe(path)
  })
})

it('삭제 직전에 친 글까지 저장한 뒤 휴지통으로 보낸다(뒤늦은 자동 저장이 지운 문서를 되살리지 않게)', async () => {
  const { state, api, path } = await setup('ok')
  const seen = []
  const del = api.deleteFile
  api.deleteFile = async (...args) => {
    seen.push(await api.readFile(path))
    return del(...args)
  }
  state().updateText('마지막 글')
  await state().deleteFile(path)
  expect(seen).toEqual(['마지막 글'])
})
