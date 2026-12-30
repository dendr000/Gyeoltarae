// Copyright (c) dendr000. MIT License.
// 붙여넣을지 말지의 규칙. 진짜 마우스로 누른 결과는 tests/editor(cases.js 의 "우클릭")에서 본다.
import { describe, expect, it, vi } from 'vitest'
import { installRightClickPaste, isPasteTarget } from '../../src/lib/rightClickPaste.js'

const textarea = (extra = {}) => ({ tagName: 'TEXTAREA', ...extra })
const input = (type) => ({ tagName: 'INPUT', type })

function setup(paste = vi.fn(async () => {})) {
  const handlers = {}
  const doc = {
    activeElement: null,
    addEventListener: (type, fn) => { handlers[type] = fn },
    removeEventListener: (type) => { delete handlers[type] },
  }
  const uninstall = installRightClickPaste(doc, () => paste)
  // released: 단추를 뗀 곳(없으면 누른 곳), moved: 누른 뒤 움직인 거리, handled: 화면이 누름을 따로 처리했는지
  const rightClick = async (target, { button = 2, released = target, moved = 0, handled = false } = {}) => {
    target.focus = vi.fn(() => { doc.activeElement = target })
    handlers.mousedown({ target, button, clientX: 10, clientY: 10, defaultPrevented: handled })
    const event = { target: released, button, clientX: 10 + moved, clientY: 10, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    await handlers.contextmenu(event)
    return event
  }
  return { doc, handlers, paste, rightClick, uninstall }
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

describe('installRightClickPaste', () => {
  it('우클릭하면 메뉴를 막고 붙여넣는다. 한 줄 칸인지도 알린다', async () => {
    const { paste, rightClick } = setup()
    const event = await rightClick(textarea())
    expect(event.preventDefault).toHaveBeenCalled()
    expect(event.stopPropagation).toHaveBeenCalled()
    expect(paste).toHaveBeenLastCalledWith(false)
    await rightClick(input('text'))
    expect(paste).toHaveBeenLastCalledWith(true)
  })

  it('누르는 사이 화면이 밀려 뗀 자리에 다른 칸이 있어도 누른 칸에 붙는다', async () => {
    const { doc, paste, rightClick } = setup()
    const target = input('text')
    await rightClick(target, { released: input('text') })
    expect(doc.activeElement).toBe(target)
    expect(paste).toHaveBeenCalledTimes(1)
  })

  it('누른 뒤 다른 곳으로 끌고 가서 떼면 붙이지 않는다', async () => {
    const { paste, rightClick } = setup()
    const event = await rightClick(textarea(), { released: { tagName: 'DIV' }, moved: 50 })
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(paste).not.toHaveBeenCalled()
  })

  it('같은 칸 안에서는 조금 끌어도 붙인다', async () => {
    const { paste, rightClick } = setup()
    await rightClick(textarea(), { moved: 50 })
    expect(paste).toHaveBeenCalledTimes(1)
  })

  it('화면이 누름을 따로 처리했으면(줄 번호 여백 등) 붙이지 않는다', async () => {
    const { paste, rightClick } = setup()
    const event = await rightClick(textarea(), { handled: true })
    expect(event.stopPropagation).not.toHaveBeenCalled()
    expect(paste).not.toHaveBeenCalled()
  })

  it('붙여넣기에 실패해도 오류를 내지 않는다', async () => {
    const { rightClick } = setup(vi.fn(async () => { throw new Error('x') }))
    await expect(rightClick(textarea())).resolves.toBeDefined()
  })

  it('키보드로 연 메뉴(button 이 2 가 아님)는 건드리지 않는다', async () => {
    const { paste, rightClick } = setup()
    const event = await rightClick(textarea(), { button: 0 })
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(paste).not.toHaveBeenCalled()
  })

  it('붙이는 함수가 없으면(폰·브라우저) 원래 동작을 둔다', async () => {
    const { rightClick } = setup(null)
    const event = await rightClick(textarea())
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('입력칸이 아니면 건드리지 않는다', async () => {
    const { paste, rightClick } = setup()
    const event = await rightClick({ tagName: 'DIV' })
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(paste).not.toHaveBeenCalled()
  })

  it('설치를 풀면 듣던 것을 모두 뗀다', () => {
    const { handlers, uninstall } = setup()
    uninstall()
    expect(Object.keys(handlers)).toEqual([])
  })
})
