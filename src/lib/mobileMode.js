// Copyright (c) dendr000. MIT License.

// 폰 읽기 전용 모드. PC 앱의 내장 서버(electron/mobileServer.js)가 화면 파일(index.html)에 window.__GYEOL_MOBILE__ 표시를 넣어 내려 준다.
// 이 표시가 있으면 화면은 앱 창 대신 HTTP 로 데이터를 받고(lib/httpApi.js) 읽기만 한다. 토큰은 처음 접속할 때 한 번 입력해 이 기기 브라우저에만 저장한다.
export const MOBILE_TOKEN_KEY = 'gyeoltarae-mobile-token'

// 서버가 내려 준 화면이면 true. 개발용으로 주소 뒤에 ?mobileui 를 붙이면 화면만 폰 모양으로 본다(데이터는 가짜 api — 서버 없이 배치를 확인하는 용도).
export function isMobileMode() {
  if (typeof window === 'undefined') return false
  if (window.__GYEOL_MOBILE__ === true) return true
  return typeof window.location?.search === 'string' && /[?&]mobileui(?:&|=|$)/.test(window.location.search)
}

// 데이터를 PC 서버에서 받는 모드인가(?mobileui 미리보기는 아니다).
export function usesHttpApi() {
  return typeof window !== 'undefined' && window.__GYEOL_MOBILE__ === true
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(MOBILE_TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    window.localStorage.setItem(MOBILE_TOKEN_KEY, token)
  } catch {
    // 저장소를 못 쓰면(비공개 모드 등) 이번 방문에서만 쓰인다 — 새로고침하면 다시 묻는다.
  }
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(MOBILE_TOKEN_KEY)
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다.
  }
}
