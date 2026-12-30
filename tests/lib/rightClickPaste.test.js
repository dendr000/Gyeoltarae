// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { installRightClickPaste, isPasteTarget, textForTarget } from '../../src/lib/rightClickPaste.js'

const textarea = (extra = {}) => ({ tagName: 'TEXTAREA', focus: vi.fn(), ...extra })
const input = (type) => ({ tagName: 'INPUT', type, focus: vi.fn() })

function setup(read) {
  let handler = null
  const doc = {
    activeElement: null,
    execCommand: vi.fn(),
    addEventListener: (_type, fn) => { handler = fn },
    removeEventListener: vi.fn(),
  }
  installRightClickPaste(doc, () => read)
  const rightClick = async (target, button = 2) => {
    const event = { target, button, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    target.focus = vi.fn(() => { doc.activeElement = target })
    await handler(event)
    return event
  }
  return { doc, rightClick }
}

describe('isPasteTarget', () => {
  it('글 입력칸만 대상이다', () => {
    expect(isPasteTarget(textarea())).toBe(true)
    expect(isPasteTarget(input('text'))).toBe(true)
    expect(isPasteTarget(input('checkbox'))).toBe(false)
    expect(isPasteTarget(input('color'))).toBe(false)
    expect(isPasteTarget({ tagName: 'DIV' })).toBe(false)
    expect(isPasteTarget(null)).toBe(false)
  })

  it('읽기 전용·비활성 칸은 제외한다', () => {
    expect(isPasteTarget(textarea({ readOnly: true }))).toBe(false)
    expect(isPasteTarget(textarea({ disabled: true }))).toBe(false)
  })
})

describe('textForTarget', () => {
  it('textarea 는 CRLF 를 LF 로 바꾼다', () => {
    expect(textForTarget(textarea(), 'a\r\nb\r\n')).toBe('a\nb\n')
  })

  it('한 줄 칸은 줄바꿈을 공백으로 바꾸고 끝 줄바꿈은 버린다', () => {
    expect(textForTarget(input('text'), 'a\r\nb\r\n')).toBe('a b')
  })
})

describe('installRightClickPaste', () => {
  it('우클릭하면 메뉴를 막고 클립보드 글을 넣는다', async () => {
    const { doc, rightClick } = setup(async () => '붙임')
    const event = await rightClick(textarea())
    expect(event.preventDefault).toHaveBeenCalled()
    expect(event.stopPropagation).toHaveBeenCalled()
    expect(doc.execCommand).toHaveBeenCalledWith('insertText', false, '붙임')
  })

  it('클립보드가 비었으면 아무것도 넣지 않는다(선택한 글을 지우지 않는다)', async () => {
    const { doc, rightClick } = setup(async () => '')
    await rightClick(textarea())
    expect(doc.execCommand).not.toHaveBeenCalled()
  })

  it('읽기에 실패해도 아무것도 넣지 않는다', async () => {
    const { doc, rightClick } = setup(async () => { throw new Error('x') })
    await rightClick(textarea())
    expect(doc.execCommand).not.toHaveBeenCalled()
  })

  it('키보드로 연 메뉴(button 이 2 가 아님)는 건드리지 않는다', async () => {
    const { doc, rightClick } = setup(async () => '붙임')
    const event = await rightClick(textarea(), 0)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(doc.execCommand).not.toHaveBeenCalled()
  })

  it('읽는 함수가 없으면(폰·브라우저) 원래 동작을 둔다', async () => {
    const { rightClick } = setup(undefined)
    const event = await rightClick(textarea())
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('입력칸이 아니면 건드리지 않는다', async () => {
    const { doc, rightClick } = setup(async () => '붙임')
    const event = await rightClick({ tagName: 'DIV' })
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(doc.execCommand).not.toHaveBeenCalled()
  })
})
