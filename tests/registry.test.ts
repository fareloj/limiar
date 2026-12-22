import { describe, expect, it, vi } from 'vitest'
import providerModels from '../src-tauri/data/provider_models.json' with { type: 'json' }

type Registry = { decisions: unknown[]; embeddings: unknown[] }

async function loadWithRegistry(loader: () => Promise<unknown>, change: (registry: Registry) => void) {
  const registry = structuredClone(providerModels) as Registry
  change(registry)
  vi.resetModules()
  vi.doMock('../src-tauri/data/provider_models.json', () => ({ default: registry }))
  try {
    return await loader()
  } finally {
    vi.doUnmock('../src-tauri/data/provider_models.json')
    vi.resetModules()
  }
}

describe('registry completeness guards', () => {
  it('rejects duplicate decision registry entries', async () => {
    await expect(
      loadWithRegistry(
        () => import('../src/lib/models'),
        (registry) => {
          registry.decisions.push(structuredClone(registry.decisions[0]))
        },
      ),
    ).rejects.toThrow('Decision model registry does not match the TypeScript catalog.')
  })

  it('rejects duplicate embedding registry entries', async () => {
    await expect(
      loadWithRegistry(
        () => import('../src/lib/embedding'),
        (registry) => {
          registry.embeddings.push(structuredClone(registry.embeddings[0]))
        },
      ),
    ).rejects.toThrow('Embedding model registry does not match the TypeScript catalog.')
  })
})
