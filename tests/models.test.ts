import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DECISION,
  decisionMediaError,
  decisionModels,
  type DecisionModel,
} from '../src/lib/models'
import { newPrompt, parsePayload, payloadOf, type Attachment, type Scenario } from '../src/lib/decision'
import {
  DEFAULT_EMBEDDING_MODEL,
  cosine,
  embeddingModels,
  exampleEmbedding,
  readEmbeddingDraft,
  type EmbeddingRun,
} from '../src/lib/embedding'
import {
  assistantPrompt,
  embeddingDraft,
  embeddingsOutput,
  parseAssistantReply,
} from '../src/lib/assistant'
import { gameRequest } from '../src/lib/games'

function scenario(files: Attachment[] = []): Scenario {
  const prompt = newPrompt('noul', 'urgente')
  prompt.instructions = 'É urgente?'
  return { name: 'Teste', text: 'Pedido de teste', files, prompts: [prompt] }
}

function image(mime_type: string): Attachment {
  return { name: 'imagem', type: 'image', mime_type, data: 'YQ==' }
}

function audio(): Attachment {
  return { name: 'audio', type: 'audio', mime_type: 'audio/wav', data: 'YQ==' }
}

describe('catálogo de modelos de decisão', () => {
  it('inclui os treze modelos (Go e OpenRouter) e mantém Gemini Decision 2 como padrão', () => {
    expect(Object.keys(decisionModels).sort()).toEqual(
      [
        'gemini-decision-2',
        'gemini-decision-1',
        'gpt-6-luna-decision',
        'jev-1.16',
        'jev-1.14',
        'openrouter:google/gemini-decision-2',
        'openrouter:google/gemini-decision-1',
        'openrouter:openai/gpt-6-luna-decisions',
        'openrouter:typesafe/jev-1.16',
        'openrouter:typesafe/jev-1.14',
        'openrouter:liquid/d1.3',
        'openrouter:microsoft/microsoft-decision-1.1',
        'openrouter:subquadratic/subq-snap-1.3',
      ].sort(),
    )
    expect(DEFAULT_DECISION).toBe('gemini-decision-2')
    expect(decisionModels['gemini-decision-1'].media).toEqual(['image', 'audio', 'video', 'document'])
  })

  it('valida mídia por modelo antes de chamar o provedor', () => {
    const audioFile = audio()
    expect(decisionMediaError('gemini-decision-1', [audioFile])).toBeUndefined()
    expect(decisionMediaError('gpt-6-luna-decision', [audioFile])).toMatch(/não aceita áudio/)
    expect(decisionMediaError('jev-1.16', [audioFile])).toMatch(/não aceita áudio/)
    expect(decisionMediaError('jev-1.16', [image('image/png')])).toBeUndefined()
    expect(decisionMediaError('jev-1.16', [image('image/jpeg')])).toBeUndefined()
    expect(decisionMediaError('jev-1.16', [image('image/webp')])).toMatch(/formato de imagem/)
    expect(decisionMediaError('jev-1.14', [image('image/png')])).toBeUndefined()
    expect(decisionMediaError('gpt-6-luna-decision', [image('image/webp')])).toBeUndefined()
    expect(decisionMediaError('gpt-6-luna-decision', [image('image/gif')])).toBeUndefined()
    expect(decisionMediaError('gpt-6-luna-decision', [image('image/heic')])).toMatch(
      /formato de imagem/,
    )
    expect(decisionMediaError('gpt-6-luna-decision', [image('image/bmp')])).toMatch(/formato de imagem/)
  })

  it('payloadOf e parsePayload aceitam os novos modelos e rejeitam mídia incompatível', () => {
    for (const model of Object.keys(decisionModels) as DecisionModel[]) {
      expect(payloadOf(scenario(), model).model).toBe(model)
      const parsed = parsePayload(
        JSON.stringify({ model, input: 'Texto', questions: { urgente: { type: 'noul', instructions: 'É urgente?' } } }),
        'Teste',
      )
      expect(parsed.prompts[0].id).toBe('urgente')
    }
    expect(payloadOf(scenario([image('image/png')]), 'jev-1.16').input).toHaveLength(2)
    expect(() => payloadOf(scenario([audio()]), 'jev-1.14')).toThrow(/não aceita áudio/)
    expect(() => payloadOf(scenario([image('image/webp')]), 'jev-1.16')).toThrow(/formato de imagem/)
    expect(() => payloadOf(scenario([audio()]), 'gpt-6-luna-decision')).toThrow(/não aceita áudio/)
    expect(payloadOf(scenario([image('image/gif')]), 'gpt-6-luna-decision').input).toHaveLength(2)
  })
})

