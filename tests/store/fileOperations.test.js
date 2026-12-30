import { describe, expect, it } from 'vitest'
import { ROOT, findNode, freshStore, namesOf } from '../helpers/store.js'

// 웹툰/이야기 작품 폴더를 스캐폴드로 만들어 둔 상태에서 시작하는 공통 준비
async function withWork(name = '이야기') {
  const ctx = await freshStore()
  await ctx.store.getState().createFolder(`${ROOT}/웹툰`, name)
  return { ...ctx, work: `${ROOT}/웹툰/${name}` }
}

describe('작품 폴더 스캐폴드 (소설/웹툰/만화 밑에 새 폴더 만들기)', () => {
  it('주인공·등장인물·사전·기록 폴더와 시작 문서들이 자동으로 만들어진다', async () => {
    const { store } = await withWork()
    const work = findNode(store.getState().tree, '이야기')

    expect(namesOf(work, 'dir').sort()).toEqual(['01 주인공', '02 등장인물', '03 사전', '04 기록'])
    expect(namesOf(findNode(work.children, '01 주인공'), 'file')).toEqual(['01 능력', '02 아이템'])
    expect(namesOf(findNode(work.children, '03 사전'), 'file')).toEqual(['01 설정'])
    // 작품 이름과 같은 개요 문서는 만들어지지 않는다
    expect(namesOf(work, 'file')).toEqual([])
  })

  it('만들어진 모든 문서는 분류 태그 아래에 목차와 clearfix 가 들어 있다', async () => {
    const { api, work } = await withWork()
    const paths = [
      `${work}/01 주인공/01 능력.md`,
      `${work}/01 주인공/02 아이템.md`,
      `${work}/02 등장인물/00 주인공.md`,
      `${work}/02 등장인물/01 파랑.md`,
      `${work}/02 등장인물/04 빨강.md`,
      `${work}/03 사전/01 설정.md`,
    ]
    for (const p of paths) {
      const content = await api.readFile(p)
      expect(content, p).toMatch(/\[\[분류:[^\]]+\]\]\n\n\[목차\]\n\[clearfix\]\n$/)
    }
  })

  it('등장인물 폴더에 00 주인공 문서가 01~04 색 이름 문서와 함께 들어 있다', async () => {
    const { store } = await withWork()
    const characters = findNode(store.getState().tree, '02 등장인물')

    expect(namesOf(characters, 'file')).toEqual(['00 주인공', '01 파랑', '02 초록', '03 노랑', '04 빨강'])
  })

  it('만들어진 문서에는 작품 분류 태그가 자동으로 들어간다', async () => {
    const { api, work } = await withWork()
    const content = await api.readFile(`${work}/02 등장인물/00 주인공.md`)

    expect(content).toContain('[[분류:이야기]]')
    expect(content).toContain('[[분류:이야기/등장인물]]')
  })

  it('번호가 붙은 폴더의 분류 이름에는 번호가 들어가지 않는다(01 주인공 → 이야기/주인공, 03 사전 → 이야기/사전)', async () => {
    const { api, work } = await withWork()

    const ability = await api.readFile(`${work}/01 주인공/01 능력.md`)
    expect(ability).toContain('[[분류:이야기/주인공]]')
    expect(ability).not.toContain('01 주인공')
    expect(await api.readFile(`${work}/03 사전/01 설정.md`)).toContain('[[분류:이야기/사전]]')
  })

  it('00 주인공 문서에는 주인공 분류(작품명/주인공이름)도 달리고, 목차·clearfix 는 그 아래에 있다', async () => {
    const { api, work } = await withWork()
    const content = await api.readFile(`${work}/02 등장인물/00 주인공.md`)

    expect(content).toContain('[[분류:이야기/주인공]]')
    expect(content).toMatch(/\[\[분류:이야기\/주인공\]\]\n\n\[목차\]\n\[clearfix\]\n$/)
    // 01~04 색 이름 문서에는 주인공 분류가 달리지 않는다
    expect(await api.readFile(`${work}/02 등장인물/01 파랑.md`)).not.toContain('이야기/주인공')
  })

  it('소설/웹툰/만화가 아닌 곳에서 만든 폴더는 빈 폴더 그대로다', async () => {
    const { store } = await freshStore()
    await store.getState().createFolder(ROOT, '그냥 폴더')

    expect(findNode(store.getState().tree, '그냥 폴더').children).toEqual([])
  })
})

