import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  PALETTE_COLORS,
  SCENE_BUDGETS,
  type QualityTier,
  type SceneCameraMode,
  type SceneData,
} from './types.js';
import { computeGalleryLayout, getStarfieldCount } from './layout.js';

interface GallerySceneProps {
  data: SceneData;
  tier: QualityTier;
  reducedMotion: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onDowngradeTier: () => void;
}

function GalleryCamera({
  cameraMode,
  reducedMotion,
}: {
  cameraMode: SceneCameraMode;
  reducedMotion: boolean;
}) {
  const { camera, gl } = useThree();
  useEffect(() => {
    if (cameraMode === 'fixed') return;
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.0;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.autoRotate = cameraMode === 'guided' && !reducedMotion;
    controls.autoRotateSpeed = 0.3;
    return () => controls.dispose();
  }, [camera, gl.domElement, cameraMode, reducedMotion]);
  return null;
}

export function GalleryScene({
  data,
  tier,
  reducedMotion,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onDowngradeTier,
}: GallerySceneProps) {
  const palette = PALETTE_COLORS[data.palette] ?? PALETTE_COLORS['signal-lime'];
  const layout = useMemo(() => computeGalleryLayout(data), [data]);
  const starCount = getStarfieldCount(tier);
  const lowFpsRef = useRef(0);

  const starRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const mesh = starRef.current;
    if (!mesh) return;
    for (let i = 0; i < starCount; i += 1) {
      dummy.position.set(
        ((i % 17) - 8) * 0.9,
        1.5 + ((i % 9) * 0.4),
        (Math.floor(i / 17) % 14) - 7,
      );
      dummy.scale.setScalar(0.012);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [starCount, dummy]);

  useFrame((_, delta) => {
    if (reducedMotion || document.hidden) return;
    if (tier !== 'low' && delta > 0) {
      if (1 / delta < SCENE_BUDGETS.minFpsBeforeDowngrade) {
        lowFpsRef.current += delta;
        if (lowFpsRef.current >= 2) {
          lowFpsRef.current = 0;
          onDowngradeTier();
        }
      } else {
        lowFpsRef.current = Math.max(0, lowFpsRef.current - delta * 0.5);
      }
    }
  });

  const activeId = hoveredId ?? selectedId;

  return (
    <>
      <color attach="background" args={[palette.bg]} />
      <fog attach="fog" args={[palette.bg, 8.5, 17.5]} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#B8CCFF', '#121826', 1.4]} />
      <directionalLight position={[0, 8, 5]} intensity={2.3} color="#FFFFFF" />
      <pointLight position={[0, 5, 4]} intensity={2.5} color={palette.accent} />
      <pointLight position={[0, 3, -5]} intensity={1.7} color={palette.secondary} />

      <GalleryCamera cameraMode={data.cameraMode} reducedMotion={reducedMotion} />

      <instancedMesh ref={starRef} args={[undefined, undefined, starCount]}>
        <tetrahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={palette.secondary} transparent opacity={0.38} />
      </instancedMesh>

      {/* Architectural Obsidian Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.95, -0.8]}>
        <planeGeometry args={[14, 14]} />
        <meshStandardMaterial color="#0D111A" roughness={0.65} metalness={0.25} />
      </mesh>
      <gridHelper args={[14, 18, palette.secondary, '#212C42']} position={[0, -0.94, -0.8]} />

      {/* Framed Project Monolith Rooms */}
      {layout.frames.map((frame) => {
        const lit = activeId === frame.id;
        return (
          <group
            key={frame.id}
            position={frame.position}
            rotation={[0, frame.rotationY, 0]}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHover(frame.id);
            }}
            onPointerOut={() => onHover(null)}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(selectedId === frame.id ? null : frame.id);
            }}
          >
            {/* Outer matte obsidian frame */}
            <mesh scale={lit ? 1.07 : 1}>
              <boxGeometry args={[frame.width, frame.height, 0.14]} />
              <meshStandardMaterial
                color={palette.obsidian}
                emissive={lit ? palette.accent : '#131C2E'}
                emissiveIntensity={lit ? 0.35 : 0.45}
                roughness={0.38}
                metalness={0.28}
              />
            </mesh>
            {/* Luminous recessed display glass panel + subtle architectural mullions */}
            <mesh position={[0, 0.04, 0.08]} scale={lit ? 1.07 : 1}>
              <boxGeometry args={[frame.width * 0.82, frame.height * 0.76, 0.02]} />
              <meshStandardMaterial
                color="#24324E"
                emissive={lit ? palette.accent : palette.secondary}
                emissiveIntensity={lit ? 0.45 : 0.24}
                roughness={0.24}
                metalness={0.26}
              />
            </mesh>
            <mesh position={[0, frame.height * 0.22, 0.1]} scale={lit ? 1.07 : 1}>
              <boxGeometry args={[frame.width * 0.68, 0.016, 0.015]} />
              <meshBasicMaterial color={lit ? palette.accent : palette.secondary} transparent opacity={lit ? 0.9 : 0.55} />
            </mesh>
            <mesh position={[0, -frame.height * 0.18, 0.1]} scale={lit ? 1.07 : 1}>
              <boxGeometry args={[frame.width * 0.52, 0.014, 0.015]} />
              <meshBasicMaterial color={palette.secondary} transparent opacity={lit ? 0.75 : 0.4} />
            </mesh>
            {/* Crisp edge frame highlight */}
            <mesh scale={lit ? 1.08 : 1.01}>
              <boxGeometry args={[frame.width, frame.height, 0.15]} />
              <meshBasicMaterial
                wireframe
                color={lit ? palette.accent : palette.secondary}
                transparent
                opacity={lit ? 0.92 : 0.55}
              />
            </mesh>
            {/* Signal accent light bar at top, base plinth & subtle reflection strip */}
            <mesh position={[0, frame.height / 2 + 0.05, 0.04]}>
              <boxGeometry args={[frame.width * 0.48, 0.03, 0.05]} />
              <meshStandardMaterial
                color={palette.accent}
                emissive={palette.accent}
                emissiveIntensity={lit ? 1.4 : 0.75}
              />
            </mesh>
            <mesh position={[0, -frame.height / 2 - 0.08, 0.05]}>
              <boxGeometry args={[frame.width * 0.78, 0.06, 0.14]} />
              <meshStandardMaterial
                color={lit ? palette.accent : palette.secondary}
                emissive={lit ? palette.accent : palette.secondary}
                emissiveIntensity={lit ? 1.3 : 0.65}
              />
            </mesh>
            <mesh position={[0, -frame.height / 2 - 0.115, 0.34]}>
              <boxGeometry args={[frame.width * 0.9, 0.01, 0.32]} />
              <meshBasicMaterial color={lit ? palette.accent : palette.secondary} transparent opacity={lit ? 0.25 : 0.12} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}
