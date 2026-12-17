---
status: accepted
---

# Plugin Secrets reach the URL and body through explicit placeholders

Some APIs take a credential in the URL or the request body, not a header. One example is the Telegram Bot API, `https://api.telegram.org/bot<token>/sendMessage`. So `network.fetch` takes `secretPlaceholders` beside `secretHeaders`. It maps a placeholder string the Plugin picks to the name of one of its Plugin Secrets. The broker replaces each placeholder in the URL path and query and in the body, so the value never reaches the Worker (ADR 0023). Decided in #1455.

The rules:

- A placeholder may appear only in the path, the query, or the body. One found in the scheme, userinfo, host, port, or fragment is refused with `invalid-params`. The host check runs on the URL as the Plugin wrote it. After substitution, the URL is parsed again and its origin must be unchanged.
- Each placeholder must appear at least once in the URL or body, and may appear many times. An empty placeholder is refused, and so is one placeholder that contains another. Substitution is one left-to-right pass, so a placeholder inside a secret's value is never replaced.
- In the path, the value is percent-encoded except for the characters a path segment allows as-is (RFC 3986 `pchar`). In the query, it is encoded with `encodeURIComponent`. In the body, it goes in raw. A value can never add a `/`, `?`, `#`, or `&` that changes the URL's structure.
- Injecting a Plugin Secret needs only the `network:<host>` Plugin Permission, for headers, URL, and body alike. The `secrets` Plugin Permission covers only `secrets.set`, `secrets.delete`, and `secrets.listNames`.
- Error messages name only the host. If a value appears in the returned response headers or `statusText`, it is replaced with its placeholder. The response body is not cleaned.

## Considered Options

- A reserved marker such as `{{secret:name}}` in `url` and `body`: rejected. It reserves syntax in every URL and body ever sent, and a body that needs that literal text would need an escape rule. With explicit placeholders, the Plugin picks text that doesn't otherwise appear, which matches `secretHeaders`.
- `encodeURIComponent` in the path too: rejected. It encodes the `:` in tokens such as Telegram's `123:ABC`, which a path segment may carry as-is.
- Requiring the `secrets` Plugin Permission for injection: rejected. It would break Plugins that use `secretHeaders` today with only `network:<host>`, so it isn't additive (ADR 0029). It also adds no safety, because the host grant is what decides where a secret can go.
- Placeholders inside `headers` values, for prefixes such as `Bot <TOKEN>`: deferred until a Plugin needs it.

## Consequences

- An endpoint that echoes its request back in the response body can reveal a Plugin Secret to the Plugin. `secretHeaders` has the same limit today. Body chunks stream at up to 64 KB, so a value split across two chunks can't be cleaned reliably.
- A Plugin Secret in the URL ends up in the granted host's access logs. The API reference says so.
