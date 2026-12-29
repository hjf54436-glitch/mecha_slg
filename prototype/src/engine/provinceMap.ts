import { StarNode } from '../types';

export interface Point2D {
  x: number;
  y: number;
}

export interface ProvinceShape {
  nodeId: string;
  polygon: Point2D[];
  pointsStr: string;
  innerPointsStr: string;
  labelPos: Point2D;
}

// Clip a convex polygon against half-plane: (p - mid) · normal <= 0
function clipPolygonHalfPlane(poly: Point2D[], mid: Point2D, normal: Point2D): Point2D[] {
  if (poly.length === 0) return [];
  const out: Point2D[] = [];
  const dot = (p: Point2D) => (p.x - mid.x) * normal.x + (p.y - mid.y) * normal.y;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = dot(a);
    const db = dot(b);
    const aIn = da <= 0;
    const bIn = db <= 0;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    } else if (!aIn && bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      out.push(b);
    }
  }
  return out;
}

function polygonCentroid(poly: Point2D[]): Point2D {
  if (poly.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

function insetPolygon(poly: Point2D[], amount: number): Point2D[] {
  const c = polygonCentroid(poly);
  return poly.map((p) => {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const len = Math.hypot(dx, dy) || 1;
    const factor = Math.max(0.75, (len - amount) / len);
    return { x: c.x + dx * factor, y: c.y + dy * factor };
  });
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Breaks the mathematical Voronoi straight lines into believable land parcels. */
function organicizePolygon(poly: Point2D[], nodeId: string): Point2D[] {
  if (poly.length < 3) return poly;
  const c = polygonCentroid(poly);
  const seed = stableHash(nodeId);
  return poly.map((p, index) => {
    const wave = Math.sin((seed % 17) * 0.7 + index * 2.17) * 0.07;
    const scale = 0.94 + ((seed >>> ((index % 4) * 8)) & 0xff) / 255 * 0.14 + wave;
    return {
      x: c.x + (p.x - c.x) * scale,
      y: c.y + (p.y - c.y) * (scale + Math.sin(index + seed) * 0.035),
    };
  });
}

function toPointsStr(poly: Point2D[]): string {
  return poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

// One continuous ground theater. The old curved planetary limb and orbital
// sector boundary have been removed so every province is drawn on the same
// surface plane.
const GROUND_THEATER_BOUNDARY: Point2D[] = [
  { x: 12, y: 14 },
  { x: 1008, y: 14 },
  { x: 1012, y: 152 },
  { x: 1006, y: 300 },
  { x: 1012, y: 562 },
  { x: 16, y: 562 },
  { x: 10, y: 408 },
  { x: 16, y: 224 },
];

function buildVoronoiGroup(nodes: StarNode[], boundary: Point2D[]): ProvinceShape[] {
  return nodes.map((site) => {
    let poly = [...boundary];
    for (const other of nodes) {
      if (other.id === site.id) continue;
      const mid = { x: (site.x + other.x) / 2, y: (site.y + other.y) / 2 };
      // Normal pointing FROM site TOWARD other (so points closer to site satisfy dot <= 0)
      const normal = { x: other.x - site.x, y: other.y - site.y };
      poly = clipPolygonHalfPlane(poly, mid, normal);
    }
    poly = organicizePolygon(poly, site.id);
    const inner = insetPolygon(poly, 3.5);
    const centroid = polygonCentroid(poly);
    // Blend site & centroid slightly so icons sit solidly inside the visual province
    const labelPos = {
      x: site.x * 0.72 + centroid.x * 0.28,
      y: site.y * 0.72 + centroid.y * 0.28,
    };
    return {
      nodeId: site.id,
      polygon: poly,
      pointsStr: toPointsStr(poly),
      innerPointsStr: toPointsStr(inner),
      labelPos,
    };
  });
}

export function buildAllProvinceShapes(nodes: StarNode[]): Record<string, ProvinceShape> {
  const shapes = buildVoronoiGroup(nodes, GROUND_THEATER_BOUNDARY);

  const map: Record<string, ProvinceShape> = {};
  for (const s of shapes) {
    map[s.nodeId] = s;
  }
  return map;
}

function convexHull(points: Point2D[]): Point2D[] {
  const unique = [...new Map(points.map((point) => [`${point.x.toFixed(2)}:${point.y.toFixed(2)}`, point])).values()]
    .sort((a, b) => a.x - b.x || a.y - b.y);
  if (unique.length <= 2) return unique;
  const cross = (o: Point2D, a: Point2D, b: Point2D) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point2D[] = [];
  for (const point of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Point2D[] = [];
  for (const point of [...unique].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Clean regional outlines shared by the 2D and 3D strategic maps. */
export function buildRegionOutlines(nodes: StarNode[]): Record<string, Point2D[]> {
  const provinces = buildAllProvinceShapes(nodes);
  const grouped: Record<string, Point2D[]> = {};
  for (const node of nodes) {
    if (!node.regionId || !provinces[node.id]) continue;
    grouped[node.regionId] = [...(grouped[node.regionId] ?? []), ...provinces[node.id].polygon];
  }
  return Object.fromEntries(Object.entries(grouped).map(([regionId, points]) => [regionId, convexHull(points)]));
}
