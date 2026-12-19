<script lang="ts">
  import { Check, Layers3, MessageSquare, SlidersHorizontal } from '@lucide/svelte'
  import { textModels, type TextModel } from '../lib/api'
  import { embeddingModels, type EmbeddingModel } from '../lib/embedding'
  import { t } from '../lib/i18n'
  import { decisionModels, type DecisionModel } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'

  let { studio, mode, close }: { studio: Studio; mode: 'decision' | 'text' | 'embedding'; close: () => void } =
    $props()
  const featured = ['kimi-k3.1-pro', 'deepseek-v4.1-flash', 'qwen3.8-flash'] as const
  const remaining = Object.keys(textModels).filter(
    (id) => !featured.some((model) => model === id),
  ) as TextModel[]
  const descriptions = $derived<Partial<Record<TextModel, string>>>({
    'kimi-k3.1-pro': t('modelCards.textFeatured1'),
    'deepseek-v4.1-flash': t('modelCards.textFeatured2'),
    'qwen3.8-flash': t('modelCards.textFeatured3'),
  })
  const label = $derived(
    mode === 'decision'
      ? t('modelCards.decisionGroup')
      : mode === 'text'
        ? t('modelCards.textGroup')
        : t('modelCards.embeddingGroup'),
  )
</script>

<p class="hint">{t('modelCards.hint')}</p>
<div class="model-cards" role="group" aria-label={label}>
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
        <small>{descriptions[id] ?? t('modelCards.textDefault')}</small>
      </button>
    {/each}
  {/if}
</div>
{#if mode === 'decision' && studio.book.error}<p role="alert" class="error">{studio.book.error}</p>{/if}
