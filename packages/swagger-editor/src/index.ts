import type { Context, MiddlewareHandler } from 'hono'
import type { CustomSwaggerUIOptions } from './types'

const DEFAULT_VERSION = '4.13.1'

const CDN_LINK = 'https://cdn.jsdelivr.net/npm/swagger-editor-dist'

export const MODERN_NORMALIZE_CSS: string = `
*,
::before,
::after {
    box-sizing: border-box;
}

html {
    font-family:
        system-ui,
        'Segoe UI',
        Roboto,
        Helvetica,
        Arial,
        sans-serif,
        'Apple Color Emoji',
        'Segoe UI Emoji';
    line-height: 1.15; /* 1. Correct the line height in all browsers. */
    -webkit-text-size-adjust: 100%; /* 2. Prevent adjustments of font size after orientation changes in iOS. */
    tab-size: 4; /* 3. Use a more readable tab size (opinionated). */
}

body {
    margin: 0;
}

b,
strong {
    font-weight: bolder;
}

code,
kbd,
samp,
pre {
    font-family:
        ui-monospace,
        SFMono-Regular,
        Consolas,
        'Liberation Mono',
        Menlo,
        monospace; /* 1 */
    font-size: 1em; /* 2 */
}

small {
    font-size: 80%;
}

sub,
sup {
    font-size: 75%;
    line-height: 0;
    position: relative;
    vertical-align: baseline;
}

sub {
    bottom: -0.25em;
}

sup {
    top: -0.5em;
}

table {
    border-color: currentcolor;
}

button,
input,
optgroup,
select,
textarea {
    font-family: inherit; /* 1 */
    font-size: 100%; /* 1 */
    line-height: 1.15; /* 1 */
    margin: 0; /* 2 */
}

button,
[type='button'],
[type='reset'],
[type='submit'] {
    -webkit-appearance: button;
}

legend {
    padding: 0;
}

progress {
    vertical-align: baseline;
}

::-webkit-inner-spin-button,
::-webkit-outer-spin-button {
    height: auto;
}

[type='search'] {
    -webkit-appearance: textfield; /* 1 */
    outline-offset: -2px; /* 2 */
}

::-webkit-search-decoration {
    -webkit-appearance: none;
}

::-webkit-file-upload-button {
    -webkit-appearance: button; /* 1 */
    font: inherit; /* 2 */
}

summary {
    display: list-item;
}

.Pane2 {
    overflow-y: scroll;
}
`

// A version, range or dist-tag: anything else could leave the asset URLs below,
// or point the CDN at another package with a path such as "1/../other-package"
const VERSION_PATTERN = /^[\w.^~+-]+$/

function getUrl(version?: string) {
  return `${CDN_LINK}@${version ? version : DEFAULT_VERSION}`
}

// JSON.stringify returns undefined for an object whose toJSON() does
const toScriptLiteral = (value: unknown): string =>
  (JSON.stringify(value) ?? 'undefined')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

// Source text that is an expression by itself: a function expression or an arrow function
const FUNCTION_EXPRESSION_PATTERN = /^(?:async\s*)?(?:function\b|\(|[^\s()]+\s*=>)/

// The source text of a method, such as "onComplete() {}", is only valid inside an object literal
const toFunctionExpression = (fn: unknown): string => {
  const source = String(fn)
  return FUNCTION_EXPRESSION_PATTERN.test(source) ? source : `Object.values({${source}})[0]`
}

// Like @hono/swagger-ui, plugin and preset entries are written as-is, so a string
// entry can name a browser global
const RAW_ARRAY_OPTIONS = new Set(['plugins', 'presets'])

export interface SwaggerEditorOptions extends CustomSwaggerUIOptions {
  version?: string
}

export function swaggerEditor(options: SwaggerEditorOptions = {}): MiddlewareHandler {
  const { version, ...rest } = options
  if (version && !VERSION_PATTERN.test(version)) {
    throw new Error('Invalid version: must be a swagger-editor-dist version, range or tag')
  }
  const editorOptions: CustomSwaggerUIOptions = { ...rest, layout: 'StandaloneLayout' }
  const url = getUrl(version)

  const optionString = Object.entries(editorOptions)
    .map(([key, value]) => {
      if (typeof value === 'string') {
        return `${key}:${toScriptLiteral(value)}`
      }
      if (Array.isArray(value)) {
        const items = value.map((v) => {
          if (typeof v === 'function') {
            return toFunctionExpression(v)
          }
          return typeof v === 'string' && !RAW_ARRAY_OPTIONS.has(key) ? toScriptLiteral(v) : `${v}`
        })
        return `${key}:[${items.join(', ')}]`
      }
      if (typeof value === 'function') {
        return `${key}: ${toFunctionExpression(value)}`
      }
      if (typeof value === 'object') {
        return `${key}:${toScriptLiteral(value)}`
      }

      return `${key}: ${value}`
    })
    .join(',')

  return async (c: Context) =>
    c.html(`
<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Swagger Editor</title>
        <style>
            ${MODERN_NORMALIZE_CSS}
        </style>
        <link href="${url}/swagger-editor.css" rel="stylesheet">
        <link rel="icon" type="image/png" href="${url}/favicon-32x32.png" sizes="32x32" />
        <link rel="icon" type="image/png" href="${url}/favicon-16x16.png" sizes="16x16" />
    </head>

    <body>
        <div id="swagger-editor"></div>
        <script src="${url}/swagger-editor-bundle.js"> </script>
        <script src="${url}/swagger-editor-standalone-preset.js"> </script>
        <script>
        window.onload = function() {
            const editor = SwaggerEditorBundle({
            dom_id: '#swagger-editor',
            presets: [
                SwaggerEditorStandalonePreset
            ],
            queryConfigEnabled: true,
            ${optionString}
            })
            window.editor = editor
        }
        </script>
    </body>
</html>
`)
}
