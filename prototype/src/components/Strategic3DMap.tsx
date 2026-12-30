import React, { useEffect, useRef, useState } from 'react';
import type { GameState } from '../types';
import type { Object3D, Vector3 } from 'three';
import { buildAllProvinceShapes, buildRegionOutlines, ProvinceShape } from '../engine/provinceMap';
import { MARS_REGIONS } from '../data/world';

interface Strategic3DMapProps {
  state: GameState;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

type ThreeApi = typeof import('three');

function terrainHeight(x: number, z: number) {
  const rolling = Math.sin(x * 0.22) * 0.18 + Math.cos(z * 0.28) * 0.14 + Math.sin((x + z) * 0.44) * 0.08;
  const tharsisUplift = Math.exp(-Math.pow(x + 6.8, 2) / 34 - Math.pow(z + 1.8, 2) / 22) * 0.76;
  const northRidge = Math.exp(-Math.pow(z + 4.25 + Math.sin(x * 0.26) * 0.7, 2) / 1.28) * 0.92;
  const vallesMarineris = -Math.exp(-Math.pow(z - 0.55 - Math.sin(x * 0.18) * 0.55, 2) / 0.68) * 0.72;
  const westCanyon = -Math.exp(-Math.pow(x + 8.7 + Math.sin(z * 0.34) * 0.7, 2) / 1.05) * 0.4;
  const easternBasin = -Math.exp(-Math.pow(x - 7.2, 2) / 15 - Math.pow(z - 0.6, 2) / 12) * 0.44;
  const southernHighlands = Math.max(0, z - 3.7) * 0.07;
  const crater = Math.sin(Math.hypot(x - 1.8, z - 2.4) * 1.65) * 0.055;
  return rolling + tharsisUplift + northRidge + vallesMarineris + westCanyon + easternBasin + southernHighlands + crater;
}

function terrainColor(THREE: ThreeApi, height: number, x: number, z: number) {
  const color = new THREE.Color();
  if (height > 0.72) color.set('#b36b4c');
  else if (height > 0.38) color.set('#805047');
  else if (height < -0.38) color.set('#1f3e4b');
  else if (height < -0.08) color.set('#304c50');
  else color.set('#564840');
  const wash = (Math.sin(x * 0.8 + z * 0.4) + Math.cos(z * 1.1)) * 0.025;
  color.offsetHSL(0, 0, wash);
  return color;
}

function addTerrainFeatureLine(
  THREE: ThreeApi,
  points: Array<{ x: number; z: number }>,
  color: number,
  opacity: number,
  yOffset: number,
  dashed = false
) {
  const vectors = points.map((point) => new THREE.Vector3(point.x, terrainHeight(point.x, point.z) + yOffset, point.z));
  const geometry = new THREE.BufferGeometry().setFromPoints(vectors);
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.16, gapSize: 0.12 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geometry, material);
  if (dashed) line.computeLineDistances();
  return line;
}

function addTerrainFeatureTube(
  THREE: ThreeApi,
  points: Array<{ x: number; z: number }>,
  color: number,
  radius: number,
  opacity: number,
  yOffset: number
) {
  const vectors = points.map((point) => new THREE.Vector3(point.x, terrainHeight(point.x, point.z) + yOffset, point.z));
  const curve = new THREE.CatmullRomCurve3(vectors);
  const geometry = new THREE.TubeGeometry(curve, Math.max(24, points.length * 3), radius, 6, false);
  const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.42, transparent: true, opacity, roughness: 0.54, metalness: 0.15 });
  const tube = new THREE.Mesh(geometry, material);
  tube.receiveShadow = true;
  return tube;
}

