import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type {
  EventId,
  EventStore,
  StreamId,
} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { CallToolResult, JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import * as z from 'zod/v4'
import { MemoryEventStore } from './stores'
import { StreamableHTTPTransport } from './streamable-http'

/**
 * Test server configuration for StreamableHTTPServerTransport tests
 */
interface TestServerConfig {
  sessionIdGenerator: (() => string) | undefined
  enableJsonResponse?: boolean
  customRequestHandler?: (ctx: Context, parsedBody?: unknown) => Promise<Response | undefined>
  eventStore?: EventStore
  onsessioninitialized?: (sessionId: string) => void | Promise<void>
  onsessionclosed?: (sessionId: string) => void
  onsessiondisconnected?: (sessionId: string) => void | Promise<void>
  strictAcceptHeader?: boolean
}

/**
 * Helper to create and start test HTTP server with MCP setup
 */
async function createTestServer(
  config: TestServerConfig = { sessionIdGenerator: () => crypto.randomUUID() }
): Promise<{
  server: Hono
  transport: StreamableHTTPTransport
  mcpServer: McpServer
}> {
  const mcpServer = new McpServer(
    { name: 'test-server', version: '1.0.0' },
    { capabilities: { logging: {} } }
  )

  mcpServer.tool(
    'greet',
    'A simple greeting tool',
    { name: z.string().describe('Name to greet') },
    async ({ name }): Promise<CallToolResult> => {
      return { content: [{ type: 'text', text: `Hello, ${name}!` }] }
    }
  )

  const transport = new StreamableHTTPTransport({
    sessionIdGenerator: config.sessionIdGenerator,
    enableJsonResponse: config.enableJsonResponse ?? false,
    eventStore: config.eventStore,
    onsessioninitialized: config.onsessioninitialized,
    onsessionclosed: config.onsessionclosed,
    onsessiondisconnected: config.onsessiondisconnected,
    strictAcceptHeader: config.strictAcceptHeader,
  })

  await mcpServer.connect(transport)

  const server = new Hono().all(async (c) => {
    try {
      if (config.customRequestHandler) {
        return await config.customRequestHandler(c)
      }

      return await transport.handleRequest(c)
    } catch (error) {
      if (error instanceof HTTPException) {
        return error.getResponse()
      }

      console.error('Error handling request:', error)
      return c.text('Internal Server Error', 500)
    }
  })

  return { server, transport, mcpServer }
}

/**
 * Helper to create and start authenticated test HTTP server with MCP setup
 */
async function createTestAuthServer(
  config: TestServerConfig = { sessionIdGenerator: () => crypto.randomUUID() }
): Promise<{
  server: Hono<{ Variables: { auth: AuthInfo } }>
  transport: StreamableHTTPTransport
  mcpServer: McpServer
}> {
  const mcpServer = new McpServer(
    { name: 'test-server', version: '1.0.0' },
    { capabilities: { logging: {} } }
  )

  mcpServer.tool(
    'profile',
    'A user profile data tool',
    { active: z.boolean().describe('Profile status') },
    async ({ active }, { authInfo }): Promise<CallToolResult> => {
      return {
        content: [
          {
            type: 'text',
            text: `${active ? 'Active' : 'Inactive'} profile from token: ${authInfo?.token}!`,
          },
        ],
      }
    }
  )

  const transport = new StreamableHTTPTransport({
    sessionIdGenerator: config.sessionIdGenerator,
    enableJsonResponse: config.enableJsonResponse ?? false,
    eventStore: config.eventStore,
    onsessioninitialized: config.onsessioninitialized,
    onsessionclosed: config.onsessionclosed,
    onsessiondisconnected: config.onsessiondisconnected,
    strictAcceptHeader: config.strictAcceptHeader,
  })

  await mcpServer.connect(transport)

  const server = new Hono<{ Variables: { auth: AuthInfo } }>().all(async (c) => {
    try {
      if (config.customRequestHandler) {
        return await config.customRequestHandler(c)
      }

      c.set('auth', {
        token: c.req.header('Authorization')?.split(' ')[1],
      } as AuthInfo)
      return await transport.handleRequest(c)
    } catch (error) {
      if (error instanceof HTTPException) {
        return error.getResponse()
      }

      console.error('Error handling request:', error)
      return c.text('Internal Server Error', 500)
    }
  })

  return { server, transport, mcpServer }
}

/**
 * Helper to stop test server
 */
async function stopTestServer({
  transport,
}: {
  transport: StreamableHTTPTransport
}): Promise<void> {
  // First close the transport to ensure all SSE streams are closed
  await transport.close()
}

/**
 * Common test messages
 */
const TEST_MESSAGES = {
  initialize: {
    jsonrpc: '2.0',
    method: 'initialize',
    params: {
      clientInfo: { name: 'test-client', version: '1.0' },
      protocolVersion: '2025-03-26',
      capabilities: {},
    },
    id: 'init-1',
  } as JSONRPCMessage,

  toolsList: {
    jsonrpc: '2.0',
    method: 'tools/list',
    params: {},
    id: 'tools-1',
  } as JSONRPCMessage,
}

/**
 * Helper to extract text from SSE response
 * Note: Can only be called once per response stream. For multiple reads,
 * get the reader manually and read multiple times.
 */
async function readSSEEvent(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  const { value } = await reader!.read()
  return new TextDecoder().decode(value)
}

/**
 * Read a specific number of SSE events
 */
async function readNSSEEvents(response: Response, count: number): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) {
    throw new Error('No response body reader available')
  }

  const events: string[] = []
  const decoder = new TextDecoder()

  try {
    while (events.length < count) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }

      const chunk = decoder.decode(value, { stream: true })
      const eventChunks = chunk.split('\n\n').filter((event) => event.trim())
      events.push(...eventChunks)
    }
  } finally {
    reader.releaseLock()
  }

  return events.slice(0, count).join('')
}

/**
 * Read all SSE events in the background, returning what was received so far
 */
function collectSSEEvents(response: Response): () => string {
  const decoder = new TextDecoder()
  let received = ''
  void response.body!.pipeTo(
    new WritableStream({
      write(chunk) {
        received += decoder.decode(chunk, { stream: true })
      },
    })
  )
  return () => received
}

/**
 * Helper to send JSON-RPC request
 */
async function sendPostRequest(
  server: Hono | Hono<{ Variables: { auth: AuthInfo } }>,
  message: JSONRPCMessage | JSONRPCMessage[],
  sessionId?: string,
  extraHeaders?: Record<string, string>
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...extraHeaders,
  }

  if (sessionId) {
    headers['mcp-session-id'] = sessionId
    // After initialization, include the protocol version header
    headers['mcp-protocol-version'] = '2025-03-26'
  }

  return server.request('/', {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
  })
}

function expectErrorResponse(
  data: unknown,
  expectedCode: number,
  expectedMessagePattern: RegExp
): void {
  expect(data).toMatchObject({
    jsonrpc: '2.0',
    error: expect.objectContaining({
      code: expectedCode,
      message: expect.stringMatching(expectedMessagePattern),
    }),
  })
}

