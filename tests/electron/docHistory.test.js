// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { historyDirOf, listSnapshots, moveHistory, readSnapshot, snapshotNow, writeDocWithHistory } from '../../electron/docHistory.js'
import { MAX_SNAPSHOTS, MIN_INTERVAL_MS } from '../../shared/docHistory.js'

let ws
let doc
const at = (ms) => new Date(2026, 0, 1, 0, 0, 0, 0 + ms)
const MIN = MIN_INTERVAL_MS

beforeEach(() => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeoltarae-history-'))
  fs.mkdirSync(path.join(ws, '강의'))
  doc = path.join(ws, '강의', '문서.md')
})

afterEach(() => {
  fs.rmSync(ws, { recursive: true, force: true })
})

describe('writeDocWithHistory', () => {
  it('새 문서의 첫 저장은 사본이 없다(옛 글이 없으므로)', () => {
    writeDocWithHistory(ws, doc, '첫 글', at(0))
    expect(fs.readFileSync(doc, 'utf-8')).toBe('첫 글')
    expect(listSnapshots(ws, doc)).toEqual([])
  })

  it('두 번째 저장은 덮어쓰기 직전의 옛 글을 사본으로 남긴다', () => {
    writeDocWithHistory(ws, doc, '첫 글', at(0))
    writeDocWithHistory(ws, doc, '둘째 글', at(1000))
    const [snap] = listSnapshots(ws, doc)
    expect(readSnapshot(ws, doc, snap.id)).toBe('첫 글')
    expect(fs.readFileSync(doc, 'utf-8')).toBe('둘째 글')
  })

  it('5분 안의 연속 저장은 사본을 더 만들지 않고, 5분 뒤에는 만든다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    writeDocWithHistory(ws, doc, 'v3', at(2000))
    expect(listSnapshots(ws, doc)).toHaveLength(1)
    writeDocWithHistory(ws, doc, 'v4', at(1000 + MIN))
    const list = listSnapshots(ws, doc)
    expect(list).toHaveLength(2)
    expect(readSnapshot(ws, doc, list[0].id)).toBe('v3')
  })

  it('글이 그대로면 사본을 만들지 않는다', () => {
    writeDocWithHistory(ws, doc, '같은 글', at(0))
    writeDocWithHistory(ws, doc, '같은 글', at(MIN * 3))
    expect(listSnapshots(ws, doc)).toEqual([])
  })

  it('글이 절반 아래로 줄면 5분 안이어도 사본을 남긴다', () => {
    const big = '가'.repeat(500)
    writeDocWithHistory(ws, doc, big, at(0))
    writeDocWithHistory(ws, doc, `${big}나`, at(1000))
    writeDocWithHistory(ws, doc, '', at(2000))
    const list = listSnapshots(ws, doc)
    expect(list).toHaveLength(2)
    expect(readSnapshot(ws, doc, list[0].id)).toBe(`${big}나`)
  })

  it('사본은 문서마다 최대 개수만 남기고 오래된 것부터 지운다', () => {
    writeDocWithHistory(ws, doc, 'v0', at(0))
    for (let i = 1; i <= MAX_SNAPSHOTS + 5; i += 1) writeDocWithHistory(ws, doc, `v${i}`, at(i * MIN))
    const list = listSnapshots(ws, doc)
    expect(list).toHaveLength(MAX_SNAPSHOTS)
    expect(readSnapshot(ws, doc, list.at(-1).id)).not.toBe('v0')
  })

  it('작업 폴더 밖의 문서는 이력 없이 저장만 한다', () => {
    const outside = path.join(os.tmpdir(), `gyeoltarae-out-${process.pid}.md`)
    try {
      writeDocWithHistory(ws, outside, 'a', at(0))
      writeDocWithHistory(ws, outside, 'b', at(MIN * 2))
      expect(fs.readFileSync(outside, 'utf-8')).toBe('b')
      expect(fs.existsSync(path.join(ws, '.wikidesk-history'))).toBe(false)
    } finally {
      fs.rmSync(outside, { force: true })
    }
  })

  it('작업 폴더를 모르면(null) 저장만 한다', () => {
    writeDocWithHistory(null, doc, 'x', at(0))
    expect(fs.readFileSync(doc, 'utf-8')).toBe('x')
  })
})

describe('snapshotNow', () => {
  it('지금 디스크의 글을 간격과 상관없이 사본으로 남긴다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    const id = snapshotNow(ws, doc, at(2000))
    expect(readSnapshot(ws, doc, id)).toBe('v2')
  })

  it('가장 최근 사본과 같은 글이면 새로 만들지 않는다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    snapshotNow(ws, doc, at(2000))
    snapshotNow(ws, doc, at(3000))
    expect(listSnapshots(ws, doc)).toHaveLength(2)
  })

  it('없는 문서나 빈 문서는 null', () => {
    expect(snapshotNow(ws, doc)).toBeNull()
    fs.writeFileSync(doc, '')
    expect(snapshotNow(ws, doc)).toBeNull()
  })
})