function addProvinceTerrain(
  THREE: ThreeApi,
  province: ProvinceShape,
  color: number,
  toWorldPoint: (point: { x: number; y: number }) => { x: number; y: number; z: number }
) {
  const points = province.polygon.map(toWorldPoint);
  const contour = points.map((point) => new THREE.Vector2(point.x, point.z));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, index) => {
    positions[index * 3] = point.x;
    positions[index * 3 + 1] = point.y + 0.018;
    positions[index * 3 + 2] = point.z;
  });
  const indices: number[] = [];
  triangles.forEach((triangle) => {
    const [a, b, c] = triangle;
    if (a !== undefined && b !== undefined && c !== undefined) indices.push(a, b, c);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity: 0.08,
      metalness: 0.04,
      roughness: 0.98,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  mesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(mesh);
  group.userData.provinceId = province.nodeId;
  return group;
}

function addRegionBoundary(
  THREE: ThreeApi,
  outline: Array<{ x: number; y: number }>,
  color: number,
  toWorldPoint: (point: { x: number; y: number }) => { x: number; y: number; z: number }
) {
  if (outline.length < 3) return null;
  const path: Array<{ x: number; y: number }> = [];
  const closed = [...outline, outline[0]];
  for (let index = 0; index < closed.length - 1; index += 1) {
    const a = closed[index];
    const b = closed[index + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    path.push(a);
    for (let step = 1; step < 4; step += 1) {
      const t = step / 4;
      const wave = Math.sin((index + 1) * 1.7 + step * 1.9) * 0.34;
      path.push({ x: a.x + dx * t + nx * wave, y: a.y + dy * t + ny * wave });
    }
  }
  path.push(outline[0]);
  const points = path.map((point) => {
    const world = toWorldPoint(point);
    return new THREE.Vector3(world.x, world.y + 0.07, world.z);
  });
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineDashedMaterial({
    color,
    transparent: true,
    opacity: 0.22,
    dashSize: 0.3,
    gapSize: 0.18,
  });
  const line = new THREE.Line(geometry, material);
  line.computeLineDistances();
  return line;
}

function addNodeModel(THREE: ThreeApi, node: GameState['nodes'][number], color: number) {
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.32 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc8d7e8, metalness: 0.62, roughness: 0.24 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x172333, metalness: 0.82, roughness: 0.24 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x76e4ff, emissive: 0x0b6b91, emissiveIntensity: 1.35, metalness: 0.32, roughness: 0.18 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 2.2 });
  const kind = node.nodeKind ?? (node.commerceLv >= 4 ? 'city' : 'outpost');
  const add = (geometry: import('three').BufferGeometry, material: import('three').Material, position: [number, number, number], rotation?: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    group.add(mesh);
    return mesh;
  };

  if (kind === 'city') {
    add(new THREE.BoxGeometry(1.52, 0.12, 1.28), dark, [0, 0.06, 0]);
    add(new THREE.BoxGeometry(1.32, 0.06, 1.08), trim, [0, 0.15, 0]);
    add(new THREE.BoxGeometry(0.34, 0.5, 0.32), body, [-0.42, 0.4, -0.3]);
    add(new THREE.BoxGeometry(0.26, 0.34, 0.28), body, [0.12, 0.32, -0.34]);
    add(new THREE.BoxGeometry(0.3, 0.42, 0.28), body, [0.44, 0.36, 0.24]);
    add(new THREE.BoxGeometry(0.22, 0.28, 0.26), body, [-0.34, 0.28, 0.35]);
    add(new THREE.BoxGeometry(0.62, 0.68, 0.4), trim, [0.02, 0.5, 0.04]);
    add(new THREE.BoxGeometry(0.5, 0.08, 0.06), glass, [0.02, 0.53, -0.18]);
    add(new THREE.BoxGeometry(0.08, 0.56, 0.08), glass, [0.02, 0.92, 0.04]);
    add(new THREE.SphereGeometry(0.085, 10, 8), glow, [0.02, 1.23, 0.04]);
    for (const [x, z] of [[-0.6, -0.46], [0.6, -0.46], [-0.6, 0.46], [0.6, 0.46]]) {
      add(new THREE.BoxGeometry(0.1, 0.28, 0.1), dark, [x, 0.23, z]);
      add(new THREE.BoxGeometry(0.16, 0.035, 0.16), glow, [x, 0.4, z]);
    }
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2;
      const x = Math.cos(angle) * 0.78;
      const z = Math.sin(angle) * 0.78;
      add(new THREE.BoxGeometry(0.18, 0.18, 0.26), body, [x, 0.16, z], [0, -angle, 0]);
      add(new THREE.BoxGeometry(0.04, 0.08, 0.16), glass, [x + Math.cos(angle) * 0.1, 0.28, z + Math.sin(angle) * 0.1], [0, -angle, 0]);
    }
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(angle) * 0.42;
      const z = Math.sin(angle) * 0.42;
      add(new THREE.BoxGeometry(0.06, 0.035, 0.55), trim, [x, 0.17, z], [0, -angle, 0]);
    }
  } else if (kind === 'fortress') {
    add(new THREE.BoxGeometry(1.22, 0.12, 1.02), dark, [0, 0.06, 0]);
    add(new THREE.BoxGeometry(1.02, 0.3, 0.78), body, [0, 0.25, 0]);
    add(new THREE.BoxGeometry(1.04, 0.1, 0.08), trim, [0, 0.46, -0.37]);
    add(new THREE.BoxGeometry(1.04, 0.1, 0.08), trim, [0, 0.46, 0.37]);
    for (const [x, z] of [[-0.39, -0.3], [0.39, -0.3], [-0.39, 0.3], [0.39, 0.3]]) {
      add(new THREE.BoxGeometry(0.18, 0.66, 0.18), trim, [x, 0.46, z]);
      add(new THREE.BoxGeometry(0.22, 0.08, 0.22), glow, [x, 0.83, z]);
    }
    add(new THREE.BoxGeometry(0.2, 0.3, 0.06), glass, [0, 0.25, -0.37]);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), glass, [0.12, 0.72, 0.02]);
    add(new THREE.SphereGeometry(0.08, 10, 8), glow, [0.12, 1.04, 0.02]);
  } else if (kind === 'ruins') {
    add(new THREE.CylinderGeometry(0.7, 0.78, 0.1, 14), dark, [0, 0.05, 0]);
    add(new THREE.TorusGeometry(0.48, 0.09, 8, 22), trim, [0, 0.2, 0], [Math.PI / 2, 0.22, 0]);
    add(new THREE.ConeGeometry(0.18, 0.5, 7), glow, [0, 0.43, 0]);
    add(new THREE.BoxGeometry(0.13, 0.46, 0.13), body, [-0.38, 0.3, 0.08], [0.1, 0.1, -0.28]);
    add(new THREE.BoxGeometry(0.13, 0.36, 0.13), trim, [0.33, 0.25, -0.1], [-0.12, 0.08, 0.24]);
    add(new THREE.BoxGeometry(0.16, 0.24, 0.16), body, [0.1, 0.17, 0.38], [0, 0.4, 0]);
  } else if (kind === 'resource') {
    add(new THREE.CylinderGeometry(0.76, 0.86, 0.12, 18), dark, [0, 0.06, 0]);
    add(new THREE.TorusGeometry(0.45, 0.08, 8, 22), body, [0, 0.14, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(0.15, 0.18, 0.52, 12), trim, [-0.32, 0.35, -0.12]);
    add(new THREE.CylinderGeometry(0.13, 0.16, 0.42, 12), trim, [0.02, 0.3, -0.2]);
    add(new THREE.ConeGeometry(0.17, 0.72, 7), glow, [0.3, 0.42, 0.18], [0, 0, -0.14]);
    add(new THREE.BoxGeometry(0.56, 0.07, 0.1), body, [0, 0.25, 0.36], [0, 0.12, 0]);
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.52, 8), glass, [0.28, 0.72, 0.18]);
  } else {
    add(new THREE.CylinderGeometry(0.58, 0.7, 0.12, 16), dark, [0, 0.06, 0]);
    add(new THREE.BoxGeometry(0.64, 0.18, 0.48), body, [0, 0.2, 0]);
    add(new THREE.CylinderGeometry(0.035, 0.045, 0.78, 8), trim, [0, 0.68, 0]);
    add(new THREE.SphereGeometry(0.1, 10, 8), glow, [0, 1.08, 0]);
    add(new THREE.SphereGeometry(0.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, [0.18, 0.58, 0.05], [0.18, 0, -0.35]);
    add(new THREE.BoxGeometry(0.34, 0.035, 0.18), glass, [-0.3, 0.34, 0.18], [0.05, 0.2, -0.08]);
    add(new THREE.BoxGeometry(0.34, 0.035, 0.18), glass, [-0.3, 0.34, -0.18], [-0.05, -0.18, 0.08]);
  }

  group.userData.nodeId = node.id;
  group.traverse((child) => {
    child.userData.nodeId = node.id;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

function addNodeSprite(
  THREE: ThreeApi,
  node: GameState['nodes'][number],
  color: number,
  textures: Map<string, import('three').Texture>
) {
  const group = new THREE.Group();
  const kind = node.nodeKind ?? ((node.strategicValue ?? 0) >= 5 || node.commerceLv >= 4 ? 'city' : 'outpost');
  const textureKey = kind === 'city' ? 'city' : kind === 'fortress' ? 'fortress' : kind === 'resource' ? 'resource' : kind === 'ruins' ? 'ruins' : 'outpost';
  const texture = textures.get(textureKey);
  if (!texture) return addNodeModel(THREE, node, color);
  const scale = kind === 'city' ? [2.3, 1.68] : kind === 'fortress' ? [2.05, 1.52] : kind === 'resource' ? [1.7, 1.26] : kind === 'ruins' ? [1.78, 1.3] : [1.42, 1.06];
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.98 }));
  sprite.scale.set(scale[0], scale[1], 1);
  sprite.position.set(0, scale[1] * 0.36, 0);
  sprite.center.set(0.5, 0.18);
  group.add(sprite);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(kind === 'city' ? 1.02 : 0.72, 0.02, 8, 48),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.035;
  group.add(ring);
  group.userData.nodeId = node.id;
  group.traverse((child) => { child.userData.nodeId = node.id; });
  return group;
}

