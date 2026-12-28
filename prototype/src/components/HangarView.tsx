import React, { useState } from 'react';
import { ARMORS, CHIPS, FRAMES, getFrame, THRUSTERS, WEAPONS } from '../data/parts';
import { calcMechEffectivePower, calcMechStats, getPilotMechAffinity } from '../engine/mechCalc';
import { sound } from '../engine/sound';
import { GameState, MechLoadout } from '../types';
import { Mecha3DViewer } from './Mecha3DViewer';
import { RealisticMechaPreview } from './MechaVisuals';

interface HangarViewProps {
  state: GameState;
  onUpdateMechLoadout: (mechId: string, loadout: MechLoadout, costCredits: number, costAlloy: number) => void;
  onAssignPilot: (mechId: string, pilotId: string) => void;
  onAssignMechLocation: (mechId: string, target: { kind: 'fleet'; fleetId: string } | { kind: 'garrison'; nodeId: string }) => void;
  onRepairAll: () => void;
  onMassProduce: (templateId: string, target: { kind: 'fleet'; fleetId: string } | { kind: 'garrison'; nodeId: string }) => void;
  onSaveTemplate: (name: string, loadout: MechLoadout) => void;
  onRepairPart: (partUid: string) => void;
  onReverseEngineer: (partUid: string) => void;
}

type LeftDrawerTab = 'roster' | 'produce' | 'salvage';

