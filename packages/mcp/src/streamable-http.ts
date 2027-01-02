/**
 * @module
 * MCP HTTP Streaming Helper for Hono.
 */
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type {
  EventStore,
  StreamableHTTPServerTransportOptions,
} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type {
  JSONRPCMessage,
  MessageExtraInfo,
  RequestId,
  RequestInfo,
} from '@modelcontextprotocol/sdk/types.js'
import {
  DEFAULT_NEGOTIATED_PROTOCOL_VERSION,
  ErrorCode,
  isInitializeRequest,
  isJSONRPCErrorResponse,
  isJSONRPCRequest,
  isJSONRPCResultResponse,
  JSONRPCMessageSchema,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '@modelcontextprotocol/sdk/types.js'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { SSEStreamingApi } from 'hono/streaming'
import { streamSSE } from './streaming'

// Same limit as the official MCP TypeScript SDK
const MAX_BATCH_SIZE = 100

type StoredEvent = { streamId: string; eventId: string; message: JSONRPCMessage }

export class StreamableHTTPTransport implements Transport {
  #started = false
  #hasHandledRequest = false
  #initialized = false
  #onSessionInitialized?: (sessionId: string) => void | Promise<void>
  #onSessionClosed?: (sessionId: string) => void | Promise<void>
  #onSessionDisconnected?: (sessionId: string) => void | Promise<void>
  #sessionIdGenerator?: () => string
  #eventStore?: EventStore
  #enableJsonResponse = false
  #standaloneSseStreamId = '_GET_stream'
  #streamMapping = new Map<
    string,
    {
      ctx: {
        header: (name: string, value: string) => void
        json?: (data: unknown) => void
      }
      stream?: SSEStreamingApi
      replayedEventIds?: Set<string>
      cleanup: () => void
    }
  >()
  // Events stored during each replay that is in progress, as the replay may not include them
  #eventsDuringReplay = new Set<StoredEvent[]>()
  #requestToStreamMapping = new Map<RequestId, string>()
  #requestResponseMap = new Map<RequestId, JSONRPCMessage>()
  #allowedHosts?: string[]
  #allowedOrigins?: string[]
  #enableDnsRebindingProtection: boolean
  #strictAcceptHeader: boolean

  sessionId?: string
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage, extra?: MessageExtraInfo) => void

  constructor(
    options?: StreamableHTTPServerTransportOptions & {
      /**
       * When `true`, strictly requires both `application/json` and `text/event-stream`
       * in the `Accept` header per the MCP spec. When `false` (the default), accepts
       * any of `application/json`, `text/event-stream`, or `*\/\*`, improving
       * compatibility with clients like Gemini CLI, Java MCP SDK, curl, and Open WebUI.
       */
      strictAcceptHeader?: boolean
      /**
       * Called when the standalone GET SSE stream disconnects. The session remains
       * resumable until it is explicitly closed with DELETE.
       */
      onsessiondisconnected?: (sessionId: string) => void | Promise<void>
    }
  ) {
    this.#sessionIdGenerator = options?.sessionIdGenerator
    this.#enableJsonResponse = options?.enableJsonResponse ?? false
    this.#eventStore = options?.eventStore
    this.#onSessionInitialized = options?.onsessioninitialized
    this.#onSessionClosed = options?.onsessionclosed
    this.#onSessionDisconnected = options?.onsessiondisconnected
    this.#allowedHosts = options?.allowedHosts
    this.#allowedOrigins = options?.allowedOrigins
    this.#enableDnsRebindingProtection = options?.enableDnsRebindingProtection ?? false
    this.#strictAcceptHeader = options?.strictAcceptHeader ?? false
  }

  /**
   * Starts the transport. This is required by the Transport interface but is a no-op
   * for the Streamable HTTP transport as connections are managed per-request.
   */
  async start(): Promise<void> {
    if (this.#started) {
      throw new Error('Transport already started')
    }
    this.#started = true
  }

  /**
   * Validates request headers for DNS rebinding protection.
   * @returns Error message if validation fails, undefined if validation passes.
   */
  #validateRequestHeaders(ctx: Context): string | undefined {
    // Skip validation if protection is not enabled
    if (!this.#enableDnsRebindingProtection) {
      return undefined
    }

    // Validate Host header if allowedHosts is configured
    if (this.#allowedHosts && this.#allowedHosts.length > 0) {
      const hostHeader = ctx.req.header('Host')
      if (!hostHeader || !this.#allowedHosts.includes(hostHeader)) {
        return `Invalid Host header: ${hostHeader}`
      }
    }

    // Validate Origin header if allowedOrigins is configured
    if (this.#allowedOrigins && this.#allowedOrigins.length > 0) {
      const originHeader = ctx.req.header('Origin')
      if (!originHeader || !this.#allowedOrigins.includes(originHeader)) {
        return `Invalid Origin header: ${originHeader}`
      }
    }

    return undefined
  }

  /**
   * Handles an incoming HTTP request, whether GET or POST
   */
  async handleRequest(ctx: Context, parsedBody?: unknown): Promise<Response | undefined> {
    // Responses are routed by the JSON-RPC request ID, which the client chooses. Without sessions,
    // nothing ties a request to one client, so a reused transport can mix up the responses.
    if (!this.#sessionIdGenerator && this.#hasHandledRequest) {
      throw new Error(
        'Stateless transport cannot be reused across requests. Create a new transport per request.'
      )
    }
    this.#hasHandledRequest = true

    // Validate request headers for DNS rebinding protection
    const validationError = this.#validateRequestHeaders(ctx)
    if (validationError) {
      throw new HTTPException(403, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: -32000,
            message: validationError,
          },
          id: null,
        }),
      })
    }

    switch (ctx.req.method) {
      case 'GET':
        return this.handleGetRequest(ctx)
      case 'POST':
        return this.handlePostRequest(ctx, parsedBody)
      case 'DELETE':
        return this.handleDeleteRequest(ctx)
      default:
        return this.handleUnsupportedRequest(ctx)
    }
  }

  /**
   * Handles GET requests for SSE stream
   */
  private async handleGetRequest(ctx: Context) {
    try {
      // The client MUST include an Accept header, listing text/event-stream as a supported content type.
      const getAcceptHeader = ctx.req.header('Accept') ?? '*/*'
      if (!getAcceptHeader.includes('text/event-stream') && !getAcceptHeader.includes('*/*')) {
        throw new HTTPException(406, {
          res: Response.json({
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Not Acceptable: Client must accept text/event-stream',
            },
            id: null,
          }),
        })
      }

      // If an Mcp-Session-Id is returned by the server during initialization,
      // clients using the Streamable HTTP transport MUST include it
      // in the Mcp-Session-Id header on all of their subsequent HTTP requests.
      this.#validateSession(ctx)
      this.#validateProtocolVersion(ctx)

      // After initialization, always include the session ID if we have one
      if (this.sessionId !== undefined) {
        ctx.header('mcp-session-id', this.sessionId)
      }

      let streamId: string | ((stream: SSEStreamingApi) => Promise<string>) =
        this.#standaloneSseStreamId
      const replayedEventIds = new Set<string>()

      // Handle resumability: check for Last-Event-ID header
      if (this.#eventStore) {
        const eventStore = this.#eventStore
        const lastEventId = ctx.req.header('last-event-id')
        if (lastEventId) {
          let isUnknownEventId: boolean
          try {
            isUnknownEventId =
              eventStore.getStreamIdForEventId !== undefined &&
              !(await eventStore.getStreamIdForEventId(lastEventId))
          } catch (error) {
            this.onerror?.(error as Error)
            throw new HTTPException(500, {
              res: Response.json({
                jsonrpc: '2.0',
                error: {
                  code: -32000,
                  message: 'Error replaying events',
                },
                id: null,
              }),
            })
          }

          // Reject an unknown event ID, otherwise the stream would never receive any messages
          if (isUnknownEventId) {
            throw new HTTPException(400, {
              res: Response.json({
                jsonrpc: '2.0',
                error: {
                  code: -32000,
                  message: 'Invalid event ID format',
                },
                id: null,
              }),
            })
          }

          streamId = (stream) =>
            eventStore.replayEventsAfter(lastEventId, {
              send: async (eventId: string, message: JSONRPCMessage) => {
                try {
                  await stream.writeSSE({
                    id: eventId,
                    event: 'message',
                    data: JSON.stringify(message),
                  })
                  replayedEventIds.add(eventId)
                } catch {
                  this.onerror?.(new Error('Failed replay events'))
                  throw new HTTPException(500, {
                    message: 'Failed replay events',
                  })
                }
              },
            })
        }
      }

      // Check if there's already an active standalone SSE stream for this session
      if (typeof streamId === 'string' && this.#streamMapping.get(streamId) !== undefined) {
        // Only one GET SSE stream is allowed per session
        throw new HTTPException(409, {
          res: Response.json({
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Conflict: Only one SSE stream is allowed per session',
            },
            id: null,
          }),
        })
      }

      return streamSSE(ctx, async (stream) => {
        const newEvents: StoredEvent[] = []
        this.#eventsDuringReplay.add(newEvents)
        let resolvedStreamId: string
        try {
          resolvedStreamId = typeof streamId === 'string' ? streamId : await streamId(stream)
          // This also sends the events that are added while the loop is running
          for (const { streamId, eventId, message } of newEvents) {
            if (streamId === resolvedStreamId && !replayedEventIds.has(eventId)) {
              replayedEventIds.add(eventId)
              await stream.writeSSE({
                id: eventId,
                event: 'message',
                data: JSON.stringify(message),
              })
            }
          }
        } finally {
          this.#eventsDuringReplay.delete(newEvents)
        }

        // A client can resume a stream before the server notices that the old connection dropped.
        // Close the old one now, otherwise its late abort would unregister this stream.
        this.#streamMapping.get(resolvedStreamId)?.stream?.abort()

        // Keep connection alive
        const keepAlive = setInterval(() => {
          if (!stream.closed) {
            stream.writeSSE({ data: '', event: 'ping' }).catch(() => {
              stream.abort()
            })
          }
        }, 30000)

        // Unref the timer to avoid blocking the server from shutting down
        if (typeof keepAlive === 'object' && 'unref' in keepAlive) {
          ;(keepAlive as any).unref()
        }

        // Assign the response to the standalone SSE stream
        this.#streamMapping.set(resolvedStreamId, {
          ctx: { header: ctx.header },
          stream,
          replayedEventIds,
          cleanup: () => {
            clearInterval(keepAlive)
            this.#streamMapping.delete(resolvedStreamId)
          },
        })

        // Set up close handler for client disconnects. A dropped standalone SSE
        // stream does not terminate the session because it may be resumed.
        stream.onAbort(() => {
          this.#streamMapping.get(resolvedStreamId)?.cleanup()
          const onSessionDisconnected = this.#onSessionDisconnected
          const sessionId = this.sessionId
          if (
            resolvedStreamId === this.#standaloneSseStreamId &&
            onSessionDisconnected &&
            sessionId
          ) {
            Promise.resolve()
              .then(() => onSessionDisconnected(sessionId))
              .catch((error: unknown) => {
                this.onerror?.(error instanceof Error ? error : new Error(String(error)))
              })
          }
        })
      })
    } catch (error) {
      if (error instanceof HTTPException) {
        throw error
      }

      this.onerror?.(error as Error)

      // return JSON-RPC formatted error
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ParseError,
            message: 'Parse error',
            data: String(error),
          },
          id: null,
        }),
      })
    }
  }

  /**
   * Handles POST requests containing JSON-RPC messages
   */
  private async handlePostRequest(ctx: Context, parsedBody?: unknown) {
    try {
      // Validate the Accept header
      const acceptHeader = ctx.req.header('Accept') ?? '*/*'

      const isAcceptable = this.#strictAcceptHeader
        ? acceptHeader.includes('application/json') && acceptHeader.includes('text/event-stream')
        : acceptHeader.includes('application/json') ||
          acceptHeader.includes('text/event-stream') ||
          acceptHeader.includes('*/*')

      if (!isAcceptable) {
        throw new HTTPException(406, {
          res: Response.json({
            jsonrpc: '2.0',
            error: {
              code: ErrorCode.ConnectionClosed,
              message: this.#strictAcceptHeader
                ? 'Not Acceptable: Client must accept both application/json and text/event-stream'
                : 'Not Acceptable: Client must accept application/json or text/event-stream',
            },
            id: null,
          }),
        })
      }

      const ct = ctx.req.header('Content-Type')
      if (!ct?.includes('application/json')) {
        throw new HTTPException(415, {
          res: Response.json({
            jsonrpc: '2.0',
            error: {
              code: ErrorCode.ConnectionClosed,
              message: 'Unsupported Media Type: Content-Type must be application/json',
            },
            id: null,
          }),
        })
      }

      const authInfo: AuthInfo | undefined = ctx.get('auth')
      const requestInfo: RequestInfo = { headers: ctx.req.header() }

      let rawMessage = parsedBody
      if (rawMessage === undefined) {
        rawMessage = await ctx.req.json()
      }

      let messages: JSONRPCMessage[]

      // handle batch and single messages
      if (Array.isArray(rawMessage)) {
        if (rawMessage.length > MAX_BATCH_SIZE) {
          throw new HTTPException(400, {
            res: Response.json({
              jsonrpc: '2.0',
              error: {
                code: ErrorCode.InvalidRequest,
                message: `Invalid Request: Batch must not exceed ${MAX_BATCH_SIZE} messages`,
              },
              id: null,
            }),
          })
        }
        messages = rawMessage.map((msg) => JSONRPCMessageSchema.parse(msg))
      } else {
        messages = [JSONRPCMessageSchema.parse(rawMessage)]
      }

      // Check if this is an initialization request
      // https://spec.modelcontextprotocol.io/specification/2025-03-26/basic/lifecycle/
      const isInitializationRequest = messages.some(isInitializeRequest)
      if (isInitializationRequest) {
        // If it's a server with session management and the session ID is already set we should reject the request
        // to avoid re-initialization.
        if (this.#initialized && this.sessionId !== undefined) {
          throw new HTTPException(400, {
            res: Response.json({
              jsonrpc: '2.0',
              error: {
                code: ErrorCode.InvalidRequest,
                message: 'Invalid Request: Server already initialized',
              },
              id: null,
            }),
          })
        }

        if (messages.length > 1) {
          throw new HTTPException(400, {
            res: Response.json({
              jsonrpc: '2.0',
              error: {
                code: ErrorCode.InvalidRequest,
                message: 'Invalid Request: Only one initialization request is allowed',
              },
              id: null,
            }),
          })
        }
        this.sessionId = this.#sessionIdGenerator?.()
        this.#initialized = true

        // If we have a session ID and an onsessioninitialized handler, call it immediately
        // This is needed in cases where the server needs to keep track of multiple sessions
        if (this.sessionId && this.#onSessionInitialized) {
          await this.#onSessionInitialized(this.sessionId)
        }
      }

      if (!isInitializationRequest) {
        // If an Mcp-Session-Id is returned by the server during initialization,
        // clients using the Streamable HTTP transport MUST include it
        // in the Mcp-Session-Id header on all of their subsequent HTTP requests.
        this.#validateSession(ctx)
        // Mcp-Protocol-Version header is required for all requests after initialization.
        this.#validateProtocolVersion(ctx)
      }

      // check if it contains requests
      const hasRequests = messages.some(isJSONRPCRequest)

      if (!hasRequests) {
        // handle each message
        for (const message of messages) {
          this.onmessage?.(message, { authInfo, requestInfo })
        }

        // if it only contains notifications or responses, return 202 with no body
        return ctx.body(null, 202, { 'Content-Type': 'application/json' })
      }

      if (hasRequests) {
        // Responses are routed by request ID, so a reused ID would take over a pending request
        const ids = messages.filter(isJSONRPCRequest).map(({ id }) => id)
        const isPending = (id: RequestId) =>
          this.#streamMapping.has(this.#requestToStreamMapping.get(id) ?? '')
        if (new Set(ids).size !== ids.length || ids.some(isPending)) {
          throw new HTTPException(400, {
            res: Response.json({
              jsonrpc: '2.0',
              error: {
                code: ErrorCode.InvalidRequest,
                message: 'Invalid Request: Request ID is already in use',
              },
              id: null,
            }),
          })
        }

        // The default behavior is to use SSE streaming
        // but in some cases server will return JSON responses
        const streamId = crypto.randomUUID()

        if (!this.#enableJsonResponse && this.sessionId !== undefined) {
          ctx.header('mcp-session-id', this.sessionId)
        }

        if (this.#enableJsonResponse) {
          // Store the response for this request to send messages back through this connection
          // We need to track by request ID to maintain the connection
          const result = await new Promise<Response>((resolve) => {
            for (const message of messages) {
              if (isJSONRPCRequest(message)) {
                this.#streamMapping.set(streamId, {
                  ctx: {
                    header: ctx.header,
                    json: (data) => {
                      resolve(ctx.json(data as JSONRPCMessage))
                    },
                  },
                  cleanup: () => {
                    this.#streamMapping.delete(streamId)
                  },
                })
                this.#requestToStreamMapping.set(message.id, streamId)
              }
            }

            // handle each message
            for (const message of messages) {
              this.onmessage?.(message, { authInfo, requestInfo })
            }
          })

          return result
        }

        return streamSSE(ctx, async (stream) => {
          // Store the response for this request to send messages back through this connection
          // We need to track by request ID to maintain the connection
          for (const message of messages) {
            if (isJSONRPCRequest(message)) {
              this.#streamMapping.set(streamId, {
                ctx: { header: ctx.header },
                stream,
                cleanup: () => {
                  this.#streamMapping.delete(streamId)
                },
              })
              this.#requestToStreamMapping.set(message.id, streamId)
            }
          }

          // handle each message
          for (const message of messages) {
            this.onmessage?.(message, { authInfo, requestInfo })
          }
          // The server SHOULD NOT close the SSE stream before sending all JSON-RPC responses
          // This will be handled by the send() method when responses are ready

          // Set up close handler for client disconnects
          stream.onAbort(() => {
            this.#streamMapping.get(streamId)?.cleanup()
          })
        })
      }
    } catch (error) {
      if (error instanceof HTTPException) {
        throw error
      }

      this.onerror?.(error as Error)

      // return JSON-RPC formatted error
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ParseError,
            message: 'Parse error',
            data: String(error),
          },
          id: null,
        }),
      })
    }
  }

  /**
   * Handles DELETE requests to terminate sessions
   */
  private async handleDeleteRequest(ctx: Context) {
    this.#validateSession(ctx)
    this.#validateProtocolVersion(ctx)

    if (this.#onSessionClosed && this.sessionId) {
      await Promise.resolve(this.#onSessionClosed(this.sessionId))
    }

    await this.close()
    return ctx.body(null, 200)
  }

  /**
   * Handles unsupported requests (PUT, PATCH, etc.)
   */
  private handleUnsupportedRequest(ctx: Context) {
    return ctx.json(
      {
        jsonrpc: '2.0',
        error: {
          code: ErrorCode.ConnectionClosed,
          message: 'Method not allowed.',
        },
        id: null,
      },
      {
        status: 405,
        headers: {
          Allow: 'GET, POST, DELETE',
        },
      }
    )
  }

  /**
   * Validates session ID for non-initialization requests
   * Returns true if the session is valid, false otherwise
   */
  #validateSession(ctx: Context): boolean {
    if (this.#sessionIdGenerator === undefined) {
      // If the sessionIdGenerator ID is not set, the session management is disabled
      // and we don't need to validate the session ID
      return true
    }
    if (!this.#initialized) {
      // If the server has not been initialized yet, reject all requests
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ConnectionClosed,
            message: 'Bad Request: Server not initialized',
          },
          id: null,
        }),
      })
    }

    const sessionId = ctx.req.header('mcp-session-id')

    if (!sessionId) {
      // Non-initialization requests without a session ID should return 400 Bad Request
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ConnectionClosed,
            message: 'Bad Request: Mcp-Session-Id header is required',
          },
          id: null,
        }),
      })
    }

    if (sessionId.includes(', ')) {
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ConnectionClosed,
            message: 'Bad Request: Mcp-Session-Id header must be a single value',
          },
          id: null,
        }),
      })
    }

    if (sessionId !== this.sessionId) {
      // Reject requests with invalid session ID with 404 Not Found
      throw new HTTPException(404, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.RequestTimeout,
            message: 'Session not found',
          },
          id: null,
        }),
      })
    }

    return true
  }

  #validateProtocolVersion(ctx: Context): boolean {
    let protocolVersion = DEFAULT_NEGOTIATED_PROTOCOL_VERSION
    const rawProtocolVersion = ctx.req.header('mcp-protocol-version')
    if (rawProtocolVersion) {
      const versions = rawProtocolVersion.split(',').map((v) => v.trim())
      protocolVersion = versions[versions.length - 1]
    }

    if (!SUPPORTED_PROTOCOL_VERSIONS.includes(protocolVersion)) {
      throw new HTTPException(400, {
        res: Response.json({
          jsonrpc: '2.0',
          error: {
            code: ErrorCode.ConnectionClosed,
            message: `Bad Request: Unsupported protocol version (supported versions: ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')})`,
          },
          id: null,
        }),
      })
    }
    return true
  }

  async close(): Promise<void> {
    // Close all SSE connections

    for (const { stream } of this.#streamMapping.values()) {
      stream?.abort()
    }

    this.#streamMapping.clear()

    // Clear any pending responses
    this.#requestResponseMap.clear()
    this.onclose?.()
  }

  async #storeEvent(
    eventStore: EventStore,
    streamId: string,
    message: JSONRPCMessage
  ): Promise<string> {
    const eventId = await eventStore.storeEvent(streamId, message)
    for (const events of this.#eventsDuringReplay) {
      events.push({ streamId, eventId, message })
    }
    return eventId
  }

  async send(message: JSONRPCMessage, options?: { relatedRequestId?: RequestId }): Promise<void> {
    let requestId = options?.relatedRequestId
    if (isJSONRPCResultResponse(message) || isJSONRPCErrorResponse(message)) {
      // If the message is a response, use the request ID from the message
      requestId = message.id
    }

    // Check if this message should be sent on the standalone SSE stream (no request ID)
    // Ignore notifications from tools (which have relatedRequestId set)
    // Those will be sent via dedicated response SSE streams
    if (requestId === undefined) {
      // For standalone SSE streams, we can only send requests and notifications
      if (isJSONRPCResultResponse(message) || isJSONRPCErrorResponse(message)) {
        throw new Error(
          'Cannot send a response on a standalone SSE stream unless resuming a previous client request'
        )
      }

      // Generate and store event ID if event store is provided
      // Store it even if the stream is disconnected, so it can be replayed on reconnect
      let eventId: string | undefined
      if (this.#eventStore) {
        // Stores the event and gets the generated event ID
        eventId = await this.#storeEvent(this.#eventStore, this.#standaloneSseStreamId, message)
      }

      // The stream may have been closed or replaced while the event was being stored
      const standaloneSse = this.#streamMapping.get(this.#standaloneSseStreamId)

      if (standaloneSse === undefined) {
        // The spec says the server MAY send messages on the stream, so it's ok to discard if no stream
        return
      }

      // A stream opened while the event was being stored may have replayed it already
      if (eventId !== undefined && standaloneSse.replayedEventIds?.has(eventId)) {
        return
      }

      // Send the message to the standalone SSE stream
      return standaloneSse.stream?.writeSSE({
        id: eventId,
        event: 'message',
        data: JSON.stringify(message),
      })
    }

    // Get the response for this request
    const streamId = this.#requestToStreamMapping.get(requestId)
    if (!streamId) {
      throw new Error(`No connection established for request ID: ${String(requestId)}`)
    }

    // For SSE responses, generate event ID if event store is provided
    let eventId: string | undefined
    if (!this.#enableJsonResponse && this.#eventStore) {
      eventId = await this.#storeEvent(this.#eventStore, streamId, message)
    }

    // The stream may have been closed or replaced while the event was being stored
    const response = this.#streamMapping.get(streamId)

    // A stream opened while the event was being stored may have replayed it already
    if (
      !this.#enableJsonResponse &&
      response &&
      !(eventId !== undefined && response.replayedEventIds?.has(eventId))
    ) {
      // Write the event to the response stream
      await response.stream?.writeSSE({
        id: eventId,
        event: 'message',
        data: JSON.stringify(message),
      })
    }

    if (isJSONRPCResultResponse(message) || isJSONRPCErrorResponse(message)) {
      // The client disconnected before the response was ready, so there is nowhere to deliver it
      if (!response) {
        this.#requestToStreamMapping.delete(requestId)
        return
      }

      this.#requestResponseMap.set(requestId, message)
      const relatedIds = Array.from(this.#requestToStreamMapping.entries())
        .filter(([, streamId]) => this.#streamMapping.get(streamId) === response)
        .map(([id]) => id)
      // Check if we have responses for all requests using this connection
      const allResponsesReady = relatedIds.every((id) => this.#requestResponseMap.has(id))

      if (allResponsesReady) {
        if (this.#enableJsonResponse) {
          // All responses ready, send as JSON
          if (this.sessionId !== undefined) {
            response.ctx.header('mcp-session-id', this.sessionId)
          }

          const responses = relatedIds.map((id) => this.#requestResponseMap.get(id)!)

          response.ctx.json?.(responses.length === 1 ? responses[0] : responses)
          // Unlike an SSE stream, which is cleaned up when aborted, release the connection here
          response.cleanup()
        } else {
          response.stream?.abort()
        }
        // Clean up
        for (const id of relatedIds) {
          this.#requestResponseMap.delete(id)
          this.#requestToStreamMapping.delete(id)
        }
      }
    }
  }
}
