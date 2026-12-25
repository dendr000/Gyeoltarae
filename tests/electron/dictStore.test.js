// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DICT_BACKUP_INTERVAL_MS, MAX_DICT_BACKUPS, dictBackupDir, updateDictFile } from '../../electron/dictStore.js'
import { dictFilePath } from '../../electron/fileSystem.js'

const pair = (word, translation) => ({ word, translation })
const T0 = new Date(2026, 11, 25, 10, 0, 0)
const later = (ms) => new Date(T0.getTime() + ms)
let root

const read = () => fs.readFileSync(dictFilePath(root), 'utf-8')
const backups = () => (fs.existsSync(dictBackupDir(root)) ? fs.readdirSync(dictBackupDir(root)).sort() : [])

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-dictstore-'))
})

afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(root, { recursive: true, force: true })
})

function seed(text) {
  fs.mkdirSync(path.dirname(dictFilePath(root)), { recursive: true })
  fs.writeFileSync(dictFilePath(root), text, 'utf-8')
}

describe('updateDictFile', () => {
  it('사전 파일이 없으면 새로 만들고, 빈 사전은 백업하지 않는다', () => {
    expect(updateDictFile(root, { add: [pair('가', '加')] }, T0)).toEqual({ added: 1, removed: 0 })
    expect(read()).toBe('가(加)\n')
    expect(backups()).toEqual([])
  })

  it('바꾸기 직전의 사전을 사본으로 남기고, 임시 파일은 남기지 않는다', () => {
    seed('가(加)\n')
    updateDictFile(root, { add: [pair('나', '羅')] }, T0)
    expect(backups()).toHaveLength(1)
    expect(fs.readFileSync(path.join(dictBackupDir(root), backups()[0]), 'utf-8')).toBe('가(加)\n')
    expect(fs.readdirSync(path.dirname(dictFilePath(root)))).toEqual(['사전.txt'])
  })

  it('사본은 하루에 한 번만, 최근 것만 남긴다', () => {
    seed('가(加)\n')
    updateDictFile(root, { add: [pair('나', '羅')] }, T0)
    updateDictFile(root, { add: [pair('다', '多')] }, later(DICT_BACKUP_INTERVAL_MS - 1))
    expect(backups()).toHaveLength(1)
    for (let day = 1; day <= MAX_DICT_BACKUPS + 2; day += 1) updateDictFile(root, { add: [pair(`낱말${day}`, 'x')] }, later(day * DICT_BACKUP_INTERVAL_MS))
    expect(backups()).toHaveLength(MAX_DICT_BACKUPS)
    expect(fs.readFileSync(path.join(dictBackupDir(root), backups().at(-1)), 'utf-8')).toContain(`낱말${MAX_DICT_BACKUPS + 1}(x)`)
  })

  it('바뀔 것이 없으면 쓰지도 백업하지도 않는다', () => {
    seed('가(加)\n')
    const write = vi.spyOn(fs, 'writeFileSync')
    expect(updateDictFile(root, { add: [pair('가', '加')] }, T0)).toEqual({ added: 0, removed: 0 })
    expect(write).not.toHaveBeenCalled()
  })

  it('사전을 읽지 못하면 빈 사전으로 보지 않고 오류를 낸다', () => {
    seed('가(加)\n')
    const spy = vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw new Error('EBUSY')
    })
    expect(() => updateDictFile(root, { add: [pair('나', '羅')] }, T0)).toThrow('EBUSY')
    spy.mockRestore()
    expect(read()).toBe('가(加)\n')
  })

  it('쓰기에 실패하면 원래 사전이 그대로이고 임시 파일도 없다', () => {
    seed('가(加)\n')
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('EPERM')
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => updateDictFile(root, { add: [pair('나', '羅')] }, T0)).toThrow('EPERM')
    spy.mockRestore()
    expect(read()).toBe('가(加)\n')
    expect(fs.readdirSync(path.dirname(dictFilePath(root)))).toEqual(['사전.txt'])
  })

  it('백업을 남기지 못해도 저장은 된다', () => {
    seed('가(加)\n')
    fs.writeFileSync(path.join(root, '.wikidesk-history'), '폴더 자리를 막는 파일')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    updateDictFile(root, { add: [pair('나', '羅')] }, T0)
    expect(read()).toBe('가(加)\n나(羅)\n')
  })
})

describe('사전을 통째로 덮어쓰는 통로가 없다', () => {
  it('main·preload 에 dict:write 가 없고 dict:update 만 있다', () => {
    for (const file of ['electron/main.js', 'electron/preload.cjs']) {
      const source = fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
      expect(source).not.toMatch(/dict:write/)
      expect(source).toMatch(/dict:update/)
    }
  })
})
