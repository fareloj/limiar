<script lang="ts">
  import { Check, FolderOpen, Save } from '@lucide/svelte'
  import { desktop } from '../lib/api'
  import { time } from '../lib/decision'
  import { t } from '../lib/i18n'
  import type { Studio } from '../lib/studio.svelte'
  import Menu from './Menu.svelte'

  let { studio }: { studio: Studio } = $props()
  const workspace = $derived(studio.workspace)
</script>

<Menu
  label={t('workspaceMenu.label')}
  styleClass="button workspace-trigger"
  disabled={studio.busy}
  align="end"
>
  {#snippet trigger()}<FolderOpen size={16} /><span>{t('workspaceMenu.label')}</span>{/snippet}
  {#snippet children(close)}
    <span class="menu-description"
      >{workspace.name || t('workspaceMenu.localWorkspace')}</span
    >
    <button
      disabled={!desktop}
      onclick={() => {
        close()
        void workspace.open()
      }}
    >
      <FolderOpen size={16} />{t('workspaceMenu.open')}
    </button>
    <button
      disabled={!desktop}
      onclick={() => {
        close()
        void workspace.save()
      }}
    >
      <Save size={16} />{t('workspaceMenu.save')}
    </button>
    <hr />
    <button
      disabled={!desktop}
      aria-pressed={workspace.autosave}
      onclick={() => {
        close()
        void workspace.toggle()
      }}
    >
      {#if workspace.autosave}<Check size={16} />{:else}<Save size={16} />{/if}
      {workspace.autosave
        ? t('workspaceMenu.disableAutosave')
        : t('workspaceMenu.enableAutosave')}
    </button>
    <span class="menu-note">
      {#if workspace.autosave}
        {t('workspaceMenu.autosaveOnNote')}
      {:else if desktop}
        {t('workspaceMenu.autosaveOffNote')}
      {:else}
        {t('workspaceMenu.webNote')}
      {/if}
      {#if workspace.savedAt}<br />{t('workspaceMenu.savedAt', { time: time(workspace.savedAt) })}{/if}
    </span>
  {/snippet}
</Menu>