describe('readSnapshot 입력 검사', () => {
  it('이름 형식이 틀리면 읽지 않는다(경로 탈출 포함)', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    // 이력 폴더에서 세 단계 위(작업 폴더)로 올라가 실제 문서를 가리키는 이름도 막아야 한다
    expect(readSnapshot(ws, doc, '../../../강의/문서.md')).toBeNull()
    expect(fs.existsSync(path.join(ws, '강의', '문서.md'))).toBe(true)
    expect(readSnapshot(ws, doc, 'abc.md')).toBeNull()
    expect(readSnapshot(ws, doc, '20260101-000000-000.md')).toBeNull()
    expect(readSnapshot(ws, doc, undefined)).toBeNull()
  })
})

describe('moveHistory', () => {
  it('문서 이름을 바꾸면 이력이 따라간다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    const renamed = path.join(ws, '강의', '새이름.md')
    fs.renameSync(doc, renamed)
    expect(moveHistory(ws, doc, renamed)).toBe(true)
    expect(listSnapshots(ws, doc)).toEqual([])
    expect(readSnapshot(ws, renamed, listSnapshots(ws, renamed)[0].id)).toBe('v1')
  })

  it('폴더를 옮기면 안의 문서 이력도 같이 간다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    const dest = path.join(ws, '보관')
    fs.renameSync(path.join(ws, '강의'), dest)
    expect(moveHistory(ws, path.join(ws, '강의'), dest)).toBe(true)
    expect(listSnapshots(ws, path.join(dest, '문서.md'))).toHaveLength(1)
  })

  it('이력이 없으면 아무것도 하지 않는다', () => {
    expect(moveHistory(ws, doc, path.join(ws, 'x.md'))).toBe(false)
  })

  // 지운 문서 "다른" 의 기록만 남아 있는 상태에서 다른 문서의 이름을 "다른" 으로 바꾼다.
  function leaveOrphan(other) {
    writeDocWithHistory(ws, other, 'o1', at(0))
    writeDocWithHistory(ws, other, 'o2', at(1000))
    fs.rmSync(other)
  }
  const savedTexts = () =>
    fs
      .readdirSync(path.join(ws, '.wikidesk-history'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf-8'))
      .sort()

  it('지운 문서와 같은 이름으로 바꾸면 내 기록이 따라오고, 지운 문서의 기록은 보이지 않게 따로 보관한다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    const other = path.join(ws, '강의', '다른.md')
    leaveOrphan(other)
    fs.renameSync(doc, other)
    expect(moveHistory(ws, doc, other)).toBe(true)
    expect(listSnapshots(ws, other).map(({ id }) => readSnapshot(ws, other, id))).toEqual(['v1'])
    expect(savedTexts()).toEqual(['o1', 'v1'])
  })

  it('바꾸는 문서에 기록이 없어도 지운 문서의 기록이 보이지 않는다', () => {
    const other = path.join(ws, '강의', '다른.md')
    leaveOrphan(other)
    fs.writeFileSync(other, '이름을 바꾼 문서')
    moveHistory(ws, doc, other)
    expect(listSnapshots(ws, other)).toEqual([])
    expect(savedTexts()).toEqual(['o1'])
  })

  it('지운 폴더와 같은 이름으로 폴더를 바꿔도 같다', () => {
    writeDocWithHistory(ws, doc, 'v1', at(0))
    writeDocWithHistory(ws, doc, 'v2', at(1000))
    const dest = path.join(ws, '보관')
    fs.mkdirSync(dest)
    leaveOrphan(path.join(dest, '문서.md'))
    fs.rmdirSync(dest)
    fs.renameSync(path.join(ws, '강의'), dest)
    expect(moveHistory(ws, path.join(ws, '강의'), dest)).toBe(true)
    const moved = path.join(dest, '문서.md')
    expect(listSnapshots(ws, moved).map(({ id }) => readSnapshot(ws, moved, id))).toEqual(['v1'])
    expect(savedTexts()).toEqual(['o1', 'v1'])
  })

  it('대소문자만 바꾸면 기록이 그대로 이어진다', () => {
    const lower = path.join(ws, '강의', 'abc.md')
    const upper = path.join(ws, '강의', 'ABC.md')
    writeDocWithHistory(ws, lower, 'v1', at(0))
    writeDocWithHistory(ws, lower, 'v2', at(1000))
    fs.renameSync(lower, upper)
    expect(moveHistory(ws, lower, upper)).toBe(true)
    expect(listSnapshots(ws, upper)).toHaveLength(1)
    expect(fs.readdirSync(path.join(ws, '.wikidesk-history', '강의'))).toEqual(['ABC.md'])
  })
})

describe('historyDirOf', () => {
  it('이력 폴더는 작업 폴더의 .wikidesk-history 아래에 문서 경로를 따라 만든다', () => {
    expect(historyDirOf(ws, doc)).toBe(path.join(ws, '.wikidesk-history', '강의', '문서.md'))
    expect(historyDirOf(ws, path.join(os.tmpdir(), 'x.md'))).toBeNull()
  })
})
