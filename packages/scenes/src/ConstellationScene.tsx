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
import { computeConstellationLayout, getStarfieldCount } from './layout.js';

interface ConstellationSceneProps {
  data: SceneData;
  tier: QualityTier;
  reducedMotion: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onDowngradeTier: () => void;
}

function CameraRig({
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
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 11;
    controls.autoRotate = cameraMode === 'guided' && !reducedMotion;
    controls.autoRotateSpeed = 0.45;
    return () => {
      controls.dispose();
    };
  }, [camera, gl.domElement, cameraMode, reducedMotion]);

  return null;
}

function InstancedStarfield({
  count,
  accentColor,
  reducedMotion,
}: {
  count: number;
  accentColor: string;
  reducedMotion: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < count; i += 1) {
      // Deterministic golden-ratio sphere distribution
      const t = (i + 0.5) / count;
      const phi = Math.acos(1 - 2 * t);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const radius = 5.2 + (i % 7) * 0.85;
      dummy.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi) * 0.75,
        radius * Math.sin(phi) * Math.sin(theta),
      );
      const s = 0.015 + (i % 4) * 0.006;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count, dummy]);

  useFrame((_, delta) => {
    if (reducedMotion || document.hidden || !meshRef.current) return;
    meshRef.current.rotation.y += delta * 0.015;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <tetrahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={accentColor} transparent opacity={0.42} />
    </instancedMesh>
  );
}

