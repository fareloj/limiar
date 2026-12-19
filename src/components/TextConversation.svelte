<script lang="ts">
  import {
    ArrowUp,
    ChevronDown,
    Clock3,
    Columns2,
    MessageSquarePlus,
    MessagesSquare,
    Play,
    Square,
  } from '@lucide/svelte'
  import { tick } from 'svelte'
  import { protocolLabel } from '../lib/chat-catalog'
  import { duration } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import type { Studio } from '../lib/studio.svelte'
  import { billingSummary } from '../lib/usage'
  import Dialog from './Dialog.svelte'
  import MarkdownText from './MarkdownText.svelte'

  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  const comparing = $derived(studio.textChatView === 'compare')
  let input: HTMLTextAreaElement
  let thread = $state<HTMLDivElement | undefined>()
  let compareThread = $state<HTMLDivElement | undefined>()
  let confirming = $state(false)

  function submit(event: KeyboardEvent) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.isComposing
    ) {
      event.preventDefault()
      if (event.repeat) return
      if (comparing) studio.requestTextCompare()
      else void studio.run()
    }
  }

  $effect(() => {
    const last = book.textTurns.at(-1)
    const waiting = studio.waiting
    if (!comparing && (last || waiting)) {
      void tick().then(() => {
        if (thread) thread.scrollTop = thread.scrollHeight
        if (!waiting && !studio.modal && !confirming) input?.focus({ preventScroll: true })
      })
    }
  })

  const compareRunAt = $derived(comparing ? book.textCompare?.at : undefined)
  $effect(() => {
    const runAt = compareRunAt
    if (!runAt) return
    void tick().then(() => {
      compareThread?.querySelectorAll<HTMLElement>('.llm-scroll').forEach((el) => {
        el.scrollTop = 0
      })
    })
  })
</script>

