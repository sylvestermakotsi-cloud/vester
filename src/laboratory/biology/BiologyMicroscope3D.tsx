import { Canvas } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { useEffect, useState } from 'react'
import { DoubleSide } from 'three'
import type { MicroscopeMagnification } from './biology-model.js'

type SpecimenId = 'onion' | 'cheek' | 'leaf' | 'pond'
type Quality = 'low' | 'medium' | 'high'

function Workbench() {
  return (
    <group>
      <mesh position={[0, -0.83, 0]} receiveShadow>
        <boxGeometry args={[6.6, 0.18, 3.1]} />
        <meshStandardMaterial color="#765c46" roughness={0.55} />
      </mesh>
      <mesh position={[0, -0.72, 0]} receiveShadow>
        <boxGeometry args={[6.65, 0.045, 3.15]} />
        <meshStandardMaterial color="#cbd7d9" roughness={0.38} />
      </mesh>
      {[-2.65, 2.65].map((x) => [-1.15, 1.15].map((z) => (
        <mesh key={`${x}-${z}`} position={[x, -1.35, z]} castShadow>
          <boxGeometry args={[0.12, 1.02, 0.12]} />
          <meshStandardMaterial color="#43545a" metalness={0.45} roughness={0.45} />
        </mesh>
      )))}
      <mesh position={[0, 0.18, -1.7]}>
        <boxGeometry args={[6.6, 1.8, 0.1]} />
        <meshStandardMaterial color="#e2eaec" roughness={0.8} />
      </mesh>
      {[-2.1, 0, 2.1].map((x) => (
        <mesh key={x} position={[x, 0.85, -1.58]} castShadow>
          <boxGeometry args={[1.7, 0.08, 0.42]} />
          <meshStandardMaterial color="#84969c" roughness={0.55} />
        </mesh>
      ))}
    </group>
  )
}

function Microscope() {
  return (
    <group position={[-1.2, 0, 0]}>
      <mesh position={[0, -0.55, 0]} castShadow>
        <boxGeometry args={[1.25, 0.16, 1.05]} />
        <meshStandardMaterial color="#354a55" metalness={0.48} roughness={0.34} />
      </mesh>
      <mesh position={[0.18, 0.04, -0.22]} rotation={[0, 0, -0.25]} castShadow>
        <boxGeometry args={[0.24, 1.05, 0.24]} />
        <meshStandardMaterial color="#465d67" metalness={0.5} roughness={0.32} />
      </mesh>
      <mesh position={[0.36, 0.53, 0.02]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.27, 0.22, 0.64, 24]} />
        <meshStandardMaterial color="#687e85" metalness={0.48} roughness={0.3} />
      </mesh>
      <mesh position={[0.45, 0.86, 0.02]} rotation={[0, 0, -0.2]} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.56, 20]} />
        <meshStandardMaterial color="#364a54" metalness={0.6} roughness={0.25} />
      </mesh>
      <mesh position={[0.5, 1.12, -0.04]} rotation={[0, 0, -0.2]}>
        <cylinderGeometry args={[0.13, 0.13, 0.08, 20]} />
        <meshStandardMaterial color="#9bd1db" metalness={0.08} roughness={0.12} />
      </mesh>
      <mesh position={[0.44, 0.37, 0.1]} castShadow>
        <boxGeometry args={[1.1, 0.13, 0.86]} />
        <meshStandardMaterial color="#465b64" metalness={0.52} roughness={0.32} />
      </mesh>
      <mesh position={[0.44, 0.45, 0.1]}>
        <boxGeometry args={[0.84, 0.025, 0.55]} />
        <meshPhysicalMaterial color="#c2e6e9" transparent opacity={0.48} roughness={0.12} side={DoubleSide} />
      </mesh>
      {[-0.22, 0.22].map((x) => (
        <mesh key={x} position={[0.44 + x, 0.49, 0.1]} castShadow>
          <boxGeometry args={[0.11, 0.07, 0.08]} />
          <meshStandardMaterial color="#aab8bc" metalness={0.7} roughness={0.25} />
        </mesh>
      ))}
      <mesh position={[0.44, 0.28, 0.1]}>
        <cylinderGeometry args={[0.2, 0.2, 0.08, 24]} />
        <meshStandardMaterial color="#d5dde0" metalness={0.22} roughness={0.28} emissive="#a8e7ff" emissiveIntensity={0.22} />
      </mesh>
      <mesh position={[0.44, 0.17, 0.1]}>
        <cylinderGeometry args={[0.11, 0.11, 0.12, 20]} />
        <meshStandardMaterial color="#e9f4f4" emissive="#a8e7ff" emissiveIntensity={0.35} />
      </mesh>
      {[0.7, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.12, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.16, 0.035, 10, 24]} />
          <meshStandardMaterial color="#657a82" metalness={0.65} roughness={0.28} />
        </mesh>
      ))}
      {[0, 0.16, 0.32].map((x, index) => (
        <group key={x} position={[0.6 + x, 0.28, 0.1]} rotation={[0, 0, index * 0.08]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.055, 0.07, 0.32, 16]} />
            <meshStandardMaterial color="#536972" metalness={0.58} roughness={0.26} />
          </mesh>
          <mesh position={[0, -0.17, 0]}>
            <cylinderGeometry args={[0.04, 0.035, 0.07, 16]} />
            <meshStandardMaterial color="#b9e5e9" roughness={0.12} />
          </mesh>
        </group>
      ))}
      <Html position={[0.45, 1.32, 0.02]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-label">COMPOUND MICROSCOPE</span>
      </Html>
    </group>
  )
}

