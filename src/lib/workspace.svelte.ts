import { invoke } from '@tauri-apps/api/core'
import { desktop } from './api'
import { shortError } from './decision'
import { t } from './i18n'
import { decodeWorkspace, encodeWorkspace, type Workspace } from './workspace'

type Opened = { name: string; document: string }

export class WorkspaceStore {
  working = $state(false)
  autosave = $state(false)
  name = $state('')
  savedAt = $state<number>()
  error = $state('')
  pending = $state.raw<{ name: string; state: Workspace } | undefined>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private writing: Promise<boolean> | undefined
  private lastDocument = ''

  constructor(
    private capture: () => Workspace,
    private restore: (state: Workspace) => void,
  ) {}

  async load() {
    if (!desktop) return
    this.working = true
    try {
      const document = await invoke<string | null>('load_autosave')
      if (document) {
        this.restore(decodeWorkspace(document))
        this.lastDocument = document
        this.autosave = true
        this.name = t('workspaceStore.recoveredName')
      }
    } catch (error) {
      this.error = t('workspaceStore.restoreError', { message: shortError(error) })
    } finally {
      this.working = false
    }
  }

  async save() {
    if (!desktop || this.working) return
    this.working = true
    this.error = ''
    try {
      const name = await invoke<string | null>('save_workspace', {
        document: encodeWorkspace(this.capture()),
      })
      if (name) {
        this.name = name
        this.savedAt = Date.now()
      }
    } catch (error) {
      this.error = shortError(error)
    } finally {
      this.working = false
    }
  }

  async open() {
    if (!desktop || this.working) return
    this.working = true
    this.error = ''
    try {
      const file = await invoke<Opened | null>('open_workspace')
      if (file) this.pending = { name: file.name, state: decodeWorkspace(file.document) }
    } catch (error) {
      this.error = shortError(error)
    } finally {
      this.working = false
    }
  }

  confirmOpen() {
    const file = this.pending
    if (!file) return
    this.restore(file.state)
    this.name = file.name
    this.savedAt = undefined
    this.pending = undefined
  }

  schedule(snapshot: Workspace) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(snapshot), 500)
  }

  async flush(snapshot?: Workspace): Promise<boolean> {
    clearTimeout(this.timer)
    while (this.writing) await this.writing
    if (!this.autosave) return true
    this.writing = this.write(snapshot)
    try {
      return await this.writing
    } finally {
      this.writing = undefined
    }
  }

  private async write(snapshot?: Workspace) {
    try {
      const document = encodeWorkspace(snapshot ?? this.capture())
      if (document === this.lastDocument) return true
      await invoke('write_autosave', { document })
      this.lastDocument = document
      this.savedAt = Date.now()
      this.error = ''
      return true
    } catch (error) {
      this.error = t('workspaceStore.autosaveError', { message: shortError(error) })
      return false
    }
  }

  async toggle() {
    if (!desktop || this.working) return
    this.working = true
    clearTimeout(this.timer)
    this.error = ''
    try {
      if (this.autosave) {
        this.autosave = false
        if (this.writing) await this.writing
        try {
          await invoke('disable_autosave')
          this.lastDocument = ''
        } catch (error) {
          this.autosave = true
          throw error
        }
      } else {
        this.autosave = true
        if (!(await this.flush())) {
          this.autosave = false
          clearTimeout(this.timer)
        }
      }
    } catch (error) {
      this.error = shortError(error)
    } finally {
      this.working = false
    }
  }
}
