// builds the js files in dist. `npm run coverage` passes the folder of the source files that nyc has instrumented

const { buildSync } = require('esbuild')

const folder = process.argv[2] || '.'
const entries = { 'semantic-forms': 'semanticForms', 'semantic-forms-tooltips': 'semanticFormsTooltips' }

// .mjs is an es module, .cjs is for require, and .js is for a <script> tag
const formats = { mjs: 'esm', cjs: 'cjs', js: 'iife', 'min.mjs': 'esm', 'min.js': 'iife' }

for (const [file, name] of Object.entries(entries)) {
  for (const [extension, format] of Object.entries(formats)) {
    buildSync({
      entryPoints: [`${folder}/${name}.js`],
      outfile: `dist/${file}.${extension}`,
      bundle: true,
      format,
      globalName: name, // the global variable that the .js files declare
      minify: extension.startsWith('min.'),
      sourcemap: true
    })
  }
}
