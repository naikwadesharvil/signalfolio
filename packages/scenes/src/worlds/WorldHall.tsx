import { useMemo } from 'react';
import * as THREE from 'three';
import { LabelSprite, VolumetricBeam, WorldAtmosphere } from './WorldPrimitives.js';
import type { WorldNodeItem, WorldProps } from './world-types.js';

function HallExhibitMesh({
  item,
  focused,
  primaryColor,
  onSelect,
  onHover,
}: {
  item: WorldNodeItem;
  focused: boolean;
  primaryColor: string;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
}) {
  const isAwardOrScholarship =
    item.kind === 'award' || item.activityType === 'scholarship_award';
  const isBannerRole =
    item.activityType === 'club_leadership' ||
    item.activityType === 'volunteering' ||
    item.activityType === 'mentoring' ||
    item.activityType === 'talk_event' ||
    item.activityType === 'sports_arts' ||
    item.kind === 'experience' ||
    item.kind === 'education';
  const isShelfCert =
    item.activityType === 'certification' ||
    item.activityType === 'workshop' ||
    item.activityType === 'research';

  if (isAwardOrScholarship) {
    // Obsidian pedestal + faceted crystal prism
    return (
      <group>
        <mesh
          position={[0, -0.55, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHover(true);
          }}
          onPointerOut={() => onHover(false)}
        >
          <cylinderGeometry args={[0.52, 0.64, 1.35, 8]} />
          <meshStandardMaterial color="#121216" metalness={0.7} roughness={0.28} />
        </mesh>
        <mesh
          position={[0, 0.55, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
        >
          <octahedronGeometry args={[0.46, 0]} />
          <meshStandardMaterial
            color="#FFFFFF"
            emissive={focused ? '#FFFFFF' : primaryColor}
            emissiveIntensity={focused ? 1.15 : 0.72}
            metalness={0.5}
            roughness={0.15}
          />
        </mesh>
      </group>
    );
  }

  if (isShelfCert) {
    // Illuminated glass-framed exhibition shelf
    return (
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(true);
        }}
        onPointerOut={() => onHover(false)}
      >
        <mesh position={[0, -0.8, 0]}>
          <boxGeometry args={[1.65, 0.16, 0.65]} />
          <meshStandardMaterial color="#18181E" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <boxGeometry args={[1.5, 1.5, 0.12]} />
          <meshStandardMaterial
            color="#0C0C0E"
            emissive={focused ? primaryColor : item.color}
            emissiveIntensity={focused ? 0.7 : 0.25}
            metalness={0.4}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0, 0.18, 0.08]}>
          <ringGeometry args={[0.42, 0.5, 32]} />
          <meshBasicMaterial color={focused ? '#FFFFFF' : primaryColor} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }

  if (isBannerRole) {
    // Tall suspended architectural leadership/community banner
    return (
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(true);
        }}
        onPointerOut={() => onHover(false)}
      >
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[1.15, 2.5, 0.09]} />
          <meshStandardMaterial
            color="#131317"
            emissive={focused ? primaryColor : item.color}
            emissiveIntensity={focused ? 0.8 : 0.22}
            metalness={0.45}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, 1.82, 0]}>
          <boxGeometry args={[1.38, 0.1, 0.18]} />
          <meshBasicMaterial color={focused ? '#FFFFFF' : primaryColor} />
        </mesh>
      </group>
    );
  }

  // Hackathons, Open Source & Selected Projects: orbital trophy beacon stand
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      <mesh position={[0, -0.7, 0]}>
        <boxGeometry args={[1.05, 1.1, 1.05]} />
        <meshStandardMaterial color="#121216" metalness={0.75} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.45, 0]} rotation={[0.4, 0.5, 0]}>
        <torusKnotGeometry args={[0.36, 0.09, 48, 8]} />
        <meshStandardMaterial
          color="#FFFFFF"
          emissive={focused ? '#FFFFFF' : primaryColor}
          emissiveIntensity={focused ? 1.1 : 0.58}
          metalness={0.7}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