function normalizeAssetModel(THREE: ThreeApi, source: import('three').Object3D, targetSize: number) {
  const model = source.clone(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetSize / maxDimension;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((material) => {
        if ('color' in material && material.color instanceof THREE.Color) {
          material.color.lerp(new THREE.Color(0x574f49), 0.68);
        }
        if ('metalness' in material) material.metalness = Math.min(0.62, Number(material.metalness) || 0);
        if ('roughness' in material) material.roughness = Math.max(0.42, Number(material.roughness) || 0.42);
      });
    }
  });
  return model;
}

function addNodeAssetModel(
  THREE: ThreeApi,
  node: GameState['nodes'][number],
  color: number,
  catalog: Map<string, import('three').Object3D>,
  textures: Map<string, import('three').Texture>
) {
  const group = new THREE.Group();
  const kind = node.nodeKind ?? ((node.strategicValue ?? 0) >= 5 || node.commerceLv >= 4 ? 'city' : 'outpost');
  const factionGlow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 });
  const addAsset = (name: string, targetSize: number, position: [number, number, number], rotationY = 0) => {
    const source = catalog.get(name);
    if (!source) return;
    const model = normalizeAssetModel(THREE, source, targetSize * 0.28);
    model.position.x += position[0];
    model.position.y += position[1];
    model.position.z += position[2];
    model.rotation.y = rotationY;
    group.add(model);
  };

  if (kind === 'city') {
    addAsset('platform_large', 2.45, [0, 0, 0]);
    addAsset('hangar_largeA', 2.35, [0, 0.06, 0]);
    addAsset('hangar_roundGlass', 1.1, [-0.72, 0.12, 0.26], 0.5);
    addAsset('structure_detailed', 0.9, [0.72, 0.12, -0.28], -0.7);
    addAsset('satelliteDish_detailed', 0.72, [0.64, 0.18, 0.48], -0.6);
    addAsset('pipe_ringHigh', 0.66, [-0.56, 0.18, -0.46], 0.3);
  } else if (kind === 'fortress') {
    addAsset('platform_high', 2.12, [0, 0, 0]);
    addAsset('structure_closed', 1.78, [0, 0.08, 0]);
    addAsset('turret_double', 0.72, [-0.62, 0.18, 0.46], 0.2);
    addAsset('turret_double', 0.72, [0.58, 0.18, -0.44], Math.PI + 0.2);
    addAsset('satelliteDish_large', 0.78, [0.52, 0.2, 0.46], -0.55);
  } else if (kind === 'resource') {
    addAsset('platform_low', 1.84, [0, 0, 0]);
    addAsset('machine_generatorLarge', 1.22, [-0.2, 0.08, -0.02]);
    addAsset('machine_barrelLarge', 0.64, [0.62, 0.1, 0.32], 0.4);
    addAsset('machine_barrelLarge', 0.64, [0.56, 0.1, -0.34], -0.2);
    addAsset('pipe_straight', 0.85, [-0.55, 0.15, 0.35], Math.PI / 2);
  } else if (kind === 'ruins') {
    addAsset('craterLarge', 1.96, [0, 0, 0]);
    addAsset('rock_largeA', 0.62, [-0.55, 0.08, 0.34], 0.4);
    addAsset('rock_largeA', 0.54, [0.52, 0.06, -0.32], -0.8);
    addAsset('structure', 0.72, [0, 0.12, 0], 0.35);
  } else {
    addAsset('platform_low', 1.52, [0, 0, 0]);
    addAsset('structure', 1.0, [0, 0.08, 0]);
    addAsset('satelliteDish', 0.72, [0.34, 0.2, 0.24], -0.55);
    addAsset('rover', 0.52, [-0.38, 0.1, -0.28], 0.55);
  }

  const textureKey = kind === 'city'
    ? 'city'
    : kind === 'fortress' ? 'fortress'
      : kind === 'resource' ? 'resource'
        : kind === 'ruins' ? 'ruins' : 'outpost';
  const landmarkTexture = textures.get(textureKey);
  if (landmarkTexture) {
    const hero = new THREE.Mesh(
      new THREE.PlaneGeometry(kind === 'city' ? 1.7 : 1.38, kind === 'city' ? 1.14 : 0.98),
      new THREE.MeshBasicMaterial({ map: landmarkTexture, transparent: true, opacity: 0.98, depthWrite: false, side: THREE.DoubleSide })
    );
    hero.position.set(0, kind === 'city' ? 0.62 : 0.52, -0.06);
    hero.rotation.y = Math.PI;
    group.add(hero);
  }

  const ring = new THREE.Mesh(new THREE.TorusGeometry(kind === 'city' ? 0.98 : 0.72, 0.018, 8, 48), factionGlow);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.035;
  group.add(ring);
  group.scale.setScalar(0.58);
  group.userData.nodeId = node.id;
  group.traverse((child) => { child.userData.nodeId = node.id; });
  return group;
}

