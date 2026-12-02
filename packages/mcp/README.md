# Hono MCP (Model Context Protocol)

Connect Hono to a Model Context Protocol (MCP) server over HTTP Streaming Transport.

## Streamable HTTP Transport

```ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPTransport } from '@hono/mcp'
import { Hono } from 'hono'

const app = new Hono()

app.all('/mcp', async (c) => {
  // Your MCP server implementation
  const mcpServer = new McpServer({
    name: 'my-mcp-server',
    version: '1.0.0',
  })

  // Without sessions, create a transport for each request
  const transport = new StreamableHTTPTransport()

  // Connect the mcp with the transport
  await mcpServer.connect(transport)

  return transport.handleRequest(c)
})

export default app
```

A transport without `sessionIdGenerator` handles only one request. It throws an error on the second one, because it can't tell which client a response belongs to. To share one transport between requests, set `sessionIdGenerator`.

```ts
const mcpServer = new McpServer({
  name: 'my-mcp-server',
  version: '1.0.0',
})

const transport = new StreamableHTTPTransport({
  sessionIdGenerator: () => crypto.randomUUID(),
})

app.all('/mcp', async (c) => {
  if (!mcpServer.isConnected()) {
    await mcpServer.connect(transport)
  }

  return transport.handleRequest(c)
})
```

### Options

The `StreamableHTTPTransport` constructor accepts all options from the MCP SDK's `StreamableHTTPServerTransportOptions`, plus:

- **`strictAcceptHeader`** (default: `false`) — When `false` (the default), the transport accepts POST requests where the `Accept` header contains `application/json`, `text/event-stream`, or `*/*`. This improves compatibility with clients like Gemini CLI, Java MCP SDK, Open WebUI, and curl. When `true`, the transport enforces strict MCP spec compliance, requiring both `application/json` and `text/event-stream` in the `Accept` header.
- **`onsessiondisconnected`** — Optional callback invoked with the session ID when the standalone GET SSE stream disconnects. This does not close the session; clients can reconnect and resume it until they send `DELETE`.

```ts
// Permissive mode (default) — works with most HTTP clients
const transport = new StreamableHTTPTransport()

// Strict mode — requires fully spec-compliant Accept header
const transport = new StreamableHTTPTransport({ strictAcceptHeader: true })
```

## Auth

The simplest way to setup MCP Auth when using 3rd party auth providers.

```ts
import { Hono } from 'hono'
import { simpleMcpAuthRouter } from '@hono/mcp'

const app = new Hono()

app.route(
  '/',
  simpleMcpAuthRouter({
    issuer: '[auth provider domain]',
    resourceServerUrl: new URL('http://localhost:3000/mcp'),
  })
)

// ...
// Logic to connect with the transport
```

For implementing custom auth, check out the docs - <https://honohub.dev/docs/hono-mcp>

## Author

Aditya Mathur <https://github.com/mathuraditya724>

## License

MIT
