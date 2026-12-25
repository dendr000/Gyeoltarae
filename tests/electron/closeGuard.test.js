// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCloseGuard } from '../../electron/closeGuard.js'

function setup({ stuck = async () => false } = {}) {
  const calls = { send: vi.fn(), onAsking: vi.fn(), onCancel: vi.fn(), askStuck: vi.fn(stuck), proceed: vi.fn(), force: vi.fn() }
  const guard = createCloseGuard({ ...calls, timeoutMs: 1000 })
  guard.setReady(true)
  guard.request({ proceed: calls.proceed, force: calls.force })
  return { guard, ...calls, id: calls.send.mock.calls[0][0] }
}

describe('창 닫기 전 저장(closeGuard)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('화면이 저장했다고 답해야 닫는다', () => {
    const { guard, proceed, id } = setup()
    expect(proceed).not.toHaveBeenCalled()
    guard.answer(id, 'ok')
    expect(proceed).toHaveBeenCalledTimes(1)
  })

  it('취소하면 닫지 않고, 다음에 다시 물을 수 있다', () => {
    const { guard, proceed, force, onCancel, send, id } = setup()
    guard.answer(id, 'cancel')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(proceed).not.toHaveBeenCalled()
    guard.request({ proceed, force })
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('지난번 물음에 대한 늦은 답은 무시한다', () => {
    const { guard, proceed, force, id } = setup()
    guard.answer(id, 'cancel')
    guard.request({ proceed, force })
    guard.answer(id, 'ok')
    expect(proceed).not.toHaveBeenCalled()
  })

  it('묻는 중에 또 닫기를 눌러도 두 번 묻지 않는다', () => {
    const { guard, proceed, force, send } = setup()
    guard.request({ proceed, force })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('답이 없으면 멋대로 닫지 않고 사용자에게 묻는다. 기다리기를 고르면 다시 기다린다', async () => {
    const { proceed, force, askStuck } = setup()
    await vi.advanceTimersByTimeAsync(1000)
    expect(askStuck).toHaveBeenCalledTimes(1)
    expect(proceed).not.toHaveBeenCalled()
    expect(force).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(askStuck).toHaveBeenCalledTimes(2)
  })

  it('답이 없을 때 진행을 고르면 강제로 한다', async () => {
    const { force } = setup({ stuck: async () => true })
    await vi.advanceTimersByTimeAsync(1000)
    expect(force).toHaveBeenCalledTimes(1)
  })

  it('화면이 사용자에게 묻는 중이면 시간 제한을 두지 않는다', async () => {
    const { guard, askStuck, onAsking, id } = setup()
    guard.answer(id, 'asking')
    await vi.advanceTimersByTimeAsync(60000)
    expect(onAsking).toHaveBeenCalledTimes(1)
    expect(askStuck).not.toHaveBeenCalled()
  })

  it('화면이 죽으면 기다리지 않고 진행한다', () => {
    const { guard, force } = setup()
    guard.gone()
    expect(force).toHaveBeenCalledTimes(1)
    expect(guard.isReady()).toBe(false)
  })
})

describe('연결(소스 점검)', () => {
  const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
  const main = read('electron/main.js')

  it('창 닫기와 새로고침이 모두 저장을 거친다', () => {
    expect(main).toContain("win.on('close', (event)")
    expect(main).toContain('attachCloseGuard(ctx)')
    expect(main).not.toMatch(/role: '(reload|forceReload)'/)
  })

  it('메인·통로·화면이 같은 이름으로 이어져 있다', () => {
    const preload = read('electron/preload.cjs')
    for (const channel of ['window:before-close', 'window:close-ready', 'window:close-answer']) {
      expect(main).toContain(channel)
      expect(preload).toContain(channel)
    }
    expect(read('src/App.jsx')).toContain('onBeforeClose')
  })
})
