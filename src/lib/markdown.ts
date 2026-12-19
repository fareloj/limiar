export type MarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'br' }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'link'; href: string; children: MarkdownInline[] }

export type MarkdownListItem = {
  nodes: MarkdownInline[]
  children: MarkdownListBlock[]
}

export type MarkdownListBlock = {
  type: 'list'
  ordered: boolean
  start: number
  items: MarkdownListItem[]
}

export type MarkdownBlock =
  | { type: 'paragraph'; nodes: MarkdownInline[] }
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; nodes: MarkdownInline[] }
  | MarkdownListBlock
  | { type: 'blockquote'; children: MarkdownBlock[] }
  | { type: 'codeBlock'; lang: string; text: string }
  | { type: 'hr' }

type ListMarker = { indent: number; ordered: boolean; start: number; text: string }

const MAX_DEPTH = 8
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

export function safeLinkHref(raw: string): string | undefined {
  const value = raw.trim()
  if (!value || CONTROL_CHARS.test(value) || /\s/.test(value)) return undefined
  if (value.startsWith('#')) return value.length > 1 ? value : undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:') {
      return value
    }
  } catch {
    // Relative or malformed destinations are not rendered as links.
  }
  return undefined
}

function pushText(nodes: MarkdownInline[], text: string): void {
  if (!text) return
  const last = nodes[nodes.length - 1]
  if (last?.type === 'text') last.text += text
  else nodes.push({ type: 'text', text })
}

function findClosing(text: string, start: number, open: string, close: string): number {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function findDelimiter(text: string, from: number, delim: string): number {
  let index = from
  while (index < text.length) {
    const found = text.indexOf(delim, index)
    if (found === -1) return -1
    let backslashes = 0
    for (let j = found - 1; j >= 0 && text[j] === '\\'; j--) backslashes++
    if (backslashes % 2 === 0) return found
    index = found + 1
  }
  return -1
}

function findSingleStar(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') {
      i++
      continue
    }
    if (text[i] !== '*') continue
    if (text[i - 1] === '*' || text[i + 1] === '*') continue
    return i
  }
  return -1
}

function findBacktickRun(text: string, from: number, count: number): number {
  let i = from
  while (i < text.length) {
    if (text[i] !== '`') {
      i++
      continue
    }
    let run = 1
    while (text[i + run] === '`') run++
    if (run === count) return i
    i += run
  }
  return -1
}

export function parseInline(source: string, depth = 0): MarkdownInline[] {
  const text = source.replace(/\r\n?/g, '\n')
  if (depth > MAX_DEPTH) return text ? [{ type: 'text', text }] : []
  const nodes: MarkdownInline[] = []
  let buffer = ''
  const flush = () => {
    if (buffer) {
      pushText(nodes, buffer)
      buffer = ''
    }
  }
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!>]/.test(text[i + 1])) {
      buffer += text[i + 1]
      i += 2
      continue
    }
    if (ch === '\n') {
      flush()
      nodes.push({ type: 'br' })
      i++
      continue
    }
    if (ch === '`') {
      let run = 1
      while (text[i + run] === '`') run++
      const close = findBacktickRun(text, i + run, run)
      if (close !== -1) {
        flush()
        let content = text.slice(i + run, close)
        if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && content.trim()) {
          content = content.slice(1, -1)
        }
        nodes.push({ type: 'code', text: content })
        i = close + run
      } else {
        buffer += '`'.repeat(run)
        i += run
      }
      continue
    }
    if (ch === '!' && text[i + 1] === '[') {
      const labelEnd = findClosing(text, i + 1, '[', ']')
      if (labelEnd !== -1 && text[labelEnd + 1] === '(') {
        const destEnd = findClosing(text, labelEnd + 1, '(', ')')
        if (destEnd !== -1) {
          flush()
          pushText(nodes, text.slice(i + 2, labelEnd))
          i = destEnd + 1
          continue
        }
      }
    }
    if (ch === '[') {
      const labelEnd = findClosing(text, i, '[', ']')
      if (labelEnd !== -1 && text[labelEnd + 1] === '(') {
        const destEnd = findClosing(text, labelEnd + 1, '(', ')')
        if (destEnd !== -1) {
          const label = text.slice(i + 1, labelEnd)
          const href = safeLinkHref(text.slice(labelEnd + 2, destEnd))
          flush()
          if (href) {
            nodes.push({ type: 'link', href, children: parseInline(label || href, depth + 1) })
          } else {
            pushText(nodes, label)
          }
          i = destEnd + 1
          continue
        }
      }
    }
    if (ch === '*' && text[i + 1] === '*' && text[i + 2] === '*') {
      const close = findDelimiter(text, i + 3, '***')
      if (close !== -1) {
        const content = text.slice(i + 3, close)
        if (content && !/^\s|\s$/.test(content)) {
          flush()
          nodes.push({
            type: 'strong',
            children: [{ type: 'em', children: parseInline(content, depth + 1) }],
          })
          i = close + 3
          continue
        }
      }
    }
    if (ch === '*' && text[i + 1] === '*') {
      const close = findDelimiter(text, i + 2, '**')
      if (close !== -1) {
        const content = text.slice(i + 2, close)
        if (content && !/^\s|\s$/.test(content)) {
          flush()
          nodes.push({ type: 'strong', children: parseInline(content, depth + 1) })
          i = close + 2
          continue
        }
      }
      buffer += '**'
      i += 2
      continue
    }
    if (ch === '*') {
      if (text[i + 1] && !/\s/.test(text[i + 1])) {
        const close = findSingleStar(text, i + 1)
        if (close !== -1 && close > i + 1 && !/\s/.test(text[close - 1])) {
          flush()
          nodes.push({ type: 'em', children: parseInline(text.slice(i + 1, close), depth + 1) })
          i = close + 1
          continue
        }
      }
      buffer += '*'
      i++
      continue
    }
    buffer += ch
    i++
  }
  flush()
  return nodes
}

