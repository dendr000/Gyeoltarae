// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deletePath } from '../../electron/deletePath.js'

let root
let file
const failingTrash = async () => {
  throw new Error('휴지통 고장')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeoltarae-delete-'))
  file = path.join(root, '글.md')
  fs.writeFileSync(file, '글')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('deletePath', () => {
  it('휴지통으로 보내지 못하면 지우지 않고 그 사실을 알린다', async () => {
    expect(await deletePath(file, { trashItem: failingTrash })).toEqual({ trashed: false })
    expect(fs.readFileSync(file, 'utf8')).toBe('글')
  })

  it('휴지통으로 보냈으면 완전 삭제를 하지 않는다', async () => {
    const trashItem = vi.fn(async () => {})
    expect(await deletePath(file, { trashItem })).toEqual({ trashed: true })
    expect(trashItem).toHaveBeenCalledWith(file)
    expect(fs.existsSync(file)).toBe(true) // 가짜 휴지통이라 옮기지 않는다: 직접 지우지 않았다는 뜻
  })

  it('완전 삭제는 따로 시킨 때만 하고, 폴더도 안까지 지운다', async () => {
    const trashItem = vi.fn()
    await deletePath(root, { permanent: true, trashItem })
    expect(fs.existsSync(root)).toBe(false)
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('이미 없는 파일은 지운 것으로 본다', async () => {
    expect(await deletePath(path.join(root, '없음.md'), { trashItem: failingTrash })).toEqual({ trashed: true })
  })

  it('메인 프로세스는 이 규칙만 쓴다(직접 rmSync 하지 않는다)', () => {
    const main = fs.readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf8')
    const start = main.indexOf("ipcMain.handle('file:delete'")
    const body = main.slice(start, main.indexOf('ipcMain.handle(', start + 10))
    expect(body).toContain('deletePath(')
    expect(body).not.toContain('rmSync')
  })
})
