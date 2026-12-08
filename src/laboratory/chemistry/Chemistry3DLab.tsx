import { Canvas, useFrame } from '@react-three/fiber'
import {
  ContactShadows,
  Html,
  OrbitControls,
} from '@react-three/drei'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { DoubleSide, type Mesh } from 'three'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Beaker, Check, ChevronDown, Gauge, Lightbulb, Pause, Play, RotateCcw, Save, ShieldAlert, TestTube2, Waves } from 'lucide-react'
import { calculateStrongAcidBasePH, calculateStrongMonoproticAcidConcentration } from './chemistry-model.js'
import './chemistry-lab.css'

type Sample = { name: string; concentration: number }
type Reading = { volume: number; ph: number }
type ExperimentRecord = { id: string; sample: string; endpoint: number; calculated: number; actual: number; recordedAt: string }
export type ChemistryNotebookEntry = { id: string; recordedAt: string; measurement: string; observation: string; conclusion: string }
type Chemistry3DLabProps = {
  userId?: string
  onRecordResult?: (entry: ChemistryNotebookEntry) => void | Promise<void>
}

const samples: Sample[] = [
  { name: 'Unknown acid A', concentration: 0.075 },
  { name: 'Unknown acid B', concentration: 0.1 },
  { name: 'Unknown acid C', concentration: 0.125 },
]
const acidVolumeMl = 25
const sodiumHydroxideMolarity = 0.1
const maximumBuretteVolume = 50

const calculatePH = (acidMolarity: number, baseVolumeMl: number) =>
  calculateStrongAcidBasePH(acidMolarity, acidVolumeMl, sodiumHydroxideMolarity, baseVolumeMl)

function LaboratoryBench() {
  return (
    <group>
      <mesh position={[0, -0.84, 0]} receiveShadow>
        <boxGeometry args={[6.8, 0.2, 3.2]} />
        <meshStandardMaterial color="#6b5544" roughness={0.38} />
      </mesh>
      <mesh position={[0, -0.96, 0]}>
        <boxGeometry args={[6.95, 0.035, 3.3]} />
        <meshStandardMaterial color="#b08968" roughness={0.3} />
      </mesh>
      {[-2.65, 2.65].map((x) => [-1.12, 1.12].map((z) => (
        <mesh key={`${x}-${z}`} position={[x, -1.55, z]} castShadow>
          <boxGeometry args={[0.14, 1.15, 0.14]} />
          <meshStandardMaterial color="#384756" metalness={0.45} roughness={0.42} />
        </mesh>
      )))}
      <mesh position={[0, -0.47, -1.53]} receiveShadow>
        <boxGeometry args={[6.8, 0.72, 0.12]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.83, -1.45]}>
        <boxGeometry args={[6.8, 0.08, 0.18]} />
        <meshStandardMaterial color="#b4c1cc" roughness={0.45} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.72, 0]} receiveShadow>
        <planeGeometry args={[6.5, 2.9]} />
        <meshStandardMaterial color="#c0ccd1" roughness={0.52} />
      </mesh>
    </group>
  )
}

function Flask({ position, liquidColour, liquidHeight, swirling, onSelect }: {
  position: [number, number]
  liquidColour: string
  liquidHeight: number
  swirling: boolean
  onSelect: () => void
}) {
  const group = useRef<Mesh>(null)
  useFrame(({ clock }, delta) => {
    if (!group.current) return
    const target = swirling ? Math.sin(clock.elapsedTime * 8) * 0.08 : 0
    group.current.rotation.z += (target - group.current.rotation.z) * Math.min(1, delta * 7)
  })
  return (
    <group position={[position[0], -0.29, position[1]]}>
      <mesh ref={group} onClick={(event) => { event.stopPropagation(); onSelect() }} castShadow>
        <cylinderGeometry args={[0.12, 0.48, 0.82, 40]} />
        <meshStandardMaterial color="#5f9dad" transparent opacity={0.42} roughness={0.2} metalness={0.08} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.51, 0]} onClick={(event) => { event.stopPropagation(); onSelect() }}>
        <cylinderGeometry args={[0.105, 0.12, 0.5, 32]} />
        <meshStandardMaterial color="#4d91a3" transparent opacity={0.48} roughness={0.2} metalness={0.06} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.765, 0]}>
        <torusGeometry args={[0.11, 0.025, 10, 32]} />
        <meshStandardMaterial color="#b7e0eb" roughness={0.18} />
      </mesh>
      <mesh position={[0, -0.32 + liquidHeight * 0.24, 0]}>
        <cylinderGeometry args={[0.34, 0.34, Math.max(0.06, liquidHeight * 0.48), 32]} />
        <meshStandardMaterial color={liquidColour} transparent opacity={0.88} roughness={0.2} side={DoubleSide} />
      </mesh>
      <mesh position={[0, -0.25 + liquidHeight * 0.46, 0]}>
        <cylinderGeometry args={[0.29, 0.29, 0.012, 32]} />
        <meshStandardMaterial color={liquidColour} transparent opacity={0.7} roughness={0.2} />
      </mesh>
      <mesh position={[0.3, -0.47, 0.29]} rotation={[0.15, 0, -0.3]}>
        <boxGeometry args={[0.16, 0.035, 0.04]} />
        <meshStandardMaterial color="#eef8fa" roughness={0.55} />
      </mesh>
      <mesh position={[0.29, -0.44, 0.29]} rotation={[0.15, 0, -0.3]}>
        <boxGeometry args={[0.13, 0.025, 0.03]} />
        <meshStandardMaterial color="#9eafba" roughness={0.6} />
      </mesh>
    </group>
  )
}

