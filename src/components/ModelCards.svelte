<script lang="ts">
  import { Check, Layers3, MessageSquare, SlidersHorizontal } from '@lucide/svelte'
  import { textModels, type TextModel } from '../lib/api'
  import { embeddingModels, type EmbeddingModel } from '../lib/embedding'
  import { decisionModels, type DecisionModel } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'

  let { studio, mode, close }: { studio: Studio; mode: 'decision' | 'text' | 'embedding'; close: () => void } =
    $props()
  const featured = ['kimi-k3.1-pro', 'deepseek-v4.1-flash', 'qwen3.8-flash'] as const
  const remaining = Object.keys(textModels).filter(
    (id) => !featured.some((model) => model === id),
  ) as TextModel[]
  const descriptions: Partial<Record<TextModel, string>> = {
    'kimi-k3.1-pro': 'Texto · Chat Completions',
    'deepseek-v4.1-flash': 'Texto · disponibilidade conforme a região do workspace',
    'qwen3.8-flash': 'Texto · Messages',
  }
  const labels = {
    decision: 'Modelos de decisão',
    text: 'Modelos de conversa',
    embedding: 'Modelos de embedding',
  } as const
</script>

<p class="hint">Use sua chave do OpenCode Go. A escolha vale para o cenário atual.</p>
<div class="model-cards" role="group" aria-label={labels[mode]}>
  {#if mode === 'decision'}
    {#each Object.entries(decisionModels) as [id, model], i}
      {@const selected = studio.book.decisionModel === id}
      <button
        class="model-card"
        data-model={id}
        data-initial={i === 0 ? '' : undefined}
        aria-pressed={selected}
        onclick={() => {
          if (studio.book.selectDecision(id as DecisionModel)) close()
        }}
      >
        <span class="row">
          <SlidersHorizontal size={17} /><strong>{model.name}</strong>{#if selected}<Check
              class="end"
              size={17}
            />{/if}
        </span>
        <code>{id}</code>
        <small>{model.input}</small>
      </button>
    {/each}
  {:else if mode === 'embedding'}
    {#each Object.entries(embeddingModels) as [id, model], i}
      {@const selected = studio.embedding.model === id}
      <button
        class="model-card"
        data-model={id}
        data-initial={i === 0 ? '' : undefined}
        aria-pressed={selected}
        onclick={() => {
          studio.selectEmbeddingModel(id as EmbeddingModel)
          close()
        }}
      >
        <span class="row">
          <Layers3 size={17} /><strong>{model.name}</strong>{#if selected}<Check
              class="end"
              size={17}
            />{/if}
        </span>
        <code>{id}</code>
        <small>{model.description}</small>
      </button>
    {/each}
  {:else}
    {#each [...featured, ...remaining] as id, i}
      {@const selected = studio.book.textModel === id}
      <button
        class="model-card"
        data-model={id}
        data-initial={i === 0 ? '' : undefined}
        aria-pressed={selected}
        onclick={() => {
          studio.book.textModel = id
          close()
        }}
      >
        <span class="row">
          <MessageSquare size={17} /><strong>{textModels[id]}</strong>{#if selected}<Check
              class="end"
              size={17}
            />{/if}
        </span>
        <code>{id}</code>
        <small>{descriptions[id] ?? 'Texto · Chat Completions'}</small>
      </button>
    {/each}
  {/if}
</div>
{#if mode === 'decision' && studio.book.error}<p role="alert" class="error">{studio.book.error}</p>{/if}
