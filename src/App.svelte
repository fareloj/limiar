<script lang="ts">
  import { onMount } from 'svelte'
  import { CircleAlert, X } from '@lucide/svelte'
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

  const studio = new Studio()

  $effect(() => {
    const book = studio.book
    if (book.invalid && book.request) {
      book.invalid = false
      book.error = ''
    }
  })

  onMount(() => {
    studio.refreshKey()
    return () => clearTimeout(studio.noticeTimer)
  })
  function key(e: KeyboardEvent) {
    if (
      e.isComposing ||
      e.repeat ||
      studio.modal ||
      document.querySelector('dialog:modal') ||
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
  {#if studio.book.error}
    <div class="error-banner row" role="alert">
      <CircleAlert size={18} /><span>{studio.book.error}</span>
      {#if /401|403|chave/i.test(studio.book.error)}
        <button class="plain" onclick={() => (studio.modal = 'key')}>Configurar chave</button>
      {/if}
      <button class="icon mini end" aria-label="Dispensar erro" onclick={() => (studio.book.error = '')}>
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
    {:else if studio.chatMode === 'decisions'}
      <Conversation {studio} />
    {:else}
      <TextConversation {studio} />
    {/if}
  {/key}
</main>

{#if studio.modal}<Settings {studio} />{/if}
{#if studio.notice}<div class="toast" role="status">{studio.notice}</div>{/if}
<div class="sr" aria-live="polite">
  {#if studio.waiting}{studio.progress}
  {:else if studio.view === 'lab' && studio.book.selected && !studio.book.selected.sample}
    Execução {studio.book.selected.seq} concluída. Resultados disponíveis.
  {/if}
</div>
