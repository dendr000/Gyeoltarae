// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { parseWikiText } from '../../src/lib/wikiParser.js'

const imageIndex = { 'a.png': { dataUrl: 'data:image/png;base64,AAAA' } }
const render = (text) => {
  const r = parseWikiText(text, { imageIndex })
  return typeof r === 'string' ? r : r.html
}

describe('목록 항목 아래의 그림', () => {
  it('그림이 항목 안에 들어가고 목록이 하나로 이어진다', () => {
    const html = render("* 가\n[[파일:a.png|200px]]\n** 하위\n* 나")
    expect(html.match(/class="wiki-list"/g)).toHaveLength(1)
    const li = html.match(/<li[^>]*>[\s\S]*?<img[\s\S]*?<\/li>/)
    expect(li).not.toBeNull()
    expect(li[0]).toContain('가')
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('하위'))
  })

  it('목록이 아닐 때는 그림이 따로 놓인다', () => {
    const html = render('문단\n[[파일:a.png]]')
    expect(html).toContain('<img')
    expect(html).not.toContain('wiki-list')
  })

  it('빈 줄 뒤의 그림은 목록 밖에 놓인다', () => {
    const html = render('* 가\n\n[[파일:a.png]]')
    expect(html.match(/class="wiki-list"/g)).toHaveLength(1)
    expect(html.indexOf('</div>')).toBeLessThan(html.indexOf('<img'))
  })
})
