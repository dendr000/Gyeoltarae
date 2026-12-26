// Copyright (c) dendr000. MIT License.
// 목록과 인용

// 들여쓰기로 목록 깊이를 정한다. 목록이 시작된 뒤로 본 들여쓰기 폭들을 쌓아 두고(buffer
// .indents), 새 항목의 들여쓰기가 마지막 폭보다 크면 한 단계 깊어지고, 같으면 같은 단계,
// 작으면 그 폭이 나올 때까지 거슬러 올라간다. 한 단계가 공백 1칸이든 2칸이든 4칸(탭)이든
// 상관없이, "앞 항목보다 더 들어갔는가"만 본다. 탭은 공백 4칸으로 센다.
export function listDepthByIndent(buffer, line) {
  const indent = line.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length
  const indents = (buffer.indents ??= [])
  while (indents.length && indents[indents.length - 1] > indent) indents.pop()
  if (!indents.length || indents[indents.length - 1] < indent) indents.push(indent)
  return indents.length
}

// 번호 목록을 여는 태그. 처음 항목의 번호가 1 이 아니면 그 번호부터 센다("3. 셋" → 3 부터, 빈 줄로 갈라진 "1. 가 / 2. 나" 의 둘째 목록은 2 부터).
function openListTag(item) {
  return item.type === 'ol' && item.start !== undefined && item.start !== 1 ? `<ol start="${item.start}">` : `<${item.type}>`
}

export function buildNestedList(items) {
  let html = ''
  const stack = []
  for (const item of items) {
    while (stack.length && stack[stack.length - 1].depth > item.depth) {
      html += `</li></${stack.pop().type}>`
    }
    const top = stack[stack.length - 1]
    if (top && top.depth === item.depth && top.type === item.type) {
      html += `</li><li>${item.html}`
    } else if (top && top.depth === item.depth) {
      html += `</li></${stack.pop().type}>${openListTag(item)}<li>${item.html}`
      stack.push({ type: item.type, depth: item.depth })
    } else {
      html += `${openListTag(item)}<li>${item.html}`
      stack.push({ type: item.type, depth: item.depth })
    }
  }
  while (stack.length) html += `</li></${stack.pop().type}>`
  return html
}

export function buildNestedQuote(items) {
  let html = ''
  let depth = 0
  for (const item of items) {
    while (depth < item.depth) {
      html += '<blockquote class="wiki-quote">'
      depth += 1
    }
    while (depth > item.depth) {
      html += '</blockquote>'
      depth -= 1
    }
    html += `<p>${item.html}</p>`
  }
  while (depth > 0) {
    html += '</blockquote>'
    depth -= 1
  }
  return html
}
