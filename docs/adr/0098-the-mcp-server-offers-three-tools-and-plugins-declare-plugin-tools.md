---
status: accepted
---

# The MCP Server offers three tools, and Plugins declare Plugin Tools

The MCP Server sent every Agent the definitions of all 18 tools, 4,623 tokens by the repo's own count (characters over four, `FIXED_COST` in `src/test/support/mcp-eval/tasks.ts`), and that grew with each tool. No Plugin could add a tool of its own. Two decisions fix both: the MCP Server offers exactly three tools, and any Plugin can declare Plugin Tools that the host carries between Plugins.

## The MCP Server

- It offers `list_tools`, `get_tool`, and `call_tool`, and nothing else. `list_tools` answers every available tool as a name and one short line, grouped by owner and marked when it writes, with an optional owner filter. `get_tool` answers the full description and input schema for one or more names. `call_tool` runs one.
- What an Agent always loads (the server instructions plus the three definitions) is at most 1,500 tokens by that same count, and should be as far below it as it can be. A gate test fails above it. The tool list is outside the cap because it is read only when needed.
- The instructions name the broad areas (Books, Chapters, Notes, Canvases, plus whatever Plugins add) and tell the Agent to check `list_tools` before saying something cannot be done. They never name a Plugin and never claim that everything in Maibuk is a tool.
- A call with input that does not match answers with that tool's schema, so the Agent can correct it without another `get_tool`.
- The 18 Library tools stay in the MCP Server and appear in the same list. They depend on what it owns: Checkpoints named after the Agent, read windows, and the activity log.
- Without `library:write`, every tool that writes is hidden and refused, Plugin Tools included, so read-only means an Agent changes nothing in Maibuk.
- Activity records the real tool, never `call_tool`.
- The switch happens in one version, with no setting to bring the full list back. The address and Key do not change.

## Plugin Tools

- A Plugin declares them in its manifest: name, short description, full description, input schema, and whether the tool writes. Maibuk can then list and describe them without starting the Plugin. The short description has a length limit, checked when the Plugin is packaged.
- Nothing in the declaration is specific to MCP, so another Plugin, such as an AI chat, can use the same tools.
- Maibuk checks the input against the declared schema, starts the Plugin if it is not running, and passes the call to it. The tool runs with its own Plugin's Permissions.
- Listing and calling them needs one new Plugin Permission, because the caller can reach through a tool what it was never granted itself. Offering tools needs none.
- Only enabled Plugins' tools are listed. An answer is text, with a size limit and a timeout.

Reader is the first Plugin to offer them: its Documents, Highlights, and Bookmarks, read-only. Its data is in Plugin storage, so the tools work while its page is closed.

## Considered Options

- Two call tools, one for reads and one for writes: rejected. It lets an author always allow reads in the Agent and still be asked before each write, but the cost is a fourth tool. The guards stay in Maibuk.
- The instructions listing the areas of the enabled Plugins: rejected. They would grow with each Plugin, and a connected Agent may hold an old copy.
- `list_tools` answering groups first, then one group's tools: rejected for now. It adds a round trip to every session to save a few hundred tokens.
- Declaring tools at runtime: rejected. Listing them would start every enabled Plugin.
- An MCP-specific declaration: rejected. The host would carry one Plugin's protocol, against ADR 0031.
- The Library tools as Plugin Tools, or in the host: rejected. The first works only while the desktop-only MCP Server is on; the second goes against ADR 0031.
- A switch per Plugin on the MCP Server page: rejected. Turning a Plugin on is already the author's choice.
- Spreadsheets as the first Plugin: rejected. Its engine is WebAssembly, which only a Frame may compile (ADR 0093), so its tools would fail while its page is closed.

## Consequences

- An Agent's own permission prompts can no longer tell tools apart: allowing `call_tool` once allows every tool, including deleting a Canvas, which has no Checkpoint to restore from. Permissions saved in an Agent for a single old tool stop applying.
- A session makes one or two more calls than before. The change ships only if every `pnpm eval:mcp` task still passes with fewer MCP tokens in total than the server before it, plus a new task that uses Reader Highlights.
- Whether a Plugin Tool writes is the Plugin's own word; Maibuk does not verify it.
