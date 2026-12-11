// Copyright (c) dendr000. MIT License.
import { describe, expect, it, vi } from 'vitest'
import { createSettingsMenu } from '../../electron/settingsMenu.js'

// 메뉴 "설정" > "시작 시 탭 복원": 체크 상태는 getRestoreTabs 를 따르고 기본은 켜짐이다.
function item(options = {}) {
  const menu = createSettingsMenu({ getSortFlip: () => false, onSortFlipChange: () => {}, ...options })
  return menu.submenu.find((entry) => entry.label === '시작 시 탭 복원')
}

describe('설정 메뉴: 시작 시 탭 복원', () => {
  it('체크 상자로 있고 기본은 켜짐이다', () => {
    const entry = item()
    expect(entry.type).toBe('checkbox')
    expect(entry.checked).toBe(true)
  })

  it('꺼 둔 값이면 체크가 풀린다', () => {
    expect(item({ getRestoreTabs: () => false }).checked).toBe(false)
  })

  it('누르면 바뀐 체크 값을 콜백으로 넘긴다', () => {
    const change = vi.fn()
    item({ onRestoreTabsChange: change }).click({ checked: false })
    expect(change).toHaveBeenCalledWith(false)
  })
})
