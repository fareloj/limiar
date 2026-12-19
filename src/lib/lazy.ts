import type { Component } from 'svelte'

export type ComponentLoader = () => Promise<{ default: Component<any> }>

const loaded = new WeakMap<ComponentLoader, Component<any>>()
const pending = new WeakMap<ComponentLoader, Promise<Component<any>>>()

export function peekComponent(load: ComponentLoader) {
  return loaded.get(load)
}

export function loadComponent(load: ComponentLoader): Promise<Component<any>> {
  const ready = loaded.get(load)
  if (ready) return Promise.resolve(ready)
  const active = pending.get(load)
  if (active) return active
  const promise = load().then(
    (module) => {
      loaded.set(load, module.default)
      pending.delete(load)
      return module.default
    },
    (error) => {
      pending.delete(load)
      throw error
    },
  )
  pending.set(load, promise)
  return promise
}
