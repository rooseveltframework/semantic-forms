const { openTabs } = require('./tabs.js')

// the characters each key types on a US keyboard, alone and with shift held, by its name in event.code
const keys = { 1: '1!', 2: '2@', 3: '3#', 4: '4$', 5: '5%', 6: '6^', 7: '7&', 8: '8*', 9: '9(', 0: '0)', Minus: '-_', Equal: '=+', BracketLeft: '[{', BracketRight: ']}', Backslash: '\\|', Semicolon: ';:', Quote: '\'"', Comma: ',<', Period: '.>', Slash: '/?', Backquote: '`~' }

// the fields that have a shortcut, each with the key to press and the modifier to hold
let shortcuts = []

const focusField = event => {
  // autofill sends keydown events with no key. a letter with shift held is not a shortcut, but with alt held too, a mac can type one on the key of a special character
  const shiftedLetter = event.shiftKey && /^\p{L}$/u.test(event.key)
  if (!event.key || (shiftedLetter && !event.altKey)) return

  // a mac changes what a key types while a modifier is held, so what the key types on a US keyboard counts as well
  const name = event.code.replace(/^(Key|Digit)/, '')
  const [plain, shifted] = keys[name] || [name]
  for (const character of [event.shiftKey ? shifted : event.altKey && plain, !shiftedLetter && event.key]) {
    const shortcut = character && shortcuts.find(({ input, key, modifier }) => {
      return key === character.toUpperCase() && input.isConnected && ['ctrl', 'alt', 'meta'].every(name => event[`${name}Key`] === (name === modifier))
    })
    if (!shortcut) continue

    event.preventDefault()
    openTabs(shortcut.input)
    shortcut.input.focus()
    return
  }
}

// focuses a field when the shortcut in its data-focus-key and data-focus-modifier attributes is pressed, and shows the shortcut beside the field or in its title
module.exports = input => {
  let key = input.getAttribute('data-focus-key')
  if (!key || shortcuts.some(shortcut => shortcut.input === input)) return
  if (key.length > 1) {
    console.error(`semantic-forms: Provided focus key "${key}" is more than one character. Using first character only.`, input)
    key = key[0]
  }

  const { platform } = window.navigator
  const os = /win/i.test(platform) ? 'win' : /mac|iphone|ipad|ipod/i.test(platform) ? 'mac' : /linux|android/i.test(platform) ? 'linux' : null

  // the key each modifier name stands for. metactrl is command on a mac and ctrl elsewhere
  const modifiers = { metactrl: os === 'win' || os === 'linux' ? 'ctrl' : 'meta', ctrl: 'ctrl', alt: 'alt', opt: 'alt', meta: 'meta', cmd: 'meta', win: 'meta' }
  let name = input.getAttribute(`data-focus-modifier-${os}`) || input.getAttribute('data-focus-modifier') || 'metactrl'
  if (!modifiers[name]) {
    console.error(`semantic-forms: Received an unrecognized modifier, "${name}". It should be one of: ${Object.keys(modifiers).join(', ')}. Defaulting to "metactrl".`, input)
    name = 'metactrl'
  }
  const modifier = modifiers[name]
  const symbol = {
    ctrl: os === 'mac' ? '⌃' : 'Ctrl',
    alt: os === 'mac' ? '⌥' : '⎇',
    meta: { mac: '⌘', win: '⊞', linux: '◆' }[os] || 'Meta'
  }[modifier]

  // forget the fields that have left the page
  shortcuts = shortcuts.filter(shortcut => shortcut.input.isConnected)
  if (shortcuts.some(shortcut => shortcut.key === key.toUpperCase() && shortcut.modifier === modifier)) console.error(`semantic-forms: Duplicate keyboard shortcut "${name} + ${key}" detected. Only the first input will be focusable using this keyboard shortcut.`, input)
  shortcuts.push({ input, key: key.toUpperCase(), modifier })
  document.addEventListener('keydown', focusField) // adding the same listener again does nothing

  // the hint is drawn over a text field, beside its float label. any other field has it in its title
  const label = input.nextElementSibling
  if (['text', 'number', 'textarea'].includes(input.type) && label?.classList.contains('floatLabelFormAnimatedLabel')) {
    const hint = document.createElement('span')
    const kbd = document.createElement('kbd')
    hint.className = 'focus-key'
    kbd.textContent = `${symbol} ${key.toUpperCase()}`
    hint.append(kbd)
    label.after(hint)
  } else {
    const title = input.getAttribute('title')
    input.title = title ? `${title} (${symbol} + ${key})` : `Focus with ${symbol} + ${key}`
  }
}
