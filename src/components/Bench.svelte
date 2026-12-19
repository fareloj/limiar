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
  import { decisionModels, type DecisionModel } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'
  import Select from './Select.svelte'

  let { studio }: { studio: Studio } = $props()
  const bench = $derived(studio.bench)
  const suite = $derived(bench.suite)
  const run = $derived(bench.run)
  const baseline = $derived(bench.baseline)
  const compare = $derived(
    run && baseline && run.status === 'complete' && sameSuite(run.suite, baseline.suite),
  )
  const currentStats = $derived(run ? measure(run) : undefined)
  const baseStats = $derived(baseline ? measure(baseline) : undefined)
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
      if (file.size > MAX_BENCH_BYTES) throw Error('A suíte excede 8 MiB.')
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
    while (used.has('caso-' + index)) index++
    active = 'caso-' + index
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
    studio.toast('Baseline salvo no workspace atual.')
  }

  function runLabel(entry: BenchRun) {
    return decisionModels[entry.model].name + ' · ' + new Date(entry.startedAt).toLocaleString('pt-BR')
  }

  function resultLabel(check: ReturnType<typeof checkCase>[number]) {
    const { answer } = check
    if (!answer) return 'Sem resposta'
    if (answer.type === 'score') {
      const top = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1])
      return top.length && top[0][1] > (top[1]?.[1] ?? 0)
        ? 'Nível ' + top[0][0] + ' · média ' + verdict(answer)
        : 'Empate entre níveis'
    }
    return verdict(answer)
  }
</script>

