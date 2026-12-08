import { Canvas, useThree } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CatmullRomCurve3, DoubleSide, Plane, Vector3 } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { ReactNode } from 'react'
import { RotateCcw, Settings2 } from 'lucide-react'
import ApparatusInspector from './ApparatusInspector'
import { apparatusCatalog } from './apparatus-catalog.js'
import {
  circuitConnectionStatus,
  createPresetCircuitConnections,
  labelCircuitTerminal,
  type CircuitConnection,
  type CircuitTerminalId,
} from './circuit-connections.js'

export type ApparatusLayout = Record<string, { x: number; z: number; rotation: number }>
export type ApparatusSubject = 'physics' | 'electronics'

type Props = {
  subject: ApparatusSubject
  practical: string
  measurements: Record<string, number>
  layout?: ApparatusLayout
  onLayoutChange?: (layout: ApparatusLayout) => void
  switchClosed?: boolean
  onSwitchChange?: () => void
  topology?: 'single' | 'series' | 'parallel'
  returnLeadDisconnected?: boolean
  readingsAvailable?: boolean
  connections?: CircuitConnection[]
  onConnectTerminals?: (from: CircuitTerminalId, to: CircuitTerminalId) => string
  onRemoveConnection?: (connectionId: string) => void
  onClearConnections?: () => void
}

const defaultLayouts: Record<ApparatusSubject, ApparatusLayout> = {
  electronics: {
    battery: { x: -2.25, z: 0.15, rotation: 0 },
    resistor: { x: -0.7, z: 0.15, rotation: 0 },
    resistor2: { x: 0.45, z: -0.55, rotation: 0 },
    switch: { x: 1.15, z: 0.15, rotation: 0 },
    bulb: { x: 2.15, z: 0.15, rotation: 0 },
    ammeter: { x: -0.55, z: -0.95, rotation: 0 },
    voltmeter: { x: 1.15, z: -0.95, rotation: 0 },
  },
  physics: {
    launcher: { x: -2.2, z: 0.15, rotation: 0 },
    projectile: { x: -1.35, z: 0.15, rotation: 0 },
    block: { x: -0.25, z: 0.15, rotation: 0 },
    weight: { x: 0.65, z: -0.35, rotation: 0 },
    lens: { x: 1.25, z: 0.15, rotation: 0 },
    mirror: { x: 2.3, z: 0.15, rotation: 0 },
    stand: { x: 0.3, z: -0.95, rotation: 0 },
  },
}

function Workbench() {
  return (
    <group>
      <mesh position={[0, -0.88, 0]} receiveShadow>
        <boxGeometry args={[7.4, 0.28, 3.2]} />
        <meshStandardMaterial color="#80634b" roughness={0.46} />
      </mesh>
      <mesh position={[0, -0.72, 0]} receiveShadow>
        <boxGeometry args={[7.5, 0.06, 3.3]} />
        <meshStandardMaterial color="#d3dadd" roughness={0.38} />
      </mesh>
      {[-2.9, 2.9].map((x) => [-1.15, 1.15].map((z) => (
        <mesh key={`${x}-${z}`} position={[x, -1.38, z]} castShadow>
          <boxGeometry args={[0.14, 1.05, 0.14]} />
          <meshStandardMaterial color="#44545b" metalness={0.45} roughness={0.4} />
        </mesh>
      )))}
      <mesh position={[0, 0.15, -1.95]}>
        <boxGeometry args={[7.5, 2.05, 0.12]} />
        <meshStandardMaterial color="#e1e9ec" roughness={0.88} />
      </mesh>
      {[0.25, 0.92].map((y) => (
        <mesh key={y} position={[0, y, -1.72]} castShadow>
          <boxGeometry args={[5.7, 0.09, 0.48]} />
          <meshStandardMaterial color="#82949c" roughness={0.55} />
        </mesh>
      ))}
    </group>
  )
}

function Battery() {
  return (
    <group>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.55, 0.42, 0.32]} />
        <meshStandardMaterial color="#263b4d" metalness={0.35} roughness={0.38} />
      </mesh>
      {[-0.14, 0.14].map((x, index) => (
        <mesh key={x} position={[x, 0.44, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.08, 16]} />
          <meshStandardMaterial color={index ? '#262d34' : '#c94745'} metalness={0.65} />
        </mesh>
      ))}
      <Html position={[0, 0.22, 0.17]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-label">DC POWER</span>
      </Html>
    </group>
  )
}

