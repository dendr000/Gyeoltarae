// Copyright (c) dendr000. MIT License.
import { describe, expect, it } from 'vitest'
import { isInYamlFenceAt, yamlBackspaceEdit, yamlEnterEdit } from '../../src/lib/yamlEdit.js'
import { indentLinesEdit } from '../../src/lib/lineIndent.js'

// ^ 가 커서 자리. 글에서 ^ 를 빼고 위치를 돌려준다.
const at = (doc) => ({ text: doc.replace('^', ''), pos: doc.indexOf('^') })
const wrap = (body, lang = 'yml') => `\`\`\`${lang}\n${body}\n\`\`\``
const apply = (text, edit) => text.slice(0, edit.from) + (edit.insert ?? '') + text.slice(edit.to)

describe('yml 코드블록 판정', () => {
  it('yml·yaml 블록 안 줄만 true, 여닫는 줄·다른 언어·블록 밖은 false', () => {
    const { text, pos } = at(wrap('a:^'))
    expect(isInYamlFenceAt(text, pos)).toBe(true)
    expect(isInYamlFenceAt(at(wrap('a:^', 'YAML')).text, at(wrap('a:^', 'YAML')).pos)).toBe(true)
    expect(isInYamlFenceAt(at(wrap('a:^', 'sql')).text, at(wrap('a:^', 'sql')).pos)).toBe(false)
    expect(isInYamlFenceAt('a:', 2)).toBe(false)
    expect(isInYamlFenceAt('```yml\na:\n```', 3)).toBe(false)
    const doc = '```yml\na:\n```'
    expect(isInYamlFenceAt(doc, doc.length)).toBe(false)
  })
})

describe('Tab 들여쓰기 2칸', () => {
  it('여러 줄 선택 Tab 은 2칸, Shift+Tab 은 2칸 내어쓰기(4칸 있으면 2칸만)', () => {
    const v = 'a:\n  b: 1\n  c: 2'
    const e = indentLinesEdit(v, 0, v.length, false, 2)
    expect(e.insert).toBe('  a:\n    b: 1\n    c: 2')
    const o = indentLinesEdit('    a: 1', 4, 4, true, 2)
    expect(o.insert).toBe('  a: 1')
  })
})

describe('Enter', () => {
  it('key: 줄 끝에서 2칸 더 들여쓴다(윗줄 들여쓰기 유지)', () => {
    const { text, pos } = at(wrap('  svc:^'))
    expect(apply(text, yamlEnterEdit(text, pos, pos))).toBe(wrap('  svc:\n    ') .replace(/\n```$/, '\n```'))
  })

  it('- 항목 줄은 다음 줄도 - 로 이어지고, 빈 - 줄에서는 목록이 끝난다', () => {
    const a = at(wrap('list:\n  - one^'))
    expect(apply(a.text, yamlEnterEdit(a.text, a.pos, a.pos))).toContain('  - one\n  - \n')
    const b = at(wrap('list:\n  - ^'))
    expect(apply(b.text, yamlEnterEdit(b.text, b.pos, b.pos))).toBe(wrap('list:\n'))
  })

  it('- key: 줄 끝에서는 항목 안쪽(+4)으로 들여쓴다', () => {
    const { text, pos } = at(wrap('- name:^'))
    expect(apply(text, yamlEnterEdit(text, pos, pos))).toContain('- name:\n    \n')
  })

  it('값이 있는 key: v 줄, 주석, yml 이 아닌 블록, 줄 중간 커서는 null', () => {
    const v = at(wrap('a: 1^'))
    expect(yamlEnterEdit(v.text, v.pos, v.pos)).toBeNull()
    const c = at(wrap('# x:^'))
    expect(yamlEnterEdit(c.text, c.pos, c.pos)).toBeNull()
    const s = at(wrap('a:^', 'sql'))
    expect(yamlEnterEdit(s.text, s.pos, s.pos)).toBeNull()
    const m = at(wrap('a:^ b'))
    expect(yamlEnterEdit(m.text, m.pos, m.pos)).toBeNull()
  })
})

describe('Backspace', () => {
  it('줄 앞 공백에서 2칸씩, 홀수 칸이면 1칸 지워 2칸 경계로 간다', () => {
    const a = at(wrap('    ^x'))
    expect(apply(a.text, yamlBackspaceEdit(a.text, a.pos, a.pos))).toBe(wrap('  x'))
    const b = at(wrap('   ^x'))
    expect(apply(b.text, yamlBackspaceEdit(b.text, b.pos, b.pos))).toBe(wrap('  x'))
  })

  it('글자 뒤, 줄 맨 앞, 선택 중, 다른 블록에서는 null', () => {
    const a = at(wrap('  x^'))
    expect(yamlBackspaceEdit(a.text, a.pos, a.pos)).toBeNull()
    const b = at(wrap('^x'))
    expect(yamlBackspaceEdit(b.text, b.pos, b.pos)).toBeNull()
    const s = at(wrap('    ^x', 'sql'))
    expect(yamlBackspaceEdit(s.text, s.pos, s.pos)).toBeNull()
  })
})