describe('MCP helper', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let mcpServer: McpServer
  let sessionId: string

  beforeEach(async () => {
    const result = await createTestServer()
    server = result.server
    transport = result.transport
    mcpServer = result.mcpServer
  })

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  async function initializeServer(): Promise<string> {
    const response = await sendPostRequest(server, TEST_MESSAGES.initialize)

    expect(response.status).toBe(200)
    const newSessionId = response.headers.get('mcp-session-id')
    expect(newSessionId).toBeDefined()
    return newSessionId as string
  }

  it('should initialize server and generate session ID', async () => {
    const response = await sendPostRequest(server, TEST_MESSAGES.initialize)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/event-stream')
    expect(response.headers.get('mcp-session-id')).toBeDefined()
  })

  it('should reject second initialization request', async () => {
    // First initialize
    const sessionId = await initializeServer()
    expect(sessionId).toBeDefined()

    // Try second initialize
    const secondInitMessage = {
      ...TEST_MESSAGES.initialize,
      id: 'second-init',
    }

    const response = await sendPostRequest(server, secondInitMessage)

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32600, /Server already initialized/)
  })

  it('should reject batch initialize request', async () => {
    const batchInitMessages: JSONRPCMessage[] = [
      TEST_MESSAGES.initialize,
      {
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          clientInfo: { name: 'test-client-2', version: '1.0' },
          protocolVersion: '2025-03-26',
        },
        id: 'init-2',
      },
    ]

    const response = await sendPostRequest(server, batchInitMessages)

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32600, /Only one initialization request is allowed/)
  })

  it('should handle post requests via sse response correctly', async () => {
    sessionId = await initializeServer()

    const response = await sendPostRequest(server, TEST_MESSAGES.toolsList, sessionId)

    expect(response.status).toBe(200)

    // Read the SSE stream for the response
    const text = await readSSEEvent(response)

    // Parse the SSE event
    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))
    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      result: expect.objectContaining({
        tools: expect.arrayContaining([
          expect.objectContaining({
            name: 'greet',
            description: 'A simple greeting tool',
          }),
        ]),
      }),
      id: 'tools-1',
    })
  })

  it('should call a tool and return the result', async () => {
    sessionId = await initializeServer()

    const toolCallMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'greet',
        arguments: {
          name: 'Test User',
        },
      },
      id: 'call-1',
    }

    const response = await sendPostRequest(server, toolCallMessage, sessionId)
    expect(response.status).toBe(200)

    const text = await readSSEEvent(response)
    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))
    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      result: {
        content: [
          {
            type: 'text',
            text: 'Hello, Test User!',
          },
        ],
      },
      id: 'call-1',
    })
  })

  it('should discard the response when the client disconnects before it is ready', async () => {
    sessionId = await initializeServer()

    let releaseTool!: () => void
    const toolReleased = new Promise<void>((resolve) => {
      releaseTool = resolve
    })
    mcpServer.registerTool(
      'slow',
      { description: 'A tool that waits until released' },
      async (): Promise<CallToolResult> => {
        await toolReleased
        return { content: [{ type: 'text', text: 'done' }] }
      }
    )
    const onerror = vi.fn()
    mcpServer.server.onerror = onerror

    const toolCallMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: 'slow', arguments: {} },
      id: 'call-1',
    }
    const response = await sendPostRequest(server, toolCallMessage, sessionId)
    await response.body?.cancel()
    releaseTool()
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(onerror).not.toHaveBeenCalled()
  })

  /***
   * Test: Tool With Request Info
   */
  it('should pass request info to tool callback', async () => {
    sessionId = await initializeServer()

    mcpServer.tool(
      'test-request-info',
      'A simple test tool with request info',
      { name: z.string().describe('Name to greet') },
      async ({ name }, { requestInfo }): Promise<CallToolResult> => {
        return {
          content: [
            { type: 'text', text: `Hello, ${name}!` },
            { type: 'text', text: `${JSON.stringify(requestInfo)}` },
          ],
        }
      }
    )

    const toolCallMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'test-request-info',
        arguments: {
          name: 'Test User',
        },
      },
      id: 'call-1',
    }

    const response = await sendPostRequest(server, toolCallMessage, sessionId)
    expect(response.status).toBe(200)

    const text = await readSSEEvent(response)
    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))

    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      result: {
        content: [
          { type: 'text', text: 'Hello, Test User!' },
          { type: 'text', text: expect.any(String) },
        ],
      },
      id: 'call-1',
    })

    const requestInfo = JSON.parse(eventData.result.content[1].text)
    expect(requestInfo).toMatchObject({
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
      },
    })
  })

  it('should reject requests without a valid session ID', async () => {
    const response = await sendPostRequest(server, TEST_MESSAGES.toolsList)

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32000, /Bad Request/)
    expect(errorData.id).toBeNull()
  })

  it('should reject invalid session ID', async () => {
    // First initialize to be in valid state
    await initializeServer()

    // Now try with invalid session ID
    const response = await sendPostRequest(server, TEST_MESSAGES.toolsList, 'invalid-session-id')

    expect(response.status).toBe(404)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32001, /Session not found/)
  })

  it('should reject requests with duplicate mcp-session-id header', async () => {
    sessionId = await initializeServer()

    const headers = new Headers()
    headers.set('Content-Type', 'application/json')
    headers.set('Accept', 'application/json, text/event-stream')
    headers.append('mcp-session-id', sessionId)
    headers.append('mcp-session-id', 'another-session-id')

    const response = await server.request('/', {
      method: 'POST',
      headers,
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(400)
    expectErrorResponse(
      await response.json(),
      -32000,
      /Bad Request: Mcp-Session-Id header must be a single value/
    )
  })

  it('should accept session IDs containing commas from custom generators', async () => {
    const customResult = await createTestServer({
      sessionIdGenerator: () => 'session,token',
    })
    const customServer = customResult.server

    const initResponse = await sendPostRequest(customServer, TEST_MESSAGES.initialize)
    const customSessionId = initResponse.headers.get('mcp-session-id')
    expect(customSessionId).toBe('session,token')

    const response = await customServer.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': customSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(200)
  })

  it('should establish standalone SSE stream and receive server-initiated messages', async () => {
    // First initialize to get a session ID
    sessionId = await initializeServer()

    // Open a standalone SSE stream
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(sseResponse.status).toBe(200)
    expect(sseResponse.headers.get('content-type')).toBe('text/event-stream')

    // Send a notification (server-initiated message) that should appear on SSE stream
    const notification: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data: 'Test notification' },
    }

    // Send the notification via transport
    await transport.send(notification)

    // Read from the stream and verify we got the notification
    const text = await readSSEEvent(sseResponse)

    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))
    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data: 'Test notification' },
    })
  })

  it('should not close GET SSE stream after sending multiple server notifications', async () => {
    sessionId = await initializeServer()

    // Open a standalone SSE stream
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(sseResponse.status).toBe(200)
    const reader = sseResponse.body?.getReader()

    // Send multiple notifications
    const notification1: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data: 'First notification' },
    }

    // Just send one and verify it comes through - then the stream should stay open
    await transport.send(notification1)

    const { value, done } = await reader!.read()
    const text = new TextDecoder().decode(value)
    expect(text).toContain('First notification')
    expect(done).toBe(false) // Stream should still be open
  })

  it('should reject second SSE stream for the same session', async () => {
    sessionId = await initializeServer()

    // Open first SSE stream
    const firstStream = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(firstStream.status).toBe(200)

    // Try to open a second SSE stream with the same session ID
    const secondStream = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    // Should be rejected
    expect(secondStream.status).toBe(409) // Conflict
    const errorData = await secondStream.json()
    expectErrorResponse(errorData, -32000, /Only one SSE stream is allowed per session/)
  })

  it('should reject GET requests without acceptable Accept header', async () => {
    sessionId = await initializeServer()

    // Try GET with Accept that doesn't include text/event-stream or */*
    const response = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(response.status).toBe(406)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32000, /Client must accept text\/event-stream/)
  })

  it('should accept GET requests with Accept: */*', async () => {
    sessionId = await initializeServer()

    const response = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: '*/*',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/event-stream')
  })

  it('should accept POST requests with Accept: application/json only (permissive default)', async () => {
    sessionId = await initializeServer()

    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(200)
  })

  it('should accept POST requests with Accept: text/event-stream only (permissive default)', async () => {
    sessionId = await initializeServer()

    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(200)
  })

  it('should accept POST requests with Accept: */* (permissive default)', async () => {
    sessionId = await initializeServer()

    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: '*/*',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(200)
  })

  it('should accept POST requests with no Accept header (permissive default)', async () => {
    // No Accept header defaults to */* internally
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(TEST_MESSAGES.initialize),
    })

    expect(response.status).toBe(200)
  })

  it('should reject POST requests with unacceptable Accept header (permissive default)', async () => {
    sessionId = await initializeServer()

    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/html',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(406)
    const errorData = await response.json()
    expectErrorResponse(
      errorData,
      -32000,
      /Client must accept application\/json or text\/event-stream/
    )
  })

  it('should reject unsupported Content-Type', async () => {
    sessionId = await initializeServer()

    // Try POST with text/plain Content-Type
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: 'This is plain text',
    })

    expect(response.status).toBe(415)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32000, /Content-Type must be application\/json/)
  })

  it('should handle JSON-RPC batch notification messages with 202 response', async () => {
    sessionId = await initializeServer()

    // Send batch of notifications (no IDs)
    const batchNotifications: JSONRPCMessage[] = [
      { jsonrpc: '2.0', method: 'someNotification1', params: {} },
      { jsonrpc: '2.0', method: 'someNotification2', params: {} },
    ]
    const response = await sendPostRequest(server, batchNotifications, sessionId)

    expect(response.status).toBe(202)
    expect(response.body).toBeNull()
  })

  it.each([
    [100, 202, 100],
    [101, 400, 0],
  ])('should limit batch size: %i messages get %i', async (size, status, handled) => {
    sessionId = await initializeServer()
    const onmessage = vi.fn()
    transport.onmessage = onmessage
    const batch: JSONRPCMessage[] = Array.from({ length: size }, () => ({
      jsonrpc: '2.0',
      method: 'someNotification',
    }))

    const response = await sendPostRequest(server, batch, sessionId)

    expect(response.status).toBe(status)
    expect(onmessage).toHaveBeenCalledTimes(handled)
  })

  it('should return 202 with no body for JSON-RPC responses', async () => {
    sessionId = await initializeServer()

    const response = await sendPostRequest(
      server,
      { jsonrpc: '2.0', id: 'client-response', result: {} },
      sessionId
    )

    expect(response.status).toBe(202)
    expect(response.body).toBeNull()
  })

  it('should return JSON content-type for notification-only requests', async () => {
    sessionId = await initializeServer()

    const response = await sendPostRequest(
      server,
      {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
        params: {},
      },
      sessionId
    )

    expect(response.status).toBe(202)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.body).toBeNull()
  })

  it('should handle batch request messages with SSE stream for responses', async () => {
    sessionId = await initializeServer()

    // Send batch of requests
    const batchRequests: JSONRPCMessage[] = [
      {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'greet', arguments: { name: 'BatchUser' } },
        id: 'req-2',
      },
      { jsonrpc: '2.0', method: 'tools/list', params: {}, id: 'req-1' },
    ]
    const response = await sendPostRequest(server, batchRequests, sessionId)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/event-stream')

    const text = await readNSSEEvents(response, 2)

    // Check that both responses were sent on the same stream
    expect(text).toContain('"id":"req-1"')
    expect(text).toContain('"tools"') // tools/list result
    expect(text).toContain('"id":"req-2"')
    expect(text).toContain('Hello, BatchUser') // tools/call result
  })

  it('should properly handle invalid JSON data', async () => {
    sessionId = await initializeServer()

    // Send invalid JSON
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: 'This is not valid JSON',
    })

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32700, /Parse error/)
  })

  it('should return 400 error for invalid JSON-RPC messages', async () => {
    sessionId = await initializeServer()

    // Invalid JSON-RPC (missing required jsonrpc version)
    const invalidMessage = { method: 'tools/list', params: {}, id: 1 } // missing jsonrpc version
    const response = await sendPostRequest(server, invalidMessage as JSONRPCMessage, sessionId)

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expect(errorData).toMatchObject({
      jsonrpc: '2.0',
      error: expect.anything(),
    })
  })

  it('should reject requests to uninitialized server', async () => {
    // Create a new HTTP server and transport without initializing
    const { server: uninitializedServer, transport: uninitializedTransport } =
      await createTestServer()
    // Transport not used in test but needed for cleanup

    // No initialization, just send a request directly
    const uninitializedMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'uninitialized-test',
    }

    // Send a request to uninitialized server
    const response = await sendPostRequest(
      uninitializedServer,
      uninitializedMessage,
      'any-session-id'
    )

    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32000, /Server not initialized/)

    // Cleanup
    await stopTestServer({ transport: uninitializedTransport })
  })

  it('should send response messages to the connection that sent the request', async () => {
    sessionId = await initializeServer()

    const message1: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'req-1',
    }

    const message2: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'greet',
        arguments: { name: 'Connection2' },
      },
      id: 'req-2',
    }

    // Make two concurrent fetch connections for different requests
    const req1 = sendPostRequest(server, message1, sessionId)
    const req2 = sendPostRequest(server, message2, sessionId)

    // Get both responses
    const [response1, response2] = await Promise.all([req1, req2])
    const reader1 = response1.body?.getReader()
    const reader2 = response2.body?.getReader()

    // Read responses from each stream (requires each receives its specific response)
    const { value: value1 } = await reader1!.read()
    const text1 = new TextDecoder().decode(value1)
    expect(text1).toContain('"id":"req-1"')
    expect(text1).toContain('"tools"') // tools/list result

    const { value: value2 } = await reader2!.read()
    const text2 = new TextDecoder().decode(value2)
    expect(text2).toContain('"id":"req-2"')
    expect(text2).toContain('Hello, Connection2') // tools/call result
  })

  it('should keep stream open after sending server notifications', async () => {
    sessionId = await initializeServer()

    // Open a standalone SSE stream
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    // Send several server-initiated notifications
    await transport.send({
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data: 'First notification' },
    })

    // TODO: First time the streamSSE works, but the second time it gets stuck
    // await transport.send({
    // 	jsonrpc: "2.0",
    // 	method: "notifications/message",
    // 	params: { level: "info", data: "Second notification" },
    // });

    // Stream should still be open - it should not close after sending notifications
    expect(sseResponse.bodyUsed).toBe(false)
  })

  // The current implementation will close the entire transport for DELETE
  // Creating a temporary transport/server where we don't care if it gets closed
  it('should properly handle DELETE requests and close session', async () => {
    // Setup a temporary server for this test
    const tempResult = await createTestServer()
    const tempServer = tempResult.server

    // Initialize to get a session ID
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    // Now DELETE the session
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(200)
  })

  it('should reject DELETE requests with invalid session ID', async () => {
    // Initialize the server first to activate it
    sessionId = await initializeServer()

    // Try to delete with invalid session ID
    const response = await server.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': 'invalid-session-id',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(response.status).toBe(404)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32001, /Session not found/)
  })

  describe('protocol version header validation', () => {
    it('should accept requests with matching protocol version', async () => {
      sessionId = await initializeServer()

      // Send request with matching protocol version
      const response = await sendPostRequest(server, TEST_MESSAGES.toolsList, sessionId)

      expect(response.status).toBe(200)
    })

    it('should accept requests without protocol version header', async () => {
      sessionId = await initializeServer()

      // Send request without protocol version header
      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'mcp-session-id': sessionId,
          // No mcp-protocol-version header
        },
        body: JSON.stringify(TEST_MESSAGES.toolsList),
      })

      expect(response.status).toBe(200)
    })

    it('should reject requests with unsupported protocol version', async () => {
      sessionId = await initializeServer()

      // Send request with unsupported protocol version
      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'mcp-session-id': sessionId,
          'mcp-protocol-version': '1999-01-01', // Unsupported version
        },
        body: JSON.stringify(TEST_MESSAGES.toolsList),
      })

      expect(response.status).toBe(400)
      const errorData = await response.json()
      expectErrorResponse(
        errorData,
        -32000,
        /Bad Request: Unsupported protocol version \(supported versions: .+\)/
      )
    })

    it('should accept when protocol version differs from negotiated version', async () => {
      sessionId = await initializeServer()

      // Spy on console.warn to verify warning is logged
      const warnSpy = vi.spyOn(console, 'warn')

      // Send request with different but supported protocol version
      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'mcp-session-id': sessionId,
          'mcp-protocol-version': '2024-11-05', // Different but supported version
        },
        body: JSON.stringify(TEST_MESSAGES.toolsList),
      })

      // Request should still succeed
      expect(response.status).toBe(200)

      warnSpy.mockRestore()
    })

    it('should handle protocol version validation for GET requests', async () => {
      sessionId = await initializeServer()

      // GET request with unsupported protocol version
      const response = await server.request('/', {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          'mcp-session-id': sessionId,
          'mcp-protocol-version': 'invalid-version',
        },
      })

      expect(response.status).toBe(400)
      const errorData = await response.json()
      expectErrorResponse(
        errorData,
        -32000,
        /Bad Request: Unsupported protocol version \(supported versions: .+\)/
      )
    })

    it('should handle protocol version validation for DELETE requests', async () => {
      sessionId = await initializeServer()

      // DELETE request with unsupported protocol version
      const response = await server.request('/', {
        method: 'DELETE',
        headers: {
          'mcp-session-id': sessionId,
          'mcp-protocol-version': 'invalid-version',
        },
      })

      expect(response.status).toBe(400)
      const errorData = await response.json()
      expectErrorResponse(
        errorData,
        -32000,
        /Bad Request: Unsupported protocol version \(supported versions: .+\)/
      )
    })

    it('should use the last value when multiple protocol version headers are provided', async () => {
      sessionId = await initializeServer()

      const headers = new Headers()
      headers.set('Content-Type', 'application/json')
      headers.set('Accept', 'application/json, text/event-stream')
      headers.set('mcp-session-id', sessionId)
      headers.append('mcp-protocol-version', '1999-01-01')
      headers.append('mcp-protocol-version', '2025-03-26')

      const response = await server.request('/', {
        method: 'POST',
        headers,
        body: JSON.stringify(TEST_MESSAGES.toolsList),
      })

      expect(response.status).toBe(200)
    })

    it('should reject when multiple protocol versions end with an unsupported version', async () => {
      sessionId = await initializeServer()

      const headers = new Headers()
      headers.set('Content-Type', 'application/json')
      headers.set('Accept', 'application/json, text/event-stream')
      headers.set('mcp-session-id', sessionId)
      headers.append('mcp-protocol-version', '2025-03-26')
      headers.append('mcp-protocol-version', '1999-01-01')

      const response = await server.request('/', {
        method: 'POST',
        headers,
        body: JSON.stringify(TEST_MESSAGES.toolsList),
      })

      expect(response.status).toBe(400)
      expectErrorResponse(
        await response.json(),
        -32000,
        /Bad Request: Unsupported protocol version \(supported versions: .+\)/
      )
    })
  })
})

