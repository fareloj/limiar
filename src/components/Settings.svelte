<script lang="ts">
  import { Check, CircleCheck, KeyRound, RefreshCw, ShieldCheck, Trash2 } from '@lucide/svelte'
  import { checkKey, desktop, reloadKey, setKey } from '../lib/api'
  import { shortError } from '../lib/decision'
  import { t } from '../lib/i18n'
  import ModelCards from './ModelCards.svelte'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'

  let { studio }: { studio: Studio } = $props()
  let secret = $state('')
  let error = $state('')
  let success = $state('')
  let busy = $state(false)
  let name = $state('')
  $effect(() => {
    if (studio.modal === 'rename') name = studio.book.draft.name
    if (studio.modal === 'create') name = t('settings.newScenarioName')
  })
  function close() {
    secret = ''
    studio.modal = null
  }
  async function doKey(action: 'save' | 'test' | 'remove' | 'reload') {
    if (busy) return
    error = success = ''
    busy = true
    try {
      if (action === 'test') {
        await checkKey()
        success = t('settings.successTest')
      } else {
        if (action === 'reload') await reloadKey()
        else await setKey(action === 'save' ? secret.trim() : null)
        await studio.refreshKey()
        secret = ''
        studio.book.error = ''
        if (action === 'remove') success = t('settings.successRemoved')
        else {
          success =
            action === 'save' ? t('settings.successUsed') : t('settings.successReloaded')
        }
      }
    } catch (e) {
      error = shortError(e)
    } finally {
      busy = false
    }
  }
  function saveName(event: SubmitEvent) {
    event.preventDefault()
    if (!name.trim()) return
    if (studio.modal === 'rename') studio.book.draft.name = name.trim()
    else studio.create(name.trim())
    close()
  }
</script>

{#if studio.modal === 'key'}
  <Dialog title={t('toolbar.key')} {close}>
    {#if desktop}
      <div class="key-state row">
        {#if studio.origin}
          <CircleCheck size={20} class="success-icon" />
          <div>
            <strong>{t('settings.keyLoaded')}</strong>
            <p class="hint">
              {studio.origin === 'session'
                ? t('settings.originSession')
                : studio.origin === '.env'
                  ? '.env · OPENCODE_GO_KEY'
                  : 'OPENCODE_GO_KEY'}
            </p>
          </div>
        {:else}<KeyRound size={18} /><span>{t('settings.addKeyPrompt')}</span>{/if}
      </div>
      {#if studio.origin}
        <div class="row verify">
          <button class="button" onclick={() => doKey('test')} disabled={busy}>
            <ShieldCheck size={16} />{t('settings.verify')}
          </button>
          <button class="plain danger end" onclick={() => doKey('remove')} disabled={busy}>
            <Trash2 size={15} />{t('settings.disconnect')}
          </button>
        </div>
      {/if}
      <form
        onsubmit={(e) => {
          e.preventDefault()
          doKey('save')
        }}
      >
        <label class="field-label" for="api-key">
          {studio.origin ? t('settings.changeKey') : t('settings.goKey')}
        </label>
        <input
          type="password"
          id="api-key"
          data-initial
          placeholder={t('settings.keyPlaceholder')}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          bind:value={secret}
          disabled={busy}
        />
        <p class="hint">
          {t('settings.keyHint')}
        </p>
        <div class="row key-tools">
          <button class="plain" type="button" disabled={busy} onclick={() => doKey('reload')}>
            <RefreshCw size={15} />{t('settings.reloadLocal')}
          </button>
          <button type="submit" disabled={busy || !secret.trim()} class="button end"
            >{t('settings.useKey')}</button
          >
        </div>
      </form>
      {#if busy}<p class="hint" role="status">{t('settings.wait')}</p>{/if}
      {#if success}<p class="success row" role="status"><Check size={16} />{success}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {:else}
      <p>
        {t('settings.previewNote')}
      </p>
    {/if}
    <div class="dialog-actions"><button class="primary" onclick={close}>{t('common.done')}</button></div>
  </Dialog>
{:else if studio.modal === 'model' || studio.modal === 'text-models' || studio.modal === 'embedding-models'}
  <Dialog
    title={studio.modal === 'model'
      ? t('settings.decisionModelsTitle')
      : studio.modal === 'text-models'
        ? t('settings.textModelsTitle')
        : t('settings.embeddingModelsTitle')}
    {close}
    wide
  >
    <ModelCards
      {studio}
      {close}
      mode={studio.modal === 'model' ? 'decision' : studio.modal === 'text-models' ? 'text' : 'embedding'}
    />
    <div class="dialog-actions">
      <button class="button" onclick={() => (studio.modal = 'key')}>
        <KeyRound size={16} />{t('toolbar.key')}
      </button><button class="primary" onclick={close}>{t('common.done')}</button>
    </div>
  </Dialog>
{:else if studio.modal === 'create' || studio.modal === 'rename'}
  <Dialog
    title={studio.modal === 'create' ? t('settings.createScenario') : t('settings.renameScenario')}
    {close}
  >
    <form onsubmit={saveName}>
      <label class="field-label" for="name">{t('settings.scenarioNameLabel')}</label>
      <input
        id="name"
        data-initial
        maxlength="100"
        required
        bind:value={name}
        onfocus={(e) => e.currentTarget.select()}
      />
      <p class="hint">{t('settings.saveWorkspaceHint')}</p>
      <div class="dialog-actions">
        <button type="button" class="button" onclick={close}>{t('common.cancel')}</button>
        <button type="submit" disabled={!name.trim()} class="primary">
          {studio.modal === 'create' ? t('settings.createScenarioButton') : t('common.save')}
        </button>
      </div>
    </form>
  </Dialog>
{:else if studio.modal}
  {@const isChat = studio.modal === 'clear-chat'}
  {@const remove = studio.modal === 'remove'}
  <Dialog
    title={remove
      ? t('settings.deleteConfirmTitle')
      : isChat
        ? t('settings.newChatConfirmTitle')
        : t('settings.clearHistoryConfirmTitle')}
    {close}
  >
    <p>
      {remove
        ? t('settings.deleteConfirmBody')
        : isChat
          ? t('settings.newChatConfirmBody')
          : t('settings.clearHistoryConfirmBody')}
    </p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={close}>{t('common.cancel')}</button>
      <button
        class="primary destructive"
        onclick={() => {
          if (remove) studio.remove()
          else if (isChat) studio.book.clearChat()
          else studio.book.clearHistory()
          close()
        }}
      >
        {remove
          ? t('toolbar.deleteScenario')
          : isChat
            ? t('settings.newChatButton')
            : t('settings.clearHistoryButton')}
      </button>
    </div>
  </Dialog>
{/if}
