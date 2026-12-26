// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseWikiText } from '../../src/lib/wikiParser.js'

const DIR = new URL('../../src/lib/wiki/', import.meta.url)
const parts = readdirSync(DIR)

describe('문법 변환 조각(src/lib/wiki)', () => {
  it('조각은 wikiParser.js 를 불러오지 않는다(서로 부르면 준비되기 전에 쓰일 수 있다)', () => {
    const bad = parts.filter((name) => /from '[^']*wikiParser\.js'/.test(readFileSync(new URL(name, DIR), 'utf8')))
    expect(parts.length).toBeGreaterThan(5)
    expect(bad).toEqual([])
  })

  it('한 조각은 600줄을 넘지 않는다', () => {
    expect(parts.filter((name) => readFileSync(new URL(name, DIR), 'utf8').split('\n').length > 600)).toEqual([])
  })

  it('여러 조각을 함께 쓰는 글을 변환한다(표 안의 꾸밈 상자, 자료 카드, 틀, 접히는 제목)', () => {
    const text = ['==# 제목 #==', '||{{{#!wiki style="color: red"', "'''굵게'''", '}}}||', '[[자료:기술/번개]]', '{{틀:인사|이름=가}}'].join('\n')
    const { html } = parseWikiText(text, {
      dataIndex: { '기술/번개': { path: 'x', rawText: '위력: 75' } },
      templateIndex: { 인사: { path: 'y', rawText: '안녕 @이름@' } },
    })
    expect(html).toContain('data-folded="true"')
    expect(html).toMatch(/<td[^>]*>[\s\S]*wiki-style-box[\s\S]*굵게/)
    expect(html).toContain('<th>위력</th><td>75</td>')
    expect(html).toContain('안녕 가')
  })
})