function Resistor() {
  return (
    <group rotation={[0, 0, Math.PI / 2]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.105, 0.105, 0.44, 20]} />
        <meshStandardMaterial color="#d6b989" roughness={0.42} />
      </mesh>
      {[-0.11, -0.035, 0.04, 0.115].map((y, index) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.108, 0.108, 0.025, 20]} />
          <meshStandardMaterial color={['#9b5b3e', '#d2a338', '#4b4c52', '#a04d38'][index]} roughness={0.38} />
        </mesh>
      ))}
      {[-0.36, 0.36].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.28, 10]} />
          <meshStandardMaterial color="#aebbc1" metalness={0.8} roughness={0.25} />
        </mesh>
      ))}
    </group>
  )
}

function Bulb({ active }: { active: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow>
        <sphereGeometry args={[0.2, 24, 18]} />
        <meshPhysicalMaterial color={active ? '#ffe19a' : '#c9d8db'} emissive={active ? '#ffb52e' : '#000000'} emissiveIntensity={active ? 0.8 : 0} transparent opacity={0.78} roughness={0.12} transmission={0.35} />
      </mesh>
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.12, 0.09, 0.18, 18]} />
        <meshStandardMaterial color="#7d8990" metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.01, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 0.035, 18]} />
        <meshStandardMaterial color="#353c42" metalness={0.5} />
      </mesh>
      {active && <pointLight position={[0, 0.3, 0]} color="#ffd37a" intensity={0.4} distance={1.7} />}
    </group>
  )
}

function Switch({ closed, onToggle }: { closed: boolean; onToggle: () => void }) {
  return (
    <group onClick={(event) => { event.stopPropagation(); onToggle() }}>
      <mesh position={[0, 0.06, 0]} castShadow>
        <boxGeometry args={[0.62, 0.1, 0.36]} />
        <meshStandardMaterial color="#334953" roughness={0.48} />
      </mesh>
      {[-0.19, 0.19].map((x) => (
        <mesh key={x} position={[x, 0.19, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.19, 14]} />
          <meshStandardMaterial color="#b4c1c5" metalness={0.72} roughness={0.28} />
        </mesh>
      ))}
      <mesh position={[closed ? 0 : 0.16, 0.3, 0]} rotation={[0, 0, closed ? 0 : -0.56]} castShadow>
        <boxGeometry args={[0.39, 0.045, 0.045]} />
        <meshStandardMaterial color={closed ? '#42a779' : '#c74e56'} metalness={0.55} roughness={0.3} />
      </mesh>
      <Html position={[0, 0.45, 0]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-label">{closed ? 'CLOSED' : 'OPEN'}</span>
      </Html>
    </group>
  )
}

function Meter({ label, reading }: { label: string; reading: number | null }) {
  return (
    <group>
      <mesh position={[0, 0.14, 0]} castShadow>
        <boxGeometry args={[0.68, 0.27, 0.48]} />
        <meshStandardMaterial color="#42535b" metalness={0.28} roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.15, 0.245]}>
        <boxGeometry args={[0.48, 0.13, 0.018]} />
        <meshStandardMaterial color="#192a2d" emissive="#0b2826" emissiveIntensity={0.45} />
      </mesh>
      <Html position={[0, 0.16, 0.26]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-meter">{label} {reading === null ? 'OPEN' : reading.toFixed(2)}</span>
      </Html>
    </group>
  )
}

function Lens() {
  return (
    <group>
      <mesh position={[0, 0.58, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.42, 0.42, 0.08, 32]} />
        <meshPhysicalMaterial color="#8ad2e7" transparent opacity={0.42} roughness={0.08} transmission={0.55} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.29, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.58, 16]} />
        <meshStandardMaterial color="#65777e" metalness={0.7} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.52, 0.08, 0.35]} />
        <meshStandardMaterial color="#687980" metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  )
}