describe('catálogo de embeddings', () => {
  it('lista sete modelos e dimensões válidas por modelo', () => {
    expect(Object.keys(embeddingModels).sort()).toEqual(
      [
        'gemini-embedding-2',
        'text-embedding-3-small',
        'qwen3-embedding-8b',
        'openrouter:google/gemini-embedding-2',
        'openrouter:qwen/qwen3-embedding-8b',
        'openrouter:openai/text-embedding-3-small',
        'openrouter:openai/text-embedding-3-large',
      ].sort(),
    )
    expect(DEFAULT_EMBEDDING_MODEL).toBe('gemini-embedding-2')
    expect(embeddingModels['gemini-embedding-2'].dimensions).toEqual([768, 1536, 3072])
    expect(embeddingModels['text-embedding-3-small'].dimensions).toEqual([512, 1536])
    expect(embeddingModels['qwen3-embedding-8b'].dimensions).toEqual([])
    expect(exampleEmbedding()).toMatchObject({
      model: 'gemini-embedding-2',
      dimensions: 768,
    })
  })

  it('readEmbeddingDraft valida modelo, dimensões e bytes UTF-8', () => {
    expect(
      readEmbeddingDraft({ model: 'gemini-embedding-2', query: ' a ', items: [' b '], dimensions: 768 }),
    ).toEqual({ model: 'gemini-embedding-2', query: 'a', items: ['b'], dimensions: 768 })
    expect(
      readEmbeddingDraft({ model: 'text-embedding-3-small', query: 'a', items: ['b'], dimensions: 512 }),
    ).toMatchObject({ model: 'text-embedding-3-small', dimensions: 512 })
    expect(
      readEmbeddingDraft({ model: 'qwen3-embedding-8b', query: 'a', items: ['b'], dimensions: null }),
    ).toMatchObject({ model: 'qwen3-embedding-8b', dimensions: null })
    expect(() =>
      readEmbeddingDraft({ model: 'qwen3-embedding-8b', query: 'a', items: ['b'], dimensions: 1024 }),
    ).toThrow(/dimensão nativa/)
    expect(() =>
      readEmbeddingDraft({ model: 'text-embedding-3-small', query: 'a', items: ['b'], dimensions: 768 }),
    ).toThrow(/dimensões/)
    expect(() =>
      readEmbeddingDraft({ model: 'outro', query: 'a', items: ['b'], dimensions: 768 }),
    ).toThrow(/modelo de embedding/)
    expect(() =>
      readEmbeddingDraft({
        model: 'gemini-embedding-2',
        query: 'á'.repeat(4097),
        items: ['b'],
        dimensions: 768,
      }),
    ).toThrow(/8 KiB/)
    const nine = Array.from({ length: 9 }, (_, i) => 'texto ' + i)
    expect(() =>
      readEmbeddingDraft({ model: 'gemini-embedding-2', query: 'a', items: nine, dimensions: 768 }),
    ).toThrow(/1 a 8 textos/)
  })

  it('cosine rejeita vetores de dimensões diferentes', () => {
    expect(cosine([1, 0], [1, 0])).toBe(1)
    expect(() => cosine([1, 0], [1, 0, 0])).toThrow(/dimensões diferentes/)
  })
})

describe('assistente e jogos com catálogo dinâmico', () => {
  it('instrui todos os modelos e valida embeddings com modelo', () => {
    const prompt = assistantPrompt('Qual modelo usar?', {
      screen: 'Laboratório',
      decisionModel: DEFAULT_DECISION,
      benchModel: DEFAULT_DECISION,
      caseCount: 0,
      optional: {},
    })
    for (const id of [...Object.keys(decisionModels), ...Object.keys(embeddingModels)]) {
      expect(prompt).toContain(id)
    }
    const action = parseAssistantReply(
      JSON.stringify({
        message: 'Preparei.',
        action: {
          kind: 'draft_embeddings',
          model: 'text-embedding-3-small',
          query: 'estorno',
          items: ['reembolso'],
          dimensions: 512,
        },
      }),
    )
    expect(action.action).toEqual({
      kind: 'draft_embeddings',
      draft: { model: 'text-embedding-3-small', query: 'estorno', items: ['reembolso'], dimensions: 512 },
    })
    expect(embeddingDraft({ model: 'gemini-embedding-2', query: 'a', items: ['b'], dimensions: 768 })).toEqual({
      model: 'gemini-embedding-2',
      query: 'a',
      items: ['b'],
      dimensions: 768,
    })
    expect(() =>
      embeddingDraft({ model: 'qwen3-embedding-8b', query: 'a', items: ['b'], dimensions: 1024 }),
    ).toThrow(/dimensão nativa/)
    for (const model of ['gemini-decision-1', 'jev-1.14']) {
      const parsed = parseAssistantReply(
        JSON.stringify({ message: 'ok', action: { kind: 'run_scenario', model } }),
      )
      expect(parsed.action).toEqual({ kind: 'run_scenario', model })
    }
  })

  it('resultado de embeddings usa nome e dimensão reais do modelo', () => {
    const run: EmbeddingRun = {
      model: 'qwen3-embedding-8b',
      input: ['consulta', 'texto'],
      requestedDimensions: null,
      dimensions: 4096,
      vectors: [Array(4096).fill(1), Array(4096).fill(1)],
      durationMs: 100,
    }
    const output = embeddingsOutput(run)
    expect(output.title).toBe('Qwen3 Embedding 8B · OpenCode Go')
    expect(output.detail).toContain('4.096 dimensões')
  })

  it('gameRequest usa o modelo escolhido e não fixa Gemini', () => {
    const options = [
      { id: 'a', label: 'A', description: 'A' },
      { id: 'b', label: 'B', description: 'B' },
    ]
    expect(gameRequest({}, 'Escolha', options, 'jev-1.14').model).toBe('jev-1.14')
    expect(gameRequest({}, 'Escolha', options).model).toBe('gemini-decision-2')
  })
})