describe('주인공 폴더 이름 변경 → 등장인물/00 주인공 문서 따라가기', () => {
  it('주인공 폴더를 유성호로 바꾸면 00 주인공 문서가 00 유성호가 된다', async () => {
    const { store, work } = await withWork()

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')

    const tree = store.getState().tree
    const characters = findNode(tree, '02 등장인물')
    expect(namesOf(characters, 'file')).toEqual(['00 유성호', '01 파랑', '02 초록', '03 노랑', '04 빨강'])
    // 폴더 자체도 바뀌었고 안의 문서는 그대로
    expect(namesOf(findNode(tree, '유성호'), 'file')).toEqual(['01 능력', '02 아이템'])
  })

  it('주인공 폴더 이름을 바꾸면 00 문서의 주인공 분류도 새 이름으로 바뀐다(그 폴더 안 문서와 같은 분류)', async () => {
    const { store, api, work } = await withWork()

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')

    const doc = await api.readFile(`${work}/02 등장인물/00 유성호.md`)
    expect(doc).toContain('[[분류:이야기/유성호]]')
    expect(doc).not.toContain('[[분류:이야기/주인공]]')
    expect(doc).toContain('[[분류:이야기/등장인물]]')
    expect(await api.readFile(`${work}/유성호/01 능력.md`)).toContain('[[분류:이야기/유성호]]')

    await store.getState().renameFile(`${work}/유성호`, '민준', 'dir')
    expect(await api.readFile(`${work}/02 등장인물/00 민준.md`)).toContain('[[분류:이야기/민준]]')
  })

  it('00 문서 파일 이름을 직접 바꿔도 그 문서의 주인공 분류가 따라간다', async () => {
    const { store, api, work } = await withWork()

    await store.getState().renameFile(`${work}/02 등장인물/00 주인공.md`, '00 한서', 'file')

    const doc = await api.readFile(`${work}/02 등장인물/00 한서.md`)
    expect(doc).toContain('[[분류:이야기/한서]]')
    expect(doc).not.toContain('[[분류:이야기/주인공]]')
  })

  it('번호를 붙여 바꿔도(01 유성호) 00 문서는 번호 없이 따라가고 분류에도 번호가 들어가지 않는다', async () => {
    const { store, api, work } = await withWork()

    await store.getState().renameFile(`${work}/01 주인공`, '01 유성호', 'dir')

    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).toContain('00 유성호')
    const doc = await api.readFile(`${work}/02 등장인물/00 유성호.md`)
    expect(doc).toContain('[[분류:이야기/유성호]]')
    expect(doc).not.toContain('01 유성호')
  })

  it('한 번 더 바꿔도 계속 따라간다 (유성호 → 민준)', async () => {
    const { store, work } = await withWork()

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')
    await store.getState().renameFile(`${work}/유성호`, '민준', 'dir')

    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).toContain('00 민준')
    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).not.toContain('00 유성호')
  })

  it('따라 바꿀 이름의 문서가 이미 있으면 그 문서를 덮지 않고 알리며, 폴더 이름 바꾸기는 끝까지 한다', async () => {
    const { store, api, work } = await withWork()
    const mine = await api.createFile(`${work}/02 등장인물`, '00 유성호')
    await api.writeFile(mine, '먼저 쓴 글')
    await store.getState().refreshTree()

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')

    expect(await api.readFile(mine)).toBe('먼저 쓴 글')
    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).toContain('00 주인공')
    expect(store.getState().notice).toContain('00 주인공')
    expect(store.getState().docIndex['유성호']).toBeDefined()
    expect(namesOf(findNode(store.getState().tree, '유성호'), 'file')).toEqual(['01 능력', '02 아이템'])
  })

  it('작품 폴더(소설/웹툰/만화 밑)가 아닌 곳에서는 구조가 비슷해도 문서 이름을 건드리지 않는다', async () => {
    const { store } = await freshStore()
    const s = store.getState()
    await s.createFolder(ROOT, '그냥')
    await s.createFolder(`${ROOT}/그냥`, 'A')
    await s.createFolder(`${ROOT}/그냥`, '등장인물')
    await s.createDoc(`${ROOT}/그냥/등장인물`, '00 A')

    await s.renameFile(`${ROOT}/그냥/A`, 'B', 'dir')

    expect(namesOf(findNode(store.getState().tree, '등장인물'), 'file')).toEqual(['00 A'])
  })

  it('주인공이 아닌 폴더 이름을 바꿔도 00 주인공 문서는 그대로다', async () => {
    const { store, work } = await withWork()

    await store.getState().renameFile(`${work}/03 사전`, '용어집', 'dir')

    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).toContain('00 주인공')
  })

  it('00 주인공 문서를 이미 지웠거나 이름을 바꿔 뒀으면 오류 없이 넘어가고 아무것도 새로 만들지 않는다', async () => {
    const { store, work } = await withWork()
    await store.getState().deleteFile(`${work}/02 등장인물/00 주인공.md`)

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')

    expect(namesOf(findNode(store.getState().tree, '02 등장인물'), 'file')).toEqual(['01 파랑', '02 초록', '03 노랑', '04 빨강'])
  })
})

