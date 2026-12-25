// Copyright (c) dendr000. MIT License.
// Windows 기본 확인·알림 창은 닫은 뒤 글 칸에 커서가 안 들어가는 일이 있어 쓰지 않는다. 소스에 다시 들어오면 실패한다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const sources = ['src', 'electron'].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .filter((name) => /\.(jsx?|cjs)$/.test(name))
    .map((name) => path.join(dir, name)),
)
// 주석을 뺀 코드에서 찾은 "파일: 내용" 목록
function findAll(re) {
  return sources.flatMap((file) =>
    fs
      .readFileSync(path.join(root, file), 'utf8')
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\/\/|\*)/.test(line) && re.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  )
}

describe('시스템 창을 쓰지 않는다', () => {
  it('화면에 alert·confirm·prompt 가 없다', () => {
    expect(sources.length).toBeGreaterThan(50)
    expect(findAll(/window\.(alert|confirm|prompt)\s*\(/)).toEqual([])
  })

  it('메인의 시스템 창은 화면이 멈췄을 때 묻는 하나뿐이다', () => {
    expect(findAll(/showMessageBox|showErrorBox/)).toHaveLength(1)
    const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8')
    expect(main).toMatch(/askStuck: async \(\) => \{\s*const \{ response \} = await dialog\.showMessageBox/)
  })
})
