<script lang="ts">
  import { Crosshair, Grid3X3 } from '@lucide/svelte'
  import { t } from '../lib/i18n'
  import { decisionModels } from '../lib/models'
  import { modelLabel, providerLabel } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import Pursuit from './Pursuit.svelte'
  import ThreeInRow from './ThreeInRow.svelte'
  let { studio }: { studio: Studio } = $props()
  const selected = $derived(decisionModels[studio.book.decisionModel])
  const modelName = $derived(modelLabel(selected))
  const providerName = $derived(providerLabel(selected.provider))
  let game = $state<'pursuit' | 'grid'>('pursuit')
  function select(next: 'pursuit' | 'grid') {
    if (next === game) return
    studio.book.error = ''
    game = next
  }
</script>

<section class="single-pane game-room" aria-label={t('games.aria')}>
  <div class="row game-heading">
    <div>
      <h2>{game === 'pursuit' ? t('games.titlePursuit') : t('games.titleGrid')}</h2>
      <p class="hint">
        {game === 'pursuit'
          ? t('games.hintPursuit', { model: modelName })
          : t('games.hintGrid', { model: modelName })} {t('games.callNote', {
          provider: providerName,
        })}
      </p>
    </div>
    <div class="segmented" role="group" aria-label={t('games.chooseGroup')}>
      <button aria-pressed={game === 'pursuit'} disabled={studio.busy} onclick={() => select('pursuit')}>
        <Crosshair size={16} />{t('games.tabPursuit')}
      </button>
      <button aria-pressed={game === 'grid'} disabled={studio.busy} onclick={() => select('grid')}>
        <Grid3X3 size={16} />{t('games.tabGrid')}
      </button>
    </div>
  </div>
  {#if game === 'pursuit'}<Pursuit {studio} />{:else}<ThreeInRow {studio} />{/if}
</section>
