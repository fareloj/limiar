<script lang="ts">
  import type { Provider } from '../lib/providers'

  let { provider }: { provider: Provider } = $props()

  const markClass = $derived(provider === 'go' ? 'opencode' : 'openrouter')
  const src = $derived(
    provider === 'go'
      ? '/providers/opencode-logo-light.svg'
      : '/providers/openrouter-glyph-ink.svg',
  )
</script>

<img class="provider-mark {markClass}" {src} alt="" aria-hidden="true" draggable="false" />
