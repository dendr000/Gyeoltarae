// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listSnapshots, readSnapshot, snapshotNow, writeDocWithHistory } from '../../electron/docHistory.js'
import { isSaveConflict } from '../../shared/saveConflict.js'

let root
let file
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeoltarae-conflict-'))
  file = path.join(root, '글.md')
  fs.writeFileSync(file, '남의 글')
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('isSaveConflict', () => {
  it.each([
    ['내가 읽은 뒤 바뀜', { disk: '남', expected: '처음', next: '나' }, true],
    ['바뀌지 않음', { disk: '처음', expected: '처음', next: '나' }, false],
    ['이미 같은 글', { disk: '나', expected: '처음', next: '나' }, false],
    ['줄바꿈 방식만 다름', { disk: 'ㄱ\r\nㄴ', expected: 'ㄱ\nㄴ', next: '나' }, false],
    ['파일이 없음', { disk: null, expected: '처음', next: '나' }, false],
    ['빈 파일(잃을 글이 없음)', { disk: '', expected: '처음', next: '나' }, false],
    ['기준 글을 모름', { disk: '남', expected: undefined, next: '나' }, false],
  ])('%s', (_name, input, expected) => {
    expect(isSaveConflict(input)).toBe(expected)
  })
})

describe('writeDocWithHistory 의 expected', () => {
  it('다르면 쓰지 않고 지금 글을 돌려준다', () => {
    expect(writeDocWithHistory(root, file, '내 글', new Date(), { expected: '처음 글' })).toEqual({ conflict: true, disk: '남의 글' })
    expect(fs.readFileSync(file, 'utf8')).toBe('남의 글')
    expect(listSnapshots(root, file)).toEqual([])
  })

  it('같으면 쓴다', () => {
    expect(writeDocWithHistory(root, file, '내 글', new Date(), { expected: '남의 글' })).toEqual({ conflict: false })
    expect(fs.readFileSync(file, 'utf8')).toBe('내 글')
  })

  it('작업 폴더를 몰라도(기록을 남기지 않는 경우) 확인한다', () => {
    expect(writeDocWithHistory(null, file, '내 글', new Date(), { expected: '처음 글' }).conflict).toBe(true)
  })
})

it('snapshotNow 는 디스크의 글 대신 넘겨준 글을 사본으로 남길 수 있다', () => {
  const id = snapshotNow(root, file, new Date(), { content: '내 글' })
  expect(readSnapshot(root, file, id)).toBe('내 글')
  expect(fs.readFileSync(file, 'utf8')).toBe('남의 글')
})
