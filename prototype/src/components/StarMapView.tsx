import React, { useMemo, useRef, useState } from 'react';
import { MARS_REGIONS } from '../data/world';
import { CAMPAIGN_BALANCE } from '../data/campaignBalance';
import { CAMPAIGN_CHAPTERS } from '../data/campaignChapters';
import { buildAllProvinceShapes, buildRegionOutlines } from '../engine/provinceMap';
import { sound } from '../engine/sound';
import { Convoy, GameState, StarNode, WildPoi } from '../types';
import { formatDate, getNodeDefenseEP, getPlayerFleetEP, getPlayerMonthlyEconomy, getPlayerTotalEP } from '../engine/strategicEngine';
import { NodeModelGlyph } from './NodeModelGlyph';
import { Strategic3DMap } from './Strategic3DMap';

export const ENV_LABEL = { mars: '火星地表', orbit: '高地战区', asteroid: '荒原战区' };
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
  const enemyFleets = state.enemyFleets ?? [];
  const fleet = playerFleets.find((f) => f.id === activeFleetId) ?? playerFleets[0];
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [guideOpen, setGuideOpen] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [mapLayer, setMapLayer] = useState<'political' | 'region' | 'threat' | 'route'>('political');
  const [mapViewMode, setMapViewMode] = useState<'2d' | '3d'>('3d');
  const provinceShapes = useMemo(() => buildAllProvinceShapes(state.nodes), [state.nodes]);
  const regionOutlines = useMemo(() => buildRegionOutlines(state.nodes), [state.nodes]);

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
  const selectedRegion = selectedNode.regionId ? MARS_REGIONS[selectedNode.regionId] : undefined;
  const selectedNodeKind = selectedNode.nodeKind ?? (selectedNode.commerceLv >= 4 ? 'city' : 'outpost');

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
  const chapter = CAMPAIGN_CHAPTERS[state.chapterId ?? 'prologue'];
  const frontlineNodes = state.nodes.filter((node) => {
    if (node.ownerId !== 'player') return false;
    return node.neighbors.some((id) => {
      const neighbor = state.nodes.find((candidate) => candidate.id === id);
      if (!neighbor || neighbor.ownerId === 'player' || neighbor.ownerId === 'neutral') return false;
      const faction = state.factions.find((candidate) => candidate.id === neighbor.ownerId);
      return Boolean(faction && !faction.eliminated && !faction.isAllied && faction.relation <= -15);
    });
  });
  const siegedNodes = frontlineNodes.filter((node) => (node.siegeTurns ?? 0) > 0);
  const enemyPressureFleets = enemyFleets.filter((enemy) => frontlineNodes.some((node) => node.id === enemy.nodeId));
  const lowSupplyFleets = playerFleets.filter((currentFleet) => (currentFleet.supply ?? 100) <= 25).length;
  const frontlinePressure = Math.min(100, frontlineNodes.length * 12 + siegedNodes.length * 20 + enemyPressureFleets.length * 18 + lowSupplyFleets * 10);
  const frontlineTone = frontlinePressure >= 65 ? '#f87171' : frontlinePressure >= 30 ? '#facc15' : '#34d399';

  const primaryObjective =
    chapter
      ? `${chapter.title} · ${chapter.objective}`
      : econ.netCredits < 0
      ? `月收转正 (${econ.netCredits.toLocaleString()}/月)`
      : state.debtToCorp > 0
      ? `清偿旧债 (剩 ${state.debtToCorp.toLocaleString()})`
      : `称霸火星 (${myNodesCount}/${CAMPAIGN_BALANCE.victoryNodeTarget} 据点)`;
  const chapterMilestones = chapter
    ? chapter.id === 'prologue'
      ? [{ label: '让月度现金流转正', done: econ.netCredits >= 0 }, { label: '守住初始据点', done: myNodesCount >= 1 }]
      : chapter.id === 'frontier_war'
        ? [{ label: '完成首次据点占领', done: state.chapterFlags?.includes('milestone:first_capture') ?? false }, { label: '控制至少 3 个据点', done: myNodesCount >= 3 }]
        : chapter.id === 'basin_crisis'
          ? [{ label: '控制曙光盆地据点', done: state.nodes.some((n) => n.ownerId === 'player' && n.regionId === 'dawn_basin') }, { label: '处理自治章程事件', done: state.chapterFlags?.includes('milestone:basin_charter') ?? false }]
          : chapter.id === 'faction_wars'
            ? [{ label: '与一个势力结盟或附庸', done: state.factions.some((f) => f.id !== 'player' && (f.isAllied || f.isVassal)) }, { label: '抵御一次前线围攻', done: state.chapterFlags?.includes('milestone:frontline_defense') ?? false }]
            : [{ label: '扩张至胜利据点目标', done: myNodesCount >= CAMPAIGN_BALANCE.victoryNodeTarget }, { label: '完成经济或外交结局条件', done: Boolean(state.campaignOutcome) }]
    : [];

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
          <button
            className={mapViewMode === '3d' ? 'primary' : ''}
            style={{ background: mapViewMode === '3d' ? undefined : 'rgba(13, 18, 28, 0.9)', borderColor: '#38bdf8' }}
            onClick={() => {
              sound.playClick();
              setMapViewMode((mode) => (mode === '2d' ? '3d' : '2d'));
            }}
          >
            {mapViewMode === '3d' ? '▣ 3D 战区' : '◇ 2D 星图'}
          </button>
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
                <span style={{ color: (fl.supply ?? 100) <= 25 ? '#f87171' : '#38bdf8' }}> · 补给 {fl.supply ?? 100}%</span>
                {flNode ? ` (${flNode.name.slice(0, 4)})` : ''}
              </button>
            );
          })}
        </div>

        <div
          className="data-row"
          style={{
            padding: '5px 9px',
            width: 'fit-content',
            maxWidth: 'min(520px, 88vw)',
            background: 'rgba(9, 15, 25, 0.9)',
            borderColor: frontlineTone,
          }}
        >
          <span style={{ color: frontlineTone, fontWeight: 800 }}>⚠ 前线压力 {frontlinePressure}%</span>
          <span className="data-row-sub">
            {frontlineNodes.length ? `边境 ${frontlineNodes.length} · 围攻 ${siegedNodes.length} · 敌军 ${enemyPressureFleets.length}` : '当前没有侦测到直接边境威胁'}
            {lowSupplyFleets > 0 ? ` · 低补给舰队 ${lowSupplyFleets}` : ''}
          </span>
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
              <span>{chapter?.title ?? '阶段目标'}</span>
              <span style={{ color: '#38bdf8' }}>舰队 EP {myEP}</span>
            </div>
            {chapter && (
              <div className="card" style={{ padding: '7px 9px', background: 'rgba(14, 42, 68, 0.38)' }}>
                <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{chapter.briefing}</div>
                <div className="data-row" style={{ padding: '5px 0 0', marginTop: 5 }}>
                  <span>章节进度</span>
                  <strong style={{ color: '#38bdf8' }}>{state.chapterProgress ?? 0}%</strong>
                </div>
                <div className="data-list" style={{ marginTop: 6 }}>
                  {chapterMilestones.map((milestone) => (
                    <div key={milestone.label} className="data-row" style={{ padding: '3px 0', borderBottom: 'none' }}>
                      <span style={{ color: milestone.done ? '#86efac' : '#cbd5e1' }}>{milestone.done ? '✓' : '○'} {milestone.label}</span>
                      <span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{milestone.done ? '已完成' : '待完成'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
                <span>3. 战役目标</span>
                <strong style={{ color: (state.chapterProgress ?? 0) >= 100 ? '#10b981' : '#cbd5e1', maxWidth: 170, textAlign: 'right' }}>
                  {chapter?.objective ?? `${myNodesCount}/${CAMPAIGN_BALANCE.victoryNodeTarget} 据点`}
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

      <div
        className="map-legend"
        style={{
          position: 'absolute',
          right: 14,
          top: 14,
          zIndex: 18,
          display: 'flex',
          gap: 6,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          maxWidth: 'min(520px, 46vw)',
        }}
      >
        {([
          ['political', '势力'],
          ['region', '区域'],
          ['threat', '威胁'],
          ['route', '补给线'],
        ] as const).map(([layer, label]) => (
          <button
            key={layer}
            className={mapLayer === layer ? 'primary' : ''}
            style={{ padding: '4px 9px', fontSize: 'var(--fs-xs)' }}
            onClick={() => {
              sound.playClick();
              setMapLayer(layer);
            }}
          >
            {label}
          </button>
        ))}
        <span className="tag" style={{ borderColor: '#f59e0b', color: '#fbbf24' }}>⬡ 城市</span>
        <span className="tag" style={{ borderColor: '#ef4444', color: '#fca5a5' }}>♜ 要塞</span>
        <span className="tag" style={{ borderColor: '#a78bfa', color: '#c4b5fd' }}>⌁ 遗迹</span>
        <span className="tag" style={{ borderColor: '#fb923c', color: '#fdba74' }}>⚔ 中立守备</span>
        <span className="tag" style={{ borderColor: '#38bdf8', color: '#7dd3fc' }}>● 可争夺小据点 {state.nodes.filter((n) => n.ownerId === 'neutral').length}</span>
      </div>

      <aside className="theater-intel-panel" aria-label="战区态势">
        <div className="intel-panel-head">
          <div>
            <span className="intel-eyebrow">THEATER INTELLIGENCE</span>
            <strong>战区态势</strong>
          </div>
          <span className="intel-live-dot">LIVE</span>
        </div>
        <div className="intel-focus-row">
          <span>当前焦点</span>
          <strong>{selectedRegion?.name ?? '火星地表战区'}</strong>
        </div>
        <div className="intel-metric">
          <div><span>我方控制区</span><strong>{myNodesCount} / {state.nodes.length}</strong></div>
          <div className="intel-track"><i style={{ width: `${Math.min(100, (myNodesCount / state.nodes.length) * 100)}%`, background: '#53e0a2' }} /></div>
        </div>
        <div className="intel-metric">
          <div><span>前线压力</span><strong style={{ color: frontlineTone }}>{frontlinePressure}%</strong></div>
          <div className="intel-track"><i style={{ width: `${frontlinePressure}%`, background: frontlineTone }} /></div>
        </div>
        <div className="intel-grid">
          <div><span>舰队</span><strong>{playerFleets.length}</strong></div>
          <div><span>战力 EP</span><strong>{myEP.toLocaleString()}</strong></div>
          <div><span>运营点</span><strong>{state.operationPoints ?? 0}/{state.operationPointsMax ?? CAMPAIGN_BALANCE.operationPointsPerXun}</strong></div>
          <div><span>中立据点</span><strong>{state.nodes.filter((node) => node.ownerId === 'neutral').length}</strong></div>
        </div>
        <div className="intel-footer">地表地形数据已同步 · {formatDate(state)}</div>
      </aside>

      {mapViewMode === '3d' ? (
        <Strategic3DMap state={state} selectedNodeId={selectedNode.id} onSelectNode={onSelectNode} />
      ) : (
        <>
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
          <pattern id="mapGrid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(125,211,252,0.08)" strokeWidth="0.8" />
            <circle cx="2" cy="2" r="1.2" fill="rgba(125,211,252,0.16)" />
          </pattern>
          <pattern id="terrainHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(22)">
            <path d="M 0 0 L 0 12" stroke="rgba(245,158,11,0.12)" strokeWidth="1" />
          </pattern>
          <linearGradient id="mapBase" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#172234" />
            <stop offset="0.52" stopColor="#101827" />
            <stop offset="1" stopColor="#090f1b" />
          </linearGradient>
        </defs>

        {/* One continuous top-down ground theater. Provinces and roads sit on the same terrain plane. */}
        <rect x="0" y="0" width="1024" height="576" fill="url(#mapBase)" />
        <image href="/art/mars_campaign_map_macro.png" x="0" y="0" width="1024" height="576" preserveAspectRatio="xMidYMid slice" opacity="0.82" />
        <rect x="0" y="0" width="1024" height="576" fill="rgba(6,10,18,0.18)" />
        <rect x="0" y="0" width="1024" height="576" fill="url(#mapGrid)" />
        <path d="M 0 0 H 1024 V 576 H 0 Z" fill="url(#terrainHatch)" opacity="0.38" />
        <rect x="18" y="18" width="988" height="540" rx="18" fill="none" stroke="rgba(245,158,11,0.22)" strokeWidth="2" />

        {Object.entries(regionOutlines).map(([regionId, outline]) => {
          const region = MARS_REGIONS[regionId as keyof typeof MARS_REGIONS];
          if (!region || outline.length < 3) return null;
          return (
            <polygon
              key={`region_outline_${regionId}`}
              points={outline.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
              fill="none"
              stroke={region.color}
              strokeWidth="2.8"
              strokeDasharray="9 7"
              strokeLinejoin="round"
              opacity="0.68"
              pointerEvents="none"
            />
          );
        })}

        <text x="44" y="38" fill="#f59e0b" fontSize="13" fontWeight="800" letterSpacing="2">火星地表战区 · SURFACE CAMPAIGN</text>
        <text x="662" y="38" fill="#7dd3fc" fontSize="13" fontWeight="800" letterSpacing="2">北部火山脊 · VOLCANIC RIDGE</text>
        <text x="74" y="548" fill="rgba(251,191,36,0.58)" fontSize="11" fontWeight="700" letterSpacing="1.4">南极冰盖荒原 / POLAR WASTELAND</text>
        <text x="716" y="548" fill="rgba(216,180,254,0.58)" fontSize="11" fontWeight="700" letterSpacing="1.4">东部盐原 / EASTERN SALT BASIN</text>

        {/* Interlocking ground provinces */}
        {state.nodes.map((node) => {
          const shape = provinceShapes[node.id];
          if (!shape) return null;
          const fac = state.factions.find((f) => f.id === node.ownerId);
          const region = node.regionId ? MARS_REGIONS[node.regionId] : undefined;
          const politicalColor = fac?.color ?? '#64748b';
          const threatColor = node.ownerId === 'player' ? '#34d399' : node.ownerId === 'neutral' ? '#f59e0b' : node.garrisonPower >= 3000 ? '#ef4444' : '#f97316';
          const linkedToPlayer = node.ownerId === 'player' || node.neighbors.some((id) => state.nodes.find((other) => other.id === id)?.ownerId === 'player');
          const routeColor = linkedToPlayer ? '#38bdf8' : '#334155';
          const color = mapLayer === 'region' ? region?.color ?? politicalColor : mapLayer === 'threat' ? threatColor : mapLayer === 'route' ? routeColor : politicalColor;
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
            : mapLayer === 'route'
            ? linkedToPlayer ? 0.36 : 0.08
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
                strokeWidth={isSelected ? 2.8 : isJustCaptured ? 3.2 : isHovered ? 2.2 : 0.7}
                strokeOpacity={isSelected || isHovered || isReachable || isJustCaptured ? 0.95 : 0.12}
                strokeLinejoin="round"
                style={{ transition: 'fill-opacity 0.18s ease, stroke-width 0.15s ease' }}
              />
              {/* Subtle inner beveled province border */}
              <polygon
                points={shape.innerPointsStr}
                fill="none"
                stroke={isSelected ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.12)'}
                strokeWidth="1"
                strokeDasharray={node.env === 'mars' ? undefined : '4 3'}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          );
        })}

        {/* Inter-province supply corridors and ground roads */}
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
          const nodeKind = node.nodeKind ?? (node.commerceLv >= 4 ? 'city' : 'outpost');
          const isMajorCity = nodeKind === 'city';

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

              <NodeModelGlyph kind={nodeKind} color={color} selected={isSelected} scale={isMajorCity ? 0.9 : 0.74} />

              {node.neutralUnit && node.ownerId === 'neutral' && (
                <g transform="translate(22, -22)">
                  <circle r="12" fill="#111827" stroke="#f97316" strokeWidth="1.7" />
                  <text y="4" textAnchor="middle" fontSize="11">⚔</text>
                  <text x="16" y="4" fill="#fdba74" fontSize="9" fontWeight="800">{node.neutralUnit.badge}</text>
                </g>
              )}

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
                  {fac ? fac.shortName : node.neutralUnit ? `中立·${node.neutralUnit.badge}` : '无主'} · {displayPower}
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

              {enemyFleets
                .filter((enemy) => enemy.nodeId === node.id)
                .map((enemy, enemyIdx) => {
                  const enemyFaction = state.factions.find((faction) => faction.id === enemy.factionId);
                  const stanceLabel = enemy.stance === 'siege' ? '围攻' : enemy.stance === 'raid' ? '袭扰' : '推进';
                  return (
                    <g key={enemy.id} transform={`translate(0, ${-56 - (fleetsHere.length + enemyIdx) * 22})`}>
                      <rect x="-52" y="-12" width="104" height="20" rx="5" fill="rgba(127,29,29,0.92)" stroke={enemyFaction?.color ?? '#fb7185'} strokeWidth="1.2" />
                      <text y="3" textAnchor="middle" fill="#fff" fontSize="10.5" fontWeight="800">
                        ⚔ {enemyFaction?.shortName ?? '敌军'} · {stanceLabel}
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
        </>
      )}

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

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
          <svg width="108" height="76" viewBox="-54 -40 108 80" aria-label={`${selectedNode.name}模型`}>
            <NodeModelGlyph kind={selectedNodeKind} color={owner?.color ?? '#f97316'} selected scale={1.02} />
          </svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 'var(--fs-md)', color: '#fff', display: 'block' }}>{selectedNode.name}</strong>
            <span className="tag" style={{ color: owner?.color ?? '#94a3b8' }}>
              {owner ? owner.shortName : selectedNode.neutralUnit ? `中立·${selectedNode.neutralUnit.badge}` : '无主'}
            </span>
            {selectedRegion && (
              <span className="tag" style={{ color: selectedRegion.color, marginLeft: 5 }}>
                {selectedRegion.name}
              </span>
            )}
            {(selectedNode.siegeTurns ?? 0) > 0 && selectedNode.ownerId === 'player' && (
              <span className="tag danger" style={{ marginLeft: 5 }}>
                围攻 {selectedNode.siegeTurns}旬
              </span>
            )}
          </div>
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
            <span className="kpi-label">区域地形</span>
            <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: '#38bdf8' }}>
              {selectedRegion?.name ?? ENV_LABEL[selectedNode.env].slice(0, 2)}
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

