// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { formatScaffoldLines, parseScaffoldInput } from '../../src/lib/folderScaffold.js'

describe('parseScaffoldInput', () => {
  it('한 줄에 하나씩 순서대로, 양옆 공백과 빈 줄은 버린다', () => {
    expect(parseScaffoldInput('01 페르소나\n  02 유저노트  \n\n\r\n03 입력')).toEqual(['01 페르소나', '02 유저노트', '03 입력'])
  })

  it('.md 확장자는 지운다', () => {
    expect(parseScaffoldInput('01 페르소나.md\n02 유저노트.MD')).toEqual(['01 페르소나', '02 유저노트'])
  })

  it('대소문자만 다른 중복은 먼저 쓴 것만 둔다', () => {
    expect(parseScaffoldInput('Note\nnote\nNOTE.md')).toEqual(['Note'])
  })

  it('빈 값·없는 값은 빈 목록', () => {
    expect(parseScaffoldInput('')).toEqual([])
    expect(parseScaffoldInput(undefined)).toEqual([])
    expect(parseScaffoldInput(' \n .md \n')).toEqual([])
  })

  it('formatScaffoldLines 는 parseScaffoldInput 과 서로 되돌린다', () => {
    const files = ['01 페르소나', '02 유저노트']
    expect(parseScaffoldInput(formatScaffoldLines(files))).toEqual(files)
    expect(formatScaffoldLines(undefined)).toBe('')
  })
})
