// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const main = fs.readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf8')

describe('한 프로세스 여러 창 연결(main.js)', () => {
  it('작업 폴더·창·감시기를 모듈 전역 하나로 두지 않는다(창마다 컨텍스트)', () => {
    expect(main).not.toMatch(/\blet mainWindow\b/)
    expect(main).not.toMatch(/\blet currentWorkspacePath\b/)
    expect(main).not.toMatch(/[^.\w]mainWindow\b/)
    expect(main).not.toMatch(/[^.\w]currentWorkspacePath\b/)
    expect(main).not.toMatch(/^const watchProcess\b/m)
    expect(main).not.toMatch(/^const watchScheduler\b/m)
    expect(main).toContain('function createContext(win)')
  })

  it('두 번째 실행은 새 창을 요청하고 끝낸다(단일 인스턴스)', () => {
    expect(main).toContain('app.requestSingleInstanceLock()')
    expect(main).toContain("app.on('second-instance'")
    expect(main).toContain('if (app.isReady()) openNewWindow()')
    expect(main).toContain('if (!isPrimaryInstance) return')
  })

  it('IPC 는 보낸 창의 상태로 동작하고, 메뉴는 포커스 창에·설정 변경은 모든 창에 보낸다', () => {
    expect(main).toContain('const byId = event?.sender ? registry.get(event.sender.id) : null')
    expect(main).toContain("function sendToFocused(channel, payload)")
    expect(main).toContain("function sendToAll(channel, payload)")
    expect(main).not.toContain("webContents.send('settings:changed', readSettings())\n      },\n      getTypewriterZone")
    expect((main.match(/sendToAll\('settings:changed', readSettings\(\)\)/g) ?? []).length).toBeGreaterThanOrEqual(7)
  })

  it('같은 작업 폴더가 이미 열려 있으면 그 창을 앞으로 가져온다(고르기·켤 때 모두)', () => {
    expect(main).toContain('function focusExistingWorkspaceWindow(ctx, workspacePath)')
    expect(main).toContain('if (focusExistingWorkspaceWindow(ctx, chosen)) return null')
    expect(main).toContain('if (focusExistingWorkspaceWindow(ctx, lastWorkspace)) return null')
  })

  it('켤 때 열려 있던 창들을 되살리고, 종료 중에는 목록을 덮어쓰지 않으며, 파일 메뉴에 새 창이 있다', () => {
    expect(main).toContain('planStartupWindows(loadConfig(), exists)')
    expect(main).toContain('if (isQuitting || registry.size === 0) return')
    expect(main).toContain("label: '새 창', accelerator: 'CmdOrCtrl+Shift+N'")
  })

  it('예전 자리 번호 방식(instanceSlot)은 남아 있지 않다', () => {
    expect(main).not.toContain('instanceSlot')
    expect(fs.existsSync(new URL('../../electron/instanceSlot.js', import.meta.url))).toBe(false)
  })
})
