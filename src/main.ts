import { mount } from 'svelte'
import './app.css'
import './activities.css'
import './lab-tests.css'
import App from './App.svelte'

mount(App, { target: document.getElementById('app')! })
