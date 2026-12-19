import { mount } from 'svelte'
import './app.css'
import './activities.css'
import './lab-tests.css'
import './workspace.css'
import './assistant.css'
import './docs.css'
import App from './App.svelte'

mount(App, { target: document.getElementById('app')! })