function OpticalRays({ lensX, imageDistance }: { lensX: number; imageDistance: number }) {
  const imageX = lensX + Math.max(0.12, Math.min(1.7, imageDistance * 0.035))
  const objectX = lensX - 1.8
  const rays: [number, number, number][][] = [
    [[objectX, -0.02, 0.15], [lensX, -0.24, 0.15], [imageX, -0.24, 0.15]],
    [[objectX, -0.42, 0.15], [lensX, -0.24, 0.15], [imageX, -0.12, 0.15]],
  ]
  return <group>{rays.map((points, index) => <Wire key={index} points={points} color="#e7ae3f" />)}</group>
}

function PhysicsObject({ id, measurements, switchClosed, readingsAvailable }: { id: string; measurements: Record<string, number>; switchClosed: boolean; readingsAvailable: boolean }) {
  if (id === 'battery') return <Battery />
  if (id === 'resistor' || id === 'resistor2') return <Resistor />
  if (id === 'switch') return <Switch closed={switchClosed} onToggle={() => undefined} />
  if (id === 'bulb') return <Bulb active={switchClosed} />
  if (id === 'ammeter') return <Meter label="A" reading={readingsAvailable ? measurements.current || 0 : null} />
  if (id === 'voltmeter') return <Meter label="V" reading={measurements.voltage || 0} />
  if (id === 'projectile') return <mesh position={[Math.min(1, (measurements.projectileX || 0) * 0.05), 0.18 + Math.min(1.5, (measurements.projectileY || 0) * 0.05), 0]} castShadow><sphereGeometry args={[0.13, 18, 14]} /><meshStandardMaterial color="#e8a34c" metalness={0.25} roughness={0.38} /></mesh>
  if (id === 'launcher') return <mesh position={[0, 0.18, 0]} rotation={[0, 0, -0.5]} castShadow><cylinderGeometry args={[0.15, 0.18, 0.85, 20]} /><meshStandardMaterial color="#596d75" metalness={0.56} roughness={0.35} /></mesh>
  if (id === 'block') return <><mesh position={[Math.min(1.1, (measurements.acceleration || 0) * 0.035), 0.18, 0]} castShadow><boxGeometry args={[0.58, 0.36, 0.48]} /><meshStandardMaterial color="#a8754d" roughness={0.6} /></mesh><Html position={[0, 0.42, 0]} center distanceFactor={8}><span className="lab-3d-label">{(measurements.mass || 0).toFixed(1)} kg</span></Html></>
  if (id === 'weight') return <><mesh position={[0, 0.26, 0]} castShadow><cylinderGeometry args={[0.16, 0.16, 0.44, 20]} /><meshStandardMaterial color="#9aa7ad" metalness={0.68} roughness={0.3} /></mesh><mesh position={[0, 0.52, 0]}><torusGeometry args={[0.07, 0.025, 8, 16]} /><meshStandardMaterial color="#7c898f" metalness={0.72} /></mesh></>
  if (id === 'lens') return <Lens />
  if (id === 'mirror') return <><mesh position={[0, 0.48, 0]} castShadow><boxGeometry args={[0.11, 0.92, 0.48]} /><meshStandardMaterial color="#a8c0c6" metalness={0.88} roughness={0.12} /></mesh><mesh position={[0, 0.02, 0]}><boxGeometry args={[0.5, 0.08, 0.36]} /><meshStandardMaterial color="#71838a" metalness={0.55} /></mesh></>
  return <><mesh position={[0, 0.37, 0]} castShadow><cylinderGeometry args={[0.045, 0.045, 0.72, 14]} /><meshStandardMaterial color="#667a83" metalness={0.7} /></mesh><mesh position={[0, 0.03, 0]}><boxGeometry args={[0.5, 0.08, 0.38]} /><meshStandardMaterial color="#87989e" metalness={0.5} /></mesh></>
}

function Wire({ points, color, onClick }: { points: [number, number, number][]; color: string; onClick?: () => void }) {
  const curve = useMemo(() => new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z))), [points])
  return <mesh onClick={onClick ? (event) => { event.stopPropagation(); onClick() } : undefined}>
    <tubeGeometry args={[curve, 24, 0.025, 8, false]} />
    <meshStandardMaterial color={color} metalness={0.45} roughness={0.32} />
  </mesh>
}

