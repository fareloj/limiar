<script lang="ts">
  import { kinds, type Kind } from '../lib/decision'
  import { t } from '../lib/i18n'
  import Select from './Select.svelte'
  let { type = $bindable(), index }: { type: Kind; index?: number } = $props()
  const options = $derived(Object.entries(kinds).map(([value, label]) => ({ value, label })))
  const label = $derived(
    index === undefined
      ? t('question.kindLabel')
      : t('question.kindLabelIndexed', { index: index + 1 }),
  )
</script>

<Select
  variant="chip"
  {label}
  value={type}
  {options}
  onchange={(next) => (type = next as Kind)}
/>
