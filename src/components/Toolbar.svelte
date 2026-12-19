<script lang="ts">
  import {
    BookOpen,
    ChartColumn,
    Check,
    ChevronDown,
    CircleHelp,
    Copy,
    FilePlus2,
    FlaskConical,
    Gamepad2,
    KeyRound,
    Layers3,
    MessageSquare,
    Pencil,
    Play,
    Square,
    TextCursorInput,
    Trash2,
    ScanLine,
    ListChecks,
  } from '@lucide/svelte'
  import type { Studio, View } from '../lib/studio.svelte'
  import Menu from './Menu.svelte'
  import WorkspaceMenu from './WorkspaceMenu.svelte'
  import { textModels } from '../lib/api'
  import { embeddingModels } from '../lib/embedding'
  import { DEFAULT_DECISION, decisionModels } from '../lib/models'
  let { studio }: { studio: Studio } = $props()
  const fixedGemini = $derived(studio.view === 'lab' && studio.labMode === 'media')
  const model = $derived(decisionModels[fixedGemini ? DEFAULT_DECISION : studio.book.decisionModel])
  const links = [
    { id: 'lab', name: 'Laboratório', icon: FlaskConical },
    { id: 'compare', name: 'Comparar', icon: ChartColumn },
    { id: 'chat', name: 'Conversa', icon: MessageSquare },
    { id: 'embeddings', name: 'Embeddings', icon: Layers3 },
    { id: 'bench', name: 'Bancada', icon: ListChecks },
    { id: 'docs', name: 'Docs', icon: BookOpen },
  ] as const
  function go(view: View) {
    studio.navigate(view)
  }
</script>

