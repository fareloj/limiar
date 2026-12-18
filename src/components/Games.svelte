<script lang="ts">
  import { Crosshair, Grid3X3 } from '@lucide/svelte'
  import type { Studio } from '../lib/studio.svelte'
  import Pursuit from './Pursuit.svelte'
  import ThreeInRow from './ThreeInRow.svelte'
  let { studio }: { studio: Studio } = $props()
  let game = $state<'pursuit' | 'grid'>('pursuit')
  function select(next: 'pursuit' | 'grid') {
    if (next === game) return
    studio.book.error = ''
    game = next
  }
</script>

<section class="single-pane game-room" aria-label="Jogos contra o Gemini">
  <div class="row game-heading">
    <div>
      <h2>{game === 'pursuit' ? 'Fuga do Gemini' : 'Três em linha'}</h2>
      <p class="hint">
        {game === 'pursuit' ? 'O Gemini escolhe a rota de perseguição.' : 'O Gemini escolhe onde jogar O.'} Cada
        decisão usa uma chamada ao Go.
      </p>
    </div>
    <div class="segmented" role="group" aria-label="Escolher jogo">
      <button aria-pressed={game === 'pursuit'} disabled={studio.busy} onclick={() => select('pursuit')}>
        <Crosshair size={16} />Fuga
      </button>
      <button aria-pressed={game === 'grid'} disabled={studio.busy} onclick={() => select('grid')}>
        <Grid3X3 size={16} />Três em linha
      </button>
    </div>
  </div>
  {#if game === 'pursuit'}<Pursuit {studio} />{:else}<ThreeInRow {studio} />{/if}
</section>
