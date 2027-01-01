const { test, expect } = require('@playwright/test')

// compares screenshots with the ones in visual.spec.js-snapshots. these only run with playwright.visual.config.js
test.describe('visual regression', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/fullDemo.html')

    // the library measures the fonts again once they have loaded, which can move text by a pixel
    await page.evaluate(() => document.fonts.ready)
  })

  // the part of the demo page in each screenshot
  const sections = {
    basic_inputs: '#basic_inputs',
    single_field: '#single_field',
    content_sized: '#content_sized',
    col_classes: '#col_classes',
    inputs_section: '#inputs',
    select_section: '#selects',
    checkboxes_section: '#checkboxes',
    radios_section: '#radios',
    other_section: '#other',
    alignment_section: '#alignment_classes',
    keyboard_shortcuts_section: '#keyboard_shortcuts',
    table_with_inputs: '#tables',
    semantic_table: '#semantic_table + section',
    nested_fieldsets: '#nested_fieldsets',
    nested_tabs: '#nested_tabs',
    vertical_tabs: '#vertical_tab_group',
    buttons: '#buttons',
    colspan_classes: '#colspan_classes',
    p_tag_elements: '#p_tag_elements'
  }

  for (const [name, selector] of Object.entries(sections)) {
    test(`${name.replace(/_/g, ' ')} should match visually`, async ({ page }) => {
      await expect(page.locator(selector)).toHaveScreenshot(`${name}.png`)
    })
  }

  test('tabs should match visually', async ({ page }) => {
    await expect(page.locator('.tabs').first()).toHaveScreenshot('tabs.png')
  })

  test('details should match visually when opened', async ({ page }) => {
    // the third one is nested inside the second
    for (const index of [0, 1]) {
      await page.locator('#details details').nth(index).locator('summary').first().click()
    }

    // opening one animates its height, so this waits until the section has been the same height for several frames
    await page.locator('#details').evaluate(section => new Promise(resolve => {
      let last = -1
      let stable = 0

      const settle = () => {
        const height = section.getBoundingClientRect().height
        stable = height === last ? stable + 1 : 0
        last = height
        if (stable === 5) return resolve()
        window.requestAnimationFrame(settle)
      }

      window.requestAnimationFrame(settle)
    }))

    await expect(page.locator('#details')).toHaveScreenshot('details.png')
  })
})
