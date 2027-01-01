module.exports = {
  makeBuildArtifacts: 'staticsOnly',
  http: {
    port: 6588
  },
  viewEngine: ['html:teddy'],
  css: {
    compiler: {
      enable: true,
      module: 'sass'
    }
  },
  js: {
    bundler: {
      enable: true,
      module: 'esbuild'
    },
    bundles: ['stylesheet-errors.js', 'semantic-forms-main.js']
  },
  copy: ['node_modules/highlight.js/styles/github-adaptive.min.css:css/highlight.js.css'] // the colors of the code samples, which follow the page's light or dark mode
}
