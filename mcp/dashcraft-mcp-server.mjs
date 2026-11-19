import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { z } from 'zod'
import context from '../src/services/dashcraft-agent-context.json' with { type: 'json' }

function textResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value }
}

function createServer() {
  const server = new McpServer({ name: 'dashcraft', version: '1.0.0' })

  server.registerResource('Dashcraft guide', 'dashcraft://guide', {
    title: 'Dashcraft product guide',
    description: 'Workflow, supported dashboard features, and data privacy limits.',
    mimeType: 'application/json',
  }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(context, null, 2) }],
  }))

  server.registerTool('get_dashcraft_guide', {
    title: 'Get Dashcraft guide',
    description: 'Explain Dashcraft workflow, supported visuals, and privacy boundaries to an AI assistant.',
    inputSchema: z.object({}),
  }, async () => textResult(context))

  server.registerTool('recommend_dashboard_from_profile', {
    title: 'Recommend Dashcraft visuals',
    description: 'Give explainable KPI and chart recommendations from column metadata only. No raw data rows are accepted.',
    inputSchema: z.object({
      rowCount: z.number().int().nonnegative(),
      columns: z.array(z.object({
        name: z.string().min(1),
        type: z.enum(['text', 'number', 'date', 'boolean', 'unknown']),
        distinctCount: z.number().int().nonnegative().optional(),
        emptyCount: z.number().int().nonnegative().optional(),
      })).max(200),
    }),
  }, async ({ rowCount, columns }) => {
    const measures = columns.filter((column) => column.type === 'number')
    const dimensions = columns.filter((column) => ['text', 'boolean'].includes(column.type) && (column.distinctCount ?? 0) >= 2 && (column.distinctCount ?? 0) <= 50)
    const date = columns.find((column) => column.type === 'date')
    const kpis = [{ title: 'Jumlah baris', metric: 'count' }, ...measures.slice(0, 3).map((column) => ({ title: `Total ${column.name}`, metric: 'sum', field: column.name }))]
    const charts = []
    const measure = measures[0]
    if (date && measure) charts.push({ title: `${measure.name} per periode`, type: 'line', category: date.name, value: measure.name, aggregation: 'sum' })
    if (dimensions[0] && measure) charts.push({ title: `${measure.name} per ${dimensions[0].name}`, type: 'column', category: dimensions[0].name, value: measure.name, aggregation: 'sum' })
    if (!charts.length && dimensions[0]) charts.push({ title: `Jumlah baris per ${dimensions[0].name}`, type: 'bar', category: dimensions[0].name, aggregation: 'count' })
    const emptyCells = columns.reduce((sum, column) => sum + (column.emptyCount ?? 0), 0)
    return textResult({ rowCount, kpis, charts, dataQuality: { emptyCells }, notes: ['Recommendations use column metadata only; verify suggestions against the actual data in Dashcraft.'] })
  })

  return server
}

serveStdio(createServer, { onerror: (error) => console.error('[dashcraft-mcp]', error.message) })
