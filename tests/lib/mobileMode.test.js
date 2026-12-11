// Copyright (c) dendr000. MIT License.
import { afterEach, describe, expect, it } from 'vitest'
import { MOBILE_TOKEN_KEY, clearStoredToken, getStoredToken, isMobileMode, setStoredToken, usesHttpApi } from '../../src/lib/mobileMode.js'

// 시험 환경(node)에는 window 가 없어서 필요한 만큼만 흉내 낸다.
function fakeWindow({ flag, search = '', storage = new Map(), broken = false } = {}) {
  globalThis.window = {
    __GYEOL_MOBILE__: flag,
    location: { search },
    localStorage: {
      getItem: (k) => {
        if (broken) throw new Error('blocked')
        return storage.has(k) ? storage.get(k) : null
      },
      setItem: (k, v) => {
        if (broken) throw new Error('blocked')
        storage.set(k, v)
      },
      removeItem: (k) => {
        if (broken) throw new Error('blocked')
        storage.delete(k)
      },
    },
  }
  return storage
}

afterEach(() => {
  delete globalThis.window
})

describe('폰 모드 판별', () => {
  it('서버가 넣어 준 표시가 있으면 폰 모드이고 HTTP 로 데이터를 받는다', () => {
    fakeWindow({ flag: true })
    expect(isMobileMode()).toBe(true)
    expect(usesHttpApi()).toBe(true)
  })

  it('?mobileui 는 화면만 폰 모양이고 데이터는 HTTP 가 아니다(개발 미리보기)', () => {
    fakeWindow({ search: '?mobileui' })
    expect(isMobileMode()).toBe(true)
    expect(usesHttpApi()).toBe(false)
    fakeWindow({ search: '?a=1&mobileui' })
    expect(isMobileMode()).toBe(true)
  })

  it('표시가 없으면 폰 모드가 아니다(비슷한 주소 글자도)', () => {
    fakeWindow({})
    expect(isMobileMode()).toBe(false)
    fakeWindow({ search: '?mobileuix' })
    expect(isMobileMode()).toBe(false)
    fakeWindow({ flag: 'true' })
    expect(isMobileMode()).toBe(false)
  })

  it('window 가 없는 환경에서는 폰 모드가 아니다', () => {
    expect(isMobileMode()).toBe(false)
    expect(usesHttpApi()).toBe(false)
  })
})

describe('토큰 저장', () => {
  it('저장하고 읽고 지운다', () => {
    const storage = fakeWindow({})
    expect(getStoredToken()).toBe('')
    setStoredToken('abc')
    expect(storage.get(MOBILE_TOKEN_KEY)).toBe('abc')
    expect(getStoredToken()).toBe('abc')
    clearStoredToken()
    expect(getStoredToken()).toBe('')
  })

  it('저장소를 못 쓰는 브라우저에서도 오류 없이 빈 값으로 동작한다', () => {
    fakeWindow({ broken: true })
    expect(() => setStoredToken('abc')).not.toThrow()
    expect(getStoredToken()).toBe('')
    expect(() => clearStoredToken()).not.toThrow()
  })
})
