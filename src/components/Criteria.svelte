<script lang="ts">
  import { Plus, X } from '@lucide/svelte'
  import { emptyOption, type Prompt } from '../lib/decision'
  let { prompt }: { prompt: Prompt } = $props()
</script>

<div class="criteria">
  {#if prompt.type === 'choice'}
    {#each prompt.options as option, i}
      <div class="criteria-row">
        <input
          aria-label={'Alternativa ' + (i + 1)}
          class="option-name"
          placeholder={'Opção ' + (i + 1)}
          bind:value={option.label}
        />
        <input
          aria-label={'Descrição da alternativa ' + (i + 1)}
          class="option-description"
          placeholder="Descrição opcional"
          bind:value={option.description}
        />
        {#if prompt.options.length > 2}
          <button
            class="icon mini danger-hover"
            aria-label={'Remover alternativa ' + (i + 1)}
            onclick={() => prompt.options.splice(i, 1)}
            title="Remover alternativa"
          >
            <X size={14} />
          </button>
        {/if}
      </div>
    {/each}
    {#if prompt.options.length < 255}
      <button class="plain add-option" onclick={() => prompt.options.push(emptyOption())}>
        <Plus size={14} />Adicionar alternativa
      </button>
    {/if}
  {:else if prompt.type === 'noul'}
    <div class="criteria-row">
      <span class="option-level">Sim</span><input
        aria-label="Critério para sim"
        placeholder="O que conta como sim?"
        bind:value={prompt.yes}
      />
    </div>
    <div class="criteria-row">
      <span class="option-level">Não</span><input
        aria-label="Critério para não"
        placeholder="O que conta como não?"
        bind:value={prompt.no}
      />
    </div>
  {:else}
    {#each prompt.levels as _, i}
      <div class="criteria-row">
        <span class="option-level">{i}</span>
        <input
          aria-label={'Nível ' + i}
          placeholder={'Descrição do nível ' + i}
          bind:value={prompt.levels[i]}
        />
        {#if prompt.levels.length > 2}
          <button
            class="icon mini danger-hover"
            aria-label={'Remover nível ' + i}
            title="Remover nível"
            onclick={() => prompt.levels.splice(i, 1)}
          >
            <X size={14} />
          </button>
        {/if}
      </div>
    {/each}
    {#if prompt.levels.length < 255}
      <button class="plain add-option" onclick={() => prompt.levels.push('')}>
        <Plus size={14} />Adicionar nível
      </button>
    {/if}
  {/if}
</div>
