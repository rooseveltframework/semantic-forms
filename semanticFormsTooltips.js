// shows an element's title as a styled tooltip in place of the browser's own: one popover, placed with css anchor positioning. browsers without those keep their own tooltips
//
// a tooltip shows on hover or keyboard focus, and hides on pointer leave, click, or escape. on a touchscreen, a tap toggles it
//
// an element's title is only taken off while it is hovered or focused, so that the browser does not show it too. the rest of the time it is in the markup, for screen readers and for scripts that change it

const checkAttributes = require('./lib/checkAttributes.js')
const describe = require('./lib/describe.js')

const id = 'semanticFormsTooltip'
const placements = ['top', 'bottom', 'left', 'right']
const attributes = ['data-no-tooltip', 'data-tooltip-if-truncated', 'data-tooltip-placement']

// the options, which apply to every tooltip on the page
const roots = new Set() // the elements the tooltips are limited to, or the document
let delay = 0 // how many milliseconds an element has to be hovered or focused before its tooltip shows
let skip = null // a selector for elements that keep the browser's own tooltip, as data-no-tooltip does

let listening = false
let measured = false // whether the side the tooltip is on has to be measured, in browsers where css cannot tell

let tooltip = null // the one tooltip element, made the first time a tooltip shows
let shownFor = null // the element whose tooltip is showing
let shownBy = null // what showed it: 'pointer', 'focus', or 'touch'
let waitingFor = null // the element whose tooltip shows once the delay is up
let timer = null
let pointerOn = null // the element with a tooltip that the mouse is over
let clickedOn = null // an element that was clicked or escaped, whose tooltip stays hidden until the pointer leaves it
let held = null // the element whose title is off, its title, the aria-label standing in for the title if there is one, and what watches the element

// the element an event's tooltip is for: the closest one with a title, or whose title is off. an empty title means no tooltip
const findTarget = ({ target }) => {
  const element = target.closest?.('[title]:not(html, body)')
  if (held?.element.contains(target) && !held.element.contains(element)) return held.element
  if (!element?.getAttribute('title').trim() || element.closest('iframe, [data-no-tooltip]') || (skip && element.closest(skip))) return null
  return [...roots].some(root => root.contains(element)) ? element : null
}

// takes an element's title off
const hold = element => {
  if (held?.element === element) return
  release()

  // an element that screen readers have no other name for is given its title as an aria-label meanwhile
  const named = element.getAttribute('aria-label')?.trim() || element.hasAttribute('aria-labelledby') || element.labels?.length || element.alt?.trim?.() || (element.matches('input, select, textarea')
    ? element.matches('[type=button], [type=submit], [type=reset]') && element.value.trim()
    : element.textContent.trim() || element.querySelector('img[alt]:not([alt=""]), [aria-label]:not([aria-label=""])'))

  // a script can set the title again meanwhile, as the show password button does, or remove the element
  const update = () => {
    if (!element.isConnected) return hide()
    if (!element.hasAttribute('title')) return
    held.title = element.getAttribute('title')
    element.removeAttribute('title')
    if (!named && (held.label === undefined || held.label === element.getAttribute('aria-label'))) {
      held.label = held.title
      element.setAttribute('aria-label', held.label)
    }
    if (!held.title.trim()) hide()
    else if (element === shownFor) tooltip.querySelector('.semanticFormsTooltipText').textContent = held.title
  }
  held = { element, watcher: new window.MutationObserver(update) }
  update()
  held.watcher.observe(element, { attributeFilter: ['title'] })
  held.watcher.observe(document.body, { childList: true, subtree: true })
}

// puts the title back, unless the element has a new one, and takes away the aria-label that stood in for it
const release = () => {
  if (!held) return
  const { element, title, label, watcher } = held
  held = null
  watcher.disconnect()
  if (!element.hasAttribute('title')) element.setAttribute('title', title)
  if (element.getAttribute('aria-label') === label) element.removeAttribute('aria-label')
}

// shows an element's tooltip, after the delay if there is one. a tap shows it right away
const show = (element, by) => {
  if (element === shownFor || element === waitingFor) return
  hide()
  hold(element)
  checkAttributes(element, attributes)
  if (!held.title.trim() || (element.hasAttribute('data-tooltip-if-truncated') && element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight)) return

  shownBy = by
  if (!delay || by === 'touch') return open(element)
  waitingFor = element
  timer = setTimeout(() => {
    waitingFor = null
    open(element)
  }, delay)
}