export default function WorldHall({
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
}: WorldProps) {
  const exhibits = useMemo(
    () =>
      items.filter(
        (it) => it.kind !== 'skill' && (activeDistrict === 'all' || it.district === activeDistrict),
      ),
    [items, activeDistrict],
  );

  const aisleLen = Math.max(24, Math.ceil(exhibits.length / 2) * 4.5 + 8);
  const archCount = Math.max(4, Math.ceil(exhibits.length / 2) + 1);

  return (
    <>
      <WorldAtmosphere
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        tier={tier}
        reducedMotion={reducedMotion}
      />

      {/* Reflective Matte Obsidian Gallery Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[28, aisleLen + 12]} />
        <meshStandardMaterial color="#09090C" metalness={0.78} roughness={0.24} />
      </mesh>
      <gridHelper args={[aisleLen + 10, 26, '#27272A', '#121216']} position={[0, 0, 0]} />

      {/* Center Illuminated Gallery Runner */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[2.2, aisleLen]} />
        <meshBasicMaterial color={primaryColor} transparent opacity={0.16} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.15, 0.015, 0]}>
        <planeGeometry args={[0.06, aisleLen]} />
        <meshBasicMaterial color={primaryColor} transparent opacity={0.65} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.15, 0.015, 0]}>
        <planeGeometry args={[0.06, aisleLen]} />
        <meshBasicMaterial color={primaryColor} transparent opacity={0.65} />
      </mesh>

      {/* High Architectural Rib Colonnade (clear camera sightlines) */}
      {Array.from({ length: archCount }).map((_, idx) => {
        const z = 11 - idx * 4.6;
        return (
          <group key={idx} position={[0, 0, z]}>
            <mesh position={[-7.6, 4.4, 0]}>
              <boxGeometry args={[0.42, 8.8, 0.5]} />
              <meshStandardMaterial color="#18181F" metalness={0.65} roughness={0.3} />
            </mesh>
            <mesh position={[-7.34, 4.4, 0]}>
              <boxGeometry args={[0.06, 8.4, 0.12]} />
              <meshBasicMaterial color={secondaryColor} transparent opacity={0.55} />
            </mesh>
            <mesh position={[7.6, 4.4, 0]}>
              <boxGeometry args={[0.42, 8.8, 0.5]} />
              <meshStandardMaterial color="#18181F" metalness={0.65} roughness={0.3} />
            </mesh>
            <mesh position={[7.34, 4.4, 0]}>
              <boxGeometry args={[0.06, 8.4, 0.12]} />
              <meshBasicMaterial color={secondaryColor} transparent opacity={0.55} />
            </mesh>
            <mesh position={[0, 8.85, 0]}>
              <boxGeometry args={[15.6, 0.34, 0.48]} />
              <meshStandardMaterial color="#18181F" metalness={0.7} roughness={0.28} />
            </mesh>
            {idx % 2 === 0 && (
              <VolumetricBeam position={[0, 4.2, 0]} color={primaryColor} height={8.4} radius={2.6} opacity={tier === 'low' ? 0.035 : 0.065} />
            )}
          </group>
        );
      })}

      {/* Placed Exhibits */}
      {exhibits.map((item) => {
        const focused = selectedId === item.id || hoveredId === item.id;
        return (
          <group key={item.id} position={item.position}>
            {focused && tier !== 'low' && (
              <VolumetricBeam position={[0, 2.2, 0]} color={primaryColor} height={4.8} radius={1.2} opacity={0.13} />
            )}
            <HallExhibitMesh
              item={item}
              focused={focused}
              primaryColor={primaryColor}
              onSelect={() => onSelect(item.id)}
              onHover={(h) => onHover(h ? item.id : null)}
            />
            <LabelSprite
              text={item.title}
              position={[0, 2.45, 0]}
              accentColor={primaryColor}
              highlighted={focused}
              scale={focused ? 1.05 : 0.78}
            />
          </group>
        );
      })}
    </>
  );
}
