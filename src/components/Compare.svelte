<script lang="ts">
  import { ArrowUpRight, Columns2, Play, Square, Trash2 } from '@lucide/svelte'
  import {
    decimal,
    duration,
    kinds,
    percent,
    sameInput,
    time,
    tokens,
    verdict,
    type Run,
    type Answer,
  } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { billingSummary } from '../lib/usage'
  import type { Studio } from '../lib/studio.svelte'
  import { decisionModels } from '../lib/models'
  import { modelLabel } from '../lib/providers'
  import AnswerGraphic from './AnswerGraphic.svelte'
  import Select from './Select.svelte'

  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  const history = $derived(book.history)
  let left = $state(0)
  let right = $state(0)
  let latest = 0
  $effect(() => {
    if (history.at(-1)?.seq !== latest) {
      latest = history.at(-1)?.seq ?? 0
      left = history.at(-2)?.seq ?? 0
      right = latest
    }
  })
  const a = $derived(history.find((r) => r.seq === left) ?? history.at(-2))
  const b = $derived(history.find((r) => r.seq === right) ?? history.at(-1))
  const ids = $derived([
    ...new Set([...Object.keys(a?.payload.questions ?? {}), ...Object.keys(b?.payload.questions ?? {})]),
  ])
  function inspect(seq: number) {
    book.inspected = seq
    studio.navigate('lab')
  }
  function changeColumn(selected: string, first: boolean) {
    const value = Number(selected)
    if (first) {
      if (value === right) right = left
      left = value
    } else {
      if (value === left) left = right
      right = value
    }
  }
  function delta(x: Answer, y: Answer): string {
    if (x.type === 'noul' && y.type === 'noul') {
      return t('compare.deltaYes', {
        value: (y.noul > x.noul ? '+' : '') + decimal(100 * (y.noul - x.noul)),
      })
    }
    if (x.type === 'score' && y.type === 'score')
      return t('compare.deltaScore', {
        value: (y.score > x.score ? '+' : '') + decimal(y.score - x.score),
      })
    if (x.type === 'choice' && y.type === 'choice')
      return x.choice === y.choice ? t('compare.sameChoice') : t('compare.differentChoice')
    return ''
  }
</script>

