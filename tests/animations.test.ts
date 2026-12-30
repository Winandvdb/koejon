import { render } from 'svelte/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { apply, teamOf, toPublic, visibleHand } from '../src/engine'
import type { State, TrickCard } from '../src/engine'
import Boomke from '../src/components/Boomke.svelte'
import CardView from '../src/components/CardView.svelte'
import Table from '../src/components/Table.svelte'
import TrickArea from '../src/components/TrickArea.svelte'
import TurnedCards from '../src/components/TurnedCards.svelte'
import { DEAL_FLY, DEAL_MS, DEAL_TURN } from '../src/lib/deckstack'
import { reducedMotion } from '../src/lib/motion'
import type { SessionView } from '../src/lib/room'
import { biddingState, C, dealtState, lastTrickState, playingState } from './helpers'

const SEATS = [0, 1, 2, 3]

afterEach(() => vi.unstubAllGlobals())

const stubReducedMotion = () =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }))

/** The elements whose opening tag passes `match`, each with its content. */
function elements(html: string, match: (tag: string) => boolean): string[] {
  const out: string[] = []
  for (const open of html.matchAll(/<([a-z][a-z0-9]*)[^>]*>/gi)) {
    if (!match(open[0])) continue
    let depth = 0
    for (const t of html.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}(?=[\\s>])[^>]*>`, 'g'))) {
      depth += t[1] ? -1 : 1
      if (depth === 0) {
        out.push(html.slice(open.index, open.index + t.index + t[0].length))
        break
      }
    }
  }
  return out
}
const byClass = (html: string, cls: string) =>
  elements(html, (tag) => (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/).includes(cls))
const count = (html: string, cls: string) => byClass(html, cls).length

const clean = (html: string) => html.replace(/<!--.*?-->/gs, '')

function table(s: State, my: number): string {
  const view = {
    room: { pub: toPublic(s), seats: [null, null, null, null] },
    hand: visibleHand(s, my),
    mySeat: my,
    state: null,
    legal: [],
    hostStale: false,
    offline: false,
  } as unknown as SessionView
  const props = { view, send: () => {}, isHost: false, onnewmatch: () => {}, onkick: () => {} }
  return clean(render(Table, { props }).body)
}
const turned = (s: State, props: { fresh?: boolean; animate?: boolean } = {}) =>
  byClass(clean(render(TurnedCards, { props: { pub: toPublic(s), seat: s.dealer, ...props } }).body), 'mini-card')
const trickArea = (s: State, my: number, animate?: boolean) =>
  byClass(clean(render(TrickArea, { props: { pub: toPublic(s), my, animate } }).body), 'trick-card')
const boomke = (s: State, animate?: boolean) =>
  clean(render(Boomke, { props: { marks: s.marks, myTeam: 0, phase: s.phase, animate } }).body)

const pass = (s: State) => apply(s, { type: 'bid', seat: toPublic(s).actionSeats[0], play: false })
const goes = (s: State) => apply(s, { type: 'bid', seat: toPublic(s).actionSeats[0], play: true })

const FOUR: TrickCard[] = [
  { seat: 1, card: C('S', 'K') },
  { seat: 2, card: C('S', '10') },
  { seat: 3, card: C('S', '9') },
  { seat: 0, card: C('S', 'A') },
]
const fullTrick = () => playingState({ trick: FOUR })
const lingering = (leader = 0) =>
  playingState({ lastTrick: FOUR, leader, turn: leader, tricksPlayed: 3, tricksWon: leader % 2 ? [1, 2] : [2, 1] })
/** Seat 0 wins the last trick; the defenders (team 0) win the hand. */
const scored = (lines: [number, number] = [13, 13]) =>
  apply(lastTrickState({ tricksWon: [1, 4], lines, trick: FOUR.slice(0, 3), turn: 0, card: C('S', 'A') }), {
    type: 'play',
    seat: 0,
    card: C('S', 'A'),
  })

/** The dealer draw after one and after two lifts. */
function draws(): State[] {
  let s: State = playingState({
    phase: 'DEALER_DRAW',
    dealerDraw: {
      drawer: [0, 1],
      draws: [{ seat: 0, card: C('H', 'K') }],
      packetA: 6,
      deck: null,
      pending: 1,
      winnerSeat: null,
    },
  })
  const one = s
  s = structuredClone(s)
  Object.assign(s.dealerDraw!, { pending: 2, winnerSeat: 0 })
  s.dealerDraw!.draws.push({ seat: 1, card: C('C', '9') })
  return [one, s]
}

/** Three passes: the second turned card comes up. */
const secondUp = () => pass(pass(pass(biddingState(C('H', '9'), C('S', 'K'), 0))))

describe('CardView', () => {
  const card = (props: { card: ReturnType<typeof C> | null; flip?: boolean }) =>
    clean(render(CardView, { props }).body)
  const parts = (html: string) => [count(html, 'card-flip'), count(html, 'card-face'), count(html, 'card-back')]

  test('flip puts one face and one back in one turning wrapper', () => {
    const html = card({ card: C('H', 'K'), flip: true })
    expect(parts(html)).toEqual([1, 1, 1])
    expect(parts(byClass(html, 'card-flip')[0])).toEqual([1, 1, 1])
  })

  test('without flip there is only the face', () => {
    expect(parts(card({ card: C('H', 'K') }))).toEqual([0, 1, 0])
  })

  test('an unknown card is only a back', () => {
    expect(parts(card({ card: null, flip: true }))).toEqual([0, 0, 1])
  })
})

describe('the deal', () => {
  test('my own dealt cards turn, until the first bid', () => {
    const s = dealtState(3, 1)
    const cards = byClass(table(s, 0), 'hand-card')
    expect(cards).toHaveLength(6)
    for (const c of cards) {
      expect(count(c, 'dealt')).toBe(1)
      expect(count(c, 'card-flip')).toBe(1)
    }
    const later = byClass(table(pass(s), 0), 'hand-card')
    expect(later).toHaveLength(6)
    for (const c of later) expect(count(c, 'card-flip')).toBe(0)
  })

  test.each(SEATS)('dealer %i: each card turns as it lands, and all fit in DEAL_MS', (dealer) => {
    const styles = [...table(dealtState(3, dealer), 0).matchAll(/style="([^"]*--turn-at[^"]*)"/g)].map((m) => m[1])
    expect(styles).toHaveLength(24)
    const ms = (style: string, prop: string) => Number(new RegExp(`${prop}: (\\d+)ms`).exec(style)![1])
    for (const st of styles) {
      expect(ms(st, '--turn-at')).toBe(ms(st, '--d') + DEAL_FLY)
      expect(ms(st, '--turn')).toBe(DEAL_TURN)
    }
    expect(Math.max(...styles.map((st) => ms(st, '--turn-at'))) + DEAL_TURN).toBeLessThanOrEqual(DEAL_MS)
  })

  test("the dealer's own hand is blind, turns when the bidding ends, then lies still", () => {
    const s = dealtState(3, 0)
    const blind = byClass(table(s, 0), 'hand-card')
    expect(blind).toHaveLength(4)
    for (const c of blind) expect([count(c, 'card-back'), count(c, 'card-face')]).toEqual([1, 0])

    const play = goes(s)
    expect([play.phase, play.log.at(-1)!.t]).toEqual(['PLAYING', 'play-call'])
    const open = byClass(table(play, 0), 'hand-card')
    expect(open).toHaveLength(4)
    for (const c of open) expect(count(c, 'card-flip')).toBe(1)

    const later = { ...play, log: [...play.log, { t: 'troefke', seat: 1 }] }
    const still = byClass(table(later, 0), 'hand-card')
    expect(still).toHaveLength(4)
    for (const c of still) expect([count(c, 'card-flip'), count(c, 'card-face')]).toEqual([0, 1])
  })

  test('another player does not see their hand turn when the bidding ends', () => {
    for (const c of byClass(table(goes(dealtState(3, 0)), 1), 'hand-card')) expect(count(c, 'card-flip')).toBe(0)
  })

  test('no face of an unknown card is in the page', () => {
    const s = dealtState(3, 1)
    expect(count(table(s, 0), 'card-face')).toBe(7)
    expect(count(table(s, 1), 'card-face')).toBe(1)
  })
})

test('the cards of the dealer draw turn', () => {
  draws().forEach((s, i) => {
    const cards = byClass(table(s, 0), 'drawn-card')
    expect(cards).toHaveLength(i + 1)
    for (const c of cards) expect(count(c, 'card-flip')).toBe(1)
  })
})

describe('turned cards', () => {
  test('the first card turns in the deal, the second stays down', () => {
    const [first, second] = turned(dealtState(3, 1), { fresh: true })
    expect(count(first, 'card-flip')).toBe(1)
    expect([count(second, 'card-face'), count(second, 'card-back')]).toEqual([0, 1])
  })

  test('the second card turns when it comes up, then lies still', () => {
    const s = secondUp()
    expect(s.log.at(-1)!.t).toBe('second-card')
    const [first, second] = turned(s)
    expect(count(first, 'card-flip')).toBe(0)
    expect(count(second, 'card-flip')).toBe(1)
    const later = turned(pass(s))[1]
    expect([count(later, 'card-flip'), count(later, 'card-face'), count(later, 'card-back')]).toEqual([0, 1, 0])
  })
})

describe('trick', () => {
  test.each(SEATS)('seat %i: the cards of the others turn, mine does not', (my) => {
    for (const s of [fullTrick(), lingering()]) {
      const cards = trickArea(s, my)
      expect(cards).toHaveLength(4)
      for (const c of cards) expect(count(c, 'card-flip')).toBe(count(c, 'tp0') ? 0 : 1)
      expect(cards.filter((c) => count(c, 'tp0'))).toHaveLength(1)
    }
  })

  const pileOf = (html: string, team: number) => elements(html, (tag) => tag.includes(`data-pile="${team}"`))

  test.each(SEATS)("seat %i: the winner's pile lies at my partner or at my left opponent", (my) => {
    for (const winner of SEATS) {
      const html = table(lingering(winner), my)
      const team = teamOf(winner)
      expect([pileOf(html, 0).length, pileOf(html, 1).length]).toEqual([1, 1])
      const [mine, other] = team === teamOf(my) ? ['seat-p2', 'seat-p1'] : ['seat-p1', 'seat-p2']
      expect(pileOf(byClass(html, mine)[0], team)).toHaveLength(1)
      expect(pileOf(byClass(html, other)[0], team)).toHaveLength(0)
    }
  })

  test('both piles have a place without tricks, in the score screen and at the cut', () => {
    const over = scored()
    for (const s of [playingState(), over, apply(over, { type: 'next', seat: 0 })]) {
      const html = table(s, 0)
      expect([pileOf(html, 0).length, pileOf(html, 1).length]).toEqual([1, 1])
    }
  })

  test('a trick on the felt is not on the pile yet, also in the score screen', () => {
    const over = scored([1, 13])
    expect([scored().phase, over.phase]).toEqual(['SCORED', 'GAME_OVER'])
    for (const [s, mine, theirs] of [
      [lingering(), 1, 1],
      [scored(), 1, 4],
      [over, 1, 4],
    ] as const) {
      const html = table(s, 0)
      expect(count(html, 'trick-card')).toBe(4)
      expect(count(pileOf(html, 0)[0], 'pile-card')).toBe(mine)
      expect(count(pileOf(html, 1)[0], 'pile-card')).toBe(theirs)
    }
  })

  test('the felt is empty at the cut of the next hand', () => {
    const s = apply(scored(), { type: 'next', seat: 0 })
    expect(s.phase).toBe('CUTTING')
    expect(count(table(s, 0), 'trick-card')).toBe(0)
  })
})

test.each([
  ['SCORED', [13, 13]],
  ['GAME_OVER', [1, 13]],
] as const)('Boomke does not draw marks that were there at the first render in %s', (phase, lines) => {
  const s = scored([...lines])
  expect(s.phase).toBe(phase)
  const html = boomke(s)
  expect([count(html, 'scratch'), count(html, 'koei-tail')]).toEqual([1, 1])
  expect(count(html, 'draw')).toBe(0)
})

describe('reduced motion', () => {
  test('is off without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(reducedMotion()).toBe(false)
  })

  test('shows the same cards without a turn', () => {
    const s = dealtState(3, 1)
    const blind = dealtState(3, 0)
    const all = () => [
      table(s, 0),
      table(blind, 0),
      table(goes(blind), 0),
      ...draws().map((d) => table(d, 0)),
      turned(s, { fresh: true }).join(''),
      turned(secondUp()).join(''),
      trickArea(fullTrick(), 0).join(''),
      trickArea(lingering(), 0).join(''),
    ]
    const moving = all()
    stubReducedMotion()
    const still = all()
    still.forEach((html, i) => {
      expect(count(moving[i], 'card-flip')).toBeGreaterThan(0)
      expect(count(html, 'card-flip')).toBe(0)
      expect(byClass(html, 'card-face')).toEqual(byClass(moving[i], 'card-face'))
      // Each turning card has one extra back; the backs of unknown cards stay.
      expect(count(html, 'card-back')).toBe(count(moving[i], 'card-back') - count(moving[i], 'card-flip'))
    })
  })
})

describe('the replay (animate off)', () => {
  test('shows the turned cards and the trick at once', () => {
    const shown = [...turned(secondUp(), { animate: false }), ...trickArea(fullTrick(), 0, false)]
    expect(shown).toHaveLength(6)
    for (const c of shown) expect([count(c, 'card-flip'), count(c, 'card-face')]).toEqual([0, 1])
  })

  test('shows all score marks at once', () => {
    const html = boomke(scored(), false)
    expect(count(html, 'mark')).toBe(26)
    expect([count(html, 'scratch'), count(html, 'koei-tail'), count(html, 'koei-hair')]).toEqual([1, 1, 1])
    expect(count(html, 'draw')).toBe(0)
  })
})
