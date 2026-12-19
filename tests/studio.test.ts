import { describe, expect, it } from 'vitest'
import {
  decodeDecisionPayload,
  draftOf,
  emptyScenario,
  invalidPrompt,
  payloadOf,
  promptIssue,
  readDecisionPayload,
  type Answer,
  type Prompt,
  type Run,
  type Scenario,
} from '../src/lib/decision'
import { Notebook } from '../src/lib/studio.svelte'
import { formatNumber, setLocale } from '../src/lib/i18n'

function largeScenario(count = 120): Scenario {
  const scenario = emptyScenario('Grande')
  scenario.text = 'Cliente relata cobrança duplicada e pede estorno.'
  scenario.prompts = Array.from({ length: count }, (_, i): Prompt => {
    if (i % 3 === 0)
      return {
        type: 'choice',
        id: 'choice_' + i,
        instructions: 'Qual equipe deve atender o caso ' + i + '?',
        options: [
          { label: 'Financeiro ' + i, description: 'Cobranças e estornos.' },
          { label: 'Suporte ' + i, description: 'Dúvidas de uso.' },
        ],
        levels: ['', '', ''],
        yes: '',
        no: '',
      }
    if (i % 3 === 1)
      return {
        type: 'score',
        id: 'score_' + i,
        instructions: 'Qual a gravidade do caso ' + i + '?',
        options: [
          { label: '', description: '' },
          { label: '', description: '' },
        ],
        levels: ['Baixo', 'Médio', 'Alto'],
        yes: '',
        no: '',
      }
    return draftOf('noul_' + i, { type: 'noul', instructions: 'O caso ' + i + ' é urgente?' })
  })
  return scenario
}

function runOf(seq: number, payload: ReturnType<typeof payloadOf>): Run {
  const answers: Record<string, Answer> = {}
  for (const [id, q] of Object.entries(payload.questions)) {
    if (q.type === 'noul') answers[id] = { type: 'noul', noul: 0.8, confidence: 0.8 }
    else if (q.type === 'choice') {
      const labels = Object.keys(q.criteria)
      answers[id] = {
        type: 'choice',
        choice: labels[0],
        probabilities: Object.fromEntries(labels.map((label, i) => [label, i ? 0 : 1])),
      }
    } else {
      answers[id] = { type: 'score', score: 1.5, probabilities: { 0: 0.1, 1: 0.4, 2: 0.5 } }
    }
  }
  return { seq, at: 1700000000000 + seq, durationMs: 100, payload, response: { answers } }
}

