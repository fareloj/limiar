<script lang="ts">
  import { RotateCcw, Square } from '@lucide/svelte'
  import { decisionModels } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'
  import { gameRequest, gridChoices, readMove, winningLine, type GameMove, type Mark } from '../lib/games'
  import MoveReport from './MoveReport.svelte'

  let { studio }: { studio: Studio } = $props()
  const modelName = $derived(decisionModels[studio.book.decisionModel].name)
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
    if (!studio.origin) {
      studio.modal = 'key'
      return
    }
    studio.book.error = ''
    interrupted = false
    const options = gridChoices(board)
    const payload = gameRequest(
      {
        tabuleiro: [board.slice(0, 3), board.slice(3, 6), board.slice(6, 9)],
        casas: [
          [1, 2, 3],
          [4, 5, 6],
          [7, 8, 9],
        ],
        adversario: 'X',
        voce: 'O',
      },
      'Jogue três em linha como O. Complete uma linha, coluna ou diagonal para ganhar. Prefira vencer nesta jogada, depois bloquear vitória imediata de X, depois criar a melhor vantagem. Escolha somente uma casa livre.',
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
    if (!studio.origin) {
      studio.modal = 'key'
      return
    }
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
    <div class="tile-board" role="group" aria-label="Tabuleiro de três em linha">
      {#each board as mark, index}
        <button
          class="grid-tile"
          class:human={mark === 'X'}
          class:opponent={mark === 'O'}
          class:winning={line?.includes(index)}
          class:last={lastMove === index}
          aria-label={'Casa ' + (index + 1) + (mark ? ' · ' + mark : ' · livre')}
          disabled={studio.busy || waitingForModel || !!mark || !!winner || draw}
          onclick={() => place(index)}
        >
          {#if mark}{mark}{:else}<span aria-hidden="true">{index + 1}</span>{/if}
        </button>
      {/each}
    </div>
    <div class="game-actions row">
      <button class="button" onclick={reset} disabled={studio.busy || !board.some(Boolean)}>
        <RotateCcw size={16} />Novo jogo
      </button>
      {#if studio.waiting}
        <button class="button end" onclick={() => studio.stop()}><Square size={14} />Parar decisão</button>
      {:else if waitingForModel}
        <button class="primary end" onclick={ask} disabled={!!studio.modal || studio.checking}>
          <RotateCcw size={15} />Tentar decisão novamente
        </button>
      {/if}
    </div>
  </div>
  <aside class="game-aside">
    <div class="game-status" role="status">
      <strong>
        {winner === 'X'
          ? 'Você venceu!'
          : winner === 'O'
            ? modelName + ' venceu.'
            : draw
              ? 'Empate.'
              : studio.waiting
                ? studio.progress
                : waitingForModel
                  ? interrupted
                    ? 'Jogada interrompida.'
                    : 'Jogada do modelo pendente'
                  : 'Sua vez'}
      </strong>
      <span>Você joga com X. {modelName} joga com O.</span>
    </div>
    <MoveReport move={latest} />
  </aside>
</div>
