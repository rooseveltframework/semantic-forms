// runs the visual tests in the official playwright container, so that everyone's screenshots are rendered the same way. arguments are passed on to playwright, such as `--update-snapshots`

const { spawnSync } = require('child_process')
const { devDependencies } = require('./package.json')

const dockerArguments = [
  'run', '--rm',
  '--volume', `${process.cwd()}:/work`,
  '--workdir', '/work',
  '--env', 'NODE_PATH=/tmp/node_modules', // where the container's own copy of esbuild is installed
  '--ipc=host' // chromium runs out of shared memory without this
]

// on linux the screenshots are owned by the user the container runs as. that user has no home folder in the container, so npm is given somewhere to write
if (process.platform === 'linux') {
  dockerArguments.push('--user', `${process.getuid()}:${process.getgid()}`)
  dockerArguments.push('--env', 'HOME=/tmp', '--env', 'npm_config_cache=/tmp/npm-cache')
}

const { error, status } = spawnSync('docker', [
  ...dockerArguments,
  `mcr.microsoft.com/playwright:v${devDependencies['@playwright/test']}-noble`, // holds the browsers of the installed playwright version
  // the installed esbuild only runs on this computer's operating system
  'sh', '-c', `npm install --prefix /tmp esbuild@${devDependencies.esbuild} && npm run test-visual -- "$@"`, 'sh', ...process.argv.slice(2)
], { stdio: 'inherit' })

if (error?.code === 'ENOENT') {
  console.error('\nThe visual regression tests run in a container and docker was not found. See the visual regression tests section of CONTRIBUTING.md for how to install it.')
  process.exit(1)
}
if (error) throw error

process.exit(status ?? 1)
