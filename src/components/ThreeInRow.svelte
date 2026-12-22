<script lang="ts">
  import { RotateCcw, Square } from '@lucide/svelte'
  import { t } from '../lib/i18n'
  import { decisionModels } from '../lib/models'
  import { modelLabel, providerOfDecisionModel } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import { gameRequest, gridChoices, readMove, winningLine, type GameMove, type Mark } from '../lib/games'
  import MoveReport from './MoveReport.svelte'

  let { studio }: { studio: Studio } = $props()
  const modelName = $derived(modelLabel(decisionModels[studio.book.decisionModel]))
  let board = $state.raw<(Mark | null)[]>(Array(9).fill(null))
  let latest = $state.raw<GameMove | undefined>()
  let waitingForModel = $state(false)
  let interrupted = $state(false)
  let lastMove = $state(-1)
  const line = $derived(winningLine(board))
  const winner = $derived(line ? board[line[0]] : null)
  const draw = $derived(!line && board.every(Boolean))

  function reset() {
    board = Array(9).fill(null)
    latest = undefined
    lastMove = -1
    waitingForModel = false
    interrupted = false
    studio.book.error = ''
  }

  async function ask() {
    if (studio.busy || studio.checking || studio.modal) return
    if (!studio.requireKey(providerOfDecisionModel(studio.book.decisionModel))) return
    studio.book.error = ''
    interrupted = false
    const options = gridChoices(board)
    const payload = gameRequest(
      {
        [t('gamesLib.state.board')]: [board.slice(0, 3), board.slice(3, 6), board.slice(6, 9)],
        [t('gamesLib.state.squares')]: [
          [1, 2, 3],
          [4, 5, 6],
          [7, 8, 9],
        ],
        [t('gamesLib.state.opponent')]: 'X',
        [t('gamesLib.state.you')]: 'O',
      },
      t('gamesLib.threeInstructions'),
      options,
      studio.book.decisionModel,
    )
    const output = await studio.playDecision(payload)
    if (!output) {
      if (!studio.book.error && !studio.modal) interrupted = true
      return
    }
    try {
      const decision = readMove(payload, output, options)
      const index = Number(decision.choice.id) - 1
      board = board.map((mark, i) => (i === index ? 'O' : mark))
      lastMove = index
      latest = decision
      waitingForModel = false
    } catch (error) {
      studio.book.error = (error as Error).message
    }
  }

  function place(index: number) {
    if (studio.busy || studio.checking || waitingForModel || board[index] || winner || draw) return
    if (!studio.requireKey(providerOfDecisionModel(studio.book.decisionModel))) return
    studio.book.error = ''
    const next = board.map((mark, i) => (i === index ? 'X' : mark))
    board = next
    lastMove = index
    if (winningLine(next) || next.every(Boolean)) return
    waitingForModel = true
    void ask()
  }
</script>

<div class="game-layout">
  <div class="game-main tile-main">
    <div class="tile-board" role="group" aria-label={t('three.boardAria')}>
      {#each board as mark, index}
        <button
          class="grid-tile"
          class:human={mark === 'X'}
          class:opponent={mark === 'O'}
          class:winning={line?.includes(index)}
          class:last={lastMove === index}
          aria-label={mark
            ? t('three.cellMark', { index: index + 1, mark })
            : t('three.cellFree', { index: index + 1 })}
          disabled={studio.busy || waitingForModel || !!mark || !!winner || draw}
          onclick={() => place(index)}
        >
          {#if mark}{mark}{:else}<span aria-hidden="true">{index + 1}</span>{/if}
        </button>
      {/each}
    </div>
    <div class="game-actions row">
      <button class="button" onclick={reset} disabled={studio.busy || !board.some(Boolean)}>
        <RotateCcw size={16} />{t('three.newGame')}
      </button>
      {#if studio.waiting}
        <button class="button end" onclick={() => studio.stop()}
          ><Square size={14} />{t('three.stopDecision')}</button
        >
      {:else if waitingForModel}
        <button class="primary end" onclick={ask} disabled={!!studio.modal || studio.checking}>
          <RotateCcw size={15} />{t('three.retryDecision')}
        </button>
      {/if}
    </div>
  </div>
  <aside class="game-aside">
    <div class="game-status" role="status">
      <strong>
        {winner === 'X'
          ? t('three.youWon')
          : winner === 'O'
            ? t('three.modelWon', { model: modelName })
            : draw
              ? t('three.draw')
              : studio.waiting
                ? studio.progress
                : waitingForModel
                  ? interrupted
                    ? t('three.interrupted')
                    : t('three.pending')
                  : t('three.yourTurn')}
      </strong>
      <span>{t('three.roles', { model: modelName })}</span>
    </div>
    <MoveReport move={latest} />
  </aside>
</div>
