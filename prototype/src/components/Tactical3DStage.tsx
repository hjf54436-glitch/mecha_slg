import React, { useEffect, useRef, useState } from 'react';
import type { CombatUnit, TacticalState } from '../engine/hexBattle';
import type { Mesh, Object3D } from 'three';
import type { MechUnit } from '../types';
import { buildMecha } from './Mecha3DViewer';

interface Tactical3DStageProps {
  state: TacticalState;
  reachableHexes: Set<string>;
  attackableEnemyUids: Set<string>;
  onHexClick: (col: number, row: number) => void;
  onHoverEnemy: (uid: string | null) => void;
  mechCatalog: MechUnit[];
  cinematic?: {
    attackerUid: string;
    targetUid: string;
    damageType: 'kinetic' | 'blunt' | 'pierce' | 'beam';
    hit: boolean;
  } | null;
}

type ThreeApi = typeof import('three');

function gridPosition(col: number, row: number) {
  return { x: (col - 5) * 1.25 + (row % 2 ? 0.62 : 0), z: (row - 3) * 1.08 };
}

function unitColor(unit: CombatUnit) {
  if (unit.isWarship) return unit.side === 'player' ? 0x38bdf8 : 0xef4444;
  if (unit.frameId === 'frm_asura') return 0xea580c;
  if (unit.frameId === 'frm_ironclad') return 0x64748b;
  if (unit.frameId === 'frm_spider') return 0x0e7490;
  if (unit.frameId === 'frm_hound') return 0x4d7c0f;
  return unit.side === 'player' ? (unit.overclocked ? 0xf59e0b : 0x0ea5e9) : 0xb91c1c;
}

