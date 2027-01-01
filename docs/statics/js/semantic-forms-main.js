// stops this script when css is off, or when a stylesheet does not load
require('check-if-css-is-disabled')()
window.addEventListener('cssDisabled', () => {
  document.body.classList.replace('js', 'no-js')
  throw new Error('A CSS file failed to load at some point during the app\'s usage. It is unsafe to execute any further JavaScript if the CSS has not loaded properly.')
})

// lets the stylesheets tell whether javascript is on
document.body.classList.replace('no-js', 'js')

// a global, as in the standalone build, so that the documented api can be tried on these pages
window.semanticForms = require('semantic-forms')
window.semanticForms()

// the tooltips are only on for the demo on their own page
const tooltipsDemo = document.getElementById('tooltips-demo')
if (tooltipsDemo) require('semantic-forms/tooltips')({ root: tooltipsDemo })

// light and dark mode, which follow the system's setting until the visitor uses the button
document.body.insertAdjacentHTML('afterbegin', '<form id="mode" class="semanticForms"><button type="button"></button></form>')
const modeButton = document.querySelector('#mode button')
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

const setMode = mode => {
  const other = mode === 'dark' ? 'light' : 'dark'
  document.documentElement.className = mode
  document.body.classList.remove(other)
  document.body.classList.add(mode)
  modeButton.textContent = `Switch to ${other} mode`
}

const followSystem = () => setMode(systemDark.matches ? 'dark' : 'light')
followSystem()
systemDark.addEventListener('change', followSystem)
modeButton.addEventListener('click', () => {
  systemDark.removeEventListener('change', followSystem)
  setMode(document.documentElement.className === 'dark' ? 'light' : 'dark')
})

// syntax highlighting
require('highlight.js/lib/common').highlightAll()

require('./semantic-forms-demo')
