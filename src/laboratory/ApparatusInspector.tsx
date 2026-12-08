import { Info } from 'lucide-react'
import { apparatusCatalog } from './apparatus-catalog.js'

export default function ApparatusInspector({ id }: { id: string }) {
  const apparatus = apparatusCatalog[id]
  if (!apparatus) return null
  return (
    <aside className="lab-apparatus-inspector" aria-label={`${apparatus.name} equipment information`}>
      <div className="lab-apparatus-inspector-heading"><Info size={15} /><strong>{apparatus.name}</strong><span>{apparatus.subject}</span></div>
      <dl>
        <div><dt>Purpose</dt><dd>{apparatus.purpose}</dd></div>
        <div><dt>Scientific principle</dt><dd>{apparatus.principle}</dd></div>
        <div><dt>Operation</dt><dd>{apparatus.operation}</dd></div>
        <div><dt>Safety</dt><dd>{apparatus.safety}</dd></div>
        <div><dt>Calibration and checks</dt><dd>{apparatus.calibration}</dd></div>
        <div><dt>Related practicals</dt><dd>{apparatus.practicals.join(' · ')}</dd></div>
      </dl>
    </aside>
  )
}
