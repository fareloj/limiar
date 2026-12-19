<script lang="ts">
  import { BookOpen, Clock3, Layers3, SlidersHorizontal, Sparkles } from '@lucide/svelte'
  import { embeddingModels } from '../lib/embedding'
  import { decisionModels } from '../lib/models'
  import {
    AA_INDEX_VERSION,
    AA_LEADERBOARD_URL,
    decisionDocs,
    decisionLatency,
    decisionLatencyRanks,
    decisionQualityNote,
    docsUpdatedAt,
    embeddingDocs,
    embeddingQualityNote,
    llmDocs,
  } from '../lib/model-docs'

  let decisionSort = $state<'quality' | 'latency'>('quality')

  const scoredLlms = $derived(
    llmDocs.filter((item) => item.aaIndex !== null).sort((a, b) => (b.aaIndex ?? 0) - (a.aaIndex ?? 0)),
  )
  const unscoredLlms = $derived(
    llmDocs.filter((item) => item.aaIndex === null).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  )
  const orderedEmbeddings = $derived([...embeddingDocs].sort((a, b) => a.qualityRank - b.qualityRank))
  const orderedDecisions = $derived(
    [...decisionDocs].sort((a, b) =>
      decisionSort === 'quality' ? a.qualityRank - b.qualityRank : a.latencyMs - b.latencyMs,
    ),
  )

  const decimal = (value: number) =>
    value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const price = (value: number) =>
    value.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })
  const context = (tokens: number) =>
    tokens >= 1_000_000
      ? (tokens / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi'
      : (tokens / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil'
</script>

<section class="single-pane docs-page" aria-label="Documentação de modelos">
  <header class="docs-head">
    <span class="docs-eyebrow">Referência do laboratório</span>
    <h2>Modelos do Limiar</h2>
    <p class="hint">
      Cards de todos os modelos disponíveis via OpenCode Go. Use esta página para comparar os LLMs da
      Conversa, os modelos de embedding e os modelos de decisão antes de escolher.
    </p>
    <p class="docs-updated">Atualizado em {docsUpdatedAt}</p>
  </header>

  <section class="docs-section" aria-labelledby="docs-llms-title">
    <div class="row docs-section-head">
      <h3 id="docs-llms-title"><Sparkles size={19} />LLMs</h3>
      <span class="docs-source">Artificial Analysis Intelligence Index {AA_INDEX_VERSION}</span>
    </div>
    <p class="hint">
      Modelos de texto da Conversa LLM ordenados pelo índice de inteligência do Artificial Analysis;
      maior é melhor. A variante avaliada pelo AA aparece em cada card.
    </p>
    <div class="docs-cards">
      {#each scoredLlms as item, index (item.model)}
        <article class="model-card docs-card" data-model={item.model}>
          <div class="row docs-card-top">
            <span class="docs-rank">#{index + 1}</span><span class="docs-kind">LLM</span>
            <code class="end">{item.model}</code>
          </div>
          <div class="docs-card-title">
            <strong>{item.name}</strong>
            <p class="hint">{item.description}</p>
          </div>
          <div class="docs-metric">
            <strong>{decimal(item.aaIndex ?? 0)}</strong>
            <span>AA Intelligence Index {AA_INDEX_VERSION}</span>
          </div>
          <small class="docs-foot">
            {item.protocol} · via OpenCode Go{#if item.aaVariant} · variante AA: {item.aaVariant}{/if}
          </small>
        </article>
      {/each}
    </div>
    {#if unscoredLlms.length}
      <div class="docs-unscored-head">
        <h4>Sem nota no AA Intelligence Index {AA_INDEX_VERSION}</h4>
        <span class="hint">não aparecem com Intelligence Index no leaderboard consultado</span>
      </div>
      <div class="docs-cards">
        {#each unscoredLlms as item (item.model)}
          <article class="model-card docs-card docs-card-muted" data-model={item.model}>
            <div class="row docs-card-top">
              <span class="docs-rank docs-rank-muted">—</span><span class="docs-kind">LLM</span>
              <code class="end">{item.model}</code>
            </div>
            <div class="docs-card-title">
              <strong>{item.name}</strong>
              <p class="hint">{item.description}</p>
            </div>
            <div class="docs-metric docs-metric-empty">
              <strong>Sem nota</strong><span>AA Intelligence Index {AA_INDEX_VERSION}</span>
            </div>
            <small class="docs-foot">{item.protocol} · via OpenCode Go</small>
          </article>
        {/each}
      </div>
    {/if}
    <p class="docs-note">
      Fonte: <code>{AA_LEADERBOARD_URL}</code> · consultado em {docsUpdatedAt}. O índice pode variar
      conforme a variante e o esforço de raciocínio avaliados pelo Artificial Analysis.
    </p>
  </section>

  <section class="docs-section" aria-labelledby="docs-embeddings-title">
    <div class="row docs-section-head">
      <h3 id="docs-embeddings-title"><Layers3 size={19} />Embeddings</h3>
      <span class="docs-source">Melhor → pior</span>
    </div>
    <p class="hint">{embeddingQualityNote}</p>
    <div class="docs-cards">
      {#each orderedEmbeddings as item (item.model)}
        <article class="model-card docs-card" data-model={item.model}>
          <div class="row docs-card-top">
            <span class="docs-rank">#{item.qualityRank}</span><span class="docs-kind">Embedding</span>
            <code class="end">{item.model}</code>
          </div>
          <div class="docs-card-title">
            <strong>{embeddingModels[item.model].name}</strong>
            <p class="hint">{item.summary}</p>
          </div>
          <div class="docs-metric">
            <strong>#{item.qualityRank}</strong><span>ordem de qualidade</span>
          </div>
          <small class="docs-foot">
            {item.dimensions} · {price(item.pricePerMillion)} / 1M tokens de entrada
          </small>
        </article>
      {/each}
    </div>
  </section>

  <section class="docs-section" aria-labelledby="docs-decisions-title">
    <div class="row docs-section-head docs-decisions-head">
      <h3 id="docs-decisions-title"><SlidersHorizontal size={19} />Decisão</h3>
      <div class="segmented end" role="group" aria-label="Ordenar modelos de decisão">
        <button aria-pressed={decisionSort === 'quality'} onclick={() => (decisionSort = 'quality')}>
          Melhor → pior
        </button>
        <button aria-pressed={decisionSort === 'latency'} onclick={() => (decisionSort = 'latency')}>
          Mais rápido → mais lento
        </button>
      </div>
    </div>
    <p class="hint">{decisionQualityNote}</p>
    <p class="docs-latency-note">
      <Clock3 size={14} /> Latência: mediana de 3 chamadas de amostra via OpenCode Go em
      {decisionLatency.measuredAt} — não é um SLA oficial. {decisionLatency.method}
    </p>
    <div class="docs-cards">
      {#each orderedDecisions as item (item.model)}
        {@const rank =
          decisionSort === 'quality' ? item.qualityRank : decisionLatencyRanks[item.model]}
        <article class="model-card docs-card" data-model={item.model}>
          <div class="row docs-card-top">
            <span class="docs-rank">#{rank}</span><span class="docs-kind">Decisão</span>
            <code class="end">{item.model}</code>
          </div>
          <div class="docs-card-title">
            <strong>{decisionModels[item.model].name}</strong>
            <p class="hint">{item.summary}</p>
          </div>
          <div class="docs-metric-pair">
            <div class="docs-metric">
              <strong>#{item.qualityRank}</strong><span>qualidade</span>
            </div>
            <div class="docs-metric">
              <strong>{item.latencyMs.toLocaleString('pt-BR')} ms</strong>
              <span>latência · #{decisionLatencyRanks[item.model]}</span>
            </div>
          </div>
          <small class="docs-foot">
            {decisionModels[item.model].input} · contexto {context(decisionModels[item.model].context)} de
            tokens
          </small>
        </article>
      {/each}
    </div>
    <details class="docs-method">
      <summary>Como a latência foi medida</summary>
      <p class="hint">{decisionLatency.method}</p>
      <ul>
        {#each decisionDocs as item (item.model)}
          <li>
            <code>{item.model}</code>: amostras
            {decisionLatency.samplesMs[item.model].join(', ')} ms · mediana {item.latencyMs} ms
          </li>
        {/each}
      </ul>
    </details>
    <p class="docs-note">
      <BookOpen size={14} /> A ordem de qualidade dos modelos de decisão é uma recomendação do Limiar
      baseada em capacidades e contexto; o OpenCode Go não publica benchmark de qualidade para eles.
      Para embeddings, a ordem também é qualitativa.
    </p>
  </section>
</section>
