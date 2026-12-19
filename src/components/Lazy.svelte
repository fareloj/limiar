<script lang="ts">
  import { CircleAlert } from '@lucide/svelte'
  import { untrack, type Component } from 'svelte'
  import { t } from '../lib/i18n'
  import { loadComponent, peekComponent, type ComponentLoader } from '../lib/lazy'

  type Props = { load: ComponentLoader } & Record<string, unknown>

  let { load, ...props }: Props = $props()
  let View = $state.raw<Component<any> | null>(untrack(() => peekComponent(load)) ?? null)
  let failed = $state(false)

  $effect(() => {
    if (View || failed) return
    let active = true
    loadComponent(load).then(
      (component) => {
        if (active) View = component
      },
      () => {
        if (active) failed = true
      },
    )
    return () => {
      active = false
    }
  })
</script>

{#if View}
  <View {...props} />
{:else if failed}
  <div class="blank" role="alert">
    <CircleAlert size={30} />
    <button class="button" onclick={() => (failed = false)}>{t('pursuit.retry')}</button>
  </div>
{:else}
  <div class="blank" role="status" aria-live="polite">
    <p>{t('settings.wait')}</p>
  </div>
{/if}
