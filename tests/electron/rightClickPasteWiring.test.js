// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

describe('우클릭 붙여넣기 연결', () => {
  it('메인·preload·화면 시작점이 같은 통로로 이어진다', () => {
    expect(read('electron/main.js')).toMatch(/ipcMain\.handle\('clipboard:paste', async \(event, singleLine\) => \{[^}]*if \(hasPasteText\(await clipboard\.readText\(\), singleLine === true\)\) event\.sender\.paste\(\)/)
    expect(read('electron/preload.cjs')).toContain("pasteClipboard: (singleLine) => ipcRenderer.invoke('clipboard:paste', singleLine)")
    expect(read('src/main.jsx')).toContain('installRightClickPaste(document, () => (useAppStore.getState().rightClickPaste ? window.api?.pasteClipboard : null))')
  })

  it('폰 접속 허용 목록에는 클립보드 읽기가 없다', () => {
    expect(read('electron/mobileGuard.js')).not.toContain('clipboard')
  })
})
