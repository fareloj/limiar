import { mount } from 'svelte'
import './app.css'
import './activities.css'
import './lab-tests.css'
import './workspace.css'
import './assistant.css'
import './docs.css'
import App from './App.svelte'
import { getLocale, loadLocale, setLocale } from './lib/i18n'

async function start() {
  const target = document.getElementById('app')!
  const initial = getLocale()
  if (!(await loadLocale(initial))) {
    const fallback = initial === 'pt-BR' ? 'en' : 'pt-BR'
    if (await loadLocale(fallback)) setLocale(fallback)
    else {
      target.textContent =
        'Não foi possível carregar o idioma da interface. / Could not load the interface language.'
      return
    }
  }
  mount(App, { target })
}

void start()
