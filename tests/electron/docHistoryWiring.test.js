// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createMockApi } from '../../src/lib/mockApi.js'

// 문서 이력 연결: 저장·이름 바꾸기·옮기기가 이력 모듈을 거치고, 메뉴 -> 알림 -> 창 연결이 끊기지 않았는지 지킨다. 규칙은 tests/lib/docHistory.test.js.
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')

describe('문서 이력 연결', () => {
  const main = read('electron/main.js')

  it('저장은 writeDocWithHistory 를 거친다(그냥 writeDoc 이 아니다)', () => {
    expect(main).toMatch(/ipcMain\.handle\('file:write'[\s\S]*?writeDocWithHistory\(ctxOf\(event\)\?\.workspacePath \?\? null, filePath, content, new Date\(\), \{ expected: options\?\.expected \}\)/)
    expect(main).not.toMatch(/ipcMain\.handle\('file:write'[\s\S]{0,120}\bwriteDoc\(filePath/)
  })

  it('이름 바꾸기와 옮기기는 이력 폴더도 같이 옮긴다', () => {
    expect(main).toContain('moveHistory(ctx?.workspacePath ?? null, oldPath, newPath)')
    expect(main).toContain('moveHistory(ctx?.workspacePath ?? null, sourcePath, destPath)')
  })

  it('"편집" 메뉴에 "문서 기록" 이 있고 렌더러에 알린다', () => {
    expect(main).toMatch(/label: '문서 기록', click: \(\) => sendToFocused\('menu:open-doc-history'\)/)
    const label = '문서 기록'
    expect(label.replace(/\s/g, '').length).toBeLessThanOrEqual(4)
  })

  it('이력용 채널 3개가 main 과 preload 에 같은 이름으로 있다', () => {
    const preload = read('electron/preload.cjs')
    for (const channel of ['history:list', 'history:read', 'history:snapshotNow']) {
      expect(main).toContain(`'${channel}'`)
      expect(preload).toContain(`'${channel}'`)
    }
    expect(preload).toContain("ipcRenderer.on('menu:open-doc-history', listener)")
  })

  it('App 이 창을 연결하고 가짜 api 에도 있다', () => {
    const app = read('src/App.jsx')
    expect(app).toMatch(/docHistoryOpen && <DocHistoryModal/)
    expect(typeof createMockApi().onMenuOpenDocHistory(() => {})).toBe('function')
  })

  it('이력 폴더는 문서 트리·감시에서 빠지는 점 폴더다', () => {
    const fileSystem = read('electron/fileSystem.js')
    expect(fileSystem).toContain("if (entry.name.startsWith('.')) continue")
    expect(read('shared/docHistory.js')).toContain("HISTORY_DIR_NAME = '.wikidesk-history'")
  })
})