export const Strategic3DMap: React.FC<Strategic3DMapProps> = ({ state, selectedNodeId, onSelectNode }) => {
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
      scene.background = new THREE.Color(0x08111c);
      scene.fog = new THREE.Fog(0x08111c, 32, 86);
      const camera = new THREE.OrthographicCamera(-12, 12, 10, -10, 0.1, 120);
      camera.position.set(0, 32, 0.01);
      camera.lookAt(0, 0, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      mount.appendChild(renderer.domElement);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.enablePan = false;
      controls.enableRotate = false;
      controls.minZoom = 0.86;
      controls.maxZoom = 1.32;
      controls.target.set(0, 0, 0);

      scene.add(new THREE.HemisphereLight(0x9ecbff, 0x25120d, 2.4));
      const sun = new THREE.DirectionalLight(0xffd4a3, 3.2);
      sun.position.set(-5, 12, 6);
      sun.castShadow = true;
      scene.add(sun);
      const blueFill = new THREE.PointLight(0x38bdf8, 18, 18);
      blueFill.position.set(7, 4, -6);
      scene.add(blueFill);

      const terrainTexture = await new THREE.TextureLoader().loadAsync('/art/mars_campaign_map_detailed.png');
      terrainTexture.wrapS = THREE.RepeatWrapping;
      terrainTexture.wrapT = THREE.RepeatWrapping;
      terrainTexture.repeat.set(1, 1);
      terrainTexture.colorSpace = THREE.SRGBColorSpace;
      const landmarkTextureSources: Record<string, string> = {
        city: '/art/city_dome_realistic.png',
        fortress: '/art/fortress_surface_realistic_v2.png',
        resource: '/art/resource_mine_realistic_v2.png',
        ruins: '/art/ruins_ring_realistic_v2.png',
        outpost: '/art/outpost_watchtower_realistic_v2.png',
      };
      const landmarkTextures = new Map<string, import('three').Texture>();
      const landmarkLoader = new THREE.TextureLoader();
      await Promise.all(Object.entries(landmarkTextureSources).map(async ([key, path]) => {
        try {
          const texture = await landmarkLoader.loadAsync(path);
          texture.colorSpace = THREE.SRGBColorSpace;
          landmarkTextures.set(key, texture);
        } catch {
          // Procedural models remain available if an image asset is unavailable.
        }
      }));
      // The actual strategic theater is intentionally larger than the visible
      // camera frame. This keeps the map feeling like a continental landmass
      // and prevents a hard rectangular edge from ever entering the view.
      const groundGeometry = new THREE.PlaneGeometry(46, 39, 128, 104);
      const positions = groundGeometry.attributes.position;
      const terrainColors = new Float32Array(positions.count * 3);
      for (let i = 0; i < positions.count; i += 1) {
        const x = positions.getX(i);
        const z = positions.getY(i);
        const height = terrainHeight(x, z);
        positions.setZ(i, height);
        const color = terrainColor(THREE, height, x, z);
        terrainColors[i * 3] = color.r;
        terrainColors[i * 3 + 1] = color.g;
        terrainColors[i * 3 + 2] = color.b;
      }
      positions.needsUpdate = true;
      groundGeometry.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
      groundGeometry.computeVertexNormals();
      const ground = new THREE.Mesh(
        groundGeometry,
        new THREE.MeshStandardMaterial({ map: terrainTexture, color: 0xb56d4f, metalness: 0.02, roughness: 0.96, side: THREE.DoubleSide })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      // Geographic cues are embedded into the surface itself. The raised north
      // ridge, central river and western canyon make political borders read as
      // terrain boundaries instead of floating UI lines.
      const ridgePoints = Array.from({ length: 37 }, (_, index) => {
        const x = -12.8 + index * 0.7;
        return { x, z: -4.25 + Math.sin(x * 0.42) * 0.62 };
      });
      scene.add(addTerrainFeatureLine(THREE, ridgePoints, 0xf0bb83, 0.78, 0.085, true));
      scene.add(addTerrainFeatureLine(THREE, ridgePoints.map((point) => ({ x: point.x, z: point.z + 0.18 })), 0x4a241f, 0.62, 0.06));
      scene.add(addTerrainFeatureTube(THREE, ridgePoints, 0x7a4232, 0.045, 0.58, 0.04));

      const riverPoints = Array.from({ length: 45 }, (_, index) => {
        const x = -12.8 + index * 0.58;
        return { x, z: 0.48 + Math.sin(x * 0.55) * 0.46 + Math.sin(x * 1.15) * 0.1 };
      });
      scene.add(addTerrainFeatureLine(THREE, riverPoints, 0x74e7ff, 0.9, 0.09));
      scene.add(addTerrainFeatureLine(THREE, riverPoints.map((point) => ({ x: point.x, z: point.z + 0.09 })), 0x123d4b, 0.72, 0.075));
      scene.add(addTerrainFeatureTube(THREE, riverPoints, 0x1a8eae, 0.045, 0.9, 0.06));

      const canyonPoints = Array.from({ length: 31 }, (_, index) => {
        const z = -7.4 + index * 0.5;
        return { x: -8.55 + Math.sin(z * 0.7) * 0.5, z };
      });
      scene.add(addTerrainFeatureLine(THREE, canyonPoints, 0xe3ad7f, 0.48, 0.06, true));
      scene.add(addTerrainFeatureTube(THREE, canyonPoints, 0x402a2b, 0.07, 0.42, 0.03));

      const grid = new THREE.GridHelper(46, 92, 0x64748b, 0x1e293b);
      grid.position.y = 0.015;
      grid.material.transparent = true;
      grid.material.opacity = 0.035;
      scene.add(grid);

      const nodeGroups: Object3D[] = [];
      const nodePositions = new Map<string, Vector3>();
      const toWorld = (node: GameState['nodes'][number]) => {
        const x = (node.x / 1024 - 0.5) * 31.5;
        const z = (node.y / 576 - 0.5) * 25.6;
        return new THREE.Vector3(x, terrainHeight(x, z), z);
      };

      const toWorldPoint = (point: { x: number; y: number }) => {
        const x = (point.x / 1024 - 0.5) * 31.5;
        const z = (point.y / 576 - 0.5) * 25.6;
        return { x, y: terrainHeight(x, z), z };
      };


      // Provinces are actual terrain meshes now. Their borders follow the same
      // height field as the ground so the political map reads as one surface.
      const provinces = buildAllProvinceShapes(state.nodes);
      for (const node of state.nodes) {
        const province = provinces[node.id];
        if (!province) continue;
        const faction = state.factions.find((f) => f.id === node.ownerId);
        const region = node.regionId ? MARS_REGIONS[node.regionId] : undefined;
        const provinceColor = new THREE.Color(faction?.color ?? region?.color ?? '#64748b').getHex();
        scene.add(addProvinceTerrain(THREE, province, provinceColor, toWorldPoint));
      }
      const regionOutlines = buildRegionOutlines(state.nodes);
      for (const [regionId, outline] of Object.entries(regionOutlines)) {
        const region = MARS_REGIONS[regionId as keyof typeof MARS_REGIONS];
        const boundary = region ? addRegionBoundary(THREE, outline, new THREE.Color(region.color).getHex(), toWorldPoint) : null;
        if (boundary) scene.add(boundary);
      }

      for (const node of state.nodes) {
        const pos = toWorld(node);
        nodePositions.set(node.id, pos);
        const faction = state.factions.find((f) => f.id === node.ownerId);
        const color = new THREE.Color(faction?.color ?? (node.ownerId === 'neutral' ? '#f59e0b' : '#64748b')).getHex();
        const group = addNodeSprite(THREE, node, color, landmarkTextures);
        const kind = node.nodeKind ?? ((node.strategicValue ?? 0) >= 5 || node.commerceLv >= 4 ? 'city' : 'outpost');
        const settlementScale = kind === 'city'
          ? 1.42 + Math.min(0.34, node.commerceLv * 0.05)
          : kind === 'fortress' ? 1.22
            : kind === 'resource' ? 1.08
              : kind === 'ruins' ? 0.96 : 0.9;
        group.scale.setScalar(settlementScale);
        group.position.copy(pos);
        group.position.y += 0.06;
        if (node.id === selectedNodeId) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.72, 0.035, 8, 40),
            new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95 })
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.04;
          group.add(ring);
        }
        nodeGroups.push(group);
        scene.add(group);
      }

      for (const node of state.nodes) {
        const from = nodePositions.get(node.id);
        if (!from) continue;
        for (const neighborId of node.neighbors.filter((id) => id > node.id)) {
          const to = nodePositions.get(neighborId);
          if (!to) continue;
          const points = [from.clone().setY(from.y + 0.04), to.clone().setY(to.y + 0.04)];
          const geometry = new THREE.BufferGeometry().setFromPoints(points);
          const material = new THREE.LineDashedMaterial({
            color: 0x94a3b8,
            transparent: true,
            opacity: 0.08,
            dashSize: 0.08,
            gapSize: 0.18,
          });
          const line = new THREE.Line(geometry, material);
          line.computeLineDistances();
          scene.add(line);
        }
      }

      for (const fleet of state.fleets) {
        const pos = nodePositions.get(fleet.nodeId);
        if (!pos) continue;
        const ship = new THREE.Mesh(
          new THREE.ConeGeometry(0.18, 0.62, 5),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x075985, emissiveIntensity: 1.5, metalness: 0.7, roughness: 0.22 })
        );
        ship.rotation.x = -Math.PI / 2;
        ship.position.set(pos.x + 0.58, pos.y + 0.72, pos.z - 0.38);
        ship.userData.nodeId = fleet.nodeId;
        scene.add(ship);
      }
      for (const enemy of state.enemyFleets ?? []) {
        const pos = nodePositions.get(enemy.nodeId);
        if (!pos) continue;
        const threat = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.25, 0),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 1.7, metalness: 0.65, roughness: 0.24 })
        );
        threat.position.set(pos.x - 0.55, pos.y + 0.65, pos.z + 0.35);
        scene.add(threat);
      }

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const handlePointer = (event: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects(nodeGroups, true).find((entry) => entry.object.userData.nodeId);
        if (hit?.object.userData.nodeId) onSelectNode(hit.object.userData.nodeId as string);
      };
      renderer.domElement.addEventListener('pointerup', handlePointer);

      let raf = 0;
      const animate = () => {
        raf = requestAnimationFrame(animate);
        nodeGroups.forEach((group, index) => {
          group.position.y += Math.sin(performance.now() * 0.0015 + index) * 0.00016;
        });
        controls.update();
        renderer.render(scene, camera);
      };
      animate();
      const resize = () => {
        const width = Math.max(1, mount.clientWidth);
        const canvasHeight = Math.max(1, mount.clientHeight);
        const aspect = width / canvasHeight;
        const viewHeight = 20;
        camera.left = -viewHeight * aspect * 0.5;
        camera.right = viewHeight * aspect * 0.5;
        camera.top = viewHeight * 0.5;
        camera.bottom = -viewHeight * 0.5;
        camera.updateProjectionMatrix();
        renderer.setSize(width, canvasHeight);
      };
      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      resize();
      cleanup = () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        renderer.domElement.removeEventListener('pointerup', handlePointer);
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
            obj.geometry.dispose();
            const material = obj.material;
            if (Array.isArray(material)) {
              material.forEach((mat) => {
                if (mat.map) mat.map.dispose();
                mat.dispose();
              });
            } else {
              if (material.map) material.map.dispose();
              material.dispose();
            }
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
  }, [state, selectedNodeId, onSelectNode]);

  return (
    <div ref={mountRef} style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, rgba(70,37,25,.72), rgba(5,9,16,.98) 78%)' }}>
      <div style={{ position: 'absolute', left: 14, top: 14, zIndex: 2, pointerEvents: 'none' }}>
        <span className="tag warn">STRATEGIC MAP // 火星大陆战区</span>
      </div>
      <div className="muted" style={{ position: 'absolute', right: 14, bottom: 12, zIndex: 2, fontSize: 'var(--fs-xs)', pointerEvents: 'none' }}>
        俯视地形 · 滚轮缩放 · 点击据点选中
      </div>
      <div style={{ position: 'absolute', left: 14, bottom: 12, zIndex: 2, pointerEvents: 'none', color: 'rgba(226,232,240,.78)', fontSize: '10px', letterSpacing: '.12em', textTransform: 'uppercase' }}>
        <div style={{ color: '#f59e0b', fontWeight: 700 }}>Mars Surface Theater</div>
        <div>大陆级战区 · 约 6,800 km 战区跨度</div>
      </div>
      {renderError && (
        <div className="card" style={{ position: 'absolute', inset: 16, display: 'grid', placeItems: 'center', background: 'rgba(9,11,16,.88)' }}>
          <span className="muted">当前设备无法启用 WebGL，请切回 2D 星图。</span>
        </div>
      )}
    </div>
  );
};
