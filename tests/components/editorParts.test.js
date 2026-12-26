// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const COMPONENTS = new URL('../../src/components/', import.meta.url)
const PARTS = new URL('editor/', COMPONENTS)
const parts = readdirSync(PARTS).map((name) => ({ name, text: readFileSync(new URL(name, PARTS), 'utf8') }))
const importsOf = (text) => [...text.matchAll(/^(?:import|\}) .*from '\.\/([^']+)'/gm)].map((m) => m[1])

describe('편집창을 나눈 조각들(src/components/editor)', () => {
  it('조각은 합치는 파일(EditorPane.jsx)을 불러오지 않는다', () => {
    expect(parts.filter((p) => /from '[^']*EditorPane/.test(p.text)).map((p) => p.name)).toEqual([])
  })

  it('조각끼리 서로 물리지 않는다(순환 없음)', () => {
    const graph = new Map(parts.map((p) => [p.name, importsOf(p.text)]))
    expect([...graph.values()].flat().length).toBeGreaterThan(5)
    const visit = (name, trail) => {
      expect(trail, [...trail, name].join(' -> ')).not.toContain(name)
      for (const next of graph.get(name) ?? []) visit(next, [...trail, name])
    }
    for (const name of graph.keys()) visit(name, [])
  })

  it('한 파일이 다시 600줄을 넘게 커지지 않는다', () => {
    const all = [...parts, { name: 'EditorPane.jsx', text: readFileSync(new URL('EditorPane.jsx', COMPONENTS), 'utf8') }]
    expect(all.filter((p) => p.text.split('\n').length > 600).map((p) => p.name)).toEqual([])
  })
})