export const HangarView: React.FC<HangarViewProps> = ({
  state,
  onUpdateMechLoadout,
  onAssignPilot,
  onAssignMechLocation,
  onRepairAll,
  onMassProduce,
  onSaveTemplate,
  onRepairPart,
  onReverseEngineer,
}) => {
  const playerMechs = state.mechs.filter((m) => m.factionId === 'player');
  const playerFleets = state.fleets.filter((f) => f.factionId === 'player');
  const myNodes = state.nodes.filter((n) => n.ownerId === 'player');
  const [selectedMechId, setSelectedMechId] = useState<string>(playerMechs[0]?.id ?? '');
  const [leftTab, setLeftTab] = useState<LeftDrawerTab>('roster');
  const [previewMode, setPreviewMode] = useState<'3d' | '2d'>('3d');
  const [tplName, setTplName] = useState('');
  const [produceDest, setProduceDest] = useState<string>(`fleet:${playerFleets[0]?.id ?? ''}`);

  const getMechLocationValue = (mechId: string): string => {
    const fl = playerFleets.find((f) => f.mechIds.includes(mechId));
    if (fl) return `fleet:${fl.id}`;
    const nd = myNodes.find((n) => (n.garrisonMechIds ?? []).includes(mechId));
    if (nd) return `garrison:${nd.id}`;
    return `fleet:${playerFleets[0]?.id ?? ''}`;
  };

  const getMechLocationLabel = (mechId: string): string => {
    const fl = playerFleets.find((f) => f.mechIds.includes(mechId));
    if (fl) return `🚀 ${fl.warship.name.split('（')[0]}`;
    const nd = myNodes.find((n) => (n.garrisonMechIds ?? []).includes(mechId));
    if (nd) return `🛡️ 驻守·${nd.name}`;
    return '待编';
  };

  const parseDest = (val: string): { kind: 'fleet'; fleetId: string } | { kind: 'garrison'; nodeId: string } => {
    if (val.startsWith('garrison:')) return { kind: 'garrison', nodeId: val.slice(9) };
    return { kind: 'fleet', fleetId: val.slice(6) };
  };

  const selectedMech = playerMechs.find((m) => m.id === selectedMechId) ?? playerMechs[0];
  const [draft, setDraft] = useState<MechLoadout>(selectedMech?.loadout);

  const selectMech = (id: string) => {
    const m = playerMechs.find((x) => x.id === id);
    if (m) {
      sound.playClick();
      setSelectedMechId(id);
      setDraft(structuredClone(m.loadout));
    }
  };

  if (!selectedMech) return null;

  const stats = calcMechStats(draft);
  const currentStats = calcMechStats(selectedMech.loadout);
  const frame = getFrame(draft.frameId);
  const pilot = state.pilots.find((p) => p.id === selectedMech.pilotId);
  const marsEP = calcMechEffectivePower(
    { ...selectedMech, loadout: draft, maxHp: stats.maxHp, currentHp: Math.min(selectedMech.currentHp, stats.maxHp) },
    pilot,
    'mars'
  );

  const refitCredits = Math.max(0, Math.round((stats.totalCreditsCost - currentStats.totalCreditsCost) * 0.45));
  const refitAlloy = Math.max(0, Math.round((stats.totalAlloyCost - currentStats.totalAlloyCost) * 0.35));
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(selectedMech.loadout);
  const tacticalRole = stats.move >= 6 && stats.evade >= 28 ? '高速突击' : stats.armor >= 125 && stats.maxHp >= 1300 ? '重装护卫' : stats.grades.mars === 'S' || stats.grades.mars === 'A' ? '地表专精' : '通用作战';
  const statDelta = {
    ep: marsEP - calcMechEffectivePower(selectedMech, pilot, 'mars'),
    hp: stats.maxHp - currentStats.maxHp,
    armor: stats.armor - currentStats.armor,
    move: stats.move - currentStats.move,
  };

  const mainWeapons = WEAPONS.filter((w) => w.slot === 'main');
  const subWeapons = WEAPONS.filter((w) => w.slot === 'sub');
  const shdWeapons = WEAPONS.filter((w) => w.slot === 'shoulder');

  const toggleChip = (chipId: string) => {
    sound.playEquip();
    if (draft.chipIds.includes(chipId)) {
      setDraft({ ...draft, chipIds: draft.chipIds.filter((c) => c !== chipId) });
    } else if (draft.chipIds.length < frame.chipSlots) {
      setDraft({ ...draft, chipIds: [...draft.chipIds, chipId] });
    }
  };

  const damagedCount = playerMechs.filter((m) => m.currentHp < m.maxHp).length;
  const totalCap =
    playerFleets.reduce(
      (s, f) => s + (f.warship.classId === 'shp_cruiser' ? 10 : f.warship.classId === 'shp_frigate' ? 6 : 4),
      0
    ) +
    myNodes.length * 4;

  return (
    <div className="split-layout">
      {/* Left Clean Tabbed Column: Roster / Mass Produce / Salvage */}
      <div className="panel scroll-y pane-side">
        <div className="btn-group" style={{ marginBottom: 4 }}>
          <button
            className={leftTab === 'roster' ? 'primary' : ''}
            style={{ flex: 1 }}
            onClick={() => {
              sound.playClick();
              setLeftTab('roster');
            }}
          >
            编队 ({playerMechs.length}/{totalCap})
          </button>
          <button
            className={leftTab === 'produce' ? 'primary' : ''}
            style={{ flex: 1 }}
            onClick={() => {
              sound.playClick();
              setLeftTab('produce');
            }}
          >
            量产
          </button>
          <button
            className={leftTab === 'salvage' ? 'primary' : ''}
            style={{ flex: 1 }}
            onClick={() => {
              sound.playClick();
              setLeftTab('salvage');
            }}
          >
            打捞 ({state.inventoryParts.length})
          </button>
        </div>

        {leftTab === 'roster' && (
          <div className="data-list">
            {damagedCount > 0 && (
              <button className="success" style={{ width: '100%' }} onClick={onRepairAll}>
                🛠️ 一键全修 ({damagedCount} 台战损)
              </button>
            )}
            {playerMechs.map((m) => {
              const mPilot = state.pilots.find((p) => p.id === m.pilotId);
              const isSel = m.id === selectedMech.id;
              const hpPct = Math.round((m.currentHp / m.maxHp) * 100);
              return (
                <div
                  key={m.id}
                  className={`card ${isSel ? 'accent-left' : ''}`}
                  onClick={() => selectMech(m.id)}
                  style={{
                    cursor: 'pointer',
                    borderColor: isSel ? 'var(--amber)' : 'rgba(51,65,85,0.65)',
                    background: isSel ? '#232a38' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong style={{ color: m.loadout.frameId === 'frm_asura' ? '#fbbf24' : '#fff' }}>{m.name}</strong>
                    <span className="tag">EP {calcMechEffectivePower(m, mPilot, 'mars')}</span>
                  </div>
                  <div className="muted" style={{ marginBottom: 6 }}>
                    {getMechLocationLabel(m.id)} · {mPilot?.name ?? '无机师'} · HP {m.currentHp}/{m.maxHp}
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${hpPct}%`,
                        background: hpPct > 60 ? '#10b981' : hpPct > 30 ? '#f59e0b' : '#ef4444',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {leftTab === 'produce' && (
          <div className="data-list">
            <div className="data-row" style={{ padding: '7px 9px' }}>
              <span className="muted">列装去向</span>
              <select
                value={produceDest}
                onChange={(e) => setProduceDest(e.target.value)}
                style={{ flex: 1 }}
              >
                {playerFleets.map((fl) => (
                  <option key={fl.id} value={`fleet:${fl.id}`}>
                    🚀 {fl.warship.name.split('（')[0]} ({fl.mechIds.length}/{fl.warship.classId === 'shp_cruiser' ? 10 : fl.warship.classId === 'shp_frigate' ? 6 : 4})
                  </option>
                ))}
                {myNodes.map((n) => (
                  <option key={n.id} value={`garrison:${n.id}`}>
                    🛡️ 驻守：{n.name} ({(n.garrisonMechIds ?? []).length}/4)
                  </option>
                ))}
              </select>
            </div>
            {state.templates.map((tpl) => {
              const tStats = calcMechStats(tpl.loadout);
              const costC = Math.round(tStats.totalCreditsCost * 0.6);
              const costA = Math.round(tStats.totalAlloyCost * 0.55);
              const canBuild = state.credits >= costC && state.alloy >= costA;
              return (
                <div key={tpl.id} className="data-row">
                  <div className="data-row-main">
                    <strong>{tpl.name}</strong>
                    <span className="data-row-sub">
                      HP {tStats.maxHp} · NLA {tStats.nla}% · {costC.toLocaleString()}信用/{costA}矿
                    </span>
                  </div>
                  <button className="cyan" disabled={!canBuild} onClick={() => onMassProduce(tpl.id, parseDest(produceDest))}>
                    量产
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {leftTab === 'salvage' && (
          <div className="data-list">
            {state.inventoryParts.length === 0 ? (
              <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>暂无打捞零件</div>
            ) : (
              state.inventoryParts.map((p) => (
                <div key={p.uid} className="data-row">
                  <div className="data-row-main">
                    <strong>{p.name}</strong>
                    <span className="data-row-sub">{p.condition === 'intact' ? '完整' : `受损 · 修 ${p.repairCost}`}</span>
                  </div>
                  <div className="btn-group">
                    {p.condition === 'damaged' && (
                      <button disabled={state.credits < p.repairCost} onClick={() => onRepairPart(p.uid)}>
                        修复
                      </button>
                    )}
                    <button
                      className={p.partType === 'frame' ? 'cyan' : ''}
                      onClick={() => onReverseEngineer(p.uid)}
                    >
                      {p.partType === 'frame' ? '逆向' : '拆30矿'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right: Spacious Modular Assembly Workbench */}
      <div className="panel scroll-y pane-primary" style={{ gap: 12 }}>
        {/* Header Bar */}
        <div
          className="art-banner"
          style={{ backgroundImage: 'url("/art/asura_hangar.jpg")', padding: '12px 16px', flexShrink: 0 }}
        >
          <div
            className="art-banner-content"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
          >
            <div>
              <strong style={{ fontSize: 'var(--fs-lg)', color: '#fff' }}>{selectedMech.name}</strong>
              <span className="tag" style={{ marginLeft: 8, color: '#fde047' }}>{frame.traitName}</span>
            </div>
            <div className="btn-group">
              <span className="muted">编组</span>
              <select
                value={getMechLocationValue(selectedMech.id)}
                onChange={(e) => {
                  sound.playClick();
                  onAssignMechLocation(selectedMech.id, parseDest(e.target.value));
                }}
              >
                {playerFleets.map((fl) => (
                  <option key={fl.id} value={`fleet:${fl.id}`}>
                    🚀 {fl.warship.name.split('（')[0]} ({fl.mechIds.length}/{fl.warship.classId === 'shp_cruiser' ? 10 : fl.warship.classId === 'shp_frigate' ? 6 : 4})
                  </option>
                ))}
                {myNodes.map((n) => (
                  <option key={n.id} value={`garrison:${n.id}`}>
                    🛡️ 驻守：{n.name} ({(n.garrisonMechIds ?? []).length}/4)
                  </option>
                ))}
              </select>
              <span className="muted">机师</span>
              <select
                value={selectedMech.pilotId ?? ''}
                onChange={(e) => {
                  sound.playClick();
                  onAssignPilot(selectedMech.id, e.target.value);
                }}
              >
                <option value="">未分配</option>
                {state.pilots
                  .filter((p) => p.factionId === 'player' && p.role !== 'commander' && !p.isDisabled)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (铁楔{p.neuralTier} · 近{p.melee}/射{p.ranged})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </div>

        {/* Paper Doll + Clean KPI Stat Matrix */}
        <div className="hangar-preview-row">
          <div className="card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div className="btn-group" style={{ justifyContent: 'flex-end' }}>
              <button className={previewMode === '3d' ? 'primary' : ''} onClick={() => setPreviewMode('3d')}>
                3D 展示
              </button>
              <button className={previewMode === '2d' ? 'cyan' : ''} onClick={() => setPreviewMode('2d')}>
                2D 预览
              </button>
            </div>
            {previewMode === '3d' ? (
              <Mecha3DViewer loadout={draft} height={330} overclocked={draft.frameId === 'frm_asura'} />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 330 }}>
                <RealisticMechaPreview loadout={draft} size={330} overclocked={draft.frameId === 'frm_asura'} />
              </div>
            )}
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="kpi-grid">
              <div className="kpi-box">
                <span className="kpi-label">综合战力 EP</span>
                <span className="kpi-val" style={{ color: '#facc15' }}>{marsEP}</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">耐久 HP</span>
                <span className="kpi-val">{stats.maxHp}</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">护甲 / NLA</span>
                <span className="kpi-val" style={{ color: '#38bdf8' }}>{stats.armor} / {stats.nla}%</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">移动 / 回避</span>
                <span className="kpi-val">{stats.move}格 / {stats.evade}%</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">热负荷</span>
                <span className="kpi-val" style={{ color: stats.isOverheat ? '#ef4444' : '#f59e0b' }}>{stats.heat}/{stats.maxHeat}</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">战斗弹药</span>
                <span className="kpi-val" style={{ color: stats.finiteAmmoTypes > 0 ? '#fb923c' : '#94a3b8' }}>
                  {stats.finiteAmmoTypes > 0 ? `${stats.ammoCapacity} 发` : '无限'}
                </span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">稀有度 / 套装</span>
                <span className="kpi-val" style={{ color: stats.rarity === '史诗' ? '#f472b6' : stats.rarity === '稀有' ? '#c084fc' : stats.rarity === '精良' ? '#38bdf8' : '#cbd5e1', fontSize: 'var(--fs-sm)' }}>
                  {stats.rarity} · {stats.setName}
                </span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">地/轨/石 适性</span>
                <span className="kpi-val">
                  {stats.grades.mars}·{stats.grades.orbit}·{stats.grades.asteroid}
                </span>
              </div>
            </div>

            {/* Weight & Output Bars */}
            <div className="grid-2">
              <div className="card" style={{ padding: '8px 10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="muted">载重</span>
                  <strong style={{ color: stats.isIllegalOverweight ? '#ef4444' : stats.isLightLoad ? '#10b981' : '#f59e0b' }}>
                    {stats.weight}/{stats.maxWeight}t {stats.isLightLoad ? '(轻载+)' : stats.isOverweight ? '(超载)' : ''}
                  </strong>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.min(100, stats.weightRatio * 100)}%`,
                      background: stats.isIllegalOverweight ? '#ef4444' : stats.isLightLoad ? '#10b981' : '#f59e0b',
                    }}
                  />
                </div>
              </div>

              <div className="card" style={{ padding: '8px 10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="muted">出力</span>
                  <strong style={{ color: stats.isOverOutput ? '#ef4444' : '#38bdf8' }}>
                    {stats.outputUsed}/{stats.maxOutput}
                  </strong>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.min(100, (stats.outputUsed / stats.maxOutput) * 100)}%`,
                      background: stats.isOverOutput ? '#ef4444' : '#38bdf8',
                    }}
                  />
                </div>
              </div>

              <div className="card" style={{ padding: '8px 10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="muted">热负荷</span>
                  <strong style={{ color: stats.isOverheat ? '#ef4444' : '#f59e0b' }}>
                    {stats.heat}/{stats.maxHeat} {stats.isOverheat ? '(过热)' : ''}
                  </strong>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${Math.min(100, (stats.heat / stats.maxHeat) * 100)}%`, background: stats.isOverheat ? '#ef4444' : '#f59e0b' }} />
                </div>
              </div>
            </div>

            <div className="data-row" style={{ padding: '7px 10px' }}>
              <div className="data-row-main">
                <strong>战术定位 · {tacticalRole}</strong>
                <span className="data-row-sub">改装会同步改变机体形象和战斗属性 · 套装加成 +{Math.round(stats.setBonus * 100)}%</span>
              </div>
              {hasChanges ? (
                <span className="tag" style={{ color: statDelta.ep >= 0 ? '#34d399' : '#f87171' }}>
                  预览 EP {statDelta.ep >= 0 ? '+' : ''}{statDelta.ep} · HP {statDelta.hp >= 0 ? '+' : ''}{statDelta.hp} · 防 {statDelta.armor >= 0 ? '+' : ''}{statDelta.armor} · 移 {statDelta.move >= 0 ? '+' : ''}{statDelta.move}
                </span>
              ) : (
                <span className="tag ok">当前配置</span>
              )}
            </div>
            <div className="data-row" style={{ padding: '7px 10px' }}>
              <span className="muted">机师适配度</span>
              <strong style={{ color: getPilotMechAffinity(draft.frameId, pilot) >= 1.08 ? '#34d399' : getPilotMechAffinity(draft.frameId, pilot) < 1 ? '#f87171' : '#facc15' }}>
                {pilot ? `${Math.round(getPilotMechAffinity(draft.frameId, pilot) * 100)}% · ${pilot.name}` : '未编入机师'}
              </strong>
            </div>
          </div>
        </div>

        {/* Clean 6-Slot Dropdowns */}
        <div className="grid-2">
          <div className="data-row">
            <strong style={{ minWidth: 64 }}>骨架</strong>
            <select
              style={{ flex: 1 }}
              value={draft.frameId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, frameId: e.target.value, chipIds: [] });
              }}
            >
              {FRAMES.filter((f) => state.unlockedFrameIds.includes(f.id) || f.id === selectedMech.loadout.frameId).map((f) => (
                <option key={f.id} value={f.id}>
                  [T{f.tier}] {f.name} · HP{f.baseHp}
                </option>
              ))}
            </select>
          </div>

          <div className="data-row">
            <strong style={{ minWidth: 64 }}>装甲</strong>
            <select
              style={{ flex: 1 }}
              value={draft.armorId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, armorId: e.target.value });
              }}
            >
              {ARMORS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · 防{a.armor} NLA{a.nla}%
                </option>
              ))}
            </select>
          </div>

          <div className="data-row">
            <strong style={{ minWidth: 64 }}>推进</strong>
            <select
              style={{ flex: 1 }}
              value={draft.thrusterId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, thrusterId: e.target.value });
              }}
            >
              {THRUSTERS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · 移{t.move} ({t.grades.mars}/{t.grades.orbit}/{t.grades.asteroid})
                </option>
              ))}
            </select>
          </div>

          <div className="data-row">
            <strong style={{ minWidth: 64 }}>主武装</strong>
            <select
              style={{ flex: 1 }}
              value={draft.mainWeaponId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, mainWeaponId: e.target.value });
              }}
            >
              {mainWeapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · 威{w.power} ({w.rangeMin}-{w.rangeMax}格)
                </option>
              ))}
            </select>
          </div>

          <div className="data-row">
            <strong style={{ minWidth: 64 }}>副手</strong>
            <select
              style={{ flex: 1 }}
              value={draft.subWeaponId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, subWeaponId: e.target.value });
              }}
            >
              {subWeapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="data-row">
            <strong style={{ minWidth: 64 }}>肩挂</strong>
            <select
              style={{ flex: 1 }}
              value={draft.shoulderWeaponId}
              onChange={(e) => {
                sound.playEquip();
                setDraft({ ...draft, shoulderWeaponId: e.target.value });
              }}
            >
              {shdWeapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Chips */}
        <div className="card">
          <div className="section-title">
            <span>改造芯片 ({draft.chipIds.length}/{frame.chipSlots})</span>
          </div>
          <div className="btn-group">
            {CHIPS.map((c) => {
              const active = draft.chipIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  className={active ? 'primary' : ''}
                  onClick={() => toggleChip(c.id)}
                  title={c.desc}
                >
                  {active ? '✓ ' : ''}{c.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Action Footer */}
        <div className="data-row" style={{ gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flex: 1, minWidth: 220 }}>
            <input
              placeholder="另存为模板名称..."
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              style={{ flex: 1 }}
            />
            <button
              disabled={!tplName.trim() || !frame.massProducible || stats.isIllegalOverweight || stats.isOverOutput}
              onClick={() => {
                onSaveTemplate(tplName.trim(), draft);
                setTplName('');
              }}
            >
              存模板
            </button>
          </div>

          <button
            className="primary"
            disabled={
              !hasChanges ||
              stats.isIllegalOverweight ||
              stats.isOverOutput ||
              state.credits < refitCredits ||
              state.alloy < refitAlloy
            }
            onClick={() => onUpdateMechLoadout(selectedMech.id, draft, refitCredits, refitAlloy)}
          >
            {hasChanges ? `应用改装 (${refitCredits.toLocaleString()}信用/${refitAlloy}矿)` : '无改动'}
          </button>
        </div>
      </div>
    </div>
  );
};