{#snippet header(r: Run, first: boolean)}
  {@const billing = billingSummary(r.response.usage)}
  <div>
    <div class="compare-select">
      <span>{first ? 'A' : 'B'}</span>
      <Select
        label={first ? t('compare.runA') : t('compare.runB')}
        value={String(r.seq)}
        options={[...history]
          .reverse()
          .map((item) => ({
            value: String(item.seq),
            label: t('compare.option', { seq: item.seq, time: time(item.at) }),
          }))}
        disabled={studio.busy}
        onchange={(value) => changeColumn(value, first)}
      />
    </div>
    <div class="row compare-meta">
      <strong>{modelLabel(decisionModels[r.payload.model])}</strong><span>·</span>
      <span>{duration(r.durationMs)}</span>
      {#if tokens(r) !== undefined}<span>·</span><span>
          {formatNumber(tokens(r)!)} tokens
        </span>{/if}
      <button class="plain end" disabled={studio.busy} onclick={() => inspect(r.seq)}>
        {t('compare.inspect')}<ArrowUpRight size={15} />
      </button>
    </div>
    {#if billing}<p class="hint billing compare-billing">{billing}</p>{/if}
  </div>
{/snippet}

<section class="single-pane compare" aria-label={t('compare.aria')}>
  <div class="row compare-title">
    <h2>{t('compare.title')}</h2>
    <span class="count">{history.length}</span>
    {#if history.length}<button
        class="plain danger end"
        disabled={studio.busy}
        onclick={() => (studio.modal = 'clear-history')}
      >
        <Trash2 size={15} />{t('settings.clearHistoryButton')}
      </button>{/if}
  </div>
  <div class="compare-ab-bar" role="region" aria-label={t('compareModels.decisionRegion')}>
    <button
      type="button"
      class="button"
      disabled={studio.busy}
      title={t('compareModels.pickA', {
        model: modelLabel(decisionModels[studio.compareDecisionA]),
      })}
      onclick={() => studio.openModelPicker('model', 'decision-a')}
    >
      <span class="slot-badge">A</span>{modelLabel(decisionModels[studio.compareDecisionA])}
    </button>
    <span class="hint vs-label">vs</span>
    <button
      type="button"
      class="button"
      disabled={studio.busy}
      title={t('compareModels.pickB', {
        model: modelLabel(decisionModels[studio.compareDecisionB]),
      })}
      onclick={() => studio.openModelPicker('model', 'decision-b')}
    >
      <span class="slot-badge">B</span>{modelLabel(decisionModels[studio.compareDecisionB])}
    </button>
    {#if studio.waiting}
      <button type="button" class="button end" onclick={() => studio.stop()}>
        <Square size={14} />{t('common.stop')}
      </button>
    {:else}
      <button
        type="button"
        class="primary end"
        disabled={studio.busy || studio.checking}
        onclick={() => studio.requestDecisionCompare()}
      >
        <Play size={15} />{t('compareModels.button')}
      </button>
    {/if}
  </div>
  {#if studio.waiting}<p role="status" class="hint">{studio.progress}</p>{/if}
  {#if a && b}
    <div class="compare-grid compare-head">
      <div>
        <strong>{t('compare.sharedInput')}</strong>
        <p class="hint">
          {sameInput(a.payload.input, b.payload.input)
            ? t('compare.sameInput')
            : t('compare.changedInput')}
        </p>
      </div>
      {@render header(a, true)}
      {@render header(b, false)}
    </div>
    {#each ids as id}
      {@const q1 = Object.hasOwn(a.payload.questions, id) ? a.payload.questions[id] : undefined}
      {@const q2 = Object.hasOwn(b.payload.questions, id) ? b.payload.questions[id] : undefined}
      {@const same = q1 && q2 && JSON.stringify(q1) === JSON.stringify(q2)}
      {@const a1 = Object.hasOwn(a.response.answers, id) ? a.response.answers[id] : undefined}
      {@const a2 = Object.hasOwn(b.response.answers, id) ? b.response.answers[id] : undefined}
      <div class="compare-grid compare-row">
        <div class="compare-label">
          <code>{id}</code>
          <p>{q1?.instructions ?? q2?.instructions}</p>
          {#if q1 && q2}
            {#if same && a1 && a2}
              <span class="comparison-info">{delta(a1, a2)}</span>
            {:else if !same}<span class="comparison-info changed">{t('compare.questionChanged')}</span>{/if}
          {/if}
        </div>
        {#each [a, b] as _, i}
          {@const q = i === 0 ? q1 : q2}
          {@const answer = i === 0 ? a1 : a2}
          <div
            class={'compare-answer ' + q?.type}
            data-run={i === 0 ? t('compare.runA') : t('compare.runB')}
          >
            {#if q && answer}
              <div class="row result-title">
                <span class={'kind ' + q.type}>{kinds[q.type]}</span>
                {#if answer.type !== 'refusal' && answer.confidence !== undefined}<span
                    class="end confidence"
                  >
                    {t('results.confidence', { value: percent(answer.confidence) })}
                  </span>{/if}
              </div>
              {#if !same}<p class="hint">{q.instructions}</p>{/if}
              <AnswerGraphic {answer} question={q} />
            {:else}<span class="hint">{t('compare.missingQuestion')}</span>{/if}
          </div>
        {/each}
      </div>
    {/each}
  {:else}
    <div class="blank compare-empty">
      <Columns2 size={38} strokeWidth={1.4} />
      <h3>{history.length ? t('compare.missingRun') : t('compare.emptyTitle')}</h3>
      <p>{t('compare.emptyHint')}</p>
      <button
        class="primary"
        disabled={studio.busy || studio.checking}
        onclick={() => studio.run(history.length ? 1 : 2)}
      >
        <Play size={16} />{history.length ? t('compare.runAgain') : t('compare.runTwice')}
      </button>
    </div>
  {/if}
  {#if history.length}
    <div class="history-heading row">
      <h3>{t('compare.historyHeading')}</h3>
      <span class="hint">{t('compare.historyLimit')}</span>
    </div>
    <div class="history-table">
      <table>
        <thead>
          <tr>
            <th>{t('compare.colRun')}</th><th>{t('compare.colTime')}</th><th
              >{t('compare.colDuration')}</th
            ><th>{t('compare.colTokens')}</th><th>{t('compare.colDecisions')}</th><th
              aria-label={t('compare.colActionAria')}
            ></th>
          </tr>
        </thead>
        <tbody>
          {#each [...history].reverse() as r}
            <tr>
              <td>{r.seq}</td><td>{time(r.at)}</td><td>{duration(r.durationMs)}</td><td>
                {tokens(r) ?? '—'}
              </td>
              <td class="history-values">
                <div>
                  {Object.entries(r.response.answers)
                    .slice(0, 5)
                    .map(([key, v]) => key + ' · ' + verdict(v))
                    .join('  /  ')}{Object.keys(r.response.answers).length > 5 ? '…' : ''}
                </div>
              </td>
              <td>
                <button
                  class="plain"
                  disabled={studio.busy}
                  aria-label={t('compare.openRunAria', { seq: r.seq })}
                  onclick={() => inspect(r.seq)}
                >
                  {t('common.open')} <ArrowUpRight size={14} />
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
