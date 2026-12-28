// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { buildPlaylist, findPlaylistBlock, parsePlaylistHeader } from '../../src/lib/playlistBlock.js'
import { parseWikiText } from '../../src/lib/wikiParser.js'

const LIST = '{{{#!재생목록 여름 | 반복\n[[파일:가]]\n[[파일:나|반복]]\n}}}'

describe('여는 줄 읽기', () => {
  it('제목과 반복', () => {
    expect(parsePlaylistHeader('#!재생목록 여름 노래 | 반복')).toEqual({ title: '여름 노래', repeat: true })
    expect(parsePlaylistHeader('#!재생목록 여름')).toEqual({ title: '여름', repeat: false })
    expect(parsePlaylistHeader('#!재생목록')).toEqual({ title: '', repeat: false })
    expect(parsePlaylistHeader('#!재생목록 | 반복')).toEqual({ title: '', repeat: true })
  })
  it('| 없이 적은 "반복"은 제목이고, 다른 문법은 재생목록이 아니다', () => {
    expect(parsePlaylistHeader('#!재생목록 반복')).toEqual({ title: '반복', repeat: false })
    expect(parsePlaylistHeader('#!folding 제목')).toBeNull()
    expect(parsePlaylistHeader('#!재생목록표')).toBeNull()
  })
})

describe('커서가 있는 재생목록 찾기와 다시 쓰기', () => {
  it('목록 안 어디에 있어도 찾고, 그대로 쓰면 같은 글이다', () => {
    const text = `앞\n${LIST}\n뒤`
    for (const pos of [2, text.indexOf('나|'), text.indexOf('}}}') + 3]) {
      const found = findPlaylistBlock(text, pos)
      expect(text.slice(found.start, found.end)).toBe(LIST)
      expect(buildPlaylist(found)).toBe(LIST)
    }
  })
  it('목록 앞뒤에서는 찾지 않고, 목록이 여럿이면 커서가 있는 것을 찾는다', () => {
    const text = `앞\n${LIST}\n사이\n${LIST.replace('여름', '겨울')}\n뒤`
    expect(findPlaylistBlock(text, 0)).toBeNull()
    expect(findPlaylistBlock(text, text.indexOf('사이'))).toBeNull()
    expect(findPlaylistBlock(text, text.length)).toBeNull()
    expect(findPlaylistBlock(text, text.lastIndexOf('나|')).title).toBe('겨울')
  })
  it('접기 안의 목록도 찾고, 닫는 }}} 가 마지막 곡 뒤에 붙어 있어도 된다', () => {
    const text = '{{{#!folding 접기\n  {{{#!재생목록 가을\n[[파일:가]]}}} 뒷글\n}}}'
    const found = findPlaylistBlock(text, text.indexOf('가]]'))
    expect(text.slice(found.start, found.end)).toBe('{{{#!재생목록 가을\n[[파일:가]]}}}')
    expect(found.items).toEqual([{ name: '가', options: '' }])
  })
  it('코드블록 안의 예시와 닫지 않은 목록은 건드리지 않는다', () => {
    expect(findPlaylistBlock(`\`\`\`\n${LIST}\n\`\`\``, 20)).toBeNull()
    expect(findPlaylistBlock('{{{#!재생목록 가\n[[파일:가]]\n글', 18)).toBeNull()
  })
  it('음악이 아닌 줄도 잃어버리지 않는다', () => {
    const text = '{{{#!재생목록\n메모 한 줄\n[[파일:가]]\n}}}'
    expect(buildPlaylist(findPlaylistBlock(text, 5))).toBe(text)
  })
  it('제목에 문법을 깨는 글자가 있으면 뺀다', () => {
    const built = buildPlaylist({ title: '가 }}} 나 | 반복', repeat: false, items: [{ name: '곡', options: '' }] })
    expect(findPlaylistBlock(built, 0)).toMatchObject({ title: '가   나', repeat: false })
  })
})

describe('재생목록 화면', () => {
  const imageIndex = { 가: { name: '가', kind: 'audio' }, 나: { name: '나', kind: 'audio' } }
  const html = (text) => parseWikiText(text, { imageIndex }).html
  it('상자 안에 곡마다 재생 막대가 나오고 뒤의 글은 상자 밖이다', () => {
    const out = html(`${LIST}\n뒤`)
    expect(out).toMatch(/class="wiki-playlist" data-title="여름" data-repeat="all"/)
    expect(out.match(/class="wiki-audio"/g)).toHaveLength(2)
    expect(out).toMatch(/<\/div>\n<p>뒤<\/p>/)
    expect(out).not.toMatch(/재생목록 여름/)
  })
  it('반복이 없으면 표시가 없고, 등록하지 않은 곡은 없다고 알린다', () => {
    const out = html('{{{#!재생목록 가\n[[파일:모름]]\n}}}')
    expect(out).not.toMatch(/data-repeat/)
    expect(out).toMatch(/wiki-image-missing/)
  })
  it('제목의 기호가 화면 코드로 새지 않는다', () => {
    expect(html('{{{#!재생목록 "><b>\n[[파일:가]]\n}}}')).not.toMatch(/<b>/)
  })
})
