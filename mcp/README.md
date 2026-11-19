# Dashcraft MCP server

Dashcraft is a static, browser-only app, so it cannot host an MCP process inside the page or expose its IndexedDB contents to an external MCP host. This local stdio server supplies shared product context and accepts only a dataset profile (column names/types/counts) for deterministic suggestions. It cannot read the running app, access the user's workbook, or edit a dashboard.

## Run

From the Dashcraft repository root:

```sh
npm run mcp:dashcraft
```

Configure an MCP host to launch Node with the absolute path to `mcp/dashcraft-mcp-server.mjs`. For example, a Claude Desktop config entry can use:

```json
{
  "mcpServers": {
    "dashcraft": {
      "command": "node",
      "args": ["C:/path/to/DASHCRAFT/mcp/dashcraft-mcp-server.mjs"]
    }
  }
}
```

The server exposes `dashcraft://guide`, `get_dashcraft_guide`, and `recommend_dashboard_from_profile`. Only pass metadata you are comfortable sharing with the connected AI host.

The in-app AI adviser uses the same guide and Gemini directly from the browser; it does not act as an MCP host. It sends aggregate statistics and selected category labels only after the user asks for AI advice. Auto mode stays local.
