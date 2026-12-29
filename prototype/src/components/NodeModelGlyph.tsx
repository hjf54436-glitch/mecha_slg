import React from 'react';
import { StarNode } from '../types';

interface NodeModelGlyphProps {
  kind: NonNullable<StarNode['nodeKind']>;
  color: string;
  selected?: boolean;
  scale?: number;
}

const MODEL_ASSETS: Record<NonNullable<StarNode['nodeKind']>, string> = {
  city: '/art/city_dome_realistic_v2.png',
  fortress: '/art/fortress_surface_realistic_v2.png',
  ruins: '/art/ruins_ring_realistic_v2.png',
  outpost: '/art/outpost_watchtower_realistic_v2.png',
  resource: '/art/resource_mine_realistic_v2.png',
};

/** Raster landmark models replace the old geometric placeholder symbols. */
export const NodeModelGlyph: React.FC<NodeModelGlyphProps> = ({ kind, color, selected = false, scale = 1 }) => {
  const asset = MODEL_ASSETS[kind];
  return (
    <g transform={`translate(0,-8) scale(${scale})`}>
      <ellipse cx="0" cy="25" rx="34" ry="7" fill="rgba(2,6,23,0.72)" />
      <image
        href={asset}
        x="-48"
        y="-38"
        width="96"
        height="68"
        preserveAspectRatio="xMidYMid meet"
        opacity={selected ? 1 : 0.92}
        style={{ filter: `drop-shadow(0 0 ${selected ? 6 : 3}px ${color})` }}
      />
      {selected && <rect x="-48" y="-38" width="96" height="68" fill="none" stroke={color} strokeWidth="1.2" strokeDasharray="4 3" opacity="0.85" />}
    </g>
  );
};
