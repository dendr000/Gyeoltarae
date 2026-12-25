// Copyright (c) dendr000. MIT License.
// 앱 설정 파일이 깨지거나 잠겨도 설정을 잃지 않는지 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createConfigFile } from '../../electron/configFile.js'

let root
let file
const open = () => createConfigFile(() => file) // 앱을 새로 켠 것과 같다
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-config-'))
  file = path.join(root, 'wikidesk', 'config.json')
})
afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('createConfigFile', () => {
  it('처음에는 빈 설정이고, 저장한 값은 다시 켜도 읽힌다', () => {
    expect(open().load()).toEqual({})
    open().save({ lastWorkspace: 'D:/가짜' })
    expect(open().load()).toEqual({ lastWorkspace: 'D:/가짜' })
  })

  it.each([['빈 파일', ''], ['잘린 글', '{ "lastWork'], ['모양이 다른 글', 'null'], ['배열', '[]']])(
    '설정 파일이 깨지면(%s) 사본으로 되살리고, 다음 저장이 다른 설정을 지우지 않는다',
    (_name, broken) => {
      open().save({ lastWorkspace: 'D:/가짜', sortFlip: true })
      fs.writeFileSync(file, broken)
      const config = open()
      config.save({ ...config.load(), sortFlip: false })
      expect(open().load()).toEqual({ lastWorkspace: 'D:/가짜', sortFlip: false })
    },
  )

  it('설정 파일이 잠깐 잠겨 읽지 못하면 앞서 읽은 값을 쓴다', () => {
    const config = open()
    config.save({ sortFlip: true })
    fs.rmSync(`${file}.bak`)
    vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
    })
    expect(config.load()).toEqual({ sortFlip: true })
  })

  it('사용자가 설정 파일을 지우면 사본을 되살리지 않고 처음 상태로 시작한다', () => {
    open().save({ sortFlip: true })
    fs.rmSync(file)
    expect(open().load()).toEqual({})
  })

  it('사본도 깨졌으면 빈 설정으로 시작한다', () => {
    open().save({ sortFlip: true })
    fs.writeFileSync(file, '')
    fs.writeFileSync(`${file}.bak`, '')
    expect(open().load()).toEqual({})
  })

  it('사본을 남기지 못해도 설정은 저장된다', () => {
    fs.mkdirSync(`${file}.bak`, { recursive: true })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    open().save({ sortFlip: true })
    expect(open().load()).toEqual({ sortFlip: true })
  })
})

it('main 은 설정을 이 통로로만 읽고 쓴다', () => {
  const main = fs.readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf-8')
  expect(main).toContain('createConfigFile(getConfigPath)')
  expect(main).not.toMatch(/writeFileSync/)
})
