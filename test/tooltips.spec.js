const { test, expect, watchConsole } = require('./helpers.js')
const path = require('path')
const fs = require('fs')

const dist = path.join(__dirname, '..', 'dist')

// opens a page that loads only the scripts it is given
//
// scripts: a list of 'forms' and 'tooltips', loaded and called in that order. either can be in it more than once
const openFixture = async (page, { scripts = [], body = '', tooltipsOptions = '' }) => {
  await page.route('**/tooltip-fixture/**', route => {
    const url = new URL(route.request().url())
    const file = url.pathname.replace('/tooltip-fixture/', '')
    if (file === 'page.html') {
      const styles = [...new Set(scripts)].map(script => `<link rel="stylesheet" href="/tooltip-fixture/${script === 'forms' ? 'semantic-forms' : 'semantic-forms-tooltips'}.css">`).join('')
      const tags = scripts.map(script => script === 'forms'
        ? '<script src="/tooltip-fixture/semantic-forms.js"></script><script>semanticForms()</script>'
        : `<script src="/tooltip-fixture/semantic-forms-tooltips.js"></script><script>semanticFormsTooltips(${tooltipsOptions})</script>`).join('')
      return route.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Tooltips</title>${styles}</head><body style="padding: 100px">${body}${tags}</body></html>` })
    }
    return route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: fs.readFileSync(path.join(dist, file)) })
  })
  await page.goto('/tooltip-fixture/page.html')
}

const tooltip = page => page.locator('#semanticFormsTooltip')
const tooltipText = page => page.locator('#semanticFormsTooltip .semanticFormsTooltipText')
const isOpen = page => page.evaluate(() => !!document.querySelector('#semanticFormsTooltip')?.matches(':popover-open'))

// to somewhere on the page with no title under it
const moveAway = page => page.mouse.move(5, 5)

const plainMarkup = `
  <button type="button" id="plain" title="Plain title">Plain</button>
  <a href="#" id="icon" title="Settings"><svg width="20" height="20"><rect width="20" height="20" /></svg></a>
  <span id="outer" title="Outer title">Outer <span id="untitled">untitled</span> <span id="silenced" title="">silenced</span></span>
  <div data-no-tooltip><button type="button" id="skipped" title="Skipped title">Skipped</button></div>
  <p><span id="truncated" title="Long text that is cut short" data-tooltip-if-truncated style="display: inline-block; width: 60px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">Long text that is cut short</span></p>
  <p><span id="fits" title="Fits" data-tooltip-if-truncated style="display: inline-block">Fits</span></p>`

const formMarkup = `
  <form class="semanticForms" id="form"><dl>
    <div><dt><label for="password">Password</label></dt><dd><input type="password" id="password" name="password" value="secret"></dd></div>
    <div><dt><label for="name">Name</label></dt><dd><input type="text" id="name" name="name" value="Ada" title="Your full name"></dd></div>
  </dl></form>`

test.describe('tooltips', () => {
  test.describe('alone, on plain markup', () => {
    test.beforeEach(async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], body: plainMarkup })
    })

    test('should do nothing to the page until an element is hovered', async ({ page }) => {
      await expect(tooltip(page)).toHaveCount(0)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
      await expect(page.locator('#icon')).not.toHaveAttribute('aria-label')
    })

    test('should show the title in a tooltip and put the title back when the pointer leaves', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      await expect(tooltipText(page)).toHaveText('Plain title')
      await expect(tooltip(page)).toHaveAttribute('role', 'tooltip')
      await expect(page.locator('#plain')).not.toHaveAttribute('title')
      await expect(page.locator('#plain')).toHaveAttribute('aria-describedby', 'semanticFormsTooltip')

      await moveAway(page)
      await expect.poll(() => isOpen(page)).toBe(false)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
      await expect(page.locator('#plain')).not.toHaveAttribute('aria-describedby')
    })

    test('should show on keyboard focus and put the title back on blur', async ({ page }) => {
      await page.keyboard.press('Tab')
      await expect(page.locator('#plain')).toBeFocused()
      await expect(tooltipText(page)).toHaveText('Plain title')
      await expect(page.locator('#plain')).not.toHaveAttribute('title')
      await page.keyboard.press('Tab')
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
    })

    test('should keep the title off after a click until the pointer leaves, so the browser\'s own tooltip doesn\'t appear', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      await page.mouse.down()
      await page.mouse.up()
      await expect.poll(() => isOpen(page)).toBe(false)
      await page.waitForTimeout(300)
      await expect(page.locator('#plain')).not.toHaveAttribute('title')

      // nor does the tooltip come back while the pointer stays
      const box = await page.locator('#plain').boundingBox()
      await page.mouse.move(box.x + 3, box.y + 3)
      expect(await isOpen(page)).toBe(false)

      await moveAway(page)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
    })

    test('should keep the title off after escape until the pointer leaves', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect.poll(() => isOpen(page)).toBe(false)
      await expect(page.locator('#plain')).not.toHaveAttribute('title')
      await moveAway(page)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
    })

    test('should keep the accessible name of an icon link whose only name is its title', async ({ page }) => {
      await expect(page.locator('#icon')).toHaveAccessibleName('Settings')
      await page.locator('#icon').hover()
      await expect(tooltipText(page)).toHaveText('Settings')
      await expect(page.locator('#icon')).not.toHaveAttribute('title')
      await expect(page.locator('#icon')).toHaveAccessibleName('Settings')

      // its name is already the tooltip's text, so that is not its description too
      await expect(page.locator('#icon')).not.toHaveAttribute('aria-describedby')

      await moveAway(page)
      await expect(page.locator('#icon')).toHaveAttribute('title', 'Settings')
      await expect(page.locator('#icon')).not.toHaveAttribute('aria-label')
      await expect(page.locator('#icon')).toHaveAccessibleName('Settings')
    })

    test('should not give an aria-label to an element that has a name of its own', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      await expect(page.locator('#plain')).not.toHaveAttribute('aria-label')
      await expect(page.locator('#plain')).toHaveAccessibleName('Plain')
    })

    test('should show an outer element\'s title over an untitled part of it, and none over an empty title', async ({ page }) => {
      await page.locator('#untitled').hover()
      await expect(tooltipText(page)).toHaveText('Outer title')
      await page.locator('#silenced').hover()
      await expect.poll(() => isOpen(page)).toBe(false)
      await expect(page.locator('#outer')).toHaveAttribute('title', 'Outer title')
    })

    test('should leave titles inside data-no-tooltip alone', async ({ page }) => {
      await page.locator('#skipped').hover()
      await page.waitForTimeout(100)
      await expect(tooltip(page)).toHaveCount(0)
      await expect(page.locator('#skipped')).toHaveAttribute('title', 'Skipped title')
    })

    test('should show data-tooltip-if-truncated text only when it was cut short', async ({ page }) => {
      await page.locator('#fits').hover()
      await page.waitForTimeout(100)
      expect(await isOpen(page)).toBe(false)
      // its title is still off, so that the browser does not show it
      await expect(page.locator('#fits')).not.toHaveAttribute('title')
      await page.locator('#truncated').hover()
      await expect(tooltipText(page)).toHaveText('Long text that is cut short')
      await expect(page.locator('#fits')).toHaveAttribute('title', 'Fits')
    })

    test('should show a title changed after load', async ({ page }) => {
      await page.evaluate(() => document.getElementById('plain').setAttribute('title', 'Changed title'))
      await page.locator('#plain').hover()
      await expect(tooltipText(page)).toHaveText('Changed title')
    })

    test('should follow a title set while the tooltip shows, and keep it when the pointer leaves', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltipText(page)).toHaveText('Plain title')
      await page.evaluate(() => { document.getElementById('plain').title = 'Set while showing' })
      await expect(tooltipText(page)).toHaveText('Set while showing')
      await expect(page.locator('#plain')).not.toHaveAttribute('title')
      await moveAway(page)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Set while showing')
    })

    test('should hide when a script empties the title', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      await page.evaluate(() => { document.getElementById('plain').title = '' })
      await expect.poll(() => isOpen(page)).toBe(false)
    })

    test('should hide when its element is removed', async ({ page }) => {
      await page.keyboard.press('Tab')
      await expect(tooltipText(page)).toHaveText('Plain title')
      await page.evaluate(() => document.getElementById('plain').remove())
      await expect.poll(() => isOpen(page)).toBe(false)
    })

    test('should keep the line breaks in a title', async ({ page }) => {
      await page.evaluate(() => { document.getElementById('plain').title = 'One\nTwo' })
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toBeVisible()
      expect(await tooltipText(page).evaluate(text => text.innerText)).toBe('One\nTwo')
    })

    test('should report an unrecognized placement and use the default, and suggest a misspelled attribute', async ({ page }) => {
      const errors = watchConsole(page, 'error')
      const warnings = watchConsole(page, 'warning')
      await page.evaluate(() => {
        document.getElementById('plain').setAttribute('data-tooltip-placement', 'botom')
        document.getElementById('icon').setAttribute('data-tooltip-placment', 'bottom')
      })
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toHaveAttribute('data-placement', 'top')
      expect(errors).toEqual([expect.stringContaining('unrecognized tooltip placement, "botom". It should be one of: top, bottom, left, right.')])
      await page.locator('#icon').hover()
      await expect.poll(() => warnings).toEqual([expect.stringContaining('Did you mean "data-tooltip-placement"?')])
    })

    test('should keep an aria-describedby id added while the tooltip shows', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(page.locator('#plain')).toHaveAttribute('aria-describedby', 'semanticFormsTooltip')
      await page.evaluate(() => document.getElementById('plain').setAttribute('aria-describedby', 'semanticFormsTooltip mine'))
      await moveAway(page)
      await expect(page.locator('#plain')).toHaveAttribute('aria-describedby', 'mine')
    })

    test('should be in the page\'s light or dark mode', async ({ page }) => {
      await page.locator('#plain').hover()
      const color = () => tooltipText(page).evaluate(text => window.getComputedStyle(text).color)
      for (const system of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: system })
        for (const [html, body, mode] of [['', '', system], ['light', '', 'light'], ['dark', '', 'dark'], ['', 'light', 'light'], ['', 'dark', 'dark'], ['dark', 'light', 'light'], ['light', 'dark', 'dark']]) {
          await page.evaluate(([html, body]) => {
            document.documentElement.className = html
            document.body.className = body
          }, [html, body])
          expect(await color(), `${html || 'no'} class on html, ${body || 'no'} class on body, ${system} system`).toBe(mode === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)') // the opposite of the page's
        }
      }
    })

    test('should append one tooltip element to the body however many tooltips show', async ({ page }) => {
      await page.locator('#plain').hover()
      await page.locator('#icon').hover()
      await page.locator('#untitled').hover()
      await expect(tooltip(page)).toHaveCount(1)
      expect(await tooltip(page).evaluate(element => element.parentElement === document.body)).toBe(true)
    })

    test('should fade out while staying drawn', async ({ page }) => {
      await page.locator('#plain').hover()
      await expect(tooltip(page)).toHaveCSS('opacity', '1')
      await moveAway(page)
      const fading = await tooltip(page).evaluate(element => ({ open: element.matches(':popover-open'), opacity: parseFloat(window.getComputedStyle(element).opacity) }))
      expect(fading.open).toBe(false)

      // a browser that cannot transition overlay hides the popover at once
      const overlay = await page.evaluate(() => window.CSS.supports('overlay: auto'))
      if (overlay) expect(fading.opacity).toBeGreaterThan(0)
    })

    test('should point the arrow at its element when the tooltip is pushed in from the edge of the window', async ({ page }) => {
      await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button type="button" id="edgy" title="A long title that will not fit centered over a button this close to the edge" style="position: absolute; top: 200px; left: 40px">E</button>'))
      await page.locator('#edgy').hover()
      await expect(tooltip(page)).toHaveCSS('opacity', '1')
      const { arrow, element, box } = await page.evaluate(() => {
        const box = document.querySelector('#semanticFormsTooltip .semanticFormsTooltipBox')
        const rect = box.getBoundingClientRect()
        const element = document.getElementById('edgy').getBoundingClientRect()
        return { arrow: rect.left + parseFloat(window.getComputedStyle(box, '::after').left) + 8, element: element.left + element.width / 2, box: rect.left + rect.width / 2 }
      })
      // the middle of the tooltip is well to the right of the button
      expect(box - element).toBeGreaterThan(50)
      expect(Math.abs(arrow - element)).toBeLessThan(2)
    })

    for (const placement of ['bottom', 'left', 'right']) {
      test(`should place a tooltip ${placement === 'bottom' ? 'below' : `on the ${placement} of`} its element when asked`, async ({ page }) => {
        await page.evaluate(placement => document.getElementById('plain').setAttribute('data-tooltip-placement', placement), placement)
        await page.locator('#plain').hover()
        await expect(tooltip(page)).toHaveCSS('opacity', '1')
        const [box, element] = await Promise.all([page.locator('#semanticFormsTooltip .semanticFormsTooltipBox').boundingBox(), page.locator('#plain').boundingBox()])
        if (placement === 'bottom') expect(box.y).toBeGreaterThanOrEqual(element.y + element.height)
        if (placement === 'left') expect(box.x + box.width).toBeLessThanOrEqual(element.x)
        if (placement === 'right') expect(box.x).toBeGreaterThanOrEqual(element.x + element.width)
        await expect(tooltip(page)).toHaveAttribute('data-side', placement)
      })
    }
  })

  test.describe('flipping for lack of room', () => {
    const body = '<button type="button" id="edge" title="No room above" style="position: absolute; top: 0; left: 200px">Edge</button>'

    test('should flip below and turn the arrow to point up', async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], body })
      await page.locator('#edge').hover()
      await expect(tooltip(page)).toHaveCSS('opacity', '1')
      const [box, element] = await Promise.all([page.locator('#semanticFormsTooltip .semanticFormsTooltipBox').boundingBox(), page.locator('#edge').boundingBox()])
      expect(box.y).toBeGreaterThanOrEqual(element.y + element.height)

      // where css can turn the arrow around, data-side stays the side asked for
      const anchored = await page.evaluate(() => window.CSS.supports('container-type: anchored'))
      await expect(tooltip(page)).toHaveAttribute('data-side', anchored ? 'top' : 'bottom')
      const arrow = await page.locator('#semanticFormsTooltip .semanticFormsTooltipBox').evaluate(element => {
        const style = window.getComputedStyle(element, '::after')
        return { up: style.borderBottomColor, down: style.borderTopColor }
      })
      expect(arrow.up).not.toBe('rgba(0, 0, 0, 0)')
      expect(arrow.down).toBe('rgba(0, 0, 0, 0)')
    })

    test('should measure the side in a browser without anchored container queries', async ({ page }) => {
      await page.addInitScript(() => {
        const supports = window.CSS.supports.bind(window.CSS)
        window.CSS.supports = (...args) => /container-type:\s*anchored/.test(args.join(':')) ? false : supports(...args)
      })
      await openFixture(page, { scripts: ['tooltips'], body })
      await page.locator('#edge').hover()
      await expect(tooltip(page)).toHaveAttribute('data-side', 'bottom')
    })
  })

  test.describe('in a modal dialog', () => {
    test('should draw the tooltip above the dialog', async ({ page }) => {
      await openFixture(page, {
        scripts: ['tooltips'],
        body: '<dialog id="dialog" style="width: 400px; height: 300px; padding: 0; border: none; background: #fff"><button type="button" id="in-dialog" title="Above the dialog" style="margin: 150px 0 0 150px">In a dialog</button></dialog>'
      })
      await page.evaluate(() => document.getElementById('dialog').showModal())
      await page.locator('#in-dialog').hover()
      await expect(tooltip(page)).toHaveCSS('opacity', '1')
      await expect(page.locator('#semanticFormsTooltip .semanticFormsTooltipFrame')).toHaveCSS('opacity', '1')

      // a pixel in the box's padding, which is only the tooltip's color if the tooltip is above the dialog
      const box = await page.locator('#semanticFormsTooltip .semanticFormsTooltipBox').boundingBox()
      const shot = await page.screenshot({ clip: { x: Math.round(box.x) + 5, y: Math.round(box.y) + 2, width: 1, height: 1 } })
      const pixel = await page.evaluate(async data => {
        const image = new window.Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0)
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      }, shot.toString('base64'))
      for (const channel of pixel) expect(Math.abs(channel - 0x33)).toBeLessThan(16)
    })
  })

  test.describe('turning them on', () => {
    test('should set up once however many times it is called, and however many copies are loaded', async ({ page }) => {
      await page.addInitScript(() => {
        window.pointeroverListeners = 0
        const add = document.addEventListener
        document.addEventListener = function (type, ...rest) {
          if (type === 'pointerover') window.pointeroverListeners++
          return add.call(this, type, ...rest)
        }
      })
      await openFixture(page, { scripts: ['tooltips', 'tooltips'], body: plainMarkup })
      await page.evaluate(() => window.semanticFormsTooltips())
      expect(await page.evaluate(() => window.pointeroverListeners)).toBe(1)
      await page.locator('#plain').hover()
      await expect(tooltipText(page)).toHaveText('Plain title')
      await expect(tooltip(page)).toHaveCount(1)
    })

    test('should limit the tooltips to a container when given one', async ({ page }) => {
      await openFixture(page, {
        scripts: ['tooltips'],
        tooltipsOptions: '{ root: document.getElementById(\'inside\') }',
        body: '<div id="inside"><button type="button" id="in" title="Inside">In</button></div><button type="button" id="out" title="Outside">Out</button>'
      })
      await page.locator('#out').hover()
      await page.waitForTimeout(100)
      await expect(tooltip(page)).toHaveCount(0)
      await expect(page.locator('#out')).toHaveAttribute('title', 'Outside')
      await page.locator('#in').hover()
      await expect(tooltipText(page)).toHaveText('Inside')
    })

    test('should leave titles to the browser where popovers or anchor positioning are missing', async ({ page }) => {
      await page.addInitScript(() => {
        const supports = window.CSS.supports.bind(window.CSS)
        window.CSS.supports = (...args) => /anchor-name/.test(args.join(':')) ? false : supports(...args)
      })
      await openFixture(page, { scripts: ['tooltips'], body: plainMarkup })
      await page.locator('#plain').hover()
      await page.waitForTimeout(100)
      await expect(tooltip(page)).toHaveCount(0)
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
    })
  })

  test.describe('options', () => {
    test('should wait for the delay before showing, with the title off meanwhile, and show nothing if the pointer leaves first', async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], tooltipsOptions: '{ delay: 400 }', body: plainMarkup })
      await page.locator('#plain').hover()
      await expect(page.locator('#plain')).not.toHaveAttribute('title')
      await page.waitForTimeout(150)
      expect(await isOpen(page)).toBe(false)
      await expect.poll(() => isOpen(page)).toBe(true)
      await expect(tooltipText(page)).toHaveText('Plain title')

      await moveAway(page)
      await page.locator('#icon').hover()
      await page.waitForTimeout(150)
      await moveAway(page)
      await expect(page.locator('#icon')).toHaveAttribute('title', 'Settings')
      await page.waitForTimeout(400)
      expect(await isOpen(page)).toBe(false)
    })

    test('should warn about an option it does not know', async ({ page }) => {
      const warnings = watchConsole(page, 'warning')
      await openFixture(page, { scripts: ['tooltips'], tooltipsOptions: '{ dely: 400 }', body: plainMarkup })
      await expect.poll(() => warnings).toEqual([expect.stringContaining('unknown tooltip option, "dely". It should be one of: root, delay, skip.')])
    })

    test('should show nothing if a script empties the title during the delay', async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], tooltipsOptions: '{ delay: 300 }', body: plainMarkup })
      await page.locator('#plain').hover()
      await page.evaluate(() => { document.getElementById('plain').title = '' })
      await page.waitForTimeout(500)
      expect(await isOpen(page)).toBe(false)
    })

    test('should wait for the delay on keyboard focus too, and show nothing if focus leaves first', async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], tooltipsOptions: '{ delay: 400 }', body: plainMarkup })
      await page.keyboard.press('Tab')
      await page.waitForTimeout(150)
      expect(await isOpen(page)).toBe(false)
      await expect.poll(() => isOpen(page)).toBe(true)
      await page.keyboard.press('Tab')
      await expect(page.locator('#plain')).toHaveAttribute('title', 'Plain title')
      await page.waitForTimeout(150)
      await page.keyboard.press('Shift+Tab')
      await page.waitForTimeout(150)
      await page.keyboard.press('Tab')
      await page.waitForTimeout(500)
      // focus is on the icon link now, and the button's tooltip never showed
      await expect(tooltipText(page)).toHaveText('Settings')
    })

    test('should leave elements matching skip to the browser', async ({ page }) => {
      await openFixture(page, { scripts: ['forms', 'tooltips'], tooltipsOptions: '{ skip: \'[data-semantic-forms-clear]\' }', body: formMarkup })
      await page.locator('#name').hover()
      await expect(tooltipText(page)).toHaveText('Your full name')
      await page.locator('#semanticFormsClearButton_name').hover()
      await expect.poll(() => isOpen(page)).toBe(false)
      await expect(page.locator('#semanticFormsClearButton_name')).toHaveAttribute('title', 'Clear field')
    })
  })

  test.describe('on a touchscreen', () => {
    test.use({ hasTouch: true })

    test('should show and hide on a tap, without waiting for the delay, and hide on a tap elsewhere', async ({ page }) => {
      await openFixture(page, { scripts: ['tooltips'], tooltipsOptions: '{ delay: 5000 }', body: plainMarkup })
      const button = page.locator('#plain')
      await button.tap()
      await expect.poll(() => isOpen(page)).toBe(true)
      await expect(tooltipText(page)).toHaveText('Plain title')
      await button.tap()
      await expect.poll(() => isOpen(page)).toBe(false)
      await expect(button).toHaveAttribute('title', 'Plain title')

      await button.tap()
      await expect.poll(() => isOpen(page)).toBe(true)
      await page.touchscreen.tap(5, 5)
      await expect.poll(() => isOpen(page)).toBe(false)
    })
  })

  test.describe('semantic-forms alone', () => {
    test('should leave its titles to the browser', async ({ page }) => {
      await openFixture(page, { scripts: ['forms'], body: formMarkup })
      await expect(page.locator('#form')).toContainClass('semanticFormsActive')
      const toggle = page.locator('#semanticFormsShowButton_password')
      await page.locator('#password').hover()
      await toggle.hover()
      await page.waitForTimeout(100)
      await expect(tooltip(page)).toHaveCount(0)
      await expect(toggle).toHaveAttribute('title', 'Show password')
    })
  })

  for (const scripts of [['forms', 'tooltips'], ['tooltips', 'forms']]) {
    test.describe(`with semantic-forms, ${scripts[0]} first`, () => {
      test.beforeEach(async ({ page }) => {
        await openFixture(page, { scripts, body: formMarkup })
        await expect(page.locator('#form')).toContainClass('semanticFormsActive')
      })

      test('should show the titles semantic-forms sets', async ({ page }) => {
        await page.locator('#name').hover()
        await expect(tooltipText(page)).toHaveText('Your full name')
        await page.locator('#semanticFormsClearButton_name').hover()
        await expect(tooltipText(page)).toHaveText('Clear field')
      })

      test('should follow the password toggle\'s title on each click', async ({ page }) => {
        const toggle = page.locator('#semanticFormsShowButton_password')
        await page.locator('#password').hover()
        await toggle.hover()
        await expect(tooltipText(page)).toHaveText('Show password')

        await toggle.click()
        await expect.poll(() => isOpen(page)).toBe(false)
        await expect(page.locator('#password')).toHaveAttribute('type', 'text')
        // the click set the title again, and it is off while the pointer is there
        await page.waitForTimeout(100)
        await expect(toggle).not.toHaveAttribute('title')

        await moveAway(page)
        await expect(toggle).toHaveAttribute('title', 'Hide password')
        await page.locator('#password').hover()
        await toggle.hover()
        await expect(tooltipText(page)).toHaveText('Hide password')

        await toggle.click()
        await moveAway(page)
        await page.locator('#password').hover()
        await toggle.hover()
        await expect(tooltipText(page)).toHaveText('Show password')
      })

      test('should keep a validation message\'s aria-describedby id added while a tooltip shows', async ({ page }) => {
        await page.locator('#name').hover()
        await expect(tooltipText(page)).toHaveText('Your full name')
        await expect(page.locator('#name')).toHaveAttribute('aria-describedby', 'semanticFormsTooltip')
        await page.evaluate(() => window.semanticForms.setInvalid(document.getElementById('name'), 'That name is taken.'))
        await expect(page.locator('#name')).toHaveAttribute('aria-describedby', 'semanticFormsTooltip nameSemanticFormsInvalid')
        await moveAway(page)
        await expect.poll(() => isOpen(page)).toBe(false)
        await expect(page.locator('#name')).toHaveAttribute('aria-describedby', 'nameSemanticFormsInvalid')
        await expect(page.locator('#name')).toHaveAttribute('title', 'Your full name')
      })

      test('should show tooltips in a form added after load', async ({ page }) => {
        await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<form class="semanticForms" id="later"><dl><div><dt><label for="later-field">Later</label></dt><dd><input type="text" id="later-field" name="later-field" value="x" data-clear-field-text="Empty it"></dd></div></dl></form>'))
        await expect(page.locator('#later')).toContainClass('semanticFormsActive')
        await page.locator('#later-field').hover()
        await page.locator('#semanticFormsClearButton_later-field').hover()
        await expect(tooltipText(page)).toHaveText('Empty it')
      })
    })
  }

  test.describe('the docs page', () => {
    test('should show tooltips in the demo and leave titles elsewhere alone', async ({ page }) => {
      await page.goto('/tooltips.html')
      await page.locator('#tooltips-demo button[title="A tooltip below"]').hover()
      await expect(tooltipText(page)).toHaveText('A tooltip below')
      await page.locator('#mode button').hover()
      await expect.poll(() => isOpen(page)).toBe(false)
    })
  })
})
