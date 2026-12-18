<script lang="ts">
  import { ArrowUp, Clock3, MessageSquarePlus, MessagesSquare, Square } from '@lucide/svelte'
  import { tick } from 'svelte'
  import { textModels } from '../lib/api'
  import { duration } from '../lib/decision'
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

<section class="workspace chat" aria-label="Conversa com LLM">
  <div class="pane context">
    <div class="row pane-head">
      <h2>Contexto</h2>
      <button class="plain end" disabled={studio.busy} onclick={() => (studio.modal = 'text-models')}>
        Modelos de conversa
      </button>
    </div>
    <label class="check-row">
      <input
        type="checkbox"
        bind:checked={book.includeScenario}
        disabled={studio.busy || !book.draft.text.trim()}
      />
      Incluir texto do cenário
    </label>
    {#if book.draft.text.trim()}
      <p class="scenario-excerpt">{book.draft.text}</p>
    {:else}
      <p class="hint">Este cenário ainda não tem texto.</p>
    {/if}
    <p class="hint">
      O Go recebe até 30 interações anteriores. Os anexos do cenário ficam disponíveis no modo Decisões.
    </p>
  </div>
  <div class="chat-main pane">
    <div class="row pane-head">
      <h2>Conversa com LLM</h2>
      <button
        class="plain end"
        disabled={studio.busy || !book.textTurns.length}
        onclick={() => (confirming = true)}
      >
        <MessageSquarePlus size={16} />Nova conversa de texto
      </button>
    </div>
    <div class="thread" bind:this={thread} role="log" aria-label="Mensagens da LLM">
      {#if !book.textTurns.length && !studio.waiting}
        <div class="blank">
          <MessagesSquare size={38} />
          <h3>Escreva uma mensagem</h3>
          <p>Converse em texto livre com {textModels[book.textModel]}.</p>
        </div>
      {/if}
      {#each book.textTurns as turn}
        <p class="sent">{turn.question}</p>
        <article class="llm-reply">
          <div class="row llm-metadata">
            <strong>{textModels[turn.model]}</strong>
            <span class="end row"><Clock3 size={14} />{duration(turn.durationMs)}</span>
            {#if turn.usage?.completion_tokens != null}<span>
                {turn.usage.completion_tokens} tokens de saída
              </span>{/if}
          </div>
          <p class="llm-text">{turn.text}</p>
          {#if turn.finishReason === 'length'}<p class="hint">
              A resposta atingiu o limite de geração.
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
        aria-label="Mensagem para a LLM"
        rows="2"
        maxlength="24000"
        placeholder="Escreva uma mensagem…"
        onkeydown={submit}
        disabled={studio.busy}></textarea>
      <div class="row chat-tools">
        {#if studio.waiting}
          <button class="button end" onclick={() => studio.stop()}><Square size={14} />Parar</button>
        {:else}
          <span class="hint end">Enter para enviar</span>
          <button
            class="primary send"
            onclick={() => studio.run()}
            aria-label="Enviar mensagem"
            title="Enviar mensagem"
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
  <Dialog title="Iniciar nova conversa de texto?" close={() => (confirming = false)}>
    <p>O histórico de texto deste cenário será apagado da sessão.</p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={() => (confirming = false)}>Cancelar</button>
      <button
        class="primary destructive"
        onclick={() => {
          book.clearTextChat()
          confirming = false
        }}
      >
        Nova conversa de texto
      </button>
    </div>
  </Dialog>
{/if}
