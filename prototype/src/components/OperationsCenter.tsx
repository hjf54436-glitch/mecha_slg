import React, { useState } from 'react';
import {
  Building2,
  Coins,
  Compass,
  Landmark,
  Rocket,
  ScrollText,
  Shield,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import { getWarshipClass } from '../data/parts';
import { CAMPAIGN_BALANCE } from '../data/campaignBalance';
import { BASE_BUILDINGS, POLICIES } from '../data/policies';
import { MARS_REGIONS } from '../data/world';
import { sound } from '../engine/sound';
import { calcNodeMonthlyYield, getNodeDefenseEP, getOperationPoints, getPlayerFleetEP, getPlayerMonthlyEconomy, hasPolicy } from '../engine/strategicEngine';
import { Convoy, GameState, StarNode, WildPoi } from '../types';
import { BaseDistrictSchematic, PilotAvatarBadge, StatMeterBar } from './GraphicalWidgets';
import { ENV_LABEL } from './StarMapView';

export type OpsSubTab = 'territory' | 'policies' | 'market' | 'recruit' | 'finance';

interface OperationsCenterProps {
  state: GameState;
  initialSubTab?: OpsSubTab;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  onMoveFleet: (nodeId: string) => void;
  onAttackNode: (node: StarNode) => void;
  onEngagePoi: (poi: WildPoi) => void;
  onRaidConvoy: (convoy: Convoy) => void;
  onEscortConvoy: (convoy: Convoy) => void;
  onUpgradeNode: (nodeId: string, field: 'commerceLv' | 'miningLv' | 'industryLv') => void;
  onSetTariff: (nodeId: string, rate: 0 | 15 | 30) => void;
  onNodePolicy: (nodeId: string, policy: 'pacify' | 'levy') => void;
  onConstructBuilding: (nodeId: string, buildingId: string) => void;
  onDemolishBuilding: (nodeId: string, slotIdx: number) => void;
  onConscript: (nodeId: string, mode: 'pilot' | 'militia') => void;
  onExploreNode: (nodeId: string) => void;
  onEnactPolicy: (policyId: string) => void;
  onTradeAlloy: (deltaAlloy: number) => void;
  onRecruitPilot: (pilotId: string) => void;
  onUpgradeFlagship: () => void;
  onBuildWarship: (classId: 'shp_cargo' | 'shp_frigate' | 'shp_cruiser') => void;
  onReinforceTurrets: (nodeId: string) => void;
  onPayDebt: (amount: number) => void;
  onBorrowEmergency: () => void;
  onDepositCargo: () => void;
  onCloseAfterAction: () => void;
}

export const OperationsCenter: React.FC<OperationsCenterProps> = ({
  state,
  initialSubTab = 'territory',
  selectedNodeId,
  onSelectNode,
  onUpgradeNode,
  onSetTariff,
  onNodePolicy,
  onConstructBuilding,
  onDemolishBuilding,
  onConscript,
  onExploreNode,
  onEnactPolicy,
  onTradeAlloy,
  onRecruitPilot,
  onUpgradeFlagship,
  onBuildWarship,
  onPayDebt,
  onBorrowEmergency,
  onDepositCargo,
  onCloseAfterAction,
}) => {
  const [subTab, setSubTab] = useState<OpsSubTab>(initialSubTab);
  const [showBuildPicker, setShowBuildPicker] = useState(false);

  const fleet = state.fleets[0];
  const currentNode = state.nodes.find((n) => n.id === fleet.nodeId)!;
  const myNodes = state.nodes.filter((n) => n.ownerId === 'player');
  const selectedNode = myNodes.find((n) => n.id === selectedNodeId) ?? myNodes[0] ?? currentNode;
  const selectedRegion = selectedNode.regionId ? MARS_REGIONS[selectedNode.regionId] : undefined;
  const econ = getPlayerMonthlyEconomy(state);
  const hasCargo =
    fleet.cargo.credits > 0 || fleet.cargo.alloy > 0 || fleet.cargo.parts.length > 0;

  const curYield = calcNodeMonthlyYield(selectedNode, state);
  const buildings = selectedNode.buildings ?? [];
  const buildDiscount = hasPolicy(state, 'pol_freeport') ? 0.85 : 1.0;
  const hasBarracks = buildings.includes('bld_barracks');
  const conscriptHalf = hasBarracks || hasPolicy(state, 'pol_conscription');
  const conscriptPressure = selectedNode.conscriptCountThisTurn ?? 0;
  const repeatConscriptMultiplier = 1 + Math.min(CAMPAIGN_BALANCE.conscription.maxRepeatCostBonus, conscriptPressure * CAMPAIGN_BALANCE.conscription.repeatCostStep);
  const pilotConscriptCost = Math.round(CAMPAIGN_BALANCE.conscription.pilotCredits * (conscriptHalf ? 0.5 : 1) * repeatConscriptMultiplier);
  const militiaConscriptCost = Math.round(CAMPAIGN_BALANCE.conscription.militiaCredits * (conscriptHalf ? 0.5 : 1) * repeatConscriptMultiplier);
  const exploreCost = Math.round(CAMPAIGN_BALANCE.exploration.baseCredits * (1 + Math.min(CAMPAIGN_BALANCE.exploration.maxRepeatCostBonus, (selectedNode.exploreCountThisTurn ?? 0) * CAMPAIGN_BALANCE.exploration.repeatCostStep)));
  const operationPoints = getOperationPoints(state);
  const operationPointsMax = state.operationPointsMax ?? CAMPAIGN_BALANCE.operationPointsPerXun;

  // Total black-market sell bonus from intel stations + mining union policy
  const intelCount = myNodes.reduce((s, n) => s + (n.buildings ?? []).filter((b) => b === 'bld_intel').length, 0);
  const sellBonusRate = 0.95 + intelCount * 0.1 + (hasPolicy(state, 'pol_mining_union') ? 0.12 : 0);

  return (
    <div className="focus-stage-body">
      {/* Clean 5-Tab Bar with Vector Icons */}
      <div className="btn-group" style={{ flexShrink: 0 }}>
        <button className={subTab === 'territory' ? 'primary' : ''} onClick={() => { sound.playClick(); setSubTab('territory'); }}>
          <Building2 size={15} /> 据点种田 ({myNodes.length})
        </button>
        <button className={subTab === 'policies' ? 'primary' : ''} onClick={() => { sound.playClick(); setSubTab('policies'); }}>
          <ScrollText size={15} /> 社团国策 ({state.policyPoints ?? 0} SP)
        </button>
        <button className={subTab === 'market' ? 'primary' : ''} onClick={() => { sound.playClick(); setSubTab('market'); }}>
          <TrendingUp size={15} /> 黑市 ({state.marketAlloyPrice})
        </button>
        <button className={subTab === 'recruit' ? 'primary' : ''} onClick={() => { sound.playClick(); setSubTab('recruit'); }}>
          <Rocket size={15} /> 船坞/酒馆 ({state.recruitPool.length})
        </button>
        <button className={subTab === 'finance' ? 'primary' : ''} onClick={() => { sound.playClick(); setSubTab('finance'); }}>
          <Landmark size={15} /> 财务债务
        </button>
      </div>

      <div className="data-row accent-cyan" style={{ flexShrink: 0, padding: '7px 10px' }}>
        <div className="data-row-main">
          <strong>⚑ 本旬运营行动点</strong>
          <span className="data-row-sub">资源型操作只检查资源，不占行动点。免费行政指令每次消耗 1 点。</span>
        </div>
        <strong style={{ color: operationPoints > 0 ? '#38bdf8' : '#f87171', fontSize: 'var(--fs-lg)' }}>
          {operationPoints} / {operationPointsMax}
        </strong>
      </div>

      {/* Cargo Alert Row */}
      {hasCargo && (
        <div className="data-row accent-left" style={{ borderColor: '#facc15', background: 'rgba(66,32,6,0.42)' }}>
          <div className="data-row-main">
            <strong style={{ color: '#facc15' }}>📦 舰队货舱待卸货</strong>
            <span className="data-row-sub">
              +{fleet.cargo.credits.toLocaleString()} 信用 · +{fleet.cargo.alloy} 合金 · {fleet.cargo.parts.length} 零件
            </span>
          </div>
          {currentNode.ownerId === 'player' ? (
            <button className="primary" onClick={onDepositCargo}>卸货入库</button>
          ) : (
            <span className="tag warn">需返己方港口</span>
          )}
        </div>
      )}

      {/* ==================== 1. TERRITORY FARMING (OWNED NODES ONLY) ==================== */}
      {subTab === 'territory' && (
        myNodes.length === 0 ? (
          <div className="card muted" style={{ textAlign: 'center', padding: 28 }}>
            当前尚未占领任何据点，请在星图上强攻夺取据点！
          </div>
        ) : (
          <>
            {/* Owned Bases Switcher */}
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, flexShrink: 0, alignItems: 'center' }}>
              <span className="muted" style={{ flexShrink: 0 }}>己方据点：</span>
              {myNodes.map((n) => {
                const y = calcNodeMonthlyYield(n, state);
                return (
                  <button
                    key={n.id}
                    className={n.id === selectedNode.id ? 'primary' : ''}
                    style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    onClick={() => {
                      sound.playClick();
                      onSelectNode(n.id);
                    }}
                  >
                    🚩 {n.name} (+{y.credits.toLocaleString()}/{y.alloy}矿)
                  </button>
                );
              })}
            </div>

            <div className="grid-2">
              {/* Left: Base Interior 4-Slot District Grid */}
              <div className="card accent-left" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 'var(--fs-lg)', color: '#fff' }}>{selectedNode.name}</strong>
                  {selectedRegion && <span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{selectedRegion.description}</span>}
                  <div className="btn-group">
                    <span className={`tag ${selectedNode.env}`}>{ENV_LABEL[selectedNode.env]}</span>
                    {selectedRegion && <span className="tag" style={{ color: selectedRegion.color }}>{selectedRegion.name}</span>}
                    <span className="tag ok">设施 {buildings.length}/4</span>
                  </div>
                </div>

                {/* 4 KPI Summary */}
                <div className="kpi-grid">
                  <div className="kpi-box">
                    <span className="kpi-label">月税收</span>
                    <span className="kpi-val" style={{ color: '#facc15' }}>+{curYield.credits.toLocaleString()}</span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">月合金</span>
                    <span className="kpi-val" style={{ color: '#38bdf8' }}>+{curYield.alloy}</span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">民心</span>
                    <span className="kpi-val" style={{ color: selectedNode.morale >= 80 ? '#10b981' : '#f59e0b' }}>
                      {selectedNode.morale}%
                    </span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">总防御</span>
                    <span className="kpi-val" style={{ color: '#34d399' }}>{getNodeDefenseEP(state, selectedNode)}</span>
                  </div>
                </div>

                {/* Visual 4-Slot Graphical Base Blueprint Map */}
                <div>
                  <div className="section-title">
                    <span>基地工业平面蓝图 ({buildings.length}/4 区)</span>
                    <span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>拆除设施消耗 1 运营行动点</span>
                    <button
                      className="cyan"
                      style={{ padding: '3px 10px' }}
                      disabled={buildings.length >= 4}
                      onClick={() => {
                        sound.playClick();
                        setShowBuildPicker((v) => !v);
                      }}
                    >
                      {showBuildPicker ? '收起蓝图' : buildings.length >= 4 ? '已满建' : '+ 兴建建筑'}
                    </button>
                  </div>

                  <BaseDistrictSchematic
                    env={selectedNode.env}
                    nodeName={selectedNode.name}
                    buildings={buildings}
                    garrisonCount={(selectedNode.garrisonMechIds ?? []).length}
                    onClickEmptySlot={() => {
                      sound.playClick();
                      setShowBuildPicker(true);
                    }}
                    onDemolishSlot={(idx) => {
                      sound.playClick();
                      onDemolishBuilding(selectedNode.id, idx);
                    }}
                  />
                </div>

                {/* Expandable Building Catalog Picker */}
                {showBuildPicker && buildings.length < 4 && (
                  <div className="data-list" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <div className="section-title" style={{ marginBottom: 0 }}>选择要兴建的据点设施</div>
                    {BASE_BUILDINGS.map((b) => {
                      const cC = Math.round(b.costCredits * buildDiscount);
                      const cA = Math.round(b.costAlloy * buildDiscount);
                      return (
                        <div key={b.id} className="data-row" style={{ padding: '7px 10px' }}>
                          <div className="data-row-main">
                            <strong>{b.icon} {b.name}</strong>
                            <span className="data-row-sub">
                              {b.shortEffect} · 需 {cC.toLocaleString()}信用 / {cA}合金
                            </span>
                          </div>
                          <button
                            className="primary"
                            disabled={state.credits < cC || state.alloy < cA}
                            onClick={() => {
                              sound.playEquip();
                              onConstructBuilding(selectedNode.id, b.id);
                              if (buildings.length + 1 >= 4) setShowBuildPicker(false);
                            }}
                          >
                            建造
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Three-Kingdoms Style Base Actions (Conscript / Explore / Develop / Policies) */}
              <div className="card accent-cyan" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="section-title" style={{ marginBottom: 0 }}>
                  <span>内政指令（征兵 · 探索 · 开发）</span>
                  <span>留守机甲 {(selectedNode.garrisonMechIds ?? []).length}/4</span>
                </div>

                <div className="data-list">
                  {/* Local Conscription */}
                  <div className="data-row">
                    <div className="data-row-main">
                      <strong>🧑‍🚀 本地征兵（火星新兵机师）</strong>
                      <span className="data-row-sub">
                        {pilotConscriptCost.toLocaleString()}信用 · 连续征兵费用递增 · 低薪(320/月)高忠诚 · 民心压力增加
                      </span>
                    </div>
                    <button
                      className="primary"
                      disabled={state.credits < pilotConscriptCost || selectedNode.morale < 25}
                      onClick={() => {
                        sound.playVictory();
                        onConscript(selectedNode.id, 'pilot');
                      }}
                    >
                      征机师
                    </button>
                  </div>

                  <div className="data-row">
                    <div className="data-row-main">
                      <strong>🪖 操练守备队（强化城防）</strong>
                      <span className="data-row-sub">
                        {militiaConscriptCost.toLocaleString()}信用 → 基础城防 +320 · 连续征兵费用递增 · 民心压力增加
                      </span>
                    </div>
                    <button
                      className="cyan"
                      disabled={state.credits < militiaConscriptCost || selectedNode.morale < 25}
                      onClick={() => {
                        sound.playEquip();
                        onConscript(selectedNode.id, 'militia');
                      }}
                    >
                      练守军
                    </button>
                  </div>

                  {/* Base Exploration (Treasure & Wild Ace Pilot!) */}
                  <div className="data-row">
                    <div className="data-row-main">
                      <strong>🔍 据点探索（寻宝 / 登庸在野王牌）</strong>
                      <span className="data-row-sub">
                        {exploreCost.toLocaleString()}信用 · 可连续勘探，费用和民心压力逐步上升！
                      </span>
                    </div>
                    <button
                      className="success"
                      disabled={state.credits < exploreCost}
                      onClick={() => {
                        sound.playTurnAdvance();
                        onExploreNode(selectedNode.id);
                      }}
                    >
                      探索
                    </button>
                  </div>

                  {/* Core Base Tier Upgrades */}
                  {(['commerceLv', 'miningLv', 'industryLv'] as const).map((field) => {
                    const lv = selectedNode[field];
                    const label = field === 'commerceLv' ? '商业开发' : field === 'miningLv' ? '矿脉扩产' : '工业整备';
                    const costC = lv * 7000;
                    const costA = lv * 35;
                    const sim = { ...selectedNode, [field]: Math.min(5, lv + 1) };
                    const diffC = calcNodeMonthlyYield(sim, state).credits - curYield.credits;
                    const diffA = calcNodeMonthlyYield(sim, state).alloy - curYield.alloy;
                    return (
                      <div key={field} className="data-row">
                        <div className="data-row-main">
                          <strong>{label} · Lv.{lv}/5</strong>
                          <span className="data-row-sub">
                            {lv >= 5
                              ? '已满级'
                              : `${costC.toLocaleString()}信用/${costA}矿 → ${
                                  diffC > 0 ? `月税 +${diffC.toLocaleString()}` : diffA > 0 ? `月矿 +${diffA}` : '工位强化'
                                }`}
                          </span>
                        </div>
                        <button
                          className="primary"
                          disabled={lv >= 5 || state.credits < costC || state.alloy < costA}
                          onClick={() => {
                            sound.playEquip();
                            onUpgradeNode(selectedNode.id, field);
                          }}
                        >
                          {lv >= 5 ? '满级' : '开发'}
                        </button>
                      </div>
                    );
                  })}

                  {/* Morale & Tariff Compact Row */}
                  <div className="data-row">
                    <div className="btn-group">
                      <button
                        className="success"
                        disabled={state.credits < 2500 || selectedNode.morale >= 100}
                        onClick={() => {
                          sound.playClick();
                          onNodePolicy(selectedNode.id, 'pacify');
                        }}
                        title="花 2,500 信用，民心 +18"
                      >
                        ❤️ 安抚民心
                      </button>
                      <button
                        className="danger"
                        disabled={selectedNode.morale < 30 || operationPoints <= 0}
                        onClick={() => {
                          sound.playAlert();
                          onNodePolicy(selectedNode.id, 'levy');
                        }}
                        title="立刻套现 +6,500信用 / +25合金，民心 -18，消耗 1 运营行动点"
                      >
                        💸 紧急征税
                      </button>
                    </div>

                    <div className="btn-group">
                      <span className="muted">关税</span>
                      {([0, 15, 30] as const).map((r) => (
                        <button
                          key={r}
                          className={selectedNode.tariffRate === r ? 'primary' : ''}
                          style={{ padding: '4px 8px' }}
                          disabled={selectedNode.tariffRate !== r && operationPoints <= 0}
                          title={selectedNode.tariffRate === r ? '当前税率' : '调整税率消耗 1 运营行动点'}
                          onClick={() => {
                            sound.playClick();
                            onSetTariff(selectedNode.id, r);
                          }}
                        >
                          {r === 0 ? '免' : `${r}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )
      )}

      {/* ==================== 2. NATIONAL POLICIES / DOCTRINES (国策) ==================== */}
      {subTab === 'policies' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="kpi-grid">
            <div className="kpi-box accent-left">
              <span className="kpi-label">可用战略点 (SP)</span>
              <span className="kpi-val" style={{ color: '#facc15', fontSize: 'var(--fs-xl)' }}>
                {state.policyPoints ?? 0} SP
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">已颁布国策</span>
              <span className="kpi-val" style={{ color: '#34d399' }}>
                {(state.enactedPolicyIds ?? []).length} / {POLICIES.length}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">SP 获取途径</span>
              <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: '#38bdf8' }}>
                每 2 旬 +1 · 攻城 +2 · 探索几率 +1
              </span>
            </div>
          </div>

          <div className="grid-3" style={{ gap: 12 }}>
            {(
              [
                ['military', '⚔️ 铁血军武线', 'accent-red'],
                ['economy', '🌾 火星种田线', 'accent-green'],
                ['diplomacy', '🏛️ 星域霸权线', 'accent-cyan'],
              ] as const
            ).map(([track, title, accent]) => (
              <div key={track} className={`card ${accent}`} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{title}</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {POLICIES.filter((p) => p.track === track).map((pol, pIdx) => {
                    const active = (state.enactedPolicyIds ?? []).includes(pol.id);
                    return (
                      <React.Fragment key={pol.id}>
                        {pIdx > 0 && <div className={`policy-node-connector ${active ? 'lit' : ''}`} />}
                        <div
                          className="data-row"
                          style={{
                            borderColor: active ? '#10b981' : undefined,
                            background: active ? 'rgba(6, 78, 59, 0.34)' : undefined,
                            boxShadow: active ? '0 0 14px rgba(16,185,129,0.2)' : undefined,
                          }}
                        >
                          <div className="data-row-main">
                            <strong>{active ? '◆ ' : '◇ '}{pol.name}</strong>
                            <span className="data-row-sub">{pol.shortEffect}</span>
                          </div>
                          {active ? (
                            <span className="tag ok">已颁布</span>
                          ) : (
                            <button
                              className="primary"
                              disabled={(state.policyPoints ?? 0) < pol.costSP}
                              onClick={() => {
                                sound.playVictory();
                                onEnactPolicy(pol.id);
                              }}
                            >
                              {pol.costSP} SP
                            </button>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== 3. MARKET ==================== */}
      {subTab === 'market' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="kpi-grid">
            <div className="kpi-box accent-left">
              <span className="kpi-label">当前合金市价</span>
              <span className="kpi-val" style={{ color: '#facc15', fontSize: 'var(--fs-xl)' }}>
                {state.marketAlloyPrice} 信用
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">行情</span>
              <span
                className="kpi-val"
                style={{
                  color: state.marketTrend === 'surge' ? '#10b981' : state.marketTrend === 'crash' ? '#ef4444' : '#38bdf8',
                }}
              >
                {state.marketTrend === 'surge' ? '🔥 高价急购' : state.marketTrend === 'crash' ? '📉 抄底低价' : '➖ 平稳'}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">卖出系数（含建筑/国策）</span>
              <span className="kpi-val" style={{ color: '#34d399' }}>{Math.round(sellBonusRate * 100)}%</span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">我方合金</span>
              <span className="kpi-val" style={{ color: '#38bdf8' }}>{state.alloy}</span>
            </div>
          </div>

          <div className="grid-2">
            <div className="card accent-green">
              <div className="section-title">卖出合金换现金</div>
              <div className="data-list">
                {[10, 30, 50].map((amt) => (
                  <div key={amt} className="data-row">
                    <div>
                      <strong>卖出 {amt} 合金</strong>
                      <div className="data-row-sub">到手 +{Math.round(amt * state.marketAlloyPrice * sellBonusRate).toLocaleString()} 信用</div>
                    </div>
                    <button
                      className="success"
                      disabled={state.alloy < amt}
                      onClick={() => {
                        sound.playEquip();
                        onTradeAlloy(-amt);
                      }}
                    >
                      卖出
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="card accent-cyan">
              <div className="section-title">购入合金备料</div>
              <div className="data-list">
                {[10, 30, 50].map((amt) => (
                  <div key={amt} className="data-row">
                    <div>
                      <strong>买入 {amt} 合金</strong>
                      <div className="data-row-sub">花费 {(amt * state.marketAlloyPrice).toLocaleString()} 信用</div>
                    </div>
                    <button
                      className="cyan"
                      disabled={state.credits < amt * state.marketAlloyPrice}
                      onClick={() => {
                        sound.playEquip();
                        onTradeAlloy(amt);
                      }}
                    >
                      买入
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. RECRUIT & SHIPYARD ==================== */}
      {subTab === 'recruit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card accent-cyan">
            <div className="section-title">
              <span>我方现役舰队 ({state.fleets.filter((f) => f.factionId === 'player').length} 艘战舰)</span>
              <span>可在机库跨舰调配机甲</span>
            </div>
            <div className="data-list">
              {state.fleets
                .filter((f) => f.factionId === 'player')
                .map((fl, idx) => {
                  const cls = getWarshipClass(fl.warship.classId);
                  const loc = state.nodes.find((n) => n.id === fl.nodeId)?.name ?? fl.nodeId;
                  return (
                    <div key={fl.id} className="data-row">
                      <div className="data-row-main">
                        <strong>🚀 {fl.warship.name} · {cls.name}</strong>
                        <span className="data-row-sub">
                          位置：{loc} · 机甲 {fl.mechIds.length}/{cls.mechCap} · EP {getPlayerFleetEP(state, fl.id)}
                        </span>
                      </div>
                      {idx === 0 && fl.warship.classId !== 'shp_cruiser' ? (
                        <button
                          className="primary"
                          disabled={state.credits < 45000 || state.alloy < 180}
                          onClick={() => {
                            sound.playVictory();
                            onUpgradeFlagship();
                          }}
                        >
                          升级重巡 (45k/180矿)
                        </button>
                      ) : (
                        <span className="tag ok">{fl.movedThisTurn ? '本旬已动' : '待命中'}</span>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="card accent-left">
            <div className="section-title">船坞建造新战舰（多线作战）</div>
            <div className="data-list">
              {(
                [
                  ['shp_cargo', '武装运载舰', '4机位 · 廉价打捞/运货快船', 24000, 100],
                  ['shp_frigate', '狼牙突击护卫舰', '6机位 · 带撞角与强火力', 42000, 180],
                  ['shp_cruiser', '阿瑞斯重巡洋舰', '10机位 · 7500HP 攻城主力舰', 85000, 340],
                ] as const
              ).map(([cid, name, desc, costC, costA]) => (
                <div key={cid} className="data-row">
                  <div className="data-row-main">
                    <strong>{name}</strong>
                    <span className="data-row-sub">{desc} · {costC.toLocaleString()}信用 / {costA}合金</span>
                  </div>
                  <button
                    className="primary"
                    disabled={state.credits < costC || state.alloy < costA}
                    onClick={() => {
                      sound.playVictory();
                      onBuildWarship(cid);
                    }}
                  >
                    建造新舰
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="section-title" style={{ marginBottom: 0 }}>
            <span>佣兵酒馆（月初刷新）</span>
            <span>在籍机师：{state.pilots.filter((p) => p.factionId === 'player').length} 人</span>
          </div>

          {state.recruitPool.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>
              本月酒馆已招满，下月初刷新。
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
              {state.recruitPool.map((p) => {
                const hireCost = p.role === 'ace' ? 9500 : 4200;
                return (
                  <div key={p.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <PilotAvatarBadge pilot={p} size={52} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{p.name}</strong>
                          <span className={`tag ${p.role === 'ace' ? 'warn' : 'orbit'}`}>
                            {p.role === 'ace' ? '王牌' : '佣兵'}
                          </span>
                        </div>
                        <span className="muted">{p.traitName} · 铁楔 {p.neuralTier} 阶</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <StatMeterBar label="近战" value={p.melee} color="#f59e0b" />
                      <StatMeterBar label="射击" value={p.ranged} color="#38bdf8" />
                      <StatMeterBar label="反应" value={p.reflex} color="#10b981" />
                    </div>
                    <div className="data-row" style={{ padding: '7px 10px' }}>
                      <span className="muted"><Coins size={13} style={{ verticalAlign: 'middle' }} /> {hireCost.toLocaleString()} · 月薪 {p.salary}</span>
                      <button
                        className="primary"
                        disabled={state.credits < hireCost}
                        onClick={() => {
                          sound.playVictory();
                          onRecruitPilot(p.id);
                        }}
                      >
                        <UserPlus size={14} /> 签约
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 5. FINANCE ==================== */}
      {subTab === 'finance' && (
        <div className="grid-2">
          <div className="card">
            <div className="section-title">月度收支明细</div>
            <div className="data-list">
              <div className="data-row">
                <span>据点税收（{myNodes.length}城）</span>
                <strong style={{ color: '#10b981' }}>+{econ.nodeTax.toLocaleString()}</strong>
              </div>
              <div className="data-row">
                <span>附庸朝贡</span>
                <strong style={{ color: '#10b981' }}>+{econ.vassalTribute.toLocaleString()}</strong>
              </div>
              <div className="data-row">
                <span>机甲维护</span>
                <strong style={{ color: '#f87171' }}>-{econ.mechUpkeep.toLocaleString()}</strong>
              </div>
              <div className="data-row">
                <span>战舰维护</span>
                <strong style={{ color: '#f87171' }}>-{econ.shipUpkeep.toLocaleString()}</strong>
              </div>
              <div className="data-row">
                <span>机师薪水</span>
                <strong style={{ color: '#f87171' }}>-{econ.salaries.toLocaleString()}</strong>
              </div>
              <div className="data-row accent-left">
                <strong>每月净盈亏</strong>
                <strong style={{ color: econ.netCredits >= 0 ? '#10b981' : '#ef4444', fontSize: 'var(--fs-md)' }}>
                  {econ.netCredits >= 0 ? '+' : ''}{econ.netCredits.toLocaleString()}
                </strong>
              </div>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-title">债务与融资</div>
            <div className="kpi-grid">
              <div className="kpi-box accent-red">
                <span className="kpi-label">财团旧债</span>
                <span className="kpi-val" style={{ color: state.debtToCorp > 0 ? '#f87171' : '#10b981' }}>
                  {state.debtToCorp > 0 ? state.debtToCorp.toLocaleString() : '已清偿'}
                </span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">到期倒计时</span>
                <span className="kpi-val">
                  {state.debtToCorp > 0 ? `${Math.max(0, state.debtDueTurn - state.turn)} 旬` : '—'}
                </span>
              </div>
            </div>

            <div className="data-list">
              {state.debtToCorp > 0 && (
                <div className="data-row">
                  <span>偿还旧债</span>
                  <div className="btn-group">
                    <button className="primary" disabled={state.credits < 10000} onClick={() => onPayDebt(10000)}>
                      还 10,000
                    </button>
                    <button className="success" disabled={state.credits < state.debtToCorp} onClick={() => onPayDebt(state.debtToCorp)}>
                      全额清债
                    </button>
                  </div>
                </div>
              )}
              <div className="data-row">
                <div className="data-row-main">
                  <strong>黑道周转贷</strong>
                  <span className="data-row-sub">现金 +15,000 / 债务 +20,000</span>
                </div>
                <button
                  className="cyan"
                  onClick={() => {
                    sound.playEquip();
                    onBorrowEmergency();
                  }}
                >
                  借款
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'none' }}>{onCloseAfterAction.name}{Compass.name}{Shield.name}</div>
    </div>
  );
};
