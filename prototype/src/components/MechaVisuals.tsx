import React from 'react';
import { MechLoadout } from '../types';
import { getArmor, getFrame, getThruster, getWeapon } from '../data/parts';

interface MechaPaperDollProps {
  loadout: MechLoadout;
  size?: number;
  overclocked?: boolean;
}

const ARMOR_PALETTE: Record<string, { primary: string; secondary: string; trim: string; eye: string }> = {
  arm_scrap: { primary: '#57534e', secondary: '#44403c', trim: '#a8a29e', eye: '#f59e0b' },
  arm_light_comp: { primary: '#475569', secondary: '#334155', trim: '#94a3b8', eye: '#38bdf8' },
  arm_std_nla: { primary: '#334155', secondary: '#1e293b', trim: '#f59e0b', eye: '#fbbf24' },
  arm_desert_hvy: { primary: '#9a3412', secondary: '#7c2d12', trim: '#fb923c', eye: '#fde047' },
  arm_stealth: { primary: '#18181b', secondary: '#09090b', trim: '#6366f1', eye: '#a855f7' },
  arm_fortress: { primary: '#3f3f46', secondary: '#27272a', trim: '#ef4444', eye: '#f97316' },
  arm_relic_nla: { primary: '#e2e8f0', secondary: '#94a3b8', trim: '#f59e0b', eye: '#ef4444' },
};


const REALISTIC_FRAME_ASSETS: Record<string, string> = {
  frm_asura: '/art/mecha_shura_realistic.png',
  frm_bael: '/art/mecha_shura_realistic.png',
  frm_worker: '/art/mecha_worker_realistic.png',
  frm_spider: '/art/mecha_spider_realistic.png',
  frm_hound: '/art/mecha_hound_realistic.png',
  frm_ironclad: '/art/mecha_hound_realistic.png',
};

const REALISTIC_ARMOR_FILTER: Record<string, string> = {
  arm_scrap: 'saturate(.72) sepia(.2)',
  arm_light_comp: 'saturate(.9) hue-rotate(12deg)',
  arm_std_nla: 'saturate(1.1) contrast(1.06)',
  arm_desert_hvy: 'saturate(1.25) sepia(.42) hue-rotate(-12deg)',
  arm_stealth: 'saturate(.5) brightness(.72) hue-rotate(28deg)',
  arm_fortress: 'saturate(.85) contrast(1.18) hue-rotate(-14deg)',
  arm_relic_nla: 'saturate(1.35) contrast(1.12) hue-rotate(8deg)',
};

interface RealisticMechaPreviewProps {
  loadout: MechLoadout;
  size?: number;
  overclocked?: boolean;
}

