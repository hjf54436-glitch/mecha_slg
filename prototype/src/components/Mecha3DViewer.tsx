import React, { useEffect, useRef, useState } from 'react';
import type { Material } from 'three';
import { getArmor, getFrame, getThruster, getWeapon } from '../data/parts';
import { MechLoadout } from '../types';

interface Mecha3DViewerProps {
  loadout: MechLoadout;
  overclocked?: boolean;
  height?: number;
}

type ThreeApi = typeof import('three');

function framePalette(frameId: string) {
  if (frameId === 'frm_asura') return { body: 0x8b3d20, trim: 0xf59e0b, glow: 0xff8a24 };
  if (frameId === 'frm_ironclad') return { body: 0x293241, trim: 0x94a3b8, glow: 0x38bdf8 };
  if (frameId === 'frm_spider') return { body: 0x174c5b, trim: 0x22d3ee, glow: 0x67e8f9 };
  if (frameId === 'frm_hound') return { body: 0x344b36, trim: 0xa3e635, glow: 0x84cc16 };
  return { body: 0x46515f, trim: 0xcbd5e1, glow: 0xfacc15 };
}

function box(THREE: ThreeApi, size: [number, number, number], material: Material) {
  return new THREE.Mesh(new THREE.BoxGeometry(...size), material);
}

function cylinder(THREE: ThreeApi, radiusTop: number, radiusBottom: number, height: number, material: Material) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 12), material);
}

function makeMaterial(THREE: ThreeApi, color: number, metalness = 0.78, roughness = 0.3) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

