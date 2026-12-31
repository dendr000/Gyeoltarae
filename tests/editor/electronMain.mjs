// Copyright (c) dendr000. MIT License.
// 보이지 않는 창에 시험 화면(page.html 을 빌드한 것)을 띄우고, 시험마다 진짜 키보드·마우스 신호를 보낸 뒤 결과를 파일에 적는다.
// 쓰는 법: electron electronMain.mjs <시험 화면 html> <시험 목록 json> <결과 json> <사용자 자료 폴더(임시)>
import { app, BrowserWindow } from 'electron'
import fs from 'node:fs'

const [page, casesFile, outFile, userData] = process.argv.slice(-4)
app.setPath('userData', userData)
// 화면 배율이 다른 PC 에서도 스크롤 위치가 같게 한다.
app.commandLine.appendSwitch('force-device-scale-factor', '1')

const MODIFIERS = { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 }
// 이름 -> [e.key, e.code, 윈도 키 번호, 넣는 글자]
const NAMED = {
  Enter: ['Enter', 'Enter', 13, '\r'],
  NumpadEnter: ['Enter', 'NumpadEnter', 13, '\r'],
  Tab: ['Tab', 'Tab', 9],
  Escape: ['Escape', 'Escape', 27],
  Backspace: ['Backspace', 'Backspace', 8],
  Delete: ['Delete', 'Delete', 46],
  Home: ['Home', 'Home', 36],
  End: ['End', 'End', 35],
  ArrowLeft: ['ArrowLeft', 'ArrowLeft', 37],
  ArrowUp: ['ArrowUp', 'ArrowUp', 38],
  ArrowRight: ['ArrowRight', 'ArrowRight', 39],
  ArrowDown: ['ArrowDown', 'ArrowDown', 40],
  F3: ['F3', 'F3', 114],
}
// 미국 자판의 기호 키: 그냥 / Shift, 물리 키 이름, 키 번호
const SYMBOLS = [
  ['`', '~', 'Backquote', 192], ['-', '_', 'Minus', 189], ['=', '+', 'Equal', 187], ['[', '{', 'BracketLeft', 219], [']', '}', 'BracketRight', 221],
  ['\\', '|', 'Backslash', 220], [';', ':', 'Semicolon', 186], ["'", '"', 'Quote', 222], [',', '<', 'Comma', 188], ['.', '>', 'Period', 190], ['/', '?', 'Slash', 191],
  [' ', ' ', 'Space', 32], ...[...'1234567890'].map((d, i) => [d, '!@#$%^&*()'[i], `Digit${d}`, 48 + Number(d)]),
]

