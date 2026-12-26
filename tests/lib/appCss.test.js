// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { appCssParts } from '../helpers/appCss.js'

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8')

describe('화면 모양 파일', () => {
  it('src/styles 의 모든 파일을 App.css 가 한 번씩 불러온다(빠지면 그 화면의 모양이 사라진다)', () => {
    const files = readdirSync(new URL('../../src/styles/', import.meta.url)).map((name) => `./styles/${name}`)
    expect(appCssParts().sort()).toEqual(files.sort())
  })

  it('App.css 에는 불러오는 줄만 있다(규칙을 바로 적으면 순서를 알기 어렵다)', () => {
    const rest = read('App.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^@import '[^']+';$/gm, '')
    expect(rest.trim()).toBe('')
  })

  it('한 파일은 600줄을 넘지 않는다', () => {
    const long = appCssParts().filter((name) => read(name).split('\n').length > 600)
    expect(long).toEqual([])
  })
})