export function buildMecha(THREE: ThreeApi, loadout: MechLoadout, overclocked: boolean) {
  const palette = framePalette(loadout.frameId);
  const root = new THREE.Group();
  root.rotation.y = Math.PI * 0.12;

  const body = makeMaterial(THREE, palette.body, 0.86, 0.28);
  const armor = makeMaterial(THREE, palette.trim, 0.76, 0.32);
  const dark = makeMaterial(THREE, 0x111827, 0.9, 0.24);
  const glow = new THREE.MeshStandardMaterial({
    color: palette.glow,
    emissive: palette.glow,
    emissiveIntensity: overclocked ? 3.4 : 1.7,
    metalness: 0.3,
    roughness: 0.22,
  });

  const torso = box(THREE, [1.55, 1.75, 0.92], body);
  torso.position.y = 3.15;
  torso.rotation.z = -0.03;
  root.add(torso);

  const chest = box(THREE, [1.15, 0.78, 0.98], armor);
  chest.position.set(0, 3.35, 0.48);
  chest.rotation.x = -0.08;
  root.add(chest);

  const core = cylinder(THREE, 0.22, 0.25, 0.12, glow);
  core.rotation.x = Math.PI / 2;
  core.position.set(0, 3.3, 1.02);
  core.userData.reactorCore = true;
  root.add(core);

  const pelvis = box(THREE, [1.32, 0.6, 0.82], dark);
  pelvis.position.y = 2.13;
  root.add(pelvis);

  const head = box(THREE, [0.62, 0.58, 0.6], body);
  head.position.y = 4.55;
  root.add(head);
  const visor = box(THREE, [0.42, 0.09, 0.08], glow);
  visor.position.set(0, 4.55, 0.33);
  root.add(visor);
  const antenna = cylinder(THREE, 0.025, 0.025, 0.45, armor);
  antenna.position.set(0.18, 5.03, 0);
  root.add(antenna);

  const shoulderWidth = 1.12;
  for (const side of [-1, 1]) {
    const shoulder = box(THREE, [0.52, 0.64, 0.76], armor);
    shoulder.position.set(side * shoulderWidth, 3.55, 0);
    shoulder.rotation.z = side * -0.08;
    root.add(shoulder);

    const upperArm = box(THREE, [0.38, 0.86, 0.48], body);
    upperArm.position.set(side * 1.15, 2.82, 0);
    upperArm.rotation.z = side * 0.08;
    root.add(upperArm);
    const elbow = cylinder(THREE, 0.19, 0.19, 0.16, glow);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(side * 1.15, 2.32, 0);
    root.add(elbow);
    const forearm = box(THREE, [0.42, 0.9, 0.56], armor);
    forearm.position.set(side * 1.15, 1.82, 0);
    root.add(forearm);
    const hand = box(THREE, [0.34, 0.32, 0.42], dark);
    hand.position.set(side * 1.15, 1.18, 0);
    root.add(hand);
  }

  for (const side of [-1, 1]) {
    const thigh = box(THREE, [0.58, 1.05, 0.68], body);
    thigh.position.set(side * 0.43, 1.35, 0);
    thigh.rotation.z = side * 0.04;
    root.add(thigh);
    const knee = cylinder(THREE, 0.26, 0.26, 0.18, glow);
    knee.rotation.x = Math.PI / 2;
    knee.position.set(side * 0.43, 0.72, 0.35);
    root.add(knee);
    const shin = box(THREE, [0.5, 1.12, 0.62], armor);
    shin.position.set(side * 0.43, 0.12, 0);
    root.add(shin);
    const foot = box(THREE, [0.65, 0.32, 1.18], dark);
    foot.position.set(side * 0.43, -0.62, 0.16);
    root.add(foot);
  }

  const armorDef = getArmor(loadout.armorId);
  const armorScale = armorDef?.id.includes('heavy') ? 1.18 : armorDef?.id.includes('light') ? 0.9 : 1;
  root.scale.set(armorScale, armorScale, armorScale);

  const backpack = box(THREE, [1.28, 1.15, 0.38], dark);
  backpack.position.set(0, 3.05, -0.66);
  root.add(backpack);
  const thruster = getThruster(loadout.thrusterId);
  const thrusterCount = (thruster?.move ?? 0) >= 7 ? 3 : 2;
  for (let i = 0; i < thrusterCount; i += 1) {
    const nozzle = cylinder(THREE, 0.18, 0.24, 0.38, glow);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set((i - (thrusterCount - 1) / 2) * 0.38, 3.05, -0.94);
    root.add(nozzle);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.72, 8),
      new THREE.MeshBasicMaterial({ color: palette.glow, transparent: true, opacity: overclocked ? 0.94 : 0.68 })
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.set((i - (thrusterCount - 1) / 2) * 0.38, 3.05, -1.38);
    flame.userData.thrusterFlame = true;
    root.add(flame);
  }

  const mainWeapon = getWeapon(loadout.mainWeaponId);
  const main = box(THREE, [0.28, 0.28, mainWeapon?.id.includes('cannon') ? 1.75 : 1.2], armor);
  main.position.set(1.34, 2.0, 0.18);
  main.rotation.x = -0.16;
  root.add(main);
  const barrel = cylinder(THREE, 0.13, 0.13, mainWeapon?.id.includes('cannon') ? 1.4 : 0.82, dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(1.34, 2.0, 0.88);
  root.add(barrel);

  const sub = box(THREE, [0.62, 0.22, 0.34], armor);
  sub.position.set(-1.02, 3.55, -0.12);
  root.add(sub);

  if (overclocked) {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(2.75, 0.025, 8, 64),
      new THREE.MeshBasicMaterial({ color: palette.glow, transparent: true, opacity: 0.8 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 1.2;
    root.add(halo);
  }

  return root;
}

export const Mecha3DViewer: React.FC<Mecha3DViewerProps> = ({ loadout, overclocked = false, height = 330 }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    setRenderError(false);
    let disposed = false;
    let cleanup = () => {};
    const setup = async () => {
      const THREE = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      if (disposed) return;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0a101b);
      scene.fog = new THREE.Fog(0x0a101b, 8, 18);
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      camera.position.set(7, 4.7, 8.5);
      camera.lookAt(0, 1.9, 0);

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setSize(mount.clientWidth, height);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      mount.appendChild(renderer.domElement);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.enablePan = false;
      controls.minDistance = 5.8;
      controls.maxDistance = 13;
      controls.target.set(0, 2, 0);

      scene.add(new THREE.HemisphereLight(0x9ecbff, 0x1b1010, 2.1));
      const key = new THREE.DirectionalLight(0xffd4a3, 3.2);
      key.position.set(4, 8, 5);
      key.castShadow = true;
      scene.add(key);
      const rim = new THREE.PointLight(0x38bdf8, 14, 8);
      rim.position.set(-4, 3.4, -3);
      scene.add(rim);

      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 3.9, 0.25, 64),
        makeMaterial(THREE, 0x172131, 0.9, 0.24)
      );
      floor.position.y = -0.83;
      floor.receiveShadow = true;
      scene.add(floor);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.05, 0.025, 8, 96),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.82 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.68;
      scene.add(ring);
      const grid = new THREE.GridHelper(11, 22, 0x334155, 0x182334);
      grid.position.y = -0.68;
      grid.material.transparent = true;
      grid.material.opacity = 0.42;
      scene.add(grid);

      const mech = buildMecha(THREE, loadout, overclocked);
      mech.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      scene.add(mech);

      let raf = 0;
      const animate = () => {
        raf = requestAnimationFrame(animate);
        controls.update();
        ring.rotation.z += 0.0015;
        const pulse = 1 + Math.sin(performance.now() * (overclocked ? 0.014 : 0.008)) * (overclocked ? 0.2 : 0.1);
        mech.traverse((obj) => {
          if (obj.userData.thrusterFlame) obj.scale.set(0.82 + pulse * 0.22, 0.82 + pulse * 0.22, 0.82 + pulse * 0.34);
          if (obj.userData.reactorCore) obj.scale.setScalar(0.92 + pulse * 0.08);
        });
        renderer.render(scene, camera);
      };
      animate();

      const resize = () => {
        const width = Math.max(1, mount.clientWidth);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      };
      const observer = new ResizeObserver(resize);
      observer.observe(mount);

      cleanup = () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((mat) => mat.dispose());
            else obj.material.dispose();
          }
        });
      };
    };
    setup().catch(() => {
      if (!disposed) setRenderError(true);
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [height, loadout, overclocked]);

  return (
    <div
      ref={mountRef}
      aria-label="3D 机甲展示台，可拖动旋转并滚轮缩放"
      style={{ width: '100%', height, position: 'relative', overflow: 'hidden', borderRadius: 8, background: 'radial-gradient(circle at 50% 35%, rgba(30,64,96,.56), rgba(5,9,16,.98) 72%)' }}
    >
      <div style={{ position: 'absolute', left: 12, top: 10, zIndex: 2, pointerEvents: 'none' }}>
        <span className="tag orbit">3D HANGAR // 模块化机体</span>
      </div>
      <div className="muted" style={{ position: 'absolute', right: 12, bottom: 10, zIndex: 2, fontSize: 'var(--fs-xs)', pointerEvents: 'none' }}>
        拖动旋转 · 滚轮缩放
      </div>
      {renderError && (
        <div className="card" style={{ position: 'absolute', inset: 16, display: 'grid', placeItems: 'center', background: 'rgba(9,11,16,.86)' }}>
          <span className="muted">当前设备无法启用 WebGL，已保留 2D 预览模式。</span>
        </div>
      )}
    </div>
  );
};
