// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { stripLeadingNumber } from '../../src/lib/displayName.js'
import { rewriteDocLinks, simulateDocIndex } from '../../src/lib/docLinkRewrite.js'

// 시험용 색인: docIndex 규칙(이름과 번호를 뗀 이름 둘 다 키)과 같게 만든다.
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

function run(content, paths, moveList) {
  const oldIndex = indexOf(paths)
  const moves = new Map(moveList)
  const newIndex = simulateDocIndex(oldIndex, moves)
  return rewriteDocLinks(content, { oldIndex, newIndex, moves })
}

const A = '/w/인물/01 파랑.md'
const B = '/w/인물/02 초록.md'
const C = '/w/설정/메모.md'
const rename = (from, to) => [[from, to]]

describe('이름 바꾸기: 링크 모양별', () => {
  const paths = [A, B, C]

  it('[[이름]] 을 새 이름으로 바꾼다(번호를 뗀 이름은 뗀 이름으로)', () => {
    const r = run('보라 [[파랑]] 참조', paths, rename(A, '/w/인물/01 빨강.md'))
    expect(r.content).toBe('보라 [[빨강]] 참조')
    expect(r.count).toBe(1)
  })

  it('번호가 든 이름으로 쓴 링크는 번호가 든 새 이름으로 바꾼다', () => {
    expect(run('[[01 파랑]]', paths, rename(A, '/w/인물/01 빨강.md')).content).toBe('[[01 빨강]]')
  })

  it('표시 글자(|)는 그대로 두고 대상만 바꾼다', () => {
    expect(run('[[파랑|푸른 사람]]', paths, rename(A, '/w/인물/01 빨강.md')).content).toBe('[[빨강|푸른 사람]]')
  })

  it('#제목 은 그대로 두고 문서 이름만 바꾼다', () => {
    expect(run('[[파랑#능력]]', paths, rename(A, '/w/인물/01 빨강.md')).content).toBe('[[빨강#능력]]')
  })

  it('같은 문서 안 #제목 링크와 다른 문서 링크는 건드리지 않는다', () => {
    const text = '[[#능력]] [[메모]] [[초록]]'
    const r = run(text, paths, rename(A, '/w/인물/01 빨강.md'))
    expect(r.content).toBe(text)
    expect(r.count).toBe(0)
  })

  it('앞뒤 공백은 유지한다', () => {
    expect(run('[[ 파랑 ]]', paths, rename(A, '/w/인물/01 빨강.md')).content).toBe('[[ 빨강 ]]')
  })

  it('한 줄의 여러 링크와 여러 줄을 모두 바꾸고 개수를 센다', () => {
    const r = run('[[파랑]], [[01 파랑]]\n끝 [[파랑|가]]', paths, rename(A, '/w/인물/01 빨강.md'))
    expect(r.content).toBe('[[빨강]], [[01 빨강]]\n끝 [[빨강|가]]')
    expect(r.count).toBe(3)
  })

  it('번호가 없는 문서도 바꾼다', () => {
    expect(run('[[메모]]', paths, rename(C, '/w/설정/노트.md')).content).toBe('[[노트]]')
  })

  it('번호를 새로 붙이거나 떼면 새 이름으로 풀리는 모양을 쓴다', () => {
    expect(run('[[메모]]', paths, rename(C, '/w/설정/03 메모.md')).content).toBe('[[메모]]')
    const r = run('[[01 파랑]]', paths, rename(A, '/w/인물/파랑.md'))
    expect(r.content).toBe('[[파랑]]')
  })
})

describe('건드리지 않는 것', () => {
  const paths = [A, B, C]
  const mv = rename(A, '/w/인물/01 빨강.md')

  it('코드블록 안의 링크는 예시일 수 있어 그대로 둔다', () => {
    const text = '```\n[[파랑]]\n```\n[[파랑]]'
    const r = run(text, paths, mv)
    expect(r.content).toBe('```\n[[파랑]]\n```\n[[빨강]]')
    expect(r.count).toBe(1)
  })

  it('글 속 코드(백틱, {{{ }}}) 안의 링크도 그대로 둔다', () => {
    const text = '`[[파랑]]` {{{[[파랑]]}}} [[파랑]]'
    expect(run(text, paths, mv).content).toBe('`[[파랑]]` {{{[[파랑]]}}} [[빨강]]')
  })

  it('분류·자료·틀 같은 다른 공간 링크는 그대로 둔다', () => {
    const text = '[[분류:파랑]] [[자료:인물/파랑]] [[틀:파랑]]'
    expect(run(text, paths, mv).content).toBe(text)
  })

  it('없는 문서 링크는 그대로 둔다', () => {
    expect(run('[[없는문서]]', paths, mv).content).toBe('[[없는문서]]')
  })

  it('이름이 같은 문서가 둘이라 애매한 링크는 그대로 둔다', () => {
    const twin = ['/w/가/동명.md', '/w/나/동명.md']
    const text = '[[동명]]'
    const r = run(text, twin, rename('/w/가/동명.md', '/w/가/다른.md'))
    expect(r.content).toBe(text)
    expect(r.count).toBe(0)
  })

  it('옮기는 문서가 없으면(moves 비어 있음) 글을 그대로 돌려준다', () => {
    const text = '[[파랑]]'
    expect(rewriteDocLinks(text, { oldIndex: indexOf(paths), newIndex: indexOf(paths), moves: new Map() }).content).toBe(text)
    expect(rewriteDocLinks('', { oldIndex: {}, newIndex: {}, moves: new Map(rename(A, B)) }).content).toBe('')
    expect(rewriteDocLinks(undefined, { oldIndex: {}, newIndex: {}, moves: new Map(rename(A, B)) }).content).toBeUndefined()
  })

  it('CRLF 줄바꿈 글도 줄바꿈을 유지하며 바꾼다', () => {
    expect(run('가 [[파랑]]\r\n나 [[파랑]]\r\n', paths, mv).content).toBe('가 [[빨강]]\r\n나 [[빨강]]\r\n')
  })
})

