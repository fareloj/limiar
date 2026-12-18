<script lang="ts">
  import { Check, CircleCheck, KeyRound, RefreshCw, ShieldCheck, Trash2 } from '@lucide/svelte'
  import { checkKey, desktop, reloadKey, setKey } from '../lib/api'
  import { ENDPOINT, MODEL, shortError } from '../lib/decision'
  import type { Studio } from '../lib/studio.svelte'
  import Dialog from './Dialog.svelte'

  let { studio }: { studio: Studio } = $props()
  let secret = $state('')
  let error = $state('')
  let success = $state('')
  let busy = $state(false)
  let name = $state('')
  $effect(() => {
    if (studio.modal === 'rename') name = studio.book.draft.name
    if (studio.modal === 'create') name = 'Novo cenário'
  })
  function close() {
    secret = ''
    studio.modal = null
  }
  async function doKey(action: 'save' | 'test' | 'remove' | 'reload') {
    if (busy) return
    error = success = ''
    busy = true
    try {
      if (action === 'test') {
        await checkKey()
        success = 'O Go confirmou o acesso da chave.'
      } else {
        if (action === 'reload') await reloadKey()
        else await setKey(action === 'save' ? secret.trim() : null)
        await studio.refreshKey()
        secret = ''
        studio.book.error = ''
        if (action === 'remove') success = 'Chave removida desta sessão.'
        else {
          success = action === 'save' ? 'Chave em uso nesta sessão.' : 'Chave local recarregada.'
        }
      }
    } catch (e) {
      error = shortError(e)
    } finally {
      busy = false
    }
  }
  function saveName(event: SubmitEvent) {
    event.preventDefault()
    if (!name.trim()) return
    if (studio.modal === 'rename') studio.book.draft.name = name.trim()
    else studio.create(name.trim())
    close()
  }
</script>

{#if studio.modal === 'key'}
  <Dialog title="Chave da API" {close}>
    {#if desktop}
      <div class="key-state row">
        {#if studio.origin}
          <CircleCheck size={20} class="success-icon" />
          <div>
            <strong>Chave carregada</strong>
            <p class="hint">
              {studio.origin === 'session'
                ? 'Somente nesta sessão'
                : studio.origin === '.env'
                  ? '.env · OPENCODE_GO_KEY'
                  : 'OPENCODE_GO_KEY'}
            </p>
          </div>
        {:else}<KeyRound size={18} /><span>Adicione uma chave do OpenCode Go.</span>{/if}
      </div>
      {#if studio.origin}
        <div class="row verify">
          <button class="button" onclick={() => doKey('test')} disabled={busy}>
            <ShieldCheck size={16} />Verificar acesso
          </button>
          <button class="plain danger end" onclick={() => doKey('remove')} disabled={busy}>
            <Trash2 size={15} />Desconectar
          </button>
        </div>
      {/if}
      <form
        onsubmit={(e) => {
          e.preventDefault()
          doKey('save')
        }}
      >
        <label class="field-label" for="api-key">
          {studio.origin ? 'Trocar chave nesta sessão' : 'Chave do OpenCode Go'}
        </label>
        <input
          type="password"
          id="api-key"
          placeholder="Cole a chave aqui"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          bind:value={secret}
          disabled={busy}
        />
        <p class="hint">
          A chave digitada fica na memória do app até você desconectar ou fechar a janela. O arquivo de
          origem permanece intacto.
        </p>
        <div class="row key-tools">
          <button class="plain" type="button" disabled={busy} onclick={() => doKey('reload')}>
            <RefreshCw size={15} />Recarregar chave local
          </button>
          <button type="submit" disabled={busy || !secret.trim()} class="button end">Usar chave</button>
        </div>
      </form>
      {#if busy}<p class="hint" role="status">Aguarde…</p>{/if}
      {#if success}<p class="success row" role="status"><Check size={16} />{success}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {:else}
      <p>
        Esta é uma prévia da interface. Abra o Limiar para conectar a chave e fazer chamadas reais pelo
        Rust.
      </p>
    {/if}
    <div class="dialog-actions"><button class="primary" onclick={close}>Concluir</button></div>
  </Dialog>
{:else if studio.modal === 'model'}
  <Dialog title="Gemini Decision 2" {close}>
    <p>
      O modelo avalia todas as perguntas sobre a mesma entrada. Cada resposta traz uma probabilidade, uma
      alternativa ou uma nota na escala definida.
    </p>
    <dl class="model-details">
      <dt>Provedor</dt>
      <dd>OpenCode Go</dd>
      <dt>Modelo</dt>
      <dd><code>{MODEL}</code></dd>
      <dt>Endpoint</dt>
      <dd><code>{ENDPOINT}</code></dd>
    </dl>
    <p class="hint">
      No editor, use o campo <code>input</code> do Google. No envio, o app converte a entrada para
      <code>state</code> do Go. Confira os dois formatos na aba JSON.
    </p>
    <div class="dialog-actions">
      <button class="button" onclick={() => (studio.modal = 'key')}>
        <KeyRound size={16} />Chave da API
      </button><button class="primary" onclick={close}>Concluir</button>
    </div>
  </Dialog>
{:else if studio.modal === 'create' || studio.modal === 'rename'}
  <Dialog title={studio.modal === 'create' ? 'Novo cenário' : 'Renomear cenário'} {close}>
    <form onsubmit={saveName}>
      <label class="field-label" for="name">Nome do cenário</label>
      <input
        id="name"
        data-initial
        maxlength="100"
        required
        bind:value={name}
        onfocus={(e) => e.currentTarget.select()}
      />
      <p class="hint">Os cenários ficam nesta sessão. Copie o JSON da entrada para reutilizá-los depois.</p>
      <div class="dialog-actions">
        <button type="button" class="button" onclick={close}>Cancelar</button>
        <button type="submit" disabled={!name.trim()} class="primary">
          {studio.modal === 'create' ? 'Criar cenário' : 'Salvar'}
        </button>
      </div>
    </form>
  </Dialog>
{:else if studio.modal}
  {@const isChat = studio.modal === 'clear-chat'}
  {@const remove = studio.modal === 'remove'}
  <Dialog
    title={remove ? 'Excluir cenário?' : isChat ? 'Iniciar nova conversa?' : 'Limpar histórico?'}
    {close}
  >
    <p>
      {remove
        ? 'O cenário, as execuções e a conversa serão removidos desta sessão.'
        : isChat
          ? 'As mensagens serão apagadas. A nova conversa vai usar a entrada atual do laboratório.'
          : 'As execuções deste cenário serão removidas da comparação. A entrada e a conversa serão mantidas.'}
    </p>
    <div class="dialog-actions">
      <button class="button" data-initial onclick={close}>Cancelar</button>
      <button
        class="primary destructive"
        onclick={() => {
          if (remove) studio.remove()
          else if (isChat) studio.book.clearChat()
          else studio.book.clearHistory()
          close()
        }}
      >
        {remove ? 'Excluir cenário' : isChat ? 'Nova conversa' : 'Limpar histórico'}
      </button>
    </div>
  </Dialog>
{/if}
