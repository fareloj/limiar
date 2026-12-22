<script lang="ts">
  import { Braces, Clock3, Sparkles } from '@lucide/svelte'
  import { duration, percent } from '../lib/decision'
  import { t } from '../lib/i18n'
  import type { GameMove } from '../lib/games'
  import { decisionModels } from '../lib/models'
  import { modelLabel } from '../lib/providers'
  import JsonBlock from './JsonBlock.svelte'
  let { move }: { move: GameMove | undefined } = $props()
</script>

<section class="move-report" aria-label={t('moveReport.aria')}>
  <h3 class="row"><Sparkles size={17} />{t('moveReport.title')}</h3>
  {#if move}
    <p class="hint">
      {t('moveReport.model', { model: modelLabel(decisionModels[move.request.model]) })}
    </p>
    <div class="row move-summary">
      <strong>{move.choice.label}</strong>
      <span class="row end"><Clock3 size={14} />{duration(move.durationMs)}</span>
    </div>
    <ul class="move-probs">
      {#each move.alternatives as alternative}
        <li class:chosen={alternative.label === move.choice.label}>
          <span>{alternative.label}</span><strong>{percent(alternative.chance)}</strong>
          <span class="move-track" aria-hidden="true">
            <span style:width={alternative.chance * 100 + '%'}></span>
          </span>
        </li>
      {/each}
    </ul>
    <details class="game-json">
      <summary><Braces size={15} />{t('moveReport.inspect')}</summary>
      <JsonBlock value={move.request} label={t('moveReport.request')} />
      <JsonBlock value={move.response} label={t('moveReport.response')} />
    </details>
  {:else}
    <p class="hint">{t('moveReport.empty')}</p>
  {/if}
</section>