<header class="app-header">
  <div class="row shell">
    <div class="brand" aria-label="Limiar">
      <svg width="33" height="33" viewBox="0 0 33 33" aria-hidden="true" fill="currentColor">
        <circle cx="5" cy="9.5" r="4" /><circle cx="5" cy="22.5" r="4" />
        <rect x="12.5" y="1" width="8" height="30" rx="4" /><rect
          x="24"
          y="8"
          width="8"
          height="16"
          rx="4"
        />
      </svg>
      Limiar
    </div>
    <nav aria-label="Modos de teste">
      {#each links as link}
        {@const Icon = link.icon}
        <button
          aria-current={studio.view === link.id ? 'page' : undefined}
          disabled={studio.busy}
          onclick={() => go(link.id)}
        >
          <Icon size={18} />{link.name}
        </button>
      {/each}
    </nav>
    <div class="row end header-actions">
      <WorkspaceMenu {studio} />
      <button
        id="assistant-trigger"
        class="button assistant-trigger"
        aria-label="Ajuda com IA"
        aria-expanded={studio.assistantOpen}
        aria-controls={studio.assistantOpen ? 'assistant-panel' : undefined}
        title="Ajuda com IA"
        onclick={() => (studio.assistantOpen = !studio.assistantOpen)}
      >
        <CircleHelp size={17} /><span>Ajuda com IA</span>
      </button>
      <button
        class="button key"
        disabled={studio.busy || studio.checking}
        title={studio.origin ? 'Chave carregada · Configurar API' : 'Configurar chave do OpenCode Go'}
        onclick={() => (studio.modal = 'key')}
      >
        <KeyRound size={17} /><span>Chave da API</span>
        {#if studio.origin}<span class="dot" aria-label="Chave carregada"></span>{/if}
      </button>
    </div>
  </div>
</header>
<div class="toolbar row shell">
  {#if studio.view === 'lab' && studio.labMode === 'games'}
    <h1>Jogos do laboratório</h1>
  {:else if studio.view === 'lab' && studio.labMode === 'media'}
    <h1>Testes multimodais</h1>
  {:else if studio.view === 'embeddings'}
    <h1>Embeddings</h1>
  {:else if studio.view === 'bench'}
    <h1>Bancada</h1>
  {:else if studio.view === 'docs'}
    <h1>Docs</h1>
  {:else}
    <h1>
      <Menu
        label={'Cenários · ' + studio.book.draft.name}
        styleClass="scenario-switch"
        disabled={studio.busy}
      >
        {#snippet trigger()}<span>{studio.book.draft.name}</span><ChevronDown size={19} />{/snippet}
        {#snippet children(close)}
          <span class="menu-description">Cenários desta sessão</span>
          {#each studio.books as item, i}
            <button
              class:chosen={studio.active === i}
              onclick={() => {
                close()
                studio.choose(i)
              }}
            >
              <span class="truncate">{item.draft.name}</span>{#if i === studio.active}<Check
                  size={16}
                  class="end"
                />{/if}
            </button>
          {/each}
          <hr />
          <button
            onclick={() => {
              close()
              studio.modal = 'create'
            }}
          >
            <FilePlus2 size={16} />Novo cenário
          </button>
          <button
            onclick={() => {
              close()
              studio.modal = 'rename'
            }}
          >
            <Pencil size={16} />Renomear
          </button>
          <button
            onclick={() => {
              close()
              studio.duplicate()
            }}
          >
            <Copy size={16} />Duplicar
          </button>
          <button
            class="danger"
            onclick={() => {
              close()
              studio.modal = 'remove'
            }}
          >
            <Trash2 size={16} />Excluir cenário
          </button>
        {/snippet}
      </Menu>
    </h1>
  {/if}
  {#if studio.view === 'chat'}
    <div class="segmented end" role="group" aria-label="Modo da conversa">
      <button
        disabled={studio.busy}
        aria-pressed={studio.chatMode === 'decisions'}
        onclick={() => (studio.chatMode = 'decisions')}
      >
        Decisões
      </button>
      <button
        disabled={studio.busy}
        aria-pressed={studio.chatMode === 'text'}
        onclick={() => (studio.chatMode = 'text')}
      >
        <TextCursorInput size={15} />LLM
      </button>
    </div>
  {/if}
  {#if studio.view === 'lab'}
    <div class="row end lab-actions">
      {#if studio.labMode === 'editor'}
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('games')}>
          <Gamepad2 size={18} />Jogos
        </button>
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('media')}>
          <ScanLine size={18} />Multimodal
        </button>
      {:else}
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('editor')}>
          Voltar ao editor
        </button>
      {/if}
    </div>
  {/if}
  {#if studio.view === 'embeddings'}
    <button
      class="button model end embedding-model"
      disabled={studio.busy}
      onclick={() => (studio.modal = 'embedding-models')}
      aria-label={embeddingModels[studio.embedding.model].name + ' via OpenCode Go · Modelos de embedding'}
      title="Modelos de embedding"
    >
      <Layers3 size={17} />{embeddingModels[studio.embedding.model].name} <span class="provider"
        >via OpenCode Go</span
      >
    </button>
  {:else if studio.view === 'chat' && studio.chatMode === 'text'}
    <button
      class="button model text-model"
      disabled={studio.busy}
      onclick={() => (studio.modal = 'text-models')}
      aria-label={textModels[studio.book.textModel] + ' via OpenCode Go · Modelos de conversa'}
      title="Modelos de conversa"
    >
      <TextCursorInput size={17} />{textModels[studio.book.textModel]} <span class="provider"
        >via OpenCode Go</span
      >
    </button>
  {:else if studio.view !== 'bench'}
    <button
      class="button model"
      class:end={studio.view === 'compare'}
      disabled={studio.busy || fixedGemini}
      onclick={() => (studio.modal = 'model')}
      aria-label={model.name + ' via OpenCode Go · Modelos de decisão'}
    >
      <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
        <path
          d="M11.2 1a.82.82 0 0 1 1.6 0c.98 6.8 3.42 9.24 10.2 10.2a.82.82 0 0 1 0 1.6c-6.78.97-9.22 3.41-10.2 10.2a.82.82 0 0 1-1.6 0C10.21 16.21 7.77 13.77 1 12.8a.82.82 0 0 1 0-1.6C7.77 10.24 10.21 7.8 11.2 1"
        />
      </svg>
      {model.name} <span class="provider">via OpenCode Go</span>
    </button>
  {/if}
  {#if studio.view === 'compare' || (studio.view === 'lab' && studio.labMode === 'editor')}
    {#if studio.waiting}
      <button class="primary" onclick={() => studio.stop()} title="Interromper execução">
        <Square size={14} fill="currentColor" />Parar <span class="shortcut">{studio.progress}</span>
      </button>
    {:else}
      <div class="split">
        <button
          class="primary"
          onclick={() => studio.run()}
          disabled={studio.busy || studio.checking}
          aria-keyshortcuts="Control+Enter"
          title="Executar uma vez (Ctrl+Enter)"
        >
          <Play size={16} strokeWidth={2.1} />Executar
          <kbd aria-hidden="true" class="shortcut">Ctrl + Enter</kbd>
        </button>
        <Menu
          label="Repetir e comparar"
          align="end"
          styleClass="primary repeat"
          disabled={studio.busy || studio.checking}
        >
          {#snippet trigger()}<ChevronDown size={16} />{/snippet}
          {#snippet children(close)}
            <span class="menu-description">Repetir o mesmo cenário</span>
            {#each [2, 3, 5] as n}
              <button
                onclick={() => {
                  close()
                  studio.run(n)
                }}
              >
                Executar {n} vezes e comparar
              </button>
            {/each}
            <hr />
            <p class="menu-note">Cada execução usa uma chamada do seu plano Go.</p>
          {/snippet}
        </Menu>
      </div>
    {/if}
  {/if}
</div>
