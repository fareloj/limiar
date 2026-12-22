<script lang="ts">
  import { Check, CircleCheck, KeyRound, RefreshCw, ShieldCheck, Trash2 } from '@lucide/svelte'
  import { checkKey, desktop, reloadKey, setKey } from '../lib/api'
  import { protocolLabel } from '../lib/chat-catalog'
  import { shortError } from '../lib/decision'
  import { formatNumber, t } from '../lib/i18n'
  import { decisionModels } from '../lib/models'
  import { envKey, providerLabel, type Provider } from '../lib/providers'
  import {
    formatResetTime,
    formatUsd,
    openRouterLimit,
    type KeyStatus,
    type OpenRouterLimitKind,
  } from '../lib/usage'
  import ModelCards from './ModelCards.svelte'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'

  let { studio }: { studio: Studio } = $props()
  let secret = $state('')
  let error = $state('')
  let success = $state('')
  let busy = $state(false)
  let name = $state('')
  let usage = $state<KeyStatus | null>(null)
  let usageLoading = $state(false)
  let usageError = $state('')
  let usageSeq = 0
  let loadedKey: string | null = null
  let errorKey: string | null = null

  const providerOptions: readonly Provider[] = ['go', 'openrouter']
  const activeOrigin = $derived(studio.origins[studio.keyProvider])
  const activeUsage = $derived(usage && usage.provider === studio.keyProvider ? usage : null)
  const goUsage = $derived(activeUsage?.provider === 'go' ? activeUsage : null)
  const orUsage = $derived(activeUsage?.provider === 'openrouter' ? activeUsage : null)
  const orLimit = $derived(orUsage ? openRouterLimit(orUsage) : undefined)
  const meters = $derived(
    goUsage
      ? ([
          { key: 'rolling', label: t('settings.usageRolling'), meter: goUsage.rolling },
          { key: 'weekly', label: t('settings.usageWeekly'), meter: goUsage.weekly },
          { key: 'monthly', label: t('settings.usageMonthly'), meter: goUsage.monthly },
        ] as const)
      : [],
  )

  function keyOf(provider: Provider, origin: string | null): string {
    return provider + '\0' + (origin ?? '')
  }

  function originLabel(provider: Provider, origin: string): string {
    if (origin === 'session') return t('settings.originSession')
    if (origin === '.env') return `.env · ${envKey(provider)}`
    return origin
  }

  function limitLabel(kind: OpenRouterLimitKind): string {
    if (kind === 'daily') return t('settings.orLimitDaily')
    if (kind === 'weekly') return t('settings.orLimitWeekly')
    if (kind === 'monthly') return t('settings.orLimitMonthly')
    return t('settings.orLimitTotal')
  }

  function checkActiveKey(provider: Provider): Promise<KeyStatus> {
    return provider === 'go' ? checkKey('go') : checkKey('openrouter')
  }

  function clearUsage() {
    usageSeq++
    usage = null
    usageError = ''
    usageLoading = false
    loadedKey = null
    errorKey = null
  }

  async function loadUsage() {
    const provider = studio.keyProvider
    const origin = studio.origins[provider]
    if (!desktop || !origin) return
    const key = keyOf(provider, origin)
    const seq = ++usageSeq
    usageLoading = true
    usageError = ''
    try {
      const next = await checkActiveKey(provider)
      if (
        seq !== usageSeq ||
        studio.modal !== 'key' ||
        keyOf(studio.keyProvider, studio.origins[studio.keyProvider]) !== key
      )
        return
      loadedKey = key
      usage = next
    } catch (e) {
      if (
        seq !== usageSeq ||
        studio.modal !== 'key' ||
        keyOf(studio.keyProvider, studio.origins[studio.keyProvider]) !== key
      )
        return
      errorKey = key
      usageError = shortError(e)
    } finally {
      if (seq === usageSeq) usageLoading = false
    }
  }

  function selectProvider(next: Provider) {
    if (busy || next === studio.keyProvider) return
    studio.keyProvider = next
    secret = ''
    error = ''
    success = ''
    clearUsage()
  }

  $effect(() => {
    if (studio.modal === 'rename') name = studio.book.draft.name
    if (studio.modal === 'create') name = t('settings.newScenarioName')
    const provider = studio.keyProvider
    const origin = studio.origins[provider]
    const key = keyOf(provider, origin)
    if (studio.modal !== 'key' || !desktop || !origin) {
      if (usage || usageError || usageLoading || loadedKey || errorKey) clearUsage()
      return
    }
    if (busy || usageLoading) return
    if (loadedKey === key || errorKey === key) return
    if (usage || usageError || loadedKey !== null || errorKey !== null) clearUsage()
    void loadUsage()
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
    const provider = studio.keyProvider
    try {
      if (action === 'test') {
        const origin = studio.origins[provider]
        if (!origin) return
        const key = keyOf(provider, origin)
        const seq = ++usageSeq
        usageLoading = true
        usageError = ''
        try {
          const next = await checkActiveKey(provider)
          if (
            seq === usageSeq &&
            studio.modal === 'key' &&
            keyOf(studio.keyProvider, studio.origins[studio.keyProvider]) === key
          ) {
            loadedKey = key
            usage = next
            success = t(
              provider === 'go' ? 'settings.successTest' : 'settings.successTestOpenRouter',
            )
          }
        } catch (e) {
          if (
            seq === usageSeq &&
            studio.modal === 'key' &&
            keyOf(studio.keyProvider, studio.origins[studio.keyProvider]) === key
          ) {
            errorKey = key
            usageError = shortError(e)
          }
        } finally {
          if (seq === usageSeq) usageLoading = false
        }
      } else {
        clearUsage()
        if (action === 'reload') await reloadKey(provider)
        else await setKey(provider, action === 'save' ? secret.trim() : null)
        await studio.refreshKeys()
        secret = ''
        studio.book.error = ''
        if (studio.modal === 'key' && studio.keyProvider === provider) {
          if (action === 'remove') success = t('settings.successRemoved')
          else {
            success =
              action === 'save' ? t('settings.successUsed') : t('settings.successReloaded')
          }
        }
      }
    } catch (e) {
      if (studio.modal === 'key' && studio.keyProvider === provider) error = shortError(e)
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
    <button class="button" onclick={() => studio.openKeyDialog()}>
      <KeyRound size={16} />{t('toolbar.key')}
    </button><button class="primary" onclick={close}>{t('common.done')}</button>
  </div>
{/snippet}

{#if studio.modal === 'key'}
  <Dialog title={t('toolbar.key')} {close}>
    {#if desktop}
      <div class="segmented key-providers" role="tablist" aria-label={t('settings.providerTabs')}>
        {#each providerOptions as option (option)}
          <button
            type="button"
            role="tab"
            id={'key-tab-' + option}
            aria-selected={studio.keyProvider === option}
            aria-controls="key-panel"
            disabled={busy}
            onclick={() => selectProvider(option)}
          >
            {providerLabel(option)}
            {#if studio.origins[option]}<span
                class="dot"
                aria-label={t('settings.keyLoaded')}
              ></span>{/if}
          </button>
        {/each}
      </div>
      <div id="key-panel" role="tabpanel" aria-labelledby={'key-tab-' + studio.keyProvider}>
        <div class="key-state row">
          {#if activeOrigin}
            <CircleCheck size={20} class="success-icon" />
            <div>
              <strong>{t('settings.keyLoaded')}</strong>
              <p class="hint">{originLabel(studio.keyProvider, activeOrigin)}</p>
            </div>
          {:else}
            <KeyRound size={18} /><span
              >{studio.keyProvider === 'go'
                ? t('settings.addKeyPrompt')
                : t('settings.addKeyPromptOpenRouter')}</span
            >
          {/if}
        </div>
        {#if activeOrigin}
          <div class="row verify">
            <button class="button" onclick={() => doKey('test')} disabled={busy}>
              <ShieldCheck size={16} />{t('settings.verify')}
            </button>
            <button class="plain danger end" onclick={() => doKey('remove')} disabled={busy}>
              <Trash2 size={15} />{t('settings.disconnect')}
            </button>
          </div>
          <section
            class="usage-panel"
            aria-label={studio.keyProvider === 'openrouter'
              ? t('settings.openRouterUsageTitle')
              : t('settings.usageTitle')}
          >
            <div class="row usage-head">
              <strong>
                {studio.keyProvider === 'openrouter'
                  ? t('settings.openRouterUsageTitle')
                  : t('settings.usageTitle')}
              </strong>
              <button
                type="button"
                class="plain end"
                onclick={() => loadUsage()}
                disabled={busy || usageLoading}
              >
                <RefreshCw size={14} />{t('settings.usageRefresh')}
              </button>
            </div>
            {#if usageLoading && !activeUsage}
              <p class="hint" role="status">{t('settings.usageLoading')}</p>
            {:else if usageError}
              <div class="row usage-error" role="alert">
                <span>{usageError}</span>
                <button
                  type="button"
                  class="plain end"
                  onclick={() => loadUsage()}
                  disabled={busy || usageLoading}
                >
                  {t('settings.usageRetry')}
                </button>
              </div>
            {/if}
            {#if goUsage}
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
                        })}{' '}· {limited
                          ? t('settings.usageStatusLimited')
                          : t('settings.usageStatusOk')}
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
            {:else if orUsage}
              <div class="row usage-total">
                <span>{t('settings.orUsageTotal')}</span>
                <span class="end usage-value">{formatUsd(orUsage.usage)}</span>
                {#if orUsage.isFreeTier}<span class="usage-badge">{t('settings.freeTier')}</span
                  >{/if}
              </div>
              {#if orLimit}
                {@const rounded = orLimit.percent != null ? Math.round(orLimit.percent) : undefined}
                <div class="usage-cap">
                  <div class="row usage-meter-head">
                    <span>{limitLabel(orLimit.kind)}</span>
                    <span class="end usage-value">
                      {#if orLimit.percent != null}
                        {formatNumber(orLimit.percent / 100, {
                          style: 'percent',
                          maximumFractionDigits: 1,
                        })}{' · '}
                      {/if}
                      {formatUsd(orLimit.limit)}
                    </span>
                  </div>
                  {#if orLimit.percent != null}
                    <div
                      class="usage-track"
                      role="progressbar"
                      aria-label={limitLabel(orLimit.kind)}
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-valuenow={rounded}
                    >
                      <div
                        class="usage-fill"
                        class:high={orLimit.percent >= 80 && orLimit.percent < 100}
                        class:limited={orLimit.percent >= 100}
                        style:width={Math.min(100, Math.max(0, orLimit.percent)) + '%'}
                      ></div>
                    </div>
                  {/if}
                  {#if orLimit.spent != null}
                    <p class="hint usage-reset">
                      {t('settings.orSpent', { amount: formatUsd(orLimit.spent) })}
                    </p>
                  {/if}
                  {#if orLimit.remaining != null}
                    <p class="hint usage-reset">
                      {t('settings.orRemaining', { amount: formatUsd(orLimit.remaining) })}
                    </p>
                  {/if}
                  {#if orUsage.budgetResetsAt}
                    <p class="hint usage-reset">
                      {t('settings.usageResets', {
                        time: formatResetTime(orUsage.budgetResetsAt),
                      })}
                    </p>
                  {/if}
                </div>
              {:else}
                <p class="usage-nolimit">{t('settings.orNoLimit')}</p>
                <p class="hint">{t('settings.orNoLimitHint')}</p>
              {/if}
              {#if orUsage.usageDaily != null || orUsage.usageWeekly != null || orUsage.usageMonthly != null}
                <div class="usage-breakdown">
                  {#if orUsage.usageDaily != null}
                    <div class="row usage-row">
                      <span>{t('settings.orUsageDaily')}</span>
                      <span>{formatUsd(orUsage.usageDaily)}</span>
                    </div>
                  {/if}
                  {#if orUsage.usageWeekly != null}
                    <div class="row usage-row">
                      <span>{t('settings.orUsageWeekly')}</span>
                      <span>{formatUsd(orUsage.usageWeekly)}</span>
                    </div>
                  {/if}
                  {#if orUsage.usageMonthly != null}
                    <div class="row usage-row">
                      <span>{t('settings.orUsageMonthly')}</span>
                      <span>{formatUsd(orUsage.usageMonthly)}</span>
                    </div>
                  {/if}
                </div>
              {/if}
              <p class="hint usage-hint">{t('settings.orUsageHint')}</p>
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
            {activeOrigin
              ? t('settings.changeKey')
              : studio.keyProvider === 'go'
                ? t('settings.goKey')
                : t('settings.openRouterKey')}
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
      </div>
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
        modelA: `${decisionModels[studio.compareDecisionA].name} · ${providerLabel(decisionModels[studio.compareDecisionA].provider)}`,
        modelB: `${decisionModels[studio.compareDecisionB].name} · ${providerLabel(decisionModels[studio.compareDecisionB].provider)}`,
      })}
    </p>
    <p class="hint">
      {t('compareModels.confirmDecisionCostNote', {
        providerA: providerLabel(decisionModels[studio.compareDecisionA].provider),
        providerB: providerLabel(decisionModels[studio.compareDecisionB].provider),
      })}
    </p>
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
