module.exports = {
  timeout: 60000,
  fullyParallel: true,
  testIgnore: '**/visual.spec.js', // these run with playwright.visual.config.js
  use: { baseURL: 'http://localhost:6588' },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' }
    },
    {
      name: 'firefox',
      use: { browserName: 'firefox' }
    }
  ],
  reporter: 'line',
  webServer: {
    command: 'node dev-server.js',
    url: 'http://localhost:6588',
    timeout: 300000, // the first run installs the docs dependencies
    reuseExistingServer: !process.env.CI,
    stderr: 'pipe'
  }
}
