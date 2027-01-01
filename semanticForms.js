const checkAttributes = require('./lib/checkAttributes.js')
const { enhanceInput, syncInvalidFields, setInvalid, clearInvalid } = require('./lib/inputEnhancements.js')
const addKeyboardShortcut = require('./lib/keyboardShortcuts.js')
const setInkOffset = require('./lib/inkOffset.js')
const { enhanceTabs } = require('./lib/tabs.js')

// the forms and tables that have not been enhanced yet
const unenhanced = ':is(form, table).semanticForms:not(.semanticFormsActive)'

// the attributes that can be put on a field or its label
const attributes = ['data-asterisk-text', 'data-auto-grow', 'data-clear-field-text', 'data-disable-autosize', 'data-display-format', 'data-display-value', 'data-focus-key', 'data-focus-modifier', 'data-focus-modifier-linux', 'data-focus-modifier-mac', 'data-focus-modifier-win', 'data-hide-password-text', 'data-max-content', 'data-max-rows', 'data-no-asterisk', 'data-no-reveal', 'data-show-help-icon', 'data-show-password-text']

// the trees being watched for new forms: the document, and any shadow roots
const watched = new WeakSet()

// progressively enhances every semanticForms form in a tree
//
// root: document or shadow root to search; defaults to the main document
const semanticForms = (root = document) => {
  // called from a script in the <head>, there is no <body> to search yet
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => semanticForms(root), { once: true })
    return
  }

  for (const form of root.querySelectorAll(unenhanced)) {
    form.classList.add('semanticFormsActive')
    if (form.classList.contains('lowFlow')) continue

    setInkOffset(form)
    for (const element of form.querySelectorAll('input, textarea, select, label')) checkAttributes(element, attributes)
    for (const input of form.querySelectorAll('input, textarea, select')) addKeyboardShortcut(enhanceInput(input))
    for (const name of ['input', 'change', 'focusout', 'reset', 'invalid']) (form.closest('form') || form).addEventListener(name, syncInvalidFields, name === 'invalid') // (it does not bubble)
    enhanceTabs(form) // after the fields, some of which can only size themselves while they are on screen
  }

  // enhance the forms added to this tree later
  if (watched.has(root)) return
  watched.add(root)
  const observer = new window.MutationObserver(mutations => {
    if (mutations.some(({ addedNodes }) => [...addedNodes].some(node => node.matches?.(unenhanced) || node.querySelector?.(unenhanced)))) semanticForms(root)
  })
  observer.observe(root === document ? document.body : root, { childList: true, subtree: true })
  if (root === document) window.semanticFormsObserver = observer
}

// enhances a form again, or any new forms in a document or shadow root, which is the main document by default
semanticForms.reinitialize = target => {
  target?.classList?.remove('semanticFormsActive')
  semanticForms(target ? target.getRootNode() : document)
}

semanticForms.setInvalid = setInvalid
semanticForms.clearInvalid = clearInvalid

module.exports = semanticForms
