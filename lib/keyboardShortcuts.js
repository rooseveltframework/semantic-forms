const { getOS, insertAfter } = require('./helpers.js')

const specialCharMap = {
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: '\'',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`'
}
const shiftSpecialCharMap = {
  1: '!',
  2: '@',
  3: '#',
  4: '$',
  5: '%',
  6: '^',
  7: '&',
  8: '*',
  9: '(',
  0: ')',
  Minus: '_',
  Equal: '+',
  BracketLeft: '{',
  BracketRight: '}',
  Backslash: '|',
  Semicolon: ':',
  Quote: '"',
  Comma: '<',
  Period: '>',
  Slash: '?',
  Backquote: '~'
}

// handles keyboard shortcut events
const shortcutListener = (e, shortcuts) => {
  // search for matching shortcut from cached shortcut configs
  const shortcut = shortcuts.find(shortcut => {
    let matchesKey = false
    if (e.altKey && !e.shiftKey) {
      // mac adjusts the key value if altKey is pressed
      matchesKey = 'Key' + shortcut.key.toUpperCase() === e.code ||
        'Digit' + shortcut.key.toUpperCase() === e.code ||
        shortcut.key === e.key ||
        specialCharMap[e.code] === shortcut.key
    } else if (e.shiftKey) {
      // check shift special character map
      const code = e.code.replace(/Key|Digit/, '')
      matchesKey = (shiftSpecialCharMap[code] || shiftSpecialCharMap[e.key]) &&
        (shiftSpecialCharMap[code] === shortcut.key || shiftSpecialCharMap[e.key] === shortcut.key)
    } else {
      matchesKey = shortcut.key.toUpperCase() === e.key.toUpperCase()
    }
    if (!matchesKey) return false

    // the shortcut's own modifier has to be held and the others left alone, so that a shortcut on ctrl does not also fire for ctrl and alt together. shift is not counted, since it is part of typing some of the keys
    const held = { ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey }
    return Object.entries(held).every(([name, down]) => down === (name === shortcut.held))
  })

  if (shortcut) {
    e.preventDefault()
    shortcut.input.focus()
  }
}

const createKeyboardShortcut = (input, shortcuts) => {
  const os = getOS()
  // this is the custom keyword for command on mac and ctrl everywhere else
  const defaultModifier = 'metactrl'

  // get focus key value
  let focusKey = input.getAttribute('data-focus-key')
  if (focusKey.length > 1) {
    console.error(`Provided focus key "${focusKey}" is more than one character. Using first character only.`)
    focusKey = focusKey.toString()[0]
  }

  // get focus modifier value
  let modifierSymbol
  let modifierKey = defaultModifier
  const modifierAttr = {
    default: input.getAttribute('data-focus-modifier') || defaultModifier,
    linux: input.getAttribute('data-focus-modifier-linux'),
    mac: input.getAttribute('data-focus-modifier-mac'),
    windows: input.getAttribute('data-focus-modifier-win')
  }
  if (os && modifierAttr[os]) {
    // a specific modifier key has been set by the user
    modifierKey = modifierAttr[os]
  } else {
    modifierKey = modifierAttr.default
  }

  // validate passed in modifier
  // the other names a modifier goes by are the same key as one of these
  const aliases = { opt: 'alt', cmd: 'meta', win: 'meta' }
  const recognizedModifiers = ['ctrl', 'alt', 'meta', defaultModifier, ...Object.keys(aliases)]
  if (!recognizedModifiers.includes(modifierKey)) {
    console.error(`Received an unrecognized modifier, "${modifierKey}," defaulting to "${defaultModifier}."`, input)
    modifierKey = defaultModifier
  }
  modifierKey = aliases[modifierKey] || modifierKey

  // the key that has to be held down. an operating system that could not be told is given command, as a mac is
  const held = modifierKey === defaultModifier ? (os === 'windows' || os === 'linux' ? 'ctrl' : 'meta') : modifierKey

  // retrieve modifier symbol
  if (held === 'alt') {
    modifierSymbol = os === 'mac' ? '⌥' : '⎇'
  } else if (held === 'meta') {
    modifierSymbol = { mac: '⌘', linux: '◆', windows: '⊞' }[os] || 'Meta'
  } else {
    modifierSymbol = os === 'mac' ? '⌃' : 'Ctrl'
  }

  // add the shortcut to the cached array, if not a duplicate
  if (shortcuts.some(shortcut => shortcut.key === focusKey && shortcut.held === held)) {
    console.error(`Duplicate keyboard shortcut "${modifierKey} + ${focusKey}" detected. Only the first input will be focusable using this keyboard shortcut.`, input)
  }

  // set the shortcut indicator/title
  //
  // the indicator is drawn over the field beside its float label, so a field in a customLayout element, which has no float label and is laid out by the app, gets the title instead, as the other kinds of field do
  //
  // it goes after the float label, so a field that did not get one, such as one with no label of its own, gets the title as well
  const floatLabel = input.nextElementSibling?.classList.contains('floatLabelFormAnimatedLabel') ? input.nextElementSibling : null
  if ((input.nodeName === 'TEXTAREA' || input.type === 'text' || input.type === 'number') && floatLabel) {
    // create focus indicator for valid inputs
    const indicator = document.createElement('span')
    indicator.classList.add('focus-key')
    indicator.innerHTML = `<kbd>${modifierSymbol} ${focusKey.toUpperCase()}</kbd>`
    insertAfter(indicator, floatLabel)
  } else {
    // update the input title
    if (input.getAttribute('title')) {
      input.setAttribute('title', input.getAttribute('title') + ` (${modifierSymbol} + ${focusKey})`)
    } else {
      input.setAttribute('title', `Focus with ${modifierSymbol} + ${focusKey}`)
    }
  }

  return {
    key: focusKey,
    modifier: modifierKey,
    held,
    input,
    os
  }
}

module.exports = {
  shortcutListener,
  createKeyboardShortcut
}
