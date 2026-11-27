import { beforeEach, describe, expect, it } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

let ctx
let parent

// 목 API 의 readFile 은 없는 파일에도 빈 글을 돌려주므로, 파일이 있는지는 파일 트리로 본다.
function filePaths(nodes = ctx.state().tree, acc = []) {
  for (const n of nodes ?? []) {
    if (n.type === 'file') acc.push(n.path)
    else filePaths(n.children, acc)
  }
  return acc
}

beforeEach(async () => {
  ctx = await freshStore()
  await ctx.state().createFolder(ROOT, 'AI챗')
  parent = `${ROOT}/AI챗`
  await ctx.state().createFolder(parent, 'BABE')
  parent = `${parent}/BABE`
})

describe('폴더 새 폴더 구성 — 하위 폴더를 만들 때 문서가 자동으로 만들어진다', () => {
  it('설정한 폴더 안에 새 폴더를 만들면 그 안에 문서들이 만들어진다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['01 페르소나', '02 유저노트', '03 입력'])

    await ctx.state().createFolder(parent, '새 작품')

    for (const name of ['01 페르소나', '02 유저노트', '03 입력']) {
      expect(filePaths()).toContain(`${parent}/새 작품/${name}.md`)
    }
  })

  it('첫 문서를 연다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['01 페르소나', '02 유저노트'])
    await ctx.state().createFolder(parent, '새 작품')
    expect(ctx.state().openPath).toBe(`${parent}/새 작품/01 페르소나.md`)
  })

  it('설정이 없는 폴더는 예전처럼 빈 폴더만 만든다', async () => {
    await ctx.state().createFolder(parent, '빈 폴더')
    expect(filePaths()).not.toContain(`${parent}/빈 폴더/01 페르소나.md`)
  })

  it('더 아래 폴더로는 이어지지 않는다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['01 페르소나'])
    await ctx.state().createFolder(parent, '새 작품')
    await ctx.state().createFolder(`${parent}/새 작품`, '하위')
    expect(filePaths()).not.toContain(`${parent}/새 작품/하위/01 페르소나.md`)
  })

  it('설정을 비우면 해제된다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['01 페르소나'])
    await ctx.state().saveFolderScaffold(parent, [])
    await ctx.state().createFolder(parent, '새 작품')
    expect(filePaths()).not.toContain(`${parent}/새 작품/01 페르소나.md`)
  })
})

describe('검수에서 찾은 경우', () => {
  it('이름이 겹쳐도(대소문자만 달라도 이미 걸러짐, 금지 글자로 같아지는 경우) 문서가 모두 만들어지고 첫 문서가 열린다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['메모', '메모'])
    await ctx.state().createFolder(parent, '새 작품')
    expect(filePaths().filter((p) => p.startsWith(`${parent}/새 작품/`)).length).toBeGreaterThanOrEqual(1)
    expect(ctx.state().openPath).toBe(`${parent}/새 작품/메모.md`)
  })

  it('만드는 중에 실패해도 만들어진 폴더가 트리에 보인다', async () => {
    await ctx.state().saveFolderScaffold(parent, ['01 페르소나', '02 유저노트'])
    const original = ctx.api.createFile
    let calls = 0
    ctx.api.createFile = async (...args) => {
      calls += 1
      if (calls === 2) throw new Error('실패')
      return original.apply(ctx.api, args)
    }
    await expect(ctx.state().createFolder(parent, '반쪽 작품')).rejects.toThrow('실패')
    ctx.api.createFile = original
    expect(filePaths()).toContain(`${parent}/반쪽 작품/01 페르소나.md`)
  })
})