function fenceStart(line: string): { lang: string } | null {
  const match = /^ {0,3}```(.*)$/.exec(line)
  return match ? { lang: match[1].trim() } : null
}

function headingStart(line: string): { level: 1 | 2 | 3 | 4 | 5 | 6; content: string } | null {
  const match = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line)
  if (!match) return null
  const content = match[2].trim().replace(/[ \t]+#+$/, '').trim()
  if (!content) return null
  return { level: match[1].length as 1 | 2 | 3 | 4 | 5 | 6, content }
}

function isHr(line: string): boolean {
  return /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,})$/.test(line)
}

function isBlockquote(line: string): boolean {
  return /^ {0,3}>/.test(line)
}

function listMarker(line: string): ListMarker | null {
  const match = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/.exec(line)
  if (!match) return null
  const indent = match[1].replace(/\t/g, '  ').length
  const ordered = /^\d/.test(match[2])
  return {
    indent,
    ordered,
    start: ordered ? Number.parseInt(match[2], 10) : 1,
    text: match[3],
  }
}

function isBlockStart(line: string): boolean {
  return (
    fenceStart(line) !== null ||
    headingStart(line) !== null ||
    isHr(line) ||
    isBlockquote(line) ||
    listMarker(line) !== null
  )
}

function parseList(
  lines: string[],
  start: number,
  depth: number,
): { block: MarkdownListBlock; next: number } {
  const first = listMarker(lines[start])!
  const baseIndent = first.indent
  const ordered = first.ordered
  const block: MarkdownListBlock = {
    type: 'list',
    ordered,
    start: first.start,
    items: [],
  }
  let i = start
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      let j = i + 1
      while (j < lines.length && !lines[j].trim()) j++
      const next = j < lines.length ? listMarker(lines[j]) : null
      if (next && next.ordered === ordered && next.indent >= baseIndent) {
        i = j
        continue
      }
      break
    }
    if (isHr(line) || fenceStart(line) || headingStart(line) || isBlockquote(line)) break
    const marker = listMarker(line)
    if (!marker) break
    if (marker.indent < baseIndent) break
    if (marker.indent > baseIndent) {
      if (block.items.length && depth < 1) {
        const nested = parseList(lines, i, depth + 1)
        block.items[block.items.length - 1].children.push(nested.block)
        i = nested.next
        continue
      }
      if (!block.items.length) break
    }
    if (marker.ordered !== ordered) break
    let content = marker.text
    i++
    while (i < lines.length) {
      const next = lines[i]
      if (!next.trim() || isBlockStart(next)) break
      if (!/^[ \t]+/.test(next)) break
      content += ' ' + next.trim()
      i++
    }
    block.items.push({ nodes: parseInline(content), children: [] })
  }
  return { block, next: i }
}

function parseBlocks(lines: string[], depth: number): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const fence = fenceStart(line)
    if (fence) {
      let j = i + 1
      const code: string[] = []
      let closed = false
      while (j < lines.length) {
        if (/^ {0,3}```[ \t]*$/.test(lines[j])) {
          closed = true
          break
        }
        code.push(lines[j])
        j++
      }
      if (closed) {
        blocks.push({ type: 'codeBlock', lang: fence.lang, text: code.join('\n') })
        i = j + 1
        continue
      }
      blocks.push({ type: 'paragraph', nodes: parseInline(line.trim()) })
      i++
      continue
    }
    const heading = headingStart(line)
    if (heading) {
      blocks.push({ type: 'heading', level: heading.level, nodes: parseInline(heading.content) })
      i++
      continue
    }
    if (isHr(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }
    if (isBlockquote(line)) {
      const inner: string[] = []
      let j = i
      while (j < lines.length && isBlockquote(lines[j])) {
        inner.push(lines[j].replace(/^ {0,3}> ?/, ''))
        j++
      }
      const children: MarkdownBlock[] =
        depth < MAX_DEPTH
          ? parseBlocks(inner, depth + 1)
          : [{ type: 'paragraph', nodes: parseInline(inner.join('\n')) }]
      if (children.length) blocks.push({ type: 'blockquote', children })
      i = j
      continue
    }
    if (listMarker(line)) {
      const parsed = parseList(lines, i, depth)
      blocks.push(parsed.block)
      i = parsed.next
      continue
    }
    const paragraph = [line.trim()]
    let j = i + 1
    while (j < lines.length) {
      const next = lines[j]
      if (!next.trim() || isBlockStart(next)) break
      paragraph.push(next.trim())
      j++
    }
    blocks.push({ type: 'paragraph', nodes: parseInline(paragraph.join('\n')) })
    i = j
  }
  return blocks
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  if (!source) return []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  return parseBlocks(lines, 0)
}
