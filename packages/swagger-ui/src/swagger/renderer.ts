import type { SwaggerConfigs } from 'swagger-ui-dist'

type RequireOne<T, K extends keyof T = keyof T> = K extends keyof T ? PartialRequire<T, K> : never
type PartialRequire<O, K extends keyof O> = {
  [P in K]-?: O[P]
} & O

export type DistSwaggerUIOptions = {
  configUrl?: SwaggerConfigs['configUrl']
  deepLinking?: SwaggerConfigs['deepLinking']
  presets?: string[]
  plugins?: string[]
  spec?: SwaggerConfigs['spec']
  layout?: SwaggerConfigs['layout']
  docExpansion?: SwaggerConfigs['docExpansion']
  maxDisplayedTags?: SwaggerConfigs['maxDisplayedTags']
  /**
   * accepts `alpha` (sort by path), `method` (sort by HTTP method) or function as a string.
   *
   * @example (a, b) => a.path.localeCompare(b.path)
   */
  operationsSorter?: string
  /**
   * accepts function as a string.
   *
   * @example (req) => req
   */
  requestInterceptor?: string
  /**
   * accepts function as a string.
   *
   * @example (res) => res
   */
  responseInterceptor?: string
  persistAuthorization?: boolean
  defaultModelsExpandDepth?: number
  defaultModelExpandDepth?: number
  defaultModelRendering?: 'example' | 'model' | undefined
  displayRequestDuration?: boolean
  filter?: boolean | string
  showExtensions?: boolean
  showCommonExtensions?: boolean
  queryConfigEnabled?: boolean
  displayOperationId?: boolean
  /**
   * accepts `alpha` (sort by name) or function as a string.
   *
   * @example (a, b) => a.name.localeCompare(b.name)
   */
  tagsSorter?: string
  /**
   * accepts function as a string.
   * @example () => { console.log('Swagger UI Loaded'); }
   */
  onComplete?: string
  syntaxHighlight?: boolean | { activated: boolean; theme: string | string[] }
  tryItOutEnabled?: boolean
  requestSnippetsEnabled?: boolean
  requestSnippets?: object
  oauth2RedirectUrl?: string
  showMutatedRequest?: boolean
  /**
   * @deprecated Misspelled. Use `showMutatedRequest`, which this option is rendered as.
   */
  showMutabledRequest?: boolean
  request?: {
    curlOptions?: string[]
  }
  supportedSubmitMethods?: string[]
  validatorUrl?: string
  withCredentials?: boolean
  modelPropertyMacro?: string
  parameterMacro?: string
  /**
   * The `name` of the definition in `urls` to show first. Defaults to the first one.
   */
  'urls.primaryName'?: string
} & RequireOne<{
  url?: SwaggerConfigs['url']
  urls?: SwaggerConfigs['urls']
}> // least one of `url` or `urls` is required because the output html will be broken if both are missing

const RENDER_TYPE = {
  STRING_ARRAY: 'string_array',
  STRING: 'string',
  JSON_STRING: 'json_string',
  RAW: 'raw',
  SORTER: 'sorter',
} as const

// The names of the sorters built into Swagger UI. Any other sorter is the source of a function.
const SORTER_NAMES = ['alpha', 'method']

const RENDER_TYPE_MAP = {
  configUrl: RENDER_TYPE.STRING,
  deepLinking: RENDER_TYPE.RAW,
  presets: RENDER_TYPE.STRING_ARRAY,
  plugins: RENDER_TYPE.STRING_ARRAY,
  spec: RENDER_TYPE.JSON_STRING,
  url: RENDER_TYPE.STRING,
  urls: RENDER_TYPE.JSON_STRING,
  'urls.primaryName': RENDER_TYPE.STRING,
  layout: RENDER_TYPE.STRING,
  docExpansion: RENDER_TYPE.STRING,
  maxDisplayedTags: RENDER_TYPE.RAW,
  operationsSorter: RENDER_TYPE.SORTER,
  requestInterceptor: RENDER_TYPE.RAW,
  responseInterceptor: RENDER_TYPE.RAW,
  persistAuthorization: RENDER_TYPE.RAW,
  defaultModelsExpandDepth: RENDER_TYPE.RAW,
  defaultModelExpandDepth: RENDER_TYPE.RAW,
  defaultModelRendering: RENDER_TYPE.STRING,
  displayRequestDuration: RENDER_TYPE.RAW,
  filter: RENDER_TYPE.JSON_STRING,
  showExtensions: RENDER_TYPE.RAW,
  showCommonExtensions: RENDER_TYPE.RAW,
  queryConfigEnabled: RENDER_TYPE.RAW,
  displayOperationId: RENDER_TYPE.RAW,
  tagsSorter: RENDER_TYPE.SORTER,
  onComplete: RENDER_TYPE.RAW,
  syntaxHighlight: RENDER_TYPE.JSON_STRING,
  tryItOutEnabled: RENDER_TYPE.RAW,
  requestSnippetsEnabled: RENDER_TYPE.RAW,
  requestSnippets: RENDER_TYPE.JSON_STRING,
  oauth2RedirectUrl: RENDER_TYPE.STRING,
  showMutatedRequest: RENDER_TYPE.RAW,
  showMutabledRequest: RENDER_TYPE.RAW,
  request: RENDER_TYPE.JSON_STRING,
  supportedSubmitMethods: RENDER_TYPE.JSON_STRING,
  validatorUrl: RENDER_TYPE.STRING,
  withCredentials: RENDER_TYPE.RAW,
  modelPropertyMacro: RENDER_TYPE.RAW,
  parameterMacro: RENDER_TYPE.RAW,
} as const satisfies Record<
  keyof DistSwaggerUIOptions,
  (typeof RENDER_TYPE)[keyof typeof RENDER_TYPE]
>

// the output is embedded in an inline <script>, so also escape what could close it or break the literal
const toScriptLiteral = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

export const renderSwaggerUIOptions = (options: DistSwaggerUIOptions): string => {
  const optionsStrings = Object.entries(options)
    .map(([k, v]) => {
      const key = k as keyof typeof RENDER_TYPE_MAP

      if (!RENDER_TYPE_MAP[key] || v === undefined) {
        return ''
      }

      if (key === 'showMutabledRequest') {
        return options.showMutatedRequest === undefined
          ? `showMutatedRequest: ${JSON.stringify(v)}`
          : ''
      }

      switch (RENDER_TYPE_MAP[key]) {
        case RENDER_TYPE.STRING:
          // `urls.primaryName` has a dot, so it must be quoted
          return `${key.includes('.') ? `'${key}'` : key}: ${toScriptLiteral(String(v))}`
        case RENDER_TYPE.STRING_ARRAY:
          if (!Array.isArray(v)) {
            return ''
          }
          return `${key}: [${v.map((ve) => `${ve}`).join(',')}]`
        case RENDER_TYPE.JSON_STRING:
          return `${key}: ${toScriptLiteral(v)}`
        case RENDER_TYPE.SORTER:
          return `${key}: ${SORTER_NAMES.includes(String(v)) ? toScriptLiteral(v) : v}`
        case RENDER_TYPE.RAW:
          return `${key}: ${v}`
        default:
          return ''
      }
    })
    .filter((item) => item !== '')
    .join(',')

  return optionsStrings
}