function Cell({ specimen, x, z, width, height, index, focus, onFeatureSelect }: {
  specimen: SpecimenId
  x: number
  z: number
  width: number
  height: number
  index: number
  focus: number
  onFeatureSelect: (feature: string) => void
}) {
  const opacity = 0.28 + focus / 140
  const tint = specimen === 'onion' ? '#bde7ce' : specimen === 'cheek' ? '#efbacb' : specimen === 'leaf' ? '#9fd09e' : '#93c8e0'
  if (specimen === 'leaf') {
    return (
      <group position={[x, 0, z]}>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * width * 0.23, 0.03, 0]}
            rotation={[0, 0, side * 0.25]}
            scale={[width * 0.3, 0.12, height * 0.44]}
            onClick={(event) => { event.stopPropagation(); onFeatureSelect('Guard cell') }}
          >
            <sphereGeometry args={[1, 20, 14]} />
            <meshPhysicalMaterial color={tint} transparent opacity={opacity} roughness={0.32} side={DoubleSide} />
          </mesh>
        ))}
        <mesh position={[0, 0.045, 0.02]} onClick={(event) => { event.stopPropagation(); onFeatureSelect('Stomatal pore') }}>
          <boxGeometry args={[width * 0.18, 0.04, height * 0.18]} />
          <meshStandardMaterial color="#274e36" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.1, 0.12]}>
          <sphereGeometry args={[0.045, 12, 8]} />
          <meshStandardMaterial color="#347a4b" />
        </mesh>
      </group>
    )
  }
  if (specimen === 'pond') {
    const elongated = index % 2 === 0
    return (
      <group position={[x, 0, z]} rotation={[0, index * 0.47, 0]}>
        <mesh
          scale={elongated ? [width * 0.42, 0.12, height * 0.18] : [width * 0.24, 0.14, height * 0.25]}
          onClick={(event) => { event.stopPropagation(); onFeatureSelect(elongated ? 'Illustrative microorganism' : 'Cell body') }}
        >
          <sphereGeometry args={[1, 18, 12]} />
          <meshPhysicalMaterial color={tint} transparent opacity={opacity} roughness={0.25} side={DoubleSide} />
        </mesh>
        <mesh position={[0.02, 0.16, 0.02]}>
          <sphereGeometry args={[0.045, 12, 8]} />
          <meshStandardMaterial color="#654e88" />
        </mesh>
      </group>
    )
  }
  if (specimen === 'cheek') {
    return (
      <group position={[x, 0, z]}>
        <mesh
          scale={[width * 0.43, 0.11, height * 0.36]}
          onClick={(event) => { event.stopPropagation(); onFeatureSelect('Cell membrane and cytoplasm') }}
        >
          <sphereGeometry args={[1, 20, 14]} />
          <meshPhysicalMaterial color="#efbacb" transparent opacity={opacity * 0.72} roughness={0.3} side={DoubleSide} />
        </mesh>
        <mesh
          position={[width * 0.08, 0.13, height * 0.04]}
          scale={[width * 0.11, 0.08, height * 0.14]}
          onClick={(event) => { event.stopPropagation(); onFeatureSelect('Nucleus') }}
        >
          <sphereGeometry args={[1, 16, 12]} />
          <meshStandardMaterial color="#85547a" roughness={0.3} />
        </mesh>
      </group>
    )
  }
  const cellColour = specimen === 'onion' ? '#b9dec5' : '#f1c2cf'
  return (
    <group position={[x, 0, z]}>
      <mesh
        scale={[width * 0.45, 0.12, height * 0.44]}
        onClick={(event) => { event.stopPropagation(); onFeatureSelect(specimen === 'onion' ? 'Cell wall' : 'Cell membrane') }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshPhysicalMaterial color={cellColour} transparent opacity={opacity * 0.7} roughness={0.35} side={DoubleSide} />
      </mesh>
      <mesh
        position={[width * 0.12, 0.13, height * 0.08]}
        scale={[width * 0.09, 0.08, height * 0.12]}
        onClick={(event) => { event.stopPropagation(); onFeatureSelect('Nucleus') }}
      >
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color={specimen === 'onion' ? '#7887b2' : '#85547a'} roughness={0.3} />
      </mesh>
      <mesh position={[-width * 0.12, 0.08, -height * 0.1]}>
        <sphereGeometry args={[0.035, 10, 8]} />
        <meshStandardMaterial color="#8bbba0" />
      </mesh>
    </group>
  )
}

