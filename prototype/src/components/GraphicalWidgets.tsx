import React from 'react';
import { getBuildingDef } from '../data/policies';
import { EnvironmentType, Pilot } from '../types';

interface BaseDistrictSchematicProps {
  env: EnvironmentType;
  nodeName: string;
  buildings: string[];
  garrisonCount: number;
  onClickEmptySlot: () => void;
  onDemolishSlot: (slotIdx: number) => void;
}

const SLOT_COORDS = [
  { x: 115, y: 78, code: 'SEC-01' },
  { x: 345, y: 78, code: 'SEC-02' },
  { x: 115, y: 186, code: 'SEC-03' },
  { x: 345, y: 186, code: 'SEC-04' },
];

function renderBuildingVector(buildingId: string) {
  switch (buildingId) {
    case 'bld_trade':
      return (
        <g>
          {/* Geodesic Trade Dome + Landing Pad */}
          <path d="M -26 10 A 26 22 0 0 1 26 10 Z" fill="#1e3a5f" stroke="#facc15" strokeWidth="1.8" />
          <path d="M -14 10 A 14 22 0 0 1 14 10" fill="none" stroke="#38bdf8" strokeWidth="1" />
          <line x1="-26" y1="10" x2="26" y2="10" stroke="#facc15" strokeWidth="2" />
          <circle cx="0" cy="-2" r="4" fill="#fde047" />
        </g>
      );
    case 'bld_mine':
      return (
        <g>
          {/* Deep Mining Derrick Tower */}
          <polygon points="-18,14 -8,-18 8,-18 18,14" fill="none" stroke="#38bdf8" strokeWidth="2" />
          <line x1="-13" y1="-2" x2="13" y2="-2" stroke="#94a3b8" strokeWidth="1.5" />
          <line x1="0" y1="-22" x2="0" y2="18" stroke="#f59e0b" strokeWidth="3" />
          <polygon points="-6,14 6,14 0,22" fill="#f59e0b" />
        </g>
      );
    case 'bld_factory':
      return (
        <g>
          {/* Mecha Assembly Gantry Crane */}
          <rect x="-24" y="-12" width="48" height="26" rx="2" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.8" />
          <line x1="-24" y1="-2" x2="24" y2="-2" stroke="#fb923c" strokeWidth="2" />
          <rect x="-9" y="-18" width="18" height="8" fill="#ea580c" />
          <rect x="-8" y="2" width="16" height="12" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
        </g>
      );
    case 'bld_relic_dig':
      return (
        <g>
          {/* Glowing Ancient Relic Excavation Pit */}
          <circle cx="0" cy="0" r="21" fill="#1c1108" stroke="#f59e0b" strokeWidth="2" strokeDasharray="5 3" />
          <circle cx="0" cy="0" r="12" fill="rgba(245,158,11,0.25)" stroke="#fde047" strokeWidth="1.6" />
          <polygon points="0,-9 8,5 -8,5" fill="#fde047" />
        </g>
      );
    case 'bld_clinic':
      return (
        <g>
          {/* Cybernetic Bio-Clinic Pod */}
          <rect x="-22" y="-14" width="44" height="28" rx="6" fill="#0f2937" stroke="#38bdf8" strokeWidth="1.8" />
          <rect x="-4" y="-10" width="8" height="20" fill="#10b981" />
          <rect x="-10" y="-4" width="20" height="8" fill="#10b981" />
        </g>
      );
    case 'bld_intel':
      return (
        <g>
          {/* Satellite Dish Radar Array */}
          <path d="M -18 -8 Q 0 12 18 -8" fill="none" stroke="#c084fc" strokeWidth="2.5" />
          <line x1="0" y1="2" x2="0" y2="-16" stroke="#e2e8f0" strokeWidth="2" />
          <circle cx="0" cy="-16" r="3.5" fill="#38bdf8" />
          <path d="M -10 -18 A 14 14 0 0 1 10 -18" fill="none" stroke="#38bdf8" strokeWidth="1.4" />
          <rect x="-10" y="8" width="20" height="6" fill="#334155" />
        </g>
      );
    case 'bld_turret':
      return (
        <g>
          {/* Twin Railgun Defense Battery */}
          <circle cx="0" cy="4" r="14" fill="#3f1d1d" stroke="#ef4444" strokeWidth="2" />
          <line x1="-5" y1="2" x2="-5" y2="-20" stroke="#f8fafc" strokeWidth="3.5" />
          <line x1="5" y1="2" x2="5" y2="-20" stroke="#f8fafc" strokeWidth="3.5" />
          <circle cx="0" cy="4" r="5" fill="#ef4444" />
        </g>
      );
    default:
      return (
        <g>
          {/* Mercenary Barracks Hangar */}
          <polygon points="-24,14 -24,-6 0,-18 24,-6 24,14" fill="#1e293b" stroke="#10b981" strokeWidth="1.8" />
          <rect x="-10" y="0" width="20" height="14" fill="#090d14" stroke="#34d399" strokeWidth="1.2" />
        </g>
      );
  }
}

