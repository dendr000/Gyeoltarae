// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { stripLeadingNumber } from '../../src/lib/displayName.js'
import { findBrokenLinks, scanBrokenLinks } from '../../src/lib/brokenLinks.js'

function indexOf(paths) {
  const index = {}
  const add = (key, doc) => {
    if (!Object.hasOwn(index, key)) index[key] = []
    if (!index[key].some((d) => d.path === doc.path)) index[key].push(doc)
  }
  for (const path of paths) {
    const name = path.split('/').pop().replace(/\.md$/, '')
    const doc = { path, name }
    add(name, doc)
    const s = stripLeadingNumber(name)
    if (s !== name) add(s, doc)
  }
  return index
}
const idx = indexOf(['/w/01 파랑.md', '/w/초록.md', '/w/가/동명.md', '/w/나/동명.md'])

describe('findBrokenLinks', () => {
  it('없는 문서 링크를 줄 번호와 위치와 함께 찾는다', () => {
    const r = findBrokenLinks('첫 줄\n둘째 [[없는문서]] 끝', idx)
    expect(r).toEqual([{ kind: 'missing', target: '없는문서', line: 2, offset: 7 }])
  })

  it('있는 문서 링크(번호 뗀 이름, 번호 든 이름, 폴더 구분)는 깨진 게 아니다', () => {
    expect(findBrokenLinks('[[파랑]] [[01 파랑]] [[초록|표시]] [[동명(가)]]', idx)).toEqual([])
  })

  it('이름이 같은 문서가 여럿이면 애매한 링크로 따로 알린다', () => {
    const r = findBrokenLinks('[[동명]]', idx)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'ambiguous', target: '동명', count: 2 })
  })

  it('#제목 은 문서 이름 부분만 확인하고, 같은 문서 안 #제목은 확인하지 않는다', () => {
    expect(findBrokenLinks('[[파랑#능력]] [[#아무거나]]', idx)).toEqual([])
    expect(findBrokenLinks('[[없음#능력]]', idx)[0]).toMatchObject({ kind: 'missing', target: '없음' })
  })

  it('분류·자료·틀·별칭·파일 같은 다른 공간 링크는 확인하지 않는다', () => {
    expect(findBrokenLinks('[[분류:없음]] [[자료:없음/x]] [[틀:없음]] [[별칭:없음]] [[파일:없음.png]]', idx)).toEqual([])
  })

  it('그림 링크의 link= 대상이 없는 문서면 알린다', () => {
    const r = findBrokenLinks('[[파일:사진.png|300px|link=없는문서]]', idx)
    expect(r).toEqual([expect.objectContaining({ kind: 'missing', target: '없는문서' })])
    expect(findBrokenLinks('[[파일:사진.png|link=파랑]]', idx)).toEqual([])
  })

  it('코드블록과 글 속 코드 안의 링크는 확인하지 않는다', () => {
    const text = '```\n[[없음1]]\n```\n`[[없음2]]` {{{[[없음3]]}}} [[없음4]]'
    const r = findBrokenLinks(text, idx)
    expect(r.map((x) => x.target)).toEqual(['없음4'])
    expect(r[0].line).toBe(4)
  })

  it('한 줄에 여러 링크와 같은 링크가 여러 번이면 각각 센다', () => {
    expect(findBrokenLinks('[[가나]] [[가나]] [[다라]]', idx)).toHaveLength(3)
  })

  it('빈 글·링크 없는 글·글이 아닌 값은 빈 목록이다', () => {
    expect(findBrokenLinks('', idx)).toEqual([])
    expect(findBrokenLinks('링크 없음', idx)).toEqual([])
    expect(findBrokenLinks(undefined, idx)).toEqual([])
  })

  it('offset 은 글 전체 기준이라 그 자리가 링크의 시작이다', () => {
    const text = 'abc\n가 [[없음]]'
    const [r] = findBrokenLinks(text, idx)
    expect(text.slice(r.offset, r.offset + 6)).toBe('[[없음]]')
  })

  it('CRLF 글도 줄 번호와 위치가 맞다', () => {
    const text = '가\r\n[[없음]]'
    const [r] = findBrokenLinks(text, idx)
    expect(r.line).toBe(2)
    expect(text.slice(r.offset, r.offset + 6)).toBe('[[없음]]')
  })
})

describe('scanBrokenLinks', () => {
  const docs = [
    { path: '/w/b.md', name: 'b', content: '[[없음]]' },
    { path: '/w/a.md', name: 'a', content: '정상 [[초록]]' },
    { path: '/w/c.md', name: 'c', content: '[[동명]] [[없음]]' },
  ]

  it('깨진 링크가 있는 문서만, 문서 경로 순으로 묶어 돌려준다', () => {
    const r = scanBrokenLinks(docs, idx)
    expect(r.groups.map((g) => g.path)).toEqual(['/w/b.md', '/w/c.md'])
    expect(r.groups[1].issues.map((i) => i.kind)).toEqual(['ambiguous', 'missing'])
  })

  it('총합을 센다', () => {
    const r = scanBrokenLinks(docs, idx)
    expect(r).toMatchObject({ docCount: 3, missing: 2, ambiguous: 1 })
  })

  it('511개 문서(각 수십 KB)를 몇 초 안에 훑는다(제곱으로 느려지는 실수를 잡는 용도)', () => {
    const big = Array.from({ length: 511 }, (_, i) => ({
      path: `/w/d${i}.md`,
      name: `d${i}`,
      content: Array.from({ length: 200 }, (_, j) => `줄 ${j} 설명 글 [[초록]] 그리고 [[파랑|표시]] 또 긴 글자 `.repeat(2)).join('\n'),
    }))
    const t = Date.now()
    const r = scanBrokenLinks(big, idx)
    expect(Date.now() - t).toBeLessThan(3000)
    expect(r.groups).toHaveLength(0)
  })
})
