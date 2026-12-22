<script module lang="ts">
  const loadCompare = () => import('./components/Compare.svelte')
  const loadConversation = () => import('./components/Conversation.svelte')
  const loadTextConversation = () => import('./components/TextConversation.svelte')
  const loadGames = () => import('./components/Games.svelte')
  const loadMultimodal = () => import('./components/Multimodal.svelte')
  const loadEmbeddings = () => import('./components/Embeddings.svelte')
  const loadBench = () => import('./components/Bench.svelte')
  const loadDocs = () => import('./components/Docs.svelte')
  const loadSettings = () => import('./components/Settings.svelte')
  const loadAssistant = () => import('./components/AssistantPopup.svelte')
</script>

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
  import Dialog from './components/Dialog.svelte'
  import Lazy from './components/Lazy.svelte'

  const studio = new Studio()
  let assistantMounted = $state(false)

  $effect(() => {
    if (studio.assistantOpen) assistantMounted = true
  })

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
    studio.refreshKeys()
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
      if (studio.busy) return
      if (studio.view === 'chat' && studio.chatMode === 'text' && studio.textChatView === 'compare') {
        studio.requestTextCompare()
      } else {
        void studio.run()
      }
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
        <button class="plain" onclick={() => studio.openKeyDialog()}>{t('app.configureKey')}</button>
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
      <Lazy load={loadGames} {studio} />
    {:else if studio.view === 'lab' && studio.labMode === 'media'}
      <Lazy load={loadMultimodal} {studio} />
    {:else if studio.view === 'lab'}
      <div class="workspace lab">
        <Editor {studio} />
        <Results {studio} />
      </div>
    {:else if studio.view === 'compare'}
      <Lazy load={loadCompare} {studio} />
    {:else if studio.view === 'embeddings'}
      <Lazy load={loadEmbeddings} {studio} />
    {:else if studio.view === 'bench'}
      <Lazy load={loadBench} {studio} />
    {:else if studio.view === 'docs'}
      <Lazy load={loadDocs} />
    {:else if studio.chatMode === 'decisions'}
      <Lazy load={loadConversation} {studio} />
    {:else}
      <Lazy load={loadTextConversation} {studio} />
    {/if}
  {/key}
</main>

{#if studio.assistantOpen || assistantMounted}
  <Lazy load={loadAssistant} {studio} />
{/if}
{#if studio.modal}<Lazy load={loadSettings} {studio} />{/if}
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
