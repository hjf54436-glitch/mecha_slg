import React, { useMemo, useRef, useState } from 'react';
import { buildAllProvinceShapes } from '../engine/provinceMap';
import { sound } from '../engine/sound';
import { Convoy, GameState, StarNode, WildPoi } from '../types';
import { getNodeDefenseEP, getPlayerFleetEP, getPlayerMonthlyEconomy, getPlayerTotalEP } from '../engine/strategicEngine';

export const ENV_LABEL = { mars: '火星地表', orbit: '轨道真空', asteroid: '小行星带' };
export const POI_ICON: Record<WildPoi['type'], string> = {
  salvage: '⚙️',
  vein: '💎',
  vault: '🏛️',
  drop: '📦',
  wreckage: '💀',
};

interface StarMapViewProps {
  state: GameState;
  activeFleetId: string;
  onSelectFleet: (fleetId: string) => void;
  selectedNodeId: string;
  recentCapturedNodeId?: string | null;
  onSelectNode: (nodeId: string) => void;
  onOpenNodeOpsFocus: (nodeId: string, subTab?: 'territory' | 'market' | 'recruit' | 'finance') => void;
  onOpenWindow: (win: 'hangar' | 'diplomacy' | 'pilots') => void;
  onMoveFleet: (nodeId: string) => void;
  onAttackNode: (node: StarNode) => void;
  onEngagePoi: (poi: WildPoi) => void;
  onRaidConvoy: (convoy: Convoy) => void;
  onEscortConvoy: (convoy: Convoy) => void;
  onDepositCargo: () => void;
}

