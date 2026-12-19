<script lang="ts">
  import { Copy, Check } from '@lucide/svelte'
  import { pretty } from '../lib/decision'
  import { t } from '../lib/i18n'

  let { value, label = 'JSON' }: { value: unknown; label?: string } = $props()
  let copied = $state(false)
  let failed = $state(false)
  let block: HTMLPreElement
  const text = $derived(pretty(value))
  // Não cria milhares de nós para JSON contendo mídia ou muitas perguntas.
  const pieces = $derived(
    text.length > 90000
      ? []
      : text.split(
          /("(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b)/g,
        ),
  )
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      copied = true
      failed = false
      setTimeout(() => (copied = false), 1800)
    } catch {
      const range = document.createRange()
      range.selectNodeContents(block)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      failed = true
    }
  }
</script>

<div class="json-view">
  <div class="row json-label">
    <span>{label}</span><button
      class="plain end"
      onclick={copy}
      aria-label={t('json.copyAria', { label })}
    >
      {#if copied}<Check size={15} />{t('common.copied')}{:else}<Copy size={15} />{t('common.copy')}{/if}
    </button>
  </div>
  {#if failed}<p role="status" class="small">{t('json.selectionHint')}</p>{/if}
  <pre bind:this={block} role="region" aria-label={label}><code
      >{#if pieces.length}{#each pieces as piece, i}{#if i % 2 === 0}{piece}{:else}<span
              class={piece.endsWith(':') ? 'prop' : piece.startsWith('"') ? 'string' : 'num'}>{piece}</span
            >{/if}{/each}{:else}{text}{/if}</code
    ></pre>
</div>
