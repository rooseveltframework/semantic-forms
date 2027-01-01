// keep the forms from being sent anywhere
for (const form of document.querySelectorAll('form')) form.addEventListener('submit', event => event.preventDefault())

// green button easter egg
for (const button of document.querySelectorAll('input[type="image"]')) {
  button.addEventListener('click', event => {
    event.preventDefault()
    window.alert('GREEN!!!')
  })
}

// the full demo has each widget twice, once enhanced and once with the lowFlow class. this toggle picks which ones are on screen
const flowToggle = document.querySelector('#low_flow_view')
if (flowToggle) {
  const showLowFlow = () => {
    document.body.classList.toggle('lowFlowView', flowToggle.checked)

    // the two copies of a section have different ids. without javascript, the contents link to the lowFlow ones
    for (const link of document.querySelectorAll('[data-section]')) link.href = `#${flowToggle.checked ? 'low-flow-' : ''}${link.dataset.section}`
  }

  flowToggle.addEventListener('change', showLowFlow)
  showLowFlow()
}
