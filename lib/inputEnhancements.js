const describe = require('./describe.js')
const { openInvalidTab } = require('./tabs.js')

const icons = {
  clear: '<svg viewBox="0 0 16 16" width="18" height="18"><path d="M 1 1 L 15 15 M 1 15 L 15 1" fill="none" stroke-width="2" stroke="currentColor"/></svg>',
  show: '<svg fill="none" height="256" viewBox="0 0 24 24" width="256" xmlns="http://www.w3.org/2000/svg"><g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m1 12s4-8 11-8 11 8 11 8"/><path d="m1 12s4 8 11 8 11-8 11-8"/><circle cx="12" cy="12" r="3"/></g></svg>',
  hide: '<svg fill="none" height="256" viewBox="0 0 24 24" width="256" xmlns="http://www.w3.org/2000/svg"><g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m2 2 20 20"/><path d="m6.71277 6.7226c-3.04798 2.07267-4.71277 5.2774-4.71277 5.2774s3.63636 7 10 7c2.0503 0 3.8174-.7266 5.2711-1.7116m-6.2711-12.23018c.3254-.03809.6588-.05822 1-.05822 6.3636 0 10 7 10 7s-.6918 1.3317-2 2.8335"/><path d="m14 14.2362c-.5308.475-1.2316.7639-2 .7639-1.6569 0-3-1.3431-3-3 0-.8237.33193-1.5698.86932-2.11192"/></g></svg>',
  help: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="16" height="16" viewBox="0 0 16 16" version="1.1" style="overflow:visible;"><rect width="16" height="16" fill="none"/><path fill="currentColor" d="M8,10.5c-0.552,0-1,0.448-1,1c0,0.552,0.448,1,1,1c0.552,0,1-0.448,1-1C9,10.948,8.552,10.5,8,10.5z M8,0 C3.582,0,0,3.582,0,8c0,4.418,3.582,8,8,8s8-3.582,8-8C16,3.582,12.418,0,8,0z M12.243,12.243C11.109,13.376,9.603,14,8,14 s-3.109-0.624-4.243-1.757C2.624,11.109,2,9.603,2,8s0.624-3.109,1.757-4.243C4.891,2.624,6.397,2,8,2s3.109,0.624,4.243,1.757 C13.376,4.891,14,6.397,14,8C14,9.603,13.376,11.109,12.243,12.243z M7.927,3.755c-2.248,0-2.76,1.695-2.802,2.906h1.571 c0.028-0.256,0.101-1.418,1.221-1.418c0.672,0,1.206,0.406,1.206,1.175c0,0.695-0.724,1.155-1.303,1.711 C7.241,8.685,7.168,9.325,7.168,9.824V10c0.146,0,1.615,0,1.615,0V9.824c0-1.256,1.967-1.594,1.967-3.541 C10.75,5.059,9.874,3.755,7.927,3.755z"/></svg>'
}

// numbers the ids given to elements that need one
let count = 0

// the fields marked with aria-invalid here, so that one the app marks itself is left alone
const marked = new WeakSet()

// marks a field with aria-invalid while the stylesheet outlines it as invalid, and describes it with the [data-invalid-text] shown beside it
const syncInvalid = input => {
  const invalid = input.matches(':is(.invalid, :user-invalid)')
  if (invalid === marked.has(input)) return

  if (invalid) {
    marked.add(input)
    input.setAttribute('aria-invalid', 'true')
  } else {
    marked.delete(input)
    input.removeAttribute('aria-invalid')
  }
  for (const text of input.parentNode.querySelectorAll(':scope > [data-invalid-text]')) {
    text.id ||= `semanticFormsInvalidText_${++count}`
    describe(input, text.id, invalid)
  }
}

// does the same for every field in a form, when an event may have changed which ones are invalid
const syncInvalidFields = ({ type, currentTarget: form }) => {
  const sync = () => { for (const input of form.querySelectorAll('.semanticform')) syncInvalid(input) }
  if (type === 'reset') setTimeout(sync) // the fields are only reset after the event
  else sync()
}

// the id of the message setInvalid shows for a field, and the message itself if there is one
const messageIds = new WeakMap()
const findMessage = input => {
  if (!input.id && !messageIds.has(input)) messageIds.set(input, `semanticFormsField${++count}`)
  const id = `${input.id || messageIds.get(input)}SemanticFormsInvalid`
  return { id, message: input.getRootNode().getElementById?.(id) || document.getElementById(id) }
}

