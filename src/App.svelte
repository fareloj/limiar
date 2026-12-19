<script lang="ts">
  import { onMount } from 'svelte'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { CircleAlert, X } from '@lucide/svelte'
  import { desktop } from './lib/api'
  import { t } from './lib/i18n'
  import { Studio } from './lib/studio.svelte'
  import Toolbar from './components/Toolbar.svelte'
  import Editor from './components/Editor.svelte'
  import Results from './components/Results.svelte'
  import Compare from './components/Compare.svelte'
  import Conversation from './components/Conversation.svelte'
  import Settings from './components/Settings.svelte'
  import TextConversation from './components/TextConversation.svelte'
  import Games from './components/Games.svelte'
  import Embeddings from './components/Embeddings.svelte'
  import Multimodal from './components/Multimodal.svelte'
  import Bench from './components/Bench.svelte'
  import Docs from './components/Docs.svelte'
  import AssistantPopup from './components/AssistantPopup.svelte'
  import Dialog from './components/Dialog.svelte'

  const studio = new Studio()

  $effect(() => {
    const book = studio.book
    if (book.invalid && book.request) {
      book.invalid = false
      book.error = ''
    }
  })

  $effect(() => {
    if (studio.workspace.autosave) studio.workspace.schedule(studio.captureWorkspace())
  })

  onMount(() => {
    studio.refreshKey()
    void studio.workspace.load()
    let unlisten: (() => void) | undefined
    let disposed = false
    if (
      desktop &&
      '__TAURI_INTERNALS__' in window &&
      (window.__TAURI_INTERNALS__ as { metadata?: unknown }).metadata
    ) {
      const window = getCurrentWindow()
      void window
        .onCloseRequested(async (event) => {
          if (!studio.workspace.autosave) return
          event.preventDefault()
          if (await studio.workspace.flush()) await window.destroy()
        })
        .then((stop) => {
          if (disposed) stop()
          else unlisten = stop
        })
        .catch(() => {
          studio.workspace.error = t('app.autosaveCloseError')
        })
    }
    return () => {
      disposed = true
      unlisten?.()
      clearTimeout(studio.noticeTimer)
    }
  })
  function key(e: KeyboardEvent) {
    if (
      e.isComposing ||
      e.repeat ||
      (e.target instanceof Element && e.target.closest('[data-assistant]')) ||
      studio.modal ||
      document.querySelector('dialog:modal') ||
      studio.view === 'bench' ||
      studio.view === 'docs' ||
      (studio.view === 'lab' && studio.labMode !== 'editor')
    )
      return
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (!studio.busy) studio.run()
    }
  }
</script>

<svelte:window onkeydown={key} />
<Toolbar {studio} />
<main class="shell">
  {#if studio.workspace.error}
    <div class="error-banner row" role="alert">
      <CircleAlert size={18} /><span>{studio.workspace.error}</span>
      <button
        class="icon mini end"
        aria-label={t('app.dismissWorkspaceNotice')}
        onclick={() => (studio.workspace.error = '')}
      >
        <X size={17} />
      </button>
    </div>
  {/if}
  {#if studio.book.error}
    <div class="error-banner row" role="alert">
      <CircleAlert size={18} /><span>{studio.book.error}</span>
      {#if /401|403|chave|key/i.test(studio.book.error)}
        <button class="plain" onclick={() => (studio.modal = 'key')}>{t('app.configureKey')}</button>
      {/if}
      <button
        class="icon mini end"
        aria-label={t('app.dismissError')}
        onclick={() => (studio.book.error = '')}
      >
        <X size={17} />
      </button>
    </div>
  {/if}
  {#key studio.book}
    {#if studio.view === 'lab' && studio.labMode === 'games'}
      <Games {studio} />
    {:else if studio.view === 'lab' && studio.labMode === 'media'}
      <Multimodal {studio} />
    {:else if studio.view === 'lab'}
      <div class="workspace lab">
        <Editor {studio} />
        <Results {studio} />
      </div>
    {:else if studio.view === 'compare'}
      <Compare {studio} />
    {:else if studio.view === 'embeddings'}
      <Embeddings {studio} />
    {:else if studio.view === 'bench'}
      <Bench {studio} />
    {:else if studio.view === 'docs'}
      <Docs />
    {:else if studio.chatMode === 'decisions'}
      <Conversation {studio} />
    {:else}
      <TextConversation {studio} />
    {/if}
  {/key}
</main>

<AssistantPopup {studio} />
{#if studio.modal}<Settings {studio} />{/if}
{#if studio.workspace.pending}
  <Dialog title={t('app.openWorkspaceTitle')} close={() => (studio.workspace.pending = undefined)}>
    <p>
      {t('app.openWorkspacePrefix')} <strong>{studio.workspace.pending.name}</strong>
      {t('app.openWorkspaceSuffix')}
    </p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={() => (studio.workspace.pending = undefined)}>
        {t('common.cancel')}
      </button>
      <button class="primary" onclick={() => studio.workspace.confirmOpen()}
        >{t('app.openWorkspaceConfirm')}</button
      >
    </div>
  </Dialog>
{/if}
{#if studio.notice}<div class="toast" role="status">{studio.notice}</div>{/if}
<div class="sr" aria-live="polite">
  {#if studio.waiting}{studio.progress}
  {:else if studio.view === 'lab' && studio.book.selected && !studio.book.selected.sample}
    {t('app.runCompleted', { seq: studio.book.selected.seq })}
  {/if}
</div>
