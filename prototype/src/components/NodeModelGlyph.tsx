import React from 'react';
import { StarNode } from '../types';

interface NodeModelGlyphProps {
  kind: NonNullable<StarNode['nodeKind']>;
  color: string;
  selected?: boolean;
  scale?: number;
}

/**
 * Small isometric-style landmark models. They stay vector based so every node
 * remains crisp while zooming and can be recoloured by its owning faction.
 */
export const NodeModelGlyph: React.FC<NodeModelGlyphProps> = ({ kind, color, selected = false, scale = 1 }) => {
  const edge = selected ? '#fff7ed' : color;
  const dark = '#0b1220';
  const steel = '#334155';
  const glass = '#38bdf8';
  const shadow = 'rgba(2,6,23,0.72)';

  return (
    <g transform={`translate(0,-7) scale(${scale})`}>
      <ellipse cx="0" cy="23" rx="31" ry="7" fill={shadow} />

      {kind === 'city' && (
        <g stroke={edge} strokeWidth="1.25" strokeLinejoin="round">
          <path d="M-30 18V3l8-5v-10l10-6 12 5v-7h10v8l12 5v10l8 5v15z" fill={dark} />
          <path d="M-22 2l10-5 12 4v17h-22zM8-2l11 4v16H8z" fill={steel} />
          <path d="M-18 3h4v7h-4zM-8 0h4v10h-4zM12 2h4v8h-4zM22 5h4v6h-4z" fill={glass} stroke="none" />
          <path d="M-15-8h30l-4-10h-22z" fill={color} opacity="0.72" />
          <circle cx="0" cy="-13" r="3.2" fill="#fde047" stroke="none" />
        </g>
      )}

      {kind === 'fortress' && (
        <g stroke={edge} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M-31 19V-1l7-5v-10h8v6h7v-9h8v9h7v-6h8v10l7 5v20z" fill={dark} />
          <path d="M-24 0h48v19h-48z" fill={steel} />
          <path d="M-14 0v19M0 0v19M14 0v19" stroke="#64748b" />
          <path d="M-21 8h8v5h-8zM13 8h8v5h-8z" fill="#ef4444" stroke="none" />
          <path d="M-4 19v-13h8v13z" fill="#f59e0b" />
          <path d="M-27-8l27-10 27 10" fill="none" stroke={color} strokeWidth="2.4" />
        </g>
      )}

      {kind === 'ruins' && (
        <g stroke={edge} strokeWidth="1.35" strokeLinejoin="round">
          <path d="M-30 19l4-35 9 6 8-12 8 14 12-6 8 33z" fill={dark} />
          <path d="M-19 16V-4q0-10 9-10t9 10v20M2 16V-2q0-8 8-8t8 8v18" fill="none" stroke="#a78bfa" strokeWidth="4" />
          <path d="M-24 6h8M15 3h8M-5-19h10" stroke="#f59e0b" />
          <circle cx="0" cy="-3" r="3" fill="#c4b5fd" stroke="none" />
        </g>
      )}

      {kind === 'resource' && (
        <g stroke={edge} strokeWidth="1.35" strokeLinejoin="round">
          <path d="M-32 19l8-12 9 3 8-16 9 4 8-13 12 13 10 11 7 14z" fill="#2b2115" />
          <path d="M-22 18l8-27h9l7 27z" fill="#b45309" />
          <path d="M-11-9h19M-9-2h17M-7 5h15" stroke="#fde047" strokeWidth="1.8" />
          <path d="M-27-5h8v-15h8v15h8" fill="none" stroke="#f97316" strokeWidth="3" />
          <circle cx="-15" cy="-22" r="3" fill="#38bdf8" stroke="none" />
        </g>
      )}

      {kind === 'outpost' && (
        <g stroke={edge} strokeWidth="1.35" strokeLinejoin="round">
          <path d="M-28 19V2l8-6v-8h12v6h16v-6h12v8l8 6v17z" fill={dark} />
          <path d="M-17 18V4h34v14z" fill={steel} />
          <path d="M-11 18V7h7v11M4 18V7h7v11" fill="#38bdf8" stroke="none" />
          <path d="M0 4V-23M-11-18h22M-7-13h14" stroke="#f59e0b" />
          <circle cx="0" cy="-26" r="3" fill="#22d3ee" stroke="none" />
        </g>
      )}
    </g>
  );
};

