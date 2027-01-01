const { test, expect } = require('@playwright/test')
const fs = require('fs')
const path = require('path')

module.exports = {
  expect,

  // saves what each test covered for nyc to report, when `npm run coverage` has built the library with counters in it
  test: test.extend({
    page: async ({ page }, use, testInfo) => {
      await use(page)
      const coverage = await page.evaluate(() => window.__coverage__)
      if (!coverage) return
      const folder = path.join(process.cwd(), '.nyc_output')
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(path.join(folder, `coverage-${testInfo.testId}.json`), JSON.stringify(coverage))
    }
  }),

  // collects the console messages of one type from now on
  watchConsole: (page, type) => {
    const messages = []
    page.on('console', message => {
      if (message.type() === type) messages.push(message.text())
    })
    return messages
  },

  // collects the errors thrown on the page from now on
  watchErrors: page => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    return errors
  }
}
