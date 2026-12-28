import React, { useMemo, useState } from 'react';
import { getPilotSkill } from '../data/pilotSkills';
import {
  activatePilotSkill,
  buildManualBattleResult,
  CombatUnit,
  createTacticalBattle,
  executeAttack,
  getReachableHexes,
  hexDistance,
  performBoardEnemyShip,
  performDockResupply,
  previewAttack,
  runEnemyPhase,
  TacticalState,
} from '../engine/hexBattle';
import { sound } from '../engine/sound';
import { AimMode, BattleContext, BattleResult, Fleet, MechUnit, Pilot } from '../types';
import { TacticalUnitSprite } from './MechaVisuals';
import { Tactical3DStage } from './Tactical3DStage';

interface HexBattleViewProps {
  ctx: BattleContext;
  playerFleet: Fleet;
  allMechs: MechUnit[];
  allPilots: Pilot[];
  onFinish: (result: BattleResult) => void;
}

interface FloatingFx {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
}

interface ShotFx {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  blastColor: string;
}

interface CinematicFx {
  attackerUid: string;
  targetUid: string;
  weaponName: string;
  damage: number;
  hit: boolean;
  damageType: 'kinetic' | 'blunt' | 'pierce' | 'beam';
}

const HEX_R = 34;
const HEX_W = Math.sqrt(3) * HEX_R;
const HEX_H = 2 * HEX_R;

function hexCenter(col: number, row: number) {
  const x = 58 + col * HEX_W + (row % 2 === 1 ? HEX_W / 2 : 0);
  const y = 55 + row * (HEX_H * 0.75);
  return { x, y };
}

function hexPolygonPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

