import { describe, expect, test } from 'vitest'
import { apply, createMatch, toPublic } from '../src/engine'
import type { BoomkeMark, State } from '../src/engine'
import { BOT_LEVELS } from '../src/bots/bot'
import { LEVEL_ICON, levelNames, localeOf, seatName, t } from '../src/lib/i18n'
import { replaySteps, parseKjn } from '../src/lib/kjn'
import { GATHER, gatherAt, lastBids, newMarks, seatLevel, showBids, showConfetti, troefkeBubble } from '../src/lib/table'
import { get } from 'svelte/store'
import { C, finishedMatch, lastTrickState, playingState } from './helpers'

const deal = { t: 'deal', seat: 3 }
const pass = (seat: number) => ({ t: 'pass', seat })
const play = (seat: number) => ({ t: 'play-call', seat })

describe('lastBids', () => {
  test('keeps the latest bid of each seat since the deal', () => {
    const log = [pass(0), deal, pass(0), play(1), pass(2)]
    expect([...lastBids(log)]).toEqual([
      [2, 'pass'],
      [1, 'play'],
      [0, 'pass'],
    ])
  })

  test.each(['deal', 'first-dealer', 'all-pass', 'second-card', 'score', 'tied'])(
    '%s ends the look back',
    (stop) => {
      expect(lastBids([pass(0), { t: stop }, pass(1)]).has(0)).toBe(false)
      expect(lastBids([pass(0), { t: stop }, pass(1)]).get(1)).toBe('pass')
    },
  )

  test('a dealer pass counts as a pass', () => {
    expect(lastBids([{ t: 'dealer-pass', seat: 3 }]).get(3)).toBe('pass')
  })
})

describe('table state of a replayed match', () => {
  test('bid bubbles only show before the first card falls', () => {
    const steps = replaySteps(parseKjn(finishedMatch(2).kjn))
    for (const s of steps) {
      const pub = toPublic(s)
      if (showBids(pub) && pub.phase === 'PLAYING') {
        expect(pub.tricksPlayed).toBe(0)
        expect(pub.trick).toHaveLength(0)
      }
      if (troefkeBubble(pub, pub.bidder ?? -1)) expect(pub.troefkeAsked).toBe(true)
    }
  })
})

describe('showConfetti', () => {
  test('only the winning team sees the burst', () => {
    const pub = toPublic(playingState({ phase: 'GAME_OVER', winner: 0 }))
    expect(showConfetti(pub, 0)).toBe(true)
    expect(showConfetti(pub, 1)).toBe(false)
    expect(showConfetti(pub, 2)).toBe(true)
    expect(showConfetti(pub, 3)).toBe(false)
  })

  test('no burst before the match ends or on a draw', () => {
    const playing = toPublic(playingState({ winner: null }))
    expect(showConfetti(playing, 0)).toBe(false)
    const draw = toPublic(playingState({ phase: 'GAME_OVER', winner: null }))
    expect(showConfetti(draw, 0)).toBe(false)
  })
})

describe('gatherAt', () => {
  const at = (u: number) => gatherAt(u, { x: -30, y: 40 }, { x: 210, y: -120 }, 0.4)

  test('starts in place, gathers in the middle, ends on the pile', () => {
    expect(at(0)).toEqual({ x: 0, y: 0, scale: 1 })
    expect(at(GATHER)).toEqual({ x: -30, y: 40, scale: 1 })
    expect(at(1)).toEqual({ x: 210, y: -120, scale: 0.4 })
  })
})

describe('newMarks', () => {
  /** Seat 0 (team 0) takes the last trick; team 1 plays unless `bidder` says so. */
  const score = (points: [number, number], over: Partial<State> = {}, bidder = 1) => {
    const trick = [
      { seat: 1, card: C('S', 'K') },
      { seat: 2, card: C('S', '10') },
      { seat: 3, card: C('S', '9') },
    ]
    const s = { ...lastTrickState({ bidder, points, trick, turn: 0, card: C('S', 'A') }), ...over }
    const next = apply(s, { type: 'play', seat: 0, card: C('S', 'A') })
    return { drawn: newMarks(s.marks, next.marks).map((m) => next.marks.indexOf(m)), next }
  }

  // Marks 0-12 are the lines of team 0, 13-25 those of team 1; koeis follow.
  test('a normal win: the top lines of the winner', () => {
    expect(score([0, 21]).drawn).toEqual([25])
    expect(score([0, 21], { multiplier: 2 }).drawn).toEqual([24, 25])
  })

  test('a win of the defenders: their line and the new koei', () => {
    const { drawn, next } = score([0, 0])
    expect(drawn).toEqual([12, 26])
    expect(next.marks[26]).toMatchObject({ team: 1, t: 'koei' })
  })

  test('a crossed koei', () => {
    const marks: BoomkeMark[] = [
      ...playingState().marks.map((m) => (m.team === 0 ? { ...m, crossed: true, batch: 9 } : m)),
      { team: 0, t: 'koei', crossed: false, batch: 0 },
    ]
    expect(score([21, 0], { marks, lines: [1, 13] }, 0).drawn).toEqual([26])
  })

  test('a draw: nothing', () => {
    const { drawn, next } = score([0, 20])
    expect(next.lastResult!.draw).toBe(true)
    expect(drawn).toEqual([])
  })

  test('the same marks, or the fresh tree of a new match: nothing', () => {
    const { marks } = finishedMatch(2).final
    expect(newMarks(marks, marks)).toEqual([])
    for (const lines of [3, 13, 20]) expect(newMarks(marks, createMatch(1, undefined, lines).marks)).toEqual([])
  })
})

describe('i18n helpers', () => {
  test('level names, locale and seat name fallback', () => {
    const nl = get(t)
    expect(levelNames(nl)).toEqual({
      easy: nl.lvlEasy,
      normal: nl.lvlNormal,
      hard: nl.lvlHard,
      expert: 'Expert',
    })
    expect(get(t).lvlExpert).toBe('Expert')
    expect(localeOf('nl')).toBe('nl-BE')
    expect(localeOf('en')).toBe('en-GB')
    expect(seatName(nl, undefined, 1)).toBe(`${nl.player} 2`)
    expect(seatName(nl, '', 0)).toBe(`${nl.player} 1`)
    expect(seatName(nl, 'Wim', 0)).toBe('Wim')
  })

  test('every bot level has its own icon', () => {
    const icons = BOT_LEVELS.map((l) => LEVEL_ICON[l])
    expect(icons.every(Boolean)).toBe(true)
    expect(new Set(icons).size).toBe(BOT_LEVELS.length)
  })
})

describe('seatLevel', () => {
  const seat = { uid: 'u', name: 'Wim' }

  test('the level of a bot, normal when the seat has none', () => {
    expect(seatLevel({ ...seat, bot: true, botLevel: 'expert' })).toBe('expert')
    expect(seatLevel({ ...seat, bot: true })).toBe('normal')
  })

  test('no level for a human or an empty seat', () => {
    expect(seatLevel({ ...seat, bot: false })).toBeNull()
    expect(seatLevel({ ...seat, bot: false, botLevel: 'hard' })).toBeNull()
    expect(seatLevel(null)).toBeNull()
  })
})
