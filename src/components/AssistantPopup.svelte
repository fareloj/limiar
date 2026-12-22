<script lang="ts">
  import { ArrowUp, ArrowUpRight, Check, Play, Sparkles, Square, X } from '@lucide/svelte'
  import { tick } from 'svelte'
  import { textModels } from '../lib/api'
  import {
    ASSISTANT_MODEL,
    assistantPrompt,
    benchOutput,
    decisionOutput,
    decisionPreview,
    decisionWithModel,
    embeddingDraft,
    embeddingsOutput,
    parseAssistantReply,
    summarizeDecision,
    textScenarioContext,
    type AssistantAction,
    type AssistantSnapshot,
    type EmbeddingDraft,
  } from '../lib/assistant'
  import { readSuite, type BenchRun, type BenchSuite } from '../lib/bench'
  import { clone, payloadOf, shortError, type Payload, type Run } from '../lib/decision'
  import { t } from '../lib/i18n'
  import { embeddingModels, type EmbeddingRun } from '../lib/embedding'
  import { decisionModels, type DecisionModel } from '../lib/models'
  import {
    providerLabel,
    providerOfDecisionModel,
    providerOfEmbeddingModel,
    type Provider,
  } from '../lib/providers'
  import type { Notebook, Studio } from '../lib/studio.svelte'
  import JsonBlock from './JsonBlock.svelte'

  let { studio }: { studio: Studio } = $props()
  type Turn = { question: string; answer?: string; warning?: string }
  type Plan = { action: AssistantAction; workspace: Notebook[]; stamp?: string } & (
    | { target: 'lab'; title: string; payload: Payload; book?: Notebook }
    | { target: 'bench'; suite: BenchSuite; model: DecisionModel }
    | { target: 'embeddings'; draft: EmbeddingDraft }
  )
  type Output = { title: string; detail: string; rows: string[] } & (
    | { target: 'lab'; book: Notebook; run: Run }
    | { target: 'bench'; run: BenchRun }
    | { target: 'embeddings'; run: EmbeddingRun }
  )

  const session = crypto.randomUUID()
  const suggestions = $derived([
    t('assistant.suggestion1'),
    t('assistant.suggestion2'),
    t('assistant.suggestion3'),
  ])
  let turns = $state<Turn[]>([])
  let draft = $state('')
  let includeScenario = $state(false)
  let includeResult = $state(false)
  let includeHistory = $state(false)
  let plan = $state.raw<Plan | undefined>()
  let output = $state.raw<Output | undefined>()
  let work = $state<'ask' | 'run' | undefined>()
  let stopped = false
  let error = $state('')
  let applied = $state('')
  let input = $state<HTMLTextAreaElement>()
  let content = $state<HTMLDivElement>()

  const screen = $derived.by(() => {
    if (studio.view === 'lab')
      return {
        editor: t('assistant.screen.lab'),
        media: t('assistant.screen.media'),
        games: t('assistant.screen.games'),
      }[studio.labMode]
    if (studio.view === 'chat')
      return studio.chatMode === 'text'
        ? t('assistant.screen.textChat')
        : t('assistant.screen.decisionChat')
    return {
      compare: t('assistant.screen.compare'),
      bench: t('assistant.screen.bench'),
      embeddings: t('assistant.screen.embeddings'),
      docs: t('assistant.screen.docs'),
    }[studio.view]
  })

  const visibleResult = $derived.by(() => {
    if (studio.view === 'bench')
      return studio.bench.run ? benchOutput(studio.bench.run, studio.bench.baseline) : undefined
    if (studio.view === 'embeddings')
      return studio.embeddingRun ? embeddingsOutput(studio.embeddingRun) : undefined
    if (studio.view === 'lab' && studio.labMode !== 'editor') return undefined
    if (studio.view === 'chat') {
      if (studio.chatMode === 'text') {
        const last = studio.book.textTurns.at(-1)
        if (last)
          return {
            model: last.model,
            [t('assistantLib.result.question')]: last.question.slice(0, 1000),
            [t('assistantLib.result.text')]: last.text.slice(0, 3000),
          }
        return undefined
      }
      const last = studio.book.conversations.at(-1)
      return last
        ? {
            model: last.payload.model,
            [t('assistantLib.result.answers')]: summarizeDecision(last),
          }
        : undefined
    }
    const run = studio.book.selected
    return run && !run.sample
      ? { model: run.payload.model, [t('assistantLib.result.answers')]: summarizeDecision(run) }
      : undefined
  })

  const context = $derived.by((): AssistantSnapshot => ({
    screen,
    decisionModel: studio.book.decisionModel,
    benchModel: studio.bench.model,
    caseCount: studio.bench.suite.cases.length,
    optional: {
      ...(includeScenario && {
        scenario: textScenarioContext(studio.book.request, studio.book.draft.text),
      }),
      ...(includeResult && visibleResult && { result: visibleResult }),
      ...(includeHistory && {
        history: turns
          .filter((turn) => turn.answer)
          .slice(-3)
          .map((turn) => ({
            question: turn.question.slice(0, 1200),
            answer: turn.answer!.slice(0, 1600),
          })),
      }),
    },
  }))

  const isDraft = $derived(plan?.action.kind.startsWith('draft_'))
  const fresh = $derived(!plan || stillFresh(plan))
  const calls = $derived(plan?.target === 'bench' ? plan.suite.cases.length : 1)
  const proposed = $derived(
    plan?.target === 'lab'
      ? decisionModels[plan.payload.model]
      : plan?.target === 'bench'
        ? decisionModels[plan.model]
        : plan?.target === 'embeddings'
          ? embeddingModels[plan.draft.model]
          : undefined,
  )
  const proposedModel = $derived(proposed?.name ?? '')
  const proposedProvider = $derived(proposed ? providerLabel(proposed.provider) : '')

  function benchStamp() {
    return JSON.stringify([studio.bench.model, studio.bench.suite])
  }

  function stillFresh(current: Plan) {
    if (studio.books !== current.workspace) return false
    if (current.target === 'lab') {
      return (
        !current.book ||
        (studio.book === current.book && current.stamp === JSON.stringify(studio.book.request))
      )
    }
    return current.stamp === (current.target === 'bench' ? benchStamp() : JSON.stringify(studio.embedding))
  }

  function prepare(action: AssistantAction): Plan {
    const workspace = studio.books
    switch (action.kind) {
      case 'draft_scenario':
        return {
          action,
          workspace,
          target: 'lab',
          title: action.scenario.name,
          payload: payloadOf(action.scenario, action.model),
        }
      case 'run_scenario': {
        const request = studio.book.request
        if (!request) throw Error(t('assistant.errorPrepare'))
        return {
          action,
          workspace,
          target: 'lab',
          title: studio.book.draft.name,
          book: studio.book,
          payload: decisionWithModel(clone(request), action.model ?? request.model),
          stamp: JSON.stringify(request),
        }
      }
      case 'draft_bench':
      case 'run_bench':
        return {
          action,
          workspace,
          target: 'bench',
          stamp: benchStamp(),
          suite: action.kind === 'draft_bench' ? action.suite : readSuite(clone(studio.bench.suite)),
          model: action.model ?? studio.bench.model,
        }
      case 'draft_embeddings':
      case 'run_embeddings':
        return {
          action,
          workspace,
          target: 'embeddings',
          stamp: JSON.stringify(studio.embedding),
          draft: action.kind === 'draft_embeddings' ? action.draft : embeddingDraft(studio.embedding),
        }
    }
  }

  function refreshPreview() {
    if (!plan || studio.busy) return
    try {
      plan = prepare(plan.action)
      error = ''
    } catch (failure) {
      error = shortError(failure)
    }
  }

  async function scrollToBottom() {
    await tick()
    if (content) content.scrollTop = content.scrollHeight
  }

  function close() {
    studio.assistantOpen = false
    void tick().then(() => document.getElementById('assistant-trigger')?.focus())
  }

  async function send() {
    const question = draft.trim()
    if (!question || studio.busy || studio.checking || studio.modal || work) return
    if (!studio.requireKey('go')) return
    const prompt = assistantPrompt(question, context)
    const index = turns.length
    turns.push({ question })
    draft = ''
    plan = undefined
    applied = ''
    error = ''
    stopped = false
    work = 'ask'
    void scrollToBottom()
    try {
      const reply = await studio.askAssistant(session, prompt, (message) => (error = message))
      if (reply) {
        const parsed = parseAssistantReply(reply.text, reply.finishReason)
        turns[index].answer = parsed.message
        turns[index].warning = parsed.warning
        if (parsed.action) {
          try {
            plan = prepare(parsed.action)
          } catch (failure) {
            turns[index].warning = shortError(failure)
          }
        }
      } else if (stopped) {
        turns[index].answer = t('assistant.statusAborted')
      } else {
        draft = question
        turns.pop()
      }
    } finally {
      if (turns.length > 16) turns = turns.slice(-16)
      work = undefined
      void scrollToBottom()
    }
  }

  function apply(current: Plan): Notebook | undefined {
    switch (current.action.kind) {
      case 'draft_scenario':
        studio.create(current.action.scenario.name, current.action.scenario, current.action.model)
        applied = t('assistant.appliedScenario')
        return studio.book
      case 'draft_bench':
        studio.bench.suite = clone(current.action.suite)
        studio.bench.model = current.action.model
        studio.view = 'bench'
        applied = t('assistant.appliedBench')
        return
      case 'draft_embeddings':
        studio.embedding = clone(current.action.draft)
        studio.view = 'embeddings'
        applied = t('assistant.appliedEmbeddings')
        return
    }
  }

  function requiredProvider(current: Plan): Provider {
    return current.target === 'lab'
      ? providerOfDecisionModel(current.payload.model)
      : current.target === 'bench'
        ? providerOfDecisionModel(current.model)
        : providerOfEmbeddingModel(current.draft.model)
  }

  async function approve(execute: boolean) {
    const current = plan
    if (!current || work || studio.busy || studio.checking || studio.modal) return
    if (!stillFresh(current)) {
      error = t('assistant.dataChanged')
      return
    }
    if (!execute && !current.action.kind.startsWith('draft_')) return
    if (execute) {
      // A execução passa pelo Studio, que abre a aba de chave do provedor do modelo.
      // Verificar a chave antes de consumir a proposta preserva a aprovação para depois da configuração.
      if (!studio.requireKey(requiredProvider(current))) return
    }
    // Consumir a aprovação antes do primeiro await impede clique duplo ou reexecução pelo modelo.
    plan = undefined
    error = ''
    applied = ''
    try {
      const created = apply(current)
      if (!execute) return
      stopped = false
      work = 'run'
      output = undefined
      void scrollToBottom()
      const onError = (message: string) => (error = message)
      if (current.target === 'lab') {
        const book = current.book ?? created
        if (!book) throw Error(t('assistant.errorOpenScenario'))
        const run = await studio.runAssistantScenario(book, current.payload, onError)
        if (run) output = { target: 'lab', book, run, ...decisionOutput(run) }
      } else if (current.target === 'bench') {
        const run = await studio.runBenchSnapshot(current.suite, current.model, onError)
        if (run) output = { target: 'bench', run, ...benchOutput(run, studio.bench.baseline) }
      } else {
        const run = await studio.runEmbeddingSnapshot(current.draft, onError)
        if (run) output = { target: 'embeddings', run, ...embeddingsOutput(run) }
      }
      if (stopped)
        applied = output ? t('assistant.abortedResults') : t('assistant.aborted')
    } catch (failure) {
      error = shortError(failure)
    } finally {
      work = undefined
      void scrollToBottom()
    }
  }

  function openResult(result: Output) {
    const opened =
      result.target === 'lab'
        ? studio.showAssistantResult('lab', result.book, result.run.seq)
        : result.target === 'bench'
          ? studio.bench.run?.startedAt === result.run.startedAt && studio.showAssistantResult('bench')
          : studio.embeddingRun === result.run && studio.showAssistantResult('embeddings')
    if (!opened) error = t('assistant.resultGone')
  }

  function stop() {
    if (!work) return
    stopped = true
    void studio.stop()
  }

  function keyboard(event: KeyboardEvent) {
    if (event.key === 'Escape' && studio.assistantOpen && !document.querySelector('dialog:modal')) close()
  }

  $effect(() => {
    if (studio.assistantOpen) {
      void tick().then(() => input?.focus())
      void scrollToBottom()
    }
  })
