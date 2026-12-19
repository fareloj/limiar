<script lang="ts">
  import { untrack } from 'svelte'
  import { ArrowDown, ArrowUp, ChevronDown, Copy, Ellipsis, Trash2 } from '@lucide/svelte'
  import { clone, invalidPrompt, nextId, type Prompt } from '../lib/decision'
  import type { Notebook } from '../lib/studio.svelte'
  import Criteria from './Criteria.svelte'
  import Menu from './Menu.svelte'
  import QuestionKind from './QuestionKind.svelte'

  let { prompt, book, index }: { prompt: Prompt; book: Notebook; index: number } = $props()
  const uid = $props.id()
  const errorId = 'question-error-' + uid
  const bodyId = 'question-body-' + uid
  let expanded = $state(
    untrack(() => {
      const compact = matchMedia('(max-width: 800px), (max-width: 960px) and (max-height: 650px)').matches
      return !prompt.instructions || (prompt.type === 'choice' && !compact)
    }),
  )
  let rowType = $state(untrack(() => prompt.type))
  $effect(() => {
    if (prompt.type !== rowType) {
      rowType = prompt.type
      expanded = prompt.type !== 'noul'
    }
  })
  const questions = $derived(book.draft.prompts)
  const issue = $derived(
    book.invalid
      ? invalidPrompt(prompt) ||
          (questions.some((p, i) => i !== index && p.id === prompt.id) ? 'Esse ID já está em uso.' : '')
      : '',
  )
  const count = $derived(
    prompt.type === 'choice'
      ? prompt.options.length + ' alternativas'
      : prompt.type === 'score'
        ? prompt.levels.length + ' níveis'
        : prompt.no || prompt.yes
          ? 'Critérios'
          : 'Definir critérios',
  )
  function duplicate() {
    const next = clone(prompt)
    next.id = nextId(questions, prompt.id)
    questions.splice(index + 1, 0, next)
  }
  function move(delta: number) {
    questions.splice(index, 1)
    questions.splice(index + delta, 0, prompt)
  }
</script>

<article class="question" class:has-error={!!issue} aria-label={'Pergunta ' + (index + 1)}>
  <div class="row">
    <QuestionKind bind:type={prompt.type} {index} />
    <input
      class="identifier"
      spellcheck="false"
      maxlength="64"
      aria-label={'ID da pergunta ' + (index + 1)}
      title="Editar ID da pergunta"
      placeholder="ID"
      bind:value={prompt.id}
      aria-invalid={!!issue}
      aria-describedby={issue ? errorId : undefined}
    />
    <button
      class="disclose end"
      aria-expanded={expanded}
      aria-controls={bodyId}
      onclick={() => (expanded = !expanded)}
    >
      {count}<ChevronDown size={13} class={expanded ? 'rotated' : ''} />
    </button>
    <Menu styleClass="icon mini" label={'Opções da pergunta ' + (index + 1)} align="end">
      {#snippet trigger()}<Ellipsis size={20} />{/snippet}
      {#snippet children(close)}
        <button
          disabled={questions.length >= 1000}
          onclick={() => {
            close()
            duplicate()
          }}
        >
          <Copy size={16} />Duplicar pergunta
        </button>
        <button
          disabled={index === 0}
          onclick={() => {
            close()
            move(-1)
          }}
        >
          <ArrowUp size={16} />Mover para cima
        </button>
        <button
          disabled={index === questions.length - 1}
          onclick={() => {
            close()
            move(1)
          }}
        >
          <ArrowDown size={16} />Mover para baixo
        </button>
        <hr />
        <button
          class="danger"
          onclick={() => {
            close()
            questions.splice(index, 1)
          }}
        >
          <Trash2 size={16} />Remover pergunta
        </button>
      {/snippet}
    </Menu>
  </div>
  <textarea
    rows="1"
    class="instruction"
    bind:value={prompt.instructions}
    aria-label={'Instrução da pergunta ' + (index + 1)}
    aria-invalid={!!issue}
    aria-describedby={issue ? errorId : undefined}
    placeholder="O que você quer avaliar?"></textarea>
  {#if expanded}<div id={bodyId}><Criteria {prompt} /></div>{/if}
  {#if issue}<p class="error" id={errorId} role="alert">{issue}</p>{/if}
</article>
