import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { QualityTier } from '../types.js';

/**
 * Shared procedural lighting + exponential dark obsidian atmosphere for all Worlds.
 */
export function WorldAtmosphere({
  bgColor = '#050506',
  primaryColor,
  secondaryColor,
  tier,
  reducedMotion,
}: {
  bgColor?: string;
  primaryColor: string;
  secondaryColor: string;
  tier: QualityTier;
  reducedMotion: boolean;
}) {
  const dustRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dustCount = tier === 'high' ? 240 : tier === 'medium' ? 120 : 48;

  useEffect(() => {
    const mesh = dustRef.current;
    if (!mesh) return;
    for (let i = 0; i < dustCount; i += 1) {
      const t = (i + 0.5) / dustCount;
      const phi = Math.acos(1 - 2 * t);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 13 + (i % 9) * 1.6;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        Math.abs(r * Math.cos(phi)) * 0.7 + 0.4,
        r * Math.sin(phi) * Math.sin(theta),
      );
      dummy.scale.setScalar(0.03 + (i % 3) * 0.014);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [dustCount, dummy]);

  useEffect(() => {
    const mesh = dustRef.current;
    return () => {
      mesh?.geometry.dispose();
    };
  }, []);

  useFrame((_, delta) => {
    if (reducedMotion || document.hidden || !dustRef.current) return;
    dustRef.current.rotation.y += delta * 0.012;
  });

  return (
    <>
      <color attach="background" args={[bgColor]} />
      <fogExp2 attach="fog" args={[bgColor, 0.017]} />
      <ambientLight intensity={0.62} />
      <hemisphereLight args={['#f4f4f5', '#0b0b10', 0.68]} />
      <directionalLight position={[12, 18, 12]} intensity={1.65} color="#f8fafc" />
      <directionalLight position={[-12, 10, -8]} intensity={1.05} color={primaryColor} />
      <directionalLight position={[6, 6, -14]} intensity={0.85} color={secondaryColor} />
      <pointLight position={[0, 8, 2]} intensity={tier === 'low' ? 12 : 22} distance={36} color={primaryColor} />
      <instancedMesh ref={dustRef} args={[undefined, undefined, dustCount]}>
        <tetrahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={secondaryColor} transparent opacity={0.42} />
      </instancedMesh>
    </>
  );
}

/**
 * Volumetric shader light beam cone (zero external textures).
 */
export function VolumetricBeam({
  position,
  color,
  height = 8,
  radius = 1.9,
  opacity = 0.09,
}: {
  position: [number, number, number];
  color: string;
  height?: number;
  radius?: number;
  opacity?: number;
}) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float fadeY = smoothstep(0.0, 0.85, 1.0 - vUv.y);
            float radial = pow(sin(vUv.x * 3.14159265), 1.4);
            gl_FragColor = vec4(uColor, uOpacity * fadeY * (0.4 + 0.6 * radial));
          }
        `,
      }),
    [color, opacity],
  );

  useEffect(() => () => mat.dispose(), [mat]);

  return (
    <mesh position={position} material={mat}>
      <coneGeometry args={[radius, height, 24, 1, true]} />
    </mesh>
  );
}

/**
 * Crisp procedural Canvas2D sprite label with strict GPU texture disposal.
 */
export function LabelSprite({
  text,
  position,
  accentColor,
  highlighted = false,
  scale = 1,
}: {
  text: string;
  position: [number, number, number];
  accentColor: string;
  highlighted?: boolean;
  scale?: number;
}) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = highlighted ? 'rgba(19, 19, 22, 0.94)' : 'rgba(12, 12, 14, 0.84)';
    ctx.strokeStyle = highlighted ? accentColor : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = highlighted ? 4 : 2;

    const r = 18;
    ctx.beginPath();
    ctx.roundRect(10, 14, canvas.width - 20, canvas.height - 28, r);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlighted ? accentColor : '#F4F4F5';
    ctx.font = '600 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const clean = text.length > 26 ? `${text.slice(0, 24)}…` : text;
    ctx.fillText(clean, canvas.width / 2, canvas.height / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, [text, accentColor, highlighted]);

  useEffect(() => () => texture?.dispose(), [texture]);

  if (!texture) return null;

  return (
    <sprite position={position} scale={[2.9 * scale, 0.64 * scale, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

/**
 * Shared Damped Camera Rig with Tour fly-to target and FPS watchdog.
 */
export function WorldCameraRig({
  targetPosition,
  cameraPosition,
  defaultCameraPosition,
  resetKey,
  reducedMotion,
  onDowngradeTier,
}: {
  targetPosition: [number, number, number] | null;
  cameraPosition?: [number, number, number] | null;
  defaultCameraPosition?: [number, number, number];
  resetKey?: string;
  reducedMotion: boolean;
  onDowngradeTier: () => void;
}) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const goalTarget = useMemo(() => new THREE.Vector3(), []);
  const goalCam = useMemo(() => new THREE.Vector3(), []);
  const flyActive = useRef(false);
  const lowFpsAccum = useRef(0);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.065;
    controls.minDistance = 3;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI * 0.48;
    controlsRef.current = controls;

    const stopFly = () => {
      flyActive.current = false;
    };
    controls.addEventListener('start', stopFly);
    return () => {
      controls.removeEventListener('start', stopFly);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl.domElement, reducedMotion]);

  useEffect(() => {
    if (!defaultCameraPosition) return;
    camera.position.set(...defaultCameraPosition);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
    flyActive.current = false;
  }, [resetKey, defaultCameraPosition, camera]);

  useEffect(() => {
    if (!targetPosition) return;
    goalTarget.set(...targetPosition);
    if (cameraPosition) {
      goalCam.set(...cameraPosition);
    } else {
      goalCam.set(targetPosition[0] + 4.8, targetPosition[1] + 3.1, targetPosition[2] + 6.4);
    }
    if (reducedMotion && controlsRef.current) {
      controlsRef.current.target.copy(goalTarget);
      camera.position.copy(goalCam);
      controlsRef.current.update();
      flyActive.current = false;
    } else {
      flyActive.current = true;
    }
  }, [targetPosition, cameraPosition, reducedMotion, camera, goalTarget, goalCam]);

  useFrame((_, delta) => {
    if (document.hidden) return;
    if (delta > 1 / 38) {
      lowFpsAccum.current += delta;
      if (lowFpsAccum.current >= 2.0) {
        lowFpsAccum.current = 0;
        onDowngradeTier();
      }
    } else {
      lowFpsAccum.current = Math.max(0, lowFpsAccum.current - delta * 0.5);
    }

    const ctrl = controlsRef.current;
    if (!ctrl) return;
    if (flyActive.current && !reducedMotion) {
      const alpha = Math.min(1, delta * 3.8);
      ctrl.target.lerp(goalTarget, alpha);
      camera.position.lerp(goalCam, alpha);
      if (ctrl.target.distanceTo(goalTarget) < 0.08 && camera.position.distanceTo(goalCam) < 0.14) {
        flyActive.current = false;
      }
    }
    ctrl.update();
  });

  return null;
}
