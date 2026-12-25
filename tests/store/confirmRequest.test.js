// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshStore } from '../helpers/store.js'

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

describe('앱 안의 확인 창(requestConfirm)', () => {
  afterEach(() => vi.useRealTimers())

  it('확인하면 true, 취소하면 false 로 풀린다', async () => {
    const { state } = await freshStore()
    const yes = state().requestConfirm({ message: '지울까요?' })
    expect(state().confirmRequest.message).toBe('지울까요?')
    state().resolveConfirm(true)
    await expect(yes).resolves.toBe(true)
    expect(state().confirmRequest).toBeNull()

    const no = state().requestConfirm({ message: '지울까요?' })
    state().resolveConfirm(false)
    await expect(no).resolves.toBe(false)
  })

  it('true 가 아닌 값(undefined 등)은 취소로 본다', async () => {
    const { state } = await freshStore()
    const p = state().requestConfirm({ message: 'x' })
    state().resolveConfirm(undefined)
    await expect(p).resolves.toBe(false)
  })

  it('창이 떠 있는데 새 요청이 오면 앞의 요청은 취소로 끝난다', async () => {
    const { state } = await freshStore()
    const first = state().requestConfirm({ message: 'a' })
    const second = state().requestConfirm({ message: 'b' })
    await expect(first).resolves.toBe(false)
    state().resolveConfirm(true)
    await expect(second).resolves.toBe(true)
  })
})

describe('잠깐 뜨는 알림(showNotice)', () => {
  afterEach(() => vi.useRealTimers())

  it('나타났다가 8초 뒤 사라지고, 눌러도 사라진다', async () => {
    const { state } = await freshStore()
    vi.useFakeTimers()
    state().showNotice('완전히 삭제했습니다')
    expect(state().notice).toBe('완전히 삭제했습니다')
    vi.advanceTimersByTime(8001)
    expect(state().notice).toBeNull()
    state().showNotice('다시')
    state().clearNotice()
    expect(state().notice).toBeNull()
  })
})

it('알림이 떠 있을 때 새 알림이 오면 앞의 것을 지우지 않고 잇는다(같은 글은 한 번만, 최근 3개)', async () => {
  const { state } = await freshStore()
  state().showNotice('문서 하나는 바꾸지 못했습니다')
  state().showNotice('링크 3곳을 바꿨습니다')
  state().showNotice('링크 3곳을 바꿨습니다')
  expect(state().notice).toBe('문서 하나는 바꾸지 못했습니다\n링크 3곳을 바꿨습니다')
  state().showNotice('셋')
  state().showNotice('넷')
  expect(state().notice).toBe('링크 3곳을 바꿨습니다\n셋\n넷')
  state().clearNotice()
})

describe('삭제는 시스템 창이 아니라 앱 안의 확인 창을 쓴다(소스 점검)', () => {
  const app = read('src/App.jsx')

  it('삭제 처리 함수들에 window.confirm 이 없다', () => {
    const start = app.indexOf('const handleDelete = async')
    const end = app.indexOf('const showViewer')
    expect(start).toBeGreaterThan(-1)
    const block = app.slice(start, end)
    expect(block).not.toContain('window.confirm')
    expect((block.match(/await confirmDelete\(/g) ?? []).length).toBe(6)
  })

  it('확인 창은 확인 단추에 포커스를 줘서 Enter 한 번으로 확인되고 Esc 는 취소다', () => {
    const modal = read('src/components/ConfirmModal.jsx')
    expect(modal).toContain('autoFocus')
    expect(modal).toContain('focusRef.current?.focus()')
    expect(modal).toContain("e.key === 'Escape'")
    expect(app).toContain('<ConfirmModal')
  })
})
