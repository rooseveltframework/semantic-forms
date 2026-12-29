const { test, expect } = require('@playwright/test')
const path = require('path')
const fs = require('fs')

// drags a switch horizontally by the given number of pixels, starting from its center
const dragSwitch = async (page, locator, distance) => {
  // mouse coordinates are relative to the viewport, and the demo page is far taller than one
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  const y = box.y + box.height / 2
  const x = box.x + box.width / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance, y, { steps: 5 })
  await page.mouse.up()
}

// measures the gap between the right edge of an input and where its label's text starts, which is negative when the label is printed over the top of the control
const labelGap = (page, selector) => page.evaluate(target => {
  const input = document.querySelector(target)
  // an enhanced form adds its own label next to the input and hides the original one in the dt, so whichever label is actually being rendered is the one to measure
  const label = [...input.closest('div').querySelectorAll('label')]
    .find(candidate => candidate.getBoundingClientRect().width > 0)
  const text = document.createRange()
  text.selectNodeContents(label)
  return Math.round(text.getBoundingClientRect().x - input.getBoundingClientRect().right)
}, selector)

// how far the label's text sits from the middle of its field
//
// the stylesheet centers the label's box on the field and then shifts it by the ink offset, which is how far this font's letters sit from the middle of their own box. adding that offset back therefore lands on the middle of the field exactly. reading the drawn pixels instead would be measuring the platform's font smoothing as much as the position
const labelCenterOffset = (page, selector) => page.locator(selector).evaluate(input => {
  const label = input.parentNode.querySelector('label')
  const field = input.getBoundingClientRect()
  const box = label.getBoundingClientRect()
  const inkOffset = parseFloat(window.getComputedStyle(input.closest('dl')).getPropertyValue('--semanticFormsTextInkOffset')) || 0
  return (box.top + box.bottom) / 2 + inkOffset - (field.top + field.bottom) / 2
})

// focuses a field and measures how many pixels thick its focus highlight renders at the left and right edges, by reading a one pixel tall slice across the middle of the control
const focusRingEdges = async (page, selector) => {
  const field = page.locator(selector)
  await field.scrollIntoViewIfNeeded()
  await field.focus()
  const box = await field.boundingBox()
  const margin = 4
  const slice = await page.screenshot({
    clip: { x: Math.round(box.x) - margin, y: box.y + box.height / 2, width: Math.round(box.width) + margin * 2, height: 1 }
  })
  return page.evaluate(async data => {
    const image = new window.Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = 1
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, 1).data
    // the focus color is #8c8c8c in the light theme the tests run in: the lightest gray that still clears 3:1 against a white field
    const isRing = i => [0, 1, 2].every(channel => Math.abs(pixels[i * 4 + channel] - 140) < 14)

    let index = 0
    let left = 0
    while (index < image.width && !isRing(index)) index++
    while (index < image.width && isRing(index)) { left++; index++ }

    let backIndex = image.width - 1
    let right = 0
    while (backIndex >= 0 && !isRing(backIndex)) backIndex--
    while (backIndex >= 0 && isRing(backIndex)) { right++; backIndex-- }

    return { left, right }
  }, slice.toString('base64'))
}

// the color a switch shows when it is on, which follows the operating system's accent color where the browser knows that keyword, so it cannot be written down here as a literal
const switchOnColor = page => page.locator('#switch').evaluate(el => {
  const probe = document.createElement('span')
  probe.style.color = window.getComputedStyle(el).getPropertyValue('--semanticFormsSwitchOnColor')
  el.closest('form').append(probe)
  const color = window.getComputedStyle(probe).color
  probe.remove()
  return color
})

// the demo shows the javascript enhanced widgets by default; this switches it over to the lowFlow copies, which is what a visitor without javascript sees
const showLowFlowView = async page => {
  const toggle = page.locator('#low_flow_view')
  await toggle.scrollIntoViewIfNeeded()
  await toggle.check()
  await expect(page.locator('#low_flow')).toBeVisible()
}

// appends markup to the page, which the mutation observer then enhances
const addForm = (page, markup) => page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), markup)

// collects console output of the given type from the moment it is called
const watchConsole = (page, type) => {
  const messages = []
  page.on('console', message => {
    if (message.type() === type) messages.push(message.text())
  })
  return messages
}

// records the input and change events an element emits, and returns a reader for them
const trackToggleEvents = async (page, selector) => {
  await page.evaluate(target => {
    window.semanticFormsToggleEvents = []
    const element = document.querySelector(target)
    for (const name of ['input', 'change']) {
      element.addEventListener(name, () => window.semanticFormsToggleEvents.push(name))
    }
  }, selector)
  return () => page.evaluate(() => window.semanticFormsToggleEvents)
}

