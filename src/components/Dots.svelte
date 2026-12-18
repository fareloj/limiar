<script lang="ts">
  let { probability, strip = false }: { probability: number; strip?: boolean } = $props()
  const id = $props.id()
  const columns = $derived(strip ? 50 : 10)
  const width = $derived(columns * 10)
  const height = $derived(1000 / columns)
  const count = $derived(Math.round(probability * 100))
  const row = $derived(Math.floor(count / columns) * 10)
</script>

<svg class="dots" class:strip viewBox={'0 0 ' + width + ' ' + height} aria-hidden="true">
  <defs>
    <pattern id={id + '-on'} width="10" height="10" patternUnits="userSpaceOnUse">
      <circle cx="5" cy="5" r="3.65" fill="currentColor" />
    </pattern>
    <pattern id={id + '-off'} width="10" height="10" patternUnits="userSpaceOnUse">
      <circle cx="5" cy="5" r="3.65" fill="#dee4ef" />
    </pattern>
  </defs>
  <rect {width} {height} fill={'url(#' + id + '-off)'} />
  <g fill={'url(#' + id + '-on)'}>
    <rect {width} height={row} />
    <rect y={row} width={(count % columns) * 10} height="10" />
  </g>
</svg>
