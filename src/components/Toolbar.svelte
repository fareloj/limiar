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
  import { t } from '../lib/i18n'
  import type { TranslationKey } from '../lib/locales/en'
  import LanguageMenu from './LanguageMenu.svelte'
  import Menu from './Menu.svelte'
  import WorkspaceMenu from './WorkspaceMenu.svelte'
  import { embeddingModels } from '../lib/embedding'
  import { DEFAULT_DECISION, decisionModels } from '../lib/models'
  import { providerLabel } from '../lib/providers'
  let { studio }: { studio: Studio } = $props()
  const fixedGemini = $derived(studio.view === 'lab' && studio.labMode === 'media')
  const model = $derived(decisionModels[fixedGemini ? DEFAULT_DECISION : studio.book.decisionModel])
  const embeddingModel = $derived(embeddingModels[studio.embedding.model])
  const keyProvider = $derived(studio.contextProvider())
  const keyLoaded = $derived(studio.hasKey(keyProvider))
  const links: { id: View; labelKey: TranslationKey; icon: typeof FlaskConical }[] = [
    { id: 'lab', labelKey: 'toolbar.navLab', icon: FlaskConical },
    { id: 'compare', labelKey: 'toolbar.navCompare', icon: ChartColumn },
    { id: 'chat', labelKey: 'toolbar.navChat', icon: MessageSquare },
    { id: 'embeddings', labelKey: 'toolbar.navEmbeddings', icon: Layers3 },
    { id: 'bench', labelKey: 'toolbar.navBench', icon: ListChecks },
    { id: 'docs', labelKey: 'toolbar.navDocs', icon: BookOpen },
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
    <nav aria-label={t('toolbar.navLabel')}>
      {#each links as link}
        {@const Icon = link.icon}
        <button
          aria-current={studio.view === link.id ? 'page' : undefined}
          disabled={studio.busy}
          onclick={() => go(link.id)}
        >
          <Icon size={18} />{t(link.labelKey)}
        </button>
      {/each}
    </nav>
    <div class="row end header-actions">
      <WorkspaceMenu {studio} />
      <button
        id="assistant-trigger"
        class="button assistant-trigger"
        aria-label={t('toolbar.assistant')}
        aria-expanded={studio.assistantOpen}
        aria-controls={studio.assistantOpen ? 'assistant-panel' : undefined}
        title={t('toolbar.assistant')}
        onclick={() => (studio.assistantOpen = !studio.assistantOpen)}
      >
        <CircleHelp size={17} /><span>{t('toolbar.assistant')}</span>
      </button>
      <LanguageMenu disabled={studio.busy} />
      <button
        class="button key"
        disabled={studio.busy || studio.checking}
        title={keyLoaded
          ? t('toolbar.keyLoadedTitle', { provider: providerLabel(keyProvider) })
          : t('toolbar.keyUnloadedTitle', { provider: providerLabel(keyProvider) })}
        onclick={() => studio.openKeyDialog()}
      >
        <KeyRound size={17} /><span>{t('toolbar.key')}</span>
        {#if keyLoaded}<span class="dot" aria-label={t('toolbar.keyLoaded')}></span>{/if}
      </button>
    </div>
  </div>
</header>
<div class="toolbar row shell">
  {#if studio.view === 'lab' && studio.labMode === 'games'}
    <h1>{t('toolbar.gamesHeading')}</h1>
  {:else if studio.view === 'lab' && studio.labMode === 'media'}
    <h1>{t('toolbar.multimodalHeading')}</h1>
  {:else if studio.view === 'embeddings'}
    <h1>{t('toolbar.navEmbeddings')}</h1>
  {:else if studio.view === 'bench'}
    <h1>{t('toolbar.navBench')}</h1>
  {:else if studio.view === 'docs'}
    <h1>{t('toolbar.navDocs')}</h1>
  {:else}
    <h1>
      <Menu
        label={t('toolbar.scenarioMenuLabel', { name: studio.book.draft.name })}
        styleClass="scenario-switch"
        disabled={studio.busy}
      >
        {#snippet trigger()}<span>{studio.book.draft.name}</span><ChevronDown size={19} />{/snippet}
        {#snippet children(close)}
          <span class="menu-description">{t('toolbar.scenariosDescription')}</span>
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
            <FilePlus2 size={16} />{t('toolbar.newScenario')}
          </button>
          <button
            onclick={() => {
              close()
              studio.modal = 'rename'
            }}
          >
            <Pencil size={16} />{t('toolbar.rename')}
          </button>
          <button
            onclick={() => {
              close()
              studio.duplicate()
            }}
          >
            <Copy size={16} />{t('common.duplicate')}
          </button>
          <button
            class="danger"
            onclick={() => {
              close()
              studio.modal = 'remove'
            }}
          >
            <Trash2 size={16} />{t('toolbar.deleteScenario')}
          </button>
        {/snippet}
      </Menu>
    </h1>
  {/if}
  {#if studio.view === 'chat'}
    <div class="segmented end" role="group" aria-label={t('toolbar.chatModeLabel')}>
      <button
        disabled={studio.busy}
        aria-pressed={studio.chatMode === 'decisions'}
        onclick={() => (studio.chatMode = 'decisions')}
      >
        {t('toolbar.chatDecisions')}
      </button>
      <button
        disabled={studio.busy}
        aria-pressed={studio.chatMode === 'text'}
        onclick={() => (studio.chatMode = 'text')}
      >
        <TextCursorInput size={15} />{t('toolbar.chatLLM')}
      </button>
    </div>
  {/if}
  {#if studio.view === 'lab'}
    <div class="row end lab-actions">
      {#if studio.labMode === 'editor'}
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('games')}>
          <Gamepad2 size={18} />{t('toolbar.games')}
        </button>
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('media')}>
          <ScanLine size={18} />{t('toolbar.multimodal')}
        </button>
      {:else}
        <button class="button games-link" disabled={studio.busy} onclick={() => studio.showLab('editor')}>
          {t('toolbar.backToEditor')}
        </button>
      {/if}
    </div>
  {/if}
  {#if studio.view === 'embeddings'}
    <button
      class="button model end embedding-model"
      disabled={studio.busy}
      onclick={() => (studio.modal = 'embedding-models')}
      aria-label={t('toolbar.embeddingModelsAria', {
        model: embeddingModel.name,
        provider: providerLabel(embeddingModel.provider),
      })}
      title={t('toolbar.embeddingModelsTitle')}
    >
      <Layers3 size={17} />{embeddingModel.name} <span class="provider"
        >via {providerLabel(embeddingModel.provider)}</span
      >
    </button>
  {:else if studio.view === 'chat' && studio.chatMode === 'text'}
    {#if studio.textChatView !== 'compare'}
      {@const activeTextName = studio.chatModelName(studio.book.textModel)}
      <button
        class="button model text-model"
        disabled={studio.busy}
        onclick={() => studio.openModelPicker('text-models', 'current')}
        aria-label={t('toolbar.textModelsAria', { model: activeTextName })}
        title={t('toolbar.textModelsTitle')}
      >
        <TextCursorInput size={17} />{activeTextName} <span class="provider">via OpenCode Go</span>
      </button>
    {/if}
  {:else if studio.view !== 'bench' && !(studio.view === 'chat' && studio.chatMode === 'text')}
    <button
      class="button model"
      class:end={studio.view === 'compare'}
      disabled={studio.busy || fixedGemini}
      onclick={() => studio.openModelPicker('model', 'current')}
      aria-label={t('toolbar.decisionModelsAria', {
        model: model.name,
        provider: providerLabel(model.provider),
      })}
    >
      <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
        <path
          d="M11.2 1a.82.82 0 0 1 1.6 0c.98 6.8 3.42 9.24 10.2 10.2a.82.82 0 0 1 0 1.6c-6.78.97-9.22 3.41-10.2 10.2a.82.82 0 0 1-1.6 0C10.21 16.21 7.77 13.77 1 12.8a.82.82 0 0 1 0-1.6C7.77 10.24 10.21 7.8 11.2 1"
        />
      </svg>
      {model.name} <span class="provider">via {providerLabel(model.provider)}</span>
    </button>
  {/if}
  {#if studio.view === 'compare' || (studio.view === 'lab' && studio.labMode === 'editor')}
    {#if studio.waiting}
      <button class="primary" onclick={() => studio.stop()} title={t('toolbar.stopTitle')}>
        <Square size={14} fill="currentColor" />{t('common.stop')} <span class="shortcut"
          >{studio.progress}</span
        >
      </button>
    {:else}
      <div class="split">
        <button
          class="primary"
          onclick={() => studio.run()}
          disabled={studio.busy || studio.checking}
          aria-keyshortcuts="Control+Enter"
          title={t('toolbar.runTitle')}
        >
          <Play size={16} strokeWidth={2.1} />{t('common.run')}
          <kbd aria-hidden="true" class="shortcut">Ctrl + Enter</kbd>
        </button>
        <Menu
          label={t('toolbar.repeatLabel')}
          align="end"
          styleClass="primary repeat"
          disabled={studio.busy || studio.checking}
        >
          {#snippet trigger()}<ChevronDown size={16} />{/snippet}
          {#snippet children(close)}
            <span class="menu-description">{t('toolbar.repeatDescription')}</span>
            {#each [2, 3, 5] as n}
              <button
                onclick={() => {
                  close()
                  studio.run(n)
                }}
              >
                {t('toolbar.runTimes', { count: n })}
              </button>
            {/each}
            <button
              onclick={() => {
                close()
                studio.requestDecisionCompare()
              }}
            >
              {t('compareModels.menuAction')}
            </button>
            <hr />
            <p class="menu-note">{t('toolbar.repeatNote')}</p>
          {/snippet}
        </Menu>
      </div>
    {/if}
  {/if}
</div>
