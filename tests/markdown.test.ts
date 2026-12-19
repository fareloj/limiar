import { describe, expect, it } from 'vitest'
import {
  parseInline,
  parseMarkdown,
  safeLinkHref,
  type MarkdownBlock,
  type MarkdownInline,
  type MarkdownListBlock,
} from '../src/lib/markdown'

function plain(nodes: MarkdownInline[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text' || node.type === 'code') return node.text
      if (node.type === 'br') return '\n'
      return plain(node.children)
    })
    .join('')
}

function listAt(blocks: MarkdownBlock[], index: number): MarkdownListBlock {
  const block = blocks[index]
  expect(block?.type).toBe('list')
  return block as MarkdownListBlock
}

describe('parseMarkdown', () => {
  it('parses paragraphs, single line breaks, blank lines and CRLF', () => {
    const blocks = parseMarkdown('Linha um\r\nLinha dois\r\n\r\nOutro parágrafo')
    expect(blocks).toHaveLength(2)
    expect(blocks[0].type).toBe('paragraph')
    if (blocks[0].type !== 'paragraph') return
    expect(blocks[0].nodes).toEqual([
      { type: 'text', text: 'Linha um' },
      { type: 'br' },
      { type: 'text', text: 'Linha dois' },
    ])
    expect(blocks[1].type).toBe('paragraph')
    if (blocks[1].type !== 'paragraph') return
    expect(plain(blocks[1].nodes)).toBe('Outro parágrafo')
  })

  it('parses strong, em, nested emphasis, inline code and escapes', () => {
    const nodes = parseInline('**negrito** e *itálico* e ***ambos*** e `código` e \\*literal\\*')
    expect(nodes).toContainEqual({ type: 'strong', children: [{ type: 'text', text: 'negrito' }] })
    expect(nodes).toContainEqual({ type: 'em', children: [{ type: 'text', text: 'itálico' }] })
    expect(nodes).toContainEqual({
      type: 'strong',
      children: [{ type: 'em', children: [{ type: 'text', text: 'ambos' }] }],
    })
    expect(nodes).toContainEqual({ type: 'code', text: 'código' })
    expect(plain(nodes)).toContain('*literal*')
  })

  it('parses headings levels 1–6 and hr', () => {
    const blocks = parseMarkdown('# Um\n## Dois\n### Três\n#### Quatro\n##### Cinco\n###### Seis\n\n---')
    expect(
      blocks.slice(0, 6).map((block) =>
        block.type === 'heading' ? [block.level, plain(block.nodes)] : null,
      ),
    ).toEqual([
      [1, 'Um'],
      [2, 'Dois'],
      [3, 'Três'],
      [4, 'Quatro'],
      [5, 'Cinco'],
      [6, 'Seis'],
    ])
    expect(blocks[6]).toEqual({ type: 'hr' })
  })

  it('parses unordered and ordered lists with one nesting level and ordered start', () => {
    const blocks = parseMarkdown('- um\n- dois\n  - neto\n- três\n\n3. a\n4. b')
    const first = listAt(blocks, 0)
    expect(first.ordered).toBe(false)
    expect(first.items.map((item) => plain(item.nodes))).toEqual(['um', 'dois', 'três'])
    expect(first.items[1].children).toHaveLength(1)
    expect(first.items[1].children[0].ordered).toBe(false)
    expect(first.items[1].children[0].items.map((item) => plain(item.nodes))).toEqual(['neto'])
    const second = listAt(blocks, 1)
    expect(second.ordered).toBe(true)
    expect(second.start).toBe(3)
    expect(second.items.map((item) => plain(item.nodes))).toEqual(['a', 'b'])
  })

  it('parses blockquotes with inline formatting and fenced code literally', () => {
    const blocks = parseMarkdown('> citação **forte**\n> segunda\n\n```ts\nconst a = **x**\n\nlinha\n```')
    expect(blocks[0].type).toBe('blockquote')
    if (blocks[0].type !== 'blockquote') return
    expect(blocks[0].children[0].type).toBe('paragraph')
    if (blocks[0].children[0].type !== 'paragraph') return
    expect(blocks[0].children[0].nodes).toContainEqual({
      type: 'strong',
      children: [{ type: 'text', text: 'forte' }],
    })
    expect(blocks[1]).toEqual({
      type: 'codeBlock',
      lang: 'ts',
      text: 'const a = **x**\n\nlinha',
    })
  })

  it('keeps HTML literal and excludes images, tables, autolinks and strikethrough', () => {
    const blocks = parseMarkdown(
      '<script>alert(1)</script>\n\n![texto alternativo](https://example.com/a.png)\n\n| a | b |\n| - | - |\n\n<https://example.com> e ~~riscado~~',
    )
    expect(blocks.every((block) => block.type === 'paragraph')).toBe(true)
    const serialized = JSON.stringify(blocks)
    expect(serialized).not.toContain('"type":"link"')
    expect(serialized).not.toContain('"type":"image"')
    expect(serialized).not.toContain('"type":"table"')
    expect(serialized).not.toContain('"type":"del"')
    const first = blocks[0]
    if (first.type === 'paragraph') expect(plain(first.nodes)).toBe('<script>alert(1)</script>')
    const second = blocks[1]
    if (second.type === 'paragraph') expect(plain(second.nodes)).toBe('texto alternativo')
    const last = blocks[3]
    if (last.type === 'paragraph') expect(plain(last.nodes)).toBe('<https://example.com> e ~~riscado~~')
  })

  it('sanitizes links with an allowlist and renders invalid links as label text', () => {
    expect(safeLinkHref('https://example.com/a')).toBe('https://example.com/a')
    expect(safeLinkHref('http://example.com')).toBe('http://example.com')
    expect(safeLinkHref('mailto:user@example.com')).toBe('mailto:user@example.com')
    expect(safeLinkHref('#secao')).toBe('#secao')
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<b>x</b>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'blob:https://example.com/1',
      '  javascript:alert(1)',
      'relative/path',
    ]) {
      expect(safeLinkHref(bad), bad).toBeUndefined()
    }
    const nodes = parseInline(
      '[ok](https://example.com) [mail](mailto:a@b.com) [frag](#secao) [ruim](javascript:alert(1)) [dados](data:text/html,x)',
    )
    const links = nodes.filter((node) => node.type === 'link')
    expect(links.map((node) => (node.type === 'link' ? node.href : ''))).toEqual([
      'https://example.com',
      'mailto:a@b.com',
      '#secao',
    ])
    expect(plain(nodes)).toContain('ruim dados')
    expect(JSON.stringify(nodes)).not.toContain('javascript:')
    expect(JSON.stringify(nodes)).not.toContain('data:text/html')
  })

  it('handles empty input, unclosed markers and long words without losing content', () => {
    expect(parseMarkdown('')).toEqual([])
    expect(parseInline('**sem fechar')).toEqual([{ type: 'text', text: '**sem fechar' }])
    expect(parseInline('*sem fechar')).toEqual([{ type: 'text', text: '*sem fechar' }])
    expect(parseInline('[sem link](javascript:alert(1))')).toEqual([
      { type: 'text', text: 'sem link' },
    ])
    expect(plain(parseInline('palavra'.repeat(2000)))).toHaveLength(14000)
    const blocks = parseMarkdown('```\nsem fechamento')
    expect(blocks.some((block) => block.type === 'codeBlock')).toBe(false)
    expect(plain(parseInline('*'.repeat(80)))).toBe('*'.repeat(80))
  })
})
