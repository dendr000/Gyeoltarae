// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { createWindowRegistry, normalizeWorkspace } from '../../electron/windowRegistry.js'
import { cascadeBounds, planStartupWindows, sanitizeWindowList, serializeWindows, windowTitle } from '../../electron/windowSession.js'

describe('창 표', () => {
  it('창 번호로 자기 창의 상태를 찾고, 서로 섞이지 않는다', () => {
    const r = createWindowRegistry()
    const a = r.add(1, { workspacePath: 'C:/a' })
    const b = r.add(2, { workspacePath: 'C:/b' })
    expect(r.get(1)).toBe(a)
    expect(r.get(2)).toBe(b)
    expect(r.get(3)).toBeNull()
    expect(r.size).toBe(2)
  })

  it('마지막으로 포커스된 창을 기억하고, 그 창이 닫히면 남은 창으로 넘어간다', () => {
    const r = createWindowRegistry()
    const a = r.add(1, { workspacePath: 'C:/a' })
    const b = r.add(2, { workspacePath: 'C:/b' })
    expect(r.focused()).toBe(b)
    r.markFocused(1)
    expect(r.focused()).toBe(a)
    r.markFocused(99)
    expect(r.focused()).toBe(a)
    r.remove(1)
    expect(r.focused()).toBe(b)
    r.remove(2)
    expect(r.focused()).toBeNull()
  })

  it('같은 작업 폴더를 연 다른 창을 찾는다(대소문자·끝 슬래시 무시, 자기 자신은 제외)', () => {
    const r = createWindowRegistry()
    r.add(1, { workspacePath: 'C:\\Wiki\\Lecture' })
    const b = r.add(2, { workspacePath: null })
    r.add(3, { workspacePath: 'C:\\Other' })
    expect(r.findByWorkspace('c:/wiki/lecture/', 2)?.workspacePath).toBe('C:\\Wiki\\Lecture')
    expect(r.findByWorkspace('C:\\Wiki\\Lecture', 1)).toBeNull()
    expect(r.findByWorkspace('', 2)).toBeNull()
    expect(r.findByWorkspace(null, 2)).toBeNull()
    expect(b).toBeTruthy()
  })

  it('경로 정규화: 빈 값·이상한 값은 빈 문자열', () => {
    expect(normalizeWorkspace('')).toBe('')
    expect(normalizeWorkspace(null)).toBe('')
    expect(normalizeWorkspace(5)).toBe('')
  })
})

const exists = (set) => (p) => set.includes(p)

describe('창 복원 규칙', () => {
  it('저장된 창 목록이 있으면 그것을, 없어진 폴더·모양이 틀린 항목은 뺀다(같은 폴더 두 창은 유지)', () => {
    const list = [
      { workspace: 'C:/a', bounds: { x: 10, y: 20, width: 900, height: 600 } },
      { workspace: 'C:/A/', bounds: null },
      { workspace: 'C:/gone', bounds: null },
      { workspace: 5 },
      null,
      { workspace: 'C:/b', bounds: { x: 1, y: 1, width: 10, height: 10 } },
    ]
    const out = sanitizeWindowList(list, exists(['C:/a', 'C:/A/', 'C:/b']))
    expect(out.map((w) => w.workspace)).toEqual(['C:/a', 'C:/A/', 'C:/b'])
    expect(out[0].bounds).toEqual({ x: 10, y: 20, width: 900, height: 600 })
    expect(out[2].bounds).toBeNull() // 너무 작은 크기는 버린다
  })

  it('최대 8개까지만 되살린다', () => {
    const list = Array.from({ length: 12 }, (_, i) => ({ workspace: `C:/w${i}` }))
    expect(sanitizeWindowList(list, () => true)).toHaveLength(8)
  })

  it('켤 때: 저장된 창들 > 예전 마지막 작업 폴더 하나 > 빈 창 하나', () => {
    expect(planStartupWindows({ windows: [{ workspace: 'C:/a' }], lastWorkspace: 'C:/b' }, () => true).map((w) => w.workspace)).toEqual(['C:/a'])
    expect(planStartupWindows({ windows: [], lastWorkspace: 'C:/b' }, () => true)).toEqual([{ workspace: 'C:/b', bounds: null }])
    expect(planStartupWindows({ windows: [{ workspace: 'C:/gone' }], lastWorkspace: 'C:/b' }, exists(['C:/b']))).toEqual([{ workspace: 'C:/b', bounds: null }])
    expect(planStartupWindows({}, () => false)).toEqual([{ workspace: null, bounds: null }])
    expect(planStartupWindows(undefined, () => false)).toEqual([{ workspace: null, bounds: null }])
  })

  it('저장할 때: 빈 창은 적지 않고 같은 폴더 두 창은 둘 다 적는다', () => {
    const out = serializeWindows([
      { workspacePath: 'C:/a', bounds: { x: 0, y: 0, width: 800, height: 600 } },
      { workspacePath: null, bounds: null },
      { workspacePath: 'c:/A', bounds: null },
    ])
    expect(out).toEqual([
      { workspace: 'C:/a', bounds: { x: 0, y: 0, width: 800, height: 600 } },
      { workspace: 'c:/A', bounds: null },
    ])
  })

  it('새 창은 조금 비켜서 열고, 창 제목에 폴더 이름이 붙는다', () => {
    expect(cascadeBounds({ x: 100, y: 50, width: 800, height: 600 })).toEqual({ x: 132, y: 82, width: 800, height: 600 })
    expect(cascadeBounds(null)).toBeNull()
    expect(windowTitle('D:\\WikiDesk\\강의\\')).toBe('결타래 - 강의')
    expect(windowTitle(null)).toBe('결타래')
  })
})