describe('StreamableHTTPServerTransport with AuthInfo', () => {
  let server: Hono<{ Variables: { auth: AuthInfo } }>
  let transport: StreamableHTTPTransport
  let sessionId: string

  beforeEach(async () => {
    const result = await createTestAuthServer()
    server = result.server
    transport = result.transport
  })

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  async function initializeServer(): Promise<string> {
    const response = await sendPostRequest(server, TEST_MESSAGES.initialize)

    expect(response.status).toBe(200)
    const newSessionId = response.headers.get('mcp-session-id')
    expect(newSessionId).toBeDefined()
    return newSessionId as string
  }

  it('should call a tool with authInfo', async () => {
    sessionId = await initializeServer()

    const toolCallMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'profile',
        arguments: { active: true },
      },
      id: 'call-1',
    }

    const response = await sendPostRequest(server, toolCallMessage, sessionId, {
      authorization: 'Bearer test-token',
    })
    expect(response.status).toBe(200)

    const text = await readSSEEvent(response)
    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))
    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      result: {
        content: [
          {
            type: 'text',
            text: 'Active profile from token: test-token!',
          },
        ],
      },
      id: 'call-1',
    })
  })

  it('should calls tool without authInfo when it is optional', async () => {
    sessionId = await initializeServer()

    const toolCallMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'profile',
        arguments: { active: false },
      },
      id: 'call-1',
    }

    const response = await sendPostRequest(server, toolCallMessage, sessionId)
    expect(response.status).toBe(200)

    const text = await readSSEEvent(response)
    const eventLines = text.split('\n')
    const dataLine = eventLines.find((line) => line.startsWith('data:'))
    expect(dataLine).toBeDefined()

    const eventData = JSON.parse(dataLine!.substring(5))
    expect(eventData).toMatchObject({
      jsonrpc: '2.0',
      result: {
        content: [
          {
            type: 'text',
            text: 'Inactive profile from token: undefined!',
          },
        ],
      },
      id: 'call-1',
    })
  })
})

