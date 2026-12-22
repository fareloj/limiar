<script lang="ts">
  import {
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Crosshair,
    DoorOpen,
    Pause,
    Play,
    RotateCcw,
  } from '@lucide/svelte'
  import { onMount, tick } from 'svelte'
  import { t } from '../lib/i18n'
  import { decisionModels } from '../lib/models'
  import { modelLabel, providerOfDecisionModel } from '../lib/providers'
  import type { Studio } from '../lib/studio.svelte'
  import {
    arena,
    beacons,
    cells,
    columns,
    coordinates,
    exit,
    gameRequest,
    geminiStart,
    playerStart,
    pursuitRoutes,
    readMove,
    step,
    type Direction,
    type GameMove,
  } from '../lib/games'
  import MoveReport from './MoveReport.svelte'

  let { studio }: { studio: Studio } = $props()
  const modelName = $derived(modelLabel(decisionModels[studio.book.decisionModel]))
  const limit = 12
  const keys: Record<string, Direction> = {
    w: 'up',
    a: 'left',
    s: 'down',
    d: 'right',
    arrowup: 'up',
    arrowleft: 'left',
    arrowdown: 'down',
    arrowright: 'right',
  }
  const controls = [
    { id: 'up', letter: 'W', titleKey: 'pursuit.up', icon: ArrowUp },
    { id: 'left', letter: 'A', titleKey: 'pursuit.left', icon: ArrowLeft },
    { id: 'down', letter: 'S', titleKey: 'pursuit.down', icon: ArrowDown },
    { id: 'right', letter: 'D', titleKey: 'pursuit.right', icon: ArrowRight },
  ] as const
  let player = $state(playerStart)
  let enemy = $state(geminiStart)
  let heading: Direction | undefined
  let route = $state.raw<number[]>([])
  let beaconsLeft = $state.raw([...beacons])
  let phase = $state<'ready' | 'playing' | 'paused' | 'escaped' | 'caught' | 'ended' | 'error'>('ready')
  let latest = $state.raw<GameMove | undefined>()
  let total = $state(0)
  let board: HTMLButtonElement
  let held: string | undefined
  let nextWalk = 0
  let nextEnemy = 0
  let nextRequest = 0
  const captions = $derived({
    ready: t('pursuit.captionReady'),
    playing: t('pursuit.captionPlaying'),
    paused: t('pursuit.captionPaused'),
    escaped: t('pursuit.captionEscaped'),
    caught: t('pursuit.captionCaught', { model: modelName }),
    ended: t('pursuit.captionEnded'),
    error: t('pursuit.captionError'),
  })

  function start() {
    if (studio.busy || studio.checking || studio.modal) return
    if (!studio.requireKey(providerOfDecisionModel(studio.book.decisionModel))) return
    studio.book.error = ''
    player = playerStart
    enemy = geminiStart
    beaconsLeft = [...beacons]
    total = 0
    latest = undefined
    heading = undefined
    route = []
    resume()
  }

  function resume() {
    if (studio.busy || studio.checking || studio.modal) return
    if (!studio.requireKey(providerOfDecisionModel(studio.book.decisionModel))) return
    studio.book.error = ''
    const now = performance.now()
    nextRequest = now
    nextWalk = now
    nextEnemy = now + 240
    phase = 'playing'
    void tick().then(() => board.focus({ preventScroll: true }))
  }

  function finish(next: 'paused' | 'escaped' | 'caught' | 'ended') {
    phase = next
    held = undefined
    if (studio.waiting) void studio.stop()
  }

  function move(direction: Direction) {
    if (phase !== 'playing') return
    const next = step(player, direction)
    if (next === player) return
    player = next
    heading = direction
    beaconsLeft = beaconsLeft.filter((cell) => cell !== next)
    if (player === enemy) finish('caught')
    else if (player === exit && !beaconsLeft.length) finish('escaped')
  }

  async function ask() {
    if (
      studio.busy ||
      studio.checking ||
      studio.modal ||
      !studio.hasKey(providerOfDecisionModel(studio.book.decisionModel))
    )
      return
    const options = pursuitRoutes(enemy, player, heading, beaconsLeft)
    const payload = gameRequest(
      {
        [t('gamesLib.state.map')]: arena,
        [t('gamesLib.state.coordinates')]: t('gamesLib.state.coordinatesDescription'),
        [t('gamesLib.state.gemini')]: coordinates(enemy),
        [t('gamesLib.state.player')]: coordinates(player),
        [t('gamesLib.state.lastDirection')]: heading ?? t('gamesLib.state.stopped'),
        [t('gamesLib.state.exit')]: coordinates(exit),
        [t('gamesLib.state.remainingSignals')]: beaconsLeft.map(coordinates),
        [t('gamesLib.state.turn')]: total + 1,
      },
      t('gamesLib.pursuitInstructions'),
      options,
      studio.book.decisionModel,
    )
    const output = await studio.playDecision(payload)
    if (phase !== 'playing') return
    if (!output) {
      // Cancelamento, modal aberto ou falta de chave não viram erro permanente da partida.
      if (studio.book.error) {
        phase = 'error'
        held = undefined
      } else {
        nextRequest = performance.now() + 300
      }
      return
    }
    try {
      const decision = readMove(payload, output, options)
      latest = decision
      route = options.find((option) => option.id === decision.choice.id)!.path
      total++
      nextEnemy = performance.now() + 160
      nextRequest = performance.now() + 1600
    } catch (error) {
      phase = 'error'
      held = undefined
      studio.book.error = (error as Error).message
    }
  }

  onMount(() => {
    const timer = setInterval(() => {
      if (phase !== 'playing') return
      const now = performance.now()
      if (held && now >= nextWalk) {
        move(keys[held])
        nextWalk = now + 140
      }
      if (phase !== 'playing') return
      if (route.length && now >= nextEnemy) {
        enemy = route[0]
        route = route.slice(1)
        nextEnemy = now + 210
        if (enemy === player) finish('caught')
      }
      if (
        phase === 'playing' &&
        !route.length &&
        !studio.busy &&
        !studio.modal &&
        !studio.checking &&
        studio.hasKey(providerOfDecisionModel(studio.book.decisionModel)) &&
        now >= nextRequest
      ) {
        if (total >= limit) finish('ended')
        else void ask()
      }
    }, 35)
    return () => clearInterval(timer)
  })

  function press(event: KeyboardEvent) {
    const key = event.key.toLowerCase()
    if (
      !Object.hasOwn(keys, key) ||
      document.activeElement !== board ||
      studio.modal ||
      phase !== 'playing'
    )
      return
    if (event.altKey || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    if (event.repeat) return
    held = key
    move(keys[key])
    nextWalk = performance.now() + 175
  }
</script>

<svelte:window
  onblur={() => {
    if (phase === 'playing') finish('paused')
  }}
/>

<div class="game-layout">
  <div class="game-main">
    <div class="game-score row">
      <span class="row">
        <Crosshair size={17} />{t('pursuit.signals')}
        <strong>{beacons.length - beaconsLeft.length}/{beacons.length}</strong>
      </span>
      <span class="row end">
        <DoorOpen size={17} />{beaconsLeft.length ? t('pursuit.exitLocked') : t('pursuit.exitOpen')}
      </span>
    </div>
    <div class="arena" style:--columns={columns}>
      <button
        class="arena-controls"
        aria-label={t('pursuit.controlsAria')}
        aria-describedby="pursuit-help"
        disabled={phase !== 'playing'}
        bind:this={board}
        onblur={() => (held = undefined)}
        onkeydown={press}
        onkeyup={(event) => {
          if (held === event.key.toLowerCase()) held = undefined
        }}
      ></button>
      {#each cells as tile, index}
        <div
          class="arena-cell"
          class:wall={tile === '#'}
          class:goal={index === exit}
          class:unlocked={index === exit && !beaconsLeft.length}
          aria-hidden="true"
        >
          {#if index === player}<span class="player-piece"></span>
          {:else if index === enemy}<span class="enemy-piece"></span>
          {:else if beaconsLeft.includes(index)}<span class="beacon"></span>
          {:else if index === exit}<DoorOpen size={21} />
          {/if}
        </div>
      {/each}
    </div>
    <div class="game-actions row">
      {#if phase === 'playing'}
        <button class="button" onclick={() => finish('paused')}
          ><Pause size={16} />{t('pursuit.pause')}</button
        >
      {:else if phase === 'paused' || phase === 'error'}
        <button class="primary" disabled={studio.busy} onclick={resume}>
          <Play size={16} />{phase === 'error' ? t('pursuit.retry') : t('pursuit.resume')}
        </button>
        <button class="button" disabled={studio.busy} onclick={start}>
          <RotateCcw size={16} />{t('pursuit.restart')}
        </button>
      {:else}
        <button class="primary" disabled={studio.busy || studio.checking} onclick={start}>
          <Play size={16} />{phase === 'ready' ? t('pursuit.start') : t('pursuit.playAgain')}
        </button>
      {/if}
      <div class="row end game-keys" role="group" aria-label={t('pursuit.moveGroup')}>
        {#each controls as key}
          <button
            class="button"
            aria-label={t(key.titleKey) + ' (' + key.letter + ')'}
            disabled={phase !== 'playing'}
            onclick={() => {
              move(key.id)
              board.focus({ preventScroll: true })
            }}
          >
            <key.icon size={16} />{key.letter}
          </button>
        {/each}
      </div>
    </div>
    <p id="pursuit-help" class="hint">{t('pursuit.help')}</p>
  </div>
  <aside class="game-aside">
    <div class="game-status" role="status">
      <strong>{phase === 'playing' && studio.waiting ? studio.progress : captions[phase]}</strong>
      <span>{t('pursuit.decisions', { count: total, limit })}</span>
    </div>
    <div class="game-legend" aria-label={t('pursuit.legendAria')}>
      <span><i class="player-piece"></i>{t('pursuit.you')}</span>
      <span><i class="enemy-piece"></i>{modelName}</span>
      <span><i class="beacon"></i>{t('pursuit.signal')}</span>
    </div>
    <MoveReport move={latest} />
  </aside>
</div>