function PourStream({ active, aligned, position }: { active: boolean; aligned: boolean; position: [number, number, number] }) {
  const stream = useRef<Mesh>(null)
  const drop = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    const phase = clock.elapsedTime * 7
    if (stream.current) {
      stream.current.visible = active
      stream.current.scale.x = 0.75 + Math.sin(phase) * 0.12
      stream.current.scale.z = stream.current.scale.x
      stream.current.position.y = aligned ? 0 : -0.72
    }
    if (drop.current) {
      drop.current.visible = active
      drop.current.position.y = (aligned ? 0.2 : -0.62) - ((phase % 1) * (aligned ? 0.2 : 0.12))
      drop.current.scale.setScalar(0.7 + Math.sin(phase * 2) * 0.2)
    }
  })
  return (
    <group position={position}>
      <mesh ref={stream} position={[0, 0, 0]} visible={false}>
        <cylinderGeometry args={[0.012, 0.02, 0.55, 8]} />
        <meshPhysicalMaterial color="#74d2ed" transparent opacity={0.72} roughness={0.12} transmission={0.25} />
      </mesh>
      <mesh ref={drop} position={[0, 0.16, 0]} visible={false}>
        <sphereGeometry args={[0.025, 10, 8]} />
        <meshStandardMaterial color="#7dd3fc" roughness={0.12} />
      </mesh>
    </group>
  )
}

function Burette({ delivered, tapOpen, pouring, aligned, onToggleTap }: {
  delivered: number
  tapOpen: boolean
  pouring: boolean
  aligned: boolean
  onToggleTap: () => void
}) {
  const liquidHeight = Math.max(0.025, 1.5 * (1 - delivered / maximumBuretteVolume))
  const liquidTop = 1.82 - delivered / maximumBuretteVolume * 1.5
  return (
    <group position={[0.65, 0, 0]}>
      <mesh position={[0, -0.74, 0]} castShadow>
        <boxGeometry args={[1.15, 0.12, 0.55]} />
        <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.68, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 2.8, 18]} />
        <meshStandardMaterial color="#9aa9b6" metalness={0.82} roughness={0.22} />
      </mesh>
      <group position={[0, 1, 0]}>
      <mesh position={[-0.18, 1.1, 0]} castShadow>
        <boxGeometry args={[0.42, 0.11, 0.14]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.32} />
      </mesh>
      <mesh position={[0, 1.08, 0.08]} castShadow>
        <boxGeometry args={[0.11, 0.19, 0.13]} />
        <meshStandardMaterial color="#475569" metalness={0.68} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.08, 0.15]}>
        <boxGeometry args={[0.3, 0.035, 0.18]} />
        <meshStandardMaterial color="#64748b" metalness={0.74} roughness={0.27} />
      </mesh>
      <mesh position={[0, 1.08, 0.25]}>
        <boxGeometry args={[0.04, 0.13, 0.04]} />
        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.08, 0.3]}>
        <sphereGeometry args={[0.036, 12, 10]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.26} />
      </mesh>
      <mesh position={[0, 1.1, 0.34]}>
        <cylinderGeometry args={[0.052, 0.052, 1.62, 24]} />
        <meshStandardMaterial color="#31849c" transparent opacity={0.55} roughness={0.2} side={DoubleSide} />
      </mesh>
      <mesh position={[0, liquidTop - liquidHeight / 2, 0.34]}>
        <cylinderGeometry args={[0.036, 0.036, liquidHeight, 16]} />
        <meshStandardMaterial color="#76cee2" transparent opacity={0.72} roughness={0.12} />
      </mesh>
      {Array.from({ length: 21 }, (_, index) => {
        const y = 1.84 - index * 0.075
        const major = index % 4 === 0
        return (
          <group key={index}>
            <mesh position={[major ? 0.056 : 0.065, y, 0.4]}>
              <boxGeometry args={[major ? 0.09 : 0.045, 0.009, 0.006]} />
              <meshStandardMaterial color="#f8fafc" />
            </mesh>
            {major && <Html position={[0.14, y, 0.4]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
              <span className="chemistry-burette-mark">{(index * 2.5).toFixed(0)}</span>
            </Html>}
          </group>
        )
      })}
      <mesh position={[0, -0.01, 0.34]}>
        <cylinderGeometry args={[0.02, 0.014, 0.22, 14]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.45} roughness={0.18} />
      </mesh>
      <mesh position={[0, -0.13, 0.34]}>
        <cylinderGeometry args={[0.014, 0.014, 0.075, 12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.18} />
      </mesh>
      <group position={[0, -0.18, 0.34]}>
        <mesh position={[0, 0, 0]} onClick={(event) => { event.stopPropagation(); onToggleTap() }} onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
          <sphereGeometry args={[0.085, 16, 12]} />
          <meshStandardMaterial color={tapOpen ? '#32b981' : '#dc5361'} metalness={0.22} roughness={0.3} emissive={tapOpen ? '#14532d' : '#000000'} emissiveIntensity={tapOpen ? 0.35 : 0} />
        </mesh>
        <mesh position={[tapOpen ? 0.1 : 0, 0, 0]} rotation={[0, 0, tapOpen ? Math.PI / 2 : 0]} onClick={(event) => { event.stopPropagation(); onToggleTap() }} onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
          <boxGeometry args={[0.25, 0.045, 0.055]} />
          <meshStandardMaterial color={tapOpen ? '#32b981' : '#dc5361'} metalness={0.32} roughness={0.26} />
        </mesh>
      </group>
      <Html position={[0.23, -0.18, 0.34]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
        <span className="chemistry-tap-label">{tapOpen ? 'TAP OPEN' : 'TAP CLOSED'}</span>
      </Html>
      <mesh position={[0, -0.31, 0.34]}>
        <cylinderGeometry args={[0.014, 0.009, 0.22, 12]} />
        <meshStandardMaterial color="#dbeafe" metalness={0.28} roughness={0.16} />
      </mesh>
      </group>
      <PourStream active={pouring} aligned={aligned} position={[0, 0.42, 0.34]} />
    </group>
  )
}

function ApparatusSet({ delivered, tapOpen, pouring, aligned, flaskPosition, flaskLiquidColour, flaskLiquidHeight, swirling, onToggleTap, onSelectFlask, selectedEquipment }: {
  delivered: number
  tapOpen: boolean
  pouring: boolean
  aligned: boolean
  flaskPosition: [number, number]
  flaskLiquidColour: string
  flaskLiquidHeight: number
  swirling: boolean
  onToggleTap: () => void
  onSelectFlask: () => void
  selectedEquipment: string
}) {
  return (
    <group>
      <LaboratoryBench />
      <Burette delivered={delivered} tapOpen={tapOpen} pouring={pouring} aligned={aligned} onToggleTap={onToggleTap} />
      <Flask position={flaskPosition} liquidColour={flaskLiquidColour} liquidHeight={flaskLiquidHeight} swirling={swirling} onSelect={onSelectFlask} />
      <group position={[-1.9, 0, 0.25]}>
        <mesh position={[0, -0.43, 0]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 0.55, 24]} />
          <meshStandardMaterial color="#538fa0" transparent opacity={0.44} roughness={0.2} metalness={0.05} side={DoubleSide} />
        </mesh>
        <mesh position={[0, -0.1, 0]}>
          <cylinderGeometry args={[0.11, 0.18, 0.12, 24]} />
          <meshStandardMaterial color="#e9b96e" transparent opacity={0.82} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.13, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.018, 24]} />
          <meshStandardMaterial color="#d8a85f" roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.08, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.025, 20]} />
          <meshStandardMaterial color="#a8753c" roughness={0.4} />
        </mesh>
        <Html position={[0, 0.02, 0]} center distanceFactor={10} style={{ pointerEvents: 'none' }}>
          <span className="chemistry-equipment-label">0.100 M NaOH</span>
        </Html>
      </group>
      <group position={[-2.55, -0.25, -0.2]}>
        <mesh castShadow>
          <torusGeometry args={[0.17, 0.025, 8, 32]} />
          <meshStandardMaterial color={selectedEquipment === 'goggles' ? '#38bdf8' : '#475569'} metalness={0.35} roughness={0.35} />
        </mesh>
        <mesh position={[-0.17, 0, 0]}>
          <boxGeometry args={[0.12, 0.025, 0.025]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
        <mesh position={[0.17, 0, 0]}>
          <boxGeometry args={[0.12, 0.025, 0.025]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
      </group>
      <Html position={[-1.9, 0.08, 0.25]} center distanceFactor={10} style={{ pointerEvents: 'none' }}>
        <span className="chemistry-equipment-label">Sodium hydroxide</span>
      </Html>
      <Html position={[-2.55, -0.02, -0.2]} center distanceFactor={10} style={{ pointerEvents: 'none' }}>
        <span className="chemistry-equipment-label">Safety goggles</span>
      </Html>
    </group>
  )
}

