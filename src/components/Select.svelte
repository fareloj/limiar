<script lang="ts">
  import { Check, ChevronDown } from '@lucide/svelte'
  import Menu from './Menu.svelte'

  type SelectOption = { value: string; label: string; disabled?: boolean }

  let {
    value = $bindable(''),
    options,
    label,
    disabled = false,
    align = 'start',
    variant = 'field',
    styleClass = '',
    onchange,
  }: {
    value: string
    options: SelectOption[]
    label: string
    disabled?: boolean
    align?: 'start' | 'end'
    variant?: 'field' | 'chip'
    styleClass?: string
    onchange?: (value: string) => void
  } = $props()

  const current = $derived(options.find((option) => option.value === value) ?? options[0])
  const triggerClass = $derived(
    [
      'select-trigger',
      variant === 'chip' ? 'kind chip ' + value : 'field',
      styleClass,
    ]
      .filter(Boolean)
      .join(' '),
  )

  function choose(next: string) {
    if (next === value) return
    value = next
    onchange?.(next)
  }
</script>

<Menu
  {label}
  styleClass={triggerClass}
  {disabled}
  {align}
  panelClass="select-popup"
  activeSelector=".chosen"
  triggerRole="combobox"
  hasPopup="listbox"
>
  {#snippet trigger()}<span class="truncate">{current?.label ?? ''}</span><ChevronDown size={15} />{/snippet}
  {#snippet children(close)}
    <div class="select-list" role="listbox" aria-label={label}>
      {#each options as option (option.value)}
        <button
          type="button"
          role="option"
          aria-selected={option.value === value}
          class:chosen={option.value === value}
          disabled={option.disabled}
          onclick={() => {
            choose(option.value)
            close()
          }}
        >
          <span class="truncate">{option.label}</span>
          {#if option.value === value}<Check size={15} />{/if}
        </button>
      {/each}
    </div>
  {/snippet}
</Menu>