</script>

<svelte:window onkeydown={keyboard} />

{#if studio.assistantOpen}
  <aside id="assistant-panel" class="assistant-popup" data-assistant aria-labelledby="assistant-title">
    <header class="assistant-head row">
      <span class="assistant-icon"><Sparkles size={20} /></span>
      <div>
        <h2 id="assistant-title">{t('assistant.heading')}</h2>
        <p>{textModels[ASSISTANT_MODEL]} · OpenCode Go</p>
      </div>
      <button class="icon end" aria-label={t('assistant.closeAria')} onclick={close}
        ><X size={19} /></button
      >
    </header>

    <div class="assistant-body" bind:this={content}>
      {#if !turns.length}
        <section class="assistant-intro">
          <h3>{t('assistant.introTitle')}</h3>
          <p class="hint">
            {t('assistant.introBody')}
          </p>
          <div class="assistant-suggestions">
            {#each suggestions as suggestion}
              <button
                class="button"
                disabled={studio.busy}
                onclick={() => {
                  draft = suggestion
                  input?.focus()
                }}
              >
                {suggestion}
              </button>
            {/each}
          </div>
        </section>
      {/if}
      <div class="assistant-thread" role="log" aria-label={t('assistant.logAria')}>
        {#each turns as turn}
          <p class="assistant-utterance">{turn.question}</p>
          {#if turn.answer}<p class="assistant-answer">{turn.answer}</p>{/if}
          {#if turn.warning}<p class="assistant-warning">{turn.warning}</p>{/if}
        {/each}
      </div>
      {#if plan}
        <section class="assistant-proposal" aria-label={t('assistant.proposalAria')}>
          <div class="row">
            <Check size={16} />
            <h3>{isDraft ? t('assistant.draftTitle') : t('assistant.runTitle')}</h3>
          </div>
          <p>
            <strong>
              {plan.target === 'lab'
                ? plan.title
                : plan.target === 'bench'
                  ? plan.suite.name
                  : t('assistant.compareLabel')}
            </strong>
          </p>
          <p class="hint">
            {calls === 1
              ? t('assistant.callsOne', {
                  model: proposedModel,
                  provider: proposedProvider,
                  count: calls,
                })
              : t('assistant.callsMany', {
                  model: proposedModel,
                  provider: proposedProvider,
                  count: calls,
                })}
          </p>
          {#if isDraft && plan.target === 'bench'}<p class="hint">
              {t('assistant.benchDraftNote')}
            </p>{/if}
          <details>
            <summary>{t('assistant.previewSummary')}</summary>
            {#if plan.target === 'lab'}
              <JsonBlock label={t('assistant.previewInput')} value={decisionPreview(plan.payload)} />
            {:else if plan.target === 'bench'}
              <JsonBlock label={t('assistant.previewCases')} value={plan.suite} />
              <p class="hint">
                {t('assistant.benchPreviewNote')}
              </p>
            {:else}
              <JsonBlock label={t('assistant.previewEmbeddings')} value={plan.draft} />
            {/if}
          </details>
          {#if !fresh}<p class="assistant-warning">{t('assistant.staleWarning')}</p>{/if}
          <div class="row assistant-actions">
            <button
              class="plain"
              onclick={() => {
                plan = undefined
                error = ''
              }}
            >
              {t('assistant.discard')}
            </button>
            {#if !fresh}
              <button class="button end" disabled={studio.busy} onclick={refreshPreview}>
                {t('assistant.refreshPreview')}
              </button>
            {:else}
              {#if isDraft}<button class="button end" disabled={studio.busy} onclick={() => approve(false)}>
                  {t('assistant.applyOnly')}
                </button>{/if}
              <button
                class="primary"
                class:end={!isDraft}
                disabled={studio.busy}
                onclick={() => approve(true)}
              >
                <Play size={15} />{isDraft ? t('assistant.applyAndRun') : t('assistant.runTest')}
              </button>
            {/if}
          </div>
        </section>
      {/if}
      {#if output}
        <section class="assistant-result" aria-label={t('assistant.resultAria')}>
          <h3>{output.title}</h3>
          <p class="hint">{output.detail}</p>
          {#if output.rows.length}<ul>
              {#each output.rows as row}<li>{row}</li>{/each}
            </ul>{/if}
          <button class="plain" disabled={studio.busy} onclick={() => openResult(output!)}>
            <ArrowUpRight size={15} />{t('assistant.openResult')}
          </button>
        </section>
      {/if}
      {#if applied}<p class="hint assistant-status" role="status">{applied}</p>{/if}
      {#if work}<p class="hint assistant-status" role="status"
          >{studio.progress || t('assistant.preparing')}</p
        >{/if}
      {#if error}<p class="assistant-warning" role="alert">{error}</p>{/if}
    </div>

    <footer class="assistant-compose">
      <details class="assistant-context">
        <summary>
          {t('assistant.contextSummary')}{includeScenario || (includeResult && visibleResult) || includeHistory
            ? ' ' + t('assistant.contextIncluded')
            : ''}
        </summary>
        <p class="hint">
          {t('assistant.contextHint')}
        </p>
        <div class="assistant-consent">
          <label>
            <input type="checkbox" bind:checked={includeScenario} /> {t('assistant.includeScenario')}
          </label>
          <label>
            <input type="checkbox" bind:checked={includeResult} disabled={!visibleResult} />
            <span>{t('assistant.includeResult')}</span>
          </label>
          <label>
            <input type="checkbox" bind:checked={includeHistory} /> {t('assistant.includeHistory')}
          </label>
        </div>
        {#if Object.keys(context.optional).length}<JsonBlock
            label={t('assistant.contextPreview')}
            value={context.optional}
          />{/if}
      </details>
      <form
        onsubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <textarea
          bind:this={input}
          bind:value={draft}
          aria-label={t('assistant.messageAria')}
          placeholder={t('assistant.placeholder')}
          rows="2"
          maxlength="4000"
          disabled={studio.busy || !!work}
          onkeydown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
              event.preventDefault()
              event.stopPropagation()
              if (!event.repeat) void send()
            }
          }}></textarea>
        <div class="row assistant-send">
          <span class="hint">{t('assistant.sendHint')}</span>
          {#if work}
            <button type="button" class="button end" onclick={stop}
              ><Square size={14} />{t('common.stop')}</button
            >
          {:else}
            <button
              class="primary end"
              type="submit"
              disabled={studio.busy || studio.checking || !draft.trim()}
            >
              <ArrowUp size={16} />{t('assistant.send')}
            </button>
          {/if}
        </div>
      </form>
    </footer>
  </aside>
{/if}
