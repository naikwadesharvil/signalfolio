import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LabelSprite, VolumetricBeam, WorldAtmosphere } from './WorldPrimitives.js';
import type { WorldProps } from './world-types.js';

function SkillEdgeCurves({
  positionsById,
  edges,
  accentColor,
  highlightedId,
}: {
  positionsById: Map<string, [number, number, number]>;
  edges: WorldProps['edges'];
  accentColor: string;
  highlightedId: string | null;
}) {
  const lineObjects = useMemo(() => {
    const out: Array<{ lineObj: THREE.Line; geom: THREE.BufferGeometry; mat: THREE.LineBasicMaterial; key: string }> = [];
    edges.slice(0, 65).forEach((edge, idx) => {
      const a = positionsById.get(edge.fromId);
      const b = positionsById.get(edge.toId);
      if (!a || !b) return;
      const start = new THREE.Vector3(...a);
      const end = new THREE.Vector3(...b);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y += start.distanceTo(end) * 0.24;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const pts = curve.getPoints(18);
      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      const active = Boolean(highlightedId && (edge.fromId === highlightedId || edge.toId === highlightedId));
      const mat = new THREE.LineBasicMaterial({
        color: active ? accentColor : idx % 3 === 0 ? '#D4D4D8' : '#71717A',
        transparent: true,
        opacity: active ? 0.96 : highlightedId ? 0.16 : 0.42,
      });
      out.push({
        lineObj: new THREE.Line(geom, mat),
        geom,
        mat,
        key: `${edge.fromId}-${edge.toId}-${idx}`,
      });
    });
    return out;
  }, [positionsById, edges, highlightedId, accentColor]);

  useEffect(() => {
    return () => {
      lineObjects.forEach((l) => {
        l.geom.dispose();
        l.mat.dispose();
      });
    };
  }, [lineObjects]);

  return (
    <group>
      {lineObjects.map(({ lineObj, key }) => (
        <primitive key={key} object={lineObj} />
      ))}
    </group>
  );
}

export default function WorldGalaxy({
  items,
  edges,
  tier,
  reducedMotion,
  primaryColor,
  secondaryColor,
  selectedId,
  hoveredId,
  activeDistrict,
  onSelect,
  onHover,
}: WorldProps) {
  const activeId = hoveredId ?? selectedId;
  const rotRef = useRef<THREE.Group>(null);

  const visibleItems = useMemo(
    () => items.filter((it) => activeDistrict === 'all' || it.district === activeDistrict),
    [items, activeDistrict],
  );

  const posMap = useMemo(() => {
    const m = new Map<string, [number, number, number]>();
    visibleItems.forEach((i) => m.set(i.id, i.position));
    return m;
  }, [visibleItems]);

  useFrame((_, delta) => {
    if (reducedMotion || document.hidden || !rotRef.current || activeId) return;
    rotRef.current.rotation.y += delta * 0.035;
  });

  return (
    <>
      <WorldAtmosphere
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        tier={tier}
        reducedMotion={reducedMotion}
      />
      <VolumetricBeam position={[0, 3.6, 0]} color={primaryColor} height={11} radius={3.8} opacity={tier === 'low' ? 0.04 : 0.08} />
      <gridHelper args={[32, 16, '#27272A', '#131318']} position={[0, -2.4, 0]} />

      <group ref={rotRef}>
        {/* Orbital Cluster Rings */}
        {[3.2, 6.2, 9.2].map((r, i) => (
          <mesh key={r} rotation={[Math.PI / 2 + (i - 1) * 0.1, 0, i * 0.35]}>
            <torusGeometry args={[r, 0.025, 10, tier === 'low' ? 48 : 96]} />
            <meshBasicMaterial color={i === 0 ? primaryColor : i === 1 ? secondaryColor : '#E4E4E7'} transparent opacity={0.28} />
          </mesh>
        ))}

        {/* Central Astrolabe Core */}
        <mesh position={[0, 0, 0]}>
          <icosahedronGeometry args={[0.64, 1]} />
          <meshStandardMaterial
            color="#F4F4F5"
            emissive={primaryColor}
            emissiveIntensity={0.62}
            metalness={0.85}
            roughness={0.18}
          />
        </mesh>
        <mesh rotation={[0.5, 0.8, 0]}>
          <torusGeometry args={[1.05, 0.03, 10, 48]} />
          <meshBasicMaterial color={secondaryColor} transparent opacity={0.75} />
        </mesh>
        <mesh rotation={[-0.6, 0.2, 0.5]}>
          <torusGeometry args={[1.32, 0.02, 8, 48]} />
          <meshBasicMaterial color="#F4F4F5" transparent opacity={0.4} />
        </mesh>

        <SkillEdgeCurves
          positionsById={posMap}
          edges={edges}
          accentColor={primaryColor}
          highlightedId={activeId}
        />

        {visibleItems.map((item) => {
          const isSelected = selectedId === item.id;
          const isHovered = hoveredId === item.id;
          const focused = isSelected || isHovered;
          const radius =
            item.kind === 'skill'
              ? 0.24 * item.scale
              : Math.min(0.65, 0.28 + item.evidenceWeight * 0.14);

          return (
            <group key={item.id} position={item.position}>
              <mesh
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(item.id);
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onHover(item.id);
                }}
                onPointerOut={() => onHover(null)}
              >
                {item.kind === 'project' ? (
                  <octahedronGeometry args={[radius * 1.15, 0]} />
                ) : item.kind === 'activity' ? (
                  <dodecahedronGeometry args={[radius, 0]} />
                ) : (
                  <sphereGeometry args={[radius, tier === 'low' ? 12 : 22, tier === 'low' ? 12 : 22]} />
                )}
                <meshStandardMaterial
                  color={focused ? '#FFFFFF' : item.kind === 'project' ? '#E4E4E7' : '#27272E'}
                  emissive={focused ? primaryColor : item.color}
                  emissiveIntensity={focused ? 1.15 : item.trustLevel >= 2 ? 0.72 : 0.42}
                  metalness={0.74}
                  roughness={0.2}
                />
              </mesh>
              {item.kind === 'project' && (
                <mesh>
                  <octahedronGeometry args={[radius * 1.42, 0]} />
                  <meshBasicMaterial color={focused ? '#FFFFFF' : primaryColor} wireframe transparent opacity={0.38} />
                </mesh>
              )}

              {(focused || item.trustLevel >= 2 || item.kind === 'project') && (
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[radius * 1.38, radius * 1.54, 28]} />
                  <meshBasicMaterial
                    color={focused ? '#FFFFFF' : primaryColor}
                    side={THREE.DoubleSide}
                    transparent
                    opacity={focused ? 0.95 : 0.45}
                  />
                </mesh>
              )}

              {(focused || item.kind === 'project' || item.kind === 'skill') && (
                <LabelSprite
                  text={item.title}
                  position={[0, radius + 0.55, 0]}
                  accentColor={primaryColor}
                  highlighted={focused}
                  scale={focused ? 1.08 : 0.78}
                />
              )}
            </group>
          );
        })}
      </group>
    </>
  );
}
