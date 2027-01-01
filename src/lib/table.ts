import { cubicInOut, cubicOut } from 'svelte/easing'
import type { BotLevel } from '../bots/bot'
import { teamOf, type BoomkeMark, type LogEvent, type PublicState, type TrickCard } from '../engine'
import type { SeatInfo } from './net-types'

/** The level of a bot seat; null for a human or an empty seat. */
export const seatLevel = (seat: SeatInfo | null | undefined): BotLevel | null =>
  seat?.bot ? (seat.botLevel ?? 'normal') : null

/** Log events that start a new bidding round: bids before them are old. */
const BID_RESET = new Set(['deal', 'first-dealer', 'all-pass', 'second-card', 'score', 'tied'])

/** Latest bid ("Ik ga"/"Pas") each seat announced this hand, read back from the log. */
export function lastBids(log: LogEvent[]): Map<number, 'play' | 'pass'> {
  const map = new Map<number, 'play' | 'pass'>()
  for (let i = log.length - 1; i >= 0; i--) {
    const ev = log[i]
    if (BID_RESET.has(ev.t)) break
    if (ev.seat === undefined || map.has(ev.seat)) continue
    if (ev.t === 'pass' || ev.t === 'dealer-pass') map.set(ev.seat, 'pass')
    else if (ev.t === 'play-call') map.set(ev.seat, 'play')
  }
  return map
}

/** Bid bubbles stay up during bidding, the dealer announce and until the first card falls. */
export function showBids(pub: PublicState): boolean {
  return (
    pub.phase === 'BIDDING_R1' ||
    pub.phase === 'BIDDING_R2' ||
    pub.phase === 'DEALER_CHOICE' ||
    pub.phase === 'DEALING' ||
    (pub.phase === 'PLAYING' && pub.tricksPlayed === 0 && pub.trick.length === 0)
  )
}

/** The bidder's "troefke" bubble: from the ask until the first card falls. */
export const troefkeBubble = (pub: PublicState, seat: number): boolean =>
  pub.troefkeAsked && seat === pub.bidder && pub.tricksPlayed === 0 && pub.trick.length === 0

/** Cards are being played, or the hand or match is over. */
export const isPlaying = (pub: PublicState): boolean =>
  pub.phase === 'PLAYING' || pub.phase === 'SCORED' || pub.phase === 'GAME_OVER'

/** Team colour of a seat once a bidder is known and play has begun: playing or defending. */
export function sideOf(pub: PublicState, seat: number): 'decl' | 'def' | null {
  if (pub.bidder === null || !isPlaying(pub)) return null
  return teamOf(seat) === teamOf(pub.bidder) ? 'decl' : 'def'
}

/** A completed trick lingers on the felt until the winner leads again. */
export const lingerTrick = (pub: PublicState): TrickCard[] | null =>
  isPlaying(pub) && pub.trick.length === 0 ? pub.lastTrick : null

/** Trick cards to show: the trick in progress, or the lingering last one. */
export const shownTrick = (pub: PublicState): TrickCard[] | null =>
  pub.phase === 'PLAYING' && pub.trick.length > 0 ? pub.trick : lingerTrick(pub)

/** A won trick leaves the felt: its cards gather in the middle for the first
 *  `GATHER` part of the time, then fly to the pile as one. */
export const TRICK_FLY = 420
export const GATHER = 0.35

type Offset = { x: number; y: number }

/** Place of a trick card at part `u` (0-1) of that flight, from where it lies.
 *  `centre` and `pile` are the offsets to the two stops, `end` the scale on the pile. */
export function gatherAt(u: number, centre: Offset, pile: Offset, end: number): Offset & { scale: number } {
  const mix = (a: number, b: number, k: number) => a * (1 - k) + b * k
  if (u <= GATHER) {
    const k = cubicOut(u / GATHER)
    return { x: mix(0, centre.x, k), y: mix(0, centre.y, k), scale: 1 }
  }
  const k = cubicInOut((u - GATHER) / (1 - GATHER))
  return { x: mix(centre.x, pile.x, k), y: mix(centre.y, pile.y, k), scale: mix(1, end, k) }
}

/** The marks of `next` that a scored hand changed: lines and koeis it crossed,
 *  and the koei it added. Marks only ever go on at the end, so the index finds
 *  a mark back; a new match starts with a fresh tree, which has none. */
export const newMarks = (prev: BoomkeMark[], next: BoomkeMark[]): BoomkeMark[] =>
  next.filter((m, i) => (prev[i] ? m.crossed && !prev[i].crossed : m.t === 'koei'))

/** The confetti burst is only for the winner's side: losers see the score, not the party. */
export const showConfetti = (pub: PublicState, seat: number): boolean =>
  pub.phase === 'GAME_OVER' && pub.winner === teamOf(seat)

/** Fly direction from each screen position (0 bottom, 1 left, 2 top, 3 right) toward the centre. */
export const DIR = [
  { x: 0, y: 160 },
  { x: -180, y: 0 },
  { x: 0, y: -160 },
  { x: 180, y: 0 },
]
export const TILT = [-4, 3, -2, 5]

/** Relative position of `seat` seen from `my`: 0 bottom (me), 1 left, 2 top, 3 right. */
export const relSeat = (seat: number, my: number): number => (seat - my + 4) % 4
