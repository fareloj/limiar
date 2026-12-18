<script lang="ts">
  import { ArrowUpRight, ChevronDown, Columns2, Play, Trash2 } from '@lucide/svelte'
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
  import type { Studio } from '../lib/studio.svelte'
  import { decisionModels } from '../lib/models'
  import AnswerGraphic from './AnswerGraphic.svelte'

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
  function changeColumn(event: Event, first: boolean) {
    const value = Number((event.target as HTMLSelectElement).value)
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
      return (y.noul > x.noul ? '+' : '') + decimal(100 * (y.noul - x.noul)) + ' p.p. em Sim'
    }
    if (x.type === 'score' && y.type === 'score')
      return (y.score > x.score ? '+' : '') + decimal(y.score - x.score) + ' na média'
    if (x.type === 'choice' && y.type === 'choice')
      return x.choice === y.choice ? 'Mesma escolha' : 'Escolha diferente'
    return ''
  }
</script>

{#snippet header(r: Run, first: boolean)}
  <div>
    <label class="compare-select">
      <span>{first ? 'A' : 'B'}</span>
      <select
        aria-label={'Execução ' + (first ? 'A' : 'B')}
        value={r.seq}
        disabled={studio.busy}
        onchange={(e) => changeColumn(e, first)}
      >
        {#each [...history].reverse() as item}
          <option value={item.seq}>Execução {item.seq} · {time(item.at)}</option>
        {/each}
      </select>
      <ChevronDown size={16} />
    </label>
    <div class="row compare-meta">
      <strong>{decisionModels[r.payload.model].name}</strong><span>·</span>
      <span>{duration(r.durationMs)}</span>
      {#if tokens(r) !== undefined}<span>·</span><span>
          {tokens(r)?.toLocaleString('pt-BR')} tokens
        </span>{/if}
      <button class="plain end" disabled={studio.busy} onclick={() => inspect(r.seq)}>
        Inspecionar<ArrowUpRight size={15} />
      </button>
    </div>
  </div>
{/snippet}

<section class="single-pane compare" aria-label="Comparar execuções">
  <div class="row compare-title">
    <h2>Comparar execuções</h2>
    <span class="count">{history.length}</span>
    {#if history.length}<button
        class="plain danger end"
        disabled={studio.busy}
        onclick={() => (studio.modal = 'clear-history')}
      >
        <Trash2 size={15} />Limpar histórico
      </button>{/if}
  </div>
  {#if studio.waiting}<p role="status" class="hint">{studio.progress}</p>{/if}
  {#if a && b}
    <div class="compare-grid compare-head">
      <div>
        <strong>Entrada compartilhada</strong>
        <p class="hint">
          {sameInput(a.payload.input, b.payload.input)
            ? 'Idêntica nos dois testes'
            : 'O conteúdo mudou entre os testes'}
        </p>
      </div>
      {@render header(a, true)}
      {@render header(b, false)}
    </div>
    {#each ids as id}
      {@const q1 = Object.hasOwn(a.payload.questions, id) ? a.payload.questions[id] : undefined}
      {@const q2 = Object.hasOwn(b.payload.questions, id) ? b.payload.questions[id] : undefined}
      {@const same = q1 && q2 && JSON.stringify(q1) === JSON.stringify(q2)}
      <div class="compare-grid compare-row">
        <div class="compare-label">
          <code>{id}</code>
          <p>{q1?.instructions ?? q2?.instructions}</p>
          {#if q1 && q2}
            {#if same}
              <span class="comparison-info">{delta(a.response.answers[id], b.response.answers[id])}</span>
            {:else}<span class="comparison-info changed">Pergunta ou critérios alterados</span>{/if}
          {/if}
        </div>
        {#each [a, b] as r, i}
          {@const q = i === 0 ? q1 : q2}
          {@const answer = r.response.answers[id]}
          <div class={'compare-answer ' + q?.type}>
            {#if q && answer}
              <div class="row result-title">
                <span class={'kind ' + q.type}>{kinds[q.type]}</span>
                {#if answer.type !== 'refusal' && answer.confidence !== undefined}<span
                    class="end confidence"
                  >
                    Confiança de {percent(answer.confidence)}
                  </span>{/if}
              </div>
              {#if !same}<p class="hint">{q.instructions}</p>{/if}
              <AnswerGraphic {answer} question={q} />
            {:else}<span class="hint">Pergunta ausente</span>{/if}
          </div>
        {/each}
      </div>
    {/each}
  {:else}
    <div class="blank compare-empty">
      <Columns2 size={38} strokeWidth={1.4} />
      <h3>{history.length ? 'Falta uma execução' : 'Teste o mesmo cenário duas vezes'}</h3>
      <p>Compare respostas, probabilidades e tempo lado a lado. Cada execução faz uma chamada ao Go.</p>
      <button
        class="primary"
        disabled={studio.busy || studio.checking}
        onclick={() => studio.run(history.length ? 1 : 2)}
      >
        <Play size={16} />{history.length ? 'Executar novamente' : 'Executar 2 vezes'}
      </button>
    </div>
  {/if}
  {#if history.length}
    <div class="history-heading row">
      <h3>Histórico da sessão</h3>
      <span class="hint">Até 30 execuções</span>
    </div>
    <div class="history-table">
      <table>
        <thead>
          <tr>
            <th>Execução</th><th>Horário</th><th>Tempo</th><th>Tokens</th><th>Decisões</th><th
              aria-label="Ação"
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
                  aria-label={'Abrir execução ' + r.seq}
                  onclick={() => inspect(r.seq)}
                >
                  Abrir <ArrowUpRight size={14} />
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