const terminalOffsets: Record<CircuitTerminalId, [number, number, number]> = {
  'battery.positive': [-0.14, 0.44, 0],
  'battery.negative': [0.14, 0.44, 0],
  'resistor.left': [-0.36, 0.1, 0],
  'resistor.right': [0.36, 0.1, 0],
  'resistor2.left': [-0.36, 0.1, 0],
  'resistor2.right': [0.36, 0.1, 0],
  'switch.left': [-0.19, 0.19, 0],
  'switch.right': [0.19, 0.19, 0],
  'bulb.left': [-0.18, 0.08, 0],
  'bulb.right': [0.18, 0.08, 0],
}

function getTerminalWorldPosition(terminal: CircuitTerminalId, layout: ApparatusLayout): [number, number, number] {
  const [componentId] = terminal.split('.')
  const item = layout[componentId]
  const [localX, localY, localZ] = terminalOffsets[terminal]
  const cosine = Math.cos(item.rotation)
  const sine = Math.sin(item.rotation)
  return [
    item.x + localX * cosine + localZ * sine,
    -0.72 + localY,
    item.z - localX * sine + localZ * cosine,
  ]
}

function connectionPath(from: CircuitTerminalId, to: CircuitTerminalId, layout: ApparatusLayout): [number, number, number][] {
  const start = getTerminalWorldPosition(from, layout)
  const end = getTerminalWorldPosition(to, layout)
  const raisedY = -0.28
  const middleX = (start[0] + end[0]) / 2
  return [
    start,
    [start[0], raisedY, start[2]],
    [middleX, raisedY, start[2]],
    [middleX, raisedY, end[2]],
    [end[0], raisedY, end[2]],
    end,
  ]
}

const returnConnectionId = ['battery.negative', 'bulb.right'].sort().join('--')

function CircuitWires({ topology, closed, layout, returnLeadDisconnected, connections, onConnectionRemove }: {
  topology: 'single' | 'series' | 'parallel'
  closed: boolean
  layout: ApparatusLayout
  returnLeadDisconnected?: boolean
  connections?: CircuitConnection[]
  onConnectionRemove?: (connectionId: string) => void
}) {
  const actualConnections = connections || createPresetCircuitConnections(topology)
  const displayedConnections = returnLeadDisconnected
    ? actualConnections.filter((connection) => connection.id !== returnConnectionId)
    : actualConnections
  const color = closed ? '#dc584b' : '#737f84'
  const openLeadStart = getTerminalWorldPosition('bulb.right', layout)
  const openLeadEnd = getTerminalWorldPosition('battery.negative', layout)
  const gapX = (openLeadStart[0] + openLeadEnd[0]) / 2
  const gapY = -0.28
  return (
    <group>
      {displayedConnections.map((connection) => <Wire
        key={connection.id}
        color={color}
        points={connectionPath(connection.from, connection.to, layout)}
        onClick={onConnectionRemove ? () => onConnectionRemove(connection.id) : undefined}
      />)}
      {returnLeadDisconnected
        ? <>
            <Wire color="#303c42" points={[openLeadStart, [openLeadStart[0], gapY, openLeadStart[2]], [gapX + 0.1, gapY, openLeadStart[2]]]} />
            <Wire color="#303c42" points={[[gapX - 0.1, gapY, openLeadEnd[2]], [openLeadEnd[0], gapY, openLeadEnd[2]], openLeadEnd]} />
            {[gapX - 0.1, gapX + 0.1].map((x) => <mesh key={x} position={[x, gapY, openLeadStart[2]]}><sphereGeometry args={[0.055, 12, 8]} /><meshStandardMaterial color="#d95a53" metalness={0.25} roughness={0.42} /></mesh>)}
          </>
        : null}
    </group>
  )
}

const terminalPositions: Record<string, Array<{ id: CircuitTerminalId; position: [number, number, number] }>> = {
  battery: [
    { id: 'battery.positive', position: [-0.14, 0.44, 0] },
    { id: 'battery.negative', position: [0.14, 0.44, 0] },
  ],
  resistor: [
    { id: 'resistor.left', position: [-0.36, 0.1, 0] },
    { id: 'resistor.right', position: [0.36, 0.1, 0] },
  ],
  resistor2: [
    { id: 'resistor2.left', position: [-0.36, 0.1, 0] },
    { id: 'resistor2.right', position: [0.36, 0.1, 0] },
  ],
  switch: [
    { id: 'switch.left', position: [-0.19, 0.19, 0] },
    { id: 'switch.right', position: [0.19, 0.19, 0] },
  ],
  bulb: [
    { id: 'bulb.left', position: [-0.18, 0.08, 0] },
    { id: 'bulb.right', position: [0.18, 0.08, 0] },
  ],
}

