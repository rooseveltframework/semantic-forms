let groupCount = 0

// opens the closed tabs a field is in, since a field in a closed tab cannot be focused
const openTabs = field => {
  const closed = '.semanticFormsTabsActive > [role=tabpanel][hidden]'
  for (let panel = field.closest(closed); panel; panel = panel.parentElement.closest(closed)) {
    panel.parentElement.querySelector(`:scope > [role=tablist] > [aria-controls="${window.CSS.escape(panel.id)}"]`).click()
  }
}

// opens the tab holding the first invalid field of a form that is about to be submitted, so that the browser can point it out
const openInvalidTab = form => {
  const field = !form.noValidate && form.querySelector(':invalid:not(fieldset)')
  if (field) openTabs(field)
}

// does so when a submit button is clicked
const onClick = ({ target, currentTarget: form }) => {
  const button = target.closest('button, input')
  if (['submit', 'image'].includes(button?.type) && !button.formNoValidate) openInvalidTab(form)
}

// turns each group of fieldsets in a form into a set of tabs
//
// a group is an element with the `tabs` class holding a `<fieldset>` for each tab, which its `<legend>` names. the first tab opens, or the one with `data-selected`. the `vertical` class puts the tabs in a column beside the panels
const enhanceTabs = form => {
  for (const group of form.querySelectorAll('.tabs:not(.semanticFormsTabsActive)')) {
    const panels = [...group.querySelectorAll(':scope > fieldset')]
    if (panels.length === 0) console.error('semantic-forms: Found a .tabs element with no <fieldset> children. Each tab needs to be a <fieldset> with a <legend> naming it.', group)
    if (panels.length < 2) continue

    group.classList.add('semanticFormsTabsActive')
    const groupId = ++groupCount
    const vertical = group.classList.contains('vertical')
    const tabList = document.createElement('div')
    tabList.className = 'tabList'
    tabList.setAttribute('role', 'tablist')
    tabList.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal')

    const tabs = panels.map((panel, index) => {
      const tab = document.createElement('button')
      tab.type = 'button'
      tab.id = `semanticFormsTab_${groupId}_${index}`
      tab.setAttribute('role', 'tab')

      // the tab names the panel in place of the legend
      const legend = panel.querySelector(':scope > legend')
      tab.textContent = legend ? legend.textContent : `Tab ${index + 1}`
      if (legend) legend.hidden = true

      panel.id ||= `semanticFormsTabPanel_${groupId}_${index}`
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-labelledby', tab.id)
      tab.setAttribute('aria-controls', panel.id)
      tab.addEventListener('click', () => selectTab(index))
      return tab
    })

    const selectTab = selected => {
      for (const [index, tab] of tabs.entries()) {
        panels[index].hidden = index !== selected
        tab.setAttribute('aria-selected', index === selected)
        tab.tabIndex = index === selected ? 0 : -1 // the arrow keys reach the others
      }
    }

    tabList.addEventListener('keydown', event => {
      const current = tabs.indexOf(event.target)
      const next = {
        [vertical ? 'ArrowDown' : 'ArrowRight']: (current + 1) % tabs.length,
        [vertical ? 'ArrowUp' : 'ArrowLeft']: (current - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      }[event.key]
      if (current === -1 || next === undefined) return

      event.preventDefault()
      selectTab(next)
      tabs[next].focus()
    })

    const marked = panels.filter(panel => panel.hasAttribute('data-selected'))
    if (marked.length > 1) console.error('semantic-forms: Found more than one <fieldset> with a "data-selected" attribute in a tab group. Only the first one will be selected.', group)

    group.prepend(tabList)
    tabList.append(...tabs)
    selectTab(Math.max(0, panels.indexOf(marked[0])))
    form.addEventListener('click', onClick, true)
  }
}

module.exports = { enhanceTabs, openTabs, openInvalidTab }
