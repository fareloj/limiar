<script lang="ts">
  import { ENDPOINT, shortError, type Payload, type Run } from '../lib/decision'
  import { desktop, previewGo } from '../lib/api'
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
  const preview = $derived(tab === 'go' && source && desktop ? previewGo(source) : undefined)
</script>

<div class="inspector">
  <div class="segmented" role="group" aria-label="JSON para inspecionar">
    {#if run}<button aria-pressed={tab === 'reply'} onclick={() => (mode = 'reply')}>Resposta</button>{/if}
    <button aria-pressed={tab === 'google'} onclick={() => (mode = 'google')}>Google</button>
    <button aria-pressed={tab === 'go'} onclick={() => (mode = 'go')}>OpenCode Go</button>
  </div>
  {#if tab === 'reply' && run}
    <JsonBlock value={run.response} label={run.sample ? 'Resposta de exemplo' : 'Resposta da API'} />
  {:else if !source}
    <p class="hint">Complete a entrada e as perguntas para conferir a requisição.</p>
  {:else if tab === 'google'}
    <JsonBlock value={source} label="Formato do Google" />
  {:else}
    <code class="endpoint">POST {ENDPOINT}</code>
    {#if !desktop}<p class="hint">A prévia do envio ao Go fica disponível no aplicativo desktop.</p>
    {:else}
      {#await preview}<p class="hint">Preparando envio…</p>
      {:then body}<JsonBlock value={body} label="Corpo da requisição" />
      {:catch e}<p role="alert" class="error">{shortError(e)}</p>{/await}
    {/if}
  {/if}
</div>