function CircuitTerminalMarkers({ id, enabled, pendingTerminal, onSelect }: {
  id: string
  enabled: boolean
  pendingTerminal: CircuitTerminalId | null
  onSelect: (terminal: CircuitTerminalId) => void
}) {
  const terminals = terminalPositions[id]
  if (!terminals) return null
  return <group>{terminals.map((terminal) => <group
    key={terminal.id}
    position={terminal.position}
    onPointerDown={enabled ? (event) => {
      event.stopPropagation()
      onSelect(terminal.id)
    } : undefined}
    onPointerOver={enabled ? (event) => { event.stopPropagation(); document.body.style.cursor = 'crosshair' } : undefined}
    onPointerOut={enabled ? () => { document.body.style.cursor = '' } : undefined}
  >
    <mesh visible={enabled} scale={pendingTerminal === terminal.id ? 1.45 : 1}>
      <sphereGeometry args={[0.075, 12, 8]} />
      <meshStandardMaterial color={pendingTerminal === terminal.id ? '#65d5a5' : '#f0bb58'} emissive={pendingTerminal === terminal.id ? '#278456' : '#a66c18'} emissiveIntensity={enabled ? 0.45 : 0} metalness={0.55} roughness={0.28} />
    </mesh>
    {enabled && <Html position={[0, 0.11, 0]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
      <span className="lab-3d-terminal-label">{labelCircuitTerminal(terminal.id)}</span>
    </Html>}
  </group>)}</group>
}

function DraggableObject({ id, layout, selected, onMove, onSelect, onDrop, wireMode, pendingTerminal, onTerminalSelect, children }: {
  id: string
  layout: ApparatusLayout
  selected: boolean
  onMove: (id: string, x: number, z: number) => void
  onSelect: (id: string) => void
  onDrop: (id: string) => void
  wireMode: boolean
  pendingTerminal: CircuitTerminalId | null
  onTerminalSelect?: (terminal: CircuitTerminalId) => void
  children: ReactNode
}) {
  const item = layout[id]
  const plane = useMemo(() => new Plane(new Vector3(0, 1, 0), 0.72), [])
  const point = useMemo(() => new Vector3(), [])
  const offset = useRef(new Vector3())
  const dragging = useRef(false)
  const { gl } = useThree()
  return (
    <group
      position={[item.x, -0.72, item.z]}
      rotation={[0, item.rotation, 0]}
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation()
        dragging.current = true
        onSelect(id)
        const hit = event.ray.intersectPlane(plane, point)
        if (hit) offset.current.set(item.x - hit.x, 0, item.z - hit.z)
        gl.domElement.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event: ThreeEvent<PointerEvent>) => {
        if (!dragging.current) return
        const hit = event.ray.intersectPlane(plane, point)
        if (hit) onMove(id, Math.max(-3.1, Math.min(3.1, hit.x + offset.current.x)), Math.max(-1.25, Math.min(1.25, hit.z + offset.current.z)))
      }}
      onPointerUp={(event: ThreeEvent<PointerEvent>) => {
        dragging.current = false
        if (gl.domElement.hasPointerCapture(event.pointerId)) gl.domElement.releasePointerCapture(event.pointerId)
        onDrop(id)
      }}
    >
      {selected && <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.4, 28]} />
        <meshBasicMaterial color="#4db6dd" transparent opacity={0.8} side={DoubleSide} />
      </mesh>}
      {children}
      {onTerminalSelect && <CircuitTerminalMarkers id={id} enabled={wireMode} pendingTerminal={pendingTerminal} onSelect={onTerminalSelect} />}
    </group>
  )
}

