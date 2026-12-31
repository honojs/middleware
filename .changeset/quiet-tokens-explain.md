---
'@hono/oauth-providers': patch
---

Report the `error_description` of Microsoft Entra ID, such as `AADSTS7000215: Invalid client secret provided`, when the code exchange or a token refresh fails, instead of only the error code