function SpecimenField({ specimen, magnification, count, focus, onFeatureSelect }: {
  specimen: SpecimenId
  magnification: MicroscopeMagnification
  count: number
  focus: number
  onFeatureSelect: (feature: string) => void
}) {
  const columns = magnification === 400 ? 2 : magnification === 100 ? 3 : 4
  const rows = Math.ceil(count / columns)
  const width = 2.4 / columns
  const height = 1.35 / rows
  return (
    <group position={[1.45, -0.43, 0]}>
      <mesh position={[0, -0.035, 0]} receiveShadow>
        <boxGeometry args={[2.75, 0.07, 1.72]} />
        <meshStandardMaterial color="#9ba9ad" metalness={0.28} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.012, 0]}>
        <boxGeometry args={[2.55, 0.02, 1.52]} />
        <meshPhysicalMaterial color="#cae9e9" transparent opacity={0.3} roughness={0.12} side={DoubleSide} />
      </mesh>
      {Array.from({ length: count }, (_, index) => {
        const col = index % columns
        const row = Math.floor(index / columns)
        const x = (col - (Math.min(count, columns) - 1) / 2) * width
        const z = (row - (rows - 1) / 2) * height
        return <Cell key={index} specimen={specimen} x={x} z={z} width={width} height={height} index={index} focus={focus} onFeatureSelect={onFeatureSelect} />
      })}
      <mesh position={[-1.19, 0.045, 0.62]}>
        <boxGeometry args={[0.5, 0.02, 0.05]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <Html position={[0, 0.45, -0.92]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-label">{magnification}x SPECIMEN VIEW · SCHEMATIC MODEL</span>
      </Html>
      {focus < 35 && <Html position={[0, 0.35, 0.86]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
        <span className="lab-3d-label">ADJUST FINE FOCUS</span>
      </Html>}
    </group>
  )
}

function BiologyScene({ specimen, magnification, count, focus, onFeatureSelect, quality }: {
  specimen: SpecimenId
  magnification: MicroscopeMagnification
  count: number
  focus: number
  onFeatureSelect: (feature: string) => void
  quality: Quality
}) {
  return (
    <>
      <color attach="background" args={['#d5e0e2']} />
      <ambientLight intensity={0.58} />
      <hemisphereLight args={['#f1f8ff', '#58656c', 0.3]} />
      <directionalLight position={[4, 7, 5]} intensity={0.95} castShadow={quality !== 'low'} shadow-mapSize-width={quality === 'high' ? 1024 : 512} shadow-mapSize-height={quality === 'high' ? 1024 : 512} />
      <pointLight position={[-1, 2.3, 0.2]} intensity={0.35} color="#c2efff" />
      <Workbench />
      <Microscope />
      <SpecimenField specimen={specimen} magnification={magnification} count={count} focus={focus} onFeatureSelect={onFeatureSelect} />
      <OrbitControls target={[0, 0.05, 0]} enablePan enableZoom enableRotate minDistance={3.5} maxDistance={9} maxPolarAngle={Math.PI * 0.48} />
    </>
  )
}

export default function BiologyMicroscope3D({ specimen, magnification, count, focus, onFeatureSelect }: {
  specimen: SpecimenId
  magnification: MicroscopeMagnification
  count: number
  focus: number
  onFeatureSelect: (feature: string) => void
}) {
  const [available, setAvailable] = useState(true)
  const [quality, setQuality] = useState<Quality>('medium')
  useEffect(() => {
    try {
      const probe = document.createElement('canvas')
      setAvailable(Boolean(probe.getContext('webgl2') || probe.getContext('webgl')))
    } catch {
      setAvailable(false)
    }
  }, [])
  return (
    <div className="lab-biology-3d">
      <div className="lab-biology-3d-heading">
        <span>3D microscope bench · drag to orbit, scroll or pinch to zoom</span>
        <label>Graphics
          <select aria-label="Biology microscope graphics quality" value={quality} onChange={(event) => setQuality(event.target.value as Quality)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
      {available
        ? <Canvas
            shadows={quality === 'low' ? false : 'basic'}
            dpr={quality === 'low' ? 1 : quality === 'medium' ? 1.15 : 1.5}
            camera={{ position: [3.8, 3.1, 6.8], fov: 43 }}
            gl={{ antialias: quality !== 'low', powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }}
            style={{ width: '100%', height: 'clamp(280px, 42vw, 430px)', display: 'block' }}
          >
            <BiologyScene specimen={specimen} magnification={magnification} count={count} focus={focus} onFeatureSelect={onFeatureSelect} quality={quality} />
          </Canvas>
        : <div className="lab-3d-fallback" role="status">WebGL is unavailable. Use the specimen controls and labelled structure descriptions; no simulated image is presented as a live measurement.</div>}
    </div>
  )
}
