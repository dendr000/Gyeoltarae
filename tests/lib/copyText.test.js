// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { copyText } from '../../src/lib/copyText.js'

function fakeDoc({ copyResult = true } = {}) {
  const added = []
  const removed = []
  const area = { style: {}, setAttribute() {}, select: vi.fn(), value: '' }
  return {
    added,
    removed,
    area,
    body: { appendChild: (n) => added.push(n), removeChild: (n) => removed.push(n) },
    createElement: () => area,
    execCommand: vi.fn(() => copyResult),
  }
}

describe('copyText', () => {
  it('앱 창에서는 PC 쪽 복사(api.copyText)를 먼저 쓴다', async () => {
    const api = { copyText: vi.fn(async () => {}) }
    const clipboard = { writeText: vi.fn() }
    await copyText('abc', { api, clipboard })
    expect(api.copyText).toHaveBeenCalledWith('abc')
    expect(clipboard.writeText).not.toHaveBeenCalled()
  })

  it('PC 쪽 복사가 실패하면 오류를 그대로 알린다(조용히 성공한 척하지 않는다)', async () => {
    const api = { copyText: vi.fn(async () => { throw new Error('막힘') }) }
    await expect(copyText('abc', { api })).rejects.toThrow('막힘')
  })

  it('api 가 없으면 브라우저 클립보드를 쓴다', async () => {
    const clipboard = { writeText: vi.fn(async () => {}) }
    await copyText('abc', { clipboard })
    expect(clipboard.writeText).toHaveBeenCalledWith('abc')
  })

  it('브라우저 클립보드가 거절하면 숨은 입력칸 + execCommand 로 복사하고 입력칸을 치운다', async () => {
    const clipboard = { writeText: vi.fn(async () => { throw new Error('Document is not focused') }) }
    const doc = fakeDoc()
    await copyText('abc', { clipboard, doc })
    expect(doc.area.value).toBe('abc')
    expect(doc.execCommand).toHaveBeenCalledWith('copy')
    expect(doc.removed).toEqual(doc.added)
  })

  it('모두 안 되면 직접 입력 안내가 든 오류를 던진다', async () => {
    const clipboard = { writeText: vi.fn(async () => { throw new Error('x') }) }
    const doc = fakeDoc({ copyResult: false })
    await expect(copyText('abc', { clipboard, doc })).rejects.toThrow('직접 입력')
    expect(doc.removed).toEqual(doc.added)
  })

  it('빈 값도 문자열로 넘긴다', async () => {
    const api = { copyText: vi.fn(async () => {}) }
    await copyText(undefined, { api })
    expect(api.copyText).toHaveBeenCalledWith('')
  })
})
