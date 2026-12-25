// Copyright (c) dendr000. MIT License.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { attachNavigationGuard } from '../../electron/navigationGuard.js'

const APP = 'file:///C:/app/dist/index.html'

function setup(current = APP) {
  const contents = new EventEmitter()
  contents.getURL = () => current
  contents.setWindowOpenHandler = vi.fn()
  attachNavigationGuard(contents)
  const go = (name, url) => {
    const event = { preventDefault: vi.fn() }
    contents.emit(name, event, url)
    return event.preventDefault.mock.calls.length > 0 ? '막음' : '통과'
  }
  return { contents, go }
}

describe('앱 화면이 다른 페이지로 넘어가지 못하게 한다', () => {
  it.each([
    ['웹 주소', 'https://example.com/'],
    ['창에 떨어뜨린 파일', 'file:///C:/docs/memo.html'],
    ['앱 주소로 시작하기만 하는 주소', `${APP}.evil`],
    ['주소가 아닌 글자', '::'],
  ])('%s 는 막는다', (_name, url) => {
    const { go } = setup()
    expect(go('will-navigate', url)).toBe('막음')
    expect(go('will-redirect', url)).toBe('막음')
  })

  it('같은 화면 새로고침과 화면 안 위치(#) 이동은 통과한다', () => {
    const { go } = setup()
    expect(go('will-navigate', APP)).toBe('통과')
    expect(go('will-navigate', `${APP}#fn-1`)).toBe('통과')
    expect(setup(`${APP}#a`).go('will-navigate', APP)).toBe('통과')
  })

  it('새 창은 열지 않는다', () => {
    const { contents } = setup()
    const handler = contents.setWindowOpenHandler.mock.calls[0][0]
    expect(handler({ url: 'https://example.com/' })).toEqual({ action: 'deny' })
  })

  it('메인이 창을 만들 때 화면을 불러오기 전에 붙인다', () => {
    const main = fs.readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf8')
    const at = main.indexOf('attachNavigationGuard(win.webContents)')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(main.indexOf('win.loadURL('))
  })
})