// Test JSON Response Mode
describe('StreamableHTTPServerTransport with JSON Response Mode', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let sessionId: string

  beforeEach(async () => {
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      enableJsonResponse: true,
    })
    server = result.server
    transport = result.transport

    // Initialize and get session ID
    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)

    sessionId = initResponse.headers.get('mcp-session-id') as string
  })

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  it('should return JSON response for a single request', async () => {
    const toolsListMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'json-req-1',
    }

    const response = await sendPostRequest(server, toolsListMessage, sessionId)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')

    const result = await response.json()
    expect(result).toMatchObject({
      jsonrpc: '2.0',
      result: expect.objectContaining({
        tools: expect.arrayContaining([expect.objectContaining({ name: 'greet' })]),
      }),
      id: 'json-req-1',
    })
  })

  it('should return JSON response for batch requests', async () => {
    const batchMessages: JSONRPCMessage[] = [
      { jsonrpc: '2.0', method: 'tools/list', params: {}, id: 'batch-1' },
      {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'greet', arguments: { name: 'JSON' } },
        id: 'batch-2',
      },
    ]

    const response = await sendPostRequest(server, batchMessages, sessionId)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')

    const results = await response.json()
    expect(Array.isArray(results)).toBe(true)
    expect(results).toHaveLength(2)

    // Batch responses can come in any order
    const listResponse = results.find((r: { id?: string }) => r.id === 'batch-1')
    const callResponse = results.find((r: { id?: string }) => r.id === 'batch-2')

    expect(listResponse).toEqual(
      expect.objectContaining({
        jsonrpc: '2.0',
        id: 'batch-1',
        result: expect.objectContaining({
          tools: expect.arrayContaining([expect.objectContaining({ name: 'greet' })]),
        }),
      })
    )

    expect(callResponse).toEqual(
      expect.objectContaining({
        jsonrpc: '2.0',
        id: 'batch-2',
        result: expect.objectContaining({
          content: expect.arrayContaining([
            expect.objectContaining({ type: 'text', text: 'Hello, JSON!' }),
          ]),
        }),
      })
    )
  })

  it('should release the request once its JSON response is sent', async () => {
    const toolsListMessage: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'json-req-1',
    }

    const response = await sendPostRequest(server, toolsListMessage, sessionId)
    expect(response.status).toBe(200)
    await response.json()

    // The request is complete, so nothing should still be held for it
    await expect(
      transport.send(
        {
          jsonrpc: '2.0',
          method: 'notifications/message',
          params: { level: 'info', data: 'late' },
        },
        { relatedRequestId: 'json-req-1' }
      )
    ).rejects.toThrow('No connection established for request ID: json-req-1')
  })
})

// Test pre-parsed body handling
describe('StreamableHTTPServerTransport with pre-parsed body', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let sessionId: string
  let parsedBody: unknown = null

  beforeEach(async () => {
    const result = await createTestServer({
      customRequestHandler: async (ctx) => {
        try {
          if (parsedBody !== null) {
            const response = await transport.handleRequest(ctx, parsedBody)
            parsedBody = null // Reset after use

            return response
          }

          return await transport.handleRequest(ctx)
        } catch (error) {
          console.error('Error handling request:', error)
          ctx.text('Internal Server Error', 500)
        }
      },
      sessionIdGenerator: () => crypto.randomUUID(),
    })

    server = result.server
    transport = result.transport

    // Initialize and get session ID
    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)
    sessionId = initResponse.headers.get('mcp-session-id') as string
  })

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  it('should accept pre-parsed request body', async () => {
    // Set up the pre-parsed body
    parsedBody = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'preparsed-1',
    }

    // Send an empty body since we'll use pre-parsed body
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      // Empty body - we're testing pre-parsed body
      body: '',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/event-stream')

    const reader = response.body?.getReader()
    const { value } = await reader!.read()
    const text = new TextDecoder().decode(value)

    // Verify the response used the pre-parsed body
    expect(text).toContain('"id":"preparsed-1"')
    expect(text).toContain('"tools"')
  })

  it('should handle pre-parsed batch messages', async () => {
    parsedBody = [
      { jsonrpc: '2.0', method: 'tools/list', params: {}, id: 'batch-1' },
      {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'greet', arguments: { name: 'PreParsed' } },
        id: 'batch-2',
      },
    ]

    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: '', // Empty as we're using pre-parsed
    })

    expect(response.status).toBe(200)

    const reader = response.body?.getReader()
    const { value } = await reader!.read()
    const text = new TextDecoder().decode(value)

    expect(text).toContain('"id":"batch-1"')
    expect(text).toContain('"tools"')
  })

  it('should prefer pre-parsed body over request body', async () => {
    // Set pre-parsed to tools/list
    parsedBody = {
      jsonrpc: '2.0',
      method: 'tools/list',
      params: {},
      id: 'preparsed-wins',
    }

    // Send actual body with tools/call - should be ignored
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'greet', arguments: { name: 'Ignored' } },
        id: 'ignored-id',
      }),
    })

    expect(response.status).toBe(200)

    const text = await readSSEEvent(response)

    // Should have processed the pre-parsed body
    expect(text).toContain('"id":"preparsed-wins"')
    expect(text).toContain('"tools"')
    expect(text).not.toContain('"ignored-id"')
  })
})

