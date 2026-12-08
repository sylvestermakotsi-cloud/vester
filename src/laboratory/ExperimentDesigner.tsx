import { useEffect, useRef, useState } from 'react'
import { Download, Plus, Save, Trash2 } from 'lucide-react'
import {
  createExperimentTrial,
  isExperimentDesign,
  summarizeTrials,
  type ExperimentDesign,
  type ExperimentMeasurement,
  type ExperimentTrial,
} from './experiment-design.js'

export type ExperimentNotebookEntry = {
  id: string
  recordedAt: string
  measurement: string
  observation: string
  conclusion: string
}

type Props = {
  lab: string
  practicalTitle: string
  measurements: ExperimentMeasurement[]
  onSaveReport?: (entry: ExperimentNotebookEntry) => void | Promise<void>
}

function emptyDesign(title: string): ExperimentDesign {
  return {
    title: `${title} investigation`,
    hypothesis: '',
    independentVariable: '',
    dependentVariables: [],
    controlledVariables: '',
    trials: [],
  }
}

function quoteCsv(value: string | number) {
  const text = String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export default function ExperimentDesigner({ lab, practicalTitle, measurements, onSaveReport }: Props) {
  const [design, setDesign] = useState(() => emptyDesign(practicalTitle))
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const designRef = useRef(design)
  designRef.current = design
  const summaries = summarizeTrials(design.trials)
  const missingDesign = [
    !design.title.trim() && 'Name the investigation.',
    !design.hypothesis.trim() && 'Write a testable hypothesis.',
    !design.independentVariable && 'Choose an independent variable.',
    design.dependentVariables.length === 0 && 'Choose at least one dependent variable.',
    !design.controlledVariables.trim() && 'Identify the variables to keep controlled.',
  ].filter(Boolean) as string[]

  useEffect(() => {
    const handleRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: string; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab === lab) detail.snapshot = { ...(detail.snapshot || {}), experimentDesign: designRef.current }
    }
    const handleRestore = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: string; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab !== lab || !detail.snapshot || detail.snapshot.experimentDesign === undefined) return
      if (isExperimentDesign(detail.snapshot.experimentDesign)) {
        setDesign(detail.snapshot.experimentDesign)
        setError('')
        setMessage('Saved experiment design restored.')
      } else {
        setError('The saved experiment design could not be restored because its data is invalid.')
      }
    }
    window.addEventListener('laboratory:state-request', handleRequest)
    window.addEventListener('laboratory:state-restore', handleRestore)
    return () => {
      window.removeEventListener('laboratory:state-request', handleRequest)
      window.removeEventListener('laboratory:state-restore', handleRestore)
    }
  }, [lab])

  const updateDesign = (update: Partial<ExperimentDesign>) => {
    setDesign((current) => ({ ...current, ...update }))
    setError('')
    setMessage('')
  }

  const recordTrial = () => {
    if (missingDesign.length) {
      setError(`Complete the design before recording a trial: ${missingDesign.join(' ')}`)
      return
    }
    if (design.trials.length >= 100) {
      setError('This saved investigation has reached the 100-trial limit. Export the data or start another investigation.')
      return
    }
    try {
      const trial = createExperimentTrial(measurements, design.trials.length + 1)
      updateDesign({ trials: [...design.trials, trial] })
      setMessage(`Trial ${trial.number} recorded from the current simulator readings.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not record this trial.')
    }
  }

  const removeTrial = (id: string) => {
    updateDesign({ trials: design.trials.filter((trial) => trial.id !== id).map((trial, index) => ({ ...trial, number: index + 1 })) })
  }

  const downloadCsv = () => {
    const rows = [
      ['Investigation', design.title],
      ['Hypothesis', design.hypothesis],
      ['Independent variable', design.independentVariable],
      ['Dependent variables', design.dependentVariables.join('; ')],
      ['Controlled variables', design.controlledVariables],
      [],
      ['Trial', 'Recorded at', 'Measurement', 'Value', 'Unit'],
      ...design.trials.flatMap((trial) => trial.measurements.map((item) => [
        trial.number,
        trial.recordedAt,
        item.label,
        item.value,
        item.unit,
      ])),
    ]
    const content = rows.map((row) => row.map(quoteCsv).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${lab}-experiment-trials.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const saveReport = async () => {
    if (!onSaveReport || !design.trials.length || missingDesign.length) return
    const recordedAt = new Date().toISOString()
    const measurementsText = summaries.map((item) =>
      `${item.label}: mean ${item.mean.toFixed(4)} ${item.unit}; sample SD ${item.standardDeviation.toFixed(4)} ${item.unit} (n=${item.count})`,
    ).join('; ')
    const observation = [
      `Hypothesis: ${design.hypothesis}`,
      `Independent variable: ${design.independentVariable}`,
      `Dependent variable(s): ${design.dependentVariables.join(', ')}`,
      `Controlled variables: ${design.controlledVariables}`,
      `Trials recorded: ${design.trials.length}`,
    ].join('\n')
    setSaving(true)
    setError('')
    try {
      await onSaveReport({
        id: crypto.randomUUID(),
        recordedAt,
        measurement: `${design.title} · ${measurementsText}`,
        observation,
        conclusion: 'Repeat-trial summary calculated from the recorded simulator measurements. Interpret the results against the stated hypothesis and the simulator model assumptions.',
      })
      setMessage('Experiment report saved to the practical notebook.')
    } catch (reason) {
      setError(reason instanceof Error ? `Report was not synced: ${reason.message}` : 'Report was not synced. Try saving again.')
    } finally {
      setSaving(false)
    }
  }

  const toggleDependentVariable = (key: string) => {
    const selected = design.dependentVariables.includes(key)
    updateDesign({
      dependentVariables: selected
        ? design.dependentVariables.filter((item) => item !== key)
        : [...design.dependentVariables, key],
    })
  }

  return (
    <section className="lab-experiment-designer panel" aria-label="Open-ended experiment designer">
      <header className="lab-experiment-designer-heading">
        <div><span className="eyebrow">OPEN-ENDED INVESTIGATION</span><h3>Design, repeat and compare trials</h3></div>
        <span>{design.trials.length} / 100 trials</span>
      </header>
      <div className="lab-experiment-design-fields">
        <label><span>Investigation title</span><input value={design.title} maxLength={120} onChange={(event) => updateDesign({ title: event.target.value })} /></label>
        <label className="lab-experiment-hypothesis"><span>Hypothesis</span><textarea value={design.hypothesis} maxLength={1000} rows={2} placeholder="If I change…, then… because…" onChange={(event) => updateDesign({ hypothesis: event.target.value })} /></label>
        <label><span>Independent variable</span><select value={design.independentVariable} onChange={(event) => {
          const independentVariable = event.target.value
          setDesign((current) => ({ ...current, independentVariable, dependentVariables: current.dependentVariables.filter((key) => key !== independentVariable) }))
          setError('')
          setMessage('')
        }}><option value="">Select a measured variable</option>{measurements.map((item) => <option key={item.key} value={item.key}>{item.label} ({item.unit})</option>)}</select></label>
        <fieldset className="lab-experiment-dependent"><legend>Dependent variable(s)</legend>{measurements.filter((item) => item.key !== design.independentVariable).map((item) => <label key={item.key}><input type="checkbox" checked={design.dependentVariables.includes(item.key)} onChange={() => toggleDependentVariable(item.key)} />{item.label} ({item.unit})</label>)}</fieldset>
        <label className="lab-experiment-controls"><span>Controlled variables</span><textarea value={design.controlledVariables} maxLength={1200} rows={2} placeholder="List what must stay the same between trials." onChange={(event) => updateDesign({ controlledVariables: event.target.value })} /></label>
      </div>
      {missingDesign.length > 0 && <p className="lab-experiment-hint">Design checklist: {missingDesign.join(' ')}</p>}
      {error && <p className="lab-inline-error" role="alert">{error}</p>}
      {message && <p className="lab-guide-status" role="status">{message}</p>}
      <div className="lab-experiment-actions">
        <span>Trials capture the live simulator values. Use “Save state” in the lab toolbar to preserve this design in the lab session.</span>
        <button type="button" onClick={recordTrial} disabled={!measurements.length || design.trials.length >= 100}><Plus size={14} /> Record current readings</button>
      </div>
      {design.trials.length > 0 && <>
        <div className="lab-experiment-summary">
          <strong>Repeat-trial summary</strong>
          <p>Mean ± sample standard deviation; standard deviation describes the spread of these recorded trials.</p>
          <div>{summaries.map((item) => <span key={item.key}><b>{item.label}</b> {item.mean.toFixed(4)} ± {item.standardDeviation.toFixed(4)} {item.unit} · n={item.count}</span>)}</div>
        </div>
        <ol className="lab-experiment-trials">{design.trials.map((trial: ExperimentTrial) => <li key={trial.id}>
          <span><strong>Trial {trial.number}</strong><time dateTime={trial.recordedAt}>{new Date(trial.recordedAt).toLocaleString()}</time></span>
          <p>{trial.measurements.map((item) => `${item.label}: ${item.value.toFixed(4)} ${item.unit}`).join(' · ')}</p>
          <button type="button" onClick={() => removeTrial(trial.id)} aria-label={`Remove trial ${trial.number}`}><Trash2 size={13} /></button>
        </li>)}</ol>
        <div className="lab-experiment-actions lab-experiment-report-actions">
          <button type="button" onClick={downloadCsv}><Download size={14} /> Export trials CSV</button>
          <button type="button" onClick={() => void saveReport()} disabled={!onSaveReport || saving || missingDesign.length > 0}><Save size={14} /> {saving ? 'Saving report…' : 'Save report to notebook'}</button>
        </div>
      </>}
    </section>
  )
}
