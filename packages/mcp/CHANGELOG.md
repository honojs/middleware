# @hono/mcp

## 0.4.7

### Patch Changes

- [#2483](https://github.com/honojs/middleware/pull/2483) [`4ccc682`](https://github.com/honojs/middleware/commit/4ccc6827742d3ff040f96ba7c9bd0c61e46a7fcd) Thanks [@loocnguyn](https://github.com/loocnguyn)! - Parse JSON request bodies with case-insensitive `Content-Type` headers in OAuth authorize and revoke handlers.

## 0.4.6

### Patch Changes

- [#2476](https://github.com/honojs/middleware/pull/2476) [`ebda568`](https://github.com/honojs/middleware/commit/ebda56855f3099f1c26e021f3637f13e1b7c9f46) Thanks [@Udene1](https://github.com/Udene1)! - Reject JSON-RPC batches of more than 100 messages with a 400 error.

- [#2465](https://github.com/honojs/middleware/pull/2465) [`2689ca8`](https://github.com/honojs/middleware/commit/2689ca89f85f77cfa6e1f9a0978a0704b07b7a1a) Thanks [@davidbolton1](https://github.com/davidbolton1)! - Send `resource_metadata` when a token is rejected and use the RFC 6750 error codes in the `bearerAuth` challenge

- [#2460](https://github.com/honojs/middleware/pull/2460) [`48c2409`](https://github.com/honojs/middleware/commit/48c2409d28f87d9b788276282b4a6d1f9e12a362) Thanks [@jomylak](https://github.com/jomylak)! - Advertise `none` in `token_endpoint_auth_methods_supported`, since the token endpoint accepts public clients

## 0.4.5

### Patch Changes

- [#2373](https://github.com/honojs/middleware/pull/2373) [`46d88e5`](https://github.com/honojs/middleware/commit/46d88e58ab567ef7e6efb12b3fb2a501d9206957) Thanks [@davidbolton1](https://github.com/davidbolton1)! - Serve the protected resource metadata at the URL that `bearerAuth` advertises and allow cross-origin requests to the `simpleMcpAuthRouter` metadata

## 0.4.4

### Patch Changes

- [#2440](https://github.com/honojs/middleware/pull/2440) [`d39620c`](https://github.com/honojs/middleware/commit/d39620ca09e40e0cffaad2ff732b7cc9910a5bcb) Thanks [@AakashMutum](https://github.com/AakashMutum)! - Reject an unknown `Last-Event-ID` with a 400 instead of opening a stream that never receives messages. This applies to `MemoryEventStore` and to any event store that implements `getStreamIdForEventId`. Subclasses of `MemoryEventStore` that generate their own event IDs should override `getStreamIdForEventId` as well

- [#2442](https://github.com/honojs/middleware/pull/2442) [`f62cb3e`](https://github.com/honojs/middleware/commit/f62cb3e5ecffef36d343f2d01c929e1133364c46) Thanks [@Gourav224](https://github.com/Gourav224)! - Evict the least recently used stream from `MemoryEventStore` instead of the first created one, so that the events of a long-lived stream can still be replayed after many requests

- [#2443](https://github.com/honojs/middleware/pull/2443) [`5036764`](https://github.com/honojs/middleware/commit/5036764be226ed6b72ddc40b23371ed2f169bb2a) Thanks [@Gourav224](https://github.com/Gourav224)! - Send the messages that arrive while a client is resuming an SSE stream, instead of dropping them until the next reconnect

## 0.4.3

### Patch Changes

- [#2305](https://github.com/honojs/middleware/pull/2305) [`3822cda`](https://github.com/honojs/middleware/commit/3822cda53064855474a2b5b7174e40a329909b74) Thanks [@Aditya-linux](https://github.com/Aditya-linux)! - Accept JSON Content-Type headers with parameters in the OAuth token and client authentication handlers.

- [#2412](https://github.com/honojs/middleware/pull/2412) [`20baba9`](https://github.com/honojs/middleware/commit/20baba9b6e8b658707000939775fe8b81e470f69) Thanks [@deepunyk](https://github.com/deepunyk)! - Keep sending messages on a resumed SSE stream when the server notices late that the old connection dropped

- [#2403](https://github.com/honojs/middleware/pull/2403) [`b285039`](https://github.com/honojs/middleware/commit/b285039893caf44e86dc01fc408c384a8023ab81) Thanks [@AakashMutum](https://github.com/AakashMutum)! - Store notifications sent while the standalone SSE stream is disconnected in the `eventStore`, so they are replayed on reconnect

## 0.4.2

### Patch Changes

- [#2356](https://github.com/honojs/middleware/pull/2356) [`742df67`](https://github.com/honojs/middleware/commit/742df679b926f35cf2e5a8cc458563fb140c013c) Thanks [@asleugim](https://github.com/asleugim)! - fix(mcp): preserve `state` parameter on OAuth authorization error redirects per RFC 6749

- [#2374](https://github.com/honojs/middleware/pull/2374) [`c1c5a1d`](https://github.com/honojs/middleware/commit/c1c5a1de2800947c2d369df9953c6a5beb2f14a3) Thanks [@davidbolton1](https://github.com/davidbolton1)! - Read form-encoded bodies in the revocation and authorization handlers

## 0.4.1

### Patch Changes

- [#2317](https://github.com/honojs/middleware/pull/2317) [`d7c4910`](https://github.com/honojs/middleware/commit/d7c49102ea5c06c3b181ffbf7398689f38f8b5f8) Thanks [@aktrips36](https://github.com/aktrips36)! - Release a request once its response is sent with `enableJsonResponse`, so a session no longer retains every request it has handled

## 0.4.0

### Minor Changes

- [#2291](https://github.com/honojs/middleware/pull/2291) [`c36fff8`](https://github.com/honojs/middleware/commit/c36fff88f4dd725a9706db0027f20437aad59330) Thanks [@hono-kun](https://github.com/apps/hono-kun)! - `StreamableHTTPTransport` without `sessionIdGenerator` now handles only one request and throws an error on the second one. A shared transport without sessions could send a response to another client. Create a transport for each request, or set `sessionIdGenerator`.

## 0.3.6

### Patch Changes

- [#2230](https://github.com/honojs/middleware/pull/2230) [`1eb71f6`](https://github.com/honojs/middleware/commit/1eb71f62c7b84a24037467ca47baf4dbd25bd793) Thanks [@Ethan-OwO](https://github.com/Ethan-OwO)! - Return 202 Accepted with no body for notification and response-only requests, as required by the Streamable HTTP spec

## 0.3.5

### Patch Changes

- [#2221](https://github.com/honojs/middleware/pull/2221) [`b4986d9`](https://github.com/honojs/middleware/commit/b4986d91a20298ff6348b0797e9ff4954dda0053) Thanks [@yusukebe](https://github.com/yusukebe)! - Enforce the rate limits of `mcpAuthRouter` per client address, and generate `client_secret` from the CSPRNG

## 0.3.4

### Patch Changes

- [#2165](https://github.com/honojs/middleware/pull/2165) [`c827a78`](https://github.com/honojs/middleware/commit/c827a7824c9ba6317ab10625e65066861c354310) Thanks [@spideydotjs](https://github.com/spideydotjs)! - fix(mcp): align unsupported protocol version status with spec (400) and handle multi-value headers

  - Respond with HTTP 400 Bad Request instead of 404 Not Found when receiving an unsupported `MCP-Protocol-Version` header, conforming to the Streamable HTTP specification.
  - Handle repeated headers combined into comma-separated strings by WHATWG `Headers.get()`:
    - Reject duplicate `Mcp-Session-Id` headers with HTTP 400 Bad Request.
    - Resolve multiple `MCP-Protocol-Version` values to the last specified version.

## 0.3.3

### Patch Changes

- [#2197](https://github.com/honojs/middleware/pull/2197) [`595368b`](https://github.com/honojs/middleware/commit/595368bff74cf1f3dcae2d5d49fa6b0f0eee1242) Thanks [@itsdouges](https://github.com/itsdouges)! - Discard responses for requests whose client disconnected instead of retaining them until the transport closes

## 0.3.2

### Patch Changes

- [#2075](https://github.com/honojs/middleware/pull/2075) [`e73716f939f7fb18fcdea5f51b1bd8068294e881`](https://github.com/honojs/middleware/commit/e73716f939f7fb18fcdea5f51b1bd8068294e881) Thanks [@edenbuilds](https://github.com/edenbuilds)! - Add `onsessiondisconnected` so apps can detect standalone GET SSE disconnects without treating a resumable session as closed.

## 0.3.1

### Patch Changes

- [#2024](https://github.com/honojs/middleware/pull/2024) [`a57c2628abe935102a20059f865bbbbff2434c26`](https://github.com/honojs/middleware/commit/a57c2628abe935102a20059f865bbbbff2434c26) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: bump `@hono/mcp`

## 0.3.0

### Minor Changes

- [#1774](https://github.com/honojs/middleware/pull/1774) [`9575cbc4b8b32bb1605a465a414a9728f1a6ef9b`](https://github.com/honojs/middleware/commit/9575cbc4b8b32bb1605a465a414a9728f1a6ef9b) Thanks [@bookernath](https://github.com/bookernath)! - relax Accept header validation to accept `application/json`, `text/event-stream`, or `*/*` individually, improving compatibility with Gemini CLI, Java MCP SDK, Open WebUI, and curl. Add `strictAcceptHeader` option for strict MCP spec compliance.

## 0.2.5

### Patch Changes

- [#1824](https://github.com/honojs/middleware/pull/1824) [`6bb1522fad20fdd02bf6822d70332bd70287ad84`](https://github.com/honojs/middleware/commit/6bb1522fad20fdd02bf6822d70332bd70287ad84) Thanks [@arjunkmrm](https://github.com/arjunkmrm)! - fix: allow loopback redirect_uri with any port per RFC 8252

## 0.2.4

### Patch Changes

- [#1760](https://github.com/honojs/middleware/pull/1760) [`402b8cf6aeb541f7c9b5ada8cba9c345ebaefdf9`](https://github.com/honojs/middleware/commit/402b8cf6aeb541f7c9b5ada8cba9c345ebaefdf9) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - allow `issuerUrl` to accept a string for exact issuer representation in OAuth metadata

## 0.2.3

### Patch Changes

- [#1659](https://github.com/honojs/middleware/pull/1659) [`1d51a78dd5ae9d0d1ee5202dfc36dbbf5d94b466`](https://github.com/honojs/middleware/commit/1d51a78dd5ae9d0d1ee5202dfc36dbbf5d94b466) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - Updated import for the latest version of mcp sdk

## 0.2.2

### Patch Changes

- [#1614](https://github.com/honojs/middleware/pull/1614) [`a213ed9af0ecfaac82d9c5654d6d89b09787c60c`](https://github.com/honojs/middleware/commit/a213ed9af0ecfaac82d9c5654d6d89b09787c60c) Thanks [@AielloChan](https://github.com/AielloChan)! - Change mcp content type to json

## 0.2.1

### Patch Changes

- [#1596](https://github.com/honojs/middleware/pull/1596) [`0c457fdb6389cb6bc582daa76fc3874242f36c89`](https://github.com/honojs/middleware/commit/0c457fdb6389cb6bc582daa76fc3874242f36c89) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - updated zod and @modelcontextprotocol/sdk versions

## 0.2.0

### Minor Changes

- [#1318](https://github.com/honojs/middleware/pull/1318) [`168a6b6c82dab4b576ef6a5daab9db45d4a2d4bf`](https://github.com/honojs/middleware/commit/168a6b6c82dab4b576ef6a5daab9db45d4a2d4bf) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - Minor improvements and added support for Auth

## 0.1.5

### Patch Changes

- [#1535](https://github.com/honojs/middleware/pull/1535) [`ccecb395835fd09c144815052c5bdd01e21743eb`](https://github.com/honojs/middleware/commit/ccecb395835fd09c144815052c5bdd01e21743eb) Thanks [@BYK](https://github.com/BYK)! - unref keepAlive timer to allow server shutdown

## 0.1.4

### Patch Changes

- [#1448](https://github.com/honojs/middleware/pull/1448) [`c7b0602112e2b4f6974f273a97f58de0f88ba191`](https://github.com/honojs/middleware/commit/c7b0602112e2b4f6974f273a97f58de0f88ba191) Thanks [@yusukebe](https://github.com/yusukebe)! - chore: bump the version for jsr

## 0.1.3

### Patch Changes

- [#1446](https://github.com/honojs/middleware/pull/1446) [`4093da0964fde4983d9be797769bde9cf56f7e56`](https://github.com/honojs/middleware/commit/4093da0964fde4983d9be797769bde9cf56f7e56) Thanks [@yusukebe](https://github.com/yusukebe)! - chore(mcp): fix the version mismatch beween jsr and npm

## 0.1.2

### Patch Changes

- [#1342](https://github.com/honojs/middleware/pull/1342) [`6658a4e451ab306ba6e14cfc961db6af4d6da844`](https://github.com/honojs/middleware/commit/6658a4e451ab306ba6e14cfc961db6af4d6da844) Thanks [@inverted-capital](https://github.com/inverted-capital)! - SSE keepalive timers cleaned up on close

## 0.1.1

### Patch Changes

- [#1332](https://github.com/honojs/middleware/pull/1332) [`a18ed63fba9e57fc89b39d52bf32e58d9f386587`](https://github.com/honojs/middleware/commit/a18ed63fba9e57fc89b39d52bf32e58d9f386587) Thanks [@yusukebe](https://github.com/yusukebe)! - chore: publish to jsr

## 0.1.0

### Minor Changes

- [#1178](https://github.com/honojs/middleware/pull/1178) [`1baa0b281dd4170f0003f9353a5f4c33fdcca610`](https://github.com/honojs/middleware/commit/1baa0b281dd4170f0003f9353a5f4c33fdcca610) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - init release