function keyOf(ch, shift) {
  if (/[a-zA-Z]/.test(ch)) return { key: shift ? ch.toUpperCase() : ch.toLowerCase(), code: `Key${ch.toUpperCase()}`, vk: ch.toUpperCase().charCodeAt(0) }
  const row = SYMBOLS.find((s) => s[0] === ch || s[1] === ch)
  if (!row) throw new Error(`모르는 키: ${ch}`)
  return { key: shift ? row[1] : row[0], code: row[2], vk: row[3] }
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 960, height: 720, webPreferences: { offscreen: true, backgroundThrottling: false } })
  const web = win.webContents
  web.setFrameRate(240) // 숨긴 창은 화면 갱신이 초당 한 번쯤으로 느려진다. 화면 밖 그리기(offscreen)로 빠르게 돌린다.
  const errors = []
  web.on('console-message', (e) => e.level === 'error' && errors.push(e.message))
  const js = (code) => web.executeJavaScript(code)
  await win.loadFile(page)
  web.debugger.attach('1.3')
  const cdp = (method, params) => web.debugger.sendCommand(method, params)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  // 키 하나를 보낸 뒤 화면이 다시 그려지고 미뤄 둔 일(다음 프레임, 0초 타이머)까지 끝나기를 기다린다.
  const settle = () => js('new Promise((r) => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => setTimeout(r, 0)), 0)))')

  async function press(combo) {
    const parts = combo === '+' ? ['+'] : combo.split('+')
    const name = parts.pop()
    const modifiers = parts.reduce((sum, m) => sum + MODIFIERS[m], 0)
    const shift = parts.includes('Shift')
    const command = parts.includes('Ctrl') || parts.includes('Alt')
    let info
    if (NAMED[name]) info = { key: NAMED[name][0], code: NAMED[name][1], vk: NAMED[name][2], text: NAMED[name][3] }
    else {
      info = keyOf(name, shift)
      info.text = info.key
    }
    const base = { modifiers, key: info.key, code: info.code, windowsVirtualKeyCode: info.vk, nativeVirtualKeyCode: info.vk, isKeypad: name.startsWith('Numpad') }
    const text = command ? undefined : info.text
    await cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text, unmodifiedText: text } : {}) })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  }

  async function click(x, y, button = 'left', modifiers = 0) {
    const at = { x, y, button, modifiers, clickCount: 1 }
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...at })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at })
  }

  // 왼쪽 단추를 누른 채 끌어서 놓는다.
  async function drag(x1, y1, x2, y2) {
    const at = { button: 'left', clickCount: 1 }
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, ...at })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, button: 'left', buttons: 1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, ...at })
  }

  async function doubleClick(x, y) {
    for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount })
  }

  async function step(s) {
    const [kind, value] = typeof s === 'string' ? ['press', s] : Object.entries(s)[0]
    if (kind === 'press') await press(value)
    else if (kind === 'type') {
      for (const ch of value) {
        await press(ch === '\n' ? 'Enter' : `${/[A-Z]/.test(ch) || SYMBOLS.some((r) => r[1] === ch && r[0] !== ch) ? 'Shift+' : ''}${ch}`)
        await settle()
      }
    } else if (kind === 'compose') await cdp('Input.imeSetComposition', { text: value, selectionStart: value.length, selectionEnd: value.length })
    else if (kind === 'commit' || kind === 'paste') await cdp('Input.insertText', { text: value })
    else if (kind === 'at') await click(...value)
    else if (kind === 'side') await click(300, 300, value) // 마우스 옆 단추: 'back' | 'forward'
    else if (kind === 'drag') await drag(...value)
    else if (kind === 'double') await doubleClick(...value)
    else if (kind === 'right') await click(...value, 'right')
    else if (kind === 'cell' || kind === 'shiftCell' || kind === 'rightCell') {
      // 표 편집기의 칸(행:열). 누르는 자리는 누르기 직전의 화면에서 잰다.
      const point = await js(`window.editorTest.cellPoint(${JSON.stringify(value)})`)
      await click(...point, kind === 'rightCell' ? 'right' : 'left', kind === 'shiftCell' ? MODIFIERS.Shift : 0)
    } else if (kind === 'region') await js(`window.editorTest.openRegion(${JSON.stringify(value)})`)
    else if (kind === 'rightInRegion') await click(...(await js(`window.editorTest.regionPoint(${JSON.stringify(value)})`)), 'right')
    else if (kind === 'click') {
      // 글자가 들어 있는(또는 도움말이 그 말로 시작하는) 단추·후보를 진짜 마우스로 누른다.
      const point = await js(`(() => {
        const want = ${JSON.stringify(value)}
        const all = [...document.querySelectorAll('button, .file-suggest-item, .find-bar-input')]
        const el = all.find((b) => b.textContent.trim() === want) ?? all.find((b) => b.textContent.includes(want) || b.title.startsWith(want) || b.placeholder?.startsWith(want))
        if (!el) return null
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        const r = el.getBoundingClientRect()
        return [r.left + r.width / 2, r.top + r.height / 2]
      })()`)
      if (!point) throw new Error(`누를 것이 없음: ${value}`)
      await click(...point)
    } else if (kind === 'store') await js(`{ const s = window.editorTest.state().getState(); s[${JSON.stringify(value[0])}](...${JSON.stringify(value.slice(1))}) }`)
    else if (kind === 'clip') await js(`window.editorTest.setClip(${JSON.stringify(value)})`)
    else if (kind === 'open') await js(`window.editorTest.state().setState(${JSON.stringify(value)})`)
    else throw new Error(`모르는 동작: ${kind}`)
    await settle()
  }

  const results = {}
  for (const c of JSON.parse(fs.readFileSync(casesFile, 'utf8'))) {
    errors.length = 0
    try {
      await js(`window.editorTest.setup(${JSON.stringify(c)})`)
      await settle()
      for (const s of c.steps) await step(s)
      results[c.name] = await js(`window.editorTest.result(${JSON.stringify(c.record ?? [])})`)
    } catch (err) {
      results[c.name] = { 실패: err.message }
    }
    if (errors.length) results[c.name].오류 = [...errors]
  }
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2))
  app.exit(0)
}).catch((err) => {
  fs.writeFileSync(outFile, JSON.stringify({ 실행실패: String(err?.stack ?? err) }))
  app.exit(1)
})
