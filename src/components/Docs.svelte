<script lang="ts">
  import { BookOpen, Clock3, Layers3, SlidersHorizontal, Sparkles } from '@lucide/svelte'
  import { embeddingModels } from '../lib/embedding'
  import { formatNumber, intlLocale, t } from '../lib/i18n'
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
    llmDocs
      .filter((item) => item.aaIndex === null)
      .sort((a, b) => a.name.localeCompare(b.name, intlLocale())),
  )
  const orderedEmbeddings = $derived([...embeddingDocs].sort((a, b) => a.qualityRank - b.qualityRank))
  const orderedDecisions = $derived(
    [...decisionDocs].sort((a, b) =>
      decisionSort === 'quality' ? a.qualityRank - b.qualityRank : a.latencyMs - b.latencyMs,
    ),
  )

  const decimal = (value: number) =>
    formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const price = (value: number) =>
    formatNumber(value, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })
  const context = (tokens: number) =>
    tokens >= 1_000_000
      ? formatNumber(tokens / 1_000_000, { maximumFractionDigits: 2 }) + t('docs.million')
      : formatNumber(tokens / 1_000, { maximumFractionDigits: 0 }) + t('docs.thousand')
</script>

<section class="single-pane docs-page" aria-label={t('docs.region')}>
  <header class="docs-head">
    <span class="docs-eyebrow">{t('docs.eyebrow')}</span>
    <h2>{t('docs.title')}</h2>
    <p class="hint">
      {t('docs.intro')}
    </p>
    <p class="docs-updated">{t('docs.updatedAt', { date: docsUpdatedAt() })}</p>
  </header>

  <section class="docs-section" aria-labelledby="docs-llms-title">
    <div class="row docs-section-head">
      <h3 id="docs-llms-title"><Sparkles size={19} />LLMs</h3>
      <span class="docs-source">{t('docs.aaIndex', { version: AA_INDEX_VERSION })}</span>
    </div>
    <p class="hint">
      {t('docs.llmsHint')}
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
            <span>{t('docs.aaIndex', { version: AA_INDEX_VERSION })}</span>
          </div>
          <small class="docs-foot">
            {t('docs.footProtocol', { protocol: item.protocol })}{#if item.outputSpeed !== null}{' '}
              · {decimal(item.outputSpeed)} tok/s{/if}{#if item.aaVariant}{' '}
              · {t('docs.aaVariant', { variant: item.aaVariant })}{/if}
          </small>
        </article>
      {/each}
    </div>
    {#if unscoredLlms.length}
      <div class="docs-unscored-head">
        <h4>{t('docs.unscoredTitle', { version: AA_INDEX_VERSION })}</h4>
        <span class="hint">{t('docs.unscoredHint')}</span>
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
              <strong>{t('docs.noScore')}</strong><span>{t('docs.aaIndex', { version: AA_INDEX_VERSION })}</span>
            </div>
            <small class="docs-foot">
              {t('docs.footProtocol', { protocol: item.protocol })}{#if item.outputSpeed !== null}{' '}
                · {decimal(item.outputSpeed)} tok/s{/if}
            </small>
          </article>
        {/each}
      </div>
    {/if}
    <p class="docs-note">
      {t('docs.sourcePrefix')} <code>{AA_LEADERBOARD_URL}</code>
      {t('docs.sourceSuffix', { date: docsUpdatedAt() })}
    </p>
  </section>

  <section class="docs-section" aria-labelledby="docs-embeddings-title">
    <div class="row docs-section-head">
      <h3 id="docs-embeddings-title"><Layers3 size={19} />Embeddings</h3>
      <span class="docs-source">{t('docs.bestToWorst')}</span>
    </div>
    <p class="hint">{embeddingQualityNote()}</p>
    <p class="docs-note">{t('docs.openRouterNote')}</p>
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
            <strong>#{item.qualityRank}</strong><span>{t('docs.embeddingRankLabel')}</span>
          </div>
          <small class="docs-foot">
            {t('docs.embeddingFoot', { dimensions: item.dimensions, price: price(item.pricePerMillion) })}
          </small>
        </article>
      {/each}
    </div>
  </section>

  <section class="docs-section" aria-labelledby="docs-decisions-title">
    <div class="row docs-section-head docs-decisions-head">
      <h3 id="docs-decisions-title"><SlidersHorizontal size={19} />{t('docs.decisions')}</h3>
      <div class="segmented end" role="group" aria-label={t('docs.sortDecisionsAria')}>
        <button aria-pressed={decisionSort === 'quality'} onclick={() => (decisionSort = 'quality')}>
          {t('docs.bestToWorst')}
        </button>
        <button aria-pressed={decisionSort === 'latency'} onclick={() => (decisionSort = 'latency')}>
          {t('docs.fastest')}
        </button>
      </div>
    </div>
    <p class="hint">{decisionQualityNote()}</p>
    <p class="docs-latency-note">
      <Clock3 size={14} /> {t('docs.latencyLead')}
      {decisionLatency.measuredAt} {t('docs.latencyNotSla')} {decisionLatency.method}
    </p>
    <p class="docs-note">{t('docs.openRouterNote')}</p>
    <div class="docs-cards">
      {#each orderedDecisions as item (item.model)}
        {@const rank =
          decisionSort === 'quality' ? item.qualityRank : decisionLatencyRanks[item.model]}
        <article class="model-card docs-card" data-model={item.model}>
          <div class="row docs-card-top">
            <span class="docs-rank">#{rank}</span
            ><span class="docs-kind">{t('docs.kindDecision')}</span>
            <code class="end">{item.model}</code>
          </div>
          <div class="docs-card-title">
            <strong>{decisionModels[item.model].name}</strong>
            <p class="hint">{item.summary}</p>
          </div>
          <div class="docs-metric-pair">
            <div class="docs-metric">
              <strong>#{item.qualityRank}</strong><span>{t('docs.qualityLabel')}</span>
            </div>
            <div class="docs-metric">
              <strong>{formatNumber(item.latencyMs)} ms</strong>
              <span>{t('docs.latencyRank', { rank: decisionLatencyRanks[item.model] })}</span>
            </div>
          </div>
          <small class="docs-foot">
            {t('docs.decisionFoot', {
              input: decisionModels[item.model].input,
              context: context(decisionModels[item.model].context),
            })}
          </small>
        </article>
      {/each}
    </div>
    <details class="docs-method">
      <summary>{t('docs.methodSummary')}</summary>
      <p class="hint">{decisionLatency.method}</p>
      <ul>
        {#each decisionDocs as item (item.model)}
          <li>
            <code>{item.model}</code>: {t('docs.samples', {
              samples: decisionLatency.samplesMs[item.model].join(', '),
              median: item.latencyMs,
            })}
          </li>
        {/each}
      </ul>
    </details>
    <p class="docs-note">
      <BookOpen size={14} /> {t('docs.bottomNote')}
    </p>
  </section>
</section>
