<script lang="ts">
  import { Check, Languages } from '@lucide/svelte'
  import { getLocale, setLocale, t } from '../lib/i18n'
  import Menu from './Menu.svelte'

  let { disabled = false }: { disabled?: boolean } = $props()
  const current = $derived(getLocale())
  const code = $derived(
    current === 'en' ? t('toolbar.languageShortEnglish') : t('toolbar.languageShortPortuguese'),
  )
  const triggerLabel = $derived(`${t('toolbar.language')} · ${code}`)
</script>

<Menu
  label={triggerLabel}
  styleClass="button language-trigger"
  align="end"
  {disabled}
>
  {#snippet trigger()}
    <Languages size={17} />
    <span class="language-code">{code}</span>
  {/snippet}
  {#snippet children(close)}
    <span class="menu-description">{t('toolbar.languageDescription')}</span>
    <button
      class:chosen={current === 'en'}
      onclick={() => {
        setLocale('en')
        close()
      }}
    >
      <span class="truncate">{t('toolbar.languageEnglish')}</span>
      {#if current === 'en'}<Check size={16} class="end" />{/if}
    </button>
    <button
      class:chosen={current === 'pt-BR'}
      onclick={() => {
        setLocale('pt-BR')
        close()
      }}
    >
      <span class="truncate">{t('toolbar.languagePortuguese')}</span>
      {#if current === 'pt-BR'}<Check size={16} class="end" />{/if}
    </button>
  {/snippet}
</Menu>
