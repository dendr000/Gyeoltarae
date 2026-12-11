// Copyright (c) dendr000. MIT License.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseWikiText } from '../../src/lib/wikiParser.js'

// 빈 줄로 나뉜 목록은 별도의 .wiki-list 블록이 되고, 블록 사이 간격은 CSS 가 정한다(문단 간격과 같게).
const css = readFileSync(new URL('../../src/App.css', import.meta.url), 'utf8')

describe('빈 줄로 나뉜 목록 사이 간격', () => {
  it('빈 줄이 있으면 목록 블록이 둘로 나뉜다', () => {
    const html = parseWikiText('* 가\n\n\n* 나').html ?? parseWikiText('* 가\n\n\n* 나')
    expect(String(html).match(/class="wiki-list"/g)).toHaveLength(2)
  })

  it('빈 줄 없이 이어 쓴 목록은 한 블록이다', () => {
    const html = parseWikiText('* 가\n* 나').html ?? parseWikiText('* 가\n* 나')
    expect(String(html).match(/class="wiki-list"/g)).toHaveLength(1)
  })

  it('이어진 목록 블록 사이에 문단 간격(10px)을 둔다', () => {
    const para = css.match(/\.wiki-rendered p \{\s*margin:\s*(\d+)px 0/)
    const rule = css.match(/\.wiki-list \+ \.wiki-list \{\s*margin-top:\s*(\d+)px/)
    expect(rule).not.toBeNull()
    expect(rule[1]).toBe(para[1])
  })
})
