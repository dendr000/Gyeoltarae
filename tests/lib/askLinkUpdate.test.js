// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { askLinkUpdate } from '../../src/lib/askLinkUpdate.js'

const plan = { docs: 2, links: 5 }

describe('이름을 바꾸거나 옮길 때 링크도 바꿀지 묻기', () => {
  it('가리키는 링크가 없으면 묻지 않고 이름만 바꾼다', async () => {
    const ask = vi.fn()
    expect(await askLinkUpdate(ask, { docs: 0, links: 0 }, 'rename')).toBe('skip')
    expect(ask).not.toHaveBeenCalled()
  })

  it.each([
    [true, 'update'],
    ['alt', 'skip'],
    [false, 'abort'],
  ])('한 번만 묻고, 답 %s 는 %s 이다', async (answer, expected) => {
    const ask = vi.fn(async () => answer)
    expect(await askLinkUpdate(ask, plan, 'rename')).toBe(expected)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('몇 군데인지와, 하는 일에 맞는 단추를 보여 준다', async () => {
    const ask = vi.fn(async () => true)
    await askLinkUpdate(ask, plan, 'rename')
    await askLinkUpdate(ask, plan, 'move')
    const [rename, move] = ask.mock.calls.map(([config]) => config)
    expect(rename.message).toContain('문서 2개의 5곳')
    expect([rename.confirmLabel, rename.altLabel]).toEqual(['링크도 바꾸기', '이름만 바꾸기'])
    expect(move.altLabel).toBe('옮기기만')
  })
})
