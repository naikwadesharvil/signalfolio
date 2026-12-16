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
import { computePathLayout, getStarfieldCount } from './layout.js';

interface PathSceneProps {
  data: SceneData;
  tier: QualityTier;
  reducedMotion: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onDowngradeTier: () => void;
}

function PathCamera({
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
    controls.minDistance = 3.2;
    controls.maxDistance = 12;
    controls.autoRotate = cameraMode === 'guided' && !reducedMotion;
    controls.autoRotateSpeed = 0.35;
    return () => controls.dispose();
  }, [camera, gl.domElement, cameraMode, reducedMotion]);
  return null;
}

export function PathScene({
  data,
  tier,
  reducedMotion,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onDowngradeTier,
}: PathSceneProps) {
  const palette = PALETTE_COLORS[data.palette] ?? PALETTE_COLORS['signal-lime'];
  const layout = useMemo(() => computePathLayout(data), [data]);
  const starCount = getStarfieldCount(tier);
  const groupRef = useRef<THREE.Group>(null);
  const lowFpsRef = useRef(0);

  const tubeGeometry = useMemo(() => {
    const vectors = layout.waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(vectors);
    return new THREE.TubeGeometry(curve, 48, 0.056, 8, false);
  }, [layout.waypoints]);

  useEffect(() => {
    return () => tubeGeometry.dispose();
  }, [tubeGeometry]);

  const starRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const mesh = starRef.current;
    if (!mesh) return;
    for (let i = 0; i < starCount; i += 1) {
      const t = (i + 0.5) / starCount;
      dummy.position.set(
        (t - 0.5) * 14,
        Math.sin(i * 2.1) * 3.5,
        Math.cos(i * 1.3) * 5 - 1.5,
      );
      dummy.scale.setScalar(0.014 + (i % 3) * 0.005);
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
      <fog attach="fog" args={[palette.bg, 8.0, 17]} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#B8CCFF', '#141B29', 1.4]} />
      <directionalLight position={[5, 9, 6]} intensity={2.2} color="#FFFFFF" />
      <pointLight position={[4, 6, 5]} intensity={2.5} color={palette.accent} />
      <pointLight position={[-4, -3, -4]} intensity={1.7} color={palette.secondary} />

      <PathCamera cameraMode={data.cameraMode} reducedMotion={reducedMotion} />

      <instancedMesh ref={starRef} args={[undefined, undefined, starCount]}>
        <tetrahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={palette.secondary} transparent opacity={0.44} />
      </instancedMesh>

      <gridHelper args={[12, 16, palette.secondary, '#212B40']} position={[0, -0.75, 0]} />

      <group ref={groupRef}>
        <mesh geometry={tubeGeometry}>
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={0.82}
            roughness={0.25}
            metalness={0.42}
          />
        </mesh>

        {layout.landmarks.map((lm) => {
          const lit = activeId === lm.id;
          const color = lm.kind === 'role' ? palette.accent : palette.secondary;
          return (
            <group
              key={lm.id}
              position={lm.position}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(lm.id);
              }}
              onPointerOut={() => onHover(null)}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selectedId === lm.id ? null : lm.id);
              }}
            >
              <mesh position={[0, lm.height / 2, 0]} scale={lit ? 1.18 : 1}>
                <cylinderGeometry args={[0.15, 0.22, lm.height, 8]} />
                <meshStandardMaterial
                  color={palette.obsidian}
                  emissive={lit ? color : '#141D30'}
                  emissiveIntensity={lit ? 0.55 : 0.45}
                  roughness={0.38}
                  metalness={0.28}
                />
              </mesh>
              <mesh position={[0, lm.height / 2, 0]} scale={lit ? 1.2 : 1.02}>
                <cylinderGeometry args={[0.15, 0.22, lm.height, 8]} />
                <meshBasicMaterial wireframe color={color} transparent opacity={lit ? 0.85 : 0.48} />
              </mesh>
              <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.32, 20]} />
                <meshBasicMaterial color={color} transparent opacity={lit ? 0.36 : 0.16} />
              </mesh>
              <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.25, 0.015, 8, 24]} />
                <meshBasicMaterial color={color} transparent opacity={lit ? 0.95 : 0.55} />
              </mesh>
              <mesh position={[0, lm.height + 0.22, 0]} scale={lit ? 1.35 : 1}>
                <octahedronGeometry args={[0.14, 0]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={lit ? 1.1 : 0.5}
                />
              </mesh>
            </group>
          );
        })}
      </group>
    </>
  );
}
