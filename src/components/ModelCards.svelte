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
  import {
    resolveDecisionCatalog,
    resolveEmbeddingCatalog,
    type CatalogSource,
    type EmbeddingCatalogItem,
  } from '../lib/catalog'
  import { formatNumber, t } from '../lib/i18n'
  import type { DecisionModel } from '../lib/models'
  import { providerLabel, type Provider } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import { formatUsd } from '../lib/usage'
  import { desktop } from '../lib/api'
  import ProviderMark from './ProviderMark.svelte'
  import Select from './Select.svelte'

  let { studio, mode, close }: { studio: Studio; mode: 'decision' | 'text' | 'embedding'; close: () => void } =
    $props()

  let query = $state('')
  let sort = $state<ChatSort>('defaults')

  onMount(() => {
    if (mode === 'text') void studio.ensureChatCatalog()
    else void studio.ensureModelCatalog()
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

  const providerOrder: readonly Provider[] = ['go', 'openrouter']

  const decisionCatalog = $derived(resolveDecisionCatalog(studio.modelCatalog))
  const embeddingCatalog = $derived(resolveEmbeddingCatalog(studio.modelCatalog))

  const decisionGroups = $derived(
    providerOrder
      .map((provider) => ({
        provider,
        models: decisionCatalog.models.filter(
          (model) =>
            model.provider === provider &&
            (provider === 'go' || model.available || model.id === activeDecisionId),
        ),
      }))
      .filter((group) => group.models.length > 0),
  )

  const embeddingGroups = $derived(
    providerOrder
      .map((provider) => ({
        provider,
        models: embeddingCatalog.models.filter(
          (model) =>
            model.provider === provider &&
            (provider === 'go' || model.available || model.id === studio.embedding.model),
        ),
      }))
      .filter((group) => group.models.length > 0),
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

  const sourceLabel = (source: CatalogSource) =>
    t(
      source === 'live' || source === 'cache'
        ? 'modelCards.liveCatalog'
        : 'modelCards.offlineSnapshot',
    )

  const contextLabel = (tokens: number) =>
    tokens >= 1_000_000
      ? formatNumber(tokens / 1_000_000, { maximumFractionDigits: 2 }) + t('docs.million')
      : formatNumber(tokens / 1_000, { maximumFractionDigits: 0 }) + t('docs.thousand')

  const dimensionLabel = (value: number) =>
    value < 1024
      ? formatNumber(value)
      : formatNumber(value / 1024, { maximumFractionDigits: 1 }) + t('docs.thousand')

  function dimensionsSummary(model: EmbeddingCatalogItem) {
    if (model.dimensions.length)
      return t('modelCards.dims', {
        value: model.dimensions.map(dimensionLabel).join(' / '),
      })
    const native = model.maxDimensions || model.defaultDimensions || 0
    return t('modelCards.nativeDimensions', {
      dimensions: t('modelCards.dims', { value: dimensionLabel(native) }),
    })
  }
</script>

<p class="hint">
  {#if mode === 'decision'}
    {t('modelCards.decisionHint')}
  {:else if mode === 'text'}
    {t('modelCards.hint')}
  {:else}
    {t('modelCards.embeddingHint')}
  {/if}
</p>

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

{#if mode === 'text'}
  <div class="model-cards chat-cards" role="group" aria-label={label}>
    {#if chatList.items.length}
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
{:else if mode === 'decision'}
  <div class="provider-picker" role="group" aria-label={label}>
    {#each decisionGroups as group (group.provider)}
      <section
        class="provider-group"
        data-provider={group.provider}
        aria-labelledby={`${mode}-${group.provider}-heading`}
      >
        <div class="provider-group-head">
          <h3 id={`${mode}-${group.provider}-heading`}>{providerLabel(group.provider)}</h3>
          {#if group.provider === 'openrouter'}
            <span class="hint">{sourceLabel(decisionCatalog.source)}</span>
          {/if}
        </div>
        <div class="model-cards">
          {#each group.models as model, i (model.id)}
            {@const selected = activeDecisionId === model.id}
            <button
              class="model-card provider-model-card"
              data-model={model.id}
              data-provider={model.provider}
              data-initial={group.provider === 'go' && i === 0 ? '' : undefined}
              aria-pressed={selected}
              disabled={!model.available}
              onclick={() => pickDecision(model.id)}
            >
              <ProviderMark provider={model.provider} />
              <span class="row">
                <SlidersHorizontal size={17} /><strong>{model.name}</strong>{#if selected}<Check
                    class="end"
                    size={17}
                  />{/if}
              </span>
              <code>{model.remoteId}</code>
              <small>{model.input}</small>
              {#if !model.available}
                <span class="unavailable-badge">{t('modelCards.unavailable')}</span>
              {/if}
              <span class="model-meta">
                {t('modelCards.pricePerMillion', { price: formatUsd(model.pricePerMillion) })}
                {' · '}
                {t('modelCards.context', { context: contextLabel(model.context) })}
                {#if model.decisionIndex !== null}
                  {' · '}
                  {t('modelCards.decisionIndex', { n: formatNumber(model.decisionIndex) })}
                {/if}
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
{:else}
  <div class="provider-picker" role="group" aria-label={label}>
    {#each embeddingGroups as group (group.provider)}
      <section
        class="provider-group"
        data-provider={group.provider}
        aria-labelledby={`${mode}-${group.provider}-heading`}
      >
        <div class="provider-group-head">
          <h3 id={`${mode}-${group.provider}-heading`}>{providerLabel(group.provider)}</h3>
          {#if group.provider === 'openrouter'}
            <span class="hint">{sourceLabel(embeddingCatalog.source)}</span>
          {/if}
        </div>
        <div class="model-cards">
          {#each group.models as model, i (model.id)}
            {@const selected = studio.embedding.model === model.id}
            <button
              class="model-card provider-model-card"
              data-model={model.id}
              data-provider={model.provider}
              data-initial={group.provider === 'go' && i === 0 ? '' : undefined}
              aria-pressed={selected}
              disabled={!model.available}
              onclick={() => {
                studio.selectEmbeddingModel(model.id)
                close()
              }}
            >
              <ProviderMark provider={model.provider} />
              <span class="row">
                <Layers3 size={17} /><strong>{model.name}</strong>{#if selected}<Check
                    class="end"
                    size={17}
                  />{/if}
              </span>
              <code>{model.remoteId}</code>
              <small>{model.description}</small>
              {#if !model.available}
                <span class="unavailable-badge">{t('modelCards.unavailable')}</span>
              {/if}
              <span class="model-meta">
                {dimensionsSummary(model)}
                {' · '}
                {t('modelCards.pricePerMillion', { price: formatUsd(model.pricePerMillion) })}
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
{/if}
{#if mode === 'decision' && studio.modelTarget === 'current' && studio.book.error}
  <p role="alert" class="error">{studio.book.error}</p>
{/if}
