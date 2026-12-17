import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LabelSprite, VolumetricBeam, WorldAtmosphere } from './WorldPrimitives.js';
import type { WorldKey, WorldProps } from './world-types.js';

const PORTALS: Array<{
  world: Exclude<WorldKey, 'none' | 'hub'>;
  label: string;
  position: [number, number, number];
  rotY: number;
}> = [
  { world: 'galaxy', label: 'Skill Galaxy →', position: [0, 2.1, -7.2], rotY: 0 },
  { world: 'journey', label: 'Career Journey →', position: [7.2, 2.1, 0], rotY: -Math.PI / 2 },
  { world: 'hall', label: 'Achievement Hall →', position: [0, 2.1, 7.2], rotY: Math.PI },
  { world: 'campus', label: 'Campus Districts →', position: [-7.2, 2.1, 0], rotY: Math.PI / 2 },
];

export default function WorldHub({
  items,
  tier,
  reducedMotion,
  primaryColor,
  secondaryColor,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onSwitchWorld,
}: WorldProps) {
  const orbitRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (reducedMotion || document.hidden || !orbitRef.current) return;
    orbitRef.current.rotation.y += delta * 0.08;
  });

  return (
    <>
      <WorldAtmosphere
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        tier={tier}
        reducedMotion={reducedMotion}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[13, 48]} />
        <meshStandardMaterial color="#101016" metalness={0.82} roughness={0.22} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[1.6, 1.75, 48]} />
        <meshBasicMaterial color={primaryColor} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
      <gridHelper args={[28, 18, '#2E2E36', '#15151A']} position={[0, 0, 0]} />

      {/* Central Hub Astrolabe Spire */}
      <mesh position={[0, 1.35, 0]}>
        <octahedronGeometry args={[0.62, 0]} />
        <meshStandardMaterial color="#FFFFFF" emissive={primaryColor} emissiveIntensity={0.85} metalness={0.85} roughness={0.18} />
      </mesh>

      {/* Four Monumental Obsidian Portal Gates + Causeways */}
      {PORTALS.map((p) => (
        <group
          key={p.world}
          position={p.position}
          rotation={[0, p.rotY, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSwitchWorld?.(p.world);
          }}
        >
          {/* Causeway Approach Deck */}
          <mesh position={[0, -2.04, 2.4]}>
            <boxGeometry args={[1.8, 0.12, 4.4]} />
            <meshStandardMaterial color="#16161D" emissive={secondaryColor} emissiveIntensity={0.22} metalness={0.75} roughness={0.25} />
          </mesh>
          {/* Left & Right Obsidian Portal Monoliths */}
          <mesh position={[-1.75, -0.35, 0]}>
            <boxGeometry args={[0.45, 3.6, 0.65]} />
            <meshStandardMaterial color="#181820" metalness={0.78} roughness={0.24} />
          </mesh>
          <mesh position={[1.75, -0.35, 0]}>
            <boxGeometry args={[0.45, 3.6, 0.65]} />
            <meshStandardMaterial color="#181820" metalness={0.78} roughness={0.24} />
          </mesh>
          {/* Arch Ring + Lintel */}
          <mesh>
            <torusGeometry args={[1.65, 0.14, 14, 48]} />
            <meshStandardMaterial
              color="#E4E4E7"
              emissive={primaryColor}
              emissiveIntensity={0.88}
              metalness={0.75}
              roughness={0.18}
            />
          </mesh>
          <mesh>
            <circleGeometry args={[1.48, 36]} />
            <meshBasicMaterial color={secondaryColor} transparent opacity={0.24} side={THREE.DoubleSide} />
          </mesh>
          <mesh>
            <ringGeometry args={[1.18, 1.24, 36]} />
            <meshBasicMaterial color="#FFFFFF" transparent opacity={0.45} side={THREE.DoubleSide} />
          </mesh>
          <VolumetricBeam position={[0, 1.5, 0]} color={primaryColor} height={4.4} radius={1.6} opacity={tier === 'low' ? 0.04 : 0.08} />
          <LabelSprite
            text={p.label}
            position={[0, 2.05, 0]}
            accentColor={primaryColor}
            highlighted
            scale={0.86}
          />
        </group>
      ))}

      {/* Orbiting Featured Profile Artifacts */}
      <group ref={orbitRef}>
        {items.slice(0, 12).map((item, idx) => {
          const focused = selectedId === item.id || hoveredId === item.id;
          const a = (idx / Math.max(1, Math.min(12, items.length))) * Math.PI * 2;
          const r = 3.3;
          return (
            <group key={item.id} position={[Math.cos(a) * r, 1.2 + (idx % 3) * 0.4, Math.sin(a) * r]}>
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
                <dodecahedronGeometry args={[0.26, 0]} />
                <meshStandardMaterial
                  color={focused ? '#FFFFFF' : '#18181D'}
                  emissive={focused ? '#FFFFFF' : primaryColor}
                  emissiveIntensity={focused ? 1.1 : 0.45}
                />
              </mesh>
              {focused && (
                <LabelSprite text={item.title} position={[0, 0.6, 0]} accentColor={primaryColor} highlighted />
              )}
            </group>
          );
        })}
      </group>
    </>
  );
}