function LaboratoryScene(props: React.ComponentProps<typeof ApparatusSet>) {
  return (
    <Canvas
      shadows="basic"
      dpr={[1, 1.35]}
      camera={{ position: [3.8, 2.45, 5.7], fov: 46 }}
      gl={{ antialias: true, powerPreference: 'low-power' }}
      onCreated={({ gl }) => { gl.setClearColor('#dce8ed') }}
    >
      <color attach="background" args={['#cbd8de']} />
      <ambientLight intensity={0.42} />
      <hemisphereLight args={['#e9f5ff', '#58656c', 0.38]} />
      <directionalLight position={[4, 7, 5]} intensity={1.05} castShadow shadow-mapSize-width={512} shadow-mapSize-height={512} />
      <pointLight position={[-4, 3, 1]} intensity={0.22} color="#b9e8ff" />
      <Suspense fallback={<Html center><span className="chemistry-loading">Preparing laboratory…</span></Html>}>
        <ApparatusSet {...props} />
        <ContactShadows position={[0, -0.69, 0]} opacity={0.32} scale={8} blur={2.4} far={3.5} resolution={256} />
      </Suspense>
      <OrbitControls target={[0, 0.55, 0]} enablePan enableZoom enableRotate minDistance={4.5} maxDistance={10} maxPolarAngle={Math.PI * 0.49} />
    </Canvas>
  )
}

