<script lang="ts">
  import { ChevronDown } from '@lucide/svelte'
  import { kinds, type Kind } from '../lib/decision'
  let { type = $bindable(), index }: { type: Kind; index?: number } = $props()
</script>

<label class={'kind select-kind ' + type}>
  {kinds[type]}<ChevronDown size={13} />
  <select
    aria-label={'Tipo de pergunta' + (index === undefined ? '' : ' ' + (index + 1))}
    bind:value={type}
  >
    {#each Object.entries(kinds) as [id, label]}
      <option value={id}>{label}</option>
    {/each}
  </select>
</label>