describe('이름이 겹치게 되는 경우', () => {
  it('새 이름이 다른 문서와 같으면 (폴더) 로 구분해 쓴다', () => {
    const paths = ['/w/가/파랑.md', '/w/나/빨강.md']
    const r = run('[[파랑]]', paths, rename('/w/가/파랑.md', '/w/가/빨강.md'))
    expect(r.content).toBe('[[빨강(가)]]')
  })

  it('이미 (폴더) 로 쓴 링크는 이름만 바꾸고 폴더 꼬리는 유지한다', () => {
    const paths = ['/w/가/동명.md', '/w/나/동명.md']
    const r = run('[[동명(가)]] [[동명(나)]]', paths, rename('/w/가/동명.md', '/w/가/신규.md'))
    expect(r.content).toBe('[[신규(가)]] [[동명(나)]]')
    expect(r.count).toBe(1)
  })
})

describe('문서 옮기기와 폴더 이름 바꾸기', () => {
  it('옮겨도 이름만으로 풀리면 링크는 그대로다', () => {
    const paths = [A, C]
    const r = run('[[파랑]]', paths, rename(A, '/w/보관/01 파랑.md'))
    expect(r.content).toBe('[[파랑]]')
    expect(r.count).toBe(0)
  })

  it('(폴더) 로 쓴 링크는 옮긴 폴더 이름으로 바뀐다', () => {
    const paths = ['/w/가/동명.md', '/w/나/동명.md']
    const r = run('[[동명(가)]]', paths, rename('/w/가/동명.md', '/w/다/동명.md'))
    expect(r.content).toBe('[[동명(다)]]')
  })

  it('폴더 이름을 바꾸면 안의 문서들의 (폴더) 링크가 한꺼번에 바뀐다', () => {
    const paths = ['/w/가/동명.md', '/w/가/여럿.md', '/w/나/동명.md', '/w/나/여럿.md']
    const r = run('[[동명(가)]] [[여럿(가)]] [[동명(나)]]', paths, [
      ['/w/가/동명.md', '/w/라/동명.md'],
      ['/w/가/여럿.md', '/w/라/여럿.md'],
    ])
    expect(r.content).toBe('[[동명(라)]] [[여럿(라)]] [[동명(나)]]')
    expect(r.count).toBe(2)
  })

  it('번호가 든 폴더 이름은 같은 모양(번호 유지/뗌)으로 바꾼다', () => {
    const paths = ['/w/01 가/동명.md', '/w/나/동명.md']
    const move = rename('/w/01 가/동명.md', '/w/02 다/동명.md')
    expect(run('[[동명(01 가)]]', paths, move).content).toBe('[[동명(02 다)]]')
    expect(run('[[동명(가)]]', paths, move).content).toBe('[[동명(다)]]')
  })
})

describe('그림의 link= 대상', () => {
  const paths = [A, B]
  const mv = rename(A, '/w/인물/01 빨강.md')

  it('[[파일:그림|300px|link=문서]] 의 문서 이름도 바꾼다', () => {
    expect(run('[[파일:사진.png|300px|link=파랑]]', paths, mv).content).toBe('[[파일:사진.png|300px|link=빨강]]')
  })

  it('link= 가 없는 그림 링크는 그대로 둔다', () => {
    const text = '[[파일:파랑.png|300px]]'
    expect(run(text, paths, mv).content).toBe(text)
  })
})

describe('별칭으로 건 링크', () => {
  // 01 파랑 문서 안에 [[별칭:푸름]] 이 있는 색인
  function runWithAlias(content, moveList, paths = [A, B, C]) {
    const oldIndex = indexOf(paths)
    oldIndex['푸름'] = [...(oldIndex['푸름'] ?? []), { path: A, name: '01 파랑' }]
    const moves = new Map(moveList)
    return rewriteDocLinks(content, { oldIndex, newIndex: simulateDocIndex(oldIndex, moves), moves })
  }

  it('문서 이름을 바꿔도 그대로 통하므로 고치지 않는다', () => {
    expect(runWithAlias('[[푸름]] [[푸름#능력|표시]] [[파랑]]', rename(A, '/w/인물/01 빨강.md'))).toEqual({
      content: '[[푸름]] [[푸름#능력|표시]] [[빨강]]',
      count: 1,
    })
  })

  it('다른 폴더로 옮기면 "별칭(폴더)" 는 폴더 이름만 바뀐다', () => {
    expect(runWithAlias('[[푸름(인물)]]', rename(A, '/w/보관/01 파랑.md')).content).toBe('[[푸름(보관)]]')
  })

  it('다른 문서의 새 이름이 그 별칭과 같아지면 어느 문서인지 알 수 있게 고친다', () => {
    const moved = rename(A, '/w/인물/01 빨강.md').concat(rename(C, '/w/설정/푸름.md'))
    expect(runWithAlias('[[푸름]]', moved).content).toBe('[[빨강]]')
  })
})

describe('simulateDocIndex', () => {
  it('이동한 문서의 경로·이름이 바뀌고 옛 이름 키는 사라진다', () => {
    const old = indexOf([A, B])
    const next = simulateDocIndex(old, new Map(rename(A, '/w/인물/01 빨강.md')))
    expect(next['01 빨강']?.[0].path).toBe('/w/인물/01 빨강.md')
    expect(next['빨강']?.[0].path).toBe('/w/인물/01 빨강.md')
    expect(next['파랑']).toBeUndefined()
    expect(next['02 초록']).toBeDefined()
  })
})
