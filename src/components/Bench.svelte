<script lang="ts">
  import { ArrowDownToLine, BookOpen, Check, Flag, Play, Plus, Square, Trash2 } from '@lucide/svelte'
  import {
    checkCase,
    MAX_BENCH_BYTES,
    MAX_CASES,
    measure,
    readSuite,
    sameSuite,
    type BenchRun,
  } from '../lib/bench'
  import { clone, duration, kinds, percent, shortError, verdict, type Expected } from '../lib/decision'
  import { intlLocale, t } from '../lib/i18n'
  import { aggregateBillingSummary } from '../lib/usage'
  import { decisionModels, type DecisionModel } from '../lib/models'
  import { modelLabel, providerLabel } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'
  import Select from './Select.svelte'

  let { studio }: { studio: Studio } = $props()
  const bench = $derived(studio.bench)
  const suite = $derived(bench.suite)
  const run = $derived(bench.run)
  const baseline = $derived(bench.baseline)
  const selectedModel = $derived(decisionModels[bench.model])
  const selectedProvider = $derived(providerLabel(selectedModel.provider))
  const compare = $derived(
    run && baseline && run.status === 'complete' && sameSuite(run.suite, baseline.suite),
  )
  const currentStats = $derived(run ? measure(run) : undefined)
  const baseStats = $derived(baseline ? measure(baseline) : undefined)
  const currentBilling = $derived(
    run
      ? aggregateBillingSummary(
          run.results.filter((entry) => 'output' in entry).map((entry) => entry.output.response.usage),
        )
      : undefined,
  )
  const baseBilling = $derived(
    baseline
      ? aggregateBillingSummary(
          baseline.results
            .filter((entry) => 'output' in entry)
            .map((entry) => entry.output.response.usage),
        )
      : undefined,
  )
  const matchesDraft = $derived(run && sameSuite(run.suite, suite))
  let active = $state('')
  const item = $derived(suite.cases.find((test) => test.id === active) ?? suite.cases[0])
  let picker: HTMLInputElement
  let confirm = $state<'run' | 'baseline' | null>(null)
  let importing = $state(false)
  let error = $state('')
  const locked = $derived(studio.busy || importing)

  async function importSuite(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file || studio.busy) return
    error = ''
    importing = true
    try {
      if (file.size > MAX_BENCH_BYTES) throw Error(t('benchLib.error.size'))
      bench.suite = readSuite(JSON.parse(await file.text()), false)
      active = ''
    } catch (err) {
      error = shortError(err)
    } finally {
      importing = false
    }
  }

  function addCase() {
    let index = 1
    const used = new Set(suite.cases.map((test) => test.id))
    const prefix = t('bench.newCasePrefix')
    while (used.has(prefix + index)) index++
    active = prefix + index
    suite.cases.push({ id: active, input: '', expected: {} })
  }

  function setExpected(id: string, value: string) {
    if (!value) delete item.expected[id]
    else item.expected = { ...item.expected, [id]: JSON.parse(value) as Expected }
  }

  function prepareRun() {
    error = ''
    try {
      readSuite(clone(suite))
      confirm = 'run'
    } catch (err) {
      error = shortError(err)
    }
  }

  function saveBaseline() {
    if (run?.status !== 'complete') return
    bench.baseline = clone(run)
    confirm = null
    studio.toast(t('bench.toastBaselineSaved'))
  }

  function runLabel(entry: BenchRun) {
    return (
      modelLabel(decisionModels[entry.model]) +
      ' · ' +
      new Date(entry.startedAt).toLocaleString(intlLocale())
    )
  }

  function resultLabel(check: ReturnType<typeof checkCase>[number]) {
    const { answer } = check
    if (!answer) return t('bench.resultNoAnswer')
    if (answer.type === 'score') {
      const top = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1])
      return top.length && top[0][1] > (top[1]?.[1] ?? 0)
        ? t('bench.resultLevel', { level: top[0][0], average: verdict(answer) })
        : t('bench.resultLevelTie')
    }
    return verdict(answer)
  }

  function deltaLabel(delta: number) {
    if (delta === 0) return t('bench.sameMatches')
    const count = Math.abs(delta)
    if (delta > 0)
      return t(count === 1 ? 'bench.deltaOneMore' : 'bench.deltaManyMore', { count })
    return t(count === 1 ? 'bench.deltaOneLess' : 'bench.deltaManyLess', { count })
  }
</script>

