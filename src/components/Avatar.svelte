<script lang="ts">
  import type { BotLevel } from '../bots/bot'
  import { LEVEL_ICON, levelNames, t } from '../lib/i18n'

  let {
    name,
    level,
  }: {
    name: string
    /** The level of a bot; null for a human. */
    level: BotLevel | null
  } = $props()
</script>

<span class="avatar" title={level ? levelNames($t)[level] : undefined}
  >{level ? LEVEL_ICON[level] : name.slice(0, 1).toUpperCase()}</span
>