const open = element => {
  if (!tooltip?.isConnected) {
    tooltip = document.createElement('div')
    tooltip.id = id
    tooltip.popover = 'manual' // so that showing it closes nothing else
    tooltip.setAttribute('role', 'tooltip')
    tooltip.innerHTML = '<div class="semanticFormsTooltipFrame"><div class="semanticFormsTooltipBox"><span class="semanticFormsTooltipText"></span></div></div>' // the frame fills the gap that the arrow points across
    document.body.append(tooltip)
  }
  tooltip.querySelector('.semanticFormsTooltipText').textContent = held.title

  let placement = element.getAttribute('data-tooltip-placement') || 'top'
  if (!placements.includes(placement)) {
    console.error(`semantic-forms: Received an unrecognized tooltip placement, "${placement}". It should be one of: ${placements.join(', ')}. Defaulting to "top".`, element)
    placement = 'top'
  }
  tooltip.dataset.placement = placement
  tooltip.dataset.side = placement

  tooltip.showPopover({ source: element })
  shownFor = element
  if (held.label === undefined) describe(element, id, true) // an element named by its title does not need it as a description too
  place()
}

// hides the tooltip. the title goes back too, unless the pointer is still on the element, where the browser would then show it
const hide = () => {
  clearTimeout(timer)
  waitingFor = null
  shownBy = null
  if (shownFor) {
    describe(shownFor, id, false)
    shownFor = null
    if (tooltip.matches(':popover-open')) tooltip.hidePopover()
  }
  if (held && held.element !== pointerOn) release()
}

// measures where the middle of the element is from the corner of the tooltip's box, for the arrow to point at. near the edge of the window, that is not the middle of the box
const place = () => {
  if (!shownFor) return
  const box = tooltip.querySelector('.semanticFormsTooltipBox').getBoundingClientRect()
  const element = shownFor.getBoundingClientRect()
  const x = element.left + element.width / 2 - box.left
  const y = element.top + element.height / 2 - box.top
  tooltip.style.setProperty('--semanticFormsTooltipArrowX', `${x}px`)
  tooltip.style.setProperty('--semanticFormsTooltipArrowY', `${y}px`)

  // a tooltip is flipped to the other side when there is no room for it
  if (!measured) return
  if (['top', 'bottom'].includes(tooltip.dataset.placement)) tooltip.dataset.side = y > box.height / 2 ? 'top' : 'bottom'
  else tooltip.dataset.side = x > box.width / 2 ? 'left' : 'right'
}

const enable = (root, options) => {
  if (!('popover' in window.HTMLElement.prototype) || !['anchor-name: --anchor', 'position-area: top', 'position-try-fallbacks: flip-block'].every(feature => window.CSS.supports(feature))) return
  roots.add(root)
  if (options.delay !== undefined) delay = Math.max(0, Number(options.delay) || 0)
  if (options.skip !== undefined) skip = options.skip
  if (listening) return
  listening = true
  measured = !window.CSS.supports('container-type: anchored')

  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return
    pointerOn = findTarget(event)
    if (pointerOn && pointerOn !== clickedOn) show(pointerOn, 'pointer')
    else if (!pointerOn && shownBy !== 'focus') hide() // a tooltip shown by focus stays while the pointer goes over other things
  })
  document.addEventListener('pointerout', event => {
    if (event.pointerType === 'touch') return
    const element = findTarget(event)
    if (!element || element.contains(event.relatedTarget)) return
    if (element === pointerOn) pointerOn = null
    if (element === clickedOn) clickedOn = null
    if (element === shownFor || element === waitingFor) hide()
    else if (element === held?.element) release()
  })
  document.addEventListener('focusin', event => {
    const element = findTarget(event)
    if (element?.matches(':focus-visible')) show(element, 'focus')
  })
  document.addEventListener('focusout', ({ target }) => { if (shownFor?.contains(target) || waitingFor?.contains(target)) hide() })
  document.addEventListener('pointerdown', event => {
    const element = findTarget(event)
    if (event.pointerType === 'touch') {
      const showing = element === shownFor
      hide()
      if (element && !showing) show(element, 'touch')
      return
    }

    // the pointer is still on a clicked element, so its title stays off until the pointer leaves
    pointerOn = element
    clickedOn = element
    hide()
    if (element) hold(element)
  }, true)
  document.addEventListener('keydown', event => {
    const showing = shownFor || waitingFor
    if (event.key !== 'Escape' || !showing) return
    if (showing === pointerOn) clickedOn = showing
    hide()
  })

  // the browser can take two frames to move the tooltip after scrolling or resizing
  const remeasure = () => window.requestAnimationFrame(() => { place(); window.requestAnimationFrame(place) })
  if (measured) window.addEventListener('scroll', remeasure, true)
  window.addEventListener('scrollend', place, true)
  window.addEventListener('resize', remeasure)
}

// turns the tooltips on for every element with a title on the page, or in the element given as options.root. calling it again adds another root, or changes the options
const semanticFormsTooltips = (options = {}) => {
  if (typeof document === 'undefined') return
  const names = ['root', 'delay', 'skip']
  for (const name of Object.keys(options)) if (!names.includes(name)) console.warn(`semantic-forms: Found an unknown tooltip option, "${name}". It should be one of: ${names.join(', ')}.`)

  // a page can load two copies of this module, such as from an app's bundle and a script tag. each of them turns on the first one's tooltips
  const shared = Symbol.for('semanticFormsTooltips')
  window[shared] ||= { enable }
  window[shared].enable(options.root || document, options)
}

module.exports = semanticFormsTooltips