// marks a field invalid with a message saying why, or replaces the message it has. the message goes after the field, or in the element given as options.messageIn
const setInvalid = (input, text, options = {}) => {
  let { id, message } = findMessage(input)
  if (!message) {
    message = document.createElement('p')
    message.id = id
    message.className = 'semanticFormsInvalidText'
    const parent = options.messageIn || input.parentNode
    parent.append(message)
  }
  message.textContent = text
  input.classList.add('invalid')
  syncInvalid(input)
  describe(input, id, true)
}

// undoes setInvalid. a field that does not pass the browser's own validation is still marked with aria-invalid
const clearInvalid = input => {
  const { id, message } = findMessage(input)
  message?.remove()
  input.classList.remove('invalid')
  syncInvalid(input)
  describe(input, id, false)
}

// keeps something up to date with a field's value
const follow = (input, update) => {
  update()
  input.addEventListener('input', update)
  input.form?.addEventListener('reset', () => setTimeout(update)) // the field is only reset after the event
}

// adds a help icon or a required asterisk to a label
const addBadge = (label, className, title, content) => {
  const badge = document.createElement('span')
  badge.className = className
  badge.title = title
  badge.innerHTML = content
  label.append(' ', badge)
}

// adds a button after a field's label
const addButton = (label, className, id) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.id = id
  label.after(button)
  return button
}

