<script lang="ts">
  import { shortError, type Payload, type Run } from '../lib/decision'
  import { desktop, previewGo } from '../lib/api'
  import { t } from '../lib/i18n'
  import { decisionEndpoint, providerOfDecisionModel } from '../lib/providers'
  import JsonBlock from './JsonBlock.svelte'
  let {
    run,
    payload,
    start = 'reply',
  }: { run?: Run; payload?: Payload | null; start?: 'reply' | 'google' | 'go' } = $props()
  let mode = $state<'reply' | 'google' | 'go'>('reply')
  let ready = false
  $effect(() => {
    if (!ready) {
      mode = start
      ready = true
    }
  })
  const source = $derived(run?.payload ?? payload)
  const tab = $derived(!run && mode === 'reply' ? 'google' : mode)
  const endpoint = $derived(
    decisionEndpoint(source ? providerOfDecisionModel(source.model) : 'go'),
  )
  const preview = $derived(tab === 'go' && source && desktop ? previewGo(source) : undefined)
</script>

<div class="inspector">
  <div class="segmented" role="group" aria-label={t('inspector.group')}>
    {#if run}<button aria-pressed={tab === 'reply'} onclick={() => (mode = 'reply')}
        >{t('inspector.reply')}</button
      >{/if}
    <button aria-pressed={tab === 'google'} onclick={() => (mode = 'google')}
      >{t('inspector.google')}</button
    >
    <button aria-pressed={tab === 'go'} onclick={() => (mode = 'go')}>{t('inspector.go')}</button>
  </div>
  {#if tab === 'reply' && run}
    <JsonBlock
      value={run.response}
      label={run.sample ? t('inspector.sampleReply') : t('inspector.apiReply')}
    />
  {:else if !source}
    <p class="hint">{t('inspector.emptyHint')}</p>
  {:else if tab === 'google'}
    <JsonBlock value={source} label={t('inspector.googleFormat')} />
  {:else}
    <code class="endpoint">POST {endpoint}</code>
    {#if !desktop}<p class="hint">{t('inspector.webOnly')}</p>
    {:else}
      {#await preview}<p class="hint">{t('inspector.preparing')}</p>
      {:then body}<JsonBlock value={body} label={t('inspector.goBody')} />
      {:catch e}<p role="alert" class="error">{shortError(e)}</p>{/await}
    {/if}
  {/if}
</div>