export default function Chemistry3DLab({ userId, onRecordResult }: Chemistry3DLabProps) {
  const [render3D, setRender3D] = useState(true)
  useEffect(() => {
    try {
      const lowWidth = window.matchMedia('(max-width: 760px)').matches
      const canvas = document.createElement('canvas')
      const webglAvailable = Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
      setRender3D(!lowWidth && webglAvailable)
    } catch {
      setRender3D(false)
    }
  }, [])
  const [sampleIndex, setSampleIndex] = useState(0)
  const [volumeFromBurette, setVolumeFromBurette] = useState(0)
  const [volumeInFlask, setVolumeInFlask] = useState(0)
  const [readings, setReadings] = useState<Reading[]>([{ volume: 0, ph: calculatePH(samples[0].concentration, 0) }])
  const [tapOpen, setTapOpen] = useState(false)
  const tapOpenRef = useRef(false)
  const [paused, setPaused] = useState(false)
  const [dropwise, setDropwise] = useState(false)
  const [indicatorAdded, setIndicatorAdded] = useState(false)
  const [swirling, setSwirling] = useState(false)
  const [mode, setMode] = useState<'guided' | 'free'>('guided')
  const [safetyConfirmed, setSafetyConfirmed] = useState(false)
  const [endpoint, setEndpoint] = useState<number | null>(null)
  const [calculatedConcentration, setCalculatedConcentration] = useState<number | null>(null)
  const [selectedEquipment, setSelectedEquipment] = useState('flask')
  const [flaskPosition, setFlaskPosition] = useState<[number, number]>([0.65, 0.34])
  const [showHint, setShowHint] = useState(false)
  const [feedback, setFeedback] = useState('Read the safety note, add indicator, then dispense titrant while swirling the flask.')
  const [records, setRecords] = useState<ExperimentRecord[]>([])
  const [resultSaved, setResultSaved] = useState(false)
  const [savingResult, setSavingResult] = useState(false)
  const pendingResult = useRef<{ record: ExperimentRecord; entry: ChemistryNotebookEntry } | null>(null)
  const sample = samples[sampleIndex]
  const ph = calculatePH(sample.concentration, volumeInFlask)
  const canInteract = mode === 'free' || safetyConfirmed
  const aligned = Math.abs(flaskPosition[0] - 0.65) <= 0.28 && Math.abs(flaskPosition[1] - 0.34) <= 0.32
  const pouring = tapOpen && !paused && volumeFromBurette < maximumBuretteVolume
  const inIndicatorRange = ph >= 8.2 && ph <= 10
  const overshot = ph > 10
  const liquidColour = !indicatorAdded ? '#80cde7' : ph < 8.2 ? '#f6f7f5' : ph <= 10 ? '#f3a5cc' : '#d94c99'
  const liquidHeight = Math.min(1, 0.38 + volumeInFlask / 180)
  const firstAvailableSample = samples[sampleIndex]
  useEffect(() => {
    const handleRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: string; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab !== 'chemistry') return
      detail.snapshot = {
        ...(detail.snapshot || {}),
        sampleIndex,
        volumeFromBurette,
        volumeInFlask,
        endpoint,
        calculatedConcentration,
        mode,
        safetyConfirmed,
        indicatorAdded,
        dropwise,
        paused,
      }
    }
    const handleRestore = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: string; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab !== 'chemistry' || !detail.snapshot) return
      const snapshot = detail.snapshot
      if (typeof snapshot.sampleIndex === 'number') setSampleIndex(snapshot.sampleIndex)
      if (typeof snapshot.volumeFromBurette === 'number') setVolumeFromBurette(snapshot.volumeFromBurette)
      if (typeof snapshot.volumeInFlask === 'number') setVolumeInFlask(snapshot.volumeInFlask)
      if (typeof snapshot.endpoint === 'number' || snapshot.endpoint === null) setEndpoint(snapshot.endpoint as number | null)
      if (typeof snapshot.calculatedConcentration === 'number' || snapshot.calculatedConcentration === null) setCalculatedConcentration(snapshot.calculatedConcentration as number | null)
      if (snapshot.mode === 'guided' || snapshot.mode === 'free') setMode(snapshot.mode)
      if (typeof snapshot.safetyConfirmed === 'boolean') setSafetyConfirmed(snapshot.safetyConfirmed)
      if (typeof snapshot.indicatorAdded === 'boolean') setIndicatorAdded(snapshot.indicatorAdded)
      if (typeof snapshot.dropwise === 'boolean') setDropwise(snapshot.dropwise)
      if (typeof snapshot.paused === 'boolean') setPaused(snapshot.paused)
    }
    window.addEventListener('laboratory:state-request', handleRequest)
    window.addEventListener('laboratory:state-restore', handleRestore)
    return () => {
      window.removeEventListener('laboratory:state-request', handleRequest)
      window.removeEventListener('laboratory:state-restore', handleRestore)
    }
  }, [sampleIndex, volumeFromBurette, volumeInFlask, endpoint, calculatedConcentration, mode, safetyConfirmed, indicatorAdded, dropwise, paused])
  const guidedChecks = [safetyConfirmed, indicatorAdded, volumeFromBurette > 0, endpoint !== null, calculatedConcentration !== null]
  const guidedStep = guidedChecks.findIndex((complete) => !complete)
  const activeGuidedStep = guidedStep === -1 ? guidedChecks.length - 1 : guidedStep

  const updateTap = (open: boolean) => {
    tapOpenRef.current = open
    setTapOpen(open)
  }

  const resetExperiment = (nextSampleIndex = sampleIndex) => {
    updateTap(false)
    setPaused(false)
    setVolumeFromBurette(0)
    setVolumeInFlask(0)
    setReadings([{ volume: 0, ph: calculatePH(samples[nextSampleIndex].concentration, 0) }])
    setIndicatorAdded(false)
    setSwirling(false)
    setSafetyConfirmed(false)
    setEndpoint(null)
    setCalculatedConcentration(null)
    setResultSaved(false)
    setFlaskPosition([0.65, 0.34])
    setFeedback('Read the safety note, add indicator, then dispense titrant while swirling the flask.')
  }

  useEffect(() => {
    const handleWorkspaceControl = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: string; action: 'reset' | 'pause' | 'resume' }>).detail
      if (detail?.lab !== 'chemistry') return
      if (detail.action === 'reset') resetExperiment(0)
      if (detail.action === 'pause') setPaused(true)
      if (detail.action === 'resume') setPaused(false)
    }
    window.addEventListener('laboratory:workspace-control', handleWorkspaceControl)
    return () => window.removeEventListener('laboratory:workspace-control', handleWorkspaceControl)
  })

  const addDose = (amount: number, continuous = false) => {
    if (!canInteract) {
      setFeedback('Confirm the safety guidance before operating the virtual apparatus.')
      return
    }
    if ((continuous && !tapOpenRef.current) || paused || volumeFromBurette >= maximumBuretteVolume) return
    const delivered = Math.min(maximumBuretteVolume, Number((volumeFromBurette + amount).toFixed(2)))
    const flaskVolume = aligned ? Math.min(maximumBuretteVolume, Number((volumeInFlask + amount).toFixed(2))) : volumeInFlask
    const nextPH = calculatePH(sample.concentration, flaskVolume)
    setVolumeFromBurette(delivered)
    setVolumeInFlask(flaskVolume)
    setReadings((current) => [...current, { volume: flaskVolume, ph: nextPH }].slice(-600))
    setEndpoint(null)
    setCalculatedConcentration(null)
    setResultSaved(false)
    if (!aligned) setFeedback('The burette is not over the flask. Titrant was dispensed but missed the sample. Reposition the flask and repeat.')
    else if (!indicatorAdded && nextPH >= 8.2) setFeedback('The pH has passed the indicator transition without indicator. Reset and add phenolphthalein before titrating.')
    else if (overshot && nextPH < 8.2) setFeedback('This sample was already beyond the colour-change range; reset with a fresh sample to repeat accurately.')
    else if (nextPH > 10) setFeedback('The indicator is dark pink: the endpoint has been overshot. Repeat and add titrant dropwise near the colour change.')
    else if (nextPH >= 8.2 && nextPH <= 10) setFeedback('A pale pink colour indicates the endpoint range. Close the tap and record your endpoint.')
  }

  useEffect(() => {
    if (!pouring) return
    const timer = window.setInterval(() => {
      const standardDose = dropwise ? 0.05 : 0.2
      const projectedPH = calculatePH(sample.concentration, volumeInFlask + standardDose)
      const dose = ph >= 4 || projectedPH >= 8.2 ? 0.01 : standardDose
      addDose(dose, true)
    }, 100)
    return () => window.clearInterval(timer)
  }, [pouring, dropwise, volumeFromBurette, volumeInFlask, aligned, sample, indicatorAdded, ph])

  const toggleTap = () => {
    if (!canInteract) {
      setFeedback('Confirm the safety guidance before operating the virtual apparatus.')
      return
    }
    if (volumeFromBurette >= maximumBuretteVolume) {
      setFeedback('The burette is empty. Reset the experiment to refill it.')
      return
    }
    const open = !tapOpenRef.current
    if (open) setPaused(false)
    updateTap(open)
  }

  const addIndicator = () => {
    if (!canInteract) {
      setFeedback('Confirm the safety guidance before handling the virtual reagents.')
      return
    }
    if (indicatorAdded) return
    setIndicatorAdded(true)
    setFeedback('Phenolphthalein added. It is colourless in acidic solution and faint pink just beyond the equivalence point.')
  }

  const recordEndpoint = () => {
    if (tapOpen || !indicatorAdded || !inIndicatorRange) {
      setFeedback(tapOpen ? 'Close the tap before recording a burette reading.' : !indicatorAdded ? 'Add indicator before identifying the endpoint.' : 'The sample is not in the phenolphthalein endpoint range yet. Adjust the titrant carefully.')
      return
    }
    setEndpoint(volumeInFlask)
    setResultSaved(false)
    setFeedback(`Endpoint recorded at ${volumeInFlask.toFixed(2)} mL delivered into the flask. Use the 1:1 reaction ratio to calculate the acid concentration.`)
  }

  const calculateResult = () => {
    if (endpoint === null) return
    const result = calculateStrongMonoproticAcidConcentration(sodiumHydroxideMolarity, endpoint, acidVolumeMl)
    setCalculatedConcentration(result)
    setResultSaved(false)
    const percentError = Math.abs(result - sample.concentration) / sample.concentration * 100
    setFeedback(percentError <= 2
      ? `Excellent endpoint technique: your result is within ${percentError.toFixed(1)}% of the reference value.`
      : `Your result differs from the reference by ${percentError.toFixed(1)}%. Check burette reading precision and whether the endpoint was overshot.`)
  }

  const saveResult = async () => {
    if (endpoint === null || calculatedConcentration === null || resultSaved || savingResult) return
    const measurement = `Unknown acid: ${sample.name}; initial acid volume: ${acidVolumeMl.toFixed(2)} mL; burette reading (NaOH delivered): ${volumeFromBurette.toFixed(2)} mL; volume delivered into flask: ${endpoint.toFixed(2)} mL; NaOH concentration: ${sodiumHydroxideMolarity.toFixed(3)} mol/L.`
    const observation = `Phenolphthalein endpoint observed at pH ${ph.toFixed(2)} with a faint pink colour. ${volumeFromBurette > endpoint ? `${(volumeFromBurette - endpoint).toFixed(2)} mL was dispensed while the flask was misaligned.` : 'The flask remained aligned under the burette.'}`
    const conclusion = `For the 1:1 reaction HCl + NaOH → NaCl + H₂O, c(acid) = c(base) × V(base) ÷ V(acid) = ${sodiumHydroxideMolarity.toFixed(3)} × ${endpoint.toFixed(2)} ÷ ${acidVolumeMl.toFixed(2)} = ${calculatedConcentration.toFixed(4)} mol/L. Reference solution: ${sample.concentration.toFixed(3)} mol/L.`
    let pending = pendingResult.current
    if (!pending || pending.record.sample !== sample.name || pending.record.endpoint !== endpoint || pending.record.calculated !== calculatedConcentration || pending.entry.measurement !== measurement || pending.entry.observation !== observation) {
      const record = {
        id: crypto.randomUUID(),
        sample: sample.name,
        endpoint,
        calculated: calculatedConcentration,
        actual: sample.concentration,
        recordedAt: new Date().toISOString(),
      }
      pending = {
        record,
        entry: {
          id: record.id,
          recordedAt: record.recordedAt,
          measurement,
          observation,
          conclusion,
        },
      }
      pendingResult.current = pending
    }
    setSavingResult(true)
    try {
      await onRecordResult?.(pending.entry)
      setRecords((current) => [pending.record, ...current.filter((item) => item.id !== pending.record.id)])
      setResultSaved(true)
      setFeedback(userId ? 'Result saved to your digital laboratory notebook.' : 'Result added to this preview session. Sign in to Vester to save it to your laboratory notebook.')
      pendingResult.current = null
    } catch (reason) {
      setFeedback(reason instanceof Error ? `Could not save the result: ${reason.message}` : 'Could not save the result to your laboratory notebook.')
    } finally {
      setSavingResult(false)
    }
  }

  const selectSample = (event: FormEvent<HTMLSelectElement>) => {
    const nextIndex = Number(event.currentTarget.value)
    setSampleIndex(nextIndex)
    resetExperiment(nextIndex)
  }

  const chartPoints = useMemo(() => {
    if (readings.length < 2) return ''
    return readings.map((reading, index) => {
      const x = 30 + reading.volume / maximumBuretteVolume * 350
      const y = 144 - Math.max(0, Math.min(14, reading.ph)) / 14 * 124
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    }).join(' ')
  }, [readings])

  return (
    <section className="chemistry-3d-lab" aria-label="Interactive 3D acid-base titration laboratory">
      <header className="chemistry-lab-heading">
        <div>
          <span className="chemistry-lab-eyebrow">VESTER VIRTUAL LAB · CHEMISTRY</span>
          <h2>Acid–Base Titration</h2>
          <p>Practise a complete volumetric analysis with a virtual burette, flask and live pH meter.</p>
        </div>
        <div className="chemistry-mode-toggle" role="group" aria-label="Experiment mode">
          <button type="button" className={mode === 'guided' ? 'active' : ''} aria-pressed={mode === 'guided'} onClick={() => { setMode('guided'); updateTap(false); setSafetyConfirmed(false) }}><Lightbulb size={14} /> Guided</button>
          <button type="button" className={mode === 'free' ? 'active' : ''} aria-pressed={mode === 'free'} onClick={() => setMode('free')}>Free practice</button>
        </div>
      </header>

      <div className="chemistry-learning-objectives">
        <strong>Learning objectives</strong>
        <span>Use a burette accurately</span><span>Identify an indicator endpoint</span><span>Apply 1:1 stoichiometry</span><span>Calculate an unknown concentration</span>
      </div>

      <div className="chemistry-lab-safety"><ShieldAlert size={18} /><div><strong>Virtual experiment · read before starting</strong><p>This simulation uses modelled reagents only. Real titration involves corrosive chemicals and must be performed under a qualified teacher’s supervision with appropriate PPE and approved procedures. Never recreate the procedure from a phone without an equipped laboratory.</p></div></div>

      <div className="chemistry-lab-layout">
        <div className="chemistry-scene-column">
          <div className="chemistry-lab-scene">
            {render3D
              ? <LaboratoryScene
                  delivered={volumeFromBurette}
                  tapOpen={tapOpen}
                  pouring={pouring}
                  aligned={aligned}
                  flaskPosition={flaskPosition}
                  flaskLiquidColour={liquidColour}
                  flaskLiquidHeight={liquidHeight}
                  swirling={swirling}
                  onToggleTap={toggleTap}
                  onSelectFlask={() => { setSelectedEquipment('flask'); setFeedback('Conical flask selected. Use the position controls to centre it under the burette.') }}
                  selectedEquipment={selectedEquipment}
                />
              : <div className="chemistry-low-resource-fallback" role="img" aria-label={`Accessible 2D titration bench. ${volumeInFlask.toFixed(2)} millilitres delivered; pH ${ph.toFixed(2)}.`}>
                  <div className="chemistry-fallback-burette"><span style={{ height: `${Math.max(8, (50 - volumeInFlask) / 50 * 100)}%` }} /><small>Burette {volumeInFlask.toFixed(2)} mL</small></div>
                  <div className={`chemistry-fallback-flask ${indicatorAdded && inIndicatorRange ? 'endpoint' : ''}`}><span style={{ background: liquidColour }} /><small>Flask pH {ph.toFixed(2)}</small></div>
                </div>}
            <span className="chemistry-scene-badge"><Waves size={13} /> Interactive 3D bench</span>
            <span className="chemistry-scene-help">Drag to rotate · pinch or scroll to zoom</span>
          </div>
          <div className="chemistry-equipment-toolbar">
            <strong>Equipment identification</strong>
            {[['flask', 'Conical flask'], ['burette', 'Burette & tap'], ['goggles', 'Safety goggles']].map(([id, label]) => <button key={id} type="button" className={selectedEquipment === id ? 'selected' : ''} onClick={() => { setSelectedEquipment(id); setFeedback(`${label} selected. Identify its role before continuing.`) }}>{label}</button>)}
          </div>
          {selectedEquipment === 'flask' && <div className="chemistry-position-controls"><span>Move selected flask</span><button type="button" aria-label="Move flask forward" onClick={() => setFlaskPosition(([x, z]) => [x, Math.max(-0.55, Number((z - 0.1).toFixed(2)))])}><ArrowUp size={15} /></button><div><button type="button" aria-label="Move flask left" onClick={() => setFlaskPosition(([x, z]) => [Math.max(-0.8, Number((x - 0.1).toFixed(2))), z])}><ArrowLeft size={15} /></button><button type="button" aria-label="Move flask right" onClick={() => setFlaskPosition(([x, z]) => [Math.min(0.8, Number((x + 0.1).toFixed(2))), z])}><ArrowRight size={15} /></button></div><button type="button" aria-label="Move flask back" onClick={() => setFlaskPosition(([x, z]) => [x, Math.min(0.55, Number((z + 0.1).toFixed(2)))])}><ArrowDown size={15} /></button><button type="button" className="chemistry-align-button" onClick={() => setFlaskPosition([0, 0])}>Centre under burette</button><span className={aligned ? 'aligned' : 'misaligned'}>{aligned ? 'Aligned under burette' : 'Misaligned · titrant will miss'}</span></div>}
        </div>

        <aside className="chemistry-control-panel">
          <section className="chemistry-protocol-card">
            <div className="chemistry-card-heading"><div><span className="chemistry-step-kicker">{mode === 'guided' ? `GUIDED PRACTICAL · STEP ${Math.min(activeGuidedStep + 1, 5)} OF 5` : 'FREE PRACTICE'}</span><h3>{mode === 'guided' ? ['Prepare safely', 'Add indicator', 'Titrate the sample', 'Record the endpoint', 'Calculate concentration'][activeGuidedStep] : 'Set up your titration'}</h3></div><TestTube2 size={20} /></div>
            <p>{mode === 'guided'
              ? ['Confirm the safety guidance and identify the apparatus before starting.', 'Add a few drops of phenolphthalein to the measured acid sample.', 'Open the burette tap. Near the colour change, use dropwise mode and swirl the flask.', 'Close the tap when the first faint pink colour persists, then record the burette reading.', 'Use the 1:1 reaction equation and measured endpoint volume to find the unknown molarity.'][activeGuidedStep]
              : 'Choose an unknown sample, add indicator, and explore how the pH changes as sodium hydroxide is delivered.'}</p>
            {mode === 'guided' && <div className="chemistry-step-list">{['Safety confirmed', 'Indicator added', 'Titrant delivered', 'Endpoint recorded', 'Concentration calculated'].map((label, index) => <span key={label} className={guidedChecks[index] ? 'complete' : index === activeGuidedStep ? 'current' : ''}>{guidedChecks[index] ? <Check size={12} /> : index + 1}{label}</span>)}</div>}
            {mode === 'guided' && activeGuidedStep === 0 && <label className="chemistry-safety-confirm"><input type="checkbox" checked={safetyConfirmed} onChange={(event) => setSafetyConfirmed(event.target.checked)} /><span>I have read the safety guidance and understand this is a simulation.</span></label>}
            {mode === 'guided' && showHint && <p className="chemistry-hint"><Lightbulb size={14} /> An endpoint is the first faint pink colour that remains after swirling. Stop before the solution turns dark pink.</p>}
            {mode === 'guided' && <button className="chemistry-hint-button" type="button" onClick={() => setShowHint((visible) => !visible)}><Lightbulb size={14} /> {showHint ? 'Hide hint' : 'Show a hint'}</button>}
          </section>

          <section className="chemistry-sample-card">
            <label><span>Unknown acid sample</span><select value={sampleIndex} onChange={selectSample}>{samples.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}</select></label>
            <div className="chemistry-known-reagent"><Beaker size={17} /><span><strong>Standard sodium hydroxide</strong><small>0.100 mol/L · titrant in the burette</small></span></div>
            <div className="chemistry-volume-readings"><div><span>Burette reading</span><strong>{volumeFromBurette.toFixed(2)} mL</strong></div><div><span>Delivered to flask</span><strong>{volumeInFlask.toFixed(2)} mL</strong></div><div><span>Flask volume</span><strong>{(acidVolumeMl + volumeInFlask).toFixed(2)} mL</strong></div></div>
            <details className="chemistry-model-assumptions">
              <summary>Model assumptions and limits</summary>
              <p>Each unknown is modelled as a strong monoprotic acid reacting 1:1 with strong sodium hydroxide. The calculation assumes complete dissociation, ideal solutions and 25°C; it omits activity effects. The phenolphthalein endpoint may fall slightly past equivalence. These fixed reference samples are for simulation practice, not laboratory measurements.</p>
            </details>
          </section>

          <section className="chemistry-action-card">
            <div className="chemistry-indicator-row"><div><span>Phenolphthalein</span><strong>{indicatorAdded ? 'Added · endpoint indicator' : 'Not added'}</strong></div><button type="button" onClick={addIndicator} disabled={indicatorAdded}>{indicatorAdded ? 'Added' : 'Add 2 drops'}</button></div>
            <div className="chemistry-action-buttons"><button type="button" onClick={toggleTap} className={tapOpen ? 'tap-active' : ''} disabled={!canInteract || volumeFromBurette >= maximumBuretteVolume}><span className={`chemistry-tap-state ${tapOpen ? 'open' : ''}`} />{tapOpen ? 'Close burette tap' : 'Open burette tap'}</button><button type="button" onClick={() => setSwirling((value) => !value)} className={swirling ? 'tap-active' : ''} disabled={!canInteract}><Waves size={15} />{swirling ? 'Stop swirling' : 'Swirl flask'}</button></div>
            <div className="chemistry-dose-row"><label><input type="checkbox" checked={dropwise} onChange={(event) => setDropwise(event.target.checked)} /> Add titrant dropwise</label><button type="button" onClick={() => addDose(dropwise ? 0.01 : 0.05)} disabled={!canInteract || tapOpen || paused || volumeFromBurette >= maximumBuretteVolume}>Add one drop · {dropwise ? '0.01' : '0.05'} mL</button></div>
            <div className="chemistry-run-controls"><button type="button" onClick={() => { setPaused((value) => !value); if (!paused) updateTap(false) }}>{paused ? <Play size={14} /> : <Pause size={14} />}{paused ? 'Resume experiment' : 'Pause experiment'}</button><button type="button" onClick={() => resetExperiment()}><RotateCcw size={14} /> Reset / repeat</button></div>
          </section>

          <section className="chemistry-meter-card">
            <div className="chemistry-ph-heading"><span><Gauge size={16} /> Live pH</span><strong>{ph.toFixed(2)}</strong></div>
            <div className="chemistry-ph-scale"><i style={{ left: `${ph / 14 * 100}%` }} /><span>0 · acidic</span><span>7 · neutral</span><span>14 · alkaline</span></div>
            <div className={`chemistry-sample-colour ${indicatorAdded ? inIndicatorRange ? 'endpoint' : overshot ? 'overshot' : 'indicator' : 'no-indicator'}`}><span />{!indicatorAdded ? 'Add indicator to see endpoint colour' : overshot ? 'Deep pink · endpoint overshot' : inIndicatorRange ? 'Faint pink · endpoint range' : 'Colourless · continue titrating'}</div>
            <div className="chemistry-curve-heading"><strong>Live titration curve</strong><span>pH vs NaOH volume added</span></div>
            <svg className="chemistry-ph-curve" viewBox="0 0 400 170" role="img" aria-label={`Live titration curve with ${readings.length} recorded readings`}>
              {[0, 7, 14].map((value) => <g key={value}><line x1="30" x2="380" y1={144 - value / 14 * 124} y2={144 - value / 14 * 124} /><text x="5" y={148 - value / 14 * 124}>{value}</text></g>)}
              <line className="chemistry-curve-axis" x1="30" x2="380" y1="144" y2="144" /><line className="chemistry-curve-axis" x1="30" x2="30" y1="20" y2="144" />
              {chartPoints && <path d={chartPoints} />}
              <circle cx={30 + volumeInFlask / maximumBuretteVolume * 350} cy={144 - Math.max(0, Math.min(14, ph)) / 14 * 124} r="4" />
              <text x="30" y="163">0</text><text x="365" y="163">50 mL</text>
            </svg>
          </section>
        </aside>
      </div>

      <p className="chemistry-live-feedback" role="status"><Beaker size={15} />{feedback}</p>

      <section className="chemistry-calculation-card">
        <div className="chemistry-card-heading"><div><span className="chemistry-step-kicker">STOICHIOMETRY · 1:1 MOLE RATIO</span><h3>Calculate the unknown acid concentration</h3></div><span className="chemistry-reaction">HCl + NaOH → NaCl + H₂O</span></div>
        <p>At the equivalence point, n(acid) = n(NaOH). Use your measured endpoint and keep both volumes in the same units.</p>
        <div className="chemistry-equation"><span>c(acid) × V(acid) = c(NaOH) × V(NaOH)</span><strong>c(acid) = 0.100 mol/L × {endpoint === null ? 'V(endpoint)' : `${endpoint.toFixed(2)} mL`} ÷ 25.00 mL</strong></div>
        <div className="chemistry-calculation-actions"><button type="button" onClick={recordEndpoint} disabled={tapOpen || !indicatorAdded || !inIndicatorRange}>{endpoint === null ? 'Close tap and record endpoint' : `Endpoint recorded · ${endpoint.toFixed(2)} mL`}</button><button type="button" onClick={calculateResult} disabled={endpoint === null}>Calculate concentration <ChevronDown size={15} /></button>{calculatedConcentration !== null && <strong className="chemistry-result-value">{calculatedConcentration.toFixed(4)} mol/L</strong>}</div>
        {calculatedConcentration !== null && <p className="chemistry-result-feedback" role="status">Calculated {calculatedConcentration.toFixed(4)} mol/L · reference value {firstAvailableSample.concentration.toFixed(3)} mol/L. {Math.abs(calculatedConcentration - firstAvailableSample.concentration) / firstAvailableSample.concentration < 0.02 ? 'Excellent precision.' : 'Consider repeating with smaller additions near the endpoint.'}</p>}
        {calculatedConcentration !== null && <button className="chemistry-save-result" type="button" onClick={() => void saveResult()} disabled={resultSaved || savingResult}><Save size={14} /> {savingResult ? 'Saving result…' : resultSaved ? 'Saved to notebook' : 'Record result in laboratory notebook'}</button>}
      </section>

      {records.length > 0 && <section className="chemistry-notebook-records"><h3>Saved titration results</h3>{records.map((record) => <article key={record.id}><span>{record.sample} · {new Date(record.recordedAt).toLocaleString()}</span><strong>{record.calculated.toFixed(4)} mol/L</strong><small>Endpoint {record.endpoint.toFixed(2)} mL · reference {record.actual.toFixed(3)} mol/L</small></article>)}</section>}

      <details className="chemistry-fallback">
        <summary><ChevronDown size={15} /> Existing chemistry simulator and PhET resource</summary>
        <p>The existing pH calculator and PhET Acid–Base Solutions remain available as complementary learning resources.</p>
        <a href="https://phet.colorado.edu/en/simulations/acid-base-solutions" target="_blank" rel="noreferrer">Open PhET Acid–Base Solutions <ArrowRight size={14} /></a>
        {userId && <small>Your results can also be recorded in Vester’s student laboratory notebook.</small>}
      </details>
      <div className="chemistry-lab-instructions"><strong>3D controls</strong><p>Drag to rotate the bench; scroll or pinch to zoom. Click the burette tap to open or close it. Select the flask and use the position pad to move it. Use step buttons and keyboard-friendly controls on narrow screens.</p></div>
    </section>
  )
}