// enhances a field and what goes around it
//
// returns the field, which is a new element when a text input was turned into a textarea
const enhanceInput = input => {
  const { type } = input
  if (input.classList.contains('semanticform') || ['hidden', 'submit', 'reset', 'button'].includes(type)) return input

  const toggle = type === 'checkbox' || type === 'radio'
  const isSwitch = type === 'checkbox' && input.hasAttribute('switch')
  const dl = input.closest('dl')

  // nothing is added around a field that has no id, or that is in a customLayout element. a switch outside a <dl> is the same, and any other field outside one is left alone
  const alone = !input.id || input.closest('.customLayout') || (isSwitch && !dl)
  if (!alone && !dl) return input

  let label, dt, dd
  if (!alone) {
    dl.classList.add('floatLabelForm')

    // the label of a group of checkboxes or radios names the group's list with data-for
    const group = toggle && input.parentNode.nodeName !== 'DD' && input.parentNode.parentNode.id
    label = input.getRootNode().querySelector(`label[${group ? 'data-for' : 'for'}="${window.CSS.escape(group || input.id)}"]`)
    if (!label) {
      console.error(`semantic-forms: Found an input (${input.id}) without a properly associated label. Make sure there is a label for it and the label has a matching "for" attribute.`)
      return input
    }

    dt = label.closest('dt')
    dd = input.closest('dd')
    if (!dt || !dd) console.error(`semantic-forms: Found an input (${input.id}) that does not have a corresponding ${dt ? '<dd>' : '<dt>'} element.`)
    if (!dd) return input
  }

  // a text input that grows becomes a textarea, which takes over every attribute that is not only for inputs
  if (input.hasAttribute('data-auto-grow') && ['text', 'textarea'].includes(type)) {
    if (type === 'text') {
      const textarea = document.createElement('textarea')
      for (const { name, value } of input.attributes) if (!['type', 'value', 'size', 'list', 'pattern'].includes(name)) textarea.setAttribute(name, value)
      textarea.value = input.value
      input.replaceWith(textarea)
      input = textarea
    }

    // enter submits the form, and shift and enter adds a line
    input.addEventListener('keypress', event => {
      if (event.key !== 'Enter' || event.shiftKey) return
      event.preventDefault()
      if (!input.form) return
      openInvalidTab(input.form)
      input.form.requestSubmit()
    })
  }

  input.classList.add('semanticform')
  let output // shows a range's value

  if (alone) {
    if (type === 'range' && input.hasAttribute('data-display-value')) output = input.getRootNode().querySelector(`output[for="${window.CSS.escape(input.id)}"]`)
  } else {
    // wrap the <dt> and <dd> in a <div> if the author did not
    let div = dd.parentElement
    if (div.nodeName !== 'DIV') {
      const pair = dt ? [dt, dd] : [dd]
      div = document.createElement('div')
      pair[0].before(div)
      div.append(...pair)
      if (pair.every(({ style }) => style.display === 'none')) div.style.display = 'none'
    }

    // the column classes are written on the <dd>, but the <div> is what sits in the grid
    for (const name of [...dd.classList].filter(name => /^(colspan-(\d|full)|col-\d)$/.test(name))) {
      dd.classList.remove(name)
      div.classList.add(name)
    }

    const newLabel = document.createElement('label')
    if (!toggle || dd.firstChild.nodeName !== 'LABEL') {
      newLabel.append(...label.cloneNode(true).childNodes)
      const labels = toggle ? [label, newLabel] : [newLabel] // a group keeps its own label

      const help = (toggle ? label : input).getAttribute('title')
      if (help !== null && label.hasAttribute('data-show-help-icon') && !label.querySelector('span.help')) {
        for (const each of labels) addBadge(each, 'help', help, icons.help)

        // a screen reader reads the text out with the field, since it does not reach the icon's title
        const text = document.createElement('span')
        text.className = 'semanticFormsVisuallyHidden'
        text.id = `semanticFormsHelpText_${++count}`
        text.textContent = help
        dd.append(text)
        for (const field of toggle ? dd.querySelectorAll('input') : [input]) describe(field, text.id, true)
      }

      if ((toggle ? dd.querySelector(':required') : input.required) && !label.hasAttribute('data-no-asterisk') && !label.querySelector('span.required')) {
        for (const each of labels) addBadge(each, 'required', label.getAttribute('data-asterisk-text') || 'This field is required.', '*')
      }

      if (toggle && input.parentNode === dd) dd.classList.add(type === 'checkbox' ? 'singleCheckbox' : 'singleRadio')
      else newLabel.className = 'floatLabelFormAnimatedLabel'

      if (!toggle || input.parentNode === dd) {
        newLabel.htmlFor = input.id
        label.hidden = true
        input.after(newLabel)
      } else if (!dd.querySelector('label')) dd.append(newLabel)
    }

    if (!toggle) {
      if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', ' ') // the stylesheet knows a field is empty by its placeholder being shown

      // a field that cannot be edited or emptied gets no clear button. one that is locked later has its button hidden by the stylesheet
      if (input.nodeName !== 'SELECT' && type !== 'range' && type !== 'color' && !input.readOnly && !input.disabled) {
        const clearBtn = addButton(newLabel, 'clear', `semanticFormsClearButton_${input.id}`)
        clearBtn.title = input.getAttribute('data-clear-field-text') || 'Clear field'
        clearBtn.ariaLabel = clearBtn.title
        clearBtn.innerHTML = icons.clear
        clearBtn.tabIndex = -1 // the keyboard can empty the field itself
        clearBtn.setAttribute('data-semantic-forms-clear', '')

        // the values undo and redo put back, since the browser's own history does not include what the button does
        const restore = { undo: null, redo: null }
        clearBtn.addEventListener('click', () => {
          if (type !== 'file') restore.undo = input.value // (a script cannot put a file back)
          restore.redo = null
          input.value = ''
          input.focus()
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
        })
        input.addEventListener('keydown', event => {
          if (!event.ctrlKey && !event.metaKey) return
          const key = event.key.toLowerCase()
          const step = (key === 'y' && event.ctrlKey) || (key === 'z' && event.shiftKey) ? 'redo' : key === 'z' && 'undo'
          if (!step || restore[step] === null) return
          event.preventDefault()
          if (input.value === restore[step]) return
          restore[step === 'undo' ? 'redo' : 'undo'] = input.value
          input.value = restore[step]
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })

        if (type === 'file') follow(input, () => { clearBtn.style.display = input.files.length ? 'flex' : 'none' })
      }

      // browsers without field-sizing get a width close to that of the content
      if (input.hasAttribute('data-max-content') && !window.CSS.supports('field-sizing', 'content')) {
        input.style.maxWidth = '100%'
        follow(input, () => { input.style.width = `${(input.value || input.placeholder || '').length * 8 + 40}px` })
      }

      if (type === 'range' && (input.hasAttribute('data-display-value') || input.classList.contains('displayValue'))) {
        const separator = document.createElement('span')
        separator.className = 'separator'
        separator.textContent = ': '
        output = document.createElement('output')
        newLabel.append(separator, output)
      }

      if (type === 'password' && !input.hasAttribute('data-no-reveal')) {
        const showBtn = addButton(newLabel, 'show', `semanticFormsShowButton_${input.id}`)
        const update = () => {
          const action = input.type === 'password' ? 'show' : 'hide'
          const text = input.getAttribute(`data-${action}-password-text`) || (action === 'show' ? 'Show password' : 'Hide password')
          showBtn.title = text
          showBtn.ariaLabel = text
          showBtn.innerHTML = icons[action]
        }
        update()
        showBtn.addEventListener('click', event => {
          input.type = input.type === 'password' ? 'text' : 'password'
          update()
          if (event.detail) input.focus() // it is 0 for a key press, which leaves the focus on the button
        })
      }
    }
  }

  if (output) follow(input, () => { output.textContent = (input.getAttribute('data-display-format') || '{value}').replaceAll('{value}', input.value) })

  // the stylesheet draws a switch in browsers that do not have them natively. the role and the dragging are added here
  if (isSwitch && !('switch' in input)) {
    input.setAttribute('role', 'switch')
    input.addEventListener('pointerdown', event => {
      if (event.button !== 0 || input.matches(':disabled')) return
      input.setPointerCapture(event.pointerId)
      const wasChecked = input.checked
      const direction = window.getComputedStyle(input).direction === 'rtl' ? -1 : 1
      const travel = input.clientWidth / 2 // how far the thumb moves between off and on
      const listeners = new window.AbortController()
      let dragging = false

      input.addEventListener('pointermove', ({ clientX }) => {
        const distance = (clientX - event.clientX) * direction
        dragging ||= Math.abs(distance) > 5 // any less is a click
        if (dragging) input.checked = (wasChecked ? 1 : 0) + distance / travel > 0.5
      }, { signal: listeners.signal })

      const drop = () => {
        listeners.abort()
        if (!dragging) return

        // a mouse drag ends with a click, which would put the switch back. a touch drag does not
        const ignore = click => click.preventDefault()
        input.addEventListener('click', ignore, true)
        setTimeout(() => input.removeEventListener('click', ignore, true))

        if (input.checked === wasChecked) return
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
      }
      for (const name of ['pointerup', 'pointercancel']) input.addEventListener(name, drop, { signal: listeners.signal })
    })
  }

  if (input.nodeName === 'TEXTAREA') {
    const autosize = !input.hasAttribute('data-disable-autosize')
    if (autosize) {
      Object.assign(input.style, { resize: 'none', minHeight: '0', maxHeight: 'none', height: 'auto' })
      if (input.hasAttribute('data-max-rows') && !(input.getAttribute('data-max-rows') >= 1)) console.warn(`semantic-forms: An invalid value was passed to the "data-max-rows" attribute. This value will be ignored.\n\nProvided value: ${input.getAttribute('data-max-rows')}`, input)
    }

    const fit = () => {
      if (!input.getClientRects().length) return // one that is not on screen, such as in a closed tab, is sized once it is

      if (autosize) {
        const maxRows = input.getAttribute('data-max-rows') >= 1 ? Number(input.getAttribute('data-max-rows')) : Infinity
        const minRows = Math.min(input.hasAttribute('data-auto-grow') ? 1 : 5, maxRows)
        const { cssText } = input.style

        // the text is measured at the fewest rows, with no scrollbar to narrow it. the margin makes up for the lost height, so that the page does not scroll
        input.style.setProperty('margin-bottom', `${input.offsetHeight}px`, 'important')
        input.style.setProperty('overflow', 'clip', 'important')
        input.style.setProperty('padding-bottom', '0', 'important') // only some browsers count it in the scroll height
        input.rows = minRows
        const style = window.getComputedStyle(input)
        const padding = parseFloat(style.paddingTop)
        const rowHeight = parseFloat(style.lineHeight) || (input.clientHeight - padding) / minRows // the line height can be "normal"
        input.rows = Math.min(Math.round((input.scrollHeight - padding) / rowHeight), maxRows)
        input.style.cssText = cssText
      }

      // keep the clear button off the scrollbar
      const clearBtn = input.parentElement.querySelector('button.clear')
      if (clearBtn) clearBtn.style.marginRight = input.clientHeight < input.scrollHeight ? '15px' : ''
    }
    follow(input, fit)

    // the text wraps differently at another width. an autosized field changes its own height, which is not a reason to size it again
    let width = null
    new window.ResizeObserver(([{ contentRect }]) => {
      if (autosize && contentRect.width === width) return
      width = contentRect.width
      fit()
    }).observe(input)
  }

  syncInvalid(input)
  return input
}

module.exports = { enhanceInput, syncInvalidFields, setInvalid, clearInvalid }
