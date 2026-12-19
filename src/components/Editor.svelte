<script lang="ts">
  import { tick } from 'svelte'
  import { AlignLeft, Braces, Check, Copy, FileText, Paperclip, Plus, RotateCcw, X } from '@lucide/svelte'
  import {
    accepted,
    byteSize,
    kinds,
    newPrompt,
    nextId,
    readFiles,
    shortError,
    type Kind,
  } from '../lib/decision'
  import { t } from '../lib/i18n'
  import type { Studio } from '../lib/studio.svelte'
  import Menu from './Menu.svelte'
  import Question from './Question.svelte'

  let { studio }: { studio: Studio } = $props()
  const book = $derived(studio.book)
  const draft = $derived(book.draft)
  let fileInput = $state<HTMLInputElement>()!
  let editor: HTMLFieldSetElement
  let jsonEditor = $state<HTMLTextAreaElement>()!
  async function add(type: Kind) {
    draft.prompts.push(newPrompt(type, nextId(draft.prompts)))
    book.error = ''
    await tick()
    editor
      .querySelectorAll<HTMLTextAreaElement>('.instruction')
      .item(draft.prompts.length - 1)
      ?.focus()
  }
  async function attach() {
    const files = Array.from(fileInput.files ?? [])
    fileInput.value = ''
    if (!files.length) return
    studio.loadingFile = true
    book.error = ''
    try {
      draft.files.push(...(await readFiles(files, draft.files)))
    } catch (e) {
      book.error = shortError(e)
    } finally {
      studio.loadingFile = false
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(book.json)
      studio.toast(t('editor.toastJsonCopied'))
    } catch {
      jsonEditor.select()
      studio.toast(t('editor.toastJsonSelected'))
    }
  }
</script>

<section class="pane editor" aria-label={t('editor.ariaLabel')}>
  <fieldset bind:this={editor} disabled={studio.busy}>
    <div class="row pane-head">
      <h2>{t('editor.input')}</h2>
      {#if book.inputMode === 'text'}
        <input
          hidden
          type="file"
          multiple
          accept={accepted.join(',')}
          bind:this={fileInput}
          onchange={attach}
        />
        <button
          class="icon attach"
          title={t('editor.attachTitle')}
          aria-label={t('editor.attachAria')}
          onclick={() => fileInput.click()}
        >
          <Paperclip size={17} />
        </button>
      {/if}
      <div class="segmented end" role="group" aria-label={t('editor.inputFormatGroup')}>
        <button aria-pressed={book.inputMode === 'text'} onclick={() => book.applyJson()}>
          <AlignLeft size={15} />{t('editor.text')}
        </button>
        <button
          aria-pressed={book.inputMode === 'json'}
          onclick={() => book.inputMode === 'text' && book.openJson()}
        >
          <Braces size={15} />JSON
        </button>
      </div>
    </div>
    {#if book.inputMode === 'text'}
      <textarea
        class="input-text"
        rows="3"
        aria-label={t('editor.inputAria')}
        aria-invalid={book.invalid && !draft.text.trim() && !draft.files.length}
        placeholder={t('editor.inputPlaceholder')}
        bind:value={draft.text}></textarea>
      {#if studio.loadingFile}<p class="hint" role="status">{t('editor.readingAttachments')}</p>{/if}
      {#if draft.files.length}
        <div class="filelist">
          {#each draft.files as file, i}
            <span class="file row">
              <FileText size={15} /><span class="truncate">{file.name}</span><small>
                {Math.ceil(byteSize(file.data) / 1024)} KiB
              </small>
              <button
                class="icon mini"
                title={t('editor.removeAttachmentTitle')}
                aria-label={t('editor.removeAttachmentAria', { name: file.name })}
                onclick={() => draft.files.splice(i, 1)}
              >
                <X size={14} />
              </button>
            </span>
          {/each}
        </div>
      {/if}
      <div class="row questions-title">
        <h2>{t('editor.questions')}</h2>
        <span class="count">{draft.prompts.length}</span>
        <Menu
          label={t('editor.addQuestion')}
          styleClass="plain end add"
          align="end"
          disabled={draft.prompts.length >= 1000}
        >
          {#snippet trigger()}<Plus size={17} />{t('editor.addQuestion')}{/snippet}
          {#snippet children(close)}
            {#each Object.entries(kinds) as [key, label]}
              <button
                onclick={() => {
                  close()
                  add(key as Kind)
                }}
              >
                <span class={'kind ' + key}>{label}</span><code class="end">{key}</code>
              </button>
            {/each}
          {/snippet}
        </Menu>
      </div>
      {#each draft.prompts as prompt, i (prompt)}
        <Question {book} {prompt} index={i} />
      {:else}
        <p class="hint">{t('editor.noQuestionsHint')}</p>
      {/each}
    {:else}
      <div class="editor-json">
        <div class="row json-label">
          <span>{t('editor.googleFormat')}</span><button class="plain end" onclick={copy}>
            <Copy size={15} />{t('common.copy')}
          </button>
        </div>
        <textarea
          spellcheck="false"
          class="code-input"
          bind:this={jsonEditor}
          aria-label={t('editor.googleRequestAria')}
          bind:value={book.json}></textarea>
        <div class="row json-actions">
          <button
            class="plain"
            disabled={!book.jsonEdited}
            onclick={() => {
              book.json = book.originalJson
              book.error = ''
            }}
          >
            <RotateCcw size={15} />{t('editor.undo')}
          </button>
          <button class="button end" onclick={() => book.applyJson()}>
            <Check size={16} />{t('editor.applyToEditor')}
          </button>
        </div>
      </div>
    {/if}
  </fieldset>
</section>
