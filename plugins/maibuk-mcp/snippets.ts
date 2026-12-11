export type SnippetKind = "claudeCode" | "codex" | "openCode" | "cursor";

export const SNIPPET_KINDS: readonly SnippetKind[] = ["claudeCode", "codex", "openCode", "cursor"];

export interface SnippetValues {
  url: string;
  key: string;
}

export function mcpUrl(address: string): string {
  return `${address.replace(/\/+$/, "")}/mcp`;
}

export function claudeCodeSnippet({ url, key }: SnippetValues): string {
  return `claude mcp add --transport http maibuk ${url} --header "Authorization: Bearer ${key}"`;
}

export function codexSnippet({ url, key }: SnippetValues): string {
  return [
    "[mcp_servers.maibuk]",
    `url = "${url}"`,
    `http_headers = { Authorization = "Bearer ${key}" }`,
  ].join("\n");
}

export function openCodeSnippet({ url, key }: SnippetValues): string {
  return JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      mcp: {
        maibuk: {
          type: "remote",
          url,
          enabled: true,
          oauth: false,
          headers: { Authorization: `Bearer ${key}` },
        },
      },
    },
    null,
    2
  );
}

export function cursorSnippet({ url, key }: SnippetValues): string {
  return JSON.stringify(
    {
      mcpServers: {
        maibuk: { url, headers: { Authorization: `Bearer ${key}` } },
      },
    },
    null,
    2
  );
}

export function snippet(kind: SnippetKind, values: SnippetValues): string {
  switch (kind) {
    case "claudeCode":
      return claudeCodeSnippet(values);
    case "codex":
      return codexSnippet(values);
    case "openCode":
      return openCodeSnippet(values);
    case "cursor":
      return cursorSnippet(values);
  }
}
