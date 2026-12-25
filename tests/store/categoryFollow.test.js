// Copyright (c) dendr000. MIT License.
// 폴더 이름을 바꾸거나 옮기면 문서의 분류도 바뀌는데, 열린 탭에는 옛 분류가 남아 다음 저장 때 되돌아가던 문제의 재현 시험.
import { describe, expect, it } from 'vitest'
import { ROOT, freshStore } from '../helpers/store.js'

const BASE = `${ROOT}/웹툰` // 이 폴더 밑의 폴더가 작품이 되고, 그 안의 폴더 이름이 분류가 된다
const OLD = '작품/인물'
// 바꾸는 방법마다: [이름, 새 분류, 새 폴더, 실행]
const ways = [
  ['이름 바꾸기', '작품/사람', `${BASE}/작품/사람`, (s) => s.renameFile(`${BASE}/작품/인물`, '사람', 'dir')],
  ['옮기기', '다른곳/인물', `${BASE}/다른곳/인물`, (s) => s.moveFile(`${BASE}/작품/인물`, `${BASE}/다른곳`, 'dir')],
]

// 작품/인물 안에 문서 가, 나를 만들고 둘 다 탭에 연다(보고 있는 것은 나).
async function setup() {
  const ctx = await freshStore()
  await ctx.api.createFolder(BASE, '작품')
  await ctx.api.createFolder(`${BASE}/작품`, '인물')
  await ctx.api.createFolder(BASE, '다른곳')
  await ctx.state().refreshTree()
  for (const name of ['가', '나']) {
    await ctx.state().createDoc(`${BASE}/작품/인물`, name)
    ctx.state().updateText(`[[분류:${OLD}]]\n${name}의 글`)
    await ctx.state().flushActiveTabToDisk()
  }
  const textOf = (path) => {
    const s = ctx.state()
    return s.openPath === path ? s.rawText : s.tabs.find((t) => t.openPath === path)?.rawText
  }
  return { ...ctx, textOf }
}

describe.each(ways)('폴더 %s', (_name, category, dir, run) => {
  it('보고 있는 탭과 뒤쪽 탭의 글도 새 분류가 되고, 저장할 것이 생기지 않는다', async () => {
    const { state, textOf } = await setup()
    await run(state())
    expect(textOf(`${dir}/나.md`)).toBe(`[[분류:${category}]]\n나의 글`)
    expect(textOf(`${dir}/가.md`)).toBe(`[[분류:${category}]]\n가의 글`)
    expect(state().isDirty).toBe(false)
  })

  it('그 뒤에 글을 쳐서 저장해도 옛 분류로 돌아가지 않는다', async () => {
    const { state, api } = await setup()
    await run(state())
    state().updateText(`${state().rawText} 더`)
    await state().flushActiveTabToDisk()
    expect(await api.readFile(`${dir}/나.md`)).toBe(`[[분류:${category}]]\n나의 글 더`)
  })

  it('저장하지 않은 글은 남기고 분류만 바꾼다', async () => {
    const { state, api } = await setup()
    state().updateText(`[[분류:${OLD}]]\n방금 친 글`)
    await run(state())
    expect(state().rawText).toBe(`[[분류:${category}]]\n방금 친 글`)
    await state().flushActiveTabToDisk()
    expect(await api.readFile(`${dir}/나.md`)).toBe(`[[분류:${category}]]\n방금 친 글`)
  })

  it('분류를 방금 넣고 아직 저장하지 않았어도 새 분류로 바꾼다', async () => {
    const { state, api } = await setup()
    state().updateText('분류 없는 글')
    await state().flushActiveTabToDisk()
    state().updateText(`[[분류:${OLD}]]\n분류 없는 글`)
    await run(state())
    expect(state().rawText).toBe(`[[분류:${category}]]\n분류 없는 글`)
    await state().flushActiveTabToDisk()
    expect(await api.readFile(`${dir}/나.md`)).toBe(`[[분류:${category}]]\n분류 없는 글`)
  })

  it('문서 하나의 분류를 고치지 못해도 나머지는 고치고 알린다', async () => {
    const { state, api } = await setup()
    const write = api.writeFile.bind(api)
    api.writeFile = async (path, text) => {
      if (path.endsWith('/가.md')) throw new Error('잠김')
      return write(path, text)
    }
    await run(state())
    expect(await api.readFile(`${dir}/나.md`)).toContain(`[[분류:${category}]]`)
    expect(state().notice).toContain('가')
    expect(state().notice).toContain('분류')
  })
})
