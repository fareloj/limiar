import { describe, expect, it } from 'vitest'
import {
  MODEL,
  FILE_LIMIT,
  byteSize,
  chatPayload,
  draftOf,
  duration,
  emptyScenario,
  invalidPrompt,
  newPrompt,
  nextId,
  parsePayload,
  payloadOf,
  percent,
  readFiles,
  tokens,
  verdict,
  type Run,
} from '../src/lib/decision'
import { examples, exampleRun } from '../src/lib/examples'
import { decisionEndpoint } from '../src/lib/providers'

describe('Formato do Google', () => {
  it('entrega perguntas no mesmo mapa e não inclui configurações ou credenciais', () => {
    expect(MODEL).toBe('gemini-decision-2')
    expect(decisionEndpoint('go')).toBe('https://opencode.ai/inference/go/systemone/v1/systemone')
    const scenario = examples()[0]
    const p = payloadOf(scenario)
    expect(Object.keys(p)).toEqual(['model', 'input', 'questions'])
    expect(p.input).toBe(scenario.text)
    expect(Object.keys(p.questions)).toEqual(['equipe', 'urgente', 'impacto'])
    expect(p.questions.urgente).not.toHaveProperty('criteria')
    expect(p.questions.equipe.criteria).toHaveProperty('Suporte')
    expect(p.questions.impacto.criteria).toEqual(['Nenhum', 'Baixo', 'Médio', 'Alto', 'Crítico'])
  })

  it.each(examples())('preserva o contrato na edição de $name', (scenario) => {
    const body = payloadOf(scenario)
    const edited = parsePayload(JSON.stringify(body), scenario.name)
    expect(payloadOf(edited)).toEqual(body)
  })

  it('preserva tipos de mídia, remove nomes de arquivos e posiciona o texto primeiro', () => {
    const media = [
      { type: 'document', mime_type: 'application/pdf', data: 'eA==' },
      { type: 'image', mime_type: 'image/png', data: 'YWJj' },
    ]
    const payload = { ...payloadOf(examples()[0]), input: [{ type: 'text', text: 'Uma foto' }, ...media] }
    const s = parsePayload(JSON.stringify(payload), 'Mídia')
    s.files[0].name = 'nome local.pdf'
    expect(payloadOf(s)).toEqual(payload)
    s.text = ''
    expect(payloadOf(s).input).toEqual(media)
    expect(byteSize('eA==')).toBe(1)
    expect(byteSize('YWJj')).toBe(3)
  })

  it('rejeita arquivos vazios, grandes, remotos ou incompatíveis', async () => {
    await expect(readFiles([new File([], 'x.png')], [])).rejects.toThrow(/vazio/)
    await expect(
      readFiles(
        [new File([new Uint8Array(FILE_LIMIT)], 'x.png')],
        [{ type: 'image', data: 'YQ==', mime_type: 'image/png', name: 'a.png' }],
      ),
    ).rejects.toThrow(/8 MiB/)
    for (const part of [
      { type: 'image', mime_type: 'video/mp4', data: 'eA==' },
      { type: 'audio', mime_type: 'audio/wav', data: '===' },
      { type: 'image', uri: 'https://example.org' },
    ]) {
      expect(() =>
        parsePayload(JSON.stringify({ ...payloadOf(examples()[0]), input: [part] }), ''),
      ).toThrow()
    }
  })

  it('não perde campos desconhecidos silenciosamente', () => {
    const payload = payloadOf(examples()[0])
    for (const data of [
      { ...payload, state: 'extra' },
      { ...payload, model: 'outro' },
      { ...payload, questions: { a: { ...payload.questions.urgente, criteria: { yes: 'exemplo' } } } },
    ]) {
      expect(() => parsePayload(JSON.stringify(data), 'test')).toThrow()
    }
    expect(() => parsePayload('{', 'x')).toThrow(/JSON inválido/)
    expect(() => payloadOf(emptyScenario())).toThrow(/entrada/)
  })

  it('valida IDs antes de criar o objeto, inclusive ao duplicar', () => {
    const s = examples()[0]
    s.prompts[1].id = s.prompts[0].id
    expect(() => payloadOf(s)).toThrow(/já existe/)
    s.prompts[1].id = 'inválido '
    expect(() => payloadOf(s)).toThrow(/ID aceita/)
    s.prompts[1].id = nextId(s.prompts)
    expect(nextId(s.prompts)).toBe('pergunta_2')
    expect(payloadOf(s).questions.pergunta_1.type).toBe('noul')
  })

  it('não confunde nomes de propriedades herdadas com as respostas', () => {
    const s = examples()[0]
    s.prompts[0].id = '__proto__'
    s.prompts[0].options[0].label = 'constructor'
    const p = payloadOf(s)
    expect(Object.hasOwn(p.questions, '__proto__')).toBe(true)
    expect(payloadOf(parsePayload(JSON.stringify(p), ''))).toEqual(p)
  })

  it('verifica quantidade, conteúdo e unicidade das alternativas', () => {
    const s = examples()[0]
    const choice = s.prompts[0]
    choice.options[1].label = choice.options[0].label
    expect(invalidPrompt(choice)).toMatch(/distintos/)
    choice.options[1].label = ' Texto '
    expect(invalidPrompt(choice)).toMatch(/espaços/)
    expect(invalidPrompt(newPrompt('score'))).toMatch(/pergunta/)
    s.prompts = [draftOf('q', { type: 'score', instructions: 'Qual?', criteria: ['A', ''] })]
    expect(() => payloadOf(s)).toThrow(/níveis/)
    s.prompts = Array.from({ length: 1001 }, (_, i) =>
      draftOf('p' + i, { type: 'noul', instructions: 'Sim?' }),
    )
    expect(() => payloadOf(s)).toThrow(/1.000/)
    expect(Object.keys(payloadOf({ ...s, prompts: s.prompts.slice(0, 1000) }).questions)).toHaveLength(1000)
  })
})

describe('Leitura de respostas', () => {
  it('mantém probabilidades extremas, empate e recusa', () => {
    expect(percent(0.004)).toBe('0,4%')
    expect(percent(1)).toBe('100%')
    expect(verdict({ type: 'noul', noul: 0.004 })).toBe('Não')
    expect(verdict({ type: 'noul', noul: 0.5 })).toBe('Empate')
    expect(verdict({ type: 'noul', noul: 0.997 })).toBe('Sim')
    expect(verdict({ type: 'refusal' })).toBe('Sem decisão')
    expect(duration(999)).toBe('999 ms')
    expect(duration(1055)).toBe('1,055 s')
    const run = exampleRun(examples()[0])
    run.response.usage = { total_input_tokens: 43 }
    expect(tokens(run)).toBe(43)
  })

  it('a conversa inclui apenas decisões e perguntas anteriores, sem repetir entradas', () => {
    const s = examples()[0]
    const prompt = draftOf('pergunta', { type: 'noul', instructions: 'Deve estornar?' })
    const first = chatPayload(s, prompt, [])
    expect(first.input).toBe(s.text)
    const turn: Run = {
      payload: first,
      response: { answers: { pergunta: { type: 'noul', noul: 0.9 } } },
      durationMs: 38,
      seq: 1,
      at: 1234,
    }
    const second = chatPayload(s, { ...prompt, instructions: 'É urgente?' }, [turn])
    expect(second.input).toContain('Deve estornar?')
    expect(second.input).toContain('"noul":0.9')
    expect(String(second.input).split(s.text)).toHaveLength(2)
    expect(second.input).not.toContain('durationMs')
    expect(Object.keys(second.questions)).toEqual(['pergunta'])
  })
})
