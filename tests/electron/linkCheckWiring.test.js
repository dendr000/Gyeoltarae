// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createMockApi } from '../../src/lib/mockApi.js'

// 링크 점검 연결: 메뉴 -> 알림 -> 창 연결이 끊기지 않았는지 지킨다. 규칙은 tests/lib/brokenLinks.test.js.
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')

describe('링크 점검 연결', () => {
  it('"편집" 메뉴에 "링크 점검" 이 있고 렌더러에 알린다', () => {
    expect(read('electron/main.js')).toMatch(/label: '링크 점검', click: \(\) => mainWindow\?\.webContents\.send\('menu:open-link-check'\)/)
  })

  it('preload 가 같은 채널을 듣는다', () => {
    const preload = read('electron/preload.cjs')
    expect(preload).toContain('onMenuOpenLinkCheck')
    expect(preload).toContain("ipcRenderer.on('menu:open-link-check', listener)")
  })

  it('App 이 창을 연결한다', () => {
    const app = read('src/App.jsx')
    expect(app).toContain('onMenuOpenLinkCheck')
    expect(app).toMatch(/linkCheckOpen && <LinkCheckModal/)
  })

  it('미리보기용 가짜 api 로 창을 열 수 있다', () => {
    const api = createMockApi()
    let opened = 0
    const off = api.onMenuOpenLinkCheck(() => { opened += 1 })
    api.__openLinkCheck()
    expect(opened).toBe(1)
    off()
    api.__openLinkCheck()
    expect(opened).toBe(1)
  })
})