export const BaseDistrictSchematic: React.FC<BaseDistrictSchematicProps> = ({
  env,
  nodeName,
  buildings,
  garrisonCount,
  onClickEmptySlot,
  onDemolishSlot,
}) => {
  const bgTint = env === 'mars' ? '#1c110c' : env === 'orbit' ? '#0b1424' : '#130e1f';
  const ringColor = env === 'mars' ? '#ea580c' : env === 'orbit' ? '#38bdf8' : '#a855f7';

  return (
    <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(71,85,105,0.7)' }}>
      <svg viewBox="0 0 460 258" style={{ width: '100%', display: 'block', background: bgTint, userSelect: 'none' }}>
        <defs>
          <pattern id="baseGrid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="0.8" />
          </pattern>
        </defs>

        <rect width="460" height="258" fill="url(#baseGrid)" />

        {/* Power conduits connecting Central Hub to 4 Districts */}
        {SLOT_COORDS.map((pt, idx) => {
          const built = Boolean(buildings[idx]);
          return (
            <line
              key={pt.code}
              x1="230"
              y1="132"
              x2={pt.x}
              y2={pt.y}
              stroke={built ? '#f59e0b' : '#334155'}
              strokeWidth={built ? 2.5 : 1.4}
              strokeDasharray={built ? undefined : '5 4'}
            />
          );
        })}

        {/* Central Reactor Command Core */}
        <g transform="translate(230, 132)">
          <polygon points="0,-32 28,-16 28,16 0,32 -28,16 -28,-16" fill="#0f172a" stroke={ringColor} strokeWidth="2.4" />
          <circle r="13" fill="rgba(245,158,11,0.2)" stroke="#fde047" strokeWidth="1.5" />
          <text y="3" textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="800">CORE</text>
          <text y="44" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">{nodeName}</text>
          {garrisonCount > 0 && (
            <text y="-38" textAnchor="middle" fill="#34d399" fontSize="10.5" fontWeight="700">
              🛡️ 驻守 {garrisonCount} 台机甲
            </text>
          )}
        </g>

        {/* 4 District Pads */}
        {SLOT_COORDS.map((pt, idx) => {
          const bId = buildings[idx];
          const def = bId ? getBuildingDef(bId) : null;

          return (
            <g
              key={pt.code}
              transform={`translate(${pt.x}, ${pt.y})`}
              onClick={() => {
                if (!def) onClickEmptySlot();
              }}
              style={{ cursor: def ? 'default' : 'pointer' }}
            >
              <polygon
                points="-64,-34 52,-34 64,-22 64,34 -52,34 -64,22"
                fill={def ? 'rgba(17, 24, 39, 0.92)' : 'rgba(15, 23, 42, 0.55)'}
                stroke={def ? '#f59e0b' : '#475569'}
                strokeWidth={def ? 1.8 : 1.3}
                strokeDasharray={def ? undefined : '5 4'}
              />
              <text x="-54" y="-21" fill="#64748b" fontSize="8.5" fontWeight="700">
                {pt.code}
              </text>

              {def ? (
                <>
                  <g transform="translate(0, -4) scale(0.85)">{renderBuildingVector(def.id)}</g>
                  <text y="26" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="700">
                    {def.name}
                  </text>
                  {/* Small Demolish X corner trigger */}
                  <g
                    transform="translate(49, -22)"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDemolishSlot(idx);
                    }}
                  >
                    <circle r="8.5" fill="#450a0a" stroke="#ef4444" strokeWidth="1" />
                    <text y="3.5" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="800">
                      ×
                    </text>
                  </g>
                </>
              ) : (
                <>
                  <circle cy="-4" r="12" fill="none" stroke="#475569" strokeWidth="1.5" strokeDasharray="3 3" />
                  <text y="1" textAnchor="middle" fill="#94a3b8" fontSize="16" fontWeight="700">+</text>
                  <text y="24" textAnchor="middle" fill="#64748b" fontSize="10">点击兴建建筑</text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

interface PilotAvatarBadgeProps {
  pilot: Pilot;
  size?: number;
}

export const PilotAvatarBadge: React.FC<PilotAvatarBadgeProps> = ({ pilot, size = 56 }) => {
  if (pilot.id === 'p_mira') {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 6,
          overflow: 'hidden',
          border: '2px solid #f59e0b',
          flexShrink: 0,
        }}
      >
        <img src="/art/adjutant_mira.jpg" alt={pilot.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    );
  }

  const visorColor =
    pilot.isPrisonerOf
      ? '#ef4444'
      : pilot.neuralTier >= 3
      ? '#f59e0b'
      : pilot.role === 'ace'
      ? '#e879f9'
      : pilot.role === 'commander'
      ? '#38bdf8'
      : '#10b981';

  const bgGrad =
    pilot.isPrisonerOf
      ? '#2a1215'
      : pilot.role === 'ace'
      ? '#1d1329'
      : '#111a28';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={{
        flexShrink: 0,
        borderRadius: 6,
        border: `2px solid ${visorColor}`,
        background: bgGrad,
        display: 'block',
      }}
    >
      {/* Subtle tactical scan grid */}
      <line x1="0" y1="32" x2="64" y2="32" stroke="rgba(255,255,255,0.06)" />
      <line x1="32" y1="0" x2="32" y2="64" stroke="rgba(255,255,255,0.06)" />

      {/* Pilot Suit Shoulders */}
      <path d="M 8 64 L 14 46 L 50 46 L 56 64 Z" fill="#1e293b" stroke={visorColor} strokeWidth="1.5" />
      <line x1="22" y1="46" x2="26" y2="64" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
      <line x1="42" y1="46" x2="38" y2="64" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />

      {/* Sci-Fi Pilot Helmet Silhouette */}
      <path d="M 18 32 C 18 14, 46 14, 46 32 L 43 44 L 21 44 Z" fill="#334155" stroke="#cbd5e1" strokeWidth="1.4" />
      {/* Glowing Tactical Visor */}
      <polygon points="21,26 43,26 40,34 24,34" fill={visorColor} opacity="0.92" />
      <line x1="25" y1="29" x2="35" y2="29" stroke="#ffffff" strokeWidth="1.5" opacity="0.7" />

      {/* Neural Tier Glowing Pips at Top-Right */}
      {[0, 1, 2].map((i) => (
        <polygon
          key={i}
          points={`${48 + i * 5},6 ${50 + i * 5},9 ${48 + i * 5},12 ${46 + i * 5},9`}
          fill={i < pilot.neuralTier ? '#fde047' : '#334155'}
        />
      ))}
    </svg>
  );
};

interface StatMeterBarProps {
  label: string;
  value: number;
  max?: number;
  color: string;
}

export const StatMeterBar: React.FC<StatMeterBarProps> = ({ label, value, max = 100, color }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <span className="muted" style={{ width: 34, flexShrink: 0 }}>{label}</span>
    <div className="bar-track" style={{ flex: 1, height: 7 }}>
      <div className="bar-fill" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
    </div>
    <strong style={{ width: 28, textAlign: 'right', fontFamily: 'Consolas, monospace', color, fontSize: 'var(--fs-sm)' }}>
      {value}
    </strong>
  </div>
);