function makeUnitModel(THREE: ThreeApi, unit: CombatUnit, selected: boolean, targetable: boolean) {
  const root = new THREE.Group();
  const color = unitColor(unit);
  const material = new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.28, emissive: color, emissiveIntensity: selected ? 0.9 : 0.25 });
  const trim = new THREE.MeshStandardMaterial({ color: unit.side === 'player' ? 0xbae6fd : 0xfca5a5, metalness: 0.55, roughness: 0.3 });

  if (unit.isWarship) {
    const hull = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.1, 5), material);
    hull.rotation.x = -Math.PI / 2;
    hull.position.y = 0.42;
    root.add(hull);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.32), trim);
    bridge.position.y = 0.65;
    root.add(bridge);
  } else {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.32), material);
    torso.position.y = 0.62;
    root.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.18), trim);
    head.position.y = 1.04;
    root.add(head);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.16), material);
      leg.position.set(side * 0.12, 0.2, 0);
      root.add(leg);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.14), trim);
      arm.position.set(side * 0.3, 0.58, 0);
      arm.rotation.z = side * -0.18;
      root.add(arm);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfacc15, emissiveIntensity: 2.4 }));
    core.position.set(0, 0.68, 0.19);
    root.add(core);
    if (unit.frameId === 'frm_asura') {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.36, 6), trim);
        horn.position.set(side * 0.18, 1.18, 0);
        horn.rotation.z = side * -0.45;
        root.add(horn);
      }
    } else if (unit.frameId === 'frm_spider') {
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.66), trim);
        leg.position.set(side * 0.42, 0.42, -0.08);
        leg.rotation.x = side * 0.32;
        root.add(leg);
      }
    } else if (unit.frameId === 'frm_ironclad') {
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.66, 0.52), trim);
      shield.position.set(-0.44, 0.58, 0.08);
      root.add(shield);
    } else if (unit.frameId === 'frm_hound') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.16), trim);
      pack.position.set(0, 0.66, -0.3);
      root.add(pack);
    }
  }

  if (selected || targetable) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(unit.isWarship ? 0.7 : 0.48, 0.035, 8, 32),
      new THREE.MeshBasicMaterial({ color: selected ? 0xfde047 : 0xef4444, transparent: true, opacity: 0.92 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    root.add(ring);
  }
  root.userData.uid = unit.uid;
  root.userData.col = unit.col;
  root.userData.row = unit.row;
  root.traverse((child) => {
    child.userData.uid = unit.uid;
    child.userData.col = unit.col;
    child.userData.row = unit.row;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return root;
}

export const Tactical3DStage: React.FC<Tactical3DStageProps> = ({ state, reachableHexes, attackableEnemyUids, onHexClick, onHoverEnemy, mechCatalog, cinematic }) => {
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
      scene.background = new THREE.Color(0x080c14);
      scene.fog = new THREE.Fog(0x080c14, 10, 24);
      const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
      camera.position.set(0, 10.4, 10.8);
      camera.lookAt(0, 0, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      mount.appendChild(renderer.domElement);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.enablePan = false;
      controls.minDistance = 6;
      controls.maxDistance = 18;
      controls.maxPolarAngle = Math.PI * 0.47;
      controls.target.set(0, 0, 0);
      scene.add(new THREE.HemisphereLight(0x9ecbff, 0x21110d, 2.6));
      const key = new THREE.DirectionalLight(0xffd4a3, 3.2);
      key.position.set(-4, 11, 5);
      key.castShadow = true;
      scene.add(key);
      const rim = new THREE.PointLight(0x38bdf8, 15, 15);
      rim.position.set(5, 4, -5);
      scene.add(rim);

      const board = new THREE.Mesh(
        new THREE.BoxGeometry(15.4, 0.18, 8.7),
        new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.82, roughness: 0.34 })
      );
      board.position.y = -0.2;
      board.receiveShadow = true;
      scene.add(board);
      const grid = new THREE.GridHelper(15, 30, 0x64748b, 0x1e293b);
      grid.position.y = -0.08;
      grid.material.transparent = true;
      grid.material.opacity = 0.28;
      scene.add(grid);

      const tileGroups: Object3D[] = [];
      for (const tile of state.tiles) {
        const { x, z } = gridPosition(tile.col, tile.row);
        const isReach = reachableHexes.has(`${tile.col},${tile.row}`);
        const isObstacle = tile.terrain === 'obstacle';
        const color = isReach ? 0x0e7490 : isObstacle ? 0x4b2e22 : tile.terrain === 'high' ? 0x7c3f20 : tile.terrain === 'cover' ? 0x26374d : 0x172131;
        const tileMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.66, 0.66, isObstacle ? 0.3 : 0.12, 6),
          new THREE.MeshStandardMaterial({ color, metalness: 0.32, roughness: 0.76, emissive: isReach ? 0x0369a1 : 0x000000, emissiveIntensity: isReach ? 0.75 : 0 })
        );
        tileMesh.position.set(x, isObstacle ? 0.14 : 0, z);
        tileMesh.rotation.y = Math.PI / 6;
        tileMesh.userData.col = tile.col;
        tileMesh.userData.row = tile.row;
        tileGroups.push(tileMesh);
        scene.add(tileMesh);
        if (tile.terrain === 'obstacle') {
          const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.32, 0),
            new THREE.MeshStandardMaterial({ color: 0x6b3f2b, metalness: 0.12, roughness: 0.92 })
          );
          rock.position.set(x - 0.04, 0.42, z + 0.02);
          rock.rotation.set(0.18 * tile.row, 0.22 * tile.col, 0.12);
          rock.castShadow = true;
          scene.add(rock);
        } else if (tile.terrain === 'high') {
          const mesa = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.58, 0.48, 6),
            new THREE.MeshStandardMaterial({ color: 0xa34e27, metalness: 0.08, roughness: 0.9 })
          );
          mesa.position.set(x, 0.33, z);
          mesa.castShadow = true;
          scene.add(mesa);
        } else if (tile.terrain === 'cover') {
          const bunker = new THREE.Mesh(
            new THREE.BoxGeometry(0.5, 0.25, 0.34),
            new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.68, roughness: 0.42 })
          );
          bunker.position.set(x, 0.2, z);
          bunker.rotation.y = ((tile.col + tile.row) % 2) * Math.PI * 0.5;
          bunker.castShadow = true;
          scene.add(bunker);
        }
      }

      if (state.sandstormActive) {
        const stormGroup = new THREE.Group();
        for (let i = 0; i < 48; i += 1) {
          const streak = new THREE.Mesh(
            new THREE.BoxGeometry(0.018, 0.018, 0.72 + (i % 3) * 0.28),
            new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.16 })
          );
          streak.position.set(((i * 37) % 150) / 10 - 7.5, 0.3 + (i % 7) * 0.24, ((i * 53) % 84) / 10 - 4.2);
          streak.rotation.y = -0.5;
          stormGroup.add(streak);
        }
        scene.add(stormGroup);
        stormGroup.userData.sandstorm = true;
      }

      const unitGroups: Object3D[] = [];
      const liveUnits = state.units.filter((u) => u.hp > 0);
      for (const unit of liveUnits) {
        const { x, z } = gridPosition(unit.col, unit.row);
        const selected = unit.uid === state.selectedUid;
        const targetable = attackableEnemyUids.has(unit.uid);
        const sourceMech = mechCatalog.find((mech) => mech.id === unit.sourceId);
        const group = sourceMech ? new THREE.Group() : makeUnitModel(THREE, unit, selected, targetable);
        if (sourceMech) {
          const detailedMech = buildMecha(THREE, sourceMech.loadout, unit.overclocked);
          detailedMech.scale.multiplyScalar(0.25);
          detailedMech.rotation.y = unit.side === 'enemy' ? -Math.PI * 0.12 : Math.PI * 0.12;
          group.add(detailedMech);
          group.userData.uid = unit.uid;
          group.userData.col = unit.col;
          group.userData.row = unit.row;
          group.traverse((child) => {
            child.userData.uid = unit.uid;
            child.userData.col = unit.col;
            child.userData.row = unit.row;
          });
          if (selected || targetable) {
            const ring = new THREE.Mesh(
              new THREE.TorusGeometry(0.55, 0.035, 8, 32),
              new THREE.MeshBasicMaterial({ color: selected ? 0xfde047 : 0xef4444, transparent: true, opacity: 0.92 })
            );
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 0.04;
            group.add(ring);
          }
        }
        group.position.set(x, unit.isWarship ? 0.12 : 0.18, z);
        group.userData.baseX = x;
        group.userData.baseY = unit.isWarship ? 0.12 : 0.18;
        group.userData.baseZ = z;
        group.userData.unitUid = unit.uid;
        unitGroups.push(group);
        scene.add(group);
      }

      const effectGroup = new THREE.Group();
      if (cinematic) {
        const attacker = state.units.find((unit) => unit.uid === cinematic.attackerUid);
        const target = state.units.find((unit) => unit.uid === cinematic.targetUid);
        if (attacker && target) {
          const fromGrid = gridPosition(attacker.col, attacker.row);
          const toGrid = gridPosition(target.col, target.row);
          const from = new THREE.Vector3(fromGrid.x, attacker.isWarship ? 0.72 : 1.02, fromGrid.z);
          const to = new THREE.Vector3(toGrid.x, target.isWarship ? 0.72 : 0.82, toGrid.z);
          const direction = to.clone().sub(from);
          const distance = direction.length();
          const effectColor = cinematic.damageType === 'beam' ? 0x38bdf8 : cinematic.damageType === 'blunt' ? 0xf59e0b : cinematic.hit ? 0xfbbf24 : 0x94a3b8;
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(cinematic.damageType === 'beam' ? 0.055 : 0.035, cinematic.damageType === 'beam' ? 0.055 : 0.035, distance, 8),
            new THREE.MeshBasicMaterial({ color: effectColor, transparent: true, opacity: cinematic.hit ? 0.92 : 0.45 })
          );
          beam.position.copy(from).add(to).multiplyScalar(0.5);
          beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
          effectGroup.add(beam);
          const impact = new THREE.Mesh(
            new THREE.TorusGeometry(cinematic.hit ? 0.42 : 0.22, 0.045, 8, 28),
            new THREE.MeshBasicMaterial({ color: effectColor, transparent: true, opacity: 0.9 })
          );
          impact.rotation.x = Math.PI / 2;
          impact.position.copy(to);
          effectGroup.add(impact);
          effectGroup.userData.impact = impact;
        }
      }
      scene.add(effectGroup);

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const updatePointer = (event: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
      };
      const handleClick = (event: PointerEvent) => {
        updatePointer(event);
        const unitHit = raycaster.intersectObjects(unitGroups, true).find((hit) => hit.object.userData.uid);
        if (unitHit) {
          onHexClick(unitHit.object.userData.col as number, unitHit.object.userData.row as number);
          return;
        }
        const tileHit = raycaster.intersectObjects(tileGroups, false)[0];
        if (tileHit) onHexClick(tileHit.object.userData.col as number, tileHit.object.userData.row as number);
      };
      const handleMove = (event: PointerEvent) => {
        updatePointer(event);
        const unitHit = raycaster.intersectObjects(unitGroups, true).find((hit) => hit.object.userData.uid);
        const uid = unitHit?.object.userData.uid as string | undefined;
        const unit = uid ? state.units.find((item) => item.uid === uid) : undefined;
        onHoverEnemy(unit?.side === 'enemy' ? uid ?? null : null);
      };
      renderer.domElement.addEventListener('pointerup', handleClick);
      renderer.domElement.addEventListener('pointermove', handleMove);

      const activeCinematic = cinematic;
      let raf = 0;
      const animate = () => {
        raf = requestAnimationFrame(animate);
        unitGroups.forEach((group, index) => {
          const baseX = group.userData.baseX as number;
          const baseY = group.userData.baseY as number;
          const baseZ = group.userData.baseZ as number;
          const idle = liveUnits[index]?.isWarship ? 0.012 : 0.018;
          group.position.x = baseX;
          group.position.z = baseZ;
          group.position.y = baseY + Math.sin(performance.now() * 0.002 + index) * idle;
          group.rotation.z = 0;
          if (activeCinematic?.attackerUid === group.userData.unitUid) {
            const attackPhase = Math.min(1, (performance.now() % 780) / 780);
            const lunge = Math.sin(attackPhase * Math.PI) * 0.28;
            group.position.z = baseZ - lunge;
            group.rotation.x = -lunge * 0.32;
          } else if (activeCinematic?.targetUid === group.userData.unitUid) {
            const hitPhase = Math.min(1, (performance.now() % 620) / 620);
            const recoil = Math.sin(hitPhase * Math.PI) * (activeCinematic?.hit ? 0.16 : 0.07);
            group.position.x = baseX + recoil;
            group.rotation.z = recoil * 0.75;
            group.scale.setScalar(1 + Math.sin(hitPhase * Math.PI) * (activeCinematic?.hit ? 0.035 : 0.015));
          } else {
            group.scale.setScalar(1);
          }
          const flamePulse = 1 + Math.sin(performance.now() * 0.012 + index) * 0.16;
          group.traverse((child) => {
            if (child.userData.thrusterFlame) child.scale.set(0.82 + flamePulse * 0.2, 0.82 + flamePulse * 0.2, 0.82 + flamePulse * 0.32);
            if (child.userData.reactorCore) child.scale.setScalar(0.94 + flamePulse * 0.06);
          });
        });
        scene.traverse((obj) => {
          if (obj.userData.sandstorm) obj.rotation.y -= 0.002;
        });
        const impact = effectGroup.userData.impact as Mesh | undefined;
        if (impact) {
          impact.rotation.z += 0.08;
          const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.14;
          impact.scale.setScalar(pulse);
        }
        controls.update();
        renderer.render(scene, camera);
      };
      animate();
      const resize = () => {
        const width = Math.max(1, mount.clientWidth);
        const height = Math.max(1, mount.clientHeight);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      };
      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      cleanup = () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        renderer.domElement.removeEventListener('pointerup', handleClick);
        renderer.domElement.removeEventListener('pointermove', handleMove);
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
            obj.geometry.dispose();
            const mat = obj.material;
            if (Array.isArray(mat)) mat.forEach((item) => item.dispose());
            else mat.dispose();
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
  }, [state, reachableHexes, attackableEnemyUids, onHexClick, onHoverEnemy]);

  return (
    <div ref={mountRef} style={{ width: '100%', height: '100%', minHeight: 360, position: 'relative', overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, rgba(30,64,96,.5), rgba(5,9,16,.98) 78%)' }}>
      <div style={{ position: 'absolute', left: 12, top: 10, zIndex: 2, pointerEvents: 'none' }}>
        <span className="tag orbit">3D TACTICAL LINK // 六边格战场</span>
      </div>
      <div className="muted" style={{ position: 'absolute', right: 12, bottom: 10, zIndex: 2, fontSize: 'var(--fs-xs)', pointerEvents: 'none' }}>
        点击单位或高亮六边格 · 拖动旋转
      </div>
      {renderError && (
        <div className="card" style={{ position: 'absolute', inset: 16, display: 'grid', placeItems: 'center', background: 'rgba(9,11,16,.88)' }}>
          <span className="muted">当前设备无法启用 WebGL，请切回 2D 战场。</span>
        </div>
      )}
    </div>
  );
};
