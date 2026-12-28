import { Hono } from 'hono'
import type { SwaggerEditorOptions } from '.'
import { swaggerEditor } from '.'

type EditorConfig = { [K in keyof SwaggerEditorOptions]?: unknown }

// Stands in for the browser global of the same name
const standalonePreset = () => ({})

// Runs the page's inline script with stubbed globals and returns the config
// passed to SwaggerEditorBundle, so each test checks the options survive as JavaScript.
const renderEditorConfig = async (options: SwaggerEditorOptions): Promise<EditorConfig> => {
  const app = new Hono()
  app.get('/', swaggerEditor(options))
  const html = await (await app.request('/')).text()

  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
  if (script === undefined) {
    throw new Error('inline script not found')
  }

  const window: { onload?: () => void } = {}
  let config: EditorConfig | undefined
  const SwaggerEditorBundle = (c: EditorConfig) => {
    config = c
    return {}
  }
  // the script is the page this package rendered for the test's own options
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const runScript = new Function(
    'window',
    'SwaggerEditorBundle',
    'SwaggerEditorStandalonePreset',
    script
  ) as (
    w: typeof window,
    bundle: typeof SwaggerEditorBundle,
    preset: typeof standalonePreset
  ) => void
  runScript(window, SwaggerEditorBundle, standalonePreset)
  window.onload?.()

  if (config === undefined) {
    throw new Error('SwaggerEditorBundle was not called')
  }
  return config
}

describe('Swagger Editor option rendering', () => {
  it('renders string arrays as arrays', async () => {
    const config = await renderEditorConfig({ supportedSubmitMethods: ['get', 'post'] })

    expect(config.supportedSubmitMethods).toEqual(['get', 'post'])
  })

  it('renders an empty array as an empty array', async () => {
    const config = await renderEditorConfig({ supportedSubmitMethods: [] })

    expect(config.supportedSubmitMethods).toEqual([])
  })

  it('renders plugin arrays as arrays', async () => {
    const plugin = () => ({})
    const config = await renderEditorConfig({ plugins: [plugin] })

    expect(Array.isArray(config.plugins)).toBe(true)
    expect(config.plugins).toHaveLength(1)
  })

  it('writes string presets as-is so they can name a browser global', async () => {
    const config = await renderEditorConfig({
      presets: ['SwaggerEditorStandalonePreset'] as never,
    })

    expect(config.presets).toEqual([standalonePreset])
  })

  it.each([
    ['a single quote', "/doc?name=o'reilly"],
    ['a backslash', '/doc?path=C:\\temp'],
    ['a line break', '/doc\n'],
    ['a closing script tag', '/doc#</script><p>end</p>'],
  ])('keeps a string option containing %s', async (_, url) => {
    const config = await renderEditorConfig({ url })

    expect(config.url).toBe(url)
  })

  it('keeps an object option containing a closing script tag', async () => {
    const spec = {
      openapi: '3.0.0',
      info: { title: 'API', version: '1.0.0', description: '</script><b>bold</b>' },
      paths: {},
    }
    const config = await renderEditorConfig({ spec })

    expect(config.spec).toEqual(spec)
  })

  it('keeps an object option that serializes to undefined', async () => {
    const config = await renderEditorConfig({ spec: { toJSON: () => undefined } })

    expect(config.spec).toBeUndefined()
  })

  it('keeps boolean, number and function options', async () => {
    const config = await renderEditorConfig({
      deepLinking: true,
      maxDisplayedTags: 5,
      onComplete: () => undefined,
    })

    expect(config.deepLinking).toBe(true)
    expect(config.maxDisplayedTags).toBe(5)
    expect(typeof config.onComplete).toBe('function')
    expect(config.layout).toBe('StandaloneLayout')
  })

  it.each([
    [
      'a method',
      {
        onComplete() {
          return 'done'
        },
      },
    ],
    [
      'an async method',
      {
        async onComplete() {
          return await Promise.resolve('done')
        },
      },
    ],
    [
      'a function expression',
      {
        onComplete: function () {
          return 'done'
        },
      },
    ],
    ['an async arrow function', { onComplete: async () => await Promise.resolve('done') }],
  ])('keeps a function option written as %s', async (_, options) => {
    const config = await renderEditorConfig(options)

    expect(await (config.onComplete as () => unknown)()).toBe('done')
  })

  it('keeps the parameters of a method option', async () => {
    const config = await renderEditorConfig({
      operationsSorter(a, b) {
        return a.length - b.length
      },
    })

    expect((config.operationsSorter as (a: string, b: string) => number)('abc', 'a')).toBe(2)
  })

  it('keeps an arrow function option with a single unparenthesized parameter', async () => {
    // The formatter adds the parentheses that a minifier removes
    const requestInterceptor = Object.assign((r: object) => r, { toString: () => 'r=>r' })
    const config = await renderEditorConfig({ requestInterceptor })
    const request = {}

    expect((config.requestInterceptor as (r: object) => object)(request)).toBe(request)
  })

  it('renders a plugin written as a method', async () => {
    const plugins = Object.values({
      example() {
        return { statePlugins: {} }
      },
    })
    const config = await renderEditorConfig({ plugins })

    expect((config.plugins as (() => unknown)[]).map((plugin) => plugin())).toEqual([
      { statePlugins: {} },
    ])
  })
})
