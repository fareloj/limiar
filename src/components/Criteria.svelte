<script lang="ts">
  import { Plus, X } from '@lucide/svelte'
  import { emptyOption, type Prompt } from '../lib/decision'
  import { t } from '../lib/i18n'
  let { prompt }: { prompt: Prompt } = $props()
</script>

<div class="criteria">
  {#if prompt.type === 'choice'}
    {#each prompt.options as option, i}
      <div class="criteria-row">
        <input
          aria-label={t('criteria.optionAria', { index: i + 1 })}
          class="option-name"
          placeholder={t('criteria.optionPlaceholder', { index: i + 1 })}
          bind:value={option.label}
        />
        <input
          aria-label={t('criteria.descriptionAria', { index: i + 1 })}
          class="option-description"
          placeholder={t('criteria.descriptionPlaceholder')}
          bind:value={option.description}
        />
        {#if prompt.options.length > 2}
          <button
            class="icon mini danger-hover"
            aria-label={t('criteria.removeAria', { index: i + 1 })}
            onclick={() => prompt.options.splice(i, 1)}
            title={t('criteria.removeTitle')}
          >
            <X size={14} />
          </button>
        {/if}
      </div>
    {/each}
    {#if prompt.options.length < 255}
      <button class="plain add-option" onclick={() => prompt.options.push(emptyOption())}>
        <Plus size={14} />{t('criteria.add')}
      </button>
    {/if}
  {:else if prompt.type === 'noul'}
    <div class="criteria-row">
      <span class="option-level">{t('common.yes')}</span><input
        aria-label={t('criteria.yesAria')}
        placeholder={t('criteria.yesPlaceholder')}
        bind:value={prompt.yes}
      />
    </div>
    <div class="criteria-row">
      <span class="option-level">{t('common.no')}</span><input
        aria-label={t('criteria.noAria')}
        placeholder={t('criteria.noPlaceholder')}
        bind:value={prompt.no}
      />
    </div>
  {:else}
    {#each prompt.levels as _, i}
      <div class="criteria-row">
        <span class="option-level">{i}</span>
        <input
          aria-label={t('criteria.levelAria', { index: i })}
          placeholder={t('criteria.levelPlaceholder', { index: i })}
          bind:value={prompt.levels[i]}
        />
        {#if prompt.levels.length > 2}
          <button
            class="icon mini danger-hover"
            aria-label={t('criteria.removeLevelAria', { index: i })}
            title={t('criteria.removeLevelTitle')}
            onclick={() => prompt.levels.splice(i, 1)}
          >
            <X size={14} />
          </button>
        {/if}
      </div>
    {/each}
    {#if prompt.levels.length < 255}
      <button class="plain add-option" onclick={() => prompt.levels.push('')}>
        <Plus size={14} />{t('criteria.addLevel')}
      </button>
    {/if}
  {/if}
</div>