<div class="workspace bench-workspace">
  <section class="pane bench-cases" aria-label="Suíte e casos da Bancada">
    <div class="row pane-head">
      <h2>Suíte de texto</h2>
      <button class="plain end" disabled={locked} onclick={() => picker.click()}>
        <ArrowDownToLine size={15} />Importar JSON
      </button>
      <input type="file" accept=".json,application/json" hidden bind:this={picker} onchange={importSuite} />
    </div>
    <fieldset disabled={locked}>
      <label class="embedding-field bench-field">
        <span>Nome da suíte</span>
        <input bind:value={suite.name} maxlength="120" />
      </label>
      <div class="embedding-field bench-field">
        <span>Modelo da Bancada</span>
        <Select
          label="Modelo da Bancada"
          value={bench.model}
          options={Object.entries(decisionModels).map(([id, model]) => ({
            value: id,
            label: model.name,
          }))}
          onchange={(value) => (bench.model = value as DecisionModel)}
        />
      </div>
      <div class="row bench-source">
        <span class="hint">{Object.keys(suite.questions).length} perguntas</span>
        <button class="plain end" onclick={() => studio.useBenchQuestions()}>
          <BookOpen size={15} />Usar perguntas do cenário
        </button>
      </div>
      <div class="row bench-source">
        <h3>Casos</h3>
        <button class="plain end" disabled={suite.cases.length >= MAX_CASES} onclick={addCase}>
          <Plus size={16} />Adicionar caso
        </button>
      </div>
      <div class="bench-case-list">
        {#each suite.cases as test (test.id)}
          <button class="media-case" aria-pressed={item?.id === test.id} onclick={() => (active = test.id)}>
            <span class="case-name">
              <strong>{test.id}</strong><small>{Object.keys(test.expected).length} verificações</small>
            </span>
          </button>
        {/each}
      </div>
    </fieldset>
    {#if studio.waiting}
      <button class="button suite-button" onclick={() => studio.stop()}>
        <Square size={15} />Parar Bancada
      </button>
      <p role="status" class="hint">{studio.progress}</p>
    {:else}
      <button class="primary suite-button" disabled={locked || studio.checking} onclick={prepareRun}>
        <Play size={16} />Executar Bancada
      </button>
      <p class="hint">{suite.cases.length} {suite.cases.length === 1 ? 'chamada' : 'chamadas'} ao Go.</p>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>

  <section class="pane bench-results" aria-label="Gabarito e resultados da Bancada">
    {#if item}
      <fieldset disabled={locked}>
        <div class="row pane-head">
          <h2>Caso {item.id}</h2>
          <button
            class="plain danger end"
            onclick={() => (suite.cases = suite.cases.filter((test) => test.id !== item.id))}
          >
            <Trash2 size={15} />Remover caso
          </button>
        </div>
        <label class="embedding-field bench-field">
          <span>Texto do caso</span>
          <textarea
            bind:value={item.input}
            rows="3"
            placeholder="Escreva a entrada compartilhada pelas perguntas."></textarea>
        </label>
        <h3 class="bench-section-title">Gabarito</h3>
        {#each Object.entries(suite.questions) as [id, question]}
          <div class="bench-key">
            <span>
              <small>{kinds[question.type]} · <code>{id}</code></small><strong>
                {question.instructions}
              </strong>
            </span>
            <Select
              label={'Resposta esperada · ' + id}
              value={Object.hasOwn(item.expected, id) ? JSON.stringify(item.expected[id]) : ''}
              options={[
                { value: '', label: 'Sem gabarito' },
                ...(question.type === 'noul'
                  ? [
                      { value: 'true', label: 'Sim' },
                      { value: 'false', label: 'Não' },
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
      <h3>Resultados e baseline</h3>
      <button
        class="plain end"
        disabled={locked || run?.status !== 'complete'}
        onclick={() => (baseline ? (confirm = 'baseline') : saveBaseline())}
      >
        <Flag size={15} />{baseline ? 'Substituir baseline' : 'Salvar como baseline'}
      </button>
    </div>
    {#if run && currentStats}
      {#if !matchesDraft}<p class="stale">
          A suíte mudou. Os resultados abaixo usam a versão executada anteriormente.
        </p>{/if}
      {#if baseline && !compare}
        <p class="hint">
          O baseline é comparável quando uma execução completa usa os mesmos casos, perguntas e gabaritos.
        </p>
      {/if}
      <div class="bench-totals" class:paired={!!compare}>
        <section>
          <strong>Execução atual{run.status === 'partial' ? ' · parcial' : ''}</strong>
          <p class="hint">{runLabel(run)}</p>
          <div class="bench-stat"><b>{currentStats.matches}/{currentStats.checks}</b> acertos</div>
          <p class="hint">
            {currentStats.errors} erros · {currentStats.refusals} recusas · p50 (mediana) {currentStats.p50 ===
            undefined
              ? '—'
              : duration(currentStats.p50)}
          </p>
          {#if compare && baseStats}
            {@const delta = currentStats.matches - baseStats.matches}
            <p class="bench-delta" class:lower={delta < 0} class:tied={delta === 0}>
              {delta === 0
                ? 'Mesmo total de acertos'
                : Math.abs(delta) +
                  (Math.abs(delta) === 1 ? ' acerto ' : ' acertos ') +
                  (delta > 0 ? 'a mais' : 'a menos') +
                  ' que o baseline'}
            </p>
          {/if}
        </section>
        {#if compare && baseline && baseStats}
          <section>
            <strong>Baseline</strong>
            <p class="hint">{runLabel(baseline)}</p>
            <div class="bench-stat"><b>{baseStats.matches}/{baseStats.checks}</b> acertos</div>
            <p class="hint">
              {baseStats.errors} erros · {baseStats.refusals} recusas · p50 {baseStats.p50 === undefined
                ? '—'
                : duration(baseStats.p50)}
            </p>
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
                {result ? checks.filter((check) => check.matches).length + '/' + checks.length : 'Pendente'}
              </span>
            </summary>
            {#if result && 'error' in result}<p class="error">{result.error}</p>{/if}
            {#each checks as check, i}
              <div class="bench-verdict">
                <strong>{check.id}</strong>
                <span>
                  Esperado · {typeof check.expected === 'boolean'
                    ? check.expected
                      ? 'Sim'
                      : 'Não'
                    : check.expected}
                </span>
                <span>
                  Atual · {resultLabel(check)}{check.answer?.type === 'noul'
                    ? ' · P(Sim) ' + percent(check.answer.noul)
                    : ''}
                </span>
                {#if previous}<span>Baseline · {resultLabel(previous[i])}</span>{/if}
                {#if check.matches}<span class="bench-pass row">
                    <Check size={14} />Confere
                  </span>{:else if check.answer}<span class="danger">Divergiu</span>{/if}
              </div>
            {/each}
          </details>
        {/each}
      </div>
    {:else}
      <p class="hint">
        Execute a suíte para comparar as decisões com o gabarito. Uma execução completa pode virar baseline.
      </p>
    {/if}
  </section>
</div>

{#if confirm}
  <Dialog
    title={confirm === 'run' ? 'Executar a Bancada?' : 'Substituir o baseline?'}
    close={() => (confirm = null)}
  >
    <p>
      {confirm === 'run'
        ? 'Serão feitas ' +
          suite.cases.length +
          ' chamadas ao OpenCode Go com ' +
          decisionModels[bench.model].name +
          '.'
        : 'A execução atual vai ocupar o lugar do baseline anterior neste workspace.'}
    </p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={() => (confirm = null)}>Cancelar</button>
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
        {confirm === 'run' ? 'Confirmar execução' : 'Substituir baseline'}
      </button>
    </div>
  </Dialog>
{/if}
