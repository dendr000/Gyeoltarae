// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createMockApi } from '../../src/lib/mockApi.js'
import { createSettingsMenu } from '../../electron/settingsMenu.js'

// 모바일 접속 연결: 메뉴 -> 알림 -> 창, 창 -> 켜기/끄기 채널, 서버 핸들러 등록이 끊기지 않았는지 지킨다. 규칙은 tests/electron/mobileGuard.test.js.
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')

describe('모바일 접속 연결', () => {
  const main = read('electron/main.js')
  const preload = read('electron/preload.cjs')

  it('"설정" 메뉴에 "모바일 접속…" 이 있고 누르면 알린다', () => {
    let opened = 0
    const menu = createSettingsMenu({ getSortFlip: () => false, onSortFlipChange: () => {}, onOpenMobileAccess: () => { opened += 1 } })
    const item = menu.submenu.find((i) => i.label === '모바일 접속…')
    expect(item).toBeTruthy()
    item.click()
    expect(opened).toBe(1)
    expect(main).toContain("onOpenMobileAccess: () => sendToFocused('menu:open-mobile-access')")
  })

  it('창이 쓰는 채널 5개가 main 과 preload 에 같은 이름으로 있다', () => {
    for (const channel of ['mobile:status', 'mobile:setEnabled', 'mobile:setPort', 'mobile:getToken', 'mobile:newToken']) {
      expect(main).toContain(`ipcMain.handle('${channel}'`)
      expect(preload).toContain(`'${channel}'`)
    }
    expect(preload).toContain("ipcRenderer.on('menu:open-mobile-access', listener)")
  })

  it('앱 창용 모바일 관리 채널은 폰 허용 목록에 없다(폰이 서버를 끄거나 토큰을 읽지 못하게)', async () => {
    const { READ_CHANNELS } = await import('../../electron/mobileGuard.js')
    for (const channel of ['mobile:status', 'mobile:setEnabled', 'mobile:setPort', 'mobile:getToken', 'mobile:newToken']) expect(READ_CHANNELS.has(channel)).toBe(false)
  })

  it('복사는 PC 쪽 클립보드 채널로 하고(창 포커스와 무관), 폰 허용 목록에는 없다', async () => {
    expect(main).toContain("ipcMain.handle('clipboard:writeText'")
    expect(main).toContain('clipboard.writeText(text)')
    expect(preload).toContain("ipcRenderer.invoke('clipboard:writeText', text)")
    const { READ_CHANNELS } = await import('../../electron/mobileGuard.js')
    expect(READ_CHANNELS.has('clipboard:writeText')).toBe(false)
  })

  it('모바일 접속 창의 복사 버튼은 누르면 글자가 바뀌는 CopyButton 을 쓴다', () => {
    const modal = readFileSync(new URL('../../src/components/MobileAccessModal.jsx', import.meta.url), 'utf8')
    expect(modal).not.toContain('navigator.clipboard')
    expect((modal.match(/<CopyButton /g) ?? []).length).toBe(3)
    const button = readFileSync(new URL('../../src/components/CopyButton.jsx', import.meta.url), 'utf8')
    expect(button).toContain("'복사됨'")
  })

  it('폰 서버는 앱 창과 같은 IPC 핸들러를 쓰되 마지막 작업 폴더 조회는 부작용 없는 값으로 대신한다', () => {
    expect(main).toMatch(/ipcMain\.handle = \(channel, listener\) => \{\s*ipcHandlers\.set\(channel, listener\)/)
    expect(main).toMatch(/channel === 'workspace:getLast' \? \(\) => registry\.focused\(\)\?\.workspacePath/)
    expect(main).toContain('handlers: mobileHandlers')
  })

  it('앱을 켤 때 설정이 켜짐이면 서버를 켠다', () => {
    expect(main).toContain('void mobileAccess.startIfEnabled()')
  })

  it('App 이 창을 연결하고 미리보기용 가짜 api 로 열 수 있다', async () => {
    expect(read('src/App.jsx')).toMatch(/mobileAccessOpen && <MobileAccessModal/)
    const api = createMockApi()
    let n = 0
    api.onMenuOpenMobileAccess(() => { n += 1 })
    api.__openMobileAccess()
    expect(n).toBe(1)
    const on = await api.setMobileEnabled(true)
    expect(on.running).toBe(true)
    await expect(api.setMobilePort(80)).rejects.toThrow()
  })
})
