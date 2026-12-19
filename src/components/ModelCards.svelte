<script lang="ts">
  import { Check, Layers3, MessageSquare, Search, SlidersHorizontal } from '@lucide/svelte'
  import { onMount } from 'svelte'
  import {
    AA_INDEX_VERSION,
    AA_SNAPSHOT_DATE,
    CHAT_SORT_OPTIONS,
    filterAndSortChatModels,
    formatModelPricePair,
    protocolLabel,
    type ChatSort,
  } from '../lib/chat-catalog'
  import { embeddingModels, type EmbeddingModel } from '../lib/embedding'
  import { formatNumber, t } from '../lib/i18n'
  import { decisionModels, type DecisionModel } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'
  import { desktop } from '../lib/api'
  import Select from './Select.svelte'

  let { studio, mode, close }: { studio: Studio; mode: 'decision' | 'text' | 'embedding'; close: () => void } =
    $props()

  let query = $state('')
  let sort = $state<ChatSort>('defaults')

  onMount(() => {
    if (mode === 'text') void studio.ensureChatCatalog()
  })

  const activeDecisionId = $derived(
    studio.modelTarget === 'decision-a'
      ? studio.compareDecisionA
      : studio.modelTarget === 'decision-b'
        ? studio.compareDecisionB
        : studio.book.decisionModel,
  )

  const activeTextId = $derived(
    studio.modelTarget === 'text-a'
      ? studio.compareTextA
      : studio.modelTarget === 'text-b'
        ? studio.compareTextB
        : studio.book.textModel,
  )

  const chatList = $derived(
    filterAndSortChatModels(studio.chatModels, {
      query,
      sort,
      selectedId: activeTextId,
    }),
  )

  const sortOptions = $derived(
    CHAT_SORT_OPTIONS.map((value) => ({
      value,
      label:
        value === 'defaults'
          ? t('modelCards.sortDefaults')
          : value === 'intelligence'
            ? t('modelCards.sortIntelligence', { version: AA_INDEX_VERSION })
            : value === 'speed'
              ? t('modelCards.sortSpeed')
              : t('modelCards.sortPrice'),
    })),
  )

  const label = $derived(
    mode === 'decision'
      ? t('modelCards.decisionGroup')
      : mode === 'text'
        ? t('modelCards.textGroup')
        : t('modelCards.embeddingGroup'),
  )

  function pickDecision(id: DecisionModel) {
    if (studio.modelTarget === 'decision-a') {
      studio.compareDecisionA = id
      close()
      return
    }
    if (studio.modelTarget === 'decision-b') {
      studio.compareDecisionB = id
      close()
      return
    }
    if (studio.book.selectDecision(id)) close()
  }

  function pickText(id: string) {
    if (studio.modelTarget === 'text-a') studio.compareTextA = id
    else if (studio.modelTarget === 'text-b') studio.compareTextB = id
    else studio.book.textModel = id
    close()
  }

  const aaScore = (value: number) =>
    formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const speedText = (value: number) =>
    formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
</script>

<p class="hint">{t('modelCards.hint')}</p>

{#if mode === 'text'}
  <div class="chat-catalog-controls">
    <label class="catalog-search">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        data-initial
        aria-label={t('modelCards.searchAria')}
        placeholder={t('modelCards.searchPlaceholder')}
        bind:value={query}
      />
    </label>
    <div class="catalog-sort">
      <Select
        label={t('modelCards.sortLabel')}
        value={sort}
        options={sortOptions}
        onchange={(value) => (sort = value as ChatSort)}
      />
    </div>
  </div>
  <div class="row catalog-meta">
    <span class="hint">
      {#if chatList.filtered}
        {t('modelCards.showingFiltered', {
          shown: chatList.items.length,
          total: chatList.matched,
        })}
      {:else}
        {t('modelCards.showingDefaults', {
          shown: chatList.items.length,
          total: chatList.catalogTotal,
        })}
      {/if}
    </span>
    <span class="hint end">
      {t('modelCards.aaSnapshot', { version: AA_INDEX_VERSION, date: AA_SNAPSHOT_DATE })}
      {#if desktop && studio.chatCatalogSource === 'fallback'}
        · {t('modelCards.offlineFallback')}
      {/if}
    </span>
  </div>
{/if}

<div class="model-cards" class:chat-cards={mode === 'text'} role="group" aria-label={label}>
  {#if mode === 'decision'}
    {#each Object.entries(decisionModels) as [id, model], i}
      {@const selected = activeDecisionId === id}
      <button
        class="model-card"
        data-model={id}
        data-initial={i === 0 ? '' : undefined}
        aria-pressed={selected}
        onclick={() => pickDecision(id as DecisionModel)}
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
  {:else if chatList.items.length}
    {#each chatList.items as model (model.id)}
      {@const selected = activeTextId === model.id}
      <button
        class="model-card chat-model-card"
        data-model={model.id}
        aria-pressed={selected}
        onclick={() => pickText(model.id)}
      >
        <span class="row">
          <MessageSquare size={16} /><strong>{model.name}</strong>{#if selected}<Check
              class="end"
              size={16}
            />{/if}
        </span>
        <code>{model.id}</code>
        <span class="chat-card-price">
          <span>{formatModelPricePair(model)}</span>
        </span>
        <span class="chat-card-metrics">
          <span>
            {t('modelCards.aaLabel', { version: AA_INDEX_VERSION })}
            <b>{model.aaIndex === null ? '—' : aaScore(model.aaIndex)}</b>
          </span>
          <span>
            {t('modelCards.speedLabel')}
            <b>{model.outputSpeed === null ? '—' : speedText(model.outputSpeed)}</b>
          </span>
          <span class="chat-card-tags">
            {#if model.hasPeakMultiplier}
              <span class="peak-badge">
                {model.peakFactor != null
                  ? t('modelCards.peakBadge', { factor: model.peakFactor })
                  : t('modelCards.peakBadgeGeneric')}
              </span>
            {/if}
            <span class="protocol-pill">{protocolLabel(model.protocol)}</span>
          </span>
        </span>
      </button>
    {/each}
  {:else}
    <div class="catalog-empty">
      <p class="hint">{t('modelCards.noMatches')}</p>
      <button
        type="button"
        class="plain"
        onclick={() => {
          query = ''
          sort = 'defaults'
        }}
      >
        {t('modelCards.clearFilter')}
      </button>
    </div>
  {/if}
</div>
{#if mode === 'decision' && studio.modelTarget === 'current' && studio.book.error}
  <p role="alert" class="error">{studio.book.error}</p>
{/if}
