// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { parseWikiText } from '../../src/lib/wikiParser.js'

const imageIndex = { 노래: { name: '노래', kind: 'audio' }, '"><b>': { name: '"><b>', kind: 'audio' }, 그림: { name: '그림', dataUrl: 'data:,' } }
const html = (text) => parseWikiText(text, { imageIndex }).html

describe('[[파일:음악]]', () => {
  it('재생 막대가 되고, 이미지는 그대로 그림이다', () => {
    expect(html('[[파일:노래]]')).toMatch(/class="wiki-audio" data-audio-name="노래"/)
    expect(html('[[파일:그림]]')).toMatch(/<img class="wiki-image"/)
    expect(html('[[파일:그림]]')).not.toMatch(/wiki-audio/)
  })
  it('|반복 을 적으면 반복 표시가 붙고, 다른 옵션에는 붙지 않는다', () => {
    expect(html('[[파일:노래|반복]]')).toMatch(/data-repeat="one".*wiki-audio-repeat/)
    expect(html('[[파일:노래|300px| 반복 ]]')).toMatch(/data-repeat="one"/)
    expect(html('[[파일:노래]][[파일:노래|300px]]')).not.toMatch(/repeat/)
    expect(html('|| 제목 || [[파일:노래|반복]] ||')).toMatch(/data-repeat="one"/)
  })
  it('표 칸 안에서도 된다', () => {
    expect(html('|| 제목 || [[파일:노래]] ||')).toMatch(/wiki-audio/)
  })
  it('등록하지 않은 이름은 없다고 알린다', () => {
    expect(html('[[파일:모름]]')).toMatch(/wiki-image-missing/)
  })
  it('이름에 든 기호가 화면 코드로 새지 않는다', () => {
    expect(html('[[파일:"><b>]]')).not.toMatch(/<b>/)
  })
})