export const RealisticMechaPreview: React.FC<RealisticMechaPreviewProps> = ({ loadout, size = 320, overclocked = false }) => {
  const frame = getFrame(loadout.frameId);
  const armor = getArmor(loadout.armorId);
  const thruster = getThruster(loadout.thrusterId);
  const main = getWeapon(loadout.mainWeaponId);
  const shoulder = getWeapon(loadout.shoulderWeaponId);
  const asset = REALISTIC_FRAME_ASSETS[loadout.frameId] ?? REALISTIC_FRAME_ASSETS.frm_worker;
  const filter = REALISTIC_ARMOR_FILTER[loadout.armorId] ?? REALISTIC_ARMOR_FILTER.arm_std_nla;

  return (
    <div className={`real-mecha-preview ${overclocked ? 'is-overclocked' : ''}`} style={{ width: size, minHeight: size }}>
      <div className="real-mecha-preview__hud">
        <span>FRAME // {frame.name}</span>
        <span style={{ color: overclocked ? '#f87171' : '#38bdf8' }}>{overclocked ? 'OVERDRIVE' : 'ONLINE'}</span>
      </div>
      <img className="real-mecha-preview__image" src={asset} alt={`${frame.name}高细节机体`} style={{ filter: `${filter} drop-shadow(0 12px 18px rgba(0,0,0,.72))` }} />
      <div className="real-mecha-preview__mount mount-main"><span>主武装</span><strong>{main.name}</strong></div>
      <div className="real-mecha-preview__mount mount-shoulder"><span>肩挂</span><strong>{shoulder.name}</strong></div>
      <div className="real-mecha-preview__mount mount-thruster"><span>推进系统</span><strong>{thruster.name}</strong></div>
      <div className="real-mecha-preview__mount mount-armor"><span>装甲</span><strong>{armor.name}</strong></div>
      <div className="real-mecha-preview__reactor" />
      <div className="real-mecha-preview__footer">动态挂载层 · {loadout.chipIds.length} 芯片 · 输出校准完成</div>
    </div>
  );
};
export const MechaPaperDoll: React.FC<MechaPaperDollProps> = ({
  loadout,
  size = 220,
  overclocked = false,
}) => {
  const pal = ARMOR_PALETTE[loadout.armorId] ?? ARMOR_PALETTE.arm_std_nla;
  const isRelic = loadout.frameId === 'frm_asura' || loadout.frameId === 'frm_bael';
  const isSpider = loadout.frameId === 'frm_spider';
  const isHeavy = loadout.frameId === 'frm_ironclad' || loadout.armorId === 'arm_fortress';
  const accentEye = overclocked ? '#ef4444' : isRelic ? '#ef4444' : pal.eye;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      style={{
        display: 'block',
        filter: overclocked ? 'drop-shadow(0 0 12px rgba(239,68,68,0.65))' : 'drop-shadow(0 6px 14px rgba(0,0,0,0.65))',
      }}
    >
      <defs>
        <radialGradient id="reactorGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={isRelic ? '#fde047' : '#38bdf8'} stopOpacity="0.95" />
          <stop offset="100%" stopColor={isRelic ? '#ea580c' : '#0284c7'} stopOpacity="0" />
        </radialGradient>
        <pattern id="blueprintGrid" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(56,189,248,0.08)" strokeWidth="0.8" />
        </pattern>
      </defs>

      {/* Hangar Blueprint Backdrop */}
      <rect width="240" height="240" rx="8" fill="#0d1118" />
      <rect width="240" height="240" rx="8" fill="url(#blueprintGrid)" />
      <ellipse cx="120" cy="214" rx="68" ry="11" fill="rgba(245,158,11,0.12)" stroke="rgba(245,158,11,0.28)" strokeWidth="1" />

      {/* === BACKPACK / THRUSTER === */}
      {loadout.thrusterId === 'thr_relic_twin' && (
        <g>
          <polygon points="102,88 30,36 52,96 96,108" fill={pal.secondary} stroke={pal.trim} strokeWidth="2" />
          <polygon points="138,88 210,36 188,96 144,108" fill={pal.secondary} stroke={pal.trim} strokeWidth="2" />
          <line x1="42" y1="54" x2="88" y2="92" stroke="#f59e0b" strokeWidth="2.5" />
          <line x1="198" y1="54" x2="152" y2="92" stroke="#f59e0b" strokeWidth="2.5" />
        </g>
      )}
      {loadout.thrusterId === 'thr_orbital_hi' && (
        <g>
          <polygon points="94,85 52,55 62,102 96,105" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" />
          <polygon points="146,85 188,55 178,102 144,105" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" />
          <circle cx="58" cy="104" r="5" fill="#38bdf8" opacity="0.8" />
          <circle cx="182" cy="104" r="5" fill="#38bdf8" opacity="0.8" />
        </g>
      )}
      {(loadout.thrusterId === 'thr_heavy_boost' || loadout.thrusterId === 'thr_asteroid_rcs') && (
        <g>
          <rect x="74" y="66" width="18" height="40" rx="3" fill="#27272a" stroke={pal.trim} strokeWidth="1.5" />
          <rect x="148" y="66" width="18" height="40" rx="3" fill="#27272a" stroke={pal.trim} strokeWidth="1.5" />
          <polygon points="77,106 89,106 83,120" fill="#f97316" opacity="0.8" />
          <polygon points="151,106 163,106 157,120" fill="#f97316" opacity="0.8" />
        </g>
      )}

      {/* === SHOULDER MOUNT === */}
      {loadout.shoulderWeaponId === 'shd_missile_6' && (
        <g transform="translate(148, 44)">
          <rect x="0" y="0" width="28" height="22" rx="3" fill="#3f3f46" stroke="#f59e0b" strokeWidth="1.5" />
          {[6, 14, 22].map((cx) =>
            [7, 15].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.6" fill="#ef4444" />)
          )}
        </g>
      )}
      {loadout.shoulderWeaponId === 'shd_shoulder_cannon' && (
        <g transform="translate(142, 42)">
          <rect x="0" y="6" width="18" height="14" fill="#334155" stroke={pal.trim} strokeWidth="1.2" />
          <rect x="14" y="8" width="46" height="8" rx="1" fill="#64748b" stroke="#e2e8f0" strokeWidth="1" />
        </g>
      )}
      {loadout.shoulderWeaponId === 'shd_dainsleif_mini' && (
        <g transform="translate(136, 30)">
          <polygon points="0,24 14,10 82,12 92,16 82,20 14,22" fill="#7f1d1d" stroke="#facc15" strokeWidth="1.6" />
          <line x1="16" y1="16" x2="88" y2="16" stroke="#fde047" strokeWidth="2" />
        </g>
      )}

      {/* === LEGS === */}
      {isSpider ? (
        <g stroke="#0f172a" strokeWidth="1.5">
          <polygon points="98,144 58,166 44,208 58,208 72,172 104,154" fill={pal.secondary} />
          <polygon points="142,144 182,166 196,208 182,208 168,172 136,154" fill={pal.secondary} />
          <polygon points="108,148 82,174 74,210 88,210 96,178 114,156" fill={pal.primary} />
          <polygon points="132,148 158,174 166,210 152,210 144,178 126,156" fill={pal.primary} />
        </g>
      ) : (
        <g>
          {/* Left & Right Thighs + Knees + Heavy Industrial Feet */}
          <polygon points="96,142 114,142 110,178 88,178" fill={pal.primary} stroke="#0f172a" strokeWidth="1.5" />
          <polygon points="126,142 144,142 152,178 130,178" fill={pal.primary} stroke="#0f172a" strokeWidth="1.5" />
          {/* Lower legs */}
          <polygon points="86,178 111,178 106,208 76,208" fill={pal.secondary} stroke={pal.trim} strokeWidth="1.2" />
          <polygon points="129,178 154,178 164,208 134,208" fill={pal.secondary} stroke={pal.trim} strokeWidth="1.2" />
          {/* Hover skirt flare if Mars Hover */}
          {loadout.thrusterId === 'thr_mars_hover' && (
            <>
              <rect x="72" y="202" width="36" height="8" rx="2" fill="#f97316" opacity="0.85" />
              <rect x="132" y="202" width="36" height="8" rx="2" fill="#f97316" opacity="0.85" />
            </>
          )}
        </g>
      )}

      {/* === EXPOSED HYDRAULIC WAIST (IBO SIGNATURE!) === */}
      <rect x="106" y="114" width="28" height="24" fill="#1f2937" stroke="#64748b" strokeWidth="1.2" />
      <line x1="112" y1="114" x2="112" y2="138" stroke="#cbd5e1" strokeWidth="2.5" />
      <line x1="128" y1="114" x2="128" y2="138" stroke="#cbd5e1" strokeWidth="2.5" />
      {/* Pelvis armor */}
      <polygon points="94,132 146,132 138,150 120,156 102,150" fill={pal.primary} stroke={pal.trim} strokeWidth="1.4" />

      {/* === TORSO & REACTOR === */}
      <polygon
        points={isHeavy ? '82,70 158,70 148,118 92,118' : '90,72 150,72 142,116 98,116'}
        fill={pal.primary}
        stroke={pal.trim}
        strokeWidth="1.8"
      />
      {/* Chest cockpit plate */}
      <polygon points="104,78 136,78 130,108 110,108" fill={pal.secondary} stroke={pal.trim} strokeWidth="1.2" />
      {/* Reactor Glow Core */}
      <circle cx="120" cy="94" r={isRelic ? 11 : 7} fill="url(#reactorGlow)" />
      {isRelic && (
        <>
          <circle cx="111" cy="94" r="3.5" fill="#fde047" />
          <circle cx="129" cy="94" r="3.5" fill="#fde047" />
        </>
      )}

      {/* === SHOULDERS & ARMS === */}
      {/* Right Shoulder (Viewer Left) */}
      <polygon
        points={isHeavy ? '56,64 92,66 88,96 52,92' : '64,68 94,70 90,94 62,90'}
        fill={pal.primary}
        stroke={pal.trim}
        strokeWidth="1.8"
      />
      {/* Left Shoulder (Viewer Right) */}
      <polygon
        points={isHeavy ? '148,66 184,64 188,92 152,96' : '146,70 176,68 178,90 150,94'}
        fill={pal.primary}
        stroke={pal.trim}
        strokeWidth="1.8"
      />

      {/* Arms */}
      <rect x="64" y="92" width="16" height="40" rx="3" fill={pal.secondary} stroke="#94a3b8" strokeWidth="1.2" />
      <rect x="160" y="92" width="16" height="40" rx="3" fill={pal.secondary} stroke="#94a3b8" strokeWidth="1.2" />

      {/* === HEAD === */}
      <g transform="translate(120, 52)">
        <polygon points="-14,-10 14,-10 17,8 10,17 -10,17 -17,8" fill={pal.primary} stroke={pal.trim} strokeWidth="1.6" />
        {isRelic ? (
          <>
            {/* Aggressive twin-horn mercenary crest */}
            <polygon points="-6,-8 -24,-26 -10,-4" fill={pal.trim} />
            <polygon points="6,-8 24,-26 10,-4" fill={pal.trim} />
            <polygon points="-11,1 -3,4 -10,6" fill={accentEye} />
            <polygon points="11,1 3,4 10,6" fill={accentEye} />
          </>
        ) : (
          <>
            {/* Heavy industrial mono-visor */}
            <rect x="-11" y="0" width="22" height="6" rx="2" fill="#090d14" />
            <rect x="-7" y="1.5" width="14" height="3" rx="1" fill={accentEye} />
            <line x1="0" y1="-10" x2="0" y2="-20" stroke={pal.trim} strokeWidth="2" />
          </>
        )}
      </g>

      {/* === MAIN WEAPON (Right Arm - Viewer Left) === */}
      {loadout.mainWeaponId === 'w_mace_hvy' && (
        <g transform="translate(38, 34)">
          <rect x="18" y="20" width="6" height="148" fill="#64748b" stroke="#0f172a" strokeWidth="1" />
          <polygon points="8,24 34,24 38,68 21,82 4,68" fill="#475569" stroke="#f59e0b" strokeWidth="1.8" />
          <polygon points="21,4 28,24 14,24" fill="#e2e8f0" />
          <polygon points="2,44 10,38 10,50" fill="#e2e8f0" />
          <polygon points="40,44 32,38 32,50" fill="#e2e8f0" />
        </g>
      )}
      {loadout.mainWeaponId === 'w_pipe_wrench' && (
        <g transform="translate(40, 56)">
          <rect x="18" y="14" width="7" height="110" fill="#9a3412" stroke="#f59e0b" strokeWidth="1.2" />
          <path d="M10,16 L34,16 L34,0 L26,0 L26,10 L18,10 L18,0 L10,0 Z" fill="#94a3b8" />
        </g>
      )}
      {loadout.mainWeaponId === 'w_katana_alloy' && (
        <g transform="translate(36, 30)">
          <path d="M 28 110 Q 12 52 24 0 L 30 4 Q 20 52 34 110 Z" fill="#e2e8f0" stroke="#38bdf8" strokeWidth="1.2" />
          <rect x="22" y="108" width="16" height="4" fill="#f59e0b" />
          <rect x="27" y="112" width="5" height="22" fill="#1e293b" />
        </g>
      )}
      {(loadout.mainWeaponId === 'w_rifle_auto' || loadout.mainWeaponId === 'w_shotgun_flak') && (
        <g transform="translate(18, 108)">
          <rect x="6" y="8" width="58" height="12" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="1.3" />
          <rect x="0" y="11" width="14" height="5" fill="#cbd5e1" />
          <rect x="30" y="20" width="10" height="14" fill="#1e293b" />
        </g>
      )}
      {(loadout.mainWeaponId === 'w_smoothbore' || loadout.mainWeaponId === 'w_railgun_sniper') && (
        <g transform="translate(6, 94)">
          <rect x="0" y="12" width="78" height="11" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
          <rect x="26" y="7" width="38" height="20" rx="2" fill="#334155" stroke="#f59e0b" strokeWidth="1.2" />
          {loadout.mainWeaponId === 'w_railgun_sniper' && (
            <line x1="2" y1="17" x2="62" y2="17" stroke="#38bdf8" strokeWidth="2.5" />
          )}
        </g>
      )}
      {loadout.mainWeaponId === 'w_beam_relic' && (
        <g transform="translate(8, 96)">
          <polygon points="0,16 18,6 70,10 70,24 18,28" fill="#312e81" stroke="#38bdf8" strokeWidth="1.8" />
          <circle cx="14" cy="17" r="6" fill="#38bdf8" />
        </g>
      )}

      {/* === SUB WEAPON / SHIELD (Left Arm - Viewer Right) === */}
      {loadout.subWeaponId === 'sub_shield_nla' && (
        <g transform="translate(166, 90)">
          <polygon points="0,4 32,0 36,68 18,88 0,68" fill={pal.primary} stroke={pal.trim} strokeWidth="2" />
          <line x1="18" y1="6" x2="18" y2="82" stroke={pal.trim} strokeWidth="1.5" />
          <rect x="8" y="24" width="20" height="6" fill="#0f172a" />
        </g>
      )}
      {loadout.subWeaponId === 'sub_pilebunker' && (
        <g transform="translate(164, 114)">
          <rect x="0" y="0" width="24" height="16" rx="2" fill="#475569" stroke="#f59e0b" strokeWidth="1.5" />
          <polygon points="24,4 58,8 24,12" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1" />
        </g>
      )}
      {loadout.subWeaponId === 'sub_emp_claw' && (
        <g transform="translate(164, 112)">
          <path d="M 4,4 L 28,-4 L 44,6 L 26,8 M 4,14 L 28,22 L 44,12 L 26,10" fill="none" stroke="#38bdf8" strokeWidth="3" />
          <circle cx="34" cy="9" r="4" fill="#fde047" />
        </g>
      )}
      {loadout.subWeaponId === 'sub_smg_vulcan' && (
        <g transform="translate(166, 116)">
          <rect x="0" y="2" width="36" height="9" rx="2" fill="#334155" stroke="#cbd5e1" strokeWidth="1.2" />
        </g>
      )}

      {/* Telemetry HUD corner ticks */}
      <path d="M 8 22 L 8 8 L 22 8 M 218 8 L 232 8 L 232 22 M 8 218 L 8 232 L 22 232 M 218 232 L 232 232 L 232 218" fill="none" stroke="rgba(245,158,11,0.5)" strokeWidth="1.5" />
    </svg>
  );
};