<div class="workspace bench-workspace">
  <section class="pane bench-cases" aria-label={t('bench.casesAria')}>
    <div class="row pane-head">
      <h2>{t('bench.suite')}</h2>
      <button class="plain end" disabled={locked} onclick={() => picker.click()}>
        <ArrowDownToLine size={15} />{t('bench.importJson')}
      </button>
      <input type="file" accept=".json,application/json" hidden bind:this={picker} onchange={importSuite} />
    </div>
    <fieldset disabled={locked}>
      <label class="embedding-field bench-field">
        <span>{t('bench.suiteName')}</span>
        <input bind:value={suite.name} maxlength="120" />
      </label>
      <div class="embedding-field bench-field">
        <span>{t('bench.model')}</span>
        <Select
          label={t('bench.model')}
          value={bench.model}
          options={Object.entries(decisionModels).map(([id, model]) => ({
            value: id,
            label: modelLabel(model),
          }))}
          onchange={(value) => (bench.model = value as DecisionModel)}
        />
      </div>
      <div class="row bench-source">
        <span class="hint"
          >{Object.keys(suite.questions).length === 1
            ? t('bench.questionsOne', { count: Object.keys(suite.questions).length })
            : t('bench.questionsMany', { count: Object.keys(suite.questions).length })}</span
        >
        <button class="plain end" onclick={() => studio.useBenchQuestions()}>
          <BookOpen size={15} />{t('bench.useScenarioQuestions')}
        </button>
      </div>
      <div class="row bench-source">
        <h3>{t('bench.cases')}</h3>
        <button class="plain end" disabled={suite.cases.length >= MAX_CASES} onclick={addCase}>
          <Plus size={16} />{t('bench.addCase')}
        </button>
      </div>
      <div class="bench-case-list">
        {#each suite.cases as test (test.id)}
          <button class="media-case" aria-pressed={item?.id === test.id} onclick={() => (active = test.id)}>
            <span class="case-name">
              <strong>{test.id}</strong><small
                >{Object.keys(test.expected).length === 1
                  ? t('bench.checksOne', { count: Object.keys(test.expected).length })
                  : t('bench.checksMany', { count: Object.keys(test.expected).length })}</small
              >
            </span>
          </button>
        {/each}
      </div>
    </fieldset>
    {#if studio.waiting}
      <button class="button suite-button" onclick={() => studio.stop()}>
        <Square size={15} />{t('bench.stopBench')}
      </button>
      <p role="status" class="hint">{studio.progress}</p>
    {:else}
      <button class="primary suite-button" disabled={locked || studio.checking} onclick={prepareRun}>
        <Play size={16} />{t('bench.runBench')}
      </button>
      <p class="hint">
        {suite.cases.length === 1
          ? t('bench.callsOne', { count: suite.cases.length, provider: selectedProvider })
          : t('bench.callsMany', { count: suite.cases.length, provider: selectedProvider })}
      </p>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>

  <section class="pane bench-results" aria-label={t('bench.resultsAria')}>
    {#if item}
      <fieldset disabled={locked}>
        <div class="row pane-head">
          <h2>{t('bench.caseTitle', { id: item.id })}</h2>
          <button
            class="plain danger end"
            onclick={() => (suite.cases = suite.cases.filter((test) => test.id !== item.id))}
          >
            <Trash2 size={15} />{t('bench.removeCase')}
          </button>
        </div>
        <label class="embedding-field bench-field">
          <span>{t('bench.caseText')}</span>
          <textarea
            bind:value={item.input}
            rows="3"
            placeholder={t('bench.casePlaceholder')}></textarea>
        </label>
        <h3 class="bench-section-title">{t('bench.answerKey')}</h3>
        {#each Object.entries(suite.questions) as [id, question]}
          <div class="bench-key">
            <span>
              <small>{kinds[question.type]} · <code>{id}</code></small><strong>
                {question.instructions}
              </strong>
            </span>
            <Select
              label={t('bench.expectedLabel', { id })}
              value={Object.hasOwn(item.expected, id) ? JSON.stringify(item.expected[id]) : ''}
              options={[
                { value: '', label: t('bench.noExpected') },
                ...(question.type === 'noul'
                  ? [
                      { value: 'true', label: t('common.yes') },
                      { value: 'false', label: t('common.no') },
                    ]
                  : question.type === 'choice'
                    ? Object.keys(question.criteria).map((option) => ({
                        value: JSON.stringify(option),
                        label: option,
                      }))
                    : question.criteria.map((level, i) => ({
                        value: String(i),
                        label: i + ' · ' + level,
                      }))),
              ]}
              onchange={(value) => setExpected(id, value)}
            />
          </div>
        {/each}
      </fieldset>
    {/if}

    <div class="row bench-section-title">
      <h3>{t('bench.resultsBaseline')}</h3>
      <button
        class="plain end"
        disabled={locked || run?.status !== 'complete'}
        onclick={() => (baseline ? (confirm = 'baseline') : saveBaseline())}
      >
        <Flag size={15} />{baseline ? t('bench.replaceBaseline') : t('bench.saveBaseline')}
      </button>
    </div>
    {#if run && currentStats}
      {#if !matchesDraft}<p class="stale">
          {t('bench.suiteChanged')}
        </p>{/if}
      {#if baseline && !compare}
        <p class="hint">
          {t('bench.baselineComparableHint')}
        </p>
      {/if}
      <div class="bench-totals" class:paired={!!compare}>
        <section>
          <strong
            >{t('bench.currentRun')}{run.status === 'partial' ? ' · ' + t('bench.partial') : ''}</strong
          >
          <p class="hint">{runLabel(run)}</p>
          <div class="bench-stat">
            <b>{t('bench.correct', { matches: currentStats.matches, checks: currentStats.checks })}</b>
          </div>
          <p class="hint">
            {t('bench.totalsLine', {
              errors: currentStats.errors,
              refusals: currentStats.refusals,
              p50: currentStats.p50 === undefined ? '—' : duration(currentStats.p50),
            })}
          </p>
          {#if currentBilling}<p class="hint billing">{currentBilling}</p>{/if}
          {#if compare && baseStats}
            {@const delta = currentStats.matches - baseStats.matches}
            <p class="bench-delta" class:lower={delta < 0} class:tied={delta === 0}>
              {deltaLabel(delta)}
            </p>
          {/if}
        </section>
        {#if compare && baseline && baseStats}
          <section>
            <strong>{t('bench.baseline')}</strong>
            <p class="hint">{runLabel(baseline)}</p>
            <div class="bench-stat">
              <b>{t('bench.correct', { matches: baseStats.matches, checks: baseStats.checks })}</b>
            </div>
            <p class="hint">
              {t('bench.baselineLine', {
                errors: baseStats.errors,
                refusals: baseStats.refusals,
                p50: baseStats.p50 === undefined ? '—' : duration(baseStats.p50),
              })}
            </p>
            {#if baseBilling}<p class="hint billing">{baseBilling}</p>{/if}
          </section>
        {/if}
      </div>
      <div class="bench-detail">
        {#each run.suite.cases as test}
          {@const result = run.results.find((entry) => entry.id === test.id)}
          {@const checks = checkCase(test, result)}
          {@const previous =
            compare && baseline
              ? checkCase(
                  test,
                  baseline.results.find((entry) => entry.id === test.id),
                )
              : undefined}
          <details>
            <summary>
              <strong>{test.id}</strong><span>
                {result ? checks.filter((check) => check.matches).length + '/' + checks.length : t('bench.pending')}
              </span>
            </summary>
            {#if result && 'error' in result}<p class="error">{result.error}</p>{/if}
            {#each checks as check, i}
              <div class="bench-verdict">
                <strong>{check.id}</strong>
                <span>
                  {t('bench.expected', {
                    value:
                      typeof check.expected === 'boolean'
                        ? check.expected
                          ? t('common.yes')
                          : t('common.no')
                        : check.expected,
                  })}
                </span>
                <span>
                  {t('bench.actual', {
                    value: resultLabel(check),
                    pYes:
                      check.answer?.type === 'noul'
                        ? t('bench.pYes', { value: percent(check.answer.noul) })
                        : '',
                  })}
                </span>
                {#if previous}<span>{t('bench.baselineLabel', { value: resultLabel(previous[i]) })}</span
                  >{/if}
                {#if check.matches}<span class="bench-pass row">
                    <Check size={14} />{t('bench.matches')}
                  </span>{:else if check.answer}<span class="danger">{t('bench.diverged')}</span>{/if}
              </div>
            {/each}
          </details>
        {/each}
      </div>
    {:else}
      <p class="hint">
        {t('bench.emptyHint')}
      </p>
    {/if}
  </section>
</div>

{#if confirm}
  <Dialog
    title={confirm === 'run' ? t('bench.confirmRunTitle') : t('bench.confirmBaselineTitle')}
    close={() => (confirm = null)}
  >
    <p>
      {confirm === 'run'
        ? suite.cases.length === 1
          ? t('bench.confirmRunOne', {
              count: suite.cases.length,
              model: selectedModel.name,
              provider: selectedProvider,
            })
          : t('bench.confirmRunMany', {
              count: suite.cases.length,
              model: selectedModel.name,
              provider: selectedProvider,
            })
        : t('bench.confirmBaselineBody')}
    </p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={() => (confirm = null)}>{t('common.cancel')}</button>
      <button
        class="primary"
        onclick={() => {
          if (confirm === 'baseline') saveBaseline()
          else {
            confirm = null
            void studio.runBench()
          }
        }}
      >
        {confirm === 'run' ? t('bench.confirmRun') : t('bench.confirmReplace')}
      </button>
    </div>
  </Dialog>
{/if}