test.describe('semantic forms', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/fullDemo.html')

    // uncomment this to reveal client-side console messages
    // page.on('console', msg => console.log(msg.text()))
  })

  test.afterEach(async ({ page }) => {
    // `npm run coverage` builds the library with istanbul counters, so their presence in the page is what says whether there is coverage to collect from this run
    const coverage = await page.evaluate(() => window.__coverage__)
    if (coverage) {
      const outputDir = path.join(process.cwd(), '.nyc_output')
      fs.mkdirSync(outputDir, { recursive: true })
      fs.writeFileSync(path.join(outputDir, `coverage-${test.info().testId}.json`), JSON.stringify(coverage))
    }

    await page.close()
  })

  test('should progressively enhance semantic forms', async ({ page }) => {
    for (const form of await page.locator('form').all()) {
      await expect(form).toContainClass('semanticForms')
      await expect(form).toContainClass('semanticFormsActive')
    }
  })

  test.describe('content-visibility', () => {
    // a form under an off screen element styled content-visibility: auto is one the browser is skipping rendering for. measuring its font's ink offset reads its computed style, which would make the browser render it on the spot and throw away what content-visibility saved, so it is measured once it comes near the screen instead
    test('should wait to measure a form the browser is skipping rendering for until it is about to be seen', async ({ page }) => {
      await page.evaluate(() => {
        const section = document.createElement('section')
        section.style.cssText = 'content-visibility: auto; contain-intrinsic-size: auto 500px; margin-top: 20000px'
        section.innerHTML = '<form class="semanticForms" id="skippedForm"><dl><dt><label for="skippedInput">Skipped</label></dt><dd><input type="text" id="skippedInput"></dd></dl></form>'
        document.body.append(section)
      })
      const form = page.locator('#skippedForm')
      await expect(form).toContainClass('semanticFormsActive') // enhanced as it was added
      const inkOffset = () => form.evaluate(element => element.style.getPropertyValue('--semanticFormsTextInkOffset'))

      expect(await inkOffset()).toBe('')
      expect(await form.evaluate(element => element.checkVisibility({ contentVisibilityAuto: true }))).toBe(false) // and still skipped

      await form.scrollIntoViewIfNeeded()
      await expect.poll(inkOffset).toMatch(/^-?[\d.]+px$/)
    })

    test('should measure a form on screen once the page has been laid out', async ({ page }) => {
      const form = page.locator('form.semanticForms').first()
      await expect.poll(() => form.evaluate(element => element.style.getPropertyValue('--semanticFormsTextInkOffset'))).toMatch(/^-?[\d.]+px$/)
    })
  })

  test.describe('labels', () => {
    test('should apply float labels to forms', async ({ page }) => {
      // class should be applied
      await expect(page.locator('#high_flow').locator('dl').nth(0)).toContainClass('floatLabelForm')

      // <dt> labels should not be visible
      for (const dt of await page.locator('#high_flow').locator('dl').nth(0).locator('dt').all()) {
        await expect(dt).not.toBeVisible()
      }

      // a float label should be added to the <dd>
      for (const dd of await page.locator('#high_flow').locator('dl').nth(0).locator('dd').all()) {
        await expect(dd.locator('label.floatLabelFormAnimatedLabel')).toBeVisible()
      }

      // focusing the element should float the label above the input
      await expect(page.locator('dd label[for="name"]')).toHaveCSS('transform', 'none')
      await page.locator('[name="name"]').focus()
      // the label floats with "translateY(-150%) scale(0.7)", which playwright reads back as a matrix. the translation is a percentage of the label's own height and so differs per field and per font, but the scale is always 0.7 and the shift is always upward
      const floatMatrix = async () => ((await page.locator('dd label[for="name"]').evaluate(el => window.getComputedStyle(el).transform)).match(/-?[\d.]+/g) || []).map(Number)
      // the label transitions into place, so the settled value is the one worth asserting on
      await expect.poll(async () => (await floatMatrix())[0]).toBeCloseTo(0.7, 2)
      const [, , , scaleY, , translateY] = await floatMatrix()
      expect(scaleY).toBeCloseTo(0.7, 2)
      expect(translateY).toBeLessThan(0)
      await page.locator('[name="name"]').blur()
      await expect(page.locator('dd label[for="name"]')).toHaveCSS('transform', 'none')
    })

    // these were each positioned with a hardcoded offset that only centered the one font size it was written for, leaving them off by a fraction of a pixel that rounds to a visible one on a display that is not high density
    test('should center the resting float label on its field', async ({ page }) => {
      expect(Math.abs(await labelCenterOffset(page, '#name'))).toBeLessThan(0.1)
    })

    test('should center the clear button on its field', async ({ page }) => {
      await page.locator('#name').fill('Some text')
      const offset = await page.locator('#name').evaluate(input => {
        const button = input.parentNode.querySelector('button.clear')
        const field = input.getBoundingClientRect()
        const box = button.getBoundingClientRect()
        return (box.top + box.bottom) / 2 - (field.top + field.bottom) / 2
      })
      expect(Math.abs(offset)).toBeLessThan(0.1)
    })

    // the hint's box is deliberately off center by the ink offset, which is how far this font's letters sit from the middle of their own box, so that the shortcut itself reads centered
    test('should center the keyboard shortcut hint on its field', async ({ page }) => {
      const offset = await page.locator('span.focus-key').first().evaluate(hint => {
        const field = hint.closest('dd').querySelector('input, select, textarea').getBoundingClientRect()
        const box = hint.getBoundingClientRect()
        const inkOffset = parseFloat(window.getComputedStyle(hint.closest('form')).getPropertyValue('--semanticFormsTextInkOffset')) || 0
        return (box.top + box.bottom) / 2 + inkOffset - (field.top + field.bottom) / 2
      })
      expect(Math.abs(offset)).toBeLessThan(0.1)
    })

    test('should keep the float label centered when the field height is overridden', async ({ page }) => {
      await page.locator('#name').evaluate(input => input.closest('form').style.setProperty('--semanticFormsInputHeight', '60px'))
      await expect(page.locator('#name')).toHaveCSS('height', '60px')
      expect(Math.abs(await labelCenterOffset(page, '#name'))).toBeLessThan(0.1)
    })

    test('should disable float labels with .no-float-label class', async ({ page }) => {
      await expect(page.locator('dd label[for="search-no-float"]')).toHaveCSS('transform', 'none')
      await page.locator('[name="search-no-float"]').focus()
      await expect(page.locator('dd label[for="search-no-float"]')).toHaveCSS('transform', 'none')
      await expect(page.locator('dd label[for="search-no-float"]')).not.toBeVisible()
    })

    test('should apply a required symbol on required inputs', async ({ page }) => {
      await expect(page.locator('dd input[name="password"]')).toHaveAttribute('required')
      await expect(page.locator('dd label[for="password"]').locator('span.required')).toBeVisible()
      await expect(page.locator('dd label[for="password"]').locator('span.required')).toHaveText('*')
    })

    test('should not apply a required symbol on required inputs when [data-no-asterisk] is present', async ({ page }) => {
      await expect(page.locator('dd input[name="required-field-no-asterisk"]')).toHaveAttribute('required')
      await expect(page.locator('dd label[for="required-field-no-asterisk"]').locator('span.required')).not.toBeVisible()
      await expect(page.locator('dd label[for="required-field-no-asterisk"]')).not.toHaveText('*')
    })

    test('should allow a custom title on required symbols', async ({ page }) => {
      await expect(page.locator('label[for="required-field-custom-title"] span.required')).toHaveAttribute('title', 'This is a custom title.')
    })

    test('should apply a help icon when [data-show-help-icon] is present', async ({ page }) => {
      await expect(page.locator('dd label[for="label-help-icon"]').locator('span.help')).toBeVisible()
    })
  })

  test.describe('inputs', () => {
    test('should stylize invalid fields', async ({ page }) => {
      await expect(page.locator('#invalid-field')).toContainClass('invalid')
      await expect(page.locator('#invalid-field')).toHaveCSS('border', '1px solid rgb(255, 0, 0)')
    })

    test('should add range values to range inputs with the data-display-value attribute', async ({ page }) => {
      await expect(page.locator('label[for="rangeValue"]').locator('output')).toBeVisible()
      await expect(page.locator('label[for="rangeValue"]').locator('output')).toHaveText('50')
    })

    test('should still add range values for the legacy .displayValue class', async ({ page }) => {
      await addForm(page, '<form class="semanticForms"><dl><div><dt><label for="legacy-range">Legacy range</label></dt><dd><input id="legacy-range" name="legacy-range" type="range" class="displayValue"></dd></div></dl></form>')
      await expect(page.locator('label[for="legacy-range"]').locator('output')).toHaveText('50')
    })

    test('should show an icon on search inputs', async ({ page }) => {
      const searchIcon = await page.evaluate(() => window.getComputedStyle(document.querySelector('.semanticForms')).getPropertyValue('--semanticFormsSearchIcon'))
      await expect(page.locator('#search-field')).toHaveCSS('background-image', searchIcon)
    })

    test('should draw the search icon at the size its image says it is, so it isn\'t stretched', async ({ page }) => {
      const searchIcon = await page.evaluate(() => window.getComputedStyle(document.querySelector('.semanticForms')).getPropertyValue('--semanticFormsSearchIcon'))
      const imageSize = decodeURIComponent(searchIcon).match(/width="(\d+)px"/)[1]
      await expect(page.locator('#search-field')).toHaveCSS('background-size', new RegExp(`^${imageSize}px( auto)?$`))
    })

    test('should test clear fields work', async ({ page }) => {
      // fill
      await page.focus('#name')
      await page.fill('#name', 'Some text')
      await expect(page.locator('[name="name"]')).toHaveValue('Some text')

      // clear
      await page.click('#name ~ button.clear')
      await expect(page.locator('[name="name"]')).toHaveValue('')
    })

    test('should test undoing clearing a field should work', async ({ page }) => {
      // fill
      await page.focus('#name')
      await page.fill('#name', 'Some text')
      await expect(page.locator('[name="name"]')).toHaveValue('Some text')

      // clear
      await page.click('#name ~ button.clear')
      await expect(page.locator('[name="name"]')).toHaveValue('')

      // undo
      if (process.platform === 'darwin') {
        await page.keyboard.down('Meta')
        await page.keyboard.press('z')
        await page.keyboard.up('Meta')
      } else {
        await page.keyboard.down('Control')
        await page.keyboard.press('z')
        await page.keyboard.up('Control')
      }
      await expect(page.locator('[name="name"]')).toHaveValue('Some text')
    })

    test('should test undoing and redoing clearing a field works', async ({ page }) => {
      await page.locator('#name').focus()
      await page.locator('#name').fill('Some text')
      await expect(page.locator('#name')).toHaveValue('Some text')

      // clear
      await page.click('#name ~ button.clear')
      await expect(page.locator('#name')).toHaveValue('')

      // undo
      if (process.platform === 'darwin') {
        await page.keyboard.down('Meta')
        await page.keyboard.press('z')
        await page.keyboard.up('Meta')
      } else {
        await page.keyboard.down('Control')
        await page.keyboard.press('z')
        await page.keyboard.up('Control')
      }
      await expect(page.locator('#name')).toHaveValue('Some text')

      // append some extra text to the text field using type
      await page.locator('#name').fill('Some text appended text')
      await expect(page.locator('#name')).toHaveValue('Some text appended text')

      // undo
      if (process.platform === 'darwin') {
        await page.keyboard.down('Meta')
        await page.keyboard.press('z')
        await page.keyboard.up('Meta')
      } else {
        await page.keyboard.down('Control')
        await page.keyboard.press('z')
        await page.keyboard.up('Control')
      }
      await expect(page.locator('#name')).toHaveValue('Some text')

      // redo
      if (process.platform === 'darwin') {
        await page.keyboard.down('Meta')
        await page.keyboard.down('Shift')
        await page.keyboard.press('z')
        await page.keyboard.up('Shift')
        await page.keyboard.up('Meta')
      } else {
        await page.keyboard.down('Control')
        await page.keyboard.press('y')
        await page.keyboard.up('Control')
      }
      await expect(page.locator('#name')).toHaveValue('Some text appended text')
    })

    test('should display a "show password" button on password inputs', async ({ page }) => {
      await page.locator('#password').fill('password1')
      await expect(page.locator('#password')).toHaveAttribute('type', 'password')

      const inputContainer = page.locator('#high_flow').locator('div').nth(3)
      await expect(inputContainer.locator('button.show')).toBeVisible()
      await expect(inputContainer.locator('button.show')).toHaveAttribute('title', 'Show password')

      // show password
      await inputContainer.locator('button.show').click()
      await expect(page.locator('#password')).toHaveAttribute('type', 'text')
      await expect(page.locator('#password')).toHaveValue('password1')
      await expect(inputContainer.locator('button.show')).toBeVisible()
      await expect(inputContainer.locator('button.show')).toHaveAttribute('title', 'Hide password')

      // hide again
      await inputContainer.locator('button.show').click()
      await expect(page.locator('#password')).toHaveAttribute('type', 'password')
      await expect(page.locator('#password')).toHaveValue('password1')
      await expect(inputContainer.locator('button.show')).toBeVisible()
      await expect(inputContainer.locator('button.show')).toHaveAttribute('title', 'Show password')
    })

    test('should not display a "show password" button when [data-no-reveal] is present', async ({ page }) => {
      await expect(page.locator('#high_flow').locator('div').nth(4).locator('input')).toHaveAttribute('type', 'password')
      await expect(page.locator('#high_flow').locator('div').nth(4).locator('input')).toHaveAttribute('data-no-reveal')
      await expect(page.locator('#high_flow').locator('div').nth(4).locator('button.show')).not.toBeVisible()
    })

    test('should allow buttons to be placed next to inputs and selects', async ({ page }) => {
      // located by the fields themselves rather than by position, so that rearranging the demo page does not silently point these at something else
      let container = page.locator('#high_flow div:has(> dd > #input-button-2)')
      await expect(container.locator('input[type="text"]')).toBeVisible()
      await expect(container.locator('input[type="submit"]')).toBeVisible()
      await expect(container.locator('dd')).toHaveCSS('display', 'grid')
      // the columns are declared as "2fr 1fr" but resolve to pixels, so the ratio between them is what can be checked
      const columns = await container.locator('dd').evaluate(el => window.getComputedStyle(el).gridTemplateColumns.split(' ').map(parseFloat))
      expect(columns).toHaveLength(2)
      expect(columns[0] / columns[1]).toBeCloseTo(2, 1)

      container = page.locator('#high_flow div:has(> dd > #select-button)')
      await expect(container.locator('select')).toBeVisible()
      await expect(container.locator('button')).toBeVisible()
      await expect(container.locator('dd')).toHaveCSS('display', 'grid')
    })

    test('should properly stylize checkbox and radio groups', async ({ page }) => {
      // checkboxes
      await expect(page.locator('.checkboxes').nth(0).locator('ul')).toHaveCSS('display', 'flex')
      await expect(page.locator('.checkboxes').nth(0).locator('ul')).toHaveCSS('flex-direction', 'column')
      await expect(page.locator('.checkboxes').nth(0).locator('ul')).toHaveCSS('list-style-type', 'none')

      let container = page.locator('#checkboxes div').nth(0)
      await expect(container.locator('dt label')).toBeVisible()

      // radios
      await expect(page.locator('.radios').nth(0).locator('ul')).toHaveCSS('display', 'flex')
      await expect(page.locator('.radios').nth(0).locator('ul')).toHaveCSS('flex-direction', 'column')
      await expect(page.locator('.radios').nth(0).locator('ul')).toHaveCSS('list-style-type', 'none')

      container = page.locator('#radios div').nth(0)
      await expect(container.locator('dt label')).toBeVisible()
    })

    test('should not let a long label squeeze its checkbox or radio narrower than the others in its group', async ({ page }) => {
      for (const group of ['.checkboxes', '.radios']) {
        const widths = await page.locator(group).nth(0).locator('ul').evaluate(ul => {
          ul.querySelector('li:nth-child(2) label').textContent = 'A label long enough that it has to wrap onto a second line, because it does not fit beside its control on one line '.repeat(3)
          return [...ul.querySelectorAll('input')].map(input => input.getBoundingClientRect().width)
        })
        expect(new Set(widths).size, `${group} controls should all be the same width, got ${widths}`).toBe(1)
      }
    })

    test('should properly stylize single checkboxes and radios', async ({ page }) => {
      await expect(page.locator('.singleCheckbox').nth(0)).toHaveCSS('display', 'grid')
      await expect(page.locator('.singleRadio').nth(0)).toHaveCSS('display', 'grid')
    })

    test('should limit textarea rows using the [data-max-rows] attribute', async ({ page }) => {
      await expect(page.locator('#textarea-max-rows')).toHaveAttribute('rows', '3')

      // add more text to max-rows textarea
      await page.locator('#textarea-max-rows').fill('1\n2\n3\n4\n5\n6\n7')
      await expect(page.locator('#textarea-max-rows')).toHaveAttribute('rows', '3')
    })

    test('should enhance inputs with the [data-max-content] attribute', async ({ page }) => {
      await expect(page.locator('#max-content-input')).toHaveCSS('field-sizing', 'content')
      await expect(page.locator('#max-content-input')).toHaveCSS('max-width', 'max-content')

      // capture initial width to be compared with after typing
      const initialWidth = await page.evaluate(() => parseInt(window.getComputedStyle(document.querySelector('#max-content-input')).width))

      await page.locator('#max-content-input').fill('This is some text that is longer than the previous text.')
      const longerWidth = await page.evaluate(() => parseInt(window.getComputedStyle(document.querySelector('#max-content-input')).width))

      expect(initialWidth).toBeLessThan(longerWidth)
    })

    test('should enhance selects with the [data-max-content] attribute', async ({ page }) => {
      await expect(page.locator('#max-content-select')).toHaveCSS('field-sizing', 'content')
      await expect(page.locator('#max-content-select')).toHaveCSS('max-width', 'max-content')

      // capture initial width before switching to a longer text option
      const initialWidth = await page.evaluate(() => parseInt(window.getComputedStyle(document.querySelector('#max-content-select')).width))

      await page.locator('#max-content-select').selectOption({ index: 1 })
      const longerWidth = await page.evaluate(() => parseInt(window.getComputedStyle(document.querySelector('#max-content-select')).width))

      expect(initialWidth).toBeLessThan(longerWidth)
    })

    test('should enhance textareas with the [data-auto-grow] attribute', async ({ page }) => {
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('field-sizing', 'content')

      // begins with 1 line
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('height', '38px')

      // replace with 2 lines of text
      await page.locator('#auto-grow-textarea').fill('1\n2')
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('height', '62px')

      // go back to 1 line of text
      await page.locator('#auto-grow-textarea').fill('1')
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('height', '38px')

      // replace with 3 lines of text
      await page.locator('#auto-grow-textarea').fill('1\n2\n3')
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('height', '86px')

      // pressing Shift+Enter should add a new line
      await page.locator('#auto-grow-textarea').press('Shift+Enter')
      await expect(page.locator('#auto-grow-textarea')).toHaveCSS('height', '110px')
      await page.locator('#auto-grow-textarea').press('Enter')

      // some required values should be invalid since a submit was attempted
      await expect(page.locator('#password')).toHaveCSS('border', '1px solid rgb(255, 0, 0)')
    })

    test('should enhance inputs with the [data-auto-grow] attribute', async ({ page }) => {
      await expect(page.locator('#auto-grow-input')).toHaveCSS('field-sizing', 'content')

      // begins with one row
      await expect(page.locator('#auto-grow-input')).toHaveCSS('height', '38px')

      // replace with 2 lines of text
      await page.locator('#auto-grow-input').fill('1\n2')
      await expect(page.locator('#auto-grow-input')).toHaveCSS('height', '62px')

      // go back to 1 line of text
      await page.locator('#auto-grow-input').fill('1')
      await expect(page.locator('#auto-grow-input')).toHaveCSS('height', '38px')

      // replace with 3 lines of text
      await page.locator('#auto-grow-input').fill('1\n2\n3')
      await expect(page.locator('#auto-grow-input')).toHaveCSS('height', '86px')

      // pressing Shift+Enter should add a new line
      await page.locator('#auto-grow-input').press('Shift+Enter')
      await expect(page.locator('#auto-grow-input')).toHaveCSS('height', '110px')
      await page.locator('#auto-grow-input').press('Enter')

      // some required values should be invalid since a submit was attempted
      await expect(page.locator('#password')).toHaveCSS('border', '1px solid rgb(255, 0, 0)')
    })

    test('should enhance inputs with .align- classes', async ({ page }) => {
      // inputs
      await expect(page.locator('div:has(.align-start)').nth(0)).toHaveCSS('justify-content', 'start')
      await expect(page.locator('div:has(.align-center)').nth(0)).toHaveCSS('justify-content', 'center')
      await expect(page.locator('div:has(.align-end)').nth(0)).toHaveCSS('justify-content', 'end')

      // buttons
      await expect(page.locator('div:has(.align-start)').nth(1)).toHaveCSS('justify-content', 'start')
      await expect(page.locator('div:has(.align-center)').nth(1)).toHaveCSS('justify-content', 'center')
      await expect(page.locator('div:has(.align-end)').nth(1)).toHaveCSS('justify-content', 'end')
    })

    test('should allow custom keyboard shortcuts that focus inputs when pressed', async ({ page }) => {
      const container = page.locator('#keyboard_shortcuts dl')

      // metactrl+P
      await expect(container.locator('div').nth(0).locator('dd .focus-key')).toBeVisible()
      await expect(container.locator('div').nth(0).locator('dd .focus-key kbd')).toHaveText(/(⌘|◆|Ctrl) P/)
      await page.keyboard.press('ControlOrMeta+P')
      await expect(page.locator('#custom-focus-input')).toBeFocused()

      // alt+P
      await expect(container.locator('div').nth(2).locator('dd .focus-key')).toBeVisible()
      await expect(container.locator('div').nth(2).locator('dd .focus-key kbd')).toHaveText(/(⌥|⎇) P/)
      await page.keyboard.press('Alt+P')
      await expect(page.locator('#custom-focus-alt-input')).toBeFocused()

      // meta+Y
      await expect(container.locator('div').nth(3).locator('dd .focus-key')).toBeVisible()
      await expect(container.locator('div').nth(3).locator('dd .focus-key kbd')).toHaveText(/(⌘|◆|⊞) Y/)
      await page.keyboard.press('Meta+Y')
      await expect(page.locator('#custom-focus-meta-input')).toBeFocused()

      // metactrl+L
      await expect(container.locator('div').nth(4).locator('dd .focus-key')).toBeVisible()
      await expect(container.locator('div').nth(4).locator('dd .focus-key kbd')).toHaveText(/(⌘|◆|Ctrl) L/)
      await page.keyboard.press('ControlOrMeta+L')
      await expect(page.locator('#custom-focus-number')).toBeFocused()

      // metactrl+!
      await expect(container.locator('div').nth(5).locator('dd .focus-key')).toBeVisible()
      await expect(container.locator('div').nth(5).locator('dd .focus-key kbd')).toHaveText(/(⌘|◆|Ctrl) !/)
      await page.keyboard.press('ControlOrMeta+!')
      await expect(page.locator('#custom-focus-textarea')).toBeFocused()

      // alt+$ (this input already has a title and the shortcut is appended)
      await expect(container.locator('div').nth(6).locator('dd .focus-key')).not.toBeVisible()
      await expect(page.locator('#custom-focus-color')).toHaveAttribute('title', /This input has a keyboard shortcut! \((⌥|⎇|Ctrl) \+ \$\)/)

      // metactrl+U
      await expect(container.locator('div').nth(7).locator('dd .focus-key')).not.toBeVisible()
      await expect(page.locator('#custom-focus-range')).toHaveAttribute('title', /Focus with (⌘|Ctrl) \+ U/)
      await page.keyboard.press('ControlOrMeta+U')
      await expect(page.locator('#custom-focus-range')).toBeFocused()

      // metactrl+K
      await expect(container.locator('div').nth(8).locator('dd .focus-key')).not.toBeVisible()
      await expect(page.locator('#custom-focus-select')).toHaveAttribute('title', /Focus with (⌘|Ctrl) \+ K/)
      await page.keyboard.press('ControlOrMeta+K')
      await expect(page.locator('#custom-focus-select')).toBeFocused()
    })

    test('should show the focus highlight at full thickness on a field flush with the form edge', async ({ page }) => {
      // forms clip their horizontal overflow, so a highlight drawn outside the box loses its outer edge on a field sitting flush against that edge while looking right elsewhere
      await addForm(page, `
        <form class="semanticForms" id="flush-field-form">
          <dl>
            <div>
              <dt><label for="flush-field">Flush</label></dt>
              <dd><input type="text" id="flush-field" name="flush-field"></dd>
            </div>
          </dl>
        </form>`)

      const clearance = await page.evaluate(() => {
        const input = document.querySelector('#flush-field')
        return Math.round(input.getBoundingClientRect().left - input.closest('form').getBoundingClientRect().left)
      })
      expect(clearance).toBe(0)

      // the same thickness on both sides, and the same as a field that is not against the edge
      expect(await focusRingEdges(page, '#flush-field')).toEqual({ left: 2, right: 2 })
      expect(await focusRingEdges(page, '#textarea')).toEqual({ left: 2, right: 2 })
    })

    test('should update the range output as the value changes', async ({ page }) => {
      const output = page.locator('label[for="rangeValue"] output')
      await expect(output).toHaveText('50')

      await page.locator('#rangeValue').fill('75')
      await expect(output).toHaveText('75')
    })

    test('should toggle the file clear button as files are selected and cleared', async ({ page }) => {
      const clearButton = page.locator('#semanticFormsClearButton_file')
      await expect(clearButton).toHaveCSS('display', 'none')

      await page.locator('#file').setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('a note') })
      await expect(clearButton).toHaveCSS('display', 'flex')

      await clearButton.click()
      await expect(clearButton).toHaveCSS('display', 'none')
    })
  })

  test.describe('tabs', () => {
    const tabs = page => page.locator('#tab_group [role=tab]')
    const panels = page => page.locator('#tab_group [role=tabpanel]')

    test('should build a tab for each fieldset, named by its legend', async ({ page }) => {
      await expect(tabs(page)).toHaveText(['Account', 'Profile', 'Preferences'])
      await expect(panels(page)).toHaveCount(3)

      // the tab names the panel now, so the legend would otherwise be announced twice
      await expect(page.locator('#tab_group legend').first()).toBeHidden()
    })

    test('should show only the first panel to start with', async ({ page }) => {
      await expect(panels(page).nth(0)).toBeVisible()
      await expect(panels(page).nth(1)).toBeHidden()
      await expect(panels(page).nth(2)).toBeHidden()

      await expect(tabs(page).nth(0)).toHaveAttribute('aria-selected', 'true')
      await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'false')
    })

    test('should tie each tab to the panel it controls', async ({ page }) => {
      const panelId = await panels(page).nth(1).getAttribute('id')
      await expect(tabs(page).nth(1)).toHaveAttribute('aria-controls', panelId)

      const tabId = await tabs(page).nth(1).getAttribute('id')
      await expect(panels(page).nth(1)).toHaveAttribute('aria-labelledby', tabId)
    })

    test('should swap panels when a tab is clicked', async ({ page }) => {
      await tabs(page).nth(2).click()

      await expect(panels(page).nth(2)).toBeVisible()
      await expect(panels(page).nth(0)).toBeHidden()
      await expect(tabs(page).nth(2)).toHaveAttribute('aria-selected', 'true')
    })

    test('should keep only the selected tab in the tab order', async ({ page }) => {
      // the arrow keys reach the rest, which is how a tablist is expected to behave
      await expect(tabs(page).nth(0)).toHaveAttribute('tabindex', '0')
      await expect(tabs(page).nth(1)).toHaveAttribute('tabindex', '-1')

      await tabs(page).nth(1).click()
      await expect(tabs(page).nth(0)).toHaveAttribute('tabindex', '-1')
      await expect(tabs(page).nth(1)).toHaveAttribute('tabindex', '0')
    })

    test('should move between tabs with the arrow keys inside a shadow root', async ({ page }) => {
      const selected = await page.evaluate(() => {
        const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' })
        root.innerHTML = '<form class="semanticForms"><div class="tabs"><fieldset><legend>One</legend></fieldset><fieldset><legend>Two</legend></fieldset></div></form>'
        window.semanticForms(root)
        const tabs = root.querySelectorAll('[role=tab]')
        tabs[0].focus()
        tabs[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        return Array.from(tabs, tab => tab.getAttribute('aria-selected'))
      })
      expect(selected).toEqual(['false', 'true'])
    })

    test('should move between tabs with the arrow keys', async ({ page }) => {
      const selected = () => page.locator('#tab_group [aria-selected=true]').textContent()

      await tabs(page).nth(0).click()
      await page.keyboard.press('ArrowRight')
      expect(await selected()).toBe('Profile')

      await page.keyboard.press('End')
      expect(await selected()).toBe('Preferences')

      // and it wraps around at either end
      await page.keyboard.press('ArrowRight')
      expect(await selected()).toBe('Account')
      await page.keyboard.press('ArrowLeft')
      expect(await selected()).toBe('Preferences')

      await page.keyboard.press('Home')
      expect(await selected()).toBe('Account')
    })

    test('should mark a horizontal strip as horizontal', async ({ page }) => {
      await expect(page.locator('#tab_group [role=tablist]')).toHaveAttribute('aria-orientation', 'horizontal')
    })

    test('should lay a vertical group out as a column beside its panels', async ({ page }) => {
      const strip = page.locator('#vertical_tab_group [role=tablist]')
      await expect(strip).toHaveAttribute('aria-orientation', 'vertical')

      const tabBoxes = await page.locator('#vertical_tab_group [role=tab]').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()))
      expect(tabBoxes[1].top).toBeGreaterThanOrEqual(tabBoxes[0].bottom)

      const stripBox = await strip.boundingBox()
      const panelBox = await page.locator('#vertical_tab_group [role=tabpanel]').first().boundingBox()
      expect(panelBox.x).toBeGreaterThan(stripBox.x)
      expect(Math.abs(panelBox.y - stripBox.y)).toBeLessThan(2)
    })

    test('should keep a vertical strip the same width whichever tab is hovered or selected', async ({ page }) => {
      await page.addStyleTag({ content: '[role=tab] { transition: none !important; }' }) // (so each width is read once the tab has finished moving)
      const strip = page.locator('#vertical_tab_group [role=tablist]')
      const tabs = page.locator('#vertical_tab_group [role=tab]')
      const width = async () => (await strip.boundingBox()).width
      const initial = await width()
      for (let i = 0; i < await tabs.count(); i++) {
        await tabs.nth(i).hover()
        expect(await width(), `hovering tab ${i}`).toBe(initial)
        await tabs.nth(i).click()
        expect(await width(), `selecting tab ${i}`).toBe(initial)
      }
    })

    test('should move between vertical tabs with the up and down arrow keys', async ({ page }) => {
      const tabs = page.locator('#vertical_tab_group [role=tab]')
      const selected = () => page.locator('#vertical_tab_group [aria-selected=true]').textContent()

      await tabs.nth(0).click()
      await page.keyboard.press('ArrowDown')
      expect(await selected()).toBe('Playback')

      // left and right belong to a horizontal strip
      await page.keyboard.press('ArrowRight')
      expect(await selected()).toBe('Playback')

      await page.keyboard.press('ArrowUp')
      await page.keyboard.press('ArrowUp')
      expect(await selected()).toBe('Appearance')

      await page.keyboard.press('Home')
      expect(await selected()).toBe('General')
    })

    test('should open the tab whose fieldset carries data-selected', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="preselected-tab-form">
          <div class="tabs">
            <fieldset>
              <legend>One</legend>
              <dl>
                <div>
                  <dt><label for="preselected-tab-form-1">Field 1</label></dt>
                  <dd><input type="text" id="preselected-tab-form-1" name="preselected-tab-form-1"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset data-selected>
              <legend>Two</legend>
              <dl>
                <div>
                  <dt><label for="preselected-tab-form-2">Field 2</label></dt>
                  <dd><input type="text" id="preselected-tab-form-2" name="preselected-tab-form-2"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset>
              <legend>Three</legend>
              <dl>
                <div>
                  <dt><label for="preselected-tab-form-3">Field 3</label></dt>
                  <dd><input type="text" id="preselected-tab-form-3" name="preselected-tab-form-3"></dd>
                </div>
              </dl>
            </fieldset>
          </div>
        </form>`)

      const tabs = page.locator('#preselected-tab-form [role=tab]')
      await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
      await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'false')

      // and it is the marked panel that is on screen, not merely the tab that looks active
      await expect(page.locator('#preselected-tab-form [role=tabpanel]').nth(1)).toBeVisible()
      await expect(page.locator('#preselected-tab-form [role=tabpanel]').nth(0)).toBeHidden()

      // the selected tab is the one in the tab order, the same as when the first tab opens
      await expect(tabs.nth(1)).toHaveAttribute('tabindex', '0')
      await expect(tabs.nth(0)).toHaveAttribute('tabindex', '-1')
    })

    test('should open the first tab when no fieldset carries data-selected', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="unmarked-tab-form">
          <div class="tabs">
            <fieldset>
              <legend>One</legend>
              <dl>
                <div>
                  <dt><label for="unmarked-tab-form-1">Field 1</label></dt>
                  <dd><input type="text" id="unmarked-tab-form-1" name="unmarked-tab-form-1"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset>
              <legend>Two</legend>
              <dl>
                <div>
                  <dt><label for="unmarked-tab-form-2">Field 2</label></dt>
                  <dd><input type="text" id="unmarked-tab-form-2" name="unmarked-tab-form-2"></dd>
                </div>
              </dl>
            </fieldset>
          </div>
        </form>`)

      await expect(page.locator('#unmarked-tab-form [role=tab]').nth(0)).toHaveAttribute('aria-selected', 'true')
    })

    test('should use the first of several data-selected fieldsets and report the rest', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="duplicate-selected-tab-form">
          <div class="tabs">
            <fieldset>
              <legend>One</legend>
              <dl>
                <div>
                  <dt><label for="duplicate-selected-tab-form-1">Field 1</label></dt>
                  <dd><input type="text" id="duplicate-selected-tab-form-1" name="duplicate-selected-tab-form-1"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset data-selected>
              <legend>Two</legend>
              <dl>
                <div>
                  <dt><label for="duplicate-selected-tab-form-2">Field 2</label></dt>
                  <dd><input type="text" id="duplicate-selected-tab-form-2" name="duplicate-selected-tab-form-2"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset data-selected>
              <legend>Three</legend>
              <dl>
                <div>
                  <dt><label for="duplicate-selected-tab-form-3">Field 3</label></dt>
                  <dd><input type="text" id="duplicate-selected-tab-form-3" name="duplicate-selected-tab-form-3"></dd>
                </div>
              </dl>
            </fieldset>
          </div>
        </form>`)

      await expect(page.locator('#duplicate-selected-tab-form [role=tab]').nth(1)).toHaveAttribute('aria-selected', 'true')
      await expect.poll(() => errors.some(error => error.includes('more than one <fieldset> with a "data-selected" attribute'))).toBe(true)
    })

    test('should number a tab whose fieldset has no legend, and keep any id it was given', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="unnamed-tab-form">
          <div class="tabs">
            <fieldset id="given-id-one">
              <dl>
                <div>
                  <dt><label for="unnamed-one">One</label></dt>
                  <dd><input type="text" id="unnamed-one" name="unnamed-one"></dd>
                </div>
              </dl>
            </fieldset>
            <fieldset id="given-id-two">
              <dl>
                <div>
                  <dt><label for="unnamed-two">Two</label></dt>
                  <dd><input type="text" id="unnamed-two" name="unnamed-two"></dd>
                </div>
              </dl>
            </fieldset>
          </div>
        </form>`)

      await expect(page.locator('#unnamed-tab-form [role=tab]')).toHaveText(['Tab 1', 'Tab 2'])

      // an id the author chose is the one the tab points at
      await expect(page.locator('#unnamed-tab-form [role=tab]').nth(1)).toHaveAttribute('aria-controls', 'given-id-two')
    })

    test('should ignore keys it does not handle', async ({ page }) => {
      await tabs(page).nth(1).click()
      await page.keyboard.press('a')
      await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true')

      // and a keypress that reaches the strip while the focus is elsewhere is left alone too
      await page.evaluate(() => {
        document.activeElement.blur()
        document.querySelector('#tab_group .tabList')
          .dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      })
      await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true')
    })

    test('should leave a group with only one fieldset alone', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="lone-tab-form">
          <div class="tabs">
            <fieldset>
              <legend>Only one</legend>
              <dl>
                <div>
                  <dt><label for="lone-tab-field">Field</label></dt>
                  <dd><input type="text" id="lone-tab-field" name="lone-tab-field"></dd>
                </div>
              </dl>
            </fieldset>
          </div>
        </form>`)

      await expect(page.locator('#lone-tab-form [role=tab]')).toHaveCount(0)
      await expect(page.locator('#lone-tab-form legend')).toBeVisible()
    })

    test('should report a tab group that holds no fieldsets', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="empty-tab-form">
          <div class="tabs"><p>Not a fieldset</p></div>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('no <fieldset> children'))).toBe(true)
    })
  })

  test.describe('tabs without javascript', () => {
    test.use({ javaScriptEnabled: false })

    test('should leave the fieldsets stacked and readable', async ({ page }) => {
      await page.goto('/fullDemo.html')

      // nothing builds the tabs, so every group of fields stays on the page with its legend. only the group's own children are panels, the same set the enhancement would have built tabs from, so a fieldset nested inside one is not counted
      await expect(page.locator('#low-flow-tab_group [role=tab]')).toHaveCount(0)
      await expect(page.locator('#low-flow-tab_group > fieldset')).toHaveCount(3)
      for (let index = 0; index < 3; index++) {
        await expect(page.locator('#low-flow-tab_group > fieldset').nth(index)).toBeVisible()
      }
      await expect(page.locator('#low-flow-tab_group legend').first()).toBeVisible()
    })
  })

  test.describe('column placement', () => {
    // reports where a field's wrapper sits in the grid, and how wide it is in whole columns
    const placement = (page, selector) => page.evaluate(target => {
      const wrapper = document.querySelector(target).closest('div')
      const style = window.getComputedStyle(wrapper)
      const tracks = window.getComputedStyle(wrapper.closest('dl')).gridTemplateColumns.split(' ').map(parseFloat)
      const gap = parseFloat(window.getComputedStyle(wrapper.closest('dl')).columnGap) || 0
      const width = wrapper.getBoundingClientRect().width
      // work out how many tracks the measured width covers
      let columns = 0
      let covered = -gap
      while (covered < width - 1 && columns < tracks.length) covered += tracks[columns++] + gap
      return { start: style.gridColumnStart, end: style.gridColumnEnd, columns }
    }, selector)

    test.beforeEach(async ({ page }) => {
      // wide enough for the three column grid the demo section asks for
      await page.setViewportSize({ width: 1150, height: 900 })
      await page.goto('/fullDemo.html')
    })

    test('should place a field in the column its col- class names', async ({ page }) => {
      expect(await placement(page, '#col-3')).toMatchObject({ start: '3', columns: 1 })
      expect(await placement(page, '#col-1')).toMatchObject({ start: '1', columns: 1 })
    })

    test('should combine col- with colspan-', async ({ page }) => {
      // the span belongs on the end so that naming a start column does not cancel it
      expect(await placement(page, '#col-2-colspan-2')).toMatchObject({ start: '2', end: 'span 2', columns: 2 })
    })

    test('should still span without a col- class', async ({ page }) => {
      expect(await placement(page, '#colspan-2')).toMatchObject({ start: 'auto', end: 'span 2', columns: 2 })
    })

    test('should stop positioning a field into a column that no longer exists', async ({ page }) => {
      // the grid drops to two columns here, so there is no third one to place anything in
      await page.setViewportSize({ width: 640, height: 900 })
      await page.goto('/fullDemo.html')

      expect(await placement(page, '#col-3')).toMatchObject({ start: 'auto' })

      // and nothing is pushed outside the form by the classes that do still apply
      const overflows = await page.evaluate(() => {
        const list = document.querySelector('#col_classes dl')
        return list.scrollWidth > Math.ceil(list.getBoundingClientRect().width)
      })
      expect(overflows).toBe(false)
    })

    test('should move a col- class from the dd onto the generated wrapper', async ({ page }) => {
      await page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', `
          <form class="semanticForms" id="col-from-dd">
            <dl>
              <dt><label for="col-from-dd-input">Placed</label></dt>
              <dd class="col-2 colspan-2"><input id="col-from-dd-input" name="col-from-dd-input" type="text"></dd>
            </dl>
          </form>`)
      })

      const wrapper = page.locator('#col-from-dd dl > div')
      await expect(wrapper).toContainClass('col-2')
      await expect(wrapper).toContainClass('colspan-2')
      await expect(page.locator('#col-from-dd dd')).not.toContainClass('col-2')
    })
  })

  test.describe('the demo flow toggle', () => {
    test('should show the enhanced widgets and hide the unenhanced ones by default', async ({ page }) => {
      await expect(page.locator('#high_flow')).toBeVisible()
      await expect(page.locator('#low_flow')).toBeHidden()
      await expect(page.locator('#flow_toggle')).toBeVisible()
      await expect(page.locator('#low_flow_view')).not.toBeChecked()
    })

    test('should swap which set of widgets is shown when toggled', async ({ page }) => {
      await showLowFlowView(page)
      await expect(page.locator('#high_flow')).toBeHidden()

      await page.locator('#low_flow_view').uncheck()
      await expect(page.locator('#high_flow')).toBeVisible()
      await expect(page.locator('#low_flow')).toBeHidden()
    })

    test('should point the contents links at whichever set is shown', async ({ page }) => {
      const firstLink = page.locator('[data-section]').first()
      await expect(firstLink).toHaveAttribute('href', '#cat_inputs')

      await showLowFlowView(page)
      await expect(firstLink).toHaveAttribute('href', '#low-flow-cat_inputs')
    })
  })

  test.describe('the demo without javascript', () => {
    test.use({ javaScriptEnabled: false })

    test('should show only the unenhanced widgets, with a note explaining why', async ({ page }) => {
      await page.goto('/fullDemo.html')

      await expect(page.locator('#low_flow')).toBeVisible()
      await expect(page.locator('#high_flow')).toBeHidden()

      // the toggle needs javascript to do anything, so it is not offered
      await expect(page.locator('#flow_toggle')).toBeHidden()

      // the browser renders the noscript contents only when scripting is off
      await expect(page.locator('noscript p')).toBeVisible()
      await expect(page.locator('noscript p')).toContainText('JavaScript is disabled')

      // and the contents links already address the set that is on screen
      await expect(page.locator('[data-section]').first()).toHaveAttribute('href', '#low-flow-cat_inputs')
    })
  })

  test.describe('fields the user cannot edit', () => {
    test('should not give a readonly field a clear button', async ({ page }) => {
      await expect(page.locator('#readonly-field')).toHaveAttribute('readonly', '')
      await expect(page.locator('#semanticFormsClearButton_readonly-field')).toHaveCount(0)

      // the value it was given in the markup is still there
      await expect(page.locator('#readonly-field')).toHaveValue('This field is readonly')
    })

    test('should not give a readonly textarea a clear button', async ({ page }) => {
      await expect(page.locator('#semanticFormsClearButton_readonly-textarea')).toHaveCount(0)
      await expect(page.locator('#readonly-textarea')).toHaveValue('This textarea is readonly')
    })

    test('should not give a disabled field a clear button', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="disabled-form">
          <dl>
            <div>
              <dt><label for="disabled-field">Disabled</label></dt>
              <dd><input type="text" id="disabled-field" name="disabled-field" value="keep me" disabled></dd>
            </div>
          </dl>
        </form>`)

      await expect(page.locator('#disabled-field')).toContainClass('semanticform')
      await expect(page.locator('#semanticFormsClearButton_disabled-field')).toHaveCount(0)
    })

    test('should still give an editable field a clear button', async ({ page }) => {
      // the guard must not take the button away from ordinary fields
      await expect(page.locator('#semanticFormsClearButton_name')).toBeAttached()
    })

    test('should hide the clear button of a field that is made readonly later', async ({ page }) => {
      // the enhancement has already run by then, so this one is down to the stylesheet
      const button = page.locator('#semanticFormsClearButton_prefilled')
      await expect(button).toHaveCSS('display', 'flex')

      await page.evaluate(() => { document.querySelector('#prefilled').readOnly = true })
      await expect(button).toHaveCSS('display', 'none')
    })

    test('should undo and redo clearing a textarea, telling listeners each time', async ({ page }) => {
      await addForm(page, '<form class="semanticForms" id="undo-form"><dl><div><dt><label for="undo-area">Notes</label></dt><dd><textarea id="undo-area" name="undo-area">hello</textarea></dd></div></dl></form>')
      const area = page.locator('#undo-area')
      await expect(area).toContainClass('semanticform')
      await area.focus()
      await page.locator('#semanticFormsClearButton_undo-area').click()
      await expect(area).toHaveValue('')

      const events = await trackToggleEvents(page, '#undo-area')
      await page.keyboard.press('ControlOrMeta+z')
      await expect(area).toHaveValue('hello')
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y')
      await expect(area).toHaveValue('')
      expect(await events()).toEqual(['input', 'input'])
    })

    test('should not throw when undoing on a field that has no clear button', async ({ page }) => {
      const errors = []
      page.on('pageerror', error => errors.push(error.message))

      // a range input never gets a clear button, and neither does a readonly field now
      for (const selector of ['#range', '#readonly-field']) {
        await page.locator(selector).scrollIntoViewIfNeeded()
        await page.locator(selector).focus()
        await page.keyboard.press('ControlOrMeta+z')
      }

      await expect.poll(() => errors).toEqual([])
    })
  })

  test.describe('input column sizing', () => {
    // applies any variable overrides, then reports the grid track widths and the field width
    const measure = (page, overrides = {}) => page.evaluate(variables => {
      const form = document.querySelector('#high_flow')
      for (const [name, value] of Object.entries(variables)) form.style.setProperty(name, value)
      const list = form.querySelector('dl')
      return {
        columns: window.getComputedStyle(list).gridTemplateColumns.split(' ').map(width => Math.round(parseFloat(width))),
        field: Math.round(list.querySelector('div').getBoundingClientRect().width)
      }
    }, overrides)

    test.beforeEach(async ({ page }) => {
      // narrow enough that the columns have room to grow past the widths being tested
      await page.setViewportSize({ width: 800, height: 900 })
      await page.goto('/fullDemo.html')
    })

    test('should let columns fill the available width by default', async ({ page }) => {
      const { columns, field } = await measure(page)
      expect(columns.every(width => width > 365)).toBe(true)

      // the field is still held to the input max width inside its wider column
      expect(field).toBe(365)
    })

    test('should cap the columns when a column max width is set', async ({ page }) => {
      const { columns, field } = await measure(page, { '--semanticFormsInputColumnMaxWidth': '300px' })
      expect(columns.every(width => width === 300)).toBe(true)
      expect(field).toBe(300)
    })

    test('should cap the field independently of its column', async ({ page }) => {
      const { columns, field } = await measure(page, { '--semanticFormsInputMaxWidth': '280px' })

      // the columns are untouched; only the field sitting inside them is narrower
      expect(columns.every(width => width > 365)).toBe(true)
      expect(field).toBe(280)
    })
  })

  test.describe('switches', () => {
    test('should draw a checkbox with the [switch] attribute as a switch', async ({ page }) => {
      const switchInput = page.locator('#switch')

      // the native checkbox rendering is replaced by the track and thumb
      await expect(switchInput).toHaveCSS('appearance', 'none')
      await expect(switchInput).toHaveCSS('width', '34px')
      await expect(switchInput).toHaveCSS('height', '18px')
      await expect(switchInput).toHaveCSS('border-top-left-radius', '999px')

      // the thumb sits at the near end of the track while the switch is off
      await expect(switchInput).toHaveCSS('background-position', '0px 50%')
      await expect(switchInput).toHaveCSS('background-color', 'rgb(192, 192, 192)')
    })

    test('should report the switch role when the browser has no native support', async ({ page }) => {
      const nativeSupport = await page.evaluate(() => 'switch' in window.HTMLInputElement.prototype)

      // a browser that implements the attribute reports the role on its own, so it is not set
      if (nativeSupport) await expect(page.locator('#switch')).not.toHaveAttribute('role')
      else await expect(page.locator('#switch')).toHaveAttribute('role', 'switch')
    })

    test('should move the thumb across the track when switched on', async ({ page }) => {
      const switchInput = page.locator('#switch')
      await expect(switchInput).not.toBeChecked()

      await switchInput.click()
      await expect(switchInput).toBeChecked()
      await expect(switchInput).toHaveCSS('background-position', '16px 50%')
      await expect(switchInput).toHaveCSS('background-color', await switchOnColor(page))
    })

    test('should render a switch that is checked in the markup as on', async ({ page }) => {
      const switchInput = page.locator('#switch-checked')
      await expect(switchInput).toBeChecked()
      await expect(switchInput).toHaveCSS('background-position', '16px 50%')
      await expect(switchInput).toHaveCSS('background-color', await switchOnColor(page))
    })

    test('should not toggle a disabled switch', async ({ page }) => {
      const switchInput = page.locator('#switch-disabled')
      await expect(switchInput).toBeDisabled()
      await expect(switchInput).not.toBeChecked()

      await switchInput.click({ force: true })
      await expect(switchInput).not.toBeChecked()
    })

    test('should toggle a switch by dragging its thumb across the track', async ({ page }) => {
      const switchInput = page.locator('#switch')
      const changes = await trackToggleEvents(page, '#switch')
      await expect(switchInput).not.toBeChecked()

      await dragSwitch(page, switchInput, 24)
      await expect(switchInput).toBeChecked()

      // dragging back the other way turns it off again
      await dragSwitch(page, switchInput, -24)
      await expect(switchInput).not.toBeChecked()

      // a drag reports the same events a click would
      await expect.poll(() => changes()).toEqual(['input', 'change', 'input', 'change'])
    })

    test('should treat a pointer that barely moves as a click rather than a drag', async ({ page }) => {
      const switchInput = page.locator('#switch')
      await expect(switchInput).not.toBeChecked()

      // below the threshold that starts a drag, so the click still gets through
      await dragSwitch(page, switchInput, 3)
      await expect(switchInput).toBeChecked()
    })

    test('should style a switch in a lowFlow form, which runs no javascript', async ({ page }) => {
      await showLowFlowView(page)
      const switchInput = page.locator('#low-flow-switch')
      await expect(switchInput).toHaveCSS('width', '34px')
      await expect(switchInput).toHaveCSS('background-position', '0px 50%')

      // without javascript there is nothing to supply the role, so it stays an ordinary checkbox
      await expect(switchInput).not.toHaveAttribute('role')
    })

    test('should keep labels clear of the switch, which is wider than a checkbox', async ({ page }) => {
      // the label offsets are written for an 18px checkbox, and a switch is 34px wide, so both layouts need their own allowance for it or the text is printed over the control
      expect(await labelGap(page, '#switch')).toBeGreaterThan(0)

      // the two layouts are never on screen together, so the lowFlow one is measured after the demo has been switched over to it
      await showLowFlowView(page)
      expect(await labelGap(page, '#low-flow-switch')).toBeGreaterThan(0)

      // and the allowance should leave the same gap an ordinary checkbox gets
      expect(await labelGap(page, '#low-flow-switch')).toBe(await labelGap(page, '#low-flow-checkbox'))
    })
  })

  test.describe('controls outside the grid layout', () => {
    // a settings style form: fieldsets and rows of the app's own markup, with no <dl>, so none of the grid, float label or clear button enhancements apply
    const controlsOnlyForm = `
      <form class="semanticForms appForm" id="controls-only-form">
        <fieldset>
          <legend>Settings</legend>
          <div class="row"><label for="co-text">Text</label><input type="text" id="co-text" value="Some text"></div>
          <div class="row"><label for="co-password">Password</label><input type="password" id="co-password" value="secret"></div>
          <div class="row"><label for="co-textarea">Notes</label><textarea id="co-textarea">Notes</textarea></div>
          <div class="row"><label for="co-number">Number</label><input type="number" id="co-number" value="1000"></div>
          <div class="row" style="width: 200px"><label for="co-color">Color</label><input type="color" id="co-color"></div>
          <div class="row"><label for="co-switch">Switch</label><input type="checkbox" switch id="co-switch" checked></div>
        </fieldset>
      </form>`

    // an app's own stylesheet, put ahead of the library's so that it can only win by its selectors and not by coming later
    const addAppStyles = (page, css) => page.evaluate(text => {
      const style = document.createElement('style')
      style.textContent = text
      document.head.prepend(style)
    }, css)

    const paddingRight = (page, selector) => page.locator(selector).evaluate(element => window.getComputedStyle(element).paddingRight)

    test('should not keep room for a clear or show password button on a field outside a dl, which never gets one', async ({ page }) => {
      await addForm(page, controlsOnlyForm)
      // the enhancement leaves it alone
      expect(await page.locator('#co-text').getAttribute('class')).toBeNull()

      for (const selector of ['#co-text', '#co-password', '#co-textarea', '#co-number']) {
        expect(await paddingRight(page, selector)).toBe('20px')
      }
      await expect(page.locator('#controls-only-form button.clear, #controls-only-form button.show')).toHaveCount(0)
    })

    test('should still keep room for the clear and show password buttons in the grid layout', async ({ page }) => {
      expect(await paddingRight(page, '#prefilled')).toBe('30px')
      expect(await paddingRight(page, '#number')).toBe('30px')
      expect(await paddingRight(page, '#password')).toBe('55px')
      expect(await page.locator('#color').evaluate(element => window.getComputedStyle(element).minWidth)).toBe('100%')
    })

    test('should not stretch a color field outside a dl to fill its container', async ({ page }) => {
      await addAppStyles(page, 'form.appForm input[type=color] { width: 50px }')
      await addForm(page, controlsOnlyForm)
      const box = await page.locator('#co-color').boundingBox()
      expect(Math.round(box.width)).toBe(50)
      expect(await paddingRight(page, '#co-color')).toBe('10px')
    })

    test('should let an ordinary app rule override a control\'s padding', async ({ page }) => {
      await addAppStyles(page, 'form.appForm input[type=number] { padding: 0 4px }')
      await addForm(page, controlsOnlyForm)
      const padding = await page.locator('#co-number').evaluate(element => {
        const style = window.getComputedStyle(element)
        return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]
      })
      expect(padding).toEqual(['0px', '4px', '0px', '4px'])
    })

    const switchColor = page => page.locator('#co-switch').evaluate(element => window.getComputedStyle(element).backgroundColor)
    const formBgColor = page => page.locator('#controls-only-form').evaluate(element => window.getComputedStyle(element).getPropertyValue('--semanticFormsFormBgColor').trim())

    test('should let a variable override on form.semanticForms win in light mode', async ({ page }) => {
      await addAppStyles(page, 'form.semanticForms { --semanticFormsSwitchOnColor: rgb(255, 0, 0) }')
      await addForm(page, controlsOnlyForm)
      expect(await switchColor(page)).toBe('rgb(255, 0, 0)')
    })

    test('should let a variable override on form.semanticForms win in dark mode', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('/fullDemo.html')
      await addAppStyles(page, 'form.semanticForms { --semanticFormsSwitchOnColor: rgb(255, 0, 0) }')
      await addForm(page, controlsOnlyForm)

      // the dark values are in force, and the override still wins over them
      expect(await formBgColor(page)).toBe('#555')
      expect(await switchColor(page)).toBe('rgb(255, 0, 0)')
    })

    test('should let a variable override on form.semanticForms win over the dark class', async ({ page }) => {
      await addAppStyles(page, 'form.semanticForms { --semanticFormsSwitchOnColor: rgb(255, 0, 0) }')
      await addForm(page, controlsOnlyForm.replace('class="semanticForms appForm"', 'class="semanticForms appForm dark"'))
      expect(await formBgColor(page)).toBe('#555')
      expect(await switchColor(page)).toBe('rgb(255, 0, 0)')
    })

    const setPageClass = (page, html, body) => page.evaluate(([html, body]) => {
      document.documentElement.className = html
      document.body.className = body
    }, [html, body])

    test('should define a page background variable for light and dark mode', async ({ page }) => {
      await addForm(page, controlsOnlyForm + '<form class="semanticForms dark" id="dark-page-bg-form"></form>')
      const pageBg = selector => page.locator(selector).evaluate(element => window.getComputedStyle(element).getPropertyValue('--semanticFormsPageBgColor').trim())
      expect(await pageBg('#controls-only-form')).toBe('#fff')
      expect(await pageBg('#dark-page-bg-form')).toBe('#000')

      // the page has one too, which goes by the class on the body, or else by the one on the html element, or else by the system
      await page.locator('#mode button').click() // has the page stop following the system, which would change its classes during the test
      for (const system of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: system })
        for (const [html, body, mode] of [['', '', system], ['light', '', 'light'], ['dark', '', 'dark'], ['', 'light', 'light'], ['', 'dark', 'dark'], ['dark', 'light', 'light'], ['light', 'dark', 'dark']]) {
          await setPageClass(page, html, body)
          expect(await pageBg('html'), `${html || 'no'} class on html, ${body || 'no'} class on body, ${system} system`).toBe(mode === 'dark' ? '#000' : '#fff')
        }
      }

      // an app's own value for the page holds inside anything with one of the classes
      await addAppStyles(page, ':root { --semanticFormsPageBgColor: #abc }')
      for (const mode of ['light', 'dark']) {
        await setPageClass(page, mode, mode)
        expect(await pageBg('body')).toBe('#abc')
      }
    })

    test('should pick a form\'s mode by the closest light or dark class, or by the system when there is none', async ({ page }) => {
      // the text color each form, table and button outside a form ends up with, which is black in light mode and white in dark mode
      const modes = () => page.locator('[data-mode]').evaluateAll(elements => elements.map(element => window.getComputedStyle(element).getPropertyValue('--semanticFormsTextColor').trim() === '#fff' ? 'dark' : 'light'))

      await addForm(page, `
        <form class="semanticForms" data-mode></form>
        <table class="semanticForms" data-mode></table>
        <button class="semanticFormsButton" data-mode>Go</button>
        <section class="dark">
          <form class="semanticForms" data-mode><table class="semanticForms" data-mode></table></form>
          <form class="semanticForms light" data-mode><table class="semanticForms" data-mode></table></form>
          <div class="light"><button class="semanticFormsButton" data-mode>Go</button></div>
        </section>
        <section class="light">
          <form class="semanticForms" data-mode></form>
          <form class="semanticForms dark" data-mode></form>
          <div class="dark"><table class="semanticForms" data-mode></table></div>
        </section>`)
      const sections = ['dark', 'dark', 'light', 'light', 'light', 'light', 'dark', 'dark']
      await page.locator('#mode button').click() // has the page stop following the system, which would change its classes during the test

      for (const system of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: system })
        await setPageClass(page, '', '')
        expect(await modes()).toEqual([system, system, system, ...sections])
        for (const mode of ['light', 'dark']) {
          await setPageClass(page, mode, '')
          expect(await modes()).toEqual([mode, mode, mode, ...sections])
          await setPageClass(page, '', mode)
          expect(await modes()).toEqual([mode, mode, mode, ...sections])
          await setPageClass(page, mode === 'light' ? 'dark' : 'light', mode)
          expect((await modes()).slice(0, 3)).toEqual([mode, mode, mode]) // the sections make more classes inside each other than are covered
        }
      }
    })

    test('should print in light mode', async ({ page }) => {
      await addForm(page, '<div class="dark"><form class="semanticForms" id="printed-form"><fieldset><legend>Printed</legend></fieldset></form></div>')
      await page.locator('#mode button').click() // has the page stop following the system, which would change its classes during the test
      const read = () => page.locator('#printed-form').evaluate(form => [window.getComputedStyle(form.querySelector('legend')).color, window.getComputedStyle(form).colorScheme])
      for (const [className, colorScheme] of [['dark', 'light'], ['', 'dark']]) { // dark because of the class, then because of the system
        await page.locator('#printed-form').evaluate((form, className) => {
          document.documentElement.className = ''
          form.parentElement.className = className
        }, className)
        await page.emulateMedia({ media: 'screen', colorScheme })
        expect(await read()).toEqual(['rgb(255, 255, 255)', 'dark'])
        await page.emulateMedia({ media: 'print', colorScheme })
        expect(await read()).toEqual(['rgb(0, 0, 0)', await page.evaluate(() => window.getComputedStyle(document.body).colorScheme)])
      }
    })

    test('should draw a light form\'s native parts light when the system is dark', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await addForm(page, '<div class="light"><form class="semanticForms" id="light-form"></form></div>')
      expect(await page.locator('#light-form').evaluate(form => window.getComputedStyle(form).colorScheme)).toBe('light')
    })

    test('should keep the select arrow centered when the input height is changed', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="select-arrow-form">
          <div><select id="arrow-default"><option>Default height</option></select></div>
          <div style="--semanticFormsInputHeight: 32px"><select id="arrow-short"><option>Shorter</option></select></div>
          <div style="--semanticFormsInputHeight: 50px"><select id="arrow-tall"><option>Taller</option></select></div>
        </form>`)

      // how far the middle of the drawn arrow sits below the middle of the select, read from the pixels in the strip at the right of the field where the arrow is drawn
      const arrowOffset = async selector => {
        const select = page.locator(selector)
        await select.scrollIntoViewIfNeeded()
        const box = await select.boundingBox()
        const shot = await page.screenshot({ clip: { x: box.x + box.width - 22, y: box.y, width: 14, height: box.height } })
        return page.evaluate(async ({ data, height }) => {
          const image = new window.Image()
          image.src = 'data:image/png;base64,' + data
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = image.width
          canvas.height = image.height
          const context = canvas.getContext('2d')
          context.drawImage(image, 0, 0)
          const pixels = context.getImageData(0, 0, image.width, image.height).data
          // weight each row by how dark it is, which finds the middle of the arrow to a fraction of a pixel despite its antialiased edges
          let weight = 0
          let sum = 0
          for (let y = 0; y < image.height; y++) {
            for (let x = 0; x < image.width; x++) {
              const index = (y * image.width + x) * 4
              const darkness = 255 - (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3
              if (darkness > 60) {
                weight += darkness
                sum += darkness * (y + 0.5)
              }
            }
          }
          return sum / weight - height / 2
        }, { data: shot.toString('base64'), height: box.height })
      }

      const height = selector => page.locator(selector).evaluate(element => element.getBoundingClientRect().height)
      expect(await height('#arrow-default')).toBe(38)
      expect(await height('#arrow-short')).toBe(32)

      // the arrow sits wherever the field happens to land on the pixel grid, which moves its antialiased edges by up to a pixel between fields. an arrow placed a fixed distance from the top is off by 3px at 32px and 6px at 50px, well clear of that
      const atDefault = await arrowOffset('#arrow-default')
      expect(Math.abs(atDefault)).toBeLessThan(2)
      expect(Math.abs(await arrowOffset('#arrow-short') - atDefault)).toBeLessThan(1.5)
      expect(Math.abs(await arrowOffset('#arrow-tall') - atDefault)).toBeLessThan(1.5)
    })
  })

  test.describe('custom layout', () => {
    // the rows of a settings form, written the recommended way: a <dl> with a <div> per field, the label in the <dt> and the control in the <dd>. the prefix keeps the ids apart when more than one copy is on the page
    const settingsRows = prefix => `
      <div class="colspan-2 col-2">
        <dt><label for="${prefix}-text">Text</label><p>A description.</p></dt>
        <dd class="align-center"><input type="text" id="${prefix}-text" name="${prefix}-text" value="Some text" required></dd>
      </div>
      <div>
        <dt><label for="${prefix}-password">Password</label></dt>
        <dd><input type="password" id="${prefix}-password" name="${prefix}-password" value="secret"></dd>
      </div>
      <div>
        <dt><label for="${prefix}-number">Number</label></dt>
        <dd>
          <input type="number" id="${prefix}-number" name="${prefix}-number" min="0" max="10" value="5">
          <p data-invalid-text>Enter a number from 0 to 10.</p>
        </dd>
      </div>
      <div>
        <dt><label for="${prefix}-textarea">Notes</label></dt>
        <dd><textarea id="${prefix}-textarea" name="${prefix}-textarea">Notes</textarea></dd>
      </div>
      <div>
        <dt><label for="${prefix}-select">Select</label></dt>
        <dd><select id="${prefix}-select" name="${prefix}-select"><option>One</option><option>Two</option></select></dd>
      </div>
      <div>
        <dt><label for="${prefix}-checkbox">Checkbox</label></dt>
        <dd><input type="checkbox" id="${prefix}-checkbox" name="${prefix}-checkbox" required></dd>
      </div>
      <div>
        <dt><label for="${prefix}-switch" title="Help text" data-show-help-icon>Switch</label></dt>
        <dd><input type="checkbox" switch id="${prefix}-switch" name="${prefix}-switch" checked></dd>
      </div>
      <div>
        <dt><label for="${prefix}-range">Range</label></dt>
        <dd><input type="range" id="${prefix}-range" name="${prefix}-range" value="30" data-display-value></dd>
      </div>
      <div>
        <dt><label for="${prefix}-color">Color</label></dt>
        <dd><input type="color" id="${prefix}-color" name="${prefix}-color"></dd>
      </div>
      <div>
        <dt><label id="${prefix}-group-label">Group</label></dt>
        <dd class="checkboxes">
          <ul aria-labelledby="${prefix}-group-label">
            <li><input type="checkbox" id="${prefix}-group-one" name="${prefix}-group"> <label for="${prefix}-group-one">One</label></li>
            <li><input type="checkbox" id="${prefix}-group-two" name="${prefix}-group"> <label for="${prefix}-group-two">Two</label></li>
          </ul>
        </dd>
      </div>
      <div>
        <dt><label for="${prefix}-with-button">With a button</label></dt>
        <dd><input type="text" id="${prefix}-with-button" name="${prefix}-with-button"><button type="button">Go</button></dd>
      </div>
      <div>
        <dt><label for="${prefix}-button">Reset</label></dt>
        <dd><button type="button" id="${prefix}-button">Reset</button></dd>
      </div>`

    // the class on the form, on a fieldset, and on a <dl>. the last two share their form with an ordinary <dl>, which has to keep the grid layout. the column classes on the fieldset and the <dl> are there to show they are ignored
    const customLayoutForms = `
      <form class="semanticForms customLayout" id="cl-form">
        <fieldset><legend>On the form</legend><dl id="cl-form-dl">${settingsRows('clf')}</dl></fieldset>
      </form>
      <form class="semanticForms" id="cl-fieldset">
        <fieldset class="customLayout colspan-3"><legend>On a fieldset</legend><dl id="cl-fieldset-dl">${settingsRows('cls')}</dl></fieldset>
        <fieldset><legend>Ordinary</legend><dl id="cl-fieldset-ordinary"><div><dt><label for="cls-ordinary">Ordinary</label></dt><dd><input type="text" id="cls-ordinary" name="cls-ordinary" value="x"></dd></div></dl></fieldset>
      </form>
      <form class="semanticForms" id="cl-dl">
        <fieldset>
          <legend>On a dl</legend>
          <dl class="customLayout colspan-2" id="cl-dl-dl">${settingsRows('cld')}</dl>
          <dl id="cl-dl-ordinary"><div><dt><label for="cld-ordinary">Ordinary</label></dt><dd><input type="text" id="cld-ordinary" name="cld-ordinary" value="x"></dd></div></dl>
        </fieldset>
      </form>`

    const variants = [['form', 'clf', '#cl-form-dl'], ['fieldset', 'cls', '#cl-fieldset-dl'], ['dl', 'cld', '#cl-dl-dl']]

    const addCustomLayoutForms = async page => {
      await addForm(page, customLayoutForms)
      for (const id of ['#cl-form', '#cl-fieldset', '#cl-dl']) await expect(page.locator(id)).toContainClass('semanticFormsActive')
    }

    const style = (page, selector, property) => page.locator(selector).evaluate((element, name) => window.getComputedStyle(element).getPropertyValue(name), property)

    for (const [where, prefix, dl] of variants) {
      test.describe(`on a ${where}`, () => {
        test('should not add, move, hide or rewrite anything around the fields', async ({ page }) => {
          await addCustomLayoutForms(page)

          // the markup is exactly as written, apart from the marker on each enhanced field, the role a switch is given where the browser does not supply one, and the sizing of a textarea
          const markup = await page.locator(dl).evaluate(element => {
            const copy = element.cloneNode(true)
            for (const field of copy.querySelectorAll('.semanticform')) {
              field.classList.remove('semanticform')
              if (!field.classList.length) field.removeAttribute('class')
            }
            for (const field of copy.querySelectorAll('[role=switch]')) field.removeAttribute('role')
            // a textarea still sizes itself to its text, which it does with inline styles and its rows
            for (const field of copy.querySelectorAll('textarea')) {
              field.removeAttribute('style')
              field.removeAttribute('rows')
            }
            return copy.innerHTML
          })
          const expected = await page.evaluate(html => {
            const template = document.createElement('template')
            template.innerHTML = `<dl>${html}</dl>`
            return template.content.firstElementChild.innerHTML
          }, settingsRows(prefix))
          expect(markup).toBe(expected)

          await expect(page.locator(dl)).not.toContainClass('floatLabelForm')
          await expect(page.locator(`${dl} .floatLabelFormAnimatedLabel, ${dl} button.clear, ${dl} button.show, ${dl} span.required, ${dl} span.help, ${dl} output, ${dl} .singleCheckbox`)).toHaveCount(0)
          await expect(page.locator(`${dl} [hidden]`)).toHaveCount(0)
          expect(await page.locator(`#${prefix}-text`).getAttribute('placeholder')).toBeNull()

          // the fields are enhanced all the same
          await expect(page.locator(`#${prefix}-text`)).toContainClass('semanticform')
        })

        test('should keep every label in its dt visible, including beside a single checkbox, a switch and a lone button', async ({ page }) => {
          await addCustomLayoutForms(page)
          for (const field of ['text', 'checkbox', 'switch', 'range', 'button']) {
            const label = page.locator(`${dl} dt label[for=${prefix}-${field}]`)
            await expect(label).toBeVisible()
            expect(await style(page, `${dl} dt label[for=${prefix}-${field}]`, 'position')).toBe('static')
            expect(await style(page, `${dl} dt label[for=${prefix}-${field}]`, 'transform')).toBe('none')
          }
          // the range keeps its label as written, with no value appended
          await page.locator(`#${prefix}-range`).fill('70')
          await expect(page.locator(`${dl} dt label[for=${prefix}-range]`)).toHaveText('Range')
        })

        test('should not lay the dl out', async ({ page }) => {
          await addCustomLayoutForms(page)
          expect(await style(page, dl, 'display')).toBe('block')
          expect(await style(page, dl, 'grid-template-columns')).toBe('none')

          for (const div of [`${dl} > div:first-child`, `${dl} > div:has(#${prefix}-button)`, `${dl} > div:has(#${prefix}-checkbox)`]) {
            expect(await style(page, div, 'display')).toBe('block')
            expect(await style(page, div, 'position')).toBe('static')
            expect(await style(page, div, 'max-width')).toBe('none')
            expect(await style(page, div, 'grid-column-start')).toBe('auto')
            expect(await style(page, div, 'grid-column-end')).toBe('auto')
          }

          for (const dd of [`${dl} dd:has(#${prefix}-text)`, `${dl} dd:has(#${prefix}-checkbox)`, `${dl} dd:has(#${prefix}-with-button)`, `${dl} dd:has(#${prefix}-button)`, `${dl} dd.checkboxes`]) {
            expect(await style(page, dd, 'display')).toBe('block')
            expect(await style(page, dd, 'position')).toBe('static')
            expect(await style(page, dd, 'margin-left')).toBe('0px')
            expect(await style(page, dd, 'padding-left')).toBe('0px')
          }

          // a lone button is not stretched to the field height, and the list of checkboxes is not given the grid's column
          expect(await style(page, `#${prefix}-button`, 'height')).not.toBe('38px')
          expect(await style(page, `${dl} dd.checkboxes ul`, 'flex-direction')).toBe('row')
        })

        test('should keep no room for a clear or show password button', async ({ page }) => {
          await addCustomLayoutForms(page)
          for (const field of ['text', 'password', 'number', 'textarea']) {
            expect(await style(page, `#${prefix}-${field}`, 'padding-right')).toBe('20px')
          }
          expect(await style(page, `#${prefix}-color`, 'padding-right')).toBe('10px')
          expect(await style(page, `#${prefix}-color`, 'min-width')).not.toBe('100%')
        })

        test('should still style the controls', async ({ page }) => {
          await addCustomLayoutForms(page)
          for (const field of ['text', 'number', 'select']) {
            const selector = `#${prefix}-${field}`
            expect(await style(page, selector, 'height')).toBe('38px')
            expect(await style(page, selector, 'border-top-left-radius')).toBe('10px')
            expect(await style(page, selector, 'border-top-width')).toBe('1px')
            expect(await style(page, selector, 'border-top-color')).toBe('rgb(192, 192, 192)')
            expect(await style(page, selector, 'background-color')).toBe('rgb(255, 255, 255)')
            expect(await style(page, selector, 'padding-left')).toBe('20px')
          }

          expect(await style(page, `#${prefix}-select`, 'appearance')).toBe('none')
          expect(await style(page, `#${prefix}-select`, 'background-image')).toContain('data:image/svg+xml')

          const switchSelector = `#${prefix}-switch`
          expect(await style(page, switchSelector, 'appearance')).toBe('none')
          expect(await style(page, switchSelector, 'width')).toBe('34px')
          expect(await style(page, switchSelector, 'height')).toBe('18px')
          expect(await style(page, switchSelector, 'background-image')).toContain('radial-gradient')
          const onColor = await page.locator(switchSelector).evaluate(element => {
            // the on color resolved the way the browser resolves it, which may be the system accent color
            const probe = document.createElement('div')
            probe.style.color = window.getComputedStyle(element).getPropertyValue('--semanticFormsSwitchOnColor')
            element.closest('form').append(probe)
            const color = window.getComputedStyle(probe).color
            probe.remove()
            return color
          })
          expect(await style(page, switchSelector, 'background-color')).toBe(onColor)

          // the switch is still a switch, and still drags
          if (!(await page.evaluate(() => 'switch' in window.HTMLInputElement.prototype))) {
            await expect(page.locator(switchSelector)).toHaveAttribute('role', 'switch')
          }
          await dragSwitch(page, page.locator(switchSelector), -30)
          await expect(page.locator(switchSelector)).not.toBeChecked()

          expect(await style(page, `#${prefix}-button`, 'background-image')).toContain('linear-gradient')
          expect(await style(page, `#${prefix}-button`, 'border-top-left-radius')).toBe('20px')

          // a field focused in a custom layout gets the same highlight as anywhere else
          await page.locator(`#${prefix}-text`).focus()
          expect(await style(page, `#${prefix}-text`, 'box-shadow')).toContain('inset')
        })

        test('should show invalid text placed beside the control', async ({ page }) => {
          await addCustomLayoutForms(page)
          const message = `${dl} dd:has(#${prefix}-number) [data-invalid-text]`
          await expect(page.locator(message)).toBeHidden()

          // the browser's own validation, once the user has changed the field
          await page.locator(`#${prefix}-number`).fill('50')
          await page.locator(`#${prefix}-number`).blur()
          await expect(page.locator(message)).toBeVisible()
          expect(await style(page, message, 'color')).toBe('rgb(255, 0, 0)')
          expect(await style(page, `#${prefix}-number`, 'border-top-color')).toBe('rgb(255, 0, 0)')

          await page.locator(`#${prefix}-number`).fill('5')
          await page.locator(`#${prefix}-number`).blur()
          await expect(page.locator(message)).toBeHidden()

          // and an invalid class the app adds itself
          await page.locator(`#${prefix}-number`).evaluate(element => element.classList.add('invalid'))
          await expect(page.locator(message)).toBeVisible()
        })
      })
    }

    test('should leave an ordinary dl beside a custom one laid out as before', async ({ page }) => {
      await addCustomLayoutForms(page)
      for (const [dl, input] of [['#cl-fieldset-ordinary', '#cls-ordinary'], ['#cl-dl-ordinary', '#cld-ordinary']]) {
        await expect(page.locator(dl)).toContainClass('floatLabelForm')
        expect(await style(page, dl, 'display')).toBe('grid')
        await expect(page.locator(`${dl} .floatLabelFormAnimatedLabel`)).toHaveCount(1)
        await expect(page.locator(`${dl} button.clear`)).toHaveCount(1)
        expect(await style(page, input, 'padding-right')).toBe('30px')
        expect(await style(page, `${dl} > div`, 'max-width')).toBe('365px')
      }
    })

    test('should leave the grid layout of the demo page as it was', async ({ page }) => {
      // a spot check of the rules the class turns off, on the page's own forms, which never use it
      const dl = page.locator('#basic_inputs dl').first()
      await expect(dl).toContainClass('floatLabelForm')
      expect(await dl.evaluate(element => window.getComputedStyle(element).display)).toBe('grid')
      expect(await style(page, '#prefilled', 'padding-right')).toBe('30px')
      expect(await page.locator('#prefilled').evaluate(element => window.getComputedStyle(element.parentNode.querySelector('label')).position)).toBe('absolute')
    })

    test('should still focus a field with its keyboard shortcut, giving the shortcut in its title rather than drawing it over the field', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms customLayout" id="cl-shortcut-form">
          <dl><div><dt><label for="cl-shortcut">Shortcut</label></dt><dd><input type="text" id="cl-shortcut" name="cl-shortcut" data-focus-key="J" data-focus-modifier="alt"></dd></div></dl>
        </form>`)
      await expect(page.locator('#cl-shortcut-form')).toContainClass('semanticFormsActive')
      await expect(page.locator('#cl-shortcut-form .focus-key')).toHaveCount(0)
      await expect(page.locator('#cl-shortcut')).toHaveAttribute('title', /J/)

      await page.keyboard.press('Alt+J')
      await expect(page.locator('#cl-shortcut')).toBeFocused()
    })

    test('should still build tabs inside a custom layout, and around one', async ({ page }) => {
      const panel = (id, name) => `<fieldset><legend>${name}</legend><dl><div><dt><label for="${id}">${name}</label></dt><dd><input type="text" id="${id}" name="${id}"></dd></div></dl></fieldset>`
      await addForm(page, `
        <form class="semanticForms customLayout" id="cl-tabs-inside">
          <div class="tabs">${panel('cl-tab-a', 'First')}${panel('cl-tab-b', 'Second')}</div>
        </form>
        <form class="semanticForms" id="cl-tabs-around">
          <div class="tabs">${panel('cl-tab-c', 'Third').replace('<fieldset>', '<fieldset class="customLayout">')}${panel('cl-tab-d', 'Fourth').replace('<fieldset>', '<fieldset class="customLayout">')}</div>
        </form>`)

      for (const [form, first, second] of [['#cl-tabs-inside', '#cl-tab-a', '#cl-tab-b'], ['#cl-tabs-around', '#cl-tab-c', '#cl-tab-d']]) {
        const tabs = page.locator(`${form} [role=tab]`)
        await expect(tabs).toHaveCount(2)
        await expect(page.locator(first)).toBeVisible()
        await expect(page.locator(second)).toBeHidden()
        await tabs.nth(1).click()
        await expect(page.locator(second)).toBeVisible()
        await expect(page.locator(first)).toBeHidden()

        // and the fields in the panels are left alone
        await expect(page.locator(`${form} .floatLabelFormAnimatedLabel, ${form} button.clear`)).toHaveCount(0)
      }
    })

    test('should not lay the dl out without javascript either', async ({ page }) => {
      // the lowFlow class gives the layout a browser without javascript gets
      await addForm(page, `
        <form class="semanticForms lowFlow customLayout" id="cl-low-flow">
          <dl>${settingsRows('cll')}</dl>
        </form>`)
      await expect(page.locator('#cl-low-flow')).toContainClass('semanticFormsActive')
      expect(await style(page, '#cl-low-flow dl', 'display')).toBe('block')
      for (const field of ['text', 'checkbox', 'switch']) {
        const label = `#cl-low-flow dt label[for=cll-${field}]`
        expect(await style(page, label, 'position')).toBe('static')
        expect(await style(page, label, 'transform')).toBe('none')
        expect(await style(page, label, 'padding-left')).toBe('0px')
      }
      expect(await style(page, '#cl-low-flow dd:has(#cll-text)', 'margin-top')).toBe('0px')
      expect(await style(page, '#cl-low-flow dt:has(+ dd #cll-text)', 'min-width')).not.toBe('250px')
      expect(await style(page, '#cll-text', 'padding-right')).toBe('20px')
      expect(await page.locator('#cl-low-flow dt label[for=cll-text]').evaluate(label => window.getComputedStyle(label, '::after').content)).toBe('none')
    })
  })

  test.describe('style scoping', () => {
    test('should not style markup outside a semanticForms element', async ({ page }) => {
      // the library's promise is that it sets no global styles, so nothing in its stylesheet should match ordinary page markup that happens to use the same elements
      const stylesheet = fs.readFileSync(path.join(process.cwd(), 'dist', 'semantic-forms.css'), 'utf8')

      const matching = await page.evaluate(async css => {
        const outside = document.createElement('div')
        outside.innerHTML = `
          <form><fieldset><legend>Legend</legend>
            <dl><dt><label for="o1">A</label></dt><dd><input id="o1"></dd></dl>
          </fieldset></form>
          <table><thead><tr class="title"><th>T</th></tr></thead><tbody><tr><td><input id="o2"></td></tr></tbody></table>
          <dd class="checkboxes"><ul><li><input type="checkbox" id="o3"><label for="o3">c</label></li></ul></dd>
          <dd class="radios"><ul><li><input type="radio" id="o5"><label for="o5">r</label></li></ul></dd>
          <menu><li><button>b</button></li></menu>
          <details><summary>s</summary><p>x</p></details>
          <p><input id="o4"><label for="o4">p</label></p>
          <section class="light"><form><p><input id="o6"><label for="o6">p</label></p></form></section>
          <section class="dark"><table><tbody><tr><td><button>b</button></td></tr></tbody></table></section>`
        document.body.append(outside)

        const sheet = new window.CSSStyleSheet()
        await sheet.replace(css)

        const hits = []
        const walk = rules => {
          for (const rule of rules) {
            if (rule.cssRules) walk(rule.cssRules)
            if (!rule.selectorText) continue
            try {
              if (outside.querySelectorAll(rule.selectorText).length) hits.push(rule.selectorText)
            } catch (error) {
              // a selector this browser cannot parse cannot match either
            }
          }
        }
        walk(sheet.cssRules)
        outside.remove()
        return [...new Set(hits)]
      }, stylesheet)

      expect(matching).toEqual([])
    })
  })

  test.describe('forms inside a shadow root', () => {
    // builds a shadow root holding a semanticForms form, and enhances it by passing the root in
    const addShadowForm = page => page.evaluate(async () => {
      const host = document.createElement('div')
      host.id = 'shadow-host'
      document.body.append(host)
      const root = host.attachShadow({ mode: 'open' })

      // a shadow root does not inherit the page's stylesheets, so the consumer adopts them
      const sheet = new window.CSSStyleSheet()
      await sheet.replace(await (await window.fetch('/css/semantic-forms-styles.css')).text())
      root.adoptedStyleSheets = [sheet]

      root.innerHTML = `
        <form class="semanticForms" id="shadow-form">
          <dl>
            <div>
              <dt><label for="shadow-field">Shadow field</label></dt>
              <dd><input type="text" id="shadow-field" name="shadow-field" required></dd>
            </div>
          </dl>
        </form>`
      window.semanticForms(root)
    })

    // the tests read through the shadow boundary, which locators cannot cross by selector alone
    const inShadow = (page, selector, read) => page.evaluate(([sel, fn]) => {
      const root = document.querySelector('#shadow-host').shadowRoot
      // eslint-disable-next-line no-new-func
      return new Function('element', 'root', `return (${fn})(element, root)`)(root.querySelector(sel), root)
    }, [selector, read.toString()])

    test('should enhance a form in the shadow root it is given', async ({ page }) => {
      await addShadowForm(page)

      expect(await inShadow(page, '#shadow-form', form => form.classList.contains('semanticFormsActive'))).toBe(true)
      expect(await inShadow(page, '#shadow-field', field => field.classList.contains('semanticform'))).toBe(true)

      // the label lookup has to happen in the shadow tree, or the field is skipped entirely
      expect(await inShadow(page, '#shadow-field', (field, root) => !!root.querySelector('label.floatLabelFormAnimatedLabel'))).toBe(true)
      expect(await inShadow(page, '#shadow-field', (field, root) => !!root.querySelector('button.clear'))).toBe(true)
    })

    test('should leave the forms in the main document working', async ({ page }) => {
      await addShadowForm(page)

      // the shadow root gets its own observer rather than replacing the document's
      await expect(page.locator('#high_flow')).toContainClass('semanticFormsActive')
      expect(await page.evaluate(() => typeof window.semanticFormsObserver)).toBe('object')
    })

    test('should follow the system\'s dark mode, or a class inside the shadow root', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await addShadowForm(page)
      const textColor = () => inShadow(page, '#shadow-form', form => window.getComputedStyle(form).getPropertyValue('--semanticFormsTextColor').trim())
      expect(await textColor()).toBe('#fff')
      await inShadow(page, '#shadow-form', form => form.classList.add('light'))
      expect(await textColor()).toBe('#000')
    })

    test('should pick up a form added to the shadow root afterward', async ({ page }) => {
      await addShadowForm(page)

      await page.evaluate(() => {
        document.querySelector('#shadow-host').shadowRoot.innerHTML += `
          <form class="semanticForms" id="shadow-form-2">
            <dl>
              <div>
                <dt><label for="shadow-field-2">Second</label></dt>
                <dd><input type="text" id="shadow-field-2" name="shadow-field-2"></dd>
              </div>
            </dl>
          </form>`
      })

      await expect.poll(() => inShadow(page, '#shadow-field-2', field => field.classList.contains('semanticform'))).toBe(true)
    })

    test('should reinitialize a form using the tree it belongs to', async ({ page }) => {
      await addShadowForm(page)

      await page.evaluate(() => {
        const root = document.querySelector('#shadow-host').shadowRoot
        root.querySelector('#shadow-form dl').insertAdjacentHTML('beforeend', `
          <div>
            <dt><label for="shadow-added">Added later</label></dt>
            <dd><input type="text" id="shadow-added" name="shadow-added"></dd>
          </div>`)
        window.semanticForms.reinitialize(root.querySelector('#shadow-form'))
      })

      expect(await inShadow(page, '#shadow-added', field => field.classList.contains('semanticform'))).toBe(true)
    })
  })

  test.describe('the reinitialize api', () => {
    test('should re-enhance a form that is passed to reinitialize', async ({ page }) => {
      // a field added to an already active form is not picked up on its own, because the mutation observer only reacts to whole forms being added to the page
      await page.evaluate(() => {
        document.querySelector('#high_flow dl').insertAdjacentHTML('beforeend', `
          <div>
            <dt><label for="reinit-field">Reinitialized field</label></dt>
            <dd><input id="reinit-field" name="reinit-field" type="text" required></dd>
          </div>`)
      })
      await expect(page.locator('#reinit-field')).not.toContainClass('semanticform')

      await page.evaluate(() => window.semanticForms.reinitialize(document.querySelector('#high_flow')))
      await expect(page.locator('#reinit-field')).toContainClass('semanticform')
      await expect(page.locator('label[for="reinit-field"].floatLabelFormAnimatedLabel span.required')).toHaveText('*')
    })

    test('should rescan for inactive forms when reinitialize is called with no arguments', async ({ page }) => {
      // with the observer disconnected, nothing enhances the new form until reinitialize runs
      await page.evaluate(() => {
        window.semanticFormsObserver.disconnect()
        document.body.insertAdjacentHTML('beforeend', `
          <form class="semanticForms" id="rescanned">
            <dl>
              <div>
                <dt><label for="rescanned-field">Rescanned field</label></dt>
                <dd><input id="rescanned-field" name="rescanned-field" type="text"></dd>
              </div>
            </dl>
          </form>`)
      })
      await expect(page.locator('#rescanned')).not.toContainClass('semanticFormsActive')

      await page.evaluate(() => window.semanticForms.reinitialize())
      await expect(page.locator('#rescanned')).toContainClass('semanticFormsActive')
      await expect(page.locator('label[for="rescanned-field"].floatLabelFormAnimatedLabel')).toBeVisible()
    })
  })

  test.describe('the reinitialize api after a shadow root', () => {
    test('should still rescan the document with no arguments once a shadow root has been enhanced', async ({ page }) => {
      await page.evaluate(() => {
        window.semanticForms(document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }))
        window.semanticFormsObserver.disconnect()
        document.body.insertAdjacentHTML('beforeend', '<form class="semanticForms" id="after-shadow"><dl><div><dt><label for="after-shadow-field">Field</label></dt><dd><input id="after-shadow-field" name="after-shadow-field" type="text"></dd></div></dl></form>')
        window.semanticForms.reinitialize()
      })
      await expect(page.locator('#after-shadow')).toContainClass('semanticFormsActive')
    })
  })

  test.describe('unsupported browsers', () => {
    test('should warn and leave forms untouched when a required feature is missing', async ({ page }) => {
      const warnings = []
      page.on('console', message => {
        if (message.type() === 'warning') warnings.push(message.text())
      })

      // getElementsByClassName is one of the features the library feature detects, and unlike the others nothing else on the demo page needs it
      await page.addInitScript(() => {
        Object.defineProperty(document, 'getElementsByClassName', { get: () => undefined })
      })
      await page.goto('/fullDemo.html')

      await expect.poll(() => warnings.some(warning => warning.includes('unsupported browser'))).toBe(true)
      await expect(page.locator('form.semanticForms').first()).not.toContainClass('semanticFormsActive')
    })
  })

  test.describe('platform specific keyboard shortcut symbols', () => {
    // the library reads navigator.platform to decide which modifier symbols to show
    const openDemoOn = async (page, platform) => {
      await page.addInitScript(value => {
        Object.defineProperty(window.navigator, 'platform', { get: () => value })
      }, platform)
      await page.goto('/fullDemo.html')
    }

    test('should use mac modifier symbols on macos', async ({ page }) => {
      await openDemoOn(page, 'MacIntel')
      const shortcuts = page.locator('#keyboard_shortcuts .focus-key kbd')
      await expect(shortcuts.nth(0)).toHaveText('⌘ P')
      await expect(shortcuts.nth(2)).toHaveText('⌥ P')

      // the default modifier resolves to command rather than control here
      await page.keyboard.press('Meta+P')
      await expect(page.locator('#custom-focus-input')).toBeFocused()
    })

    test('should fall back to the default modifier on an unrecognized platform', async ({ page }) => {
      await openDemoOn(page, 'SomeUnknownPlatform')
      // with no operating system detected the default modifier is the meta key, named in words since there is no platform symbol to show for it
      await expect(page.locator('#keyboard_shortcuts .focus-key kbd').nth(0)).toHaveText('Meta P')
    })

    test('should use windows modifier symbols on windows', async ({ page }) => {
      await openDemoOn(page, 'Win32')
      const shortcuts = page.locator('#keyboard_shortcuts .focus-key kbd')
      await expect(shortcuts.nth(0)).toHaveText('Ctrl P')
      await expect(shortcuts.nth(2)).toHaveText('⎇ P')
      await expect(shortcuts.nth(3)).toHaveText('⊞ Y')
    })
  })

  test.describe('malformed markup', () => {
    test('should report an input that has no associated label and skip it', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="unlabeled">
          <dl>
            <div>
              <dt></dt>
              <dd><input id="unlabeled-input" name="unlabeled-input" type="text"></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('without a properly associated label'))).toBe(true)
      // the input is left alone rather than being half enhanced
      await expect(page.locator('#unlabeled-input')).not.toContainClass('semanticform')
    })

    test('should report a focus key longer than one character and use its first character', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="long-key-form">
          <dl>
            <div>
              <dt><label for="long-key">Long key</label></dt>
              <dd><input id="long-key" name="long-key" type="text" data-focus-key="ABC"></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('more than one character'))).toBe(true)
      await expect(page.locator('#long-key-form .focus-key kbd')).toHaveText(/ A$/)
    })

    test('should report an unrecognized focus modifier and fall back to the default', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="bad-modifier-form">
          <dl>
            <div>
              <dt><label for="bad-modifier">Bad modifier</label></dt>
              <dd><input id="bad-modifier" name="bad-modifier" type="text" data-focus-key="Q" data-focus-modifier="bogus"></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('unrecognized modifier'))).toBe(true)
      await expect(page.locator('#bad-modifier-form .focus-key kbd')).toHaveText(/ Q$/)
    })

    test('should support a punctuation focus key with the alt modifier', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="punctuation-shortcut-form">
          <dl>
            <div>
              <dt><label for="punctuation-shortcut">Punctuation</label></dt>
              <dd><input id="punctuation-shortcut" name="punctuation-shortcut" type="text" data-focus-key="-" data-focus-modifier="alt"></dd>
            </div>
          </dl>
        </form>`)

      await expect(page.locator('#punctuation-shortcut-form .focus-key kbd')).toHaveText(/ -$/)
      await page.keyboard.press('Alt+Minus')
      await expect(page.locator('#punctuation-shortcut')).toBeFocused()
    })

    test('should report a duplicate keyboard shortcut', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="duplicate-shortcut-form">
          <dl>
            <div>
              <dt><label for="duplicate-one">First</label></dt>
              <dd><input id="duplicate-one" name="duplicate-one" type="text" data-focus-key="Z"></dd>
            </div>
            <div>
              <dt><label for="duplicate-two">Second</label></dt>
              <dd><input id="duplicate-two" name="duplicate-two" type="text" data-focus-key="Z"></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('Duplicate keyboard shortcut'))).toBe(true)
    })

    test('should report an input that is not inside a dd', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      await addForm(page, `
        <form class="semanticForms" id="no-dd-form">
          <dl>
            <dt><label for="no-dd-input">No dd</label></dt>
            <input id="no-dd-input" name="no-dd-input" type="text">
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('does not have a corresponding <dd> element'))).toBe(true)
    })

    test('should report a checkbox that is not inside a dd', async ({ page }) => {
      const errors = watchConsole(page, 'error')

      // the form deliberately has no id, so that the label is matched by "for" rather than by the "data-for" lookup a checkbox group would otherwise use
      await addForm(page, `
        <form class="semanticForms">
          <dl>
            <dt><label for="no-dd-checkbox">No dd</label></dt>
            <input id="no-dd-checkbox" name="no-dd-checkbox" type="checkbox">
          </dl>
        </form>`)

      await expect.poll(() => errors.some(error => error.includes('not inside a <dd> element'))).toBe(true)
    })

    test('should warn about an invalid [data-max-rows] value and ignore it', async ({ page }) => {
      const warnings = watchConsole(page, 'warning')

      await addForm(page, `
        <form class="semanticForms" id="bad-rows-form">
          <dl>
            <div>
              <dt><label for="bad-rows">Bad rows</label></dt>
              <dd><textarea id="bad-rows" name="bad-rows" data-max-rows="not a number">one</textarea></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => warnings.some(warning => warning.includes('data-max-rows'))).toBe(true)
    })
  })

  test.describe('unusual fields', () => {
    test('should keep enhancing a form past a file input the user cannot change', async ({ page }) => {
      const errors = []
      page.on('pageerror', error => errors.push(error.message))

      await addForm(page, `
        <form class="semanticForms" id="locked-file-form"><dl>
          <div><dt><label for="disabled-file">Disabled</label></dt><dd><input type="file" id="disabled-file" name="disabled-file" disabled></dd></div>
          <div><dt><label for="readonly-file">Read only</label></dt><dd><input type="file" id="readonly-file" name="readonly-file" readonly></dd></div>
          <div><dt><label for="after-file">After</label></dt><dd><input type="text" id="after-file" name="after-file"></dd></div>
        </dl></form>`)

      await expect(page.locator('#after-file')).toContainClass('semanticform')
      await expect(page.locator('#locked-file-form button.clear')).toHaveCount(1) // only the text field's
      expect(errors).toEqual([])
    })

    test('should enhance a single checkbox or radio whose surrounding elements have ids', async ({ page }) => {
      const errors = watchConsole(page, 'error')
      await addForm(page, `
        <form class="semanticForms" id="lone-box-form"><dl id="lone-box-list">
          <div id="lone-box-wrapper"><dt><label for="lone-box">Agree</label></dt><dd><input type="checkbox" id="lone-box" name="lone-box"></dd></div>
          <dt><label for="lone-radio">Only option</label></dt><dd><input type="radio" id="lone-radio" name="lone-radio"></dd>
        </dl></form>`)

      await expect(page.locator('#lone-box')).toContainClass('semanticform')
      await expect(page.locator('#lone-radio')).toContainClass('semanticform')
      await expect(page.locator('#lone-box').locator('..')).toContainClass('singleCheckbox')
      expect(errors.filter(error => error.includes('semantic-forms'))).toEqual([])
    })

    test('should give each field without an id its own invalid message', async ({ page }) => {
      await addForm(page, '<form class="semanticForms" id="anon-form"><p><input name="anon-one"></p><p><input name="anon-two"></p></form>')
      await expect(page.locator('#anon-form')).toContainClass('semanticFormsActive')
      await page.evaluate(() => {
        const [one, two] = document.querySelectorAll('#anon-form input')
        window.semanticForms.setInvalid(one, 'First is wrong.')
        window.semanticForms.setInvalid(two, 'Second is wrong.')
      })
      const messages = page.locator('#anon-form .semanticFormsInvalidText')
      await expect(messages).toHaveText(['First is wrong.', 'Second is wrong.'])
      const ids = await page.locator('#anon-form input').evaluateAll(inputs => inputs.map(input => input.getAttribute('aria-describedby')))
      expect(new Set(ids).size).toBe(2)

      await page.evaluate(() => window.semanticForms.clearInvalid(document.querySelector('#anon-form input')))
      await expect(messages).toHaveText(['Second is wrong.'])
    })

    test('should size a textarea that starts out hidden once it is shown, and again when its width changes', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="hidden-area-form"><div class="tabs">
          <fieldset><legend>First</legend></fieldset>
          <fieldset><legend>Second</legend><dl><div><dt><label for="hidden-area">Notes</label></dt><dd><textarea id="hidden-area" name="hidden-area">${'one\n'.repeat(7)}eight</textarea></dd></div></dl></fieldset>
        </div></form>`)
      const area = page.locator('#hidden-area')
      await expect(area).toContainClass('semanticform')

      await page.locator('#hidden-area-form [role=tab]').nth(1).click()
      await expect(area).toHaveAttribute('rows', '8')

      // one long line wraps onto more rows the narrower the field gets
      await area.fill('word '.repeat(60))
      const wide = Number(await area.getAttribute('rows'))
      await area.evaluate(field => { field.closest('dl').style.width = '200px' })
      await expect.poll(async () => Number(await area.getAttribute('rows'))).toBeGreaterThan(wide)
    })

    test('should enhance a semanticForms table added to the page on its own', async ({ page }) => {
      await addForm(page, '<table class="semanticForms" id="added-table"><tr><td>cell</td></tr></table>')
      await expect(page.locator('#added-table')).toContainClass('semanticFormsActive')
    })
  })

  test.describe('keyboard shortcuts', () => {
    test('should focus a field turned into a textarea by data-auto-grow', async ({ page }) => {
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await addForm(page, '<form class="semanticForms" id="grow-key-form"><dl><div><dt><label for="grow-key">Grows</label></dt><dd><input type="text" id="grow-key" name="grow-key" data-auto-grow data-focus-key="g"></dd></div></dl></form>')

      await expect(page.locator('#grow-key-form .focus-key')).toHaveCount(1)
      await page.keyboard.press('ControlOrMeta+G')
      await expect(page.locator('textarea#grow-key')).toBeFocused()
      expect(errors).toEqual([])
    })

    test('should honor the opt, cmd and win names for modifiers', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="alias-form"><dl>
          <div><dt><label for="opt-key">Opt</label></dt><dd><input type="text" id="opt-key" name="opt-key" data-focus-key="k" data-focus-modifier="opt"></dd></div>
          <div><dt><label for="cmd-key">Cmd</label></dt><dd><input type="text" id="cmd-key" name="cmd-key" data-focus-key="j" data-focus-modifier="cmd"></dd></div>
          <div><dt><label for="win-key">Win</label></dt><dd><input type="text" id="win-key" name="win-key" data-focus-key="h" data-focus-modifier="win"></dd></div>
        </dl></form>`)
      await expect(page.locator('#alias-form .focus-key')).toHaveCount(3)

      await page.keyboard.press('Alt+K')
      await expect(page.locator('#opt-key')).toBeFocused()
      await page.keyboard.press('Meta+J')
      await expect(page.locator('#cmd-key')).toBeFocused()
      await page.keyboard.press('Meta+H')
      await expect(page.locator('#win-key')).toBeFocused()
    })

    test('should not fire a shortcut when another modifier is held as well', async ({ page }) => {
      await addForm(page, '<form class="semanticForms" id="extra-mod-form"><dl><div><dt><label for="extra-mod">Extra</label></dt><dd><input type="text" id="extra-mod" name="extra-mod" data-focus-key="m"></dd></div></dl></form>')
      await expect(page.locator('#extra-mod-form .focus-key')).toHaveCount(1)

      await page.keyboard.press('ControlOrMeta+Alt+M')
      await expect(page.locator('#extra-mod')).not.toBeFocused()
      await page.keyboard.press('ControlOrMeta+M')
      await expect(page.locator('#extra-mod')).toBeFocused()
    })
  })

  test.describe('generated wrappers', () => {
    // returns the label of each field in a form, in the order they appear in the dom
    const fieldOrder = (page, selector) => page.evaluate(target =>
      [...document.querySelectorAll(`${target} dl > div`)].map(field => field.querySelector('dt label')?.textContent), selector)

    test('should leave fields in the order they were written', async ({ page }) => {
      // buttons are not enhanced, so nothing moves them. enhanced fields must not be moved either, or they end up ordered after everything the enhancer leaves alone
      await addForm(page, `
        <form class="semanticForms" id="ordering-form">
          <dl>
            <div>
              <dt><label for="order-first">First</label></dt>
              <dd><input type="text" id="order-first" name="order-first"></dd>
            </div>
            <div>
              <dt><label for="order-button">Button</label></dt>
              <dd><button id="order-button">Some button</button></dd>
            </div>
            <div>
              <dt><label for="order-third">Third</label></dt>
              <dd><input type="text" id="order-third" name="order-third"></dd>
            </div>
            <div>
              <dt><label for="order-submit">Submit</label></dt>
              <dd><input type="submit" id="order-submit" value="Go"></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => fieldOrder(page, '#ordering-form'))
        .toEqual(['First', 'Button', 'Third', 'Submit'])
    })

    test('should keep order when some fields are wrapped and others are not', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="mixed-ordering-form">
          <dl>
            <dt><label for="mixed-one">One</label></dt>
            <dd><input type="text" id="mixed-one" name="mixed-one"></dd>
            <div>
              <dt><label for="mixed-two">Two</label></dt>
              <dd><input type="text" id="mixed-two" name="mixed-two"></dd>
            </div>
            <dt><label for="mixed-three">Three</label></dt>
            <dd><input type="checkbox" id="mixed-three" name="mixed-three"></dd>
            <div>
              <dt><label for="mixed-four">Four</label></dt>
              <dd><button id="mixed-four">Button</button></dd>
            </div>
          </dl>
        </form>`)

      await expect.poll(() => fieldOrder(page, '#mixed-ordering-form'))
        .toEqual(['One', 'Two', 'Three', 'Four'])

      // and everything that was loose in the dl ends up inside a wrapper
      await expect(page.locator('#mixed-ordering-form dl > dt')).toHaveCount(0)
      await expect(page.locator('#mixed-ordering-form dl > dd')).toHaveCount(0)
    })

    test('should wrap a dt and dd that the author did not wrap in a div', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="unwrapped-form">
          <dl>
            <dt><label for="unwrapped-input">Unwrapped</label></dt>
            <dd><input id="unwrapped-input" name="unwrapped-input" type="text"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#unwrapped-form dl > div > dt')).toBeAttached()
      await expect(page.locator('#unwrapped-form dl > div > dd > #unwrapped-input')).toBeAttached()
    })

    test('should move a colspan class from the dd onto the generated wrapper', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="colspan-form">
          <dl>
            <dt><label for="colspan-input">Colspan</label></dt>
            <dd class="colspan-2"><input id="colspan-input" name="colspan-input" type="text"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#colspan-form dl > div')).toContainClass('colspan-2')
      await expect(page.locator('#colspan-form dd')).not.toContainClass('colspan-2')
    })

    test('should hide the generated wrapper when both the dt and dd are hidden', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="hidden-wrapper-form">
          <dl>
            <dt style="display: none;"><label for="hidden-input">Hidden</label></dt>
            <dd style="display: none;"><input id="hidden-input" name="hidden-input" type="text"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#hidden-wrapper-form dl > div')).toHaveCSS('display', 'none')
    })

    test('should wrap and mark a single checkbox that the author did not wrap in a div', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="single-checkbox-form">
          <dl>
            <dt><label for="lone-checkbox">Lone checkbox</label></dt>
            <dd><input id="lone-checkbox" name="lone-checkbox" type="checkbox"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#single-checkbox-form dl > div > dd')).toContainClass('singleCheckbox')
      await expect(page.locator('#single-checkbox-form dd label[for="lone-checkbox"]')).toBeAttached()
    })

    test('should hide the generated wrapper of a hidden single checkbox', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="hidden-checkbox-form">
          <dl>
            <dt style="display: none;"><label for="hidden-checkbox">Hidden checkbox</label></dt>
            <dd style="display: none;"><input id="hidden-checkbox" name="hidden-checkbox" type="checkbox"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#hidden-checkbox-form dl > div')).toHaveCSS('display', 'none')
    })

    test('should leave a checkbox group alone when its dd already has a label', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="labeled-group-form">
          <dl>
            <div>
              <dt><label data-for="labeled-group">Group</label></dt>
              <dd id="labeled-group">
                <label for="grouped-checkbox">Already labeled</label>
                <ul><li><input id="grouped-checkbox" name="grouped-checkbox" type="checkbox"></li></ul>
              </dd>
            </div>
          </dl>
        </form>`)

      // the existing label is reused rather than a second one being appended
      await expect(page.locator('#labeled-group > label')).toHaveCount(1)
    })

    test('should wrap and mark a single radio that the author did not wrap in a div', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="single-radio-form">
          <dl>
            <dt><label for="lone-radio">Lone radio</label></dt>
            <dd><input id="lone-radio" name="lone-radio" type="radio"></dd>
          </dl>
        </form>`)

      await expect(page.locator('#single-radio-form dl > div > dd')).toContainClass('singleRadio')
    })
  })

  test.describe('tables', () => {
    // the bottom border of each cell in a row of a table, by the row's place in its part of the table, such as 'tbody tr:last-child'
    const bottomBorders = (page, table, row) => page.locator(`${table} ${row}`).evaluate(tr => [...tr.children].map(cell => window.getComputedStyle(cell).borderBottomWidth))

    test('should draw no bottom border on the last row of a table, since the table draws its own', async ({ page }) => {
      expect(await bottomBorders(page, '#table_semantic_form_class + table', 'tbody tr:last-child')).toEqual(['0px', '0px', '0px'])
    })

    test('should draw no bottom border on the last row of a table\'s footer, and keep the one dividing its body from its footer', async ({ page }) => {
      const table = '#table_caption_footer + table'
      expect(await bottomBorders(page, table, 'tfoot tr:last-child')).toEqual(['0px', '0px'])
      expect(await bottomBorders(page, table, 'tbody tr:last-child')).toEqual(['1px', '1px'])
    })

    test('should keep a caption\'s letters clear of the edges its table is clipped to', async ({ page }) => {
      const gaps = await page.locator('#table_caption_footer + table').evaluate(table => {
        const text = document.createRange()
        text.selectNodeContents(table.querySelector('caption'))
        const letters = text.getBoundingClientRect()
        const edges = table.getBoundingClientRect()
        return { left: letters.left - edges.left, right: edges.right - letters.right }
      })
      expect(gaps.left).toBeGreaterThanOrEqual(2)
      expect(gaps.right).toBeGreaterThanOrEqual(2)
    })
  })

  test.describe('in an app', () => {
    test('should add one keyboard listener however many forms are added, and keep shortcuts working', async ({ page }) => {
      const added = await page.evaluate(async () => {
        const listeners = new Set()
        const add = document.addEventListener
        document.addEventListener = function (type, listener, options) {
          if (type === 'keydown') listeners.add(listener)
          return add.call(this, type, listener, options)
        }
        for (let i = 0; i < 5; i++) document.body.insertAdjacentHTML('beforeend', `<form class="semanticForms"><dl><div><dt><label for="leak-${i}">Leak ${i}</label></dt><dd><input type="text" id="leak-${i}" name="leak-${i}"></dd></div></dl></form>`)
        await new Promise(resolve => setTimeout(resolve, 100))
        document.addEventListener = add
        return listeners.size
      })
      // (the undo and redo listener is the same function each time, taken off and put back)
      expect(added).toBeLessThanOrEqual(1)

      await addForm(page, '<form class="semanticForms" id="later-shortcut-form"><dl><div><dt><label for="later-shortcut">Later</label></dt><dd><input type="text" id="later-shortcut" name="later-shortcut" data-focus-key="j"></dd></div></dl></form>')
      await expect(page.locator('#later-shortcut-form')).toContainClass('semanticFormsActive')
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      const modifier = await page.evaluate(() => /Mac/.test(navigator.platform) ? 'Meta' : 'Control')
      await page.keyboard.press(`${modifier}+j`)
      await expect(page.locator('#later-shortcut')).toBeFocused()
    })

    test('should not shrink a dialog, or a form holding only a button, to nothing', async ({ page }) => {
      await addForm(page, `
        <dialog id="sized-dialog"><form class="semanticForms" method="dialog"><dl><div><dt><label for="dialog-name">Name</label></dt><dd><input type="text" id="dialog-name" name="dialog-name"></dd></div></dl><menu><li><button>OK</button></li></menu></form></dialog>
        <div style="display: inline-block" id="button-holder"><form class="semanticForms"><button type="button">Clear</button></form></div>`)
      await page.evaluate(() => document.getElementById('sized-dialog').showModal())
      expect((await page.locator('#sized-dialog').boundingBox()).width).toBeGreaterThan(200)
      expect((await page.locator('#button-holder').boundingBox()).width).toBeGreaterThan(40)
    })

    test('should enhance the control of a field without an id, such as a switch', async ({ page }) => {
      const native = await page.evaluate(() => 'switch' in window.HTMLInputElement.prototype)
      await addForm(page, '<form class="semanticForms" id="idless-form"><p><label><input type="checkbox" switch class="idless-switch"> On</label></p></form>')
      await expect(page.locator('#idless-form')).toContainClass('semanticFormsActive')
      if (!native) await expect(page.locator('.idless-switch')).toHaveAttribute('role', 'switch')
      await expect(page.locator('.idless-switch')).toContainClass('semanticform')
    })

    test('should enhance a field whose id has characters a selector gives a meaning to, and the fields after it', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="odd-id-form"><dl>
          <div><dt><label for="tag:title">Title</label></dt><dd><input type="text" id="tag:title" name="title"></dd></div>
          <div><dt><label for="after-odd">After</label></dt><dd><input type="text" id="after-odd" name="after"></dd></div>
        </dl></form>`)
      await expect(page.locator('[id="tag:title"]')).toContainClass('semanticform')
      await expect(page.locator('#after-odd')).toContainClass('semanticform')
    })

    test('should write a help or required title holding quotes as it is', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="quoted-form"><dl>
          <div><dt><label for="quoted" data-asterisk-text='Say "hello" &amp; <b>wave</b>'>Quoted</label></dt><dd><input type="text" id="quoted" name="quoted" required></dd></div>
        </dl></form>`)
      await expect(page.locator('#quoted-form span.required').first()).toHaveAttribute('title', 'Say "hello" & <b>wave</b>')
    })

    test('should keep an auto-growing field\'s name, class and other attributes', async ({ page }) => {
      await addForm(page, '<form class="semanticForms" id="grow-form"><dl><div><dt><label for="grow">Grow</label></dt><dd><input type="text" id="grow" name="grow" class="mine" required maxlength="20" data-auto-grow value="hi"></dd></div></dl></form>')
      const grow = page.locator('#grow')
      await expect(grow).toHaveJSProperty('nodeName', 'TEXTAREA')
      await expect(grow).toHaveAttribute('name', 'grow')
      await expect(grow).toHaveAttribute('maxlength', '20')
      await expect(grow).toHaveAttribute('required', '')
      await expect(grow).toContainClass('mine')
      await expect(grow).toHaveValue('hi')
    })

    test('should not fire an input event as it enhances a textarea', async ({ page }) => {
      const fired = await page.evaluate(async () => {
        const events = []
        document.addEventListener('input', event => events.push(event.target.id), true)
        document.body.insertAdjacentHTML('beforeend', '<form class="semanticForms"><dl><div><dt><label for="quiet-textarea">Notes</label></dt><dd><textarea id="quiet-textarea" name="notes">some text</textarea></dd></div></dl></form>')
        await new Promise(resolve => setTimeout(resolve, 100))
        return events
      })
      expect(fired).toEqual([])
    })

    test('should mark its clear button, and fire change as well as input when it clears a field', async ({ page }) => {
      await addForm(page, '<form class="semanticForms" id="clear-form"><dl><div><dt><label for="clearable">Clearable</label></dt><dd><input type="text" id="clearable" name="clearable" value="text" data-clear-field-text="Empty it"></dd></div></dl></form>')
      const events = await trackToggleEvents(page, '#clearable')
      const clear = page.locator('#clear-form [data-semantic-forms-clear]')
      await expect(clear).toHaveCount(1)
      await clear.click()
      await expect(page.locator('#clearable')).toHaveValue('')
      expect(await events()).toEqual(['input', 'change'])
    })

    test('should mark a field invalid with a message, and clear that', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="invalid-form"><dl>
          <div><dt><label for="checked-field">Checked</label></dt><dd><input type="text" id="checked-field" name="checked-field" aria-describedby="checked-help"></dd></div>
        </dl><p id="checked-help">Help</p><div id="message-here"></div></form>`)
      await expect(page.locator('#invalid-form')).toContainClass('semanticFormsActive')
      const field = page.locator('#checked-field')
      await page.evaluate(() => window.semanticForms.setInvalid(document.getElementById('checked-field'), 'Enter a number.'))
      await expect(field).toContainClass('invalid')
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(field).toHaveAttribute('aria-describedby', 'checked-help checked-fieldSemanticFormsInvalid')
      await expect(page.locator('#checked-fieldSemanticFormsInvalid')).toHaveText('Enter a number.')
      await expect(page.locator('#checked-fieldSemanticFormsInvalid')).toBeVisible()

      // again, with somewhere else to put the message, replacing it
      await page.evaluate(() => window.semanticForms.setInvalid(document.getElementById('checked-field'), 'Enter a smaller number.'))
      await expect(page.locator('#checked-fieldSemanticFormsInvalid')).toHaveText('Enter a smaller number.')
      await page.evaluate(() => window.semanticForms.clearInvalid(document.getElementById('checked-field')))
      await expect(field).not.toContainClass('invalid')
      await expect(field).not.toHaveAttribute('aria-invalid')
      await expect(field).toHaveAttribute('aria-describedby', 'checked-help')
      await expect(page.locator('#checked-fieldSemanticFormsInvalid')).toHaveCount(0)

      await page.evaluate(() => window.semanticForms.setInvalid(document.getElementById('checked-field'), 'Elsewhere.', { messageIn: document.getElementById('message-here') }))
      await expect(page.locator('#message-here #checked-fieldSemanticFormsInvalid')).toHaveText('Elsewhere.')
    })

    test('should say a field is invalid only once the browser does, and keep aria-invalid saying what the stylesheet draws', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="user-invalid-form"><dl>
          <div><dt><label for="user-invalid-field">Email</label></dt><dd><input type="email" id="user-invalid-field" name="user-invalid-field" required></dd></div>
        </dl></form>`)
      const field = page.locator('#user-invalid-field')

      // an empty required field nobody has reached yet is not a mistake the visitor has made
      await expect(field).not.toHaveAttribute('aria-invalid')

      // nor is one they only tabbed through, which is what marking it on blur gets wrong
      await field.focus()
      await field.blur()
      await expect(field).not.toHaveAttribute('aria-invalid')

      // once they have left something behind that does not pass, it is, and the stylesheet outlines it
      await field.fill('not an email')
      await field.blur()
      expect(await field.evaluate(element => element.matches(':user-invalid'))).toBe(true)
      await expect(field).toHaveAttribute('aria-invalid', 'true')

      // and correcting it takes both away again
      await field.fill('someone@example.com')
      expect(await field.evaluate(element => element.matches(':user-invalid'))).toBe(false)
      await expect(field).not.toHaveAttribute('aria-invalid')
    })

    test('should read a help icon\'s text out with the fields it describes', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="help-form"><dl>
          <div><dt><label for="help-field" data-show-help-icon>Card</label></dt><dd><input type="text" id="help-field" name="help-field" title="The four digits on the back."></dd></div>
          <div><dt><label data-for="help-group" title="Pick as many as you like." data-show-help-icon>Toppings</label></dt>
            <dd><ul id="help-group">
              <li><input type="checkbox" name="toppings" id="help-a"> <label for="help-a">A</label></li>
              <li><input type="checkbox" name="toppings" id="help-b"> <label for="help-b">B</label></li>
            </ul></dd>
          </div>
        </dl></form>`)

      // what a screen reader reads as the field's description, which a title on the group's label never reached
      const description = selector => page.evaluate(target => {
        const input = document.querySelector(target)
        return (input.getAttribute('aria-describedby') || '').split(' ').filter(Boolean)
          .map(id => document.getElementById(id)?.textContent).join(' ')
      }, selector)

      expect(await description('#help-field')).toBe('The four digits on the back.')
      expect(await description('#help-a')).toBe('Pick as many as you like.')
      expect(await description('#help-b')).toBe('Pick as many as you like.')

      // the help icon keeps its tooltip for a mouse
      await expect(page.locator('#help-form span.help').first()).toHaveAttribute('title', /.+/)
    })

    test('should let the pointer over its controls be changed, and style a button outside a form', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="cursor-form" style="--semanticFormsCursor: default"><menu><li><button type="button" id="cursor-button">Go</button></li></menu></form>
        <button type="button" class="semanticFormsButton" id="standalone-button">Alone</button>`)
      expect(await page.locator('#cursor-button').evaluate(el => window.getComputedStyle(el).cursor)).toBe('default')
      const standalone = await page.locator('#standalone-button').evaluate(el => {
        const style = window.getComputedStyle(el)
        return { background: style.backgroundImage, radius: style.borderTopLeftRadius, cursor: style.cursor }
      })
      expect(standalone.background).toContain('linear-gradient')
      expect(standalone.radius).toBe('20px')
      expect(standalone.cursor).toBe('pointer')
    })

    test('should draw a dark form\'s native parts dark, and give the page its background color', async ({ page }) => {
      await addForm(page, '<form class="semanticForms dark" id="dark-form"><dl><div><dt><label for="dark-field">Dark</label></dt><dd><input type="date" id="dark-field" name="dark-field"></dd></div></dl></form>')
      expect(await page.locator('#dark-form').evaluate(el => window.getComputedStyle(el).colorScheme)).toBe('dark')
      expect(await page.evaluate(() => window.getComputedStyle(document.documentElement).getPropertyValue('--semanticFormsPageBgColor').trim())).not.toBe('')
    })

    test('should format a range\'s value, and keep a customLayout range\'s own output up to date', async ({ page }) => {
      await addForm(page, `
        <form class="semanticForms" id="format-form"><dl>
          <div><dt><label for="formatted">Volume</label></dt><dd><input type="range" id="formatted" name="formatted" min="0" max="100" value="50" data-display-value data-display-format="{value}%"></dd></div>
        </dl></form>
        <form class="semanticForms customLayout" id="custom-range-form"><dl>
          <div><dt><label for="custom-range">Speed</label></dt><dd><input type="range" id="custom-range" name="custom-range" min="1" max="4" value="2" data-display-value data-display-format="{value}×"> <output for="custom-range"></output></dd></div>
        </dl></form>`)
      await expect(page.locator('#format-form output')).toHaveText('50%')
      await page.locator('#formatted').fill('70')
      await expect(page.locator('#format-form output')).toHaveText('70%')
      await expect(page.locator('#custom-range-form output')).toHaveText('2×')
      await page.locator('#custom-range').fill('3')
      await expect(page.locator('#custom-range-form output')).toHaveText('3×')
    })
  })
})