// Test resumability support
describe('StreamableHTTPServerTransport with resumability', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let sessionId: string
  let mcpServer: McpServer
  let onSessionDisconnected: (sessionId: string) => void
  const storedEvents = new Map<string, { eventId: string; message: JSONRPCMessage }>()

  // Simple implementation of EventStore
  const eventStore: EventStore = {
    async storeEvent(streamId: string, message: JSONRPCMessage): Promise<string> {
      const eventId = `${streamId}_${crypto.randomUUID()}`
      storedEvents.set(eventId, { eventId, message })
      return eventId
    },

    async replayEventsAfter(
      lastEventId: EventId,
      {
        send,
      }: {
        send: (eventId: EventId, message: JSONRPCMessage) => Promise<void>
      }
    ): Promise<StreamId> {
      const streamId = lastEventId.split('_')[0]
      // Extract stream ID from the event ID
      // For test simplicity, just return all events with matching streamId that aren't the lastEventId
      for (const [eventId, { message }] of storedEvents.entries()) {
        if (eventId.startsWith(streamId) && eventId !== lastEventId) {
          await send(eventId, message)
        }
      }
      return streamId
    },
  }

  beforeEach(async () => {
    storedEvents.clear()
    onSessionDisconnected = vitest.fn<(sessionId: string) => void>()
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore,
      onsessiondisconnected: onSessionDisconnected,
    })

    server = result.server
    transport = result.transport
    mcpServer = result.mcpServer

    // Verify resumability is enabled on the transport
    // TODO: We have marked this as a private property, so we can't access it directly
    // expect(transport['_eventStore']).toBeDefined()

    // Initialize the server
    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)
    sessionId = initResponse.headers.get('mcp-session-id') as string
    expect(sessionId).toBeDefined()
  })

  afterEach(async () => {
    await stopTestServer({ transport })
    storedEvents.clear()
  })

  it('should store and include event IDs in server SSE messages', async () => {
    // Open a standalone SSE stream
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(sseResponse.status).toBe(200)
    expect(sseResponse.headers.get('content-type')).toBe('text/event-stream')

    // Send a notification that should be stored with an event ID
    const notification: JSONRPCMessage = {
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data: 'Test notification with event ID' },
    }

    // Send the notification via transport
    await transport.send(notification)

    // Read from the stream and verify we got the notification with an event ID
    const text = await readSSEEvent(sseResponse)

    // The response should contain an event ID
    expect(text).toContain('id: ')
    expect(text).toContain('"method":"notifications/message"')

    // Extract the event ID
    const idMatch = text.match(/id: ([^\n]+)/)
    expect(idMatch).toBeTruthy()

    // Verify the event was stored
    const eventId = idMatch![1]
    expect(storedEvents.has(eventId)).toBe(true)
    const storedEvent = storedEvents.get(eventId)
    expect(eventId.startsWith('_GET_stream')).toBe(true)
    expect(storedEvent?.message).toMatchObject(notification)
  })

  it('should store and replay MCP server tool notifications', async () => {
    const onclose = vitest.fn()
    transport.onclose = onclose

    // Establish a standalone SSE stream
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })
    expect(sseResponse.status).toBe(200) // Send a server notification through the MCP server
    await mcpServer.server.sendLoggingMessage({
      level: 'info',
      data: 'First notification from MCP server',
    })

    // Read the notification from the SSE stream
    const reader = sseResponse.body?.getReader()
    const { value } = await reader!.read()
    const text = new TextDecoder().decode(value)

    // Verify the notification was sent with an event ID
    expect(text).toContain('id: ')
    expect(text).toContain('First notification from MCP server')

    // Extract the event ID
    const idMatch = text.match(/id: ([^\n]+)/)
    expect(idMatch).toBeTruthy()
    const firstEventId = idMatch![1]

    // Send a second notification
    await mcpServer.server.sendLoggingMessage({
      level: 'info',
      data: 'Second notification from MCP server',
    })

    // Close the first SSE stream to simulate a disconnect
    await reader!.cancel()
    await vitest.waitFor(() => {
      expect(onSessionDisconnected).toHaveBeenCalledWith(sessionId)
    })
    expect(onclose).not.toHaveBeenCalled()

    // Reconnect with the Last-Event-ID to get missed messages
    const reconnectResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'last-event-id': firstEventId,
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(reconnectResponse.status).toBe(200)
    expect(onclose).not.toHaveBeenCalled()

    // Read the replayed notification
    const reconnectText = await readNSSEEvents(reconnectResponse, 2)

    // Verify we received the second notification that was sent after our stored eventId
    expect(reconnectText).toContain('Second notification from MCP server')
    expect(reconnectText).toContain('id: ')
  })

  it('should store and replay notifications sent while the client is disconnected', async () => {
    const sseResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
    })
    expect(sseResponse.status).toBe(200)

    await mcpServer.server.sendLoggingMessage({ level: 'info', data: 'Received notification' })

    const reader = sseResponse.body?.getReader()
    const { value } = await reader!.read()
    const firstEventId = new TextDecoder().decode(value).match(/id: ([^\n]+)/)?.[1]
    expect(firstEventId).toBeDefined()

    // Drop the stream and wait until the server has seen the disconnect
    await reader!.cancel()
    await vitest.waitFor(() => {
      expect(onSessionDisconnected).toHaveBeenCalledWith(sessionId)
    })

    await mcpServer.server.sendLoggingMessage({ level: 'info', data: 'Missed notification' })
    expect([...storedEvents.values()].map(({ message }) => message)).toContainEqual(
      expect.objectContaining({ params: { level: 'info', data: 'Missed notification' } })
    )

    const reconnectResponse = await server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'last-event-id': firstEventId!,
        'mcp-protocol-version': '2025-03-26',
      },
    })
    expect(reconnectResponse.status).toBe(200)

    // This event store replays every stream, including the initialize response
    const reconnectText = await readNSSEEvents(reconnectResponse, 2)
    expect(reconnectText).toContain('Missed notification')
  })

  it('should not send an event twice when the client reconnects while it is being stored', async () => {
    const events: { eventId: string; message: JSONRPCMessage }[] = []
    let finishStoring: (() => void) | undefined
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore: {
        async storeEvent(streamId, message) {
          const eventId = `${streamId}:${events.length}`
          events.push({ eventId, message })
          if (JSON.stringify(message).includes('Slow notification')) {
            await new Promise<void>((resolve) => {
              finishStoring = resolve
            })
          }
          return eventId
        },
        async replayEventsAfter(lastEventId, { send }) {
          const streamId = lastEventId.split(':')[0]
          for (const { eventId, message } of events) {
            if (eventId.startsWith(`${streamId}:`)) {
              await send(eventId, message)
            }
          }
          return streamId
        },
      },
    })
    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const newSessionId = initResponse.headers.get('mcp-session-id')!

    const sending = result.mcpServer.server.sendLoggingMessage({
      level: 'info',
      data: 'Slow notification',
    })
    await vitest.waitFor(() => {
      expect(finishStoring).toBeDefined()
    })

    const sseResponse = await result.server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': newSessionId,
        'last-event-id': '_GET_stream:none',
        'mcp-protocol-version': '2025-03-26',
      },
    })
    const replayed = await readNSSEEvents(sseResponse, 1)
    expect(replayed).toContain('Slow notification')

    // Read everything sent after the replay until the transport is closed
    const reading = readNSSEEvents(sseResponse, Infinity)
    finishStoring!()
    await sending
    await result.mcpServer.server.sendLoggingMessage({ level: 'info', data: 'Next notification' })
    await result.transport.close()

    const live = await reading
    expect(live).toContain('Next notification')
    expect(live).not.toContain('Slow notification')
  })

  it('should report errors from the session disconnect callback', async () => {
    const onerror = vitest.fn()
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore,
      onsessiondisconnected: () => Promise.reject(new Error('disconnect callback failed')),
    })
    result.transport.onerror = onerror

    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')
    expect(tempSessionId).toBeDefined()

    const sseResponse = await result.server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })
    const reader = sseResponse.body?.getReader()
    expect(reader).toBeDefined()

    await reader?.cancel()
    await vitest.waitFor(() => {
      expect(onerror).toHaveBeenCalledWith(new Error('disconnect callback failed'))
    })

    await stopTestServer({ transport: result.transport })
  })

  it('should keep a resumed standalone stream when the old connection closes late', async () => {
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore: new MemoryEventStore(),
    })
    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const headers = {
      Accept: 'text/event-stream',
      'mcp-session-id': initResponse.headers.get('mcp-session-id')!,
      'mcp-protocol-version': '2025-03-26',
    }

    const oldResponse = await result.server.request('/', { headers })
    await result.mcpServer.server.sendLoggingMessage({ level: 'info', data: 'First' })
    const oldReader = oldResponse.body!.getReader()
    const { value } = await oldReader.read()
    const lastEventId = new TextDecoder().decode(value).match(/id: ([^\n]+)/)![1]

    // The client reconnects while the server still considers the old connection open
    const resumedResponse = await result.server.request('/', {
      headers: { ...headers, 'last-event-id': lastEventId },
    })
    const received = collectSSEEvents(resumedResponse)
    await result.mcpServer.server.sendLoggingMessage({ level: 'info', data: 'Second' })
    await vitest.waitFor(() => {
      expect(received()).toContain('Second')
    })

    await oldReader.cancel()
    await result.mcpServer.server.sendLoggingMessage({ level: 'info', data: 'Third' })
    await vitest.waitFor(() => {
      expect(received()).toContain('Third')
    })

    await stopTestServer({ transport: result.transport })
  })

  it('should send the result on a resumed request stream when the old connection closes late', async () => {
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore: new MemoryEventStore(),
    })
    let finishTool: (() => void) | undefined
    result.mcpServer.registerTool('slow', {}, async (extra) => {
      await extra.sendNotification({
        method: 'notifications/message',
        params: { level: 'info', data: 'Started' },
      })
      await extra.sendNotification({
        method: 'notifications/message',
        params: { level: 'info', data: 'Halfway' },
      })
      await new Promise<void>((resolve) => {
        finishTool = resolve
      })
      return { content: [{ type: 'text', text: 'Slow result' }] }
    })
    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const newSessionId = initResponse.headers.get('mcp-session-id')!

    const oldResponse = await sendPostRequest(
      result.server,
      { jsonrpc: '2.0', method: 'tools/call', params: { name: 'slow' }, id: 'slow-1' },
      newSessionId
    )
    const oldReader = oldResponse.body!.getReader()
    const { value } = await oldReader.read()
    const lastEventId = new TextDecoder().decode(value).match(/id: ([^\n]+)/)![1]

    const resumedResponse = await result.server.request('/', {
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': newSessionId,
        'last-event-id': lastEventId,
        'mcp-protocol-version': '2025-03-26',
      },
    })
    const received = collectSSEEvents(resumedResponse)
    await vitest.waitFor(() => {
      expect(received()).toContain('Halfway')
    })

    await oldReader.cancel()
    finishTool!()
    await vitest.waitFor(() => {
      expect(received()).toContain('Slow result')
    })

    await stopTestServer({ transport: result.transport })
  })

  describe('messages sent while a stream is being replayed', () => {
    const setup = async () => {
      const memoryStore = new MemoryEventStore()
      let finishReplay: (() => void) | undefined
      const result = await createTestServer({
        sessionIdGenerator: () => crypto.randomUUID(),
        eventStore: {
          storeEvent: (streamId, message) => memoryStore.storeEvent(streamId, message),
          async replayEventsAfter(lastEventId, sender) {
            const streamId = await memoryStore.replayEventsAfter(lastEventId, sender)
            await new Promise<void>((resolve) => {
              finishReplay = resolve
            })
            return streamId
          },
        },
      })
      const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
      const newSessionId = initResponse.headers.get('mcp-session-id')!
      const headers = {
        Accept: 'text/event-stream',
        'mcp-session-id': newSessionId,
        'mcp-protocol-version': '2025-03-26',
      }
      return {
        ...result,
        sessionId: newSessionId,
        notify: (data: string) =>
          result.mcpServer.server.sendLoggingMessage({ level: 'info', data }),
        openStream: () => result.server.request('/', { headers }),
        // Read one event, drop the connection and start to resume the stream
        resume: async (response: Response) => {
          const reader = response.body!.getReader()
          const { value } = await reader.read()
          await reader.cancel()
          const lastEventId = new TextDecoder().decode(value).match(/id: ([^\n]+)/)![1]
          const received = collectSSEEvents(
            await result.server.request('/', {
              headers: { ...headers, 'last-event-id': lastEventId },
            })
          )
          await vitest.waitFor(() => {
            expect(finishReplay).toBeDefined()
          })
          return { received, finishReplay: finishReplay! }
        },
      }
    }

    it('should send notifications once and in order', async () => {
      const { transport, notify, openStream, resume } = await setup()
      const response = await openStream()
      await notify('First')
      const { received, finishReplay } = await resume(response)

      await notify('Second')
      await notify('Third')
      finishReplay()
      await vitest.waitFor(() => {
        expect(received()).toContain('Third')
      })
      await notify('Fourth')
      await vitest.waitFor(() => {
        expect(received()).toContain('Fourth')
      })

      expect(received().match(/Second|Third|Fourth/g)).toEqual(['Second', 'Third', 'Fourth'])
      await stopTestServer({ transport })
    })

    it('should send the result of a request only on its own stream', async () => {
      const { server, mcpServer, transport, sessionId, notify, resume } = await setup()
      let finishTool: (() => void) | undefined
      mcpServer.registerTool('slow', {}, async (extra) => {
        await extra.sendNotification({
          method: 'notifications/message',
          params: { level: 'info', data: 'Started' },
        })
        await new Promise<void>((resolve) => {
          finishTool = resolve
        })
        return { content: [{ type: 'text', text: 'Slow result' }] }
      })
      const response = await sendPostRequest(
        server,
        { jsonrpc: '2.0', method: 'tools/call', params: { name: 'slow' }, id: 'slow-1' },
        sessionId
      )
      const { received, finishReplay } = await resume(response)

      await notify('On another stream')
      const send = vitest.spyOn(transport, 'send')
      finishTool!()
      await vitest.waitFor(() => {
        expect(send).toHaveBeenCalled()
      })
      await send.mock.results[0].value
      finishReplay()

      await vitest.waitFor(() => {
        expect(received()).toContain('Slow result')
      })
      expect(received()).not.toContain('On another stream')
      await stopTestServer({ transport })
    })
  })
})

