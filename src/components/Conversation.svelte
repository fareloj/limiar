<script lang="ts">
  import { tick } from 'svelte'
  import {
    ArrowUp,
    ArrowUpRight,
    Braces,
    Clock3,
    FileText,
    MessageSquarePlus,
    MessagesSquare,
    Square,
  } from '@lucide/svelte'
  import { clone, duration, kinds, percent, type Prompt } from '../lib/decision'
  import { decisionModels } from '../lib/models'
  import type { Studio } from '../lib/studio.svelte'
  import QuestionKind from './QuestionKind.svelte'
  import Criteria from './Criteria.svelte'
  import AnswerGraphic from './AnswerGraphic.svelte'
  import Inspector from './Inspector.svelte'

  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  const draft = $derived(book.draft)
  const prompt = $derived(book.chatQuestion)
  const changed = $derived(book.hasDifferentContext())
  let input = $state<HTMLTextAreaElement>()!
  let thread: HTMLDivElement
  let raw = $state<number | null>(null)
  const size = $derived(book.conversations.length)
  async function useQuestion(p: Prompt) {
    const next = clone(p)
    next.id = 'pergunta'
    book.chatQuestion = next
    await tick()
    input.focus()
  }
  function submit(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      e.preventDefault()
      studio.run()
    }
  }
  $effect(() => {
    const last = book.conversations.at(-1)
    const waiting = studio.waiting
    if (thread && (last || waiting)) {
      tick().then(() => {
        if (thread) thread.scrollTop = thread.scrollHeight
        if (!waiting && !studio.modal) input?.focus({ preventScroll: true })
      })
    }
  })
</script>

<section class="workspace chat" aria-label="Conversa de decisões">
  <div class="pane context">
    <div class="row pane-head">
      <h2>Contexto</h2>
      <button class="plain end" disabled={studio.busy} onclick={() => studio.navigate('lab')}>
        Abrir no laboratório<ArrowUpRight size={16} />
      </button>
    </div>
    <p class="hint">A entrada do cenário acompanha cada pergunta.</p>
    <textarea
      class="input-text"
      rows="5"
      aria-label="Entrada da conversa"
      readonly={!!size}
      disabled={studio.busy}
      bind:value={draft.text}
      placeholder="Descreva a situação que você quer avaliar."></textarea>
    {#each draft.files as file}<span class="file row">
        <FileText size={15} /><span class="truncate">{file.name}</span>
      </span>{/each}
    <label class="check-row">
      <input type="checkbox" bind:checked={book.useHistory} disabled={studio.busy} />Incluir decisões
      anteriores
    </label>
    <p class="hint">
      {book.useHistory
        ? 'Até 30 interações vão como texto junto com a entrada.'
        : 'Cada pergunta usa apenas a entrada do cenário.'}
    </p>
    {#if draft.prompts.some((q) => q.instructions.trim())}
      <h3>Perguntas do cenário</h3>
      {#each draft.prompts.filter((q) => q.instructions.trim()) as q}
        <button class="suggest" disabled={studio.busy || changed} onclick={() => useQuestion(q)}>
          <span class={'kind ' + q.type}>{kinds[q.type]}</span>
          {q.instructions}
        </button>
      {/each}
    {/if}
  </div>
  <div class="chat-main pane">
    <div class="row pane-head">
      <h2>Conversa</h2>
      <button
        class="plain end"
        disabled={studio.busy || !size}
        onclick={() => (studio.modal = 'clear-chat')}
      >
        <MessageSquarePlus size={16} />Nova conversa
      </button>
    </div>
    <div class="thread" bind:this={thread} role="log" aria-label="Mensagens">
      {#if !size && !studio.waiting}
        <div class="blank">
          <MessagesSquare size={40} strokeWidth={1.4} />
          <h3>Pergunte sobre a entrada</h3>
          <p>
            {decisionModels[book.decisionModel].name} responde com sim ou não, uma escolha ou uma escala.
            Selecione uma pergunta do cenário ou escreva a sua.
          </p>
        </div>
      {/if}
      {#each book.conversations as run (run.seq)}
        {@const q = run.payload.questions.pergunta}
        {@const answer = run.response.answers.pergunta}
        <div class="sent">{q.instructions}</div>
        <article class={'chat-result ' + q.type}>
          <div class="row result-title">
            <span class={'kind ' + q.type}>{kinds[q.type]}</span>
            {#if answer.type !== 'refusal' && answer.confidence !== undefined}<span class="confidence">
                Confiança de {percent(answer.confidence)}
              </span>{/if}
            <span class="row end metrics"><Clock3 size={14} />{duration(run.durationMs)}</span>
            <button
              class="icon mini"
              aria-label={'JSON da interação ' + run.seq}
              title="Inspecionar JSON"
              aria-expanded={raw === run.seq}
              onclick={() => (raw = raw === run.seq ? null : run.seq)}
            >
              <Braces size={16} />
            </button>
          </div>
          {#if raw === run.seq}<Inspector {run} />{:else}<AnswerGraphic {answer} question={q} />{/if}
        </article>
      {/each}
      {#if studio.waiting}<div class="sent">{prompt.instructions}</div>
        <p class="hint" role="status">Avaliando a pergunta…</p>
        <div class="skeleton"></div>{/if}
    </div>
    {#if changed}
      <div class="stale">
        O contexto mudou. <button class="plain" onclick={() => (studio.modal = 'clear-chat')}>
          Iniciar outra conversa
        </button>
      </div>
    {:else}
      <div class="compose">
        <fieldset disabled={studio.busy}>
          {#if prompt.type !== 'noul' || prompt.yes || prompt.no}<Criteria {prompt} />{/if}
          <textarea
            aria-label="Pergunta da conversa"
            rows="2"
            bind:this={input}
            bind:value={prompt.instructions}
            onkeydown={submit}
            placeholder="Escreva uma pergunta sobre o contexto…"></textarea>
        </fieldset>
        <div class="row chat-tools">
          {#if !studio.waiting}
            <QuestionKind bind:type={prompt.type} />
            <span class="hint end">Enter para enviar</span>
            <button
              class="primary send"
              aria-label="Enviar pergunta"
              title="Enviar pergunta"
              disabled={studio.busy || studio.checking || !prompt.instructions.trim()}
              onclick={() => studio.run()}
            >
              <ArrowUp size={19} strokeWidth={2.4} />
            </button>
          {:else}
            <button class="button end" onclick={() => studio.stop()}><Square size={13} />Parar</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</section>
