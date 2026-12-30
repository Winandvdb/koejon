/** The player asks the system for less motion. Call it when a component starts,
 *  not at import. Old browsers have no matchMedia. */
export const reducedMotion = (): boolean =>
  !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