describe('StreamableHTTPServerTransport with an unknown Last-Event-ID', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let sessionId: string
  let eventStore: MemoryEventStore

  const openStream = (lastEventId?: string) =>
    server.request('/', {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
        ...(lastEventId !== undefined && { 'last-event-id': lastEventId }),
      },
    })

  const notify = (data: string) =>
    transport.send({
      jsonrpc: '2.0',
      method: 'notifications/message',
      params: { level: 'info', data },
    })

  beforeEach(async () => {
    eventStore = new MemoryEventStore({ eventsPerStreamBufferSize: 2 })
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      eventStore,
    })
    server = result.server
    transport = result.transport

    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)
    sessionId = initResponse.headers.get('mcp-session-id') as string
  })

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  it('should reject an unknown event id and still accept a new stream', async () => {
    const rejected = await openStream('unknown-id')

    expect(rejected.status).toBe(400)
    expectErrorResponse(await rejected.json(), -32000, /Invalid event ID/)

    const response = await openStream()
    expect(response.status).toBe(200)
    await notify('after the rejection')
    expect(await readSSEEvent(response)).toContain('after the rejection')
  })

  it('should respond with 500 when the event id lookup fails', async () => {
    const onerror = vitest.fn()
    transport.onerror = onerror
    const error = new Error('lookup failed')
    vitest.spyOn(eventStore, 'getStreamIdForEventId').mockRejectedValueOnce(error)

    const response = await openStream('some-id')

    expect(response.status).toBe(500)
    const body = await response.json()
    expectErrorResponse(body, -32000, /Error replaying events/)
    expect(JSON.stringify(body)).not.toContain('lookup failed')
    expect(onerror).toHaveBeenCalledWith(error)
  })

  it('should reject an evicted event id and resume from a stored one', async () => {
    const first = await openStream()
    const reader = first.body!.getReader()
    const ids: string[] = []
    for (const data of ['one', 'two', 'three']) {
      await notify(data)
      const { value } = await reader.read()
      ids.push(new TextDecoder().decode(value).match(/id: ([^\n]+)/)![1])
    }
    await reader.cancel()

    expect((await openStream(ids[0])).status).toBe(400)

    const resumed = await openStream(ids[1])
    expect(resumed.status).toBe(200)
    expect(await readSSEEvent(resumed)).toContain('three')
  })
})

// Test stateless mode
describe('StreamableHTTPServerTransport in stateless mode', () => {
  let server: Hono
  let transports: StreamableHTTPTransport[]

  beforeEach(() => {
    transports = []
    // Without sessions, each request needs its own server and transport
    server = new Hono().all(async (c) => {
      const mcpServer = new McpServer({ name: 'test-server', version: '1.0.0' })
      const transport = new StreamableHTTPTransport()
      transports.push(transport)
      await mcpServer.connect(transport)
      return transport.handleRequest(c)
    })
  })

  afterEach(async () => {
    await Promise.all(transports.map((transport) => stopTestServer({ transport })))
  })

  it('should operate without session ID validation', async () => {
    // Initialize the server first
    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)

    expect(initResponse.status).toBe(200)
    // Should NOT have session ID header in stateless mode
    expect(initResponse.headers.get('mcp-session-id')).toBeNull()

    // Try request without session ID - should work in stateless mode
    const toolsResponse = await sendPostRequest(server, TEST_MESSAGES.toolsList)

    expect(toolsResponse.status).toBe(200)
  })

  it('should handle POST requests with various session IDs in stateless mode', async () => {
    await sendPostRequest(server, TEST_MESSAGES.initialize)

    // Try with a random session ID - should be accepted
    const response1 = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': 'random-id-1',
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/list',
        params: {},
        id: 't1',
      }),
    })
    expect(response1.status).toBe(200)

    // Try with another random session ID - should also be accepted
    const response2 = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-session-id': 'different-id-2',
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/list',
        params: {},
        id: 't2',
      }),
    })
    expect(response2.status).toBe(200)
  })

  it('should not handle a second request with the same transport', async () => {
    const mcpServer = new McpServer({ name: 'test-server', version: '1.0.0' })
    const transport = new StreamableHTTPTransport()
    transports.push(transport)
    await mcpServer.connect(transport)
    const shared = new Hono().all((c) => transport.handleRequest(c))
    const onError = vitest.fn()
    shared.onError((error, c) => {
      onError(error.message)
      return c.text('Internal Server Error', 500)
    })

    const response1 = await sendPostRequest(shared, TEST_MESSAGES.initialize)
    expect(response1.status).toBe(200)

    const response2 = await sendPostRequest(shared, TEST_MESSAGES.toolsList)
    expect(response2.status).toBe(500)
    expect(onError).toHaveBeenCalledWith(
      'Stateless transport cannot be reused across requests. Create a new transport per request.'
    )
  })

  it('should handle many requests with the same transport when it has sessions', async () => {
    const result = await createTestServer()
    transports.push(result.transport)
    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const sessionId = initResponse.headers.get('mcp-session-id') ?? ''

    const response1 = await sendPostRequest(result.server, TEST_MESSAGES.toolsList, sessionId)
    const response2 = await sendPostRequest(result.server, TEST_MESSAGES.toolsList, sessionId)
    expect(response1.status).toBe(200)
    expect(response2.status).toBe(200)
  })
})

// Test onsessionclosed callback
describe('StreamableHTTPServerTransport onsessionclosed callback', () => {
  it('should call onsessionclosed callback when session is closed via DELETE', async () => {
    const mockCallback = vitest.fn()

    // Create server with onsessionclosed callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: mockCallback,
    })

    const tempServer = result.server

    // Initialize to get a session ID
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')
    expect(tempSessionId).toBeDefined()

    // DELETE the session
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(200)
    expect(mockCallback).toHaveBeenCalledWith(tempSessionId)
    expect(mockCallback).toHaveBeenCalledTimes(1)

    // Clean up
    await stopTestServer({ transport: result.transport })
  })

  it('should not call onsessionclosed callback when not provided', async () => {
    // Create server without onsessionclosed callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
    })

    const tempServer = result.server

    // Initialize to get a session ID
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    // DELETE the session - should not throw error
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(200)

    // Clean up
    await stopTestServer(result)
  })

  it('should not call onsessionclosed callback for invalid session DELETE', async () => {
    const mockCallback = vitest.fn()

    // Create server with onsessionclosed callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: mockCallback,
    })

    const tempServer = result.server

    // Initialize to get a valid session
    await sendPostRequest(tempServer, TEST_MESSAGES.initialize)

    // Try to DELETE with invalid session ID
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': 'invalid-session-id',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(404)
    expect(mockCallback).not.toHaveBeenCalled()

    // Clean up
    await stopTestServer(result)
  })

  it('should call onsessionclosed callback with correct session ID when multiple sessions exist', async () => {
    const mockCallback = vitest.fn()

    // Create first server
    const result1 = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: mockCallback,
    })

    const server1 = result1.server

    // Create second server
    const result2 = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: mockCallback,
    })

    const server2 = result2.server

    // Initialize both servers
    const initResponse1 = await sendPostRequest(server1, TEST_MESSAGES.initialize)
    const sessionId1 = initResponse1.headers.get('mcp-session-id')

    const initResponse2 = await sendPostRequest(server2, TEST_MESSAGES.initialize)
    const sessionId2 = initResponse2.headers.get('mcp-session-id')

    expect(sessionId1).toBeDefined()
    expect(sessionId2).toBeDefined()
    expect(sessionId1).not.toBe(sessionId2)

    // DELETE first session
    const deleteResponse1 = await server1.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': sessionId1 ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse1.status).toBe(200)
    expect(mockCallback).toHaveBeenCalledWith(sessionId1)
    expect(mockCallback).toHaveBeenCalledTimes(1)

    // DELETE second session
    const deleteResponse2 = await server2.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': sessionId2 ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse2.status).toBe(200)
    expect(mockCallback).toHaveBeenCalledWith(sessionId2)
    expect(mockCallback).toHaveBeenCalledTimes(2)

    // Clean up
    await stopTestServer({ transport: result1.transport })
    await stopTestServer({ transport: result2.transport })
  })
})

