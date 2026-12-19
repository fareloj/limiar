<script lang="ts">
  import { ArrowUp, Clock3, MessageSquarePlus, MessagesSquare, Square } from '@lucide/svelte'
  import { tick } from 'svelte'
  import { textModels } from '../lib/api'
  import { duration } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { billingSummary } from '../lib/usage'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'

  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  let input: HTMLTextAreaElement
  let thread: HTMLDivElement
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
      if (!event.repeat) studio.run()
    }
  }

  $effect(() => {
    const last = book.textTurns.at(-1)
    const waiting = studio.waiting
    if (last || waiting) {
      void tick().then(() => {
        if (thread) thread.scrollTop = thread.scrollHeight
        if (!waiting && !studio.modal && !confirming) input?.focus({ preventScroll: true })
      })
    }
  })
</script>

<section class="workspace chat" aria-label={t('textChat.aria')}>
  <div class="pane context">
    <div class="row pane-head">
      <h2>{t('textChat.context')}</h2>
      <button class="plain end" disabled={studio.busy} onclick={() => (studio.modal = 'text-models')}>
        {t('textChat.models')}
      </button>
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
    <div class="row pane-head">
      <h2>{t('textChat.title')}</h2>
      <button
        class="plain end"
        disabled={studio.busy || !book.textTurns.length}
        onclick={() => (confirming = true)}
      >
        <MessageSquarePlus size={16} />{t('textChat.newChat')}
      </button>
    </div>
    <div class="thread" bind:this={thread} role="log" aria-label={t('textChat.logAria')}>
      {#if !book.textTurns.length && !studio.waiting}
        <div class="blank">
          <MessagesSquare size={38} />
          <h3>{t('textChat.emptyTitle')}</h3>
          <p>{t('textChat.emptyBody', { model: textModels[book.textModel] })}</p>
        </div>
      {/if}
      {#each book.textTurns as turn}
        {@const billing = billingSummary(turn.usage)}
        <p class="sent">{turn.question}</p>
        <article class="llm-reply">
          <div class="row llm-metadata">
            <strong>{textModels[turn.model]}</strong>
            <span class="end row"><Clock3 size={14} />{duration(turn.durationMs)}</span>
            {#if turn.usage?.completion_tokens != null}<span>
                {t('textChat.outputTokens', {
                  count: formatNumber(turn.usage.completion_tokens),
                })}
              </span>{/if}
            {#if billing}<span class="billing">{billing}</span>{/if}
          </div>
          <p class="llm-text">{turn.text}</p>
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
