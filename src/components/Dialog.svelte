<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { X } from '@lucide/svelte'
  import { t } from '../lib/i18n'
  let {
    title,
    close,
    children,
    wide = false,
    dialogClass = '',
  }: { title: string; close: () => void; children: Snippet; wide?: boolean; dialogClass?: string } =
    $props()
  let dialog: HTMLDialogElement
  const id = $props.id()
  onMount(() => {
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('[data-initial]')?.focus()
    return () => dialog?.close()
  })
</script>

<dialog bind:this={dialog} aria-labelledby={id} oncancel={close} class={dialogClass} class:wide>
  <div class="dialog-title row">
    <h2 {id}>{title}</h2>
    <button class="icon end" aria-label={t('dialog.close')} onclick={close}><X size={19} /></button>
  </div>
  {@render children()}
</dialog>