<section class="workspace chat" aria-label={t('textChat.aria')}>
  <div class="pane context">
    <div class="row pane-head">
      <h2>{t('textChat.context')}</h2>
      {#if !comparing}
        <button
          class="plain end"
          disabled={studio.busy}
          onclick={() => studio.openModelPicker('text-models', 'current')}
        >
          {t('textChat.models')}
        </button>
      {/if}
    </div>
    <label class="check-row">
      <input
        type="checkbox"
        bind:checked={book.includeScenario}
        disabled={studio.busy || !book.draft.text.trim()}
      />
      {t('textChat.includeScenario')}
    </label>
    {#if book.draft.text.trim()}
      <p class="scenario-excerpt">{book.draft.text}</p>
    {:else}
      <p class="hint">{t('textChat.noScenarioText')}</p>
    {/if}
    <p class="hint">
      {t('textChat.contextHint')}
    </p>
  </div>
  <div class="chat-main pane">
    <div class="row pane-head chat-head">
      <h2>{t('textChat.title')}</h2>
      <div class="segmented" role="group" aria-label={t('textChat.viewGroup')}>
        <button
          disabled={studio.busy}
          aria-pressed={!comparing}
          onclick={() => (studio.textChatView = 'single')}
        >
          {t('textChat.modeSingle')}
        </button>
        <button
          disabled={studio.busy}
          aria-pressed={comparing}
          onclick={() => (studio.textChatView = 'compare')}
        >
          <Columns2 size={14} />{t('textChat.modeCompare')}
        </button>
      </div>
      <button
        class="plain end"
        disabled={studio.busy || (!book.textTurns.length && !book.textCompare)}
        onclick={() => (confirming = true)}
      >
        <MessageSquarePlus size={16} />{t('textChat.newChat')}
      </button>
    </div>

    {#if comparing}
      <div class="text-ab-bar" role="region" aria-label={t('compareModels.textRegion')}>
        <button
          type="button"
          class="pick-button"
          disabled={studio.busy}
          aria-label={`${t('compareModels.changeA', {
            model: studio.chatModelName(studio.compareTextA),
          })} · ${protocolLabel(studio.chatModelProtocol(studio.compareTextA))}`}
          aria-haspopup="dialog"
          title={t('compareModels.changeA', {
            model: studio.chatModelName(studio.compareTextA),
          })}
          onclick={() => studio.openModelPicker('text-models', 'text-a')}
        >
          <span class="slot-letter" aria-hidden="true">A</span>
          <span>{studio.chatModelName(studio.compareTextA)}</span>
          <span class="pick-protocol"
            >· {protocolLabel(studio.chatModelProtocol(studio.compareTextA))}</span
          >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <span class="hint vs-label">vs</span>
        <button
          type="button"
          class="pick-button"
          disabled={studio.busy}
          aria-label={`${t('compareModels.changeB', {
            model: studio.chatModelName(studio.compareTextB),
          })} · ${protocolLabel(studio.chatModelProtocol(studio.compareTextB))}`}
          aria-haspopup="dialog"
          title={t('compareModels.changeB', {
            model: studio.chatModelName(studio.compareTextB),
          })}
          onclick={() => studio.openModelPicker('text-models', 'text-b')}
        >
          <span class="slot-letter" aria-hidden="true">B</span>
          <span>{studio.chatModelName(studio.compareTextB)}</span>
          <span class="pick-protocol"
            >· {protocolLabel(studio.chatModelProtocol(studio.compareTextB))}</span
          >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>
      <div
        class="thread text-compare-thread"
        bind:this={compareThread}
        role="region"
        aria-label={t('compareModels.textResultsAria')}
      >
        {#if book.textCompare}
          <p class="sent">{book.textCompare.question}</p>
          {#if studio.waiting}<p class="hint" role="status">{studio.progress}</p>{/if}
          <div class="text-compare-grid">
            {#each book.textCompare.entries as entry (entry.slot)}
              {@const billing = entry.reply ? billingSummary(entry.reply.usage) : undefined}
              <article class="llm-reply text-compare-card" data-slot={entry.slot}>
                <div class="llm-identity">
                  <span class="slot-letter" aria-hidden="true">{entry.slot}</span>
                  <span class="llm-title"
                    ><strong>{studio.chatModelName(entry.model)}</strong>
                    <span class="llm-protocol">· {protocolLabel(entry.protocol)}</span></span
                  >
                </div>
                <div class="llm-meta">
                  {#if entry.reply}
                    <span><Clock3 size={13} aria-hidden="true" />{duration(entry.reply.durationMs)}</span>
                    {#if typeof entry.reply.usage?.completion_tokens === 'number' && Number.isFinite(entry.reply.usage.completion_tokens)}
                      <span>
                        {t('textChat.outputTokens', {
                          count: formatNumber(entry.reply.usage.completion_tokens),
                        })}
                      </span>
                    {/if}
                  {/if}
                  {#if billing}<span class="billing">{billing}</span>{/if}
                </div>
                <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
                <div
                  class="llm-scroll"
                  tabindex="0"
                  role="region"
                  aria-label={t('compareModels.replyAria', {
                    slot: entry.slot,
                    model: studio.chatModelName(entry.model),
                  })}
                >
                  {#if entry.reply}
                    <MarkdownText text={entry.reply.text} />
                    {#if entry.reply.finishReason === 'length'}
                      <p class="hint">{t('textChat.limit')}</p>
                    {/if}
                  {:else if entry.stopped}
                    <p class="hint" role="status">{t('compareModels.entryStopped')}</p>
                  {:else if entry.error}
                    <p class="error" role="alert">{entry.error}</p>
                  {/if}
                </div>
              </article>
            {/each}
          </div>
        {:else if studio.waiting}
          <p class="hint" role="status">{studio.progress}</p>
        {:else}
          <div class="blank">
            <Columns2 size={36} />
            <h3>{t('compareModels.textEmptyTitle')}</h3>
            <p>{t('compareModels.textEmptyBody')}</p>
          </div>
        {/if}
      </div>
    {:else}
      <div class="thread" bind:this={thread} role="log" aria-label={t('textChat.logAria')}>
        {#if !book.textTurns.length && !studio.waiting}
          <div class="blank">
            <MessagesSquare size={38} />
            <h3>{t('textChat.emptyTitle')}</h3>
            <p>{t('textChat.emptyBody', { model: studio.chatModelName(book.textModel) })}</p>
          </div>
        {/if}
        {#each book.textTurns as turn}
          {@const billing = billingSummary(turn.usage)}
          <p class="sent">{turn.question}</p>
          <article class="llm-reply">
            <div class="row llm-metadata">
              <strong>{studio.chatModelName(turn.model)}</strong>
              <span class="end row"><Clock3 size={14} />{duration(turn.durationMs)}</span>
              {#if typeof turn.usage?.completion_tokens === 'number' && Number.isFinite(turn.usage.completion_tokens)}<span>
                  {t('textChat.outputTokens', {
                    count: formatNumber(turn.usage.completion_tokens),
                  })}
                </span>{/if}
              {#if billing}<span class="billing">{billing}</span>{/if}
            </div>
            <MarkdownText text={turn.text} />
            {#if turn.finishReason === 'length'}<p class="hint">
                {t('textChat.limit')}
              </p>{/if}
          </article>
        {/each}
        {#if studio.waiting}
          <p class="sent">{book.textDraft.trim()}</p>
          <p class="hint" role="status">{studio.progress}</p>
        {/if}
      </div>
    {/if}

    <div class="compose">
      <textarea
        bind:this={input}
        bind:value={book.textDraft}
        aria-label={t('textChat.messageAria')}
        rows="2"
        maxlength="24000"
        placeholder={t('textChat.messagePlaceholder')}
        onkeydown={submit}
        disabled={studio.busy}></textarea>
      <div class="row chat-tools">
        {#if studio.waiting}
          <button class="button end" onclick={() => studio.stop()}
            ><Square size={14} />{t('common.stop')}</button
          >
        {:else if comparing}
          <span class="hint end">{t('compareModels.confirmCostNote')}</span>
          <button
            class="primary"
            onclick={() => studio.requestTextCompare()}
            disabled={studio.busy || studio.checking || !book.textDraft.trim()}
          >
            <Play size={15} />{t('compareModels.button')}
          </button>
        {:else}
          <span class="hint end">{t('chat.enterToSend')}</span>
          <button
            class="primary send"
            onclick={() => studio.run()}
            aria-label={t('textChat.sendAria')}
            title={t('textChat.sendTitle')}
            disabled={studio.busy || studio.checking || !book.textDraft.trim()}
          >
            <ArrowUp size={18} />
          </button>
        {/if}
      </div>
    </div>
  </div>
</section>

{#if confirming}
  <Dialog title={t('textChat.clearConfirmTitle')} close={() => (confirming = false)}>
    <p>{t('textChat.clearConfirmBody')}</p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={() => (confirming = false)}>{t('common.cancel')}</button>
      <button
        class="primary destructive"
        onclick={() => {
          book.clearTextChat()
          confirming = false
        }}
      >
        {t('textChat.clearButton')}
      </button>
    </div>
  </Dialog>
{/if}
