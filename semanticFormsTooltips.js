// shows an element's title as a styled tooltip instead of the browser's own: one popover placed with css anchor positioning (see semanticFormsTooltips.scss). browsers without popovers or anchor positioning keep the browser's own title tooltips
//
// it works with or without the rest of semantic-forms, and in either order alongside it, because it does no work at load time. turning it on only adds a few listeners to the document; an element's title is read when the element is hovered or focused, and only that one element is touched, for only as long as it is hovered or focused:
//
// - on show, its title goes into the tooltip and comes off the element, so the browser's own tooltip never appears
// - when the pointer leaves it, or focus does with the pointer elsewhere, its title goes back. a title set while it was off wins over the one that was taken off
//
// so whatever sets titles, and whenever, the tooltip shows the title as it stands when someone hovers or focuses the element, and the title is in the markup for screen readers the rest of the time
//
// a tooltip shows on hover or keyboard focus and hides on pointer leave, click, or escape. on a touchscreen, a tap toggles it. the tooltip never catches the pointer (see semanticFormsTooltips.scss): moving the pointer from an element onto its tooltip is leaving the element, so the tooltip hides

const PLACEMENTS = ['top', 'bottom', 'left', 'right']
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
const ID = 'semanticFormsTooltip'

// one set of listeners and one tooltip per page, even when a page ends up with two copies of this module, as when an app's bundle includes it and a script tag loads it too. the first copy to run keeps the state here, and every copy turns it on through that
const STATE = Symbol.for('semanticFormsTooltips')

// what a tooltip can't be shown for
const SKIP = 'iframe, [data-no-tooltip]'

