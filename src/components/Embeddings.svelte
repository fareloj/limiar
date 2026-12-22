<script lang="ts">
  import { Braces, Clock3, Layers3, Play, Plus, RotateCcw, Square, X } from '@lucide/svelte'
  import { duration } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { billingSummary } from '../lib/usage'
  import {
    cosine,
    embeddingDimensionOptions,
    embeddingModels,
    exampleEmbedding,
  } from '../lib/embedding'
  import {
    embeddingEndpoint,
    providerLabel,
    providerOfEmbeddingModel,
    remoteModelId,
  } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import JsonBlock from './JsonBlock.svelte'
  import Select from './Select.svelte'

  let { studio }: { studio: Studio } = $props()
  const draft = $derived(studio.embedding)
  const run = $derived(studio.embeddingRun)
  const billing = $derived(run ? billingSummary(run.usage) : undefined)
  const dimensionOptions = $derived(embeddingDimensionOptions(draft.model))
  const displayModel = $derived(run?.model ?? draft.model)
  const displayProvider = $derived(providerOfEmbeddingModel(displayModel))
  const endpoint = $derived(embeddingEndpoint(displayProvider))
  const ranked = $derived(
    run?.vectors
      .slice(1)
      .map((vector, i) => ({
        index: i + 1,
        text: run.input[i + 1],
        score: cosine(run.vectors[0], vector),
      }))
      .sort((a, b) => b.score - a.score) ?? [],
  )
  const changed = $derived(
    run &&
      (draft.model !== run.model ||
        draft.dimensions !== run.requestedDimensions ||
        JSON.stringify([draft.query, ...draft.items].map((text) => text.trim())) !==
          JSON.stringify(run.input)),
  )
  const mismatch = $derived(
    run && run.requestedDimensions !== null && run.requestedDimensions !== run.dimensions,
  )
  const requestPreview = $derived(
    run && {
      model: remoteModelId(run.model),
      input: run.input,
      ...(run.requestedDimensions !== null && { dimensions: run.requestedDimensions }),
      encoding_format: 'float',
    },
  )
  let showJson = $state(false)
  let inspected = $state(0)
  const inspectedIndex = $derived(inspected < (run?.vectors.length ?? 0) ? inspected : 0)
  const scoreText = (value: number) =>
    formatNumber(value, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
</script>

<div class="workspace embeddings-workspace">
  <section class="pane embedding-edit" aria-label={t('embeddings.inputsAria')}>
    <div class="row pane-head">
      <h2>{t('embeddings.title')}</h2>
      <button
        class="plain end"
        disabled={studio.busy}
        onclick={() => (studio.embedding = exampleEmbedding())}
      >
        <RotateCcw size={15} />{t('embeddings.loadExample')}
      </button>
    </div>
    <fieldset disabled={studio.busy}>
      <label class="embedding-field">
        <span>{t('embeddings.query')}</span>
        <textarea
          bind:value={draft.query}
          rows="2"
          maxlength="8192"
          placeholder={t('embeddings.queryPlaceholder')}></textarea>
      </label>
      <div class="row corpus-heading">
        <h3>{t('embeddings.itemsHeading')}</h3>
        <button class="plain end" disabled={draft.items.length >= 8} onclick={() => draft.items.push('')}>
          <Plus size={16} />{t('embeddings.addText')}
        </button>
      </div>
      {#each draft.items as _, i}
        <div class="corpus-item">
          <label class="embedding-field">
            <span>{t('embeddings.textLabel', { index: i + 1 })}</span>
            <textarea
              rows="2"
              maxlength="8192"
              bind:value={draft.items[i]}
              placeholder={t('embeddings.textPlaceholder')}></textarea>
          </label>
          {#if draft.items.length > 1}
            <button
              class="icon mini danger-hover"
              aria-label={t('embeddings.removeTextAria', { index: i + 1 })}
              onclick={() => draft.items.splice(i, 1)}
            >
              <X size={16} />
            </button>
          {/if}
        </div>
      {/each}
    </fieldset>
    <div class="row embedding-actions">
      {#if dimensionOptions.length}
        <div class="row dimension-control">
          <span>{t('embeddings.dimensions')}</span>
          <Select
            label={t('embeddings.dimensions')}
            value={draft.dimensions === null ? '' : String(draft.dimensions)}
            options={dimensionOptions.map((size) => ({
              value: String(size),
              label: formatNumber(size),
            }))}
            disabled={studio.busy}
            onchange={(value) => (draft.dimensions = Number(value))}
          />
        </div>
      {:else}
        <div class="row dimension-control">
          <span>{t('embeddings.dimensions')}</span>
          <span class="dimension-note">{t('embeddings.nativeDimensions')}</span>
        </div>
      {/if}
      {#if studio.waiting}
        <button class="button end" onclick={() => studio.stop()}
          ><Square size={15} />{t('common.stop')}</button
        >
      {:else}
        <button
          class="primary end"
          onclick={() => studio.runEmbeddings()}
          disabled={studio.busy || studio.checking}
        >
          <Play size={16} />{t('embeddings.generate')}
        </button>
      {/if}
    </div>
    <p class="hint embedding-context">
      {t('embeddings.contextHint', { model: embeddingModels[draft.model].name })}
    </p>
  </section>
  <section class="pane embedding-results" aria-label={t('embeddings.resultsAria')} aria-busy={studio.waiting}>
    <div class="row pane-head">
      <h2>{t('embeddings.results')}</h2>
      {#if run}
        <div class="segmented end" role="group" aria-label={t('embeddings.formatAria')}>
          <button aria-pressed={!showJson} onclick={() => (showJson = false)}
            >{t('embeddings.ranking')}</button
          >
          <button aria-pressed={showJson} onclick={() => (showJson = true)}>
            <Braces size={14} />JSON
          </button>
        </div>
      {/if}
    </div>
    {#if studio.waiting}
      <div class="blank" role="status">
        <Layers3 size={34} />
        <h3>{studio.progress}</h3>
      </div>
    {:else if run}
      <div class="row embedding-metrics">
        <span>{t('embeddings.vectors', { count: formatNumber(run.vectors.length) })}</span>
        <span
          >{t('embeddings.dimensionsCount', { count: formatNumber(run.dimensions) })}</span
        >
        <span class="row end"><Clock3 size={15} />{duration(run.durationMs)}</span>
        {#if run.usage?.prompt_tokens ?? run.usage?.total_tokens}
          <span>
            {formatNumber(run.usage?.prompt_tokens ?? run.usage?.total_tokens ?? 0)} tokens
          </span>
        {/if}
        {#if billing}<span class="billing">{billing}</span>{/if}
      </div>
      {#if changed}<p class="stale">
          {t('embeddings.changed')}
        </p>{/if}
      {#if mismatch}<p class="stale">
          {t('embeddings.mismatch', {
            requested: formatNumber(run.requestedDimensions ?? 0),
            returned: formatNumber(run.dimensions),
          })}
        </p>{/if}
      {#if showJson && requestPreview}
        <JsonBlock value={requestPreview} label={t('embeddings.requestPreview')} />
        <div class="row inspect-vector">
          <span>{t('embeddings.vector')}</span>
          <Select
            label={t('embeddings.vector')}
            value={String(inspectedIndex)}
            options={run.vectors.map((_, i) => ({
              value: String(i),
              label: i === 0 ? t('embeddings.queryOption') : t('embeddings.textOption', { index: i }),
            }))}
            onchange={(value) => (inspected = Number(value))}
          />
        </div>
        <JsonBlock value={run.vectors[inspectedIndex]} label={t('embeddings.fullVector')} />
      {:else}
        <p class="hint cosine-caption">
          {t('embeddings.cosineCaption')}
        </p>
        <ol class="embedding-rank">
          {#each ranked as item (item.index)}
            <li>
              <div class="row">
                <strong>{t('embeddings.textLabel', { index: item.index })}</strong>
                <button
                  class="plain end"
                  aria-label={t('embeddings.inspectVectorAria', { index: item.index })}
                  onclick={() => {
                    inspected = item.index
                    showJson = true
                  }}
                >
                  <Braces size={15} />{t('embeddings.vector')}
                </button>
                <strong class="cosine-value">{scoreText(item.score)}</strong>
              </div>
              <p>{item.text}</p>
              <div class="cosine-axis" aria-hidden="true">
                <span
                  style:left={item.score < 0 ? (1 + item.score) * 50 + '%' : '50%'}
                  style:width={Math.abs(item.score) * 50 + '%'}
                ></span>
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    {:else}
      <div class="blank">
        <Layers3 size={36} />
        <h3>{t('embeddings.emptyTitle')}</h3>
        <p>{t('embeddings.emptyBody')}</p>
      </div>
    {/if}
    <div class="embedding-endpoint-row">
      <code class="embedding-endpoint" title={t('embeddings.endpointTitle')}
        >{remoteModelId(displayModel)}</code
      >
      <span class="hint">{providerLabel(displayProvider)} · {endpoint}</span>
    </div>
  </section>
</div>