function ApparatusScene({ subject, practical, measurements, layout, selected, onMove, onSelect, onDrop, switchClosed, onSwitchChange, topology, returnLeadDisconnected, readingsAvailable, connections, onRemoveConnection, terminalMode, pendingTerminal, onTerminalSelect, quality }: Props & {
  layout: ApparatusLayout
  selected: string
  onMove: (id: string, x: number, z: number) => void
  onSelect: (id: string) => void
  onDrop: (id: string) => void
  terminalMode: boolean
  pendingTerminal: CircuitTerminalId | null
  onTerminalSelect?: (terminal: CircuitTerminalId) => void
  onRemoveConnection?: (connectionId: string) => void
  quality: 'low' | 'medium' | 'high'
}) {
  const ids = subject === 'electronics'
    ? ['battery', 'resistor', ...(topology === 'single' ? [] : ['resistor2']), 'switch', 'bulb', 'ammeter', 'voltmeter']
    : practical === 'optics'
      ? ['stand', 'lens', 'mirror']
      : practical === 'mechanics'
        ? ['block', 'weight', 'stand']
        : ['launcher', 'projectile', 'stand']
  return (
    <>
      <color attach="background" args={['#d5e0e4']} />
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#e9f5ff', '#58656c', 0.35]} />
      <directionalLight position={[4, 7, 5]} intensity={1.05} castShadow={quality !== 'low'} shadow-mapSize-width={quality === 'high' ? 1024 : 512} shadow-mapSize-height={quality === 'high' ? 1024 : 512} />
      <pointLight position={[-3, 3, 1]} intensity={0.2} color="#b8e9ff" />
      <Workbench />
      {subject === 'electronics' && <CircuitWires
        topology={topology || 'single'}
        closed={Boolean(switchClosed) && !returnLeadDisconnected}
        layout={layout}
        returnLeadDisconnected={returnLeadDisconnected}
        connections={connections}
        onConnectionRemove={onRemoveConnection}
      />}
      {ids.map((id) => (
        <DraggableObject
          key={id}
          id={id}
          layout={layout}
          selected={selected === id}
          onMove={onMove}
          onSelect={onSelect}
          onDrop={onDrop}
          wireMode={terminalMode}
          pendingTerminal={pendingTerminal}
          onTerminalSelect={subject === 'electronics' ? onTerminalSelect : undefined}
        >
          {id === 'switch' && subject === 'electronics'
            ? <Switch closed={Boolean(switchClosed)} onToggle={onSwitchChange || (() => undefined)} />
            : <PhysicsObject id={id} measurements={measurements} switchClosed={Boolean(switchClosed)} readingsAvailable={readingsAvailable !== false} />}
        </DraggableObject>
      ))}
      {subject === 'physics' && practical === 'optics' && <OpticalRays lensX={layout.lens.x} imageDistance={measurements.imageDistance || 0} />}
      <OrbitControls target={[0, -0.1, 0]} enablePan enableZoom enableRotate minDistance={4} maxDistance={10} maxPolarAngle={Math.PI * 0.48} />
    </>
  )
}

