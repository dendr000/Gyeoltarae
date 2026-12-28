// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IMAGES_DIR_NAME, importImage, importImageData, readAudio, renameImage, scanImages } from '../../electron/fileSystem.js'
import { CONTENT_SECURITY_POLICY } from '../../electron/contentSecurity.js'
import { resolveReadArgs } from '../../electron/mobileGuard.js'
import { IMPORTABLE_IMAGE_EXT, base64ToBytes } from '../../src/lib/fileEncoding.js'

let ws
beforeEach(() => { ws = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeol-audio-')) })
afterEach(() => fs.rmSync(ws, { recursive: true, force: true }))
const names = () => fs.readdirSync(path.join(ws, IMAGES_DIR_NAME)).sort()
const bytes = Buffer.from([0xff, 0xfb, 0, 1, 2, 254])

describe('음악(mp3) 저장', () => {
  it('이미지와 같은 곳에 두고, 목록에는 내용 없이 음악이라고만 싣는다', () => {
    importImageData(ws, '노래.mp3', bytes)
    importImageData(ws, '그림.png', bytes)
    const list = scanImages(ws)
    expect(names()).toEqual(['그림.png', '노래.mp3'])
    expect(list.find((e) => e.name === '노래')).toEqual({ name: '노래', ext: '.mp3', path: path.join(ws, IMAGES_DIR_NAME, '노래.mp3'), kind: 'audio' })
    expect(list.find((e) => e.name === '그림').dataUrl).toMatch(/^data:image\/png;base64,/)
  })

  it('파일 고르기로 넣어도 원본은 그대로 두고 복사한다(대문자 확장자 포함)', () => {
    const source = path.join(ws, '원본.MP3')
    fs.writeFileSync(source, bytes)
    expect(importImage(ws, source)).toMatchObject({ name: '원본', kind: 'audio' })
    expect(fs.existsSync(source)).toBe(true)
  })

  it('확장자가 달라도 이름이 겹치면 번호를 붙인다(문법에 확장자가 없어서)', () => {
    importImageData(ws, '노래.png', bytes)
    expect(importImageData(ws, '노래.mp3', bytes).name).toBe('노래 (1)')
    importImageData(ws, '다른.mp3', bytes)
    expect(renameImage(ws, '다른', '노래').name).toBe('노래 (2)')
  })

  it('이름을 바꿔도 확장자가 남고, 자기 이름으로 바꾸면 번호가 붙지 않는다', () => {
    importImageData(ws, '노래.mp3', bytes)
    expect(renameImage(ws, '노래', '노래').name).toBe('노래')
    renameImage(ws, '노래', '주제곡')
    expect(names()).toEqual(['주제곡.mp3'])
  })
})

describe('음악 읽기', () => {
  it('이름으로 내용을 읽고, 글자로 바꿨다가 되돌려도 같다', async () => {
    importImageData(ws, '노래.mp3', bytes)
    expect([...base64ToBytes(await readAudio(ws, '노래'))]).toEqual([...bytes])
  })

  it('없는 이름, 이미지, 폴더 밖 경로는 읽지 않는다', async () => {
    importImageData(ws, '그림.png', bytes)
    fs.writeFileSync(path.join(ws, '밖.mp3'), bytes)
    for (const name of ['없음', '그림', '../밖', path.join(ws, '밖')]) await expect(readAudio(ws, name)).rejects.toThrow('찾을 수 없습니다')
  })

  it('폰은 서버의 작업 폴더에서 이름으로만 읽는다', () => {
    expect(resolveReadArgs('audio:read', ['C:/다른곳', '노래'], ws)).toEqual([ws, '노래'])
    for (const args of [[], ['x'], ['x', ''], ['x', { a: 1 }]]) expect(resolveReadArgs('audio:read', args, ws)).toBeNull()
  })
})

it('소리는 앱이 직접 읽은 것만 허용하고, 넣을 수 있는 음악은 mp3 뿐이다', () => {
  expect(CONTENT_SECURITY_POLICY).toContain('; media-src blob:;')
  expect(['a.mp3', 'a.MP3', 'a.png'].every((n) => IMPORTABLE_IMAGE_EXT.test(n))).toBe(true)
  expect(['a.mp4', 'a.wav', 'mp3'].some((n) => IMPORTABLE_IMAGE_EXT.test(n))).toBe(false)
})
