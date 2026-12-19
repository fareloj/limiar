<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  let {
    label,
    trigger,
    children,
    styleClass = 'button',
    disabled = false,
    align = 'start',
    panelClass = '',
    activeSelector = '',
    triggerRole = '',
    hasPopup = '',
  }: {
    label: string
    trigger: Snippet
    children: Snippet<[() => void]>
    styleClass?: string
    disabled?: boolean
    align?: 'start' | 'end'
    panelClass?: string
    activeSelector?: string
    triggerRole?: 'combobox' | ''
    hasPopup?: 'listbox' | 'menu' | 'dialog' | ''
  } = $props()
  let button: HTMLButtonElement
  let panel: HTMLDivElement
  let open = $state(false)
  let rendered = $state(false)
  const id = $props.id()
  function close() {
    if (panel.matches(':popover-open')) panel.hidePopover()
    button.focus({ preventScroll: true })
  }
  function reposition() {
    if (!panel?.matches(':popover-open')) return
    const b = button.getBoundingClientRect()
    const rect = panel.getBoundingClientRect()
    const x = align === 'end' ? b.right - rect.width : b.left
    const y =
      b.bottom + 8 + rect.height <= innerHeight - 8 ? b.bottom + 8 : Math.max(8, b.top - rect.height - 8)
    panel.style.left = Math.max(8, Math.min(innerWidth - rect.width - 8, x)) + 'px'
    panel.style.top = y + 'px'
  }
  async function toggle() {
    if (!panel) return
    open = panel.matches(':popover-open')
    if (open) {
      // O conteúdo só é criado na primeira abertura; menus fechados não pesam no DOM.
      rendered = true
      await tick()
      if (!panel.matches(':popover-open')) return
      reposition()
      const preferred = activeSelector
        ? panel.querySelector<HTMLButtonElement>(activeSelector + ':not(:disabled)')
        : null
      const target =
        preferred ?? panel.querySelector<HTMLButtonElement>('button:not(:disabled)')
      target?.focus({ preventScroll: true })
    }
  }
  $effect(() => {
    if (!open) return
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Node && !panel.contains(e.target) && e.target !== button) panel.hidePopover()
    }
    window.addEventListener('resize', reposition)
    window.addEventListener('keydown', key)
    window.addEventListener('focusin', onFocus)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('keydown', key)
      window.removeEventListener('focusin', onFocus)
    }
  })
  function key(e: KeyboardEvent) {
    if (!open || !panel.contains(document.activeElement)) return
    if (
      e.key === 'Escape' ||
      (e.key === 'Tab' &&
        e.shiftKey &&
        document.activeElement === panel.querySelector('button:not(:disabled)'))
    ) {
      e.preventDefault()
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const items = Array.from(panel.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[]
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }
</script>

<button
  type="button"
  class={styleClass}
  role={triggerRole || undefined}
  aria-haspopup={hasPopup || undefined}
  aria-label={label}
  title={label}
  aria-expanded={open}
  aria-controls={id}
  popovertarget={id}
  bind:this={button}
  {disabled}
>
  {@render trigger()}
</button>
<div
  popover="auto"
  role="group"
  aria-label={label}
  class="popup {panelClass}"
  {id}
  bind:this={panel}
  ontoggle={toggle}
>
  {#if rendered}{@render children(close)}{/if}
</div>
