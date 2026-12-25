// Copyright (c) dendr000. MIT License.
// 저장하는 도중 멈춰도(전원 차단, 디스크 가득 참) 원래 파일이 온전해야 한다. "앞부분만 쓰고 멈춤"을 흉내 내어 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isSavingTempFile, writeFileWhole } from '../../electron/atomicWrite.js'
import { writeDocWithHistory } from '../../electron/docHistory.js'
import { writeAutoCategory, writeDefaultTemplate, writeFolderScaffold } from '../../electron/fileSystem.js'
import { createWatchIgnore } from '../../electron/watchIgnore.js'

let root
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-atomic-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(root, { recursive: true, force: true })
})

// 다음 쓰기부터 글의 앞 절반만 쓰고 오류를 낸다.
function breakWrites() {
  const real = fs.writeFileSync
  vi.spyOn(fs, 'writeFileSync').mockImplementation((target, data, ...rest) => {
    real(target, data.slice(0, Math.floor(data.length / 2)), ...rest)
    throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' })
  })
}

describe('쓰는 도중 멈춰도 원래 파일이 온전하다', () => {
  it('문서', () => {
    const file = path.join(root, '글.md')
    fs.writeFileSync(file, '원래 글 전체')
    breakWrites()
    expect(() => writeDocWithHistory(root, file, '새로 저장하는 긴 글')).toThrow('ENOSPC')
    expect(fs.readFileSync(file, 'utf-8')).toBe('원래 글 전체')
    expect(fs.readdirSync(root).filter((name) => name !== '.wikidesk-history')).toEqual(['글.md'])
  })

  it.each([
    ['자동 분류', (value) => writeAutoCategory(root, [value])],
    ['기본 틀', (value) => writeDefaultTemplate(root, value)],
    ['새 폴더 구성', (value) => writeFolderScaffold(root, [value])],
  ])('폴더 설정: %s', (_name, write) => {
    write('처음 값')
    const [name] = fs.readdirSync(root)
    const before = fs.readFileSync(path.join(root, name), 'utf-8')
    breakWrites()
    expect(() => write('바꾼 값')).toThrow('ENOSPC')
    expect(fs.readFileSync(path.join(root, name), 'utf-8')).toBe(before)
    expect(fs.readdirSync(root)).toEqual([name])
  })
})

describe('writeFileWhole', () => {
  const locked = (code) => () => {
    throw Object.assign(new Error(code), { code })
  }

  it('없던 파일도 만들고, 있던 파일은 새 글로 바꾼다', () => {
    const file = path.join(root, '글.md')
    writeFileWhole(file, '하나')
    writeFileWhole(file, '둘')
    expect(fs.readFileSync(file, 'utf-8')).toBe('둘')
    expect(fs.readdirSync(root)).toEqual(['글.md'])
  })

  it('이름을 바꾸기 전에 디스크에 다 적힐 때까지 기다린다', () => {
    const order = []
    const sync = fs.fsyncSync
    const rename = fs.renameSync
    vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => (order.push('fsync'), sync(fd)))
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => (order.push('rename'), rename(a, b)))
    writeFileWhole(path.join(root, '글.md'), '글')
    expect(order).toEqual(['fsync', 'rename'])
  })

  it('파일이 잠깐 잠겨 있으면 다시 시도한다', () => {
    const file = path.join(root, '글.md')
    fs.writeFileSync(file, '옛 글')
    const rename = vi.spyOn(fs, 'renameSync').mockImplementationOnce(locked('EBUSY'))
    writeFileWhole(file, '새 글')
    expect(rename).toHaveBeenCalledTimes(2)
    expect(fs.readFileSync(file, 'utf-8')).toBe('새 글')
  })

  it('다른 곳에서 계속 열어 두어 바꿔치기가 안 되면 바로 써서라도 저장한다', () => {
    const file = path.join(root, '글.md')
    fs.writeFileSync(file, '옛 글')
    const reader = fs.openSync(file, 'r')
    try {
      writeFileWhole(file, '새 글')
    } finally {
      fs.closeSync(reader)
    }
    expect(fs.readFileSync(file, 'utf-8')).toBe('새 글')
    expect(fs.readdirSync(root)).toEqual(['글.md'])
  })

  it('잠긴 것이 아닌 오류는 그대로 알리고 원래 글을 둔다', () => {
    const file = path.join(root, '글.md')
    fs.writeFileSync(file, '옛 글')
    vi.spyOn(fs, 'renameSync').mockImplementation(locked('EIO'))
    expect(() => writeFileWhole(file, '새 글')).toThrow('EIO')
    expect(fs.readFileSync(file, 'utf-8')).toBe('옛 글')
    expect(fs.readdirSync(root)).toEqual(['글.md'])
  })

  it('읽기 전용 파일은 덮지 않고 오류를 낸다', () => {
    const file = path.join(root, '글.md')
    fs.writeFileSync(file, '옛 글')
    fs.chmodSync(file, 0o444)
    expect(() => writeFileWhole(file, '새 글')).toThrow()
    fs.chmodSync(file, 0o666)
    expect(fs.readFileSync(file, 'utf-8')).toBe('옛 글')
  })
})

it('폴더 감시는 저장용 임시 파일을 어디에서든 뺀다', () => {
  let temp
  const rename = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => ((temp = from), rename(from, to)))
  const dir = path.join(root, '.wikidesk-snippets')
  fs.mkdirSync(dir)
  writeFileWhole(path.join(dir, '인사.md'), '글')
  expect(isSavingTempFile(temp)).toBe(true)
  const ignored = createWatchIgnore(root, ['.wikidesk-snippets'])
  expect(ignored(path.join(dir, path.basename(temp)))).toBe(true)
  expect(ignored(path.join(dir, '인사.md'))).toBe(false)
})
