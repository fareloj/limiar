<script lang="ts">
  import { Check, FolderOpen, Save } from '@lucide/svelte'
  import { desktop } from '../lib/api'
  import { time } from '../lib/decision'
  import type { Studio } from '../lib/studio.svelte'
  import Menu from './Menu.svelte'

  let { studio }: { studio: Studio } = $props()
  const workspace = $derived(studio.workspace)
</script>

<Menu label="Arquivo" styleClass="button workspace-trigger" disabled={studio.busy} align="end">
  {#snippet trigger()}<FolderOpen size={16} /><span>Arquivo</span>{/snippet}
  {#snippet children(close)}
    <span class="menu-description">{workspace.name || 'Workspace local'}</span>
    <button
      disabled={!desktop}
      onclick={() => {
        close()
        void workspace.open()
      }}
    >
      <FolderOpen size={16} />Abrir workspace
    </button>
    <button
      disabled={!desktop}
      onclick={() => {
        close()
        void workspace.save()
      }}
    >
      <Save size={16} />Salvar workspace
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
      {workspace.autosave ? 'Desativar autosave' : 'Ativar autosave'}
    </button>
    <span class="menu-note">
      {#if workspace.autosave}
        A cópia automática fica em disco. Desativar apaga essa cópia.
      {:else if desktop}
        O autosave guarda a sessão neste computador, inclusive anexos, em JSON.
      {:else}
        Abra a versão desktop para salvar e reabrir workspaces.
      {/if}
      {#if workspace.savedAt}<br />Salvo às {time(workspace.savedAt)}.{/if}
    </span>
  {/snippet}
</Menu>
