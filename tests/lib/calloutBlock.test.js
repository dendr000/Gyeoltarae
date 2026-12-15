// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { resolveCalloutType } from '../../src/lib/calloutBlock.js'
import { isInLanguageCodeFenceAt } from '../../src/lib/codeFence.js'
import { parseWikiText } from '../../src/lib/wikiParser.js'

const html = (text) => parseWikiText(text, {}).html

describe('안내 상자 종류 해석', () => {
  it('info/warning/tip 과 한글 이름을 대소문자 없이 받는다', () => {
    expect(resolveCalloutType('info')).toBe('info')
    expect(resolveCalloutType('INFO')).toBe('info')
    expect(resolveCalloutType('정보')).toBe('info')
    expect(resolveCalloutType('Warning')).toBe('warning')
    expect(resolveCalloutType('경고')).toBe('warning')
    expect(resolveCalloutType('tip')).toBe('tip')
    expect(resolveCalloutType('팁')).toBe('tip')
  })

  it('다른 언어 이름·빈 값은 null', () => {
    expect(resolveCalloutType('sql')).toBeNull()
    expect(resolveCalloutType('')).toBeNull()
    expect(resolveCalloutType(undefined)).toBeNull()
  })
})

describe('```info 안내 상자 그리기', () => {
  it('상자로 그려지고 코드블록(복사 버튼 등)이 되지 않는다', () => {
    const out = html('```info\n알아 두세요\n```')
    expect(out).toContain('wiki-callout wiki-callout-info')
    expect(out).toContain('알아 두세요')
    expect(out).not.toContain('wiki-code-wrap')
  })

  it('warning·tip 도 각자 종류 클래스와 이름표를 가진다', () => {
    const warning = html('```warning\n조심\n```')
    const tip = html('```tip\n이렇게 하세요\n```')
    expect(warning).toContain('wiki-callout-warning')
    expect(warning).toContain('>주의<')
    expect(tip).toContain('wiki-callout-tip')
    expect(tip).toContain('>팁<')
  })

  it('안에서는 본문 문법(굵게)이 동작하고, 상자 앞뒤 글도 그대로 나온다', () => {
    const out = html('앞 글\n\n```info\n**굵게** 글\n```\n\n뒤 글')
    expect(out).toMatch(/<strong>굵게<\/strong>/)
    expect(out).toContain('앞 글')
    expect(out).toContain('뒤 글')
  })

  it('닫는 줄이 없으면 문서 끝까지가 상자다', () => {
    const out = html('```tip\n끝까지')
    expect(out).toContain('wiki-callout-tip')
    expect(out).toContain('끝까지')
  })

  it('일반 코드블록(```sql)은 예전처럼 코드블록이다', () => {
    const out = html('```sql\nSELECT 1;\n```')
    expect(out).toContain('wiki-code')
    expect(out).not.toContain('wiki-callout')
  })
})

describe('편집기: 안내 상자 안은 코드 언어 블록이 아니다', () => {
  it('```info 안에서는 상용구 추천을 강제로 켜지 않는다(코드 언어 블록만 켠다)', () => {
    const text = '```info\nabc\n```'
    expect(isInLanguageCodeFenceAt(text, text.indexOf('abc'))).toBe(false)
    const sql = '```sql\nabc\n```'
    expect(isInLanguageCodeFenceAt(sql, sql.indexOf('abc'))).toBe(true)
  })
})

describe('편집기: 안내 상자 안에서 Ctrl+/ 는 아무것도 하지 않는다', () => {
  it('```info 안은 null, ```sql 안은 주석 처리', async () => {
    const { toggleCommentEdit } = await import('../../src/lib/codeComment.js')
    const info = '```info\n글\n```'
    expect(toggleCommentEdit(info, info.indexOf('글'), info.indexOf('글'))).toBeNull()
    const sql = '```sql\nSELECT 1\n```'
    expect(toggleCommentEdit(sql, sql.indexOf('SELECT'), sql.indexOf('SELECT'))).not.toBeNull()
  })
})
