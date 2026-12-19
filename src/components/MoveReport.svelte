<script lang="ts">
  import { Braces, Clock3, Sparkles } from '@lucide/svelte'
  import { duration, percent } from '../lib/decision'
  import type { GameMove } from '../lib/games'
  import { decisionModels } from '../lib/models'
  import JsonBlock from './JsonBlock.svelte'
  let { move }: { move: GameMove | undefined } = $props()
</script>

<section class="move-report" aria-label="Última decisão do modelo">
  <h3 class="row"><Sparkles size={17} />Última decisão</h3>
  {#if move}
    <p class="hint">Modelo: {decisionModels[move.request.model].name}</p>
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
      <summary><Braces size={15} />Inspecionar jogada</summary>
      <JsonBlock value={move.request} label="Requisição da jogada" />
      <JsonBlock value={move.response} label="Resposta da jogada" />
    </details>
  {:else}
    <p class="hint">A decisão, as probabilidades e o tempo aparecem após a primeira jogada do modelo.</p>
  {/if}
</section>
