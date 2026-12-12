import { fileURLToPath } from 'url'
import path from 'path'
import TerserPlugin from 'terser-webpack-plugin'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// `npm run coverage` builds the library with istanbul counters so that the browser exposes window.__coverage__ for the tests to harvest
const coverageInstrumentation = process.argv.includes('coverage')
  ? {
      rules: [
        {
          test: /\.js$/,
          exclude: /node_modules/,
          use: '@jsdevtools/coverage-istanbul-loader'
        }
      ]
    }
  : undefined

// the same five builds are made of the library and of the tooltips, which stand alone: neither bundle includes the other
const builds = (entry, file, library) => [
  // esm
  {
    name: 'main',
    entry,
    output: {
      // development mode labels every module in the bundle with a comment naming its path, e.g. /*! ./lib/helpers.js */, which is noise to anyone reading this build and does not survive being bundled again cleanly: the /*! marks it as a license, so the minifier of a project that bundles this one moves every label out into a *.LICENSE.txt file of its own
      pathinfo: false,
      path: path.join(__dirname, 'dist'),
      filename: `${file}.mjs`,
      library: {
        type: 'module'
      },
      globalObject: 'this',
      umdNamedDefine: true
    },
    experiments: {
      outputModule: true
    },
    mode: 'development',
    devtool: 'source-map',
    optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          extractComments: false,
          terserOptions: {
            compress: {
              defaults: false,
              unused: true
            },
            mangle: false,
            format: {
              comments: 'all'
            }
          }
        })
      ]
    }
  },

  // commonjs
  {
    name: 'main',
    entry,
    output: {
      // development mode labels every module in the bundle with a comment naming its path, e.g. /*! ./lib/helpers.js */, which is noise to anyone reading this build and does not survive being bundled again cleanly: the /*! marks it as a license, so the minifier of a project that bundles this one moves every label out into a *.LICENSE.txt file of its own
      pathinfo: false,
      path: path.join(__dirname, 'dist'),
      filename: `${file}.cjs`,
      library,
      libraryTarget: 'umd',
      globalObject: 'this',
      umdNamedDefine: true
    },
    mode: 'development',
    devtool: 'source-map',
    optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          extractComments: false,
          terserOptions: {
            compress: {
              defaults: false,
              unused: true
            },
            mangle: false,
            format: {
              comments: 'all'
            }
          }
        })
      ]
    },
    // the docs site the tests run against bundles dist/semantic-forms.cjs, so this is the build that has to carry the counters for a coverage run to measure anything
    module: coverageInstrumentation
  },

  // standalone (directly includable in a <script> tag)
  {
    name: 'main',
    entry,
    output: {
      path: path.join(__dirname, 'dist'),
      filename: `${file}.js`,
      library,
      libraryTarget: 'umd',
      globalObject: 'this',
      umdNamedDefine: true
    },
    mode: 'production',
    devtool: 'source-map',
    optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          extractComments: false,
          terserOptions: {
            compress: {
              defaults: false,
              unused: true
            },
            mangle: false,
            format: {
              comments: 'all'
            }
          }
        })
      ]
    }
  },

  // esm minified
  {
    name: 'main',
    entry,
    output: {
      path: path.join(__dirname, 'dist'),
      filename: `${file}.min.mjs`,
      library: {
        type: 'module'
      }
    },
    experiments: {
      outputModule: true
    },
    mode: 'production',
    devtool: 'source-map',
    optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          extractComments: false,
          terserOptions: {
            compress: {
              defaults: true,
              unused: true
            },
            mangle: true,
            format: {
              comments: false
            }
          }
        })
      ]
    }
  },

  // standalone (directly includable in a <script> tag) minified
  {
    name: 'main',
    entry,
    output: {
      path: path.join(__dirname, 'dist'),
      filename: `${file}.min.js`,
      library,
      libraryTarget: 'umd',
      globalObject: 'this',
      umdNamedDefine: true
    },
    mode: 'production',
    devtool: 'source-map',
    optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          extractComments: false,
          terserOptions: {
            compress: {
              defaults: true,
              unused: true
            },
            mangle: true,
            format: {
              comments: false
            }
          }
        })
      ]
    }
  }
]

export default [
  ...builds('./semanticForms.js', 'semantic-forms', 'semanticForms'),
  ...builds('./semanticFormsTooltips.js', 'semantic-forms-tooltips', 'semanticFormsTooltips')
]
