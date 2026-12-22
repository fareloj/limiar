<script lang="ts">
  import { shortError, type Payload, type Run } from '../lib/decision'
  import { desktop, previewDecision } from '../lib/api'
  import { t } from '../lib/i18n'
  import { decisionEndpoint, providerLabel, providerOfDecisionModel } from '../lib/providers'
  import JsonBlock from './JsonBlock.svelte'
  let {
    run,
    payload,
    start = 'reply',
  }: {
    run?: Run
    payload?: Payload | null
    start?: 'reply' | 'google' | 'native' | 'go'
  } = $props()
  let mode = $state<'reply' | 'google' | 'native'>('reply')
  let ready = false
  $effect(() => {
    if (!ready) {
      mode = start === 'go' ? 'native' : start
      ready = true
    }
  })
  const source = $derived(run?.payload ?? payload)
  const tab = $derived(!run && mode === 'reply' ? 'google' : mode)
  const provider = $derived(source ? providerOfDecisionModel(source.model) : 'go')
  const endpoint = $derived(decisionEndpoint(provider))
  const preview = $derived(
    tab === 'native' && source && desktop ? previewDecision(source) : undefined,
  )
</script>

<div class="inspector">
  <div class="segmented" role="group" aria-label={t('inspector.group')}>
    {#if run}<button aria-pressed={tab === 'reply'} onclick={() => (mode = 'reply')}
        >{t('inspector.reply')}</button
      >{/if}
    <button aria-pressed={tab === 'google'} onclick={() => (mode = 'google')}
      >{t('inspector.google')}</button
    >
    <button aria-pressed={tab === 'native'} onclick={() => (mode = 'native')}
      >{providerLabel(provider)}</button
    >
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
    {:else if preview}
      {#await preview}<p class="hint">{t('inspector.preparing')}</p>
      {:then result}<JsonBlock value={result.body} label={t('inspector.goBody')} />
      {:catch e}<p role="alert" class="error">{shortError(e)}</p>{/await}
    {/if}
  {/if}
</div>
