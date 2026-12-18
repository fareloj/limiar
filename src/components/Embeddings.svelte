<script lang="ts">
  import { Braces, Clock3, Layers3, Play, Plus, RotateCcw, Square, X } from '@lucide/svelte'
  import { duration } from '../lib/decision'
  import {
    cosine,
    dimensions,
    EMBEDDING_ENDPOINT,
    EMBEDDING_MODEL,
    exampleEmbedding,
  } from '../lib/embedding'
  import type { Studio } from '../lib/studio.svelte'
  import JsonBlock from './JsonBlock.svelte'

  let { studio }: { studio: Studio } = $props()
  const draft = $derived(studio.embedding)
  const run = $derived(studio.embeddingRun)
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
      (draft.dimensions !== run.dimensions ||
        JSON.stringify([draft.query, ...draft.items].map((text) => text.trim())) !==
          JSON.stringify(run.input)),
  )
  let showJson = $state(false)
  let inspected = $state(0)
  const inspectedIndex = $derived(inspected < (run?.vectors.length ?? 0) ? inspected : 0)
  const scoreFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
</script>

<div class="workspace embeddings-workspace">
  <section class="pane embedding-edit" aria-label="Entradas de embeddings">
    <div class="row pane-head">
      <h2>Consulta e textos</h2>
      <button
        class="plain end"
        disabled={studio.busy}
        onclick={() => (studio.embedding = exampleEmbedding())}
      >
        <RotateCcw size={15} />Carregar exemplo
      </button>
    </div>
    <fieldset disabled={studio.busy}>
      <label class="embedding-field">
        <span>Consulta</span>
        <textarea
          bind:value={draft.query}
          rows="2"
          maxlength="8192"
          placeholder="O que você quer encontrar?"></textarea>
      </label>
      <div class="row corpus-heading">
        <h3>Textos de comparação</h3>
        <button class="plain end" disabled={draft.items.length >= 8} onclick={() => draft.items.push('')}>
          <Plus size={16} />Adicionar texto
        </button>
      </div>
      {#each draft.items as _, i}
        <div class="corpus-item">
          <label class="embedding-field">
            <span>Texto {i + 1}</span>
            <textarea
              rows="2"
              maxlength="8192"
              bind:value={draft.items[i]}
              placeholder="Digite ou cole um trecho."></textarea>
          </label>
          {#if draft.items.length > 1}
            <button
              class="icon mini danger-hover"
              aria-label={'Remover texto ' + (i + 1)}
              onclick={() => draft.items.splice(i, 1)}
            >
              <X size={16} />
            </button>
          {/if}
        </div>
      {/each}
    </fieldset>
    <div class="row embedding-actions">
      <label class="row">
        Dimensões
        <select bind:value={draft.dimensions} disabled={studio.busy}>
          {#each dimensions as dimension}<option value={dimension}>
              {dimension.toLocaleString('pt-BR')}
            </option>{/each}
        </select>
      </label>
      {#if studio.waiting}
        <button class="button end" onclick={() => studio.stop()}><Square size={15} />Parar</button>
      {:else}
        <button
          class="primary end"
          onclick={() => studio.runEmbeddings()}
          disabled={studio.busy || studio.checking}
        >
          <Play size={16} />Gerar embeddings
        </button>
      {/if}
    </div>
  </section>
  <section class="pane embedding-results" aria-label="Resultados de embeddings" aria-busy={studio.waiting}>
    <div class="row pane-head">
      <h2>Resultados</h2>
      {#if run}
        <div class="segmented end" role="group" aria-label="Formato dos embeddings">
          <button aria-pressed={!showJson} onclick={() => (showJson = false)}>Ranking</button>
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
        <span>{run.vectors.length} vetores</span><span>
          {run.dimensions.toLocaleString('pt-BR')} dimensões
        </span>
        <span class="row end"><Clock3 size={15} />{duration(run.durationMs)}</span>
        {#if run.usage?.prompt_tokens ?? run.usage?.total_tokens}
          <span>
            {(run.usage?.prompt_tokens ?? run.usage?.total_tokens)?.toLocaleString('pt-BR')} tokens
          </span>
        {/if}
      </div>
      {#if changed}<p class="stale">
          Os textos ou as dimensões mudaram. Estes resultados são da última execução.
        </p>{/if}
      {#if showJson}
        <JsonBlock
          value={{
            model: EMBEDDING_MODEL,
            input: run.input,
            dimensions: run.dimensions,
            encoding_format: 'float',
          }}
          label="Requisição de embeddings"
        />
        <label class="row inspect-vector">
          Vetor
          <select
            value={inspectedIndex}
            onchange={(event) => (inspected = Number(event.currentTarget.value))}
          >
            {#each run.vectors as _, i}<option value={i}>
                {i === 0 ? 'Consulta' : 'Texto ' + i}
              </option>{/each}
          </select>
        </label>
        <JsonBlock value={run.vectors[inspectedIndex]} label="Vetor completo" />
      {:else}
        <p class="hint cosine-caption">
          Similaridade de cosseno de −1 a 1. Quanto maior, mais próximas as representações.
        </p>
        <ol class="embedding-rank">
          {#each ranked as item (item.index)}
            <li>
              <div class="row">
                <strong>Texto {item.index}</strong>
                <button
                  class="plain end"
                  aria-label={'Inspecionar vetor do texto ' + item.index}
                  onclick={() => {
                    inspected = item.index
                    showJson = true
                  }}
                >
                  <Braces size={15} />Vetor
                </button>
                <strong class="cosine-value">{scoreFormat.format(item.score)}</strong>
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
        <h3>Compare a consulta com seus textos</h3>
        <p>Gere os vetores em uma chamada para ver quais trechos ficaram mais próximos da consulta.</p>
      </div>
    {/if}
    <code class="embedding-endpoint" title={EMBEDDING_ENDPOINT}>{EMBEDDING_MODEL}</code>
  </section>
</div>