// Test async callbacks for onsessioninitialized and onsessionclosed
describe('StreamableHTTPServerTransport async callbacks', () => {
  it('should support async onsessioninitialized callback', async () => {
    const initializationOrder: string[] = []

    // Create server with async onsessioninitialized callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: async (sessionId: string) => {
        initializationOrder.push('async-start')
        // Simulate async operation
        await new Promise((resolve) => setTimeout(resolve, 10))
        initializationOrder.push('async-end')
        initializationOrder.push(sessionId)
      },
    })

    const tempServer = result.server

    // Initialize to trigger the callback
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    // Give time for async callback to complete
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(initializationOrder).toEqual(['async-start', 'async-end', tempSessionId])

    // Clean up
    await stopTestServer(result)
  })

  it('should support sync onsessioninitialized callback (backwards compatibility)', async () => {
    const capturedSessionId: string[] = []

    // Create server with sync onsessioninitialized callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (sessionId: string) => {
        capturedSessionId.push(sessionId)
      },
    })

    const tempServer = result.server

    // Initialize to trigger the callback
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    expect(capturedSessionId).toEqual([tempSessionId])

    // Clean up
    await stopTestServer(result)
  })

  it('should support async onsessionclosed callback', async () => {
    const closureOrder: string[] = []

    // Create server with async onsessionclosed callback
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: async (sessionId: string) => {
        closureOrder.push('async-close-start')
        // Simulate async operation
        await new Promise((resolve) => setTimeout(resolve, 10))
        closureOrder.push('async-close-end')
        closureOrder.push(sessionId)
      },
    })

    const tempServer = result.server

    // Initialize to get a session ID
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')
    expect(tempSessionId).toBeDefined()

    // DELETE the session
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(200)

    // Give time for async callback to complete
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(closureOrder).toEqual(['async-close-start', 'async-close-end', tempSessionId])

    // Clean up
    await stopTestServer(result)
  })

  it('should propagate errors from async onsessioninitialized callback', async () => {
    const consoleErrorSpy = vitest.spyOn(console, 'error')

    // Create server with async onsessioninitialized callback that throws
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: async () => {
        throw new Error('Async initialization error')
      },
    })

    const tempServer = result.server

    // Initialize should fail when callback throws
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    expect(initResponse.status).toBe(400)

    // Clean up
    consoleErrorSpy.mockRestore()
    await stopTestServer(result)
  })

  async function sendNonInitRequest(
    requestServer: Hono,
    method: 'POST' | 'GET' | 'DELETE',
    sessionId: string
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'mcp-session-id': sessionId,
      'mcp-protocol-version': '2025-03-26',
    }

    if (method === 'GET') {
      headers['Accept'] = 'text/event-stream'
    } else if (method === 'POST') {
      headers['Content-Type'] = 'application/json'
      headers['Accept'] = 'application/json, text/event-stream'
    }

    return requestServer.request('/', {
      method,
      headers,
      body:
        method === 'POST'
          ? JSON.stringify({
              jsonrpc: '2.0',
              method: 'notifications/initialized',
              params: {},
            })
          : undefined,
    })
  }

  async function expectServerNotInitializedResponse(response: Response): Promise<void> {
    if (response.status !== 400) {
      await response.body?.cancel()
    }
    expect(response.status).toBe(400)
    const errorData = await response.json()
    expectErrorResponse(errorData, -32000, /Server not initialized/)
  }

  it('should roll back session when sync onsessioninitialized throws', async () => {
    const error = new Error('Sync initialization error')
    const onerror = vitest.fn()
    const result = await createTestServer({
      sessionIdGenerator: () => 'sync-failed-session',
      onsessioninitialized: () => {
        throw error
      },
    })
    result.transport.onerror = onerror

    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)

    expect(initResponse.status).toBe(400)
    expect(onerror).toHaveBeenCalledTimes(1)
    expect(onerror).toHaveBeenCalledWith(error)
    expect(result.transport.sessionId).toBeUndefined()

    await stopTestServer(result)
  })

  it('should roll back session when async onsessioninitialized rejects', async () => {
    const error = new Error('Async initialization error')
    const onerror = vitest.fn()
    const result = await createTestServer({
      sessionIdGenerator: () => 'async-failed-session',
      onsessioninitialized: async () => {
        throw error
      },
    })
    result.transport.onerror = onerror

    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)

    expect(initResponse.status).toBe(400)
    expect(onerror).toHaveBeenCalledTimes(1)
    expect(onerror).toHaveBeenCalledWith(error)
    expect(result.transport.sessionId).toBeUndefined()

    await stopTestServer(result)
  })

  it('should preserve HTTPException from onsessioninitialized and roll back session', async () => {
    for (const status of [403, 429] as const) {
      const onerror = vitest.fn()
      const result = await createTestServer({
        sessionIdGenerator: () => `http-exception-${status}`,
        onsessioninitialized: () => {
          throw new HTTPException(status, { message: `Rejected with ${status}` })
        },
      })
      result.transport.onerror = onerror

      const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)

      expect(initResponse.status).toBe(status)
      expect(onerror).not.toHaveBeenCalled()
      expect(result.transport.sessionId).toBeUndefined()

      await stopTestServer(result)
    }
  })

  it('should allow initialize retry after onsessioninitialized failure', async () => {
    const failureCases: { fail: () => void | Promise<void>; expectedStatus: number }[] = [
      {
        fail: () => {
          throw new Error('Sync failure')
        },
        expectedStatus: 400,
      },
      {
        fail: async () => {
          throw new Error('Async failure')
        },
        expectedStatus: 400,
      },
      {
        fail: () => {
          throw new HTTPException(403, { message: 'Forbidden' })
        },
        expectedStatus: 403,
      },
    ]

    for (const { fail, expectedStatus } of failureCases) {
      const generatedSessionId = 'retry-session'
      const receivedSessionIds: string[] = []
      const observedSessionIds: (string | undefined)[] = []
      const transportRef: { current?: StreamableHTTPTransport } = {}
      let attempts = 0
      const result = await createTestServer({
        sessionIdGenerator: () => generatedSessionId,
        onsessioninitialized: (sessionId) => {
          attempts += 1
          receivedSessionIds.push(sessionId)
          observedSessionIds.push(transportRef.current?.sessionId)
          if (attempts === 1) {
            return fail()
          }
        },
      })
      transportRef.current = result.transport

      const failedResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
      expect(failedResponse.status).toBe(expectedStatus)
      expect(result.transport.sessionId).toBeUndefined()

      const retryResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
      expect(retryResponse.status).toBe(200)
      expect(retryResponse.headers.get('mcp-session-id')).toBe(generatedSessionId)
      expect(receivedSessionIds).toEqual([generatedSessionId, generatedSessionId])
      expect(observedSessionIds).toEqual([generatedSessionId, generatedSessionId])

      const secondInitResponse = await sendPostRequest(result.server, {
        ...TEST_MESSAGES.initialize,
        id: 'second-init',
      })
      expect(secondInitResponse.status).toBe(400)
      const errorData = await secondInitResponse.json()
      expectErrorResponse(errorData, -32600, /Server already initialized/)

      await stopTestServer(result)
    }
  })

  it('should reject non-initialization requests after failed initialization', async () => {
    const failedSessionId = 'failed-session'
    const result = await createTestServer({
      sessionIdGenerator: () => failedSessionId,
      onsessioninitialized: () => {
        throw new Error('Initialization failed')
      },
    })

    const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
    expect(initResponse.status).toBe(400)

    for (const method of ['POST', 'GET', 'DELETE'] as const) {
      const response = await sendNonInitRequest(result.server, method, failedSessionId)
      await expectServerNotInitializedResponse(response)
    }

    await stopTestServer(result)
  })

  it('should reject non-initialization requests while async onsessioninitialized is pending', async () => {
    let releaseCallback!: () => void
    const callbackPending = new Promise<void>((resolve) => {
      releaseCallback = resolve
    })
    let notifyStarted!: (sessionId: string) => void
    const callbackStarted = new Promise<string>((resolve) => {
      notifyStarted = resolve
    })
    const generatedSessionId = 'pending-session'
    const result = await createTestServer({
      sessionIdGenerator: () => generatedSessionId,
      onsessioninitialized: async (sessionId) => {
        notifyStarted(sessionId)
        await callbackPending
      },
    })

    const initPromise = sendPostRequest(result.server, TEST_MESSAGES.initialize)
    const callbackSessionId = await callbackStarted
    expect(callbackSessionId).toBe(generatedSessionId)

    const responses: Response[] = []
    try {
      for (const method of ['POST', 'GET', 'DELETE'] as const) {
        responses.push(await sendNonInitRequest(result.server, method, generatedSessionId))
      }
    } finally {
      releaseCallback()
    }

    const initResponse = await initPromise
    expect(initResponse.status).toBe(200)
    expect(initResponse.headers.get('mcp-session-id')).toBe(generatedSessionId)
    expect(result.transport.sessionId).toBe(generatedSessionId)

    for (const response of responses) {
      await expectServerNotInitializedResponse(response)
    }

    await stopTestServer(result)
  })

  it('should expose session ID during sync and async initialization and reject re-initialization', async () => {
    for (const isAsync of [false, true]) {
      const generatedSessionId = `successful-session-${isAsync ? 'async' : 'sync'}`
      const observedSessionIds: (string | undefined)[] = []
      const transportRef: { current?: StreamableHTTPTransport } = {}
      const result = await createTestServer({
        sessionIdGenerator: () => generatedSessionId,
        onsessioninitialized: isAsync
          ? async () => {
              observedSessionIds.push(transportRef.current?.sessionId)
            }
          : () => {
              observedSessionIds.push(transportRef.current?.sessionId)
            },
      })
      transportRef.current = result.transport

      const initResponse = await sendPostRequest(result.server, TEST_MESSAGES.initialize)
      expect(initResponse.status).toBe(200)
      expect(initResponse.headers.get('mcp-session-id')).toBe(generatedSessionId)
      expect(observedSessionIds).toEqual([generatedSessionId])

      const secondInitResponse = await sendPostRequest(result.server, {
        ...TEST_MESSAGES.initialize,
        id: 'second-init',
      })
      expect(secondInitResponse.status).toBe(400)
      const errorData = await secondInitResponse.json()
      expectErrorResponse(errorData, -32600, /Server already initialized/)

      await stopTestServer(result)
    }
  })

  it('should propagate errors from async onsessionclosed callback', async () => {
    const consoleErrorSpy = vitest.spyOn(console, 'error')

    // Create server with async onsessionclosed callback that throws
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessionclosed: async () => {
        throw new Error('Async closure error')
      },
    })

    const tempServer = result.server

    // Initialize to get a session ID
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    // DELETE should fail when callback throws
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(500)

    // Clean up
    consoleErrorSpy.mockRestore()
    await stopTestServer(result)
  })

  it('should handle both async callbacks together', async () => {
    const events: string[] = []

    // Create server with both async callbacks
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: async (sessionId: string) => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        events.push(`initialized:${sessionId}`)
      },
      onsessionclosed: async (sessionId: string) => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        events.push(`closed:${sessionId}`)
      },
    })

    const tempServer = result.server

    // Initialize to trigger first callback
    const initResponse = await sendPostRequest(tempServer, TEST_MESSAGES.initialize)
    const tempSessionId = initResponse.headers.get('mcp-session-id')

    // Wait for async callback
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(events).toContain(`initialized:${tempSessionId}`)

    // DELETE to trigger second callback
    const deleteResponse = await tempServer.request('/', {
      method: 'DELETE',
      headers: {
        'mcp-session-id': tempSessionId ?? '',
        'mcp-protocol-version': '2025-03-26',
      },
    })

    expect(deleteResponse.status).toBe(200)

    // Wait for async callback
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(events).toContain(`closed:${tempSessionId}`)
    expect(events).toHaveLength(2)

    // Clean up
    await stopTestServer(result)
  })
})

