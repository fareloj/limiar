<script lang="ts">
  import { Braces, ChartNoAxesColumn, ChevronDown, Clock3, History, ScanText } from '@lucide/svelte'
  import { duration, kinds, percent, time, tokens } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { billingSummary } from '../lib/usage'
  import type { Studio } from '../lib/studio.svelte'
  import { decisionModels } from '../lib/models'
  import { modelLabel } from '../lib/providers'
  import AnswerGraphic from './AnswerGraphic.svelte'
  import Inspector from './Inspector.svelte'
  import Menu from './Menu.svelte'
  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  const run = $derived(book.selected)
  const billing = $derived(run ? billingSummary(run.response.usage) : undefined)
  let mode = $state<'visual' | 'json'>('visual')
  let container: HTMLElement
  let previous: number | undefined
  $effect(() => {
    const seq = run?.seq ?? 0
    if (seq && container) {
      container.scrollTop = 0
      if (seq !== previous && previous !== undefined && matchMedia('(max-width: 800px)').matches) {
        container.scrollIntoView({ block: 'start' })
      }
    }
    previous = seq
  })
</script>

<section
  class="pane results"
  bind:this={container}
  aria-label={t('results.aria')}
  aria-busy={studio.waiting}
  data-sample={run?.sample || undefined}
>
  <div class="row pane-head">
    <h2>{t('results.aria')}</h2>
    <div class="segmented end" role="group" aria-label={t('results.formatGroup')}>
      <button aria-pressed={mode === 'visual'} onclick={() => (mode = 'visual')}>
        <ChartNoAxesColumn size={16} />{t('results.visual')}
      </button>
      <button aria-pressed={mode === 'json'} onclick={() => (mode = 'json')}>
        <Braces size={15} />JSON
      </button>
    </div>
  </div>
  {#if studio.waiting}
    <div class="working" role="status">
      <p>{studio.progress}</p>
      {#each book.draft.prompts.slice(0, 4) as p}
        <div class="loading-row">
          <span class={'kind ' + p.type}>{kinds[p.type]}</span>
          <div class="skeleton"></div>
          <div class="skeleton shorter"></div>
        </div>
      {/each}
    </div>
  {:else}
    {#if run}
      <div class="row run-meta">
        {#if run.sample}
          <span class="example" title={t('results.demoTitle')}>
            {t('results.demo')}
          </span>
        {:else}
          <Menu label={t('results.historyLabel')} styleClass="plain history">
            {#snippet trigger()}<History size={15} />{t('results.run', { seq: run.seq })}<ChevronDown
                size={14}
              />{/snippet}
            {#snippet children(close)}
              <span class="menu-description">{t('results.historyDescription')}</span>
              {#each [...book.history].reverse() as h}
                <button
                  class:chosen={h.seq === run.seq}
                  onclick={() => {
                    close()
                    book.inspected = h.seq
                  }}
                >
                  {t('results.run', { seq: h.seq })}<span class="end secondary">{time(h.at)}</span>
                </button>
              {/each}
            {/snippet}
          </Menu>
        {/if}
        <div class="end row metrics">
          {#if !run.sample}<span>{modelLabel(decisionModels[run.payload.model])}</span><span class="separator">
              ·
            </span>{/if}
          <Clock3 size={15} />{duration(run.durationMs)}
          {#if tokens(run) !== undefined}<span class="separator">·</span><span
              title={t('results.tokensTitle')}
            >
              {formatNumber(tokens(run)!)} tokens
            </span>{/if}
          {#if billing}<span class="separator">·</span><span class="billing">{billing}</span>{/if}
        </div>
      </div>
      {#if book.changed}
        <p class="stale">{t('results.stale', { seq: run.seq })}</p>
      {/if}
    {/if}
    {#if mode === 'json'}
      <Inspector {run} payload={book.request} />
    {:else if run}
      <div class="answers">
        {#each Object.entries(run.payload.questions) as [id, q] (id)}
          {@const a = run.response.answers[id]}
          <article class={'answer ' + q.type}>
            <div class="row result-title">
              <span class={'kind ' + q.type}>{kinds[q.type]}</span>
              <code class="truncate" title={q.instructions}>{id}</code>
              {#if a && a.type !== 'refusal' && a.confidence !== undefined}
                <span class="end confidence">
                  {t('results.confidence', { value: percent(a.confidence) })}
                </span>
              {/if}
            </div>
            {#if book.changed}<p class="previous">{q.instructions}</p>{/if}
            {#if a}<AnswerGraphic question={q} answer={a} />{:else}<p class="hint">
                {t('results.noAnswer')}
              </p>{/if}
          </article>
        {/each}
      </div>
    {:else}
      <div class="blank">
        <svg width="120" height="70" viewBox="0 0 120 70" aria-hidden="true">
          {#each Array(60) as _, i}
            <circle
              cx={6 + 12 * (i % 10)}
              cy={5 + 12 * Math.floor(i / 10)}
              r="4"
              fill={i < 23 ? '#635cdd' : i < 30 ? '#aca8f1' : '#e2e6f5'}
            />
          {/each}
        </svg>
        <h3>{t('results.ready')}</h3>
        <p>{t('results.readyHint')}</p>
        <button class="plain" onclick={() => (mode = 'json')}><ScanText size={16} />{t('results.inspectJson')}</button>
      </div>
    {/if}
  {/if}
</section>
