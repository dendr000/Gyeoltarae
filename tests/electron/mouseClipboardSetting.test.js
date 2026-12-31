// Copyright (c) dendr000. MIT License.
// 메뉴 "설정" > "우클릭 붙여넣기"·"마우스 옆 단추로 실행 취소"(기본 켜짐), "드래그 복사"(기본 읽기 화면만). 마우스로 누른 결과는 tests/editor 의 cases.js 에서 본다.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSettingsMenu } from '../../electron/settingsMenu.js'
import { normalizeDragCopy } from '../../shared/dragCopy.js'
import { freshStore } from '../helpers/store.js'

const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')

function make({ paste, undo, drag } = {}) {
  const changes = []
  const menu = createSettingsMenu({
    getSortFlip: () => false,
    onSortFlipChange: () => {},
    getRightClickPaste: paste === undefined ? undefined : () => paste,
    onRightClickPasteChange: (value) => changes.push(value),
    getMouseUndo: undo === undefined ? undefined : () => undo,
    onMouseUndoChange: (value) => changes.push(value),
    getDragCopy: drag === undefined ? undefined : () => drag,
    onDragCopyChange: (value) => changes.push(value),
  })
  const find = (label) => menu.submenu.find((entry) => entry.label === label)
  return { paste: find('우클릭 붙여넣기'), undo: find('마우스 옆 단추로 실행 취소'), drag: find('드래그 복사'), changes }
}
const chosen = (item) => item.submenu.filter((entry) => entry.checked).map((entry) => entry.label)

describe('normalizeDragCopy', () => {
  it('아는 값은 그대로, 없거나 이상한 값은 읽기 화면만', () => {
    expect(['off', 'viewer', 'all'].map(normalizeDragCopy)).toEqual(['off', 'viewer', 'all'])
    expect([undefined, null, true, 'x'].map(normalizeDragCopy)).toEqual(['viewer', 'viewer', 'viewer', 'viewer'])
  })
})

describe('설정 메뉴 항목', () => {
  it('우클릭 붙여넣기는 체크 항목이고, 값이 없으면 켜짐이다', () => {
    expect(make().paste.type).toBe('checkbox')
    expect([make().paste.checked, make({ paste: true }).paste.checked, make({ paste: false }).paste.checked]).toEqual([true, true, false])
  })

  it('마우스 옆 단추로 실행 취소도 체크 항목이고, 값이 없으면 켜짐이다', () => {
    const { undo, changes } = make()
    expect(undo.type).toBe('checkbox')
    expect([undo.checked, make({ undo: true }).undo.checked, make({ undo: false }).undo.checked]).toEqual([true, true, false])
    undo.click({ checked: false })
    expect(changes).toEqual([false])
  })

  it('드래그 복사는 셋 중 하나를 고르고, 값이 없으면 읽기 화면만이다', () => {
    expect(make().drag.submenu.map((entry) => entry.label)).toEqual(['끔', '읽기 화면만', '편집창까지'])
    expect(chosen(make().drag)).toEqual(['읽기 화면만'])
    expect(chosen(make({ drag: 'off' }).drag)).toEqual(['끔'])
    expect(chosen(make({ drag: 'all' }).drag)).toEqual(['편집창까지'])
  })

  it('고르면 바뀐 값을 알려 준다', () => {
    const { paste, drag, changes } = make()
    paste.click({ checked: false })
    drag.submenu.forEach((entry) => entry.click())
    expect(changes).toEqual([false, 'off', 'viewer', 'all'])
  })
})

describe('스토어', () => {
  it('시작할 때 읽고, 메뉴에서 바꾸면 바로 따라간다', async () => {
    const { state, api } = await freshStore()
    expect([state().rightClickPaste, state().mouseUndo, state().dragCopy]).toEqual([true, true, 'viewer'])
    let notify
    api.getSettings = async () => ({ rightClickPaste: false, mouseUndo: false, dragCopy: 'all' })
    api.onSettingsChanged = (callback) => {
      notify = callback
      return () => {}
    }
    await state().initSettings()
    expect([state().rightClickPaste, state().mouseUndo, state().dragCopy]).toEqual([false, false, 'all'])
    notify({ rightClickPaste: true, dragCopy: 'off' })
    expect([state().rightClickPaste, state().dragCopy]).toEqual([true, 'off'])
  })
})

describe('연결(소스 점검)', () => {
  it('메인이 세 값을 읽고 저장한다', () => {
    const main = read('electron/main.js')
    expect(main).toMatch(/rightClickPaste: config\.rightClickPaste !== false/)
    expect(main).toMatch(/dragCopy: normalizeDragCopy\(config\.dragCopy\)/)
    expect(main).toMatch(/saveConfig\(\{ \.\.\.loadConfig\(\), rightClickPaste \}\)/)
    expect(main).toMatch(/mouseUndo: config\.mouseUndo !== false/)
    expect(main).toMatch(/saveConfig\(\{ \.\.\.loadConfig\(\), mouseUndo \}\)/)
    expect(main).toMatch(/saveConfig\(\{ \.\.\.loadConfig\(\), dragCopy \}\)/)
  })

  it('마우스 옆 단추는 PC 앱에서만 쓴다', () => {
    expect(read('src/main.jsx')).toContain('installMouseUndo(document, () => Boolean(window.api) && useAppStore.getState().mouseUndo)')
  })

  it('드래그 복사는 폰에서 켜지 않는다', () => {
    expect(read('src/App.jsx')).toContain('{!mobile && <DragCopy />}')
  })
})
