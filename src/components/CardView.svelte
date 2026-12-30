<script lang="ts">
  import { isRedSuit, type Card } from '../engine'
  import { SUIT_GLYPH } from '../lib/i18n'
  import { reducedMotion } from '../lib/motion'

  let {
    card = null,
    flip = false,
  }: {
    card?: Card | null
    /** The card turns from its back to its face when it appears. */
    flip?: boolean
  } = $props()

  const reduced = reducedMotion()
  const red = $derived(!!card && isRedSuit(card.s))
  const court = $derived(!!card && (card.r === 'J' || card.r === 'Q' || card.r === 'K'))
</script>

{#snippet face(card: Card)}
  <div class="card-face" class:red class:black={!red} class:court>
    <span class="corner tl"><b>{card.r}</b><i>{SUIT_GLYPH[card.s]}</i></span>
    <span class="center"
      >{#if court}<span class="court-letter">{card.r}</span>{:else}{SUIT_GLYPH[card.s]}{/if}</span
    >
    {#if court}<span class="court-suit">{SUIT_GLYPH[card.s]}</span>{/if}
    <span class="corner br"><b>{card.r}</b><i>{SUIT_GLYPH[card.s]}</i></span>
  </div>
{/snippet}

{#if card && flip && !reduced}
  <div class="card-flip">
    {@render face(card)}
    <div class="card-back"></div>
  </div>
{:else if card}
  {@render face(card)}
{:else}
  <div class="card-back"></div>
{/if}
