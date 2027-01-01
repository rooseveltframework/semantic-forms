// builds the library and serves the docs site that shows it

const fs = require('fs')
const { execSync } = require('child_process')

// install the docs dependencies the first time
if (!fs.existsSync('docs/node_modules')) execSync('npm ci', { stdio: 'inherit', cwd: 'docs' })

// nyc sets NYC_CONFIG when it runs the tests for `npm run coverage`, which has built the library beforehand
if (!process.env.NYC_CONFIG) execSync('node --run build', { stdio: 'inherit' })

require('./docs/node_modules/roosevelt')({
  appDir: 'docs',
  mode: 'development', // production mode forbids eval, which the bundles that `npm run coverage` builds depend on
  htmlValidator: { enable: false } // it replaces a page that has invalid html with a report
}).startServer()