interface TacticalSpriteProps {
  isWarship: boolean;
  side: 'player' | 'enemy';
  frameId?: string;
  overclocked?: boolean;
  dimmed?: boolean;
}

export const TacticalUnitSprite: React.FC<TacticalSpriteProps> = ({
  isWarship,
  side,
  frameId,
  overclocked,
  dimmed,
}) => {
  const isRelic = frameId === 'frm_asura' || frameId === 'frm_bael';
  const body = side === 'player' ? (isRelic ? '#ea580c' : '#0284c7') : '#b91c1c';
  const trim = side === 'player' ? (isRelic ? '#fde047' : '#7dd3fc') : '#fca5a5';

  if (isWarship) {
    const flip = side === 'enemy' ? -1 : 1;
    return (
      <g transform={`scale(${flip}, 1)`} opacity={dimmed ? 0.55 : 1}>
        {/* Engine thrust glow */}
        <polygon points="-24,-4 -32,0 -24,4" fill="#38bdf8" opacity="0.85" />
        {/* Armored hull */}
        <polygon points="-22,-7 -8,-12 14,-8 26,0 14,8 -8,12 -22,7" fill={body} stroke={trim} strokeWidth="1.6" />
        {/* Bridge tower */}
        <polygon points="-6,-6 4,-6 6,0 4,6 -6,6" fill="#0f172a" stroke={trim} strokeWidth="1" />
        {/* Twin cannons */}
        <line x1="12" y1="-4" x2="22" y2="-4" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="12" y1="4" x2="22" y2="4" stroke="#f8fafc" strokeWidth="1.6" />
      </g>
    );
  }

  return (
    <g opacity={dimmed ? 0.52 : 1}>
      {overclocked && <circle r="21" fill="rgba(239,68,68,0.22)" stroke="#fde047" strokeWidth="1.5" strokeDasharray="4 2" />}
      {/* Shoulders */}
      <polygon points="-14,-8 -6,-10 -5,0 -13,-1" fill={body} stroke={trim} strokeWidth="1.2" />
      <polygon points="14,-8 6,-10 5,0 13,-1" fill={body} stroke={trim} strokeWidth="1.2" />
      {/* Torso */}
      <polygon points="-7,-9 7,-9 5,4 -5,4" fill="#1e293b" stroke={trim} strokeWidth="1.3" />
      {/* Head + Horns for relic */}
      <polygon points="-5,-15 5,-15 6,-9 -6,-9" fill={body} stroke="#fff" strokeWidth="1" />
      {isRelic && (
        <>
          <line x1="-4" y1="-15" x2="-10" y2="-21" stroke="#fde047" strokeWidth="2" />
          <line x1="4" y1="-15" x2="10" y2="-21" stroke="#fde047" strokeWidth="2" />
        </>
      )}
      <rect x="-3" y="-13" width="6" height="2" fill={side === 'player' ? '#fde047' : '#ef4444'} />
      {/* Legs */}
      <line x1="-4" y1="4" x2="-7" y2="12" stroke={trim} strokeWidth="3" />
      <line x1="4" y1="4" x2="7" y2="12" stroke={trim} strokeWidth="3" />
    </g>
  );
};

