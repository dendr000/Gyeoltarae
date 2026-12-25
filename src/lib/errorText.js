// Copyright (c) dendr000. MIT License.

// 메인 프로세스에서 난 오류는 Electron 이 앞에 "Error invoking remote method '채널': Error: " 를 붙여 넘긴다. 화면에는 뒤의 안내만 보여 준다.
export function errorText(err) {
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')
}