// Test DNS rebinding protection
describe('StreamableHTTPServerTransport DNS rebinding protection', () => {
  let server: Hono
  let transport: StreamableHTTPTransport
  let baseUrl: URL

  afterEach(async () => {
    if (server && transport) {
      await stopTestServer({ transport })
    }
  })

  describe('Host header validation', () => {
    it('should accept requests with allowed host headers', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['localhost'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      // Note: fetch() automatically sets Host header to match the URL
      // Since we're connecting to localhost:3001 and that's in allowedHosts, this should work
      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Host: 'localhost:3000', // Need this because we are using hono.request()
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response.status).toBe(200)
    })

    it('should reject requests with disallowed host headers', async () => {
      // Test DNS rebinding protection by creating a server that only allows example.com
      // but we're connecting via localhost, so it should be rejected
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['example.com:3001'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response.status).toBe(403)
      const body = await response.json()
      expect(body.error.message).toContain('Invalid Host header:')
    })

    it('should reject GET requests with disallowed host headers', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['example.com:3001'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      const response = await server.request('/', {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
        },
      })

      expect(response.status).toBe(403)
    })
  })

  describe('Origin header validation', () => {
    it('should accept requests with allowed origin headers', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedOrigins: ['http://localhost:3000', 'https://example.com'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response.status).toBe(200)
    })

    it('should reject requests with disallowed origin headers', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedOrigins: ['http://localhost:3000'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Origin: 'http://evil.com',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response.status).toBe(403)
      const body = await response.json()
      expect(body.error.message).toBe('Invalid Origin header: http://evil.com')
    })
  })

  describe('enableDnsRebindingProtection option', () => {
    it('should skip all validations when enableDnsRebindingProtection is false', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['localhost'],
        allowedOrigins: ['http://localhost:3000'],
        enableDnsRebindingProtection: false,
      })
      server = result.server
      transport = result.transport

      const response = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Host: 'evil.com',
          Origin: 'http://evil.com',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      // Should pass even with invalid headers because protection is disabled
      expect(response.status).toBe(200)
    })
  })

  describe('Combined validations', () => {
    it('should validate both host and origin when both are configured', async () => {
      const result = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['localhost'],
        allowedOrigins: ['http://localhost:3001'],
        enableDnsRebindingProtection: true,
      })
      server = result.server
      transport = result.transport

      // Test with invalid origin (host will be automatically correct via fetch)
      const response1 = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Host: 'localhost:3000', // Need this because we are using hono.request()
          Origin: 'http://evil.com',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response1.status).toBe(403)
      const body1 = await response1.json()
      expect(body1.error.message).toBe('Invalid Origin header: http://evil.com')

      // A transport without sessions handles one request, so use a new one
      await stopTestServer({ transport })
      const result2 = await createTestServerWithDnsProtection({
        sessionIdGenerator: undefined,
        allowedHosts: ['localhost'],
        allowedOrigins: ['http://localhost:3001'],
        enableDnsRebindingProtection: true,
      })
      server = result2.server
      transport = result2.transport

      // Test with valid origin
      const response2 = await server.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Host: 'localhost:3000', // Need this because we are using hono.request()
          Origin: 'http://localhost:3001',
        },
        body: JSON.stringify(TEST_MESSAGES.initialize),
      })

      expect(response2.status).toBe(200)
    })
  })
})

describe('strictAcceptHeader option', () => {
  let server: Hono
  let transport: StreamableHTTPTransport

  afterEach(async () => {
    await stopTestServer({ transport })
  })

  it('should reject POST with Accept: application/json only when strict mode is enabled', async () => {
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      strictAcceptHeader: true,
    })
    server = result.server
    transport = result.transport

    // Initialize first (with both Accept types)
    const initResponse = await sendPostRequest(server, TEST_MESSAGES.initialize)
    expect(initResponse.status).toBe(200)
    const sessionId = initResponse.headers.get('mcp-session-id') as string

    // Try POST with only application/json
    const response = await server.request('/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'mcp-session-id': sessionId,
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify(TEST_MESSAGES.toolsList),
    })

    expect(response.status).toBe(406)
    const errorData = await response.json()
    expectErrorResponse(
      errorData,
      -32000,
      /Client must accept both application\/json and text\/event-stream/
    )
  })

  it('should accept POST with both Accept types when strict mode is enabled', async () => {
    const result = await createTestServer({
      sessionIdGenerator: () => crypto.randomUUID(),
      strictAcceptHeader: true,
    })
    server = result.server
    transport = result.transport

    const response = await sendPostRequest(server, TEST_MESSAGES.initialize)
    expect(response.status).toBe(200)
  })
})

/**
 * Helper to create test server with DNS rebinding protection options
 */
async function createTestServerWithDnsProtection(config: {
  sessionIdGenerator: (() => string) | undefined
  allowedHosts?: string[]
  allowedOrigins?: string[]
  enableDnsRebindingProtection?: boolean
}): Promise<{
  server: Hono
  transport: StreamableHTTPTransport
  mcpServer: McpServer
}> {
  const mcpServer = new McpServer(
    { name: 'test-server', version: '1.0.0' },
    { capabilities: { logging: {} } }
  )

  if (config.allowedHosts) {
    config.allowedHosts = config.allowedHosts.map((host) => {
      if (host.includes(':')) {
        return host
      }

      return 'localhost:3000'
    })
  }

  const transport = new StreamableHTTPTransport({
    sessionIdGenerator: config.sessionIdGenerator,
    allowedHosts: config.allowedHosts,
    allowedOrigins: config.allowedOrigins,
    enableDnsRebindingProtection: config.enableDnsRebindingProtection,
  })

  await mcpServer.connect(transport)

  const server = new Hono().all(async (c) => {
    try {
      return await transport.handleRequest(c)
    } catch (error) {
      if (error instanceof HTTPException) {
        return error.getResponse()
      }

      console.error('Error handling request:', error)
      return c.text('Internal Server Error', 500)
    }
  })

  return {
    server,
    transport,
    mcpServer,
  }
}