export const StarMapView: React.FC<StarMapViewProps> = ({
  state,
  activeFleetId,
  onSelectFleet,
  selectedNodeId,
  recentCapturedNodeId,
  onSelectNode,
  onOpenNodeOpsFocus,
  onOpenWindow,
  onMoveFleet,
  onAttackNode,
  onEngagePoi,
  onRaidConvoy,
  onEscortConvoy,
  onDepositCargo,
}) => {
  const playerFleets = state.fleets.filter((f) => f.factionId === 'player');
  const fleet = playerFleets.find((f) => f.id === activeFleetId) ?? playerFleets[0];
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [guideOpen, setGuideOpen] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const provinceShapes = useMemo(() => buildAllProvinceShapes(state.nodes), [state.nodes]);

  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const currentNode = state.nodes.find((n) => n.id === fleet.nodeId)!;
  const selectedNode = state.nodes.find((n) => n.id === selectedNodeId) ?? currentNode;
  const owner = state.factions.find((f) => f.id === selectedNode.ownerId);

  const isAdjacentOrHere =
    selectedNode.id === fleet.nodeId || currentNode.neighbors.includes(selectedNode.id);
  const nodePois = state.wildPois.filter((p) => p.nodeId === selectedNode.id);
  const nodeConvoys = state.convoys.filter((c) => c.route[c.routeIndex] === selectedNode.id);
  const myEP = getPlayerTotalEP(state);
  const econ = getPlayerMonthlyEconomy(state);
  const myNodesCount = state.nodes.filter((n) => n.ownerId === 'player').length;
  const unacceptedContract = state.contracts.find((c) => !c.accepted);
  const nearbyPoi = state.wildPois.find(
    (p) => p.nodeId === fleet.nodeId || currentNode.neighbors.includes(p.nodeId)
  );
  const hasCargo =
    fleet.cargo.credits > 0 || fleet.cargo.alloy > 0 || fleet.cargo.parts.length > 0;

  const primaryObjective =
    econ.netCredits < 0
      ? `月收转正 (${econ.netCredits.toLocaleString()}/月)`
      : state.debtToCorp > 0
      ? `清偿旧债 (剩 ${state.debtToCorp.toLocaleString()})`
      : `称霸火星 (${myNodesCount}/4 据点)`;

  const adjustZoom = (delta: number) => {
    setZoom((z) => Math.max(0.85, Math.min(2.3, Number((z + delta).toFixed(2)))));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-clickable="true"]')) return;
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = (e.clientX - dragRef.current.startX) / zoom;
    const dy = (e.clientY - dragRef.current.startY) / zoom;
    setPan({
      x: Math.max(-340, Math.min(340, dragRef.current.origX + dx)),
      y: Math.max(-240, Math.min(240, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.dragging = false;
  };

  const vbW = 1024 / zoom;
  const vbH = 576 / zoom;
  const vbX = (1024 - vbW) / 2 - pan.x;
  const vbY = (576 - vbH) / 2 - pan.y;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: '#090b10',
      }}
    >
      {/* Top-Left Minimal Objective Pill + Zoom Controls */}
      <div
        style={{
          position: 'absolute',
          left: 14,
          top: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 20,
          maxWidth: 'calc(100% - 28px)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            className={guideOpen ? 'primary' : ''}
            style={{
              background: guideOpen ? undefined : 'rgba(13, 18, 28, 0.9)',
              borderColor: 'rgba(245,158,11,0.55)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
            onClick={() => {
              sound.playClick();
              setGuideOpen((v) => !v);
            }}
          >
            <span>🎯 {primaryObjective}</span>
            <span style={{ opacity: 0.7 }}>{guideOpen ? '▴' : '▾'}</span>
          </button>

          <div className="scale-control">
            <button onClick={() => adjustZoom(0.22)} title="放大">＋</button>
            <button onClick={() => adjustZoom(-0.22)} title="缩小">－</button>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <button onClick={resetView} title="重置">⌖</button>
            )}
          </div>
        </div>

        {/* Multi-Fleet Switcher Strip */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {playerFleets.map((fl) => {
            const isActive = fl.id === fleet.id;
            const ep = getPlayerFleetEP(state, fl.id);
            const flNode = state.nodes.find((n) => n.id === fl.nodeId);
            return (
              <button
                key={fl.id}
                className={isActive ? 'primary' : ''}
                style={{
                  background: isActive ? undefined : 'rgba(13, 18, 28, 0.88)',
                  padding: '4px 10px',
                  fontSize: 'var(--fs-xs)',
                  borderColor: isActive ? '#fde047' : '#334155',
                }}
                onClick={() => {
                  sound.playClick();
                  onSelectFleet(fl.id);
                  onSelectNode(fl.nodeId);
                }}
              >
                🚀 {fl.warship.name.split('（')[0]} · {fl.mechIds.length}机 · EP {ep} ·{' '}
                <span style={{ color: fl.movedThisTurn ? '#94a3b8' : '#34d399' }}>
                  {fl.movedThisTurn ? '已动' : '待命'}
                </span>
                {flNode ? ` (${flNode.name.slice(0, 4)})` : ''}
              </button>
            );
          })}
        </div>

        {/* Expanded Concise Action Checklist (Only when user opens it) */}
        {guideOpen && (
          <div
            className="card accent-cyan"
            style={{
              width: 'clamp(280px, 24vw, 370px)',
              background: 'rgba(13, 18, 28, 0.94)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="section-title" style={{ marginBottom: 0 }}>
              <span>阶段目标</span>
              <span style={{ color: '#38bdf8' }}>舰队 EP {myEP}</span>
            </div>
            <div className="data-list">
              <div className="data-row" style={{ padding: '6px 9px' }}>
                <span>1. 月收转正</span>
                <strong style={{ color: econ.netCredits >= 0 ? '#10b981' : '#f87171' }}>
                  {econ.netCredits >= 0 ? '已完成' : `${econ.netCredits.toLocaleString()}/月`}
                </strong>
              </div>
              <div className="data-row" style={{ padding: '6px 9px' }}>
                <span>2. 清偿旧债</span>
                <strong style={{ color: state.debtToCorp === 0 ? '#10b981' : '#facc15' }}>
                  {state.debtToCorp === 0 ? '已完成' : `剩 ${state.debtToCorp.toLocaleString()}`}
                </strong>
              </div>
              <div className="data-row" style={{ padding: '6px 9px' }}>
                <span>3. 火星霸主</span>
                <strong style={{ color: myNodesCount >= 4 ? '#10b981' : '#cbd5e1' }}>
                  {myNodesCount} / 4 据点
                </strong>
              </div>
            </div>

            <div className="section-title" style={{ marginBottom: 0, marginTop: 2 }}>快捷跳转</div>
            <div className="btn-group">
              {unacceptedContract && (
                <button className="primary" onClick={() => onOpenWindow('diplomacy')}>
                  接雇佣单
                </button>
              )}
              {nearbyPoi && !fleet.movedThisTurn && (
                <button
                  className="success"
                  onClick={() => {
                    onSelectNode(nearbyPoi.nodeId);
                    onOpenNodeOpsFocus(nearbyPoi.nodeId, 'territory');
                  }}
                >
                  抢野生点
                </button>
              )}
              <button className="cyan" onClick={() => onOpenNodeOpsFocus(selectedNode.id, 'market')}>
                黑市卖矿 ({state.marketAlloyPrice})
              </button>
              <button onClick={() => onOpenNodeOpsFocus(currentNode.id, 'recruit')}>
                招兵/升舰
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full-Bleed Zoomable Martian Topographical Satellite Map SVG */}
      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        style={{ flex: 1, width: '100%', height: '100%', userSelect: 'none', touchAction: 'none', cursor: 'grab' }}
        onWheel={(e) => {
          e.preventDefault();
          adjustZoom(e.deltaY < 0 ? 0.14 : -0.14);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          <pattern id="marsLatLon" width="85" height="70" patternUnits="userSpaceOnUse">
            <path d="M 85 0 L 0 0 0 70" fill="none" stroke="rgba(251,146,60,0.09)" strokeWidth="0.7" />
          </pattern>
          <radialGradient id="vignetteShade" cx="45%" cy="50%" r="65%">
            <stop offset="65%" stopColor="rgba(8,10,16,0.05)" />
            <stop offset="100%" stopColor="rgba(6,8,14,0.62)" />
          </radialGradient>
        </defs>

        {/* Exact 1:1 16:9 Satellite Mars Topographical Terrain (zooms & pans locked to provinces!) */}
        <image
          href="/art/mars_surface_map.jpg"
          x="0"
          y="0"
          width="1024"
          height="576"
          preserveAspectRatio="none"
          opacity="0.96"
        />
        <rect x="0" y="0" width="1024" height="576" fill="url(#marsLatLon)" />
        <rect x="0" y="0" width="1024" height="576" fill="url(#vignetteShade)" />

        {/* Accurate Martian Geographic Landmark Labels */}
        <text x="190" y="310" fill="rgba(254,215,170,0.48)" fontSize="11" fontWeight="700" letterSpacing="1.8" style={{ pointerEvents: 'none' }}>
          VALLES MARINERIS · 水手大峡谷
        </text>
        <text x="355" y="255" fill="rgba(254,215,170,0.42)" fontSize="11" fontWeight="700" letterSpacing="1.5" style={{ pointerEvents: 'none' }}>
          CHRYSE · 克律塞盆地
        </text>
        <text x="58" y="560" fill="rgba(186,230,253,0.62)" fontSize="11" fontWeight="700" letterSpacing="1.5" style={{ pointerEvents: 'none' }}>
          SOUTH POLAR CAP · 南极冰盖
        </text>
        <text x="725" y="32" fill="rgba(125,211,252,0.55)" fontSize="11" fontWeight="700" letterSpacing="1.8" style={{ pointerEvents: 'none' }}>
          MARS ORBITAL SPACE · 近火轨道
        </text>
        <text x="742" y="560" fill="rgba(216,180,254,0.55)" fontSize="11" fontWeight="700" letterSpacing="1.8" style={{ pointerEvents: 'none' }}>
          ASTEROID BELT · 小行星碎石带
        </text>

        {/* Seamless Interlocking Martian Provinces & Orbital Sectors (Three Kingdoms / Nobunaga Style!) */}
        {state.nodes.map((node) => {
          const shape = provinceShapes[node.id];
          if (!shape) return null;
          const fac = state.factions.find((f) => f.id === node.ownerId);
          const color = fac?.color ?? '#64748b';
          const isSelected = node.id === selectedNode.id;
          const isHovered = node.id === hoveredNodeId;
          const isReachable =
            node.id !== fleet.nodeId && currentNode.neighbors.includes(node.id) && !fleet.movedThisTurn;
          const isJustCaptured = recentCapturedNodeId === node.id;

          const fillOpacity = isJustCaptured
            ? 0.52
            : isSelected
            ? 0.42
            : isHovered
            ? 0.36
            : node.ownerId === 'player'
            ? 0.32
            : node.ownerId === 'neutral'
            ? 0.14
            : 0.24;

          return (
            <g
              key={`prov_${node.id}`}
              data-node-clickable="true"
              onClick={() => {
                sound.playClick();
                onSelectNode(node.id);
              }}
              onDoubleClick={() => {
                sound.playClick();
                if (node.ownerId === 'player') onOpenNodeOpsFocus(node.id);
              }}
              onMouseEnter={() => setHoveredNodeId(node.id)}
              onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              style={{ cursor: 'pointer' }}
            >
              {/* Outer territory province fill */}
              <polygon
                points={shape.pointsStr}
                fill={color}
                fillOpacity={fillOpacity}
                stroke={isSelected ? '#ffffff' : isJustCaptured ? '#34d399' : isReachable ? '#fbbf24' : color}
                strokeWidth={isSelected ? 2.8 : isJustCaptured ? 3.2 : isHovered ? 2.2 : 1.4}
                strokeOpacity={isSelected || isHovered || isReachable ? 0.95 : 0.72}
                strokeLinejoin="round"
                style={{ transition: 'fill-opacity 0.18s ease, stroke-width 0.15s ease' }}
              />
              {/* Subtle inner beveled province border */}
              <polygon
                points={shape.innerPointsStr}
                fill="none"
                stroke={isSelected ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.55)'}
                strokeWidth="1"
                strokeDasharray={node.env === 'mars' ? undefined : '4 3'}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          );
        })}

        {/* Glowing Orbital Elevator Tether (N07 Surface Base 610,275 <-> N10 Ares Orbital Station 758,170) */}
        <line
          x1="610"
          y1="275"
          x2="758"
          y2="170"
          stroke="#38bdf8"
          strokeWidth="7"
          opacity="0.26"
          style={{ pointerEvents: 'none' }}
        />
        <line
          x1="610"
          y1="275"
          x2="758"
          y2="170"
          stroke="#7dd3fc"
          strokeWidth="2.2"
          strokeDasharray="6 3"
          style={{ pointerEvents: 'none' }}
        />

        {/* Inter-Province Supply Corridors / March Roads */}
        {state.nodes.map((node) =>
          node.neighbors
            .filter((nbId) => nbId > node.id)
            .map((nbId) => {
              const nb = state.nodes.find((n) => n.id === nbId);
              if (!nb) return null;
              const isPlayerReach =
                (node.id === fleet.nodeId && currentNode.neighbors.includes(nb.id)) ||
                (nb.id === fleet.nodeId && currentNode.neighbors.includes(node.id));
              return (
                <line
                  key={`${node.id}-${nb.id}`}
                  x1={node.x}
                  y1={node.y}
                  x2={nb.x}
                  y2={nb.y}
                  stroke={isPlayerReach ? '#fde047' : 'rgba(226,232,240,0.34)'}
                  strokeWidth={isPlayerReach ? 3 : 1.3}
                  strokeDasharray={isPlayerReach ? '7 4' : '4 4'}
                  opacity={isPlayerReach ? 0.96 : 0.6}
                  style={{ pointerEvents: 'none' }}
                />
              );
            })
        )}

        {/* Province Stronghold / Fortress Citadels & Banners */}
        {state.nodes.map((node) => {
          const fac = state.factions.find((f) => f.id === node.ownerId);
          const color = fac?.color ?? '#64748b';
          const isSelected = node.id === selectedNode.id;
          const fleetsHere = playerFleets.filter((f) => f.nodeId === node.id);
          const hasActiveFleet = fleetsHere.some((f) => f.id === fleet.id);
          const garrisonCount = node.garrisonMechIds?.length ?? 0;
          const poi = state.wildPois.find((p) => p.nodeId === node.id);
          const convoy = state.convoys.find((c) => c.route[c.routeIndex] === node.id);
          const displayPower = node.ownerId === 'player' ? getNodeDefenseEP(state, node) : node.garrisonPower;
          const isMajorCity = node.commerceLv >= 4;

          return (
            <g
              key={node.id}
              data-node-clickable="true"
              transform={`translate(${node.x}, ${node.y})`}
              onClick={() => {
                sound.playClick();
                onSelectNode(node.id);
              }}
              onDoubleClick={() => {
                sound.playClick();
                if (node.ownerId === 'player') onOpenNodeOpsFocus(node.id);
              }}
              style={{ cursor: 'pointer' }}
            >
              {poi && <circle r="22" fill="none" stroke="#facc15" strokeWidth="2.2" className="poi-pulse" />}
              {recentCapturedNodeId === node.id && (
                <>
                  <circle r="32" fill="rgba(16,185,129,0.22)" stroke="#34d399" strokeWidth="3" className="poi-pulse" />
                  <g transform="translate(0, -52)">
                    <rect x="-42" y="-12" width="84" height="22" rx="4" fill="#059669" stroke="#a7f3d0" strokeWidth="1.4" />
                    <text y="3" textAnchor="middle" fill="#fff" fontSize="12.5" fontWeight="800">
                      🚩 已占领！
                    </text>
                  </g>
                </>
              )}

              {/* Armored Citadel / Stronghold Emblem (instead of plain circle) */}
              {isMajorCity ? (
                <polygon
                  points="0,-16 14,-8 14,8 0,16 -14,8 -14,-8"
                  fill="#0b101a"
                  stroke={isSelected ? '#fff' : color}
                  strokeWidth={hasActiveFleet ? 3.2 : 2.4}
                />
              ) : (
                <polygon
                  points="0,-12 12,0 0,12 -12,0"
                  fill="#0b101a"
                  stroke={isSelected ? '#fff' : color}
                  strokeWidth={hasActiveFleet ? 3 : 2.2}
                />
              )}
              <circle r={isMajorCity ? 6 : 4.5} fill={color} />

              {/* Compact Citadel Nameplate Banner */}
              <g transform="translate(0, 24)">
                <rect
                  x="-54"
                  y="-10"
                  width="108"
                  height="31"
                  rx="3"
                  fill="rgba(9, 13, 21, 0.84)"
                  stroke={isSelected ? '#f59e0b' : color}
                  strokeWidth={isSelected ? 1.5 : 0.9}
                  strokeOpacity="0.85"
                />
                <text
                  y="3"
                  textAnchor="middle"
                  fill={isSelected ? '#fde047' : '#f8fafc'}
                  fontSize="12"
                  fontWeight="700"
                >
                  {node.name}
                </text>
                <text y="16" textAnchor="middle" fill={color} fontSize="10.5" fontWeight="700">
                  {fac ? fac.shortName : '无主'} · {displayPower}
                  {node.ownerId === 'player' && garrisonCount > 0 ? ` · 🛡️${garrisonCount}` : ''}
                </text>
              </g>

              {fleetsHere.map((fl, fIdx) => {
                const isAct = fl.id === fleet.id;
                const shortTitle = fl.warship.name.split('（')[0];
                return (
                  <g
                    key={fl.id}
                    transform={`translate(0, ${-30 - fIdx * 22})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.playClick();
                      onSelectFleet(fl.id);
                      onSelectNode(node.id);
                    }}
                  >
                    <rect
                      x="-38"
                      y="-12"
                      width="76"
                      height="20"
                      rx="5"
                      fill={isAct ? '#d97706' : '#0369a1'}
                      stroke={isAct ? '#fef3c7' : '#7dd3fc'}
                      strokeWidth="1.2"
                    />
                    <text y="3" textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="800">
                      🚀 {shortTitle}
                    </text>
                  </g>
                );
              })}

              {poi && (
                <g transform="translate(24, -18)">
                  <circle r="12" fill="#422006" stroke="#facc15" strokeWidth="1.6" />
                  <text y="4.5" textAnchor="middle" fontSize="13">
                    {POI_ICON[poi.type]}
                  </text>
                </g>
              )}

              {convoy && (
                <g transform="translate(-26, -16)">
                  <rect x="-13" y="-10" width="26" height="19" rx="4" fill="#1e3a8a" stroke="#60a5fa" />
                  <text y="4" textAnchor="middle" fontSize="12">
                    🚚
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Bottom-Left Single Latest Event Ticker (Ultra-Clean 1-line) */}
      {state.logs[0] && (
        <div
          style={{
            position: 'absolute',
            left: 14,
            bottom: 14,
            maxWidth: 'min(520px, 52vw)',
            background: 'rgba(11, 15, 23, 0.84)',
            border: '1px solid rgba(51, 65, 85, 0.7)',
            borderRadius: 6,
            padding: '6px 12px',
            fontSize: 'var(--fs-xs)',
            color: '#cbd5e1',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            zIndex: 15,
          }}
          title={state.logs[0]}
        >
          📡 {state.logs[0]}
        </div>
      )}

      {/* Bottom-Right Clean Selected-Node Tactical Card */}
      <div className="map-floating-card" style={{ bottom: 14 }}>
        {hasCargo && (
          <div
            style={{
              background: 'rgba(120, 53, 15, 0.55)',
              border: '1px solid #facc15',
              borderRadius: 5,
              padding: '6px 10px',
              marginBottom: 8,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span style={{ color: '#fef08a', fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
              📦 货舱：{fleet.cargo.credits.toLocaleString()} / {fleet.cargo.alloy}矿
            </span>
            {currentNode.ownerId === 'player' && (
              <button className="primary" style={{ padding: '3px 10px' }} onClick={onDepositCargo}>
                卸货
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{selectedNode.name}</strong>
          <span className="tag" style={{ color: owner?.color ?? '#94a3b8' }}>
            {owner ? owner.shortName : '无主'}
          </span>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 10 }}>
          <div className="kpi-box" style={{ padding: '5px 8px' }}>
            <span className="kpi-label">商/矿/工</span>
            <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)' }}>
              {selectedNode.commerceLv}·{selectedNode.miningLv}·{selectedNode.industryLv}
            </span>
          </div>
          <div className="kpi-box" style={{ padding: '5px 8px' }}>
            <span className="kpi-label">{selectedNode.ownerId === 'player' ? '总防御战力' : '守军战力'}</span>
            <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: selectedNode.ownerId === 'player' ? '#34d399' : '#f87171' }}>
              {selectedNode.ownerId === 'player' ? getNodeDefenseEP(state, selectedNode) : selectedNode.garrisonPower}
            </span>
          </div>
          <div className="kpi-box" style={{ padding: '5px 8px' }}>
            <span className="kpi-label">地形</span>
            <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: '#38bdf8' }}>
              {ENV_LABEL[selectedNode.env].slice(0, 2)}
            </span>
          </div>
        </div>

        <div className="btn-group">
          {selectedNode.ownerId === 'player' && (
            <button
              className="primary"
              style={{ flex: 1 }}
              onClick={() => {
                sound.playClick();
                onOpenNodeOpsFocus(selectedNode.id);
              }}
            >
              🏛️ 据点内政
            </button>
          )}

          {isAdjacentOrHere && selectedNode.ownerId !== 'player' && !owner?.isAllied && (
            <>
              <button
                className="danger"
                style={{ flex: 1 }}
                disabled={fleet.movedThisTurn}
                onClick={() => onAttackNode(selectedNode)}
                title={fleet.movedThisTurn ? '本旬舰队已行动，请点右下角「下一旬 ▶」恢复' : '发起强攻占领战'}
              >
                {fleet.movedThisTurn ? '本旬已行动（点下一旬）' : '⚔️ 强攻占领'}
              </button>
              {selectedNode.id !== fleet.nodeId && (
                <button
                  disabled={fleet.movedThisTurn}
                  onClick={() => onMoveFleet(selectedNode.id)}
                >
                  潜入
                </button>
              )}
            </>
          )}

          {!isAdjacentOrHere && selectedNode.ownerId !== 'player' && (
            <span className="tag" style={{ width: '100%', textAlign: 'center', padding: 6 }}>
              非相邻星域（需沿橙色航道逐步推进）
            </span>
          )}

          {selectedNode.id !== fleet.nodeId && isAdjacentOrHere && (selectedNode.ownerId === 'player' || owner?.isAllied) && (
            <button
              className="cyan"
              disabled={fleet.movedThisTurn}
              onClick={() => onMoveFleet(selectedNode.id)}
            >
              {fleet.movedThisTurn ? '已行动' : '移驻'}
            </button>
          )}

          {nodePois[0] && isAdjacentOrHere && !fleet.movedThisTurn && (
            <button className="success" onClick={() => onEngagePoi(nodePois[0])}>
              {POI_ICON[nodePois[0].type]} 抢矿
            </button>
          )}

          {nodeConvoys[0] && isAdjacentOrHere && !fleet.movedThisTurn && (
            <>
              <button className="danger" onClick={() => onRaidConvoy(nodeConvoys[0])}>
                劫船
              </button>
              <button className="cyan" onClick={() => onEscortConvoy(nodeConvoys[0])}>
                护航
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