export function ConstellationScene({
  data,
  tier,
  reducedMotion,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onDowngradeTier,
}: ConstellationSceneProps) {
  const palette = PALETTE_COLORS[data.palette] ?? PALETTE_COLORS['signal-lime'];
  const layout = useMemo(() => computeConstellationLayout(data), [data]);
  const starCount = getStarfieldCount(tier);
  const groupRef = useRef<THREE.Group>(null);

  // FPS watchdog: auto-downgrade tier if rolling FPS < 40 for 2 seconds
  const lowFpsAccumRef = useRef(0);
  useFrame((_, delta) => {
    if (reducedMotion || document.hidden) return;

    if (data.motionIntensity !== 'subtle' && groupRef.current) {
      const speed = data.motionIntensity === 'cinematic' ? 0.09 : 0.04;
      groupRef.current.rotation.y += delta * speed;
    }

    if (tier !== 'low' && delta > 0) {
      const fps = 1 / delta;
      if (fps < SCENE_BUDGETS.minFpsBeforeDowngrade) {
        lowFpsAccumRef.current += delta;
        if (lowFpsAccumRef.current >= 2.0) {
          lowFpsAccumRef.current = 0;
          onDowngradeTier();
        }
      } else {
        lowFpsAccumRef.current = Math.max(0, lowFpsAccumRef.current - delta * 0.5);
      }
    }
  });

  const activeId = hoveredId ?? selectedId;

  const lineGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(layout.edges.length * 6);
    layout.edges.forEach((edge, idx) => {
      positions[idx * 6] = edge.from[0];
      positions[idx * 6 + 1] = edge.from[1];
      positions[idx * 6 + 2] = edge.from[2];
      positions[idx * 6 + 3] = edge.to[0];
      positions[idx * 6 + 4] = edge.to[1];
      positions[idx * 6 + 5] = edge.to[2];
    });
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geom;
  }, [layout.edges]);

  const highlightedEdgeGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const matching = activeId
      ? layout.edges.filter((e) => e.skillId === activeId || e.projectId === activeId)
      : [];
    const positions = new Float32Array(matching.length * 6);
    matching.forEach((edge, idx) => {
      positions[idx * 6] = edge.from[0];
      positions[idx * 6 + 1] = edge.from[1];
      positions[idx * 6 + 2] = edge.from[2];
      positions[idx * 6 + 3] = edge.to[0];
      positions[idx * 6 + 4] = edge.to[1];
      positions[idx * 6 + 5] = edge.to[2];
    });
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geom;
  }, [layout.edges, activeId]);

  useEffect(() => {
    return () => {
      lineGeometry.dispose();
    };
  }, [lineGeometry]);

  useEffect(() => {
    return () => {
      highlightedEdgeGeometry.dispose();
    };
  }, [highlightedEdgeGeometry]);

  const isLinkedToActive = (id: string, linkedIds: string[]) =>
    activeId === id || (activeId ? linkedIds.includes(activeId) : false);

  return (
    <>
      <color attach="background" args={[palette.bg]} />
      <fog attach="fog" args={[palette.bg, 7.5, 16]} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#B8CCFF', '#121826', 1.35]} />
      <directionalLight position={[6, 8, 6]} intensity={2.2} color="#FFFFFF" />
      <pointLight position={[5, 6, 5]} intensity={2.5} color={palette.accent} />
      <pointLight position={[-5, -4, -4]} intensity={1.7} color={palette.secondary} />

      <CameraRig cameraMode={data.cameraMode} reducedMotion={reducedMotion} />
      <InstancedStarfield
        count={starCount}
        accentColor={palette.secondary}
        reducedMotion={reducedMotion}
      />

      <group ref={groupRef}>
        {/* Equatorial & meridian orbital guide rings + central origin core */}
        <mesh rotation={[Math.PI / 2.25, 0.12, 0]}>
          <torusGeometry args={[2.58, 0.011, 8, 96]} />
          <meshBasicMaterial color={palette.secondary} transparent opacity={0.3} />
        </mesh>
        <mesh rotation={[-Math.PI / 3.1, 0.45, 0.3]}>
          <torusGeometry args={[2.3, 0.008, 8, 96]} />
          <meshBasicMaterial color={palette.accent} transparent opacity={0.2} />
        </mesh>
        <mesh>
          <octahedronGeometry args={[0.18, 0]} />
          <meshStandardMaterial
            color={palette.obsidian}
            emissive={palette.accent}
            emissiveIntensity={0.6}
            roughness={0.25}
            metalness={0.5}
          />
        </mesh>

        {/* Base connection filaments */}
        {layout.edges.length > 0 && (
          <lineSegments geometry={lineGeometry}>
            <lineBasicMaterial color={palette.secondary} transparent opacity={0.46} />
          </lineSegments>
        )}

        {/* Active highlighted filaments */}
        {activeId && (
          <lineSegments geometry={highlightedEdgeGeometry}>
            <lineBasicMaterial color={palette.accent} transparent opacity={0.9} />
          </lineSegments>
        )}

        {/* Skill stars sized by evidence count */}
        {layout.skills.map((skill) => {
          const lit = isLinkedToActive(skill.id, skill.linkedProjectIds);
          return (
            <mesh
              key={skill.id}
              position={skill.position}
              scale={lit ? 1.32 : 1}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(skill.id);
              }}
              onPointerOut={() => onHover(null)}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selectedId === skill.id ? null : skill.id);
              }}
            >
              <icosahedronGeometry args={[skill.radius, 1]} />
              <meshStandardMaterial
                color={lit ? palette.accent : palette.secondary}
                emissive={lit ? palette.accent : palette.secondary}
                emissiveIntensity={lit ? 0.95 : 0.35}
                roughness={0.25}
                metalness={0.6}
              />
            </mesh>
          );
        })}

        {/* Matte obsidian project polyhedra with luminous wireframe bezels */}
        {layout.projects.map((proj) => {
          const lit = isLinkedToActive(proj.id, proj.linkedSkillIds);
          return (
            <group
              key={proj.id}
              position={proj.position}
              scale={lit ? proj.scale * 1.25 : proj.scale}
              rotation={[0.4, 0.7, 0.2]}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(proj.id);
              }}
              onPointerOut={() => onHover(null)}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selectedId === proj.id ? null : proj.id);
              }}
            >
              <mesh>
                <octahedronGeometry args={[1, 0]} />
                <meshStandardMaterial
                  color={palette.obsidian}
                  emissive={lit ? palette.accent : '#1B2845'}
                  emissiveIntensity={lit ? 0.72 : 0.52}
                  roughness={0.35}
                  metalness={0.34}
                />
              </mesh>
              <mesh>
                <sphereGeometry args={[0.24, 8, 8]} />
                <meshBasicMaterial
                  color={lit ? palette.accent : palette.secondary}
                  transparent
                  opacity={lit ? 0.9 : 0.5}
                />
              </mesh>
              <mesh scale={1.04}>
                <octahedronGeometry args={[1, 0]} />
                <meshBasicMaterial
                  wireframe
                  color={lit ? palette.accent : palette.secondary}
                  transparent
                  opacity={lit ? 0.95 : 0.62}
                />
              </mesh>
            </group>
          );
        })}
      </group>
    </>
  );
}
