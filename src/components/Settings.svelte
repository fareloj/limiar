<script lang="ts">
  import { Check, CircleCheck, KeyRound, RefreshCw, ShieldCheck, Trash2 } from '@lucide/svelte'
  import { checkKey, desktop, reloadKey, setKey, type GoUsage } from '../lib/api'
  import { protocolLabel } from '../lib/chat-catalog'
  import { shortError } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { decisionModels } from '../lib/models'
  import { formatResetTime } from '../lib/usage'
  import ModelCards from './ModelCards.svelte'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'

  let { studio }: { studio: Studio } = $props()
  let secret = $state('')
  let error = $state('')
  let success = $state('')
  let busy = $state(false)
  let name = $state('')
  let usage = $state<GoUsage | null>(null)
  let usageLoading = $state(false)
  let usageError = $state('')
  let usageSeq = 0
  let loadedOrigin: string | null = null

  const meters = $derived(
    usage
      ? ([
          { key: 'rolling', label: t('settings.usageRolling'), meter: usage.rolling },
          { key: 'weekly', label: t('settings.usageWeekly'), meter: usage.weekly },
          { key: 'monthly', label: t('settings.usageMonthly'), meter: usage.monthly },
        ] as const)
      : [],
  )

  function clearUsage() {
    usageSeq++
    usage = null
    usageError = ''
    usageLoading = false
    loadedOrigin = null
  }

  async function loadUsage() {
    if (!desktop || !studio.origin) return
    const origin = studio.origin
    const seq = ++usageSeq
    usageLoading = true
    usageError = ''
    try {
      const next = await checkKey()
      if (seq !== usageSeq || studio.modal !== 'key' || studio.origin !== origin) return
      usage = next
      loadedOrigin = origin
    } catch (e) {
      if (seq !== usageSeq || studio.modal !== 'key' || studio.origin !== origin) return
      usageError = shortError(e)
    } finally {
      if (seq === usageSeq) usageLoading = false
    }
  }

  $effect(() => {
    if (studio.modal === 'rename') name = studio.book.draft.name
    if (studio.modal === 'create') name = t('settings.newScenarioName')
    if (studio.modal !== 'key') {
      if (usage || usageError || usageLoading || loadedOrigin) clearUsage()
      return
    }
    if (!desktop || !studio.origin) {
      if (usage || usageError || usageLoading || loadedOrigin) clearUsage()
      return
    }
    if (!busy && loadedOrigin !== studio.origin && !usageLoading && !usageError) {
      void loadUsage()
    }
  })

  function close() {
    secret = ''
    error = ''
    success = ''
    clearUsage()
    studio.modelTarget = 'current'
    studio.modal = null
  }

  async function doKey(action: 'save' | 'test' | 'remove' | 'reload') {
    if (busy) return
    error = success = ''
    busy = true
    try {
      if (action === 'test') {
        const origin = studio.origin
        const seq = ++usageSeq
        usageLoading = true
        usageError = ''
        try {
          const next = await checkKey()
          if (seq === usageSeq && studio.modal === 'key' && studio.origin === origin) {
            usage = next
            loadedOrigin = origin
            success = t('settings.successTest')
          }
        } catch (e) {
          if (seq === usageSeq && studio.modal === 'key' && studio.origin === origin) {
            usageError = shortError(e)
            loadedOrigin = origin
          }
        } finally {
          if (seq === usageSeq) usageLoading = false
        }
      } else {
        clearUsage()
        if (action === 'reload') await reloadKey()
        else await setKey(action === 'save' ? secret.trim() : null)
        await studio.refreshKey()
        secret = ''
        studio.book.error = ''
        if (studio.modal === 'key') {
          if (action === 'remove') success = t('settings.successRemoved')
          else {
            success =
              action === 'save' ? t('settings.successUsed') : t('settings.successReloaded')
          }
        }
      }
    } catch (e) {
      if (studio.modal === 'key') error = shortError(e)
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

{#snippet modelPickerBody()}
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
{/snippet}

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
        <section class="usage-panel" aria-label={t('settings.usageTitle')}>
          <div class="row usage-head">
            <strong>{t('settings.usageTitle')}</strong>
            <button
              type="button"
              class="plain end"
              onclick={() => loadUsage()}
              disabled={busy || usageLoading}
            >
              <RefreshCw size={14} />{t('settings.usageRefresh')}
            </button>
          </div>
          {#if usageLoading && !usage}
            <p class="hint" role="status">{t('settings.usageLoading')}</p>
          {:else if usageError}
            <div class="row usage-error" role="alert">
              <span>{usageError}</span>
              <button type="button" class="plain end" onclick={() => loadUsage()} disabled={busy || usageLoading}>
                {t('settings.usageRetry')}
              </button>
            </div>
          {/if}
          {#if usage}
            <div class="usage-list">
              {#each meters as entry (entry.key)}
                {@const rounded = Math.round(entry.meter.percent)}
                {@const limited = entry.meter.status === 'rate-limited'}
                <div class="usage-meter">
                  <div class="row usage-meter-head">
                    <span>{entry.label}</span>
                    <span class="end usage-value" class:limited>
                      {formatNumber(entry.meter.percent / 100, {
                        style: 'percent',
                        maximumFractionDigits: 1,
                      })}{' '}· {limited ? t('settings.usageStatusLimited') : t('settings.usageStatusOk')}
                    </span>
                  </div>
                  <div
                    class="usage-track"
                    role="progressbar"
                    aria-label={entry.label}
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={rounded}
                  >
                    <div
                      class="usage-fill"
                      class:limited
                      class:high={!limited && entry.meter.percent >= 80}
                      style:width={Math.min(100, Math.max(0, entry.meter.percent)) + '%'}
                    ></div>
                  </div>
                  <p class="hint usage-reset">
                    {t('settings.usageResets', { time: formatResetTime(entry.meter.resetsAt) })}
                  </p>
                </div>
              {/each}
            </div>
            <p class="hint usage-hint">{t('settings.usageHint')}</p>
          {/if}
        </section>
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
    dialogClass={studio.modal === 'text-models' ? 'model-picker-dialog' : undefined}
  >
    {#if studio.modal === 'text-models'}
      <div class="model-picker">{@render modelPickerBody()}</div>
    {:else}
      {@render modelPickerBody()}
    {/if}
  </Dialog>
{:else if studio.modal === 'compare-decisions'}
  <Dialog title={t('compareModels.confirmDecisionTitle')} {close}>
    <p>
      {t('compareModels.confirmDecisionBody', {
        modelA: decisionModels[studio.compareDecisionA].name,
        modelB: decisionModels[studio.compareDecisionB].name,
      })}
    </p>
    <p class="hint">{t('compareModels.confirmCostNote')}</p>
    <div class="dialog-actions">
      <button type="button" class="button" data-initial onclick={close}>{t('common.cancel')}</button>
      <button
        type="button"
        class="primary"
        onclick={() => {
          close()
          void studio.compareDecisionModels()
        }}
      >
        {t('compareModels.confirmRun')}
      </button>
    </div>
  </Dialog>
{:else if studio.modal === 'compare-text'}
  <Dialog title={t('compareModels.confirmTextTitle')} {close}>
    <p>
      {t('compareModels.confirmTextBody', {
        modelA: studio.chatModelName(studio.compareTextA),
        protocolA: protocolLabel(studio.chatModelProtocol(studio.compareTextA)),
        modelB: studio.chatModelName(studio.compareTextB),
        protocolB: protocolLabel(studio.chatModelProtocol(studio.compareTextB)),
      })}
    </p>
    <p class="hint">{t('compareModels.confirmCostNote')}</p>
    <div class="dialog-actions">
      <button type="button" class="button" data-initial onclick={close}>{t('common.cancel')}</button>
      <button
        type="button"
        class="primary"
        onclick={() => {
          close()
          void studio.compareTextModels()
        }}
      >
        {t('compareModels.confirmRun')}
      </button>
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