export default function SharedApparatus3D(props: Props) {
  const [available, setAvailable] = useState(true)
  const [quality, setQuality] = useState<'low' | 'medium' | 'high'>('medium')
  const [selected, setSelected] = useState('')
  const [wireMode, setWireMode] = useState(false)
  const [pendingTerminal, setPendingTerminal] = useState<CircuitTerminalId | null>(null)
  const [wireFeedback, setWireFeedback] = useState('')
  const [localLayout, setLocalLayout] = useState(defaultLayouts[props.subject])
  const layout = props.layout ? { ...defaultLayouts[props.subject], ...props.layout } : localLayout
  const updateLayout = props.onLayoutChange || setLocalLayout
  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      setAvailable(Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl')))
    } catch {
      setAvailable(false)
    }
  }, [])
  const moveObject = (id: string, x: number, z: number) => updateLayout({ ...layout, [id]: { ...layout[id], x, z } })
  const rotateSelected = () => {
    if (!selected || !layout[selected]) return
    updateLayout({ ...layout, [selected]: { ...layout[selected], rotation: layout[selected].rotation + Math.PI / 12 } })
  }
  const selectTerminal = (terminal: CircuitTerminalId) => {
    if (!wireMode || !props.onConnectTerminals) return
    if (!pendingTerminal) {
      setPendingTerminal(terminal)
      setWireFeedback(`Start terminal selected: ${labelCircuitTerminal(terminal)}. Select another terminal to connect.`)
      return
    }
    if (pendingTerminal === terminal) {
      setPendingTerminal(null)
      setWireFeedback('Choose two different terminals to create a wire.')
      return
    }
    setWireFeedback(props.onConnectTerminals(pendingTerminal, terminal))
    setPendingTerminal(null)
  }
  const connections = props.connections ?? createPresetCircuitConnections(props.topology || 'single')
  const readingsAvailable = props.subject !== 'electronics' ||
    circuitConnectionStatus(props.topology || 'single', connections).complete
  return (
    <section className="lab-3d-apparatus" aria-label={`${props.subject} interactive 3D apparatus`}>
      <div className="lab-3d-apparatus-heading">
        <div><strong>Interactive 3D apparatus</strong><span>Select, drag and rotate equipment. Drag the background to orbit; scroll or pinch to zoom.</span></div>
        <label><Settings2 size={14} /><span>Graphics</span><select aria-label="Apparatus graphics quality" value={quality} onChange={(event) => setQuality(event.target.value as 'low' | 'medium' | 'high')}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      </div>
      {available
        ? <Canvas
            shadows={quality === 'low' ? false : 'basic'}
            dpr={quality === 'low' ? 1 : quality === 'medium' ? 1.15 : 1.5}
            camera={{ position: [3.8, 2.8, 6.3], fov: 47 }}
            gl={{ antialias: quality !== 'low', powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }}
            style={{ width: '100%', height: 'clamp(280px, 42vw, 430px)', display: 'block' }}
          >
            <ApparatusScene {...props} layout={layout} selected={selected} onMove={moveObject} onSelect={setSelected} onDrop={(id) => setSelected(id)} terminalMode={wireMode} pendingTerminal={pendingTerminal} readingsAvailable={readingsAvailable} onTerminalSelect={selectTerminal} quality={quality} />
          </Canvas>
        : <div className="lab-3d-fallback" role="status">3D graphics are unavailable on this device. The practical controls and live scientific calculations remain available below.</div>}
      <div className="lab-3d-apparatus-controls">
        <span>{selected ? `${apparatusCatalog[selected]?.name || selected} selected` : 'Select an apparatus model'}</span>
        <button type="button" disabled={!selected} onClick={rotateSelected}><RotateCcw size={13} /> Rotate selected</button>
        {selected && <span className="lab-3d-placement-feedback">{apparatusCatalog[selected]?.name || selected} placed on the workbench</span>}
      </div>
      {props.subject === 'electronics' && props.onConnectTerminals && (
        <div className="lab-circuit-builder">
          <div className="lab-3d-apparatus-controls">
            <button type="button" aria-pressed={wireMode} onClick={() => {
              setWireMode(!wireMode)
              setPendingTerminal(null)
              setWireFeedback(!wireMode ? 'Select two highlighted component terminals to connect them.' : 'Wire mode off.')
            }}>
              {wireMode ? 'Exit wire mode' : 'Connect wires'}
            </button>
            <button type="button" disabled={!connections.length} onClick={props.onClearConnections}>Clear all wires</button>
            <span>{connections.length} wire{connections.length === 1 ? '' : 's'} connected</span>
          </div>
          {wireFeedback && <p className="lab-circuit-wire-feedback" role="status">{wireFeedback}</p>}
          {wireMode && <p className="lab-circuit-wire-instructions">Click a highlighted terminal, then click a second terminal. Drag components to reposition connected wires.</p>}
          {connections.length > 0 && (
            <ul className="lab-circuit-connections" aria-label="Connected wire list">
              {connections.map((connection) => (
                <li key={connection.id}>
                  <span>{labelCircuitTerminal(connection.from)} to {labelCircuitTerminal(connection.to)}</span>
                  {props.onRemoveConnection && <button type="button" aria-label={`Remove wire from ${labelCircuitTerminal(connection.from)} to ${labelCircuitTerminal(connection.to)}`} onClick={() => props.onRemoveConnection?.(connection.id)}>Remove</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {selected && <ApparatusInspector id={selected} />}
    </section>
  )
}
