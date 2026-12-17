import { useMemo } from 'react';
import * as THREE from 'three';
import { LabelSprite, VolumetricBeam, WorldAtmosphere } from './WorldPrimitives.js';
import type { WorldDistrict, WorldProps } from './world-types.js';

const DISTRICT_ZONES: Array<{
  id: WorldDistrict;
  label: string;
  center: [number, number];
}> = [
  { id: 'academics', label: 'Academics & Research', center: [-7.6, -5.2] },
  { id: 'projects', label: 'Projects District', center: [0, -8.2] },
  { id: 'leadership', label: 'Leadership & Community', center: [7.6, -5.2] },
  { id: 'competitions', label: 'Competitions & Hackathons', center: [6.4, 4.4] },
  { id: 'certifications', label: 'Certifications & Crafts', center: [-6.4, 4.4] },
];

export default function WorldCampus({
  items,
  tier,
  reducedMotion,
  primaryColor,
  secondaryColor,
  selectedId,
  hoveredId,
  activeDistrict,
  onSelect,
  onHover,
  onFocusDistrict,
}: WorldProps) {
  const structures = useMemo(
    () =>
      items.filter(
        (it) => it.kind !== 'skill' && (activeDistrict === 'all' || it.district === activeDistrict),
      ),
    [items, activeDistrict],
  );

  const bridges = useMemo(
    () =>
      DISTRICT_ZONES.map((z) => {
        const len = Math.hypot(z.center[0], z.center[1]);
        const angle = Math.atan2(z.center[0], z.center[1]);
        return { id: z.id, center: [z.center[0] / 2, 0.08, z.center[1] / 2] as [number, number, number], len, angle };
      }),
    [],
  );

  return (
    <>
      <WorldAtmosphere
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        tier={tier}
        reducedMotion={reducedMotion}
      />
      <gridHelper args={[48, 28, '#27272A', '#121216']} position={[0, -0.04, 0]} />

      {/* Central Campus Nexus */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[2.4, 2.8, 0.2, 32]} />
        <meshStandardMaterial color="#181820" emissive={primaryColor} emissiveIntensity={0.32} metalness={0.8} roughness={0.22} />
      </mesh>
      <mesh position={[0, 1.3, 0]}>
        <octahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#FFFFFF" emissive={primaryColor} emissiveIntensity={0.85} metalness={0.75} roughness={0.18} />
      </mesh>

      {/* Illuminated Skybridges linking nexus to every district */}
      {bridges.map((b) => (
        <group key={b.id} position={b.center} rotation={[0, b.angle, 0]}>
          <mesh>
            <boxGeometry args={[0.62, 0.08, b.len]} />
            <meshStandardMaterial color="#1B1B22" emissive={secondaryColor} emissiveIntensity={0.26} metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.055, 0]}>
            <boxGeometry args={[0.08, 0.02, b.len]} />
            <meshBasicMaterial color={primaryColor} transparent opacity={0.65} />
          </mesh>
        </group>
      ))}

      {/* District Plazas */}
      {DISTRICT_ZONES.map((zone) => {
        const count = items.filter((i) => i.district === zone.id && i.kind !== 'skill').length;
        const isCurrent = activeDistrict === zone.id;
        return (
          <group key={zone.id} position={[zone.center[0], 0, zone.center[1]]}>
            <mesh
              position={[0, 0.08, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onFocusDistrict?.(isCurrent ? 'all' : zone.id);
              }}
            >
              <cylinderGeometry args={[3.5, 3.8, 0.16, 32]} />
              <meshStandardMaterial
                color="#14141A"
                emissive={isCurrent ? primaryColor : secondaryColor}
                emissiveIntensity={isCurrent ? 0.55 : 0.22}
                metalness={0.72}
                roughness={0.25}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.18, 0]}>
              <ringGeometry args={[3.32, 3.52, 40]} />
              <meshBasicMaterial
                color={isCurrent ? '#FFFFFF' : primaryColor}
                side={THREE.DoubleSide}
                transparent
                opacity={isCurrent ? 0.95 : 0.45}
              />
            </mesh>
            {/* Architectural Plaza Monument Pylon so even zero-item districts look intentional */}
            <mesh position={[0, 0.65, 0]}>
              <cylinderGeometry args={[0.14, 0.28, 1.1, 8]} />
              <meshStandardMaterial color="#1D1D24" emissive={secondaryColor} emissiveIntensity={count > 0 ? 0.25 : 0.55} />
            </mesh>
            <VolumetricBeam position={[0, 3.2, 0]} color={isCurrent ? primaryColor : secondaryColor} height={6.4} radius={2.4} opacity={count > 0 ? 0.055 : 0.025} />
            <LabelSprite
              text={`${zone.label} (${count})`}
              position={[0, 3.45, 0]}
              accentColor={primaryColor}
              highlighted={isCurrent}
              scale={0.84}
            />
          </group>
        );
      })}

      {/* Procedural District Setback Towers scaled by Item Weight & Trust */}
      {structures.map((item) => {
        const focused = selectedId === item.id || hoveredId === item.id;
        const bHeight = Math.min(4.2, 1.2 + item.evidenceWeight * 0.78);
        const footprint = item.trustLevel >= 2 ? 1.02 : 0.8;

        return (
          <group key={item.id} position={[item.position[0], 0.16, item.position[2]]}>
            <mesh
              position={[0, bHeight / 2, 0]}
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
              <boxGeometry args={[footprint, bHeight, footprint]} />
              <meshStandardMaterial
                color={focused ? '#FFFFFF' : '#1E1E26'}
                emissive={focused ? primaryColor : item.color}
                emissiveIntensity={focused ? 1.05 : item.trustLevel >= 2 ? 0.55 : 0.32}
                metalness={0.78}
                roughness={0.22}
              />
            </mesh>
            {/* Upper setback crown + glowing roof trim */}
            <mesh position={[0, bHeight + 0.18, 0]}>
              <boxGeometry args={[footprint * 0.68, 0.34, footprint * 0.68]} />
              <meshStandardMaterial color="#14141A" emissive={primaryColor} emissiveIntensity={0.45} metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0, bHeight + 0.04, 0]}>
              <boxGeometry args={[footprint * 1.06, 0.07, footprint * 1.06]} />
              <meshBasicMaterial color={focused ? '#FFFFFF' : primaryColor} />
            </mesh>
            {focused && (
              <LabelSprite
                text={item.title}
                position={[0, bHeight + 0.85, 0]}
                accentColor={primaryColor}
                highlighted
                scale={1.02}
              />
            )}
          </group>
        );
      })}
    </>
  );
}
