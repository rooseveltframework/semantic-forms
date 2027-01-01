// compares screenshots with the ones in the test folder. `npm run test-visual-docker` runs this in the container that rendered those
module.exports = {
  ...require('./playwright.config.js'),
  testIgnore: undefined,
  testMatch: '**/visual.spec.js',
  expect: {
    toHaveScreenshot: { threshold: 0.02 } // no pixel can differ by more than this. it is just above the noise in the rendering
  }
}