describe('Notebook reativo', () => {
  it('mantém o payload igual a payloadOf ao editar texto, perguntas, mídia e JSON', () => {
    const scenario = largeScenario()
    const notebook = new Notebook(scenario)
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
    expect(Object.keys(notebook.request!.questions)).toHaveLength(120)

    notebook.draft.text = 'Outra entrada compartilhada'
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
    expect(notebook.request?.input).toBe('Outra entrada compartilhada')

    notebook.draft.prompts[0].instructions = 'Pergunta alterada'
    notebook.draft.prompts[1].levels[0] = 'Mínimo'
    notebook.draft.prompts[2].yes = 'Há pedido explícito.'
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))

    notebook.draft.prompts.splice(5, 1)
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
    expect(Object.keys(notebook.request!.questions)).toHaveLength(119)

    notebook.draft.prompts[4].type = 'score'
    notebook.draft.prompts[4].levels = ['Um', 'Dois']
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
  })

  it('reativa validação de conteúdo, ID e duplicidade sem alterar as mensagens', () => {
    const notebook = new Notebook(largeScenario(30))
    expect(notebook.request).not.toBeNull()
    expect(notebook.duplicateIds.size).toBe(0)
    expect(promptIssue(notebook.draft.prompts[0])).toBe('')

    const instruction = notebook.draft.prompts[0].instructions
    notebook.draft.prompts[0].instructions = '   '
    expect(notebook.request).toBeNull()
    expect(invalidPrompt(notebook.draft.prompts[0])).toMatch(/Escreva a pergunta/)
    notebook.draft.prompts[0].instructions = instruction
    expect(notebook.request).not.toBeNull()

    const first = notebook.draft.prompts[0]
    const second = notebook.draft.prompts[1]
    second.id = first.id
    expect(notebook.duplicateIds.has(first.id)).toBe(true)
    expect(notebook.request).toBeNull()
    const instructionBackup = second.instructions
    second.instructions = ''
    expect(invalidPrompt(second, new Set([first.id]))).toMatch(/já existe/)
    expect(promptIssue(second)).toMatch(/Escreva a pergunta/)
    second.instructions = instructionBackup
    second.id = 'noul_1'
    expect(notebook.duplicateIds.size).toBe(0)
    expect(notebook.request).not.toBeNull()

    second.id = 'inválido!'
    expect(notebook.request).toBeNull()
    expect(promptIssue(second)).toBe('')
    second.id = 'noul_1'
    expect(notebook.request).not.toBeNull()
  })

  it('mantém payload idêntico ao editar texto e perguntas em cenário grande', () => {
    const scenario = largeScenario(120)
    const originalText = scenario.text
    const notebook = new Notebook(scenario)
    const before = notebook.request!
    notebook.draft.text = 'Mudou só o texto'
    const after = notebook.request!
    expect(after.input).toBe('Mudou só o texto')
    expect(after).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
    expect(after.questions.noul_2).toEqual(before.questions.noul_2)

    notebook.draft.prompts[2].instructions = 'Pergunta 2 atualizada'
    const changed = notebook.request!
    expect(changed.questions.noul_2.instructions).toBe('Pergunta 2 atualizada')
    expect(changed.questions.noul_5).toEqual(before.questions.noul_5)
    expect(changed).toEqual(payloadOf(notebook.draft, notebook.decisionModel))

    notebook.draft.text = originalText
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
  })

  it('recalcula changed e selected ao editar e voltar ao estado da execução', () => {
    const scenario = largeScenario(40)
    const originalText = scenario.text
    const originalDescription = scenario.prompts[0].options[0].description
    const notebook = new Notebook(scenario)
    const payload = payloadOf(notebook.draft, notebook.decisionModel)
    notebook.history = [runOf(1, payload)]
    expect(notebook.selected?.seq).toBe(1)
    expect(notebook.changed).toBe(false)

    notebook.draft.text = 'Texto alterado'
    expect(notebook.changed).toBe(true)
    notebook.draft.text = originalText
    expect(notebook.changed).toBe(false)

    notebook.draft.prompts[0].options[0].description = 'Descrição alterada'
    expect(notebook.changed).toBe(true)
    notebook.draft.prompts[0].options[0].description = originalDescription
    expect(notebook.changed).toBe(false)

    notebook.draft.prompts[2].yes = 'Critério novo'
    expect(notebook.changed).toBe(true)
    notebook.draft.prompts[2].yes = ''
    expect(notebook.changed).toBe(false)

    notebook.inspected = 1
    expect(notebook.selected?.seq).toBe(1)
    notebook.draft.text = 'Outro texto'
    expect(notebook.changed).toBe(true)
  })

  it('alterna para JSON, reage a edições válidas e inválidas e aplica no editor', () => {
    const notebook = new Notebook(largeScenario(40))
    const original = payloadOf(notebook.draft, notebook.decisionModel)
    notebook.openJson()
    expect(notebook.inputMode).toBe('json')
    expect(notebook.jsonEdited).toBe(false)
    expect(notebook.request).toEqual(original)

    notebook.json = JSON.stringify({ ...original, input: 'Entrada via JSON' })
    expect(notebook.jsonEdited).toBe(true)
    expect(notebook.request?.input).toBe('Entrada via JSON')

    notebook.json = JSON.stringify({
      ...original,
      input: 'Entrada via JSON',
      questions: {
        ...original.questions,
        noul_2: { type: 'noul', instructions: 'Pergunta via JSON' },
      },
    })
    expect(notebook.request?.questions.noul_2.instructions).toBe('Pergunta via JSON')

    notebook.json = '{"model":'
    expect(notebook.request).toBeNull()
    const applied = notebook.applyJson(false)
    expect(applied).toBe(false)
    expect(notebook.invalid).toBe(true)
    expect(notebook.error).toMatch(/JSON inválido/)

    const valid = JSON.stringify({
      model: notebook.decisionModel,
      input: 'Aplicado',
      questions: { unica: { type: 'noul', instructions: 'Única?' } },
    })
    notebook.json = valid
    expect(notebook.request?.input).toBe('Aplicado')
    expect(notebook.applyJson()).toBe(true)
    expect(notebook.inputMode).toBe('text')
    expect(notebook.draft.text).toBe('Aplicado')
    expect(notebook.request).toEqual(payloadOf(notebook.draft, notebook.decisionModel))
  })

  it('lê o payload JSON uma única vez com o mesmo contrato de readDecisionPayload', () => {
    const payload = payloadOf(largeScenario(25), 'gpt-6-luna-decision')
    const json = JSON.stringify(payload)
    const decoded = decodeDecisionPayload(json, 'Nome')
    expect(decoded).toEqual({ ...readDecisionPayload(json, 'Nome'), payload })
    expect(decoded.payload).toEqual(payload)
    expect(() => decodeDecisionPayload('{', 'Nome')).toThrow(/JSON inválido/)
  })
})

describe('Formatação numérica memoizada', () => {
  it('respeita opções e troca de idioma como toLocaleString', () => {
    const options: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 2 }
    expect(formatNumber(0.1234, options, 'pt-BR')).toBe((0.1234).toLocaleString('pt-BR', options))
    expect(formatNumber(0.1234, options, 'en')).toBe((0.1234).toLocaleString('en-US', options))
    expect(formatNumber(1536, undefined, 'en')).toBe((1536).toLocaleString('en-US'))
    setLocale('en')
    expect(formatNumber(1536)).toBe('1,536')
    setLocale('pt-BR')
    expect(formatNumber(1536)).toBe('1.536')
    expect(formatNumber(0.5, { style: 'percent', maximumFractionDigits: 1 }, 'pt-BR')).toBe('50%')
  })
})
