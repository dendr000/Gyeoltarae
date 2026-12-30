// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FOLDER_SCAFFOLD_FILE_NAME, readFolderScaffold, readFolderScaffoldContents, scanTree, writeFolderScaffold } from '../../electron/fileSystem.js'
import { FOLDER_SCAFFOLD_FILE } from '../../src/lib/folderScaffold.js'

let root

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeoltarae-scaffold-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('폴더 새 폴더 구성 설정 파일', () => {
  it('메인 프로세스와 렌더러가 같은 파일 이름을 쓴다', () => {
    expect(FOLDER_SCAFFOLD_FILE_NAME).toBe(FOLDER_SCAFFOLD_FILE)
  })

  it('쓴 목록을 같은 순서로 읽는다', () => {
    writeFolderScaffold(root, ['01 페르소나', '02 유저노트', '03 입력'])
    expect(readFolderScaffold(root)).toEqual(['01 페르소나', '02 유저노트', '03 입력'])
  })

  it('설정이 없거나 망가졌거나 모양이 틀리면 빈 목록', () => {
    expect(readFolderScaffold(root)).toEqual([])
    const file = path.join(root, FOLDER_SCAFFOLD_FILE_NAME)
    fs.writeFileSync(file, '{깨짐')
    expect(readFolderScaffold(root)).toEqual([])
    fs.writeFileSync(file, JSON.stringify({ files: 'abc' }))
    expect(readFolderScaffold(root)).toEqual([])
    fs.writeFileSync(file, JSON.stringify({ files: ['a', 3, ' ', null, ' b '] }))
    expect(readFolderScaffold(root)).toEqual(['a', 'b'])
  })

  it('윗 폴더 설정은 물려받지 않는다(그 폴더 자신만)', () => {
    writeFolderScaffold(root, ['a'])
    const child = path.join(root, 'child')
    fs.mkdirSync(child)
    expect(readFolderScaffold(child)).toEqual([])
  })

  it('빈 목록으로 쓰면 설정 파일이 지워진다', () => {
    writeFolderScaffold(root, ['a'])
    writeFolderScaffold(root, [])
    expect(fs.existsSync(path.join(root, FOLDER_SCAFFOLD_FILE_NAME))).toBe(false)
  })

  it('중복·빈 이름은 저장하지 않는다', () => {
    writeFolderScaffold(root, ['a', 'a', ' ', 'b'])
    expect(readFolderScaffold(root)).toEqual(['a', 'b'])
  })

  it('문서별 시작 글을 읽고, 목록을 다시 저장해도 남은 문서의 글은 지켜진다', () => {
    const file = path.join(root, FOLDER_SCAFFOLD_FILE_NAME)
    fs.writeFileSync(file, JSON.stringify({ files: ['a', 'b'], contents: { a: '', b: '글\n', c: 5 } }))
    expect(readFolderScaffoldContents(root)).toEqual({ a: '', b: '글\n' })
    writeFolderScaffold(root, ['b', 'd'])
    expect(readFolderScaffold(root)).toEqual(['b', 'd'])
    expect(readFolderScaffoldContents(root)).toEqual({ b: '글\n' })
  })

  it('시작 글이 없거나 모양이 틀리면 빈 객체', () => {
    expect(readFolderScaffoldContents(root)).toEqual({})
    fs.writeFileSync(path.join(root, FOLDER_SCAFFOLD_FILE_NAME), JSON.stringify({ files: ['a'], contents: ['x'] }))
    expect(readFolderScaffoldContents(root)).toEqual({})
  })

  it('설정 파일은 파일 트리에 보이지 않는다', () => {
    writeFolderScaffold(root, ['a'])
    expect(JSON.stringify(scanTree(root))).not.toContain('scaffold')
  })
})
