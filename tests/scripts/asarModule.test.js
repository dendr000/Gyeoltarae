// Copyright (c) dendr000. MIT License.
// 포장 스크립트의 점검이 설치된 진짜 @electron/asar 로도 되는지 본다. 가짜로만 시험하면 패키지를 올렸을 때 바뀐 것을 놓친다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import * as asar from '@electron/asar'
import { listAsarFiles } from '../../scripts/verifyPackage.js'

let tmp
afterEach(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }))

it('진짜 asar 를 만들어 안의 파일만 읽어 낸다(폴더는 빼고)', async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-asar-'))
  const src = path.join(tmp, 'src')
  fs.mkdirSync(path.join(src, 'electron'), { recursive: true })
  fs.writeFileSync(path.join(src, 'package.json'), '{}')
  fs.writeFileSync(path.join(src, 'electron', 'main.js'), 'x')
  const file = path.join(tmp, 'app.asar')
  await asar.createPackage(src, file)
  const files = listAsarFiles(asar, file).map((name) => name.replaceAll('\\', '/'))
  expect(files.sort()).toEqual(['/electron/main.js', '/package.json'])
  asar.uncacheAll()
})

it('포장 스크립트가 가져오는 이름을 설치된 asar 가 모두 내놓는다', () => {
  const script = fs.readFileSync(new URL('../../scripts/package-win.js', import.meta.url), 'utf8')
  const usesDefault = /^import asar from '@electron\/asar'/m.test(script)
  expect(usesDefault && !('default' in asar)).toBe(false)
})
