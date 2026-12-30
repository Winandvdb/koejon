<script lang="ts">
  import type { Snippet } from 'svelte'
  import { fly, type TransitionConfig } from 'svelte/transition'
  import { teamOf, type PublicState } from '../engine'
  import { reducedMotion } from '../lib/motion'
  import { DIR, gatherAt, lingerTrick, relSeat, shownTrick, TILT, TRICK_FLY } from '../lib/table'
  import CardView from './CardView.svelte'

  let {
    pub,
    my,
    animate = true,
    children,
  }: {
    pub: PublicState
    /** Seat at the bottom. */
    my: number
    /** The replay shows the cards at once. */
    animate?: boolean
    /** Extra layers on the felt (the live table's decks). */
    children?: Snippet
  } = $props()

  const linger = $derived(lingerTrick(pub))
  const cards = $derived(shownTrick(pub))
  const reduced = reducedMotion()

  const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

  /** A won trick gathers in the middle and flies to the pile of `team`. It writes
   *  `translate` and `scale`: `transform` would turn the path with the card's tilt. */
  function toPile(node: HTMLElement, { team }: { team: number }): TransitionConfig {
    const area = node.closest('.trick-area')
    const pile = node.closest('.felt')?.querySelector<HTMLElement>(`[data-pile="${team}"]`)
    // Hand 0 is a new match: the last trick of a match does not fly.
    if (!animate || reduced || !area || !pile || pub.handNumber === 0) return { duration: 0 }
    const from = area.getBoundingClientRect()
    const mid = middle(from)
    const to = middle(pile.getBoundingClientRect())
    // The place at rest: the card can still be flying in.
    const centre = {
      x: from.width / 2 - node.offsetLeft - node.offsetWidth / 2,
      y: from.height / 2 - node.offsetTop - node.offsetHeight / 2,
    }
    const stop = { x: centre.x + to.x - mid.x, y: centre.y + to.y - mid.y }
    const end = pile.offsetWidth / node.offsetWidth
    return {
      duration: TRICK_FLY,
      css: (t, u) => {
        const p = gatherAt(u, centre, stop, end)
        return `translate: ${p.x}px ${p.y}px; scale: ${p.scale}; opacity: ${Math.min(1, t / 0.15)}`
      },
    }
  }
</script>

<div class="trick-area">
  <!-- One keyed list across trick → linger: cards already on the felt
       stay put, only the newly played card flies in. No `{#if}` around it: a
       local `out:` does not play when an outer block closes, and the last trick
       of a hand must fly too. A global `out:` would hold the whole table when
       a player leaves. -->
  {#each cards ?? [] as tc, i ((linger ? pub.tricksPlayed - 1 : pub.tricksPlayed) + '-' + tc.seat)}
    {@const from = DIR[relSeat(tc.seat, my)]}
    <div
      class="trick-card tp{relSeat(tc.seat, my)}"
      class:done={linger !== null}
      class:won={linger !== null && tc.seat === pub.leader}
      style="rotate: {TILT[(i + (cards?.[0].seat ?? 0)) % 4]}deg; z-index: {i + 1}"
      in:fly|global={{ x: from.x * 0.8, y: from.y * 0.8, duration: animate ? 240 : 0 }}
      out:toPile={{ team: teamOf(pub.leader) }}
    >
      <CardView card={tc.card} flip={animate && tc.seat !== my} />
    </div>
  {/each}
  {@render children?.()}
</div>