export const HexBattleView: React.FC<HexBattleViewProps> = ({
  ctx,
  playerFleet,
  allMechs,
  allPilots,
  onFinish,
}) => {
  const [tState, setTState] = useState<TacticalState>(() =>
    createTacticalBattle(ctx, playerFleet, allMechs, allPilots)
  );
  const [hoverTargetUid, setHoverTargetUid] = useState<string | null>(null);
  const [floatingFxs, setFloatingFxs] = useState<FloatingFx[]>([]);
  const [shotFxs, setShotFxs] = useState<ShotFx[]>([]);
  const [shaking, setShaking] = useState(false);
  const [showLogPanel, setShowLogPanel] = useState(true);
  const [mapZoom, setMapZoom] = useState(1);
  const [cinematic, setCinematic] = useState<CinematicFx | null>(null);
  const [combatSpeed, setCombatSpeed] = useState<1 | 2 | 3>(1);
  const [battleViewMode, setBattleViewMode] = useState<'2d' | '3d'>('3d');

  const pushFloat = (x: number, y: number, text: string, color: string) => {
    const id = Date.now() + Math.random();
    setFloatingFxs((prev) => [...prev, { id, x, y, text, color }]);
    setTimeout(() => {
      setFloatingFxs((prev) => prev.filter((f) => f.id !== id));
    }, 1050);
  };

  const pushShot = (x1: number, y1: number, x2: number, y2: number, color: string, width: number, blastColor: string) => {
    const id = Date.now() + Math.random();
    setShotFxs((prev) => [...prev, { id, x1, y1, x2, y2, color, width, blastColor }]);
    setTimeout(() => {
      setShotFxs((prev) => prev.filter((f) => f.id !== id));
    }, 450);
  };

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 340);
    });
  };

  const selectedUnit = tState.units.find((u) => u.uid === tState.selectedUid && u.hp > 0) ?? null;
  const selectedWeapon =
    selectedUnit?.weapons.find((w) => w.id === tState.selectedWeaponId) ?? selectedUnit?.weapons[0] ?? null;

  const reachableHexes = useMemo(() => {
    if (!selectedUnit || selectedUnit.side !== 'player' || selectedUnit.hasMoved || tState.finished) {
      return new Set<string>();
    }
    return getReachableHexes(tState, selectedUnit);
  }, [tState, selectedUnit]);

  const attackableEnemyUids = useMemo(() => {
    const set = new Set<string>();
    if (!selectedUnit || !selectedWeapon || selectedUnit.side !== 'player' || selectedUnit.hasActed || tState.finished) {
      return set;
    }
    if ((selectedUnit.ammoLeft[selectedWeapon.id] ?? 1) <= 0) return set;
    const extraRange = selectedUnit.activeSkills?.snipe && selectedWeapon.rangeMax >= 2 ? 1 : 0;
    for (const u of tState.units) {
      if (u.side === 'enemy' && u.hp > 0) {
        const d = hexDistance(selectedUnit.col, selectedUnit.row, u.col, u.row);
        if (d >= selectedWeapon.rangeMin && d <= selectedWeapon.rangeMax + extraRange) {
          set.add(u.uid);
        }
      }
    }
    return set;
  }, [tState, selectedUnit, selectedWeapon]);

  const hoveredEnemy = tState.units.find((u) => u.uid === hoverTargetUid && u.hp > 0);
  const hoverPreview =
    selectedUnit && selectedWeapon && hoveredEnemy && attackableEnemyUids.has(hoveredEnemy.uid)
      ? previewAttack(tState, selectedUnit, hoveredEnemy, selectedWeapon, tState.aimMode)
      : null;

  const playerShip = tState.units.find((u) => u.side === 'player' && u.isWarship && u.hp > 0);
  const enemyShip = tState.units.find((u) => u.side === 'enemy' && u.isWarship && u.hp > 0);

  const canDock =
    selectedUnit &&
    !selectedUnit.isWarship &&
    !selectedUnit.hasActed &&
    playerShip &&
    hexDistance(selectedUnit.col, selectedUnit.row, playerShip.col, playerShip.row) <= 1;

  const canBoard =
    selectedUnit &&
    !selectedUnit.isWarship &&
    !selectedUnit.hasActed &&
    enemyShip &&
    enemyShip.hp <= enemyShip.maxHp * 0.45 &&
    hexDistance(selectedUnit.col, selectedUnit.row, enemyShip.col, enemyShip.row) <= 1;

  const handleHexClick = (col: number, row: number) => {
    if (tState.finished || tState.phase !== 'player') return;
    const unitHere = tState.units.find((u) => u.hp > 0 && u.col === col && u.row === row);

    if (unitHere && unitHere.side === 'player') {
      sound.playClick();
      setTState((s) => ({
        ...s,
        selectedUid: unitHere.uid,
        selectedWeaponId: unitHere.weapons[0]?.id ?? null,
      }));
      return;
    }

    if (unitHere && unitHere.side === 'enemy' && selectedUnit && selectedWeapon) {
      if (attackableEnemyUids.has(unitHere.uid)) {
        const beforeHp = unitHere.hp;
        const beforeNla = unitHere.nla;
        const fromPos = hexCenter(selectedUnit.col, selectedUnit.row);
        const toPos = hexCenter(unitHere.col, unitHere.row);

        // Sound based on weapon type
        if (selectedWeapon.id === 'shd_missile_6') sound.playMissileFire();
        else if (selectedWeapon.damageType === 'beam') sound.playBeamFire();
        else if (selectedWeapon.damageType === 'blunt' || selectedWeapon.damageType === 'pierce') sound.playBluntHit();
        else sound.playKineticFire();

        const nextState = executeAttack(tState, selectedUnit.uid, unitHere.uid, selectedWeapon.id, tState.aimMode);
        const afterTarget = nextState.units.find((u) => u.uid === unitHere.uid);
        const dmg = beforeHp - (afterTarget?.hp ?? 0);
        const nlaLost = beforeNla - (afterTarget?.nla ?? 0);

        if (combatSpeed < 3) {
          setCinematic({
            attackerUid: selectedUnit.uid,
            targetUid: unitHere.uid,
            weaponName: selectedWeapon.name,
            damage: dmg,
            hit: dmg > 0,
            damageType: selectedWeapon.damageType,
          });
          window.setTimeout(() => setCinematic(null), combatSpeed === 2 ? 620 : 1150);
        } else {
          setCinematic(null);
        }

        const tracerColor =
          selectedWeapon.damageType === 'beam'
            ? '#38bdf8'
            : selectedWeapon.damageType === 'blunt'
            ? '#f59e0b'
            : '#fbbf24';
        pushShot(
          fromPos.x,
          fromPos.y,
          toPos.x,
          toPos.y,
          tracerColor,
          selectedWeapon.damageType === 'beam' ? 6 : 3,
          dmg > 0 ? '#f97316' : '#94a3b8'
        );

        if (dmg > 0) {
          pushFloat(toPos.x, toPos.y - 16, `-${dmg} HP`, dmg >= 350 ? '#fde047' : '#f87171');
          if (nlaLost >= 15) {
            pushFloat(toPos.x, toPos.y + 4, `NLA -${nlaLost}%`, '#38bdf8');
          }
          if (dmg >= 300 || (afterTarget?.hp ?? 0) <= 0) {
            triggerShake();
          }
          if ((afterTarget?.hp ?? 0) <= 0) {
            sound.playExplosion();
            pushFloat(toPos.x, toPos.y - 34, '☠️ 击破！', '#facc15');
          }
          if (nextState.finished && nextState.victory) {
            setTimeout(() => sound.playVictory(), 280);
          }
        } else {
          pushFloat(toPos.x, toPos.y - 16, 'MISS 回避', '#cbd5e1');
        }

        setTState(nextState);
        setHoverTargetUid(null);
      }
      return;
    }

    // Move to reachable empty hex
    if (!unitHere && selectedUnit && reachableHexes.has(`${col},${row}`)) {
      sound.playMove();
      setTState((s) => {
        const next = structuredClone(s);
        const u = next.units.find((x) => x.uid === selectedUnit.uid);
        if (u) {
          u.movedDist = hexDistance(u.col, u.row, col, row);
          u.col = col;
          u.row = row;
          u.hasMoved = true;
        }
        return next;
      });
    }
  };

  const handleOverclock = () => {
    if (!selectedUnit || !selectedUnit.canOverclock || selectedUnit.overclocked) return;
    sound.playOverclock();
    const pos = hexCenter(selectedUnit.col, selectedUnit.row);
    pushFloat(pos.x, pos.y - 24, '⚡ 双炉超频启动!', '#fde047');
    setTState((s) => {
      const next = structuredClone(s);
      const u = next.units.find((x) => x.uid === selectedUnit.uid);
      if (u) {
        u.overclocked = true;
        u.will = Math.min(150, u.will + 20);
        next.logs.unshift(`⚡ 【铁楔极限超频启动！】${u.name} 反应炉过载：本回合攻击 +30%、移动 +2，击破可再动！`);
      }
      return next;
    });
  };

  const handleEndPlayerTurn = () => {
    if (tState.finished) return;
    sound.playKineticFire();
    const prevUnits = tState.units;
    const nextState = runEnemyPhase(tState);
    // Show floating damage on player units hit during enemy phase
    for (const u of nextState.units) {
      if (u.side === 'player') {
        const old = prevUnits.find((p) => p.uid === u.uid);
        if (old && old.hp > u.hp) {
          const pos = hexCenter(u.col, u.row);
          pushFloat(pos.x, pos.y - 16, `-${old.hp - u.hp}`, '#ef4444');
          triggerShake();
        }
      }
    }
    setTState(nextState);
  };

  const tileFill = (terrain: string) => {
    if (terrain === 'obstacle') return tState.env === 'mars' ? 'rgba(69,26,3,0.78)' : 'rgba(30,27,75,0.82)';
    if (terrain === 'high') return 'rgba(154,52,18,0.62)';
    if (terrain === 'cover') return 'rgba(30,41,59,0.65)';
    return tState.env === 'mars' ? 'rgba(28,16,11,0.34)' : tState.env === 'orbit' ? 'rgba(11,19,34,0.62)' : 'rgba(19,16,32,0.62)';
  };

  const renderUnit = (u: CombatUnit) => {
    const { x, y } = hexCenter(u.col, u.row);
    const isSel = u.uid === selectedUnit?.uid;
    const isTargetable = attackableEnemyUids.has(u.uid);
    const hpPct = Math.max(0, u.hp / u.maxHp);
    const nlaPct = u.maxNla > 0 ? Math.max(0, u.nla / u.maxNla) : 0;

    return (
      <g
        key={u.uid}
        transform={`translate(${x}, ${y})`}
        style={{ cursor: 'pointer', transition: 'transform 0.22s ease-out' }}
        onClick={(e) => {
          e.stopPropagation();
          handleHexClick(u.col, u.row);
        }}
        onMouseEnter={() => u.side === 'enemy' && setHoverTargetUid(u.uid)}
        onMouseLeave={() => setHoverTargetUid(null)}
      >
        {isSel && <circle r="27" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5 3" />}
        {isTargetable && <circle r="27" fill="rgba(239,68,68,0.2)" stroke="#ef4444" strokeWidth="2.5" />}

        <TacticalUnitSprite
          isWarship={u.isWarship}
          side={u.side}
          frameId={u.frameId}
          overclocked={u.overclocked}
          dimmed={u.side === 'player' && u.hasActed}
        />

        {/* HP Bar */}
        <rect x="-20" y="15" width="40" height="4.5" fill="#090d14" stroke="#334155" strokeWidth="0.6" />
        <rect
          x="-20"
          y="15"
          width={40 * hpPct}
          height="4.5"
          fill={u.side === 'player' ? '#10b981' : '#ef4444'}
        />

        {/* NLA Coating Bar */}
        <rect x="-20" y="20.5" width="40" height="3.2" fill="#090d14" />
        <rect x="-20" y="20.5" width={40 * nlaPct} height="3.2" fill="#38bdf8" />

        {/* Status icons */}
        <text y="-19" textAnchor="middle" fontSize="12" fill="#fde047" fontWeight="700">
          {u.overclocked ? '⚡' : ''}
          {u.staggered ? '💫' : ''}
          {u.crippledWeapon ? '🔧' : ''}
          {u.crippledLegs ? '⛓️' : ''}
          {u.nla <= 30 && u.maxNla > 0 ? '破甲' : ''}
        </text>
      </g>
    );
  };

  const cinematicAttacker = cinematic ? tState.units.find((u) => u.uid === cinematic.attackerUid) : null;
  const cinematicTarget = cinematic ? tState.units.find((u) => u.uid === cinematic.targetUid) : null;
  const fallbackLoadout = allMechs[0]?.loadout;
  const attackerLoadout = allMechs.find((m) => m.id === cinematicAttacker?.sourceId)?.loadout ?? fallbackLoadout;
  const targetLoadout = allMechs.find((m) => m.id === cinematicTarget?.sourceId)?.loadout ?? allMechs[1]?.loadout ?? fallbackLoadout;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100dvh', background: '#090b10', overflow: 'hidden' }}>
      {/* Top tactical header */}
      <div className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="brand-badge">六边形战棋指挥</span>
          <strong style={{ fontSize: 'var(--fs-base)' }}>{ctx.title}</strong>
          <span className="tag">第 {tState.turn} 回合</span>
          <span className="tag warn">
            目标 {{ assault: '夺取据点', defense: '守住据点', intercept: '拦截目标', salvage: '夺取残骸', capture: '瘫痪要塞指挥舰', escort: '护送商队脱离战区' }[ctx.objective ?? 'assault']}
          </span>
          {ctx.surfaceTerrain && (
            <span className="tag" style={{ color: '#38bdf8' }}>
              地形 {{ plain: '平原', canyon: '峡谷', basin: '盆地', volcanic: '火山脊', ice: '冰缘', salt: '盐原', crater: '陨坑', highland: '高地' }[ctx.surfaceTerrain]}
            </span>
          )}
          {tState.sandstormActive && <span className="tag warn">🌪️ 火星沙尘暴（远程命中 -20%）</span>}
        </div>
        <div className="top-actions">
          <span className="tag ok">打捞：{tState.salvagedParts.length}件</span>
          <button onClick={() => setMapZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}>🔍+</button>
          <button onClick={() => setMapZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}>🔍-</button>
          <button
            onClick={() => setCombatSpeed((speed) => (speed === 1 ? 2 : speed === 2 ? 3 : 1))}
            title="切换战斗演出速度"
          >
            {combatSpeed === 1 ? '演出 x1' : combatSpeed === 2 ? '演出 x2' : '跳过演出'}
          </button>
          <button
            className={battleViewMode === '3d' ? 'primary' : ''}
            onClick={() => {
              sound.playClick();
              setBattleViewMode((mode) => (mode === '2d' ? '3d' : '2d'));
            }}
          >
            {battleViewMode === '3d' ? '▣ 3D 战场' : '◇ 2D 战棋'}
          </button>
          <button onClick={() => setShowLogPanel((v) => !v)}>
            {showLogPanel ? '⛶ 放大战场' : '📡 显示电报'}
          </button>
          {tState.finished ? (
            <button
              className="primary"
              onClick={() => {
                sound.playClick();
                onFinish(buildManualBattleResult(ctx, tState, playerFleet, allMechs));
              }}
            >
              🏆 结算战果并返回星图
            </button>
          ) : (
            <>
              <button className="primary" onClick={handleEndPlayerTurn}>
                结束我方回合 ▶（敌方行动）
              </button>
              <button
                onClick={() => {
                  sound.playAlert();
                  const res = buildManualBattleResult(ctx, { ...tState, victory: false }, playerFleet, allMechs);
                  onFinish(res);
                }}
              >
                全军撤退
              </button>
            </>
          )}
        </div>
      </div>

      {cinematic && cinematicAttacker && cinematicTarget && attackerLoadout && targetLoadout && (
        <div
          className={`battle-cinematic battle-cinematic--${cinematic.damageType}`}
          role="status"
          aria-live="polite"
          onClick={() => setCinematic(null)}
        >
          <div className="battle-cinematic__scanlines" />
          <div className="battle-cinematic__frame" onClick={(e) => e.stopPropagation()}>
            <div className="battle-cinematic__eyebrow">TACTICAL LINK // 武装演出</div>
            <div className="battle-cinematic__title">{cinematic.weaponName}</div>
            <div className="battle-cinematic__arena">
              <div className="battle-cinematic__unit battle-cinematic__unit--attacker">
                <img
                  className="battle-cinematic__real-mecha"
                  src={cinematicAttacker.side === 'player' ? '/art/mecha_shura_realistic.png' : '/art/mecha_security_realistic.png'}
                  alt=""
                />
                <strong>{cinematicAttacker.name}</strong>
                <span className="tag ok">攻击方 · {cinematicAttacker.side === 'player' ? '黑铁社' : '敌军'}</span>
              </div>
              <div className="battle-cinematic__impact">
                <div className={`battle-cinematic__slash ${cinematic.hit ? 'is-hit' : 'is-miss'}`}>{cinematic.hit ? '⚡' : '×'}</div>
                <div className="battle-cinematic__damage">{cinematic.hit ? `-${cinematic.damage} HP` : 'MISS'}</div>
                <div className="battle-cinematic__line" />
                <button className="primary" onClick={() => setCinematic(null)}>跳过演出</button>
              </div>
              <div className="battle-cinematic__unit battle-cinematic__unit--target">
                <img
                  className="battle-cinematic__real-mecha"
                  src={cinematicTarget.side === 'player' ? '/art/mecha_shura_realistic.png' : '/art/mecha_security_realistic.png'}
                  alt=""
                />
                <strong>{cinematicTarget.name}</strong>
                <span className="tag warn">受击方 · {cinematicTarget.side === 'player' ? '黑铁社' : '敌军'}</span>
              </div>
            </div>
            <div className="battle-cinematic__hint">点击空白处或“跳过演出”立即返回战棋视图</div>
          </div>
        </div>
      )}

      {/* Main battlefield + side panel */}
      <div className="split-layout">
        {/* SVG Hex Map */}
        <div
          className={`panel pane-primary ${shaking ? 'battle-shake' : ''}`}
          style={{
            padding: 0,
            position: 'relative',
            overflow: 'hidden',
            backgroundImage:
              tState.env === 'mars'
                ? 'linear-gradient(180deg, rgba(16,10,8,0.3), rgba(16,10,8,0.52)), url("/art/battlefront_mars.png")'
                : 'linear-gradient(180deg, rgba(10,12,18,0.58), rgba(10,12,18,0.78)), url("/art/mars_surface_map.jpg")',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          {tState.sandstormActive && <div className="sandstorm-overlay" />}

          {battleViewMode === '3d' ? (
            <Tactical3DStage
              state={tState}
              reachableHexes={reachableHexes}
              attackableEnemyUids={attackableEnemyUids}
              onHexClick={handleHexClick}
              onHoverEnemy={setHoverTargetUid}
              mechCatalog={[...allMechs, ...ctx.enemyMechs]}
              cinematic={cinematic}
            />
          ) : (
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg
            viewBox="0 0 760 430"
            style={{
              width: `${Math.round(100 * mapZoom)}%`,
              minWidth: Math.round(620 * mapZoom),
              height: '100%',
              userSelect: 'none',
              position: 'relative',
              zIndex: 1,
            }}
          >
            {tState.tiles.map((t) => {
              const { x, y } = hexCenter(t.col, t.row);
              const k = `${t.col},${t.row}`;
              const isReach = reachableHexes.has(k);
              return (
                <g
                  key={k}
                  onClick={() => handleHexClick(t.col, t.row)}
                  style={{ cursor: isReach ? 'pointer' : 'default' }}
                >
                  <polygon
                    points={hexPolygonPoints(x, y, HEX_R - 1.5)}
                    fill={isReach ? 'rgba(56,189,248,0.24)' : tileFill(t.terrain)}
                    stroke={isReach ? '#38bdf8' : '#334155'}
                    strokeWidth={isReach ? 1.9 : 1}
                  />
                  {t.terrain === 'obstacle' && (
                    <text x={x} y={y + 4} textAnchor="middle" fill="#cbd5e1" fontSize="13.5">
                      🪨陨石
                    </text>
                  )}
                  {t.terrain === 'high' && (
                    <text x={x} y={y + 24} textAnchor="middle" fill="#fb923c" fontSize="9">
                      高地
                    </text>
                  )}
                  {t.terrain === 'cover' && (
                    <text x={x} y={y + 24} textAnchor="middle" fill="#94a3b8" fontSize="9">
                      掩体
                    </text>
                  )}
                </g>
              );
            })}

            {tState.units.filter((u) => u.hp > 0).map(renderUnit)}

            {/* Shot tracers & impact shockwaves */}
            {shotFxs.map((fx) => (
              <g key={fx.id}>
                <line
                  x1={fx.x1}
                  y1={fx.y1}
                  x2={fx.x2}
                  y2={fx.y2}
                  stroke={fx.color}
                  strokeWidth={fx.width}
                  strokeLinecap="round"
                  className="fx-tracer"
                />
                <circle cx={fx.x2} cy={fx.y2} r="10" fill="none" stroke={fx.blastColor} className="fx-blast-ring" />
              </g>
            ))}

            {/* Floating damage / crit / NLA text */}
            {floatingFxs.map((fx) => (
              <text
                key={fx.id}
                x={fx.x}
                y={fx.y}
                textAnchor="middle"
                fill={fx.color}
                fontSize="14"
                fontWeight="800"
                stroke="#090d14"
                strokeWidth="3"
                paintOrder="stroke"
                className="fx-float-text"
              >
                {fx.text}
              </text>
            ))}
              </svg>
            </div>
          )}

          {/* Hover Attack Preview Floating Card */}
          {hoverPreview && hoveredEnemy && selectedWeapon && (
            <div
              className="card"
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                width: 265,
                borderColor: '#ef4444',
                background: 'rgba(15, 23, 42, 0.95)',
                pointerEvents: 'none',
                zIndex: 10,
              }}
            >
              <div style={{ fontWeight: 700, color: '#f87171', marginBottom: 4 }}>
                🎯 攻击预判 → {hoveredEnemy.name}
              </div>
              <div style={{ fontSize: 'var(--fs-sm)', display: 'flex', justifyContent: 'space-between' }}>
                <span>命中率：<strong>{hoverPreview.hitChance}%</strong></span>
                <span>预计伤害：<strong style={{ color: '#fbbf24' }}>{hoverPreview.expectedDamage}</strong></span>
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: '#38bdf8', marginTop: 3 }}>
                NLA 镀层剥落：-{hoverPreview.nlaStrip}%（敌当前 NLA {hoveredEnemy.nla}%）
              </div>
              {hoverPreview.chargeBonusPct > 0 && (
                <div style={{ fontSize: 'var(--fs-xs)', color: '#f59e0b' }}>
                  🔥 质量冲锋增伤：+{hoverPreview.chargeBonusPct}%
                </div>
              )}
              {hoverPreview.flanked && (
                <div style={{ fontSize: 'var(--fs-xs)', color: '#10b981' }}>✓ 触发对角夹击（命中/暴击 +15%）</div>
              )}
              {hoverPreview.willKnockback && (
                <div style={{ fontSize: 'var(--fs-xs)', color: hoverPreview.knockbackSlam ? '#f87171' : '#cbd5e1' }}>
                  {hoverPreview.knockbackSlam
                    ? '💥 背后受阻！触发撞墙追加 145 真伤 + 失衡！'
                    : '💨 命中将击退目标 1 格'}
                </div>
              )}
              <div style={{ fontSize: 'var(--fs-xs)', color: '#facc15', marginTop: 3 }}>
                击破打捞完整零件率：{hoverPreview.salvageRate}%
              </div>
            </div>
          )}

          {/* Bottom Command Dock */}
          <div
            style={{
              borderTop: '1px solid var(--border)',
              background: '#111620',
              padding: '10px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              zIndex: 5,
            }}
          >
            {selectedUnit ? (
              <>
                <div>
                  <strong style={{ color: '#f59e0b', fontSize: 'var(--fs-base)' }}>{selectedUnit.name}</strong>{' '}
                  <span className="tag">HP {selectedUnit.hp}/{selectedUnit.maxHp}</span>{' '}
                  <span className="tag orbit">NLA {selectedUnit.nla}%</span>{' '}
                  <span className="tag">气力 {selectedUnit.will}</span>
                </div>

                {/* Weapon selector */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {selectedUnit.weapons.map((w) => {
                    const ammo = selectedUnit.ammoLeft[w.id] ?? 99;
                    const active = selectedWeapon?.id === w.id;
                    return (
                      <button
                        key={w.id}
                        className={active ? 'primary' : ''}
                        disabled={ammo <= 0}
                        onClick={() => {
                          sound.playClick();
                          setTState((s) => ({ ...s, selectedWeaponId: w.id }));
                        }}
                      >
                        {w.name} ({w.rangeMin}-{w.rangeMax}格 · 威{w.power}
                        {w.ammo > 0 ? ` · 弹${ammo}` : ''})
                      </button>
                    );
                  })}
                </div>

                {/* Pilot Active G-Gen Skills */}
                {selectedUnit.skills && selectedUnit.skills.length > 0 && !selectedUnit.hasActed && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="muted">机师技</span>
                    {selectedUnit.skills.map((sid) => {
                      const def = getPilotSkill(sid);
                      if (!def) return null;
                      const left = selectedUnit.skillUsesLeft[sid] ?? 0;
                      return (
                        <button
                          key={sid}
                          className="primary"
                          style={{ padding: '4px 9px', background: left > 0 ? 'linear-gradient(135deg, #7c3aed, #5b21b6)' : undefined, borderColor: left > 0 ? '#c084fc' : undefined }}
                          disabled={left <= 0}
                          title={def.shortDesc}
                          onClick={() => {
                            sound.playOverclock();
                            const pos = hexCenter(selectedUnit.col, selectedUnit.row);
                            pushFloat(pos.x, pos.y - 28, `${def.icon} ${def.name}!`, '#e879f9');
                            setTState((s) => activatePilotSkill(s, selectedUnit.uid, sid));
                          }}
                        >
                          {def.icon} {def.name} ({left})
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Aim Mode & Special Actions */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['normal', '常规打击'],
                      ['limb', '🔧瞄准拆件'],
                      ['emp', '⛓️EMP活捉'],
                      ['overkill', '💥过量引爆'],
                    ] as Array<[AimMode, string]>
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      className={tState.aimMode === m ? 'cyan' : ''}
                      onClick={() => {
                        sound.playClick();
                        setTState((s) => ({ ...s, aimMode: m }));
                      }}
                    >
                      {lbl}
                    </button>
                  ))}

                  {selectedUnit.canOverclock && !selectedUnit.overclocked && !selectedUnit.hasActed && (
                    <button className="danger" onClick={handleOverclock}>
                      ⚡ 铁楔超频
                    </button>
                  )}
                  {canDock && (
                    <button
                      className="success"
                      onClick={() => {
                        sound.playEquip();
                        const pos = hexCenter(selectedUnit.col, selectedUnit.row);
                        pushFloat(pos.x, pos.y - 18, '🛠️ 焊补+满弹!', '#10b981');
                        setTState((s) => performDockResupply(s, selectedUnit.uid));
                      }}
                    >
                      🛠️ 返舰焊补
                    </button>
                  )}
                  {canBoard && (
                    <button
                      className="primary"
                      onClick={() => {
                        sound.playVictory();
                        setTState((s) => performBoardEnemyShip(s, selectedUnit.uid));
                      }}
                    >
                      🏴‍☠️ 强行跳帮夺舰！
                    </button>
                  )}
                </div>
              </>
            ) : (
              <span style={{ color: 'var(--text-dim)' }}>点击我方蓝色/橙色单位开始行动。</span>
            )}
          </div>
        </div>

        {/* Right Combat Log */}
        {showLogPanel && (
        <div className="panel scroll-y pane-side-sm" style={{ gap: 8 }}>
          <strong style={{ color: 'var(--amber)' }}>📡 战场实时电报</strong>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)' }}>
            青色格子 = 可移动范围；红圈单位 = 当前武器射程内目标（悬停看精确预判，点击直接开火）。
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {tState.logs.slice(0, 22).map((l, i) => (
              <div
                key={i}
                style={{
                  fontSize: 'var(--fs-xs)',
                  color: i === 0 ? '#fef08a' : '#cbd5e1',
                  borderBottom: '1px solid #1e293b',
                  paddingBottom: 4,
                }}
              >
                {l}
              </div>
            ))}
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
