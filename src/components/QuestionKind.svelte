<script lang="ts">
  import { kinds, type Kind } from '../lib/decision'
  import Select from './Select.svelte'
  let { type = $bindable(), index }: { type: Kind; index?: number } = $props()
  const options = Object.entries(kinds).map(([value, label]) => ({ value, label }))
  const label = $derived('Tipo de pergunta' + (index === undefined ? '' : ' ' + (index + 1)))
</script>

<Select
  variant="chip"
  {label}
  value={type}
  {options}
  onchange={(next) => (type = next as Kind)}
/>