const createTooltips = () => {
  const supported = 'popover' in window.HTMLElement.prototype && !!window.CSS?.supports?.('anchor-name: --semanticFormsTooltip') && window.CSS.supports('position-area: top') && window.CSS.supports('position-try-fallbacks: flip-block')
  const measured = !window.CSS?.supports?.('container-type: anchored') // whether which side it was flipped to has to be measured, since css can't tell. see semanticFormsTooltips.scss

  const scopes = new Set() // the document, or the containers the tooltips were limited to
  let listening = false
  let tooltip = null // the one tooltip element, made the first time a tooltip shows
  let shownFor = null // the element the tooltip is currently shown for
  let shownBy = null // what showed it: 'pointer', 'focus', or 'touch'
  let pointerOn = null // the element with a tooltip that the mouse is over
  let clickedOn = null // an element that was clicked or escaped, whose tooltip stays hidden until the pointer leaves it

  // the element whose title is off while it is hovered or focused: its title, whether the aria-label it has was put there in its place, and what watches for its title being set again
  let held = null

  const inScope = element => scopes.has(document) || [...scopes].some(scope => scope.contains(element))

  // the element a tooltip would show for: the closest one with a title, or whose title is off while it is hovered. an empty title means no tooltip, as it means no title tooltip to the browser, even when an outer element has one
  const tooltipTarget = node => {
    for (let element = node?.nodeType === 1 ? node : node?.parentElement; element && element !== document.body; element = element.parentElement) {
      if (element === held?.element) return element
      if (!element.hasAttribute('title')) continue
      if (!element.getAttribute('title').trim() || element.closest(SKIP) || !inScope(element)) return null
      return element
    }
    return null
  }

  // whether a screen reader has a name for an element without its title. one that has none gets the title as an aria-label while the title is off
  const hasOwnName = element => {
    if (element.getAttribute('aria-label')?.trim() || element.hasAttribute('aria-labelledby') || element.labels?.length) return true
    if (element.alt?.trim?.()) return true
    if (element.matches('input, select, textarea')) return element.matches('input:is([type="button"], [type="submit"], [type="reset"])') && !!element.value.trim()
    return !!element.textContent.trim() || !!element.querySelector('img[alt]:not([alt=""]), [aria-label]:not([aria-label=""])')
  }

  // takes an element's title off, so the browser doesn't show it as a tooltip too
  const hold = element => {
    if (held?.element === element) return
    release()
    const title = element.getAttribute('title')
    held = { element, title, label: null }
    element.removeAttribute('title')
    if (!hasOwnName(element)) {
      held.label = title
      element.setAttribute('aria-label', title)
    }

    // a script can set the title again while it's off, as semantic-forms' password toggle does on every click. the new one is kept to put back, taken off again, and shown if the tooltip is showing
    held.watcher = new window.MutationObserver(() => {
      if (!element.hasAttribute('title')) return
      const title = element.getAttribute('title')
      held.title = title
      element.removeAttribute('title')
      if (held.label !== null && element.getAttribute('aria-label') === held.label) {
        held.label = title
        element.setAttribute('aria-label', title)
      }
      if (element === shownFor) {
        if (title.trim()) tooltip.querySelector('.semanticFormsTooltipText').textContent = title
        else hide()
      }
    })
    held.watcher.observe(element, { attributes: true, attributeFilter: ['title'] })
  }

  // puts the title back, unless the element has a new one by then, and takes away the aria-label that stood in for it
  const release = () => {
    if (!held) return
    const { element, title, label, watcher } = held
    held = null
    watcher.disconnect()
    if (!element.hasAttribute('title')) element.setAttribute('title', title)
    if (label !== null && element.getAttribute('aria-label') === label) element.removeAttribute('aria-label')
  }

  const tooltipElement = () => {
    if (tooltip?.isConnected) return tooltip
    tooltip = document.createElement('div')
    tooltip.id = ID
    tooltip.popover = 'manual' // so showing it closes nothing else
    tooltip.setAttribute('role', 'tooltip')
    tooltip.innerHTML = '<div class="semanticFormsTooltipFrame"><div class="semanticFormsTooltipBox"><span class="semanticFormsTooltipText"></span></div></div>' // the frame fills the gap between the tooltip and its element, which the arrow points across
    document.body.appendChild(tooltip)
    return tooltip
  }

  // adds or removes just the tooltip's id, leaving any others alone: semantic-forms adds and removes its own validation messages' ids on the same attribute, and may do so while the tooltip shows
  const describe = (element, add) => {
    const ids = (element.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== ID)
    if (add) ids.push(ID)
    if (ids.length) element.setAttribute('aria-describedby', ids.join(' '))
    else element.removeAttribute('aria-describedby')
  }

  const show = (element, by) => {
    if (element === shownFor) return
    hide()
    hold(element)

    // text that is cut short by css only needs a tooltip if it was cut short this time. its title stays off all the same, so the browser doesn't show it either
    if (element.hasAttribute('data-tooltip-if-truncated') && element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight) return

    shownBy = by
    const box = tooltipElement()
    box.querySelector('.semanticFormsTooltipText').textContent = held.title
    const placement = element.getAttribute('data-tooltip-placement')
    box.dataset.placement = PLACEMENTS.includes(placement) ? placement : 'top'
    box.dataset.side = box.dataset.placement

    // it fades in and out with css. see semanticFormsTooltips.scss
    if (box.matches(':popover-open')) box.hidePopover() // still fading out from another element, so reopen it anchored to this one
    box.showPopover({ source: element })
    shownFor = element

    // an element given its title as its name doesn't need it again as its description
    if (held.label === null) describe(element, true)
    side()
  }

  // hides the tooltip, and puts the title back unless the pointer is still on the element, where the browser would then show it. that waits for the pointer to leave
  const hide = () => {
    if (shownFor) {
      describe(shownFor, false)
      shownFor = null
      shownBy = null
      if (tooltip?.matches(':popover-open')) tooltip.hidePopover()
    }
    if (held && held.element !== pointerOn) release()
  }

  // which side of its element the tooltip ended up on, possibly flipped for lack of room, so the arrow and gap go on that side. measured before painting and whenever scrolling or resizing could flip it, in browsers where css can't tell
  const side = () => {
    if (!shownFor || !measured) return
    const placement = tooltip.dataset.placement
    const box = tooltip.querySelector('.semanticFormsTooltipBox').getBoundingClientRect()
    const element = shownFor.getBoundingClientRect()
    const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    const flipped = {
      top: centre.y > element.bottom,
      bottom: centre.y < element.top,
      left: centre.x > element.right,
      right: centre.x < element.left
    }[placement]
    const wanted = flipped ? OPPOSITE[placement] : placement
    if (tooltip.dataset.side !== wanted) tooltip.dataset.side = wanted
  }

  const listen = () => {
    // touches are handled on pointerdown below
    document.addEventListener('pointerover', event => {
      if (event.pointerType === 'touch') return
      const element = tooltipTarget(event.target)
      pointerOn = element

      // a tooltip shown by keyboard focus stays while the pointer goes over other things
      if (!element) return shownBy === 'focus' ? undefined : hide()
      if (element !== clickedOn) show(element, 'pointer')
    })
    document.addEventListener('pointerout', event => {
      if (event.pointerType === 'touch') return
      // the tooltip goes as soon as the pointer is off its element. the tooltip itself never catches the pointer, so moving onto it is leaving the element too
      const element = tooltipTarget(event.target)
      if (!element || element.contains(event.relatedTarget)) return
      if (element === pointerOn) pointerOn = null
      if (element === clickedOn) clickedOn = null
      if (element === shownFor) hide()
      else if (element === held?.element && element !== shownFor) release()
    })
    document.addEventListener('focusin', event => {
      const element = tooltipTarget(event.target)
      if (element?.matches(':focus-visible')) show(element, 'focus')
    })
    document.addEventListener('focusout', event => { if (shownFor?.contains(event.target)) hide() })
    document.addEventListener('pointerdown', event => {
      const element = tooltipTarget(event.target)
      if (event.pointerType === 'touch') {
        const showing = element && element === shownFor
        hide()
        if (element && !showing) show(element, 'touch')
        return
      }

      // a click hides the tooltip while the pointer is still on the element, so its title stays off until the pointer leaves
      pointerOn = element
      clickedOn = element
      hide()
      if (element) hold(element)
    }, true)
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !shownFor) return
      if (shownFor === pointerOn) clickedOn = shownFor
      hide()
    })

    // the browser can take a frame or two to flip the tooltip after scrolling, so measure on the next two frames and again once scrolling stops
    if (!measured) return
    const remeasure = () => window.requestAnimationFrame(() => { side(); window.requestAnimationFrame(side) })
    window.addEventListener('scroll', remeasure, { capture: true, passive: true })
    window.addEventListener('scrollend', side, { capture: true, passive: true })
    window.addEventListener('resize', remeasure, { passive: true })
  }

  return {
    supported,
    enable (root) {
      if (!supported) return
      scopes.add(root)
      if (listening) return
      listening = true
      listen()
    }
  }
}

// turns the tooltips on for every element with a title on the page, or with options.root, only for those inside that element. calling it again adds another root, or does nothing
const semanticFormsTooltips = (options = {}) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  window[STATE] ||= createTooltips()
  window[STATE].enable(options.root || document)
}

module.exports = semanticFormsTooltips
