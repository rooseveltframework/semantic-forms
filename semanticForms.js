const { createKeyboardShortcut, shortcutListener } = require('./lib/keyboardShortcuts.js')
const { enhanceInput, handleUndoRedo, setInvalid, clearInvalid } = require('./lib/inputEnhancements.js')
const { enhanceTabs } = require('./lib/tabs.js')
const { setInkOffset, pruneInkOffsets } = require('./lib/helpers.js')

// one observer per tree that has been handed to semanticForms, so that a shadow root gets its own without replacing the document's
const observers = new WeakMap()

// the keyboard shortcuts every form has asked for, kept in one list with one listener for them all, since semanticForms runs again for every form added to the page. a shortcut whose field has left the page is dropped
const keyboardShortcuts = []
let listeningForShortcuts = false
const pruneShortcuts = () => {
  for (let i = keyboardShortcuts.length - 1; i >= 0; i--) if (!keyboardShortcuts[i].input.isConnected) keyboardShortcuts.splice(i, 1)
}

// progressively enhances every semanticForms form in a tree
//
// root: document or shadow root to search; defaults to the main document
const semanticForms = (root = document) => {
  // do some feature detection so none of the JS executes if the browser is too old
  if (typeof document.getElementsByClassName !== 'function' || typeof document.querySelector !== 'function' || !document.documentElement.classList || !window.MutationObserver) {
    console.warn('semantic-forms was loaded into an unsupported browser and will not execute.')
    return
  }

  // called from a script in the <head>, there is no <body> to search or watch yet, so wait for one
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => semanticForms(root), { once: true })
    return
  }

  // custom keyboard shortcut listener
  if (!listeningForShortcuts) {
    document.addEventListener('keydown', (e) => shortcutListener(e, keyboardShortcuts))
    listeningForShortcuts = true
  }
  pruneShortcuts()
  pruneInkOffsets()

  // progressively enhance form elements that have the semanticForms class
  const forms = root.querySelectorAll('form.semanticForms:not(.semanticFormsActive), table.semanticForms:not(.semanticFormsActive)')

  for (const form of forms) {
    form.classList.add('semanticFormsActive')
    if (form.classList.contains('lowFlow')) continue

    // how far this font's letters sit from the middle of their own line box, which the stylesheet subtracts wherever it centers text. it is measured per form rather than per field, so that a form holding nothing but buttons is corrected too
    setInkOffset(form, form)

    // update each input in the semantic form
    const inputs = Array.from(form.querySelectorAll('input, textarea, select'))
    for (const input of inputs) {
      // the field that comes back can be a different element, as when a text input is turned into a textarea, and that is the one the shortcut has to focus
      const field = enhanceInput(input, form)

      // handle keyboard shortcuts
      if (field.getAttribute('data-focus-key') !== null && !keyboardShortcuts.some(shortcut => shortcut.input === field)) {
        const shortcut = createKeyboardShortcut(field, keyboardShortcuts)
        keyboardShortcuts.push(shortcut)
      }
    }

    // done after the inputs so that anything sizing itself measures while it is still on screen
    enhanceTabs(form)
  }

  // prevents multiple listeners
  document.removeEventListener('keydown', handleUndoRedo)
  document.addEventListener('keydown', handleUndoRedo)

  // monitor changes to this tree and enhance new semanticForms forms that get added to it
  if (!observers.has(root)) {
    // one rescan picks up everything added in the batch, so the first new form or table is enough to go on
    const enhanceable = 'form, table.semanticForms'
    const observer = new window.MutationObserver(mutations => {
      const added = mutations.some(mutation => Array.from(mutation.addedNodes).some(node => node.matches?.(enhanceable) || node.querySelector?.(enhanceable)))
      if (added) semanticForms(root)
    })

    // a shadow root is observed directly; the document is observed through its body
    observer.observe(root === document ? document.body : root, { attributes: false, childList: true, characterData: false, subtree: true })
    observers.set(root, observer)

    // long standing name for the document's observer, kept for anything already using it
    if (root === document) window.semanticFormsObserver = observer
  }
}

// enhances a form again, or with no form given rescans the document for forms that are not active yet. a document or shadow root can be passed in place of a form to rescan that tree instead
semanticForms.reinitialize = target => {
  if (!target) return semanticForms(document)
  if (target.nodeType === window.Node.DOCUMENT_NODE || target.nodeType === window.Node.DOCUMENT_FRAGMENT_NODE) return semanticForms(target)

  target.classList.remove('semanticFormsActive')

  // the form knows which tree it belongs to, so a form in a shadow root reinitializes there
  semanticForms(target.getRootNode())
}

// marks a field invalid with a message saying why, or clears that: see the docs for setInvalid
semanticForms.setInvalid = setInvalid
semanticForms.clearInvalid = clearInvalid

module.exports = semanticForms