describe('폴더 이름 변경 / 이동 시 분류 태그 갱신', () => {
  it('폴더 이름을 바꾸면 안의 문서가 가진 그 폴더의 분류 태그도 새 이름으로 바뀐다', async () => {
    const { store, api, work } = await withWork()

    await store.getState().renameFile(`${work}/01 주인공`, '유성호', 'dir')

    const content = await api.readFile(`${work}/유성호/01 능력.md`)
    expect(content).toContain('[[분류:이야기/유성호]]')
    expect(content).not.toContain('[[분류:이야기/주인공]]')
  })

  it('같은 종류의 다른 작품 폴더로 옮기면 그 폴더의 분류 태그가 새 작품 기준으로 바뀐다', async () => {
    const { store, api, work } = await withWork('이야기')
    await store.getState().createFolder(`${ROOT}/웹툰`, '다른작품')

    await store.getState().moveFile(`${work}/01 주인공`, `${ROOT}/웹툰/다른작품`, 'dir')

    const content = await api.readFile(`${ROOT}/웹툰/다른작품/01 주인공/01 능력.md`)
    expect(content).toContain('[[분류:다른작품/주인공]]')
    expect(content).not.toContain('[[분류:이야기/주인공]]')
  })

  // 지금은 안 됨 — 옮겨진 폴더 자신의 분류 태그만 바뀌고, 예전 작품 전체를 가리키던 상위 태그
  // ([[분류:이야기]])는 그대로 남는다. CHANGELOG 0.64.0의 "알려진 한계"에 적어 둔 것.
  it.todo('작품 경계를 넘어 옮기면 예전 작품 전체를 가리키던 상위 분류 태그도 새 작품으로 바뀐다')
})

describe('폴더 이동', () => {
  it('폴더를 옮기면 안의 문서가 전부 새 위치로 따라가고 원래 자리에서는 사라진다', async () => {
    const { store, work } = await withWork()

    await store.getState().moveFile(`${work}/01 주인공`, `${ROOT}/소설`, 'dir')

    const tree = store.getState().tree
    const moved = findNode(findNode(tree, '소설').children, '01 주인공')
    expect(namesOf(moved, 'file')).toEqual(['01 능력', '02 아이템'])
    expect(findNode(findNode(tree, '이야기').children, '01 주인공')).toBeNull()
  })

  it('문서를 옮기면 이름은 그대로고 위치만 바뀐다', async () => {
    const { store, work } = await withWork()

    await store.getState().moveFile(`${work}/03 사전/01 설정.md`, `${ROOT}/만화`, 'file')

    expect(namesOf(findNode(store.getState().tree, '만화'), 'file')).toEqual(['01 설정'])
    expect(namesOf(findNode(store.getState().tree, '사전'), 'file')).toEqual([])
  })

  it('폴더를 자기 하위 폴더로 옮기려 하면 거부하고 트리는 그대로다', async () => {
    const { store, work } = await withWork()
    const before = JSON.stringify(store.getState().tree)

    await expect(store.getState().moveFile(work, `${work}/01 주인공`, 'dir')).rejects.toThrow('하위 폴더')

    expect(JSON.stringify(store.getState().tree)).toBe(before)
  })
})

describe('삭제', () => {
  it('폴더를 지우면 그 안의 문서를 열어 둔 탭도 같이 닫힌다', async () => {
    const { store, work } = await withWork()
    await store.getState().openFile(`${work}/01 주인공/01 능력.md`, '능력')
    expect(store.getState().tabs).toHaveLength(2) // 처음 열린 00 주인공 문서 + 능력

    await store.getState().deleteFile(`${work}/01 주인공`)

    const paths = store.getState().tabs.map((t) => t.openPath)
    expect(paths.some((p) => p.includes('/01 주인공/'))).toBe(false)
    expect(store.getState().openPath).not.toContain('/01 주인공/')
  })
})

describe('이미 있는 이름으로 바꾸기', () => {
  it('거절되고, 열린 탭과 두 문서의 글이 그대로다', async () => {
    const { state, api } = await freshStore()
    await state().createDoc(`${ROOT}/만화`, '가')
    await state().createDoc(`${ROOT}/만화`, '나')
    const [a, b] = state().tabs.map((t) => t.openPath)
    await api.writeFile(a, '가의 글')
    await api.writeFile(b, '나의 글')

    await expect(state().renameFile(a, '나', 'file')).rejects.toThrow('이미 있습니다')

    expect(state().tabs.map((t) => t.openPath)).toEqual([a, b])
    expect(await api.readFile(a)).toBe('가의 글')
    expect(await api.readFile(b)).toBe('나의 글')
  })
})

describe('새 폴더 구성의 문서별 시작 글', () => {
  it('시작 글이 적힌 문서는 그 글 그대로(빈 글이면 빈 문서), 적히지 않은 문서는 기본 분류 줄로 시작한다', async () => {
    const { store, api } = await freshStore()
    await store.getState().createFolder(ROOT, '챗')
    const base = `${ROOT}/챗`
    await api.writeFile(`${base}/.wikidesk-folder-scaffold.json`, JSON.stringify({ files: ['a', 'b', 'c'], contents: { a: '', b: '#규칙\n{{char}}\n' } }))

    await store.getState().createFolder(base, '작품')

    expect(await api.readFile(`${base}/작품/a.md`)).toBe('')
    expect(await api.readFile(`${base}/작품/b.md`)).toBe('#규칙\n{{char}}\n')
    expect(await api.readFile(`${base}/작품/c.md`)).toContain('[[분류:]]')
  })
})
