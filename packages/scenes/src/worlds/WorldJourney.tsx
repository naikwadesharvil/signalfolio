import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LabelSprite, VolumetricBeam, WorldAtmosphere } from './WorldPrimitives.js';
import type { WorldProps } from './world-types.js';

export default function WorldJourney({
  items,
  tier,
  reducedMotion,
  primaryColor,
  secondaryColor,
  selectedId,
  hoveredId,
  activeDistrict,
  timelineCutoff,
  onSelect,
  onHover,
}: WorldProps) {
  const milestones = useMemo(
    () =>
      items
        .filter((it) => it.kind !== 'skill' && (activeDistrict === 'all' || it.district === activeDistrict))
        .sort((a, b) => a.sortDateNum - b.sortDateNum),
    [items, activeDistrict],
  );

  const ribbonGeometries = useMemo(() => {
    const ctrlPts =
      milestones.length >= 2
        ? milestones.map((m) => new THREE.Vector3(m.position[0], 0.18, m.position[2]))
        : [
            new THREE.Vector3(-2, 0.18, -10),
            new THREE.Vector3(2, 0.18, 0),
            new THREE.Vector3(0, 0.18, 10),
          ];
    const curve = new THREE.CatmullRomCurve3(ctrlPts);
    const roadGeom = new THREE.TubeGeometry(curve, tier === 'low' ? 44 : 90, 0.46, 6, false);
    const railPts = curve.getPoints(90).map((p) => p.clone().add(new THREE.Vector3(0, 0.42, 0)));
    const railGeom = new THREE.BufferGeometry().setFromPoints(railPts);
    const railMat = new THREE.LineBasicMaterial({ color: primaryColor, transparent: true, opacity: 0.95 });
    const railLine = new THREE.Line(railGeom, railMat);
    const subPts = curve.getPoints(90).map((p) => p.clone().add(new THREE.Vector3(0.45, 0.14, 0)));
    const subGeom = new THREE.BufferGeometry().setFromPoints(subPts);
    const subMat = new THREE.LineBasicMaterial({ color: secondaryColor, transparent: true, opacity: 0.55 });
    const subLine = new THREE.Line(subGeom, subMat);
    return { roadGeom, railGeom, railMat, railLine, subGeom, subMat, subLine };
  }, [milestones, tier, primaryColor, secondaryColor]);

  useEffect(() => {
    return () => {
      ribbonGeometries.roadGeom.dispose();
      ribbonGeometries.railGeom.dispose();
      ribbonGeometries.railMat.dispose();
      ribbonGeometries.subGeom.dispose();
      ribbonGeometries.subMat.dispose();
    };
  }, [ribbonGeometries]);

  return (
    <>
      <WorldAtmosphere
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        tier={tier}
        reducedMotion={reducedMotion}
      />

      {/* Obsidian Horizon Grid */}
      <gridHelper args={[60, 30, '#2E2E36', '#15151A']} position={[0, -0.05, 0]} />

      {/* Winding Career Skyway */}
      <mesh geometry={ribbonGeometries.roadGeom} scale={[1.35, 0.25, 1.35]}>
        <meshStandardMaterial color="#18181F" metalness={0.82} roughness={0.25} emissive={secondaryColor} emissiveIntensity={0.14} />
      </mesh>
      <primitive object={ribbonGeometries.railLine} />
      <primitive object={ribbonGeometries.subLine} />

      {milestones.map((m, idx) => {
        const revealed = m.sortDateNum <= timelineCutoff + 0.05;
        const isSelected = selectedId === m.id;
        const isHovered = hoveredId === m.id;
        const focused = isSelected || isHovered;
        const height = Math.min(4.0, 1.45 + m.evidenceWeight * 0.72);
        const sideOffset = idx % 2 === 0 ? -1.05 : 1.05;
        const px = m.position[0] + sideOffset;
        const pz = m.position[2];

        return (
          <group key={m.id} position={[px, 0, pz]}>
            {focused && tier !== 'low' && (
              <VolumetricBeam position={[0, height + 2.0, 0]} color={primaryColor} height={5.2} radius={1.3} opacity={0.14} />
            )}

            {/* Stepped Ground Plinth Ring */}
            <mesh position={[0, 0.06, 0]}>
              <cylinderGeometry args={[0.78, 0.92, 0.12, 16]} />
              <meshStandardMaterial color="#121218" emissive={revealed ? primaryColor : '#27272A'} emissiveIntensity={0.28} metalness={0.75} roughness={0.25} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.13, 0]}>
              <ringGeometry args={[0.72, 0.84, 24]} />
              <meshBasicMaterial color={focused ? '#FFFFFF' : revealed ? primaryColor : '#3F3F46'} side={THREE.DoubleSide} />
            </mesh>

            <mesh
              position={[0, height / 2 + 0.12, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(m.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(m.id);
              }}
              onPointerOut={() => onHover(null)}
            >
              {m.kind === 'education' ? (
                <cylinderGeometry args={[0.42, 0.56, height, 6]} />
              ) : m.kind === 'activity' ? (
                <boxGeometry args={[0.72, height, 0.72]} />
              ) : (
                <boxGeometry args={[0.88, height, 0.5]} />
              )}
              <meshStandardMaterial
                color={focused ? '#F4F4F5' : '#1E1E26'}
                emissive={focused ? primaryColor : m.color}
                emissiveIntensity={revealed ? (focused ? 1.0 : 0.48) : 0.08}
                transparent={!revealed}
                opacity={revealed ? 1 : 0.25}
                metalness={0.68}
                roughness={0.24}
              />
            </mesh>

            {/* Glowing milestone crown + aura ring */}
            <mesh position={[0, height + 0.46, 0]}>
              <octahedronGeometry args={[0.26, 0]} />
              <meshBasicMaterial
                color={focused ? '#FFFFFF' : revealed ? primaryColor : '#3F3F46'}
                transparent={!revealed}
                opacity={revealed ? 0.96 : 0.25}
              />
            </mesh>

            {revealed && (focused || idx % 2 === 0 || milestones.length <= 8) && (
              <LabelSprite
                text={`${m.kind === 'project' ? 'Project' : m.dateLabel.slice(0, 10)} · ${m.title}`}
                position={[0, height + 1.08, 0]}
                accentColor={primaryColor}
                highlighted={focused}
                scale={focused ? 1.02 : 0.78}
              />
            )}
          </group>
        );
      })}
    </>
  );
}
