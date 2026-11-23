import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'

interface InsightStructuredTextProps {
  text: string
  compact?: boolean
  className?: string
}

type InsightField = 'Temuan' | 'Konteks' | 'Arti' | 'Batasan' | 'Tindakan'

/**
 * Keeps the key finding and its numeric context visible while progressively
 * disclosing interpretation, caveats, and suggested action on demand.
 */
export function InsightStructuredText({ text, compact = false, className = '' }: InsightStructuredTextProps) {
  const detailsId = useId()
  const [expanded, setExpanded] = useState(false)
  const fields = new Map<InsightField, string>()
  const extraLines: string[] = []

  for (const line of text.split('\n').filter(Boolean)) {
    const match = line.match(/^(Temuan|Konteks|Arti|Batasan|Tindakan):\s*(.*)$/)
    if (match) fields.set(match[1] as InsightField, match[2] ?? '')
    else extraLines.push(line)
  }

  const finding = fields.get('Temuan') ?? extraLines.shift() ?? text
  const context = fields.get('Konteks')
  const details: Array<{ label: InsightField; value: string }> = []
  for (const label of ['Arti', 'Batasan', 'Tindakan'] as const) {
    const value = fields.get(label)
    if (value) details.push({ label, value })
  }
  extraLines.forEach((value) => details.push({ label: 'Konteks', value }))

  return (
    <div className={['insight-structured', compact ? 'insight-structured-compact' : '', className].filter(Boolean).join(' ')}>
      <p className="insight-structured-finding">{finding}</p>
      {context ? (
        <div className="insight-structured-context">
          <span className="insight-structured-context-label">BUKTI</span>
          <p>{context}</p>
        </div>
      ) : null}
      {details.length > 0 ? (
        <div className="insight-structured-disclosure">
          <button
            type="button"
            className="insight-structured-toggle"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((value) => !value)}
          >
            <span>{expanded ? 'Tutup analisis lengkap' : 'Lihat analisis lengkap'}</span>
            <span className="insight-structured-count">{details.length} bagian</span>
            <ChevronDown className={expanded ? 'size-4 rotate-180 transition-transform' : 'size-4 transition-transform'} />
          </button>
          {expanded ? (
            <div id={detailsId} className="insight-structured-details">
              {details.map((entry, index) => (
                <section key={entry.label + index} className={`insight-structured-detail insight-structured-detail-${entry.label.toLocaleLowerCase('id-ID')}`}>
                  <span>{entry.label}</span>
                  <p>{entry.value}</p>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
