<script lang="ts">
  import { parseMarkdown, type MarkdownBlock, type MarkdownInline, type MarkdownListBlock } from '../lib/markdown'
  import { t } from '../lib/i18n'

  let { text }: { text: string } = $props()
  const blocks = $derived(parseMarkdown(text))
  let root = $state<HTMLDivElement>()

  $effect(() => {
    const element = root
    if (!element) return
    const interceptLinks = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) {
        event.preventDefault()
      }
    }
    element.addEventListener('click', interceptLinks)
    element.addEventListener('auxclick', interceptLinks)
    return () => {
      element.removeEventListener('click', interceptLinks)
      element.removeEventListener('auxclick', interceptLinks)
    }
  })
</script>

{#snippet inline(nodes: MarkdownInline[])}
  {#each nodes as node}
    {#if node.type === 'text'}{node.text}{:else if node.type === 'br'}<br />{:else if node.type === 'code'}<code
        >{node.text}</code
      >{:else if node.type === 'strong'}<strong>{@render inline(node.children)}</strong>{:else if node.type === 'em'}<em
        >{@render inline(node.children)}</em
      >{:else if node.type === 'link'}<a href={node.href} rel="noopener noreferrer"
          >{@render inline(node.children)}</a
        >{/if}
  {/each}
{/snippet}

{#snippet listBlock(list: MarkdownListBlock)}
  {#if list.ordered}
    <ol start={list.start > 1 ? list.start : undefined}>
      {#each list.items as item}
        <li>
          {@render inline(item.nodes)}{#each item.children as child}{@render listBlock(child)}{/each}
        </li>
      {/each}
    </ol>
  {:else}
    <ul>
      {#each list.items as item}
        <li>
          {@render inline(item.nodes)}{#each item.children as child}{@render listBlock(child)}{/each}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet blocksList(items: MarkdownBlock[])}
  {#each items as block}
    {#if block.type === 'paragraph'}
      <p>{@render inline(block.nodes)}</p>
    {:else if block.type === 'heading'}
      {#if block.level <= 2}
        <h3>{@render inline(block.nodes)}</h3>
      {:else if block.level === 3}
        <h4>{@render inline(block.nodes)}</h4>
      {:else if block.level === 4}
        <h5>{@render inline(block.nodes)}</h5>
      {:else}
        <h6>{@render inline(block.nodes)}</h6>
      {/if}
    {:else if block.type === 'list'}
      {@render listBlock(block)}
    {:else if block.type === 'blockquote'}
      <blockquote>{@render blocksList(block.children)}</blockquote>
    {:else if block.type === 'codeBlock'}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre tabindex="0" role="region" aria-label={t('markdown.codeAria')}><code>{block.text}</code></pre>
    {:else if block.type === 'hr'}
      <hr />
    {/if}
  {/each}
{/snippet}

<div class="llm-markdown llm-text" bind:this={root}>
  {@render blocksList(blocks)}
</div>
