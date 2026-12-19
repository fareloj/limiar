import type { Answer, Execution, Payload } from './decision'
import { t } from './i18n'
import { DEFAULT_DECISION, type DecisionModel } from './models'

export type GameChoice = { id: string; label: string; description: string }

export function gameRequest(
  state: object,
  instructions: string,
  options: GameChoice[],
  model: DecisionModel = DEFAULT_DECISION,
): Payload {
  return {
    model,
    input: JSON.stringify(state),
    questions: {
      jogada: {
        type: 'choice',
        instructions,
        criteria: Object.fromEntries(options.map((option) => [option.id, option.description])),
      },
    },
  }
}

export type GameMove = {
  choice: GameChoice
  alternatives: { label: string; chance: number }[]
  durationMs: number
  request: Payload
  response: Execution['response']
}

export function readMove(request: Payload, output: Execution, options: GameChoice[]): GameMove {
  const answer: Answer = output.response.answers.jogada
  if (answer?.type !== 'choice') throw Error(t('gamesLib.error.noDecision'))
  const choice = options.find((option) => option.id === answer.choice)
  if (!choice) throw Error(t('gamesLib.error.unavailableMove'))
  return {
    choice,
    alternatives: options
      .filter((option) => Object.hasOwn(answer.probabilities, option.id))
      .map((option) => ({ label: option.label, chance: answer.probabilities[option.id] }))
      .sort((a, b) => b.chance - a.chance),
    durationMs: output.durationMs,
    request,
    response: output.response,
  }
}

export const arena = [
  '###############',
  '#.O....#.....O#',
  '#.###..#.###..#',
  '#.....G#......#',
  '###.##...##.#.#',
  '#...#..P....#.#',
  '#.#...##.##...#',
  '#.O#.......#E.#',
  '###############',
]
export const columns = arena[0].length
export const cells = [...arena.join('')]
export const playerStart = cells.indexOf('P')
export const geminiStart = cells.indexOf('G')
export const exit = cells.indexOf('E')
export const beacons = cells.flatMap((tile, index) => (tile === 'O' ? [index] : []))

export type Direction = 'up' | 'down' | 'left' | 'right'
const directions: Direction[] = ['up', 'left', 'down', 'right']

export function step(cell: number, direction: Direction): number {
  const row = Math.floor(cell / columns)
  const col = cell % columns
  const next = {
    up: [row - 1, col],
    down: [row + 1, col],
    left: [row, col - 1],
    right: [row, col + 1],
  }[direction]
  const [y, x] = next
  const target = y * columns + x
  return y >= 0 && y < arena.length && x >= 0 && x < columns && cells[target] !== '#' ? target : cell
}

function path(from: number, to: number): number[] {
  const previous = new Map([[from, from]])
  const queue = [from]
  for (let index = 0; index < queue.length && !previous.has(to); index++) {
    const cell = queue[index]
    for (const direction of directions) {
      const next = step(cell, direction)
      if (previous.has(next)) continue
      previous.set(next, cell)
      queue.push(next)
    }
  }
  if (!previous.has(to)) return []
  const route = []
  for (let cell = to; cell !== from; cell = previous.get(cell)!) route.push(cell)
  return route.reverse()
}

export function coordinates(cell: number) {
  return [cell % columns, Math.floor(cell / columns)]
}

export type Route = GameChoice & { path: number[] }

export function pursuitRoutes(
  enemy: number,
  player: number,
  heading: Direction | undefined,
  remaining: number[],
): Route[] {
  const plans = new Map<string, Route>()
  let ahead = player
  if (heading) for (let i = 0; i < 4; i++) ahead = step(ahead, heading)
  const targets = [
    { id: 'seguir', label: t('gamesLib.follow'), target: player },
    { id: 'interceptar', label: t('gamesLib.intercept'), target: ahead },
    { id: 'guardar', label: t('gamesLib.guardExit'), target: exit },
    ...remaining.map((target, i) => ({
      id: 'sinal_' + i,
      label: t('gamesLib.interceptSignal', { index: beacons.indexOf(target) + 1 }),
      target,
    })),
  ]
  for (const plan of targets) {
    const route = path(enemy, plan.target).slice(0, 6)
    const key = route.join(',')
    if (!route.length || plans.has(key)) continue
    plans.set(key, {
      id: plan.id,
      label: plan.label,
      path: route,
      description: t('gamesLib.routeDescription', {
        label: plan.label,
        target: coordinates(plan.target).join(','),
        path: JSON.stringify(route.map(coordinates)),
      }),
    })
  }
  // Choice requer pelo menos duas alternativas, inclusive em um beco sem saída.
  if (plans.size < 2)
    plans.set('esperar', {
      id: 'esperar',
      label: t('gamesLib.wait'),
      path: [],
      description: t('gamesLib.waitDescription'),
    })
  return [...plans.values()]
}

export type Mark = 'X' | 'O'
const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]
export function winningLine(board: (Mark | null)[]) {
  return lines.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c])
}

export function gridChoices(board: (Mark | null)[]): GameChoice[] {
  // Quando é a vez de O, a quantidade de casas vazias é par.
  return board.flatMap((mark, index) =>
    mark
      ? []
      : [
          {
            id: String(index + 1),
            label: t('gamesLib.cellLabel', { index: index + 1 }),
            description: t('gamesLib.cellDescription', {
              index: index + 1,
              row: Math.floor(index / 3) + 1,
              column: (index % 3) + 1,
            }),
          },
        ],
  )
}
