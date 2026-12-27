import React, { useState } from 'react';
import { Handshake, Shield, Swords, TrendingUp } from 'lucide-react';
import { getPilotSkill } from '../data/pilotSkills';
import { sound } from '../engine/sound';
import { calcPersuadeRate, getFactionTotalPower, getPilotBondLevel, getPlayerTotalEP } from '../engine/strategicEngine';
import { GameState } from '../types';
import { PilotAvatarBadge, StatMeterBar } from './GraphicalWidgets';

interface DiplomacyPilotsViewProps {
  mode: 'diplomacy' | 'pilots';
  state: GameState;
  onDiplomacyAction: (
    factionId: string,
    action:
      | 'gift'
      | 'aid'
      | 'declare_war'
      | 'propose_truce'
      | 'ally'
      | 'vassalize'
      | 'lend'
      | 'annex_intimidate'
      | 'annex_peace'
      | 'annex_debt'
      | 'scheme_bait'
      | 'scheme_strike'
  ) => void;
  onAcceptContract: (contractId: string) => void;
  onPayDebt: () => void;
  onNeuralSurgery: (pilotId: string) => void;
  onPersuadePrisoner?: (pilotId: string, withBribe: boolean) => void;
  onRansomPrisoner?: (pilotId: string) => void;
  onReleasePrisoner?: (pilotId: string) => void;
}

export const DiplomacyPilotsView: React.FC<DiplomacyPilotsViewProps> = ({
  mode,
  state,
  onDiplomacyAction,
  onAcceptContract,
  onPayDebt,
  onNeuralSurgery,
  onPersuadePrisoner,
  onRansomPrisoner,
  onReleasePrisoner,
}) => {
  const [pilotSubTab, setPilotSubTab] = useState<'active' | 'prisoners'>('active');
  const myEP = getPlayerTotalEP(state);

  if (mode === 'pilots') {
    const myPilots = state.pilots.filter((p) => p.factionId === 'player' && !p.isPrisonerOf);
    const prisoners = state.pilots.filter((p) => p.isPrisonerOf === 'player');
    const techOfficer = myPilots.find((p) => p.id === 'p_buck');
    const techBonus = techOfficer ? Math.floor((techOfficer.tech - 60) / 10) * 4 : 0;
    const clinicBonus = state.nodes
      .filter((n) => n.ownerId === 'player')
      .reduce((s, n) => s + (n.buildings ?? []).filter((b) => b === 'bld_clinic').length * 10, 0);
    const polBonus = (state.enactedPolicyIds ?? []).includes('pol_overclock_free') ? 15 : 0;
    const totalSurgeryBonus = techBonus + clinicBonus + polBonus;

    return (
      <div className="focus-stage-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div className="btn-group">
            <button
              className={pilotSubTab === 'active' ? 'primary' : ''}
              onClick={() => {
                sound.playClick();
                setPilotSubTab('active');
              }}
            >
              👨‍✈️ 在籍驾驶员 ({myPilots.length})
            </button>
            <button
              className={pilotSubTab === 'prisoners' ? 'danger' : prisoners.length > 0 ? 'cyan' : ''}
              onClick={() => {
                sound.playClick();
                setPilotSubTab('prisoners');
              }}
            >
              ⛓️ 俘虏招降营 ({prisoners.length})
            </button>
          </div>
          <span className="muted">铁楔手术加成 +{totalSurgeryBonus}% · 在据点「探索」可发掘隐居名将</span>
        </div>

        {pilotSubTab === 'active' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
            {myPilots.map((p) => {
              const nextTier = p.neuralTier + 1;
              const cost = nextTier === 1 ? 4000 : nextTier === 2 ? 12000 : 28000;
              const baseRate = nextTier === 1 ? 80 : nextTier === 2 ? 60 : 35;
              const rate = Math.min(95, baseRate + totalSurgeryBonus);
              const assignedMech = state.mechs.find((m) => m.pilotId === p.id);
              const strongestBond = myPilots
                .filter((partner) => partner.id !== p.id)
                .map((partner) => ({ partner, level: getPilotBondLevel(state, p.id, partner.id) }))
                .sort((a, b) => b.level - a.level)[0];

              return (
                <div key={p.id} className="card accent-left" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <PilotAvatarBadge pilot={p} size={58} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{p.name}</strong>
                        <span className={`tag ${p.neuralTier >= 2 ? 'warn' : 'orbit'}`}>铁楔 {p.neuralTier} 阶</span>
                      </div>
                      <div className="muted" style={{ marginTop: 2 }}>
                        Lv.{p.level} · <strong style={{ color: 'var(--amber)' }}>{p.traitName}</strong> · {assignedMech ? assignedMech.name : '待命'}
                      </div>
                      {strongestBond && strongestBond.level > 0 && (
                        <div style={{ marginTop: 5 }}>
                          <span className="tag ok">🤝 羁绊 Lv.{Math.floor(strongestBond.level)} · {strongestBond.partner.name}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* G-Gen Pilot Skills */}
                  {p.skills && p.skills.length > 0 && (
                    <div className="btn-group">
                      {p.skills.map((sid) => {
                        const def = getPilotSkill(sid);
                        if (!def) return null;
                        return (
                          <span
                            key={sid}
                            className="tag"
                            style={{ color: '#e879f9', borderColor: '#7e22ce', background: 'rgba(88,28,135,0.28)' }}
                            title={def.shortDesc}
                          >
                            {def.icon} {def.name}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <StatMeterBar label="近战" value={p.melee} color="#f59e0b" />
                    <StatMeterBar label="射击" value={p.ranged} color="#38bdf8" />
                    <StatMeterBar label="反应" value={p.reflex} color="#10b981" />
                  </div>

                  <div className="data-row" style={{ padding: '7px 10px' }}>
                    <span className="muted">忠诚 {p.loyalty} · 月薪 {p.salary}</span>
                    {p.injuredTurns > 0 ? (
                      <span className="tag warn">休养 {p.injuredTurns} 旬</span>
                    ) : p.neuralTier < 3 ? (
                      <button
                        className="danger"
                        disabled={state.credits < cost}
                        onClick={() => onNeuralSurgery(p.id)}
                        title={`费用 ${cost.toLocaleString()} 信用，成功率 ${rate}%`}
                      >
                        升{nextTier}阶 ({rate}%)
                      </button>
                    ) : (
                      <span className="tag ok">满阶</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : prisoners.length === 0 ? (
          <div className="card muted" style={{ textAlign: 'center', padding: 32 }}>
            俘虏营目前为空。在战棋中使用【⛓️ EMP 活捉】或自动模拟选【精准拆件】即可活捉敌方王牌押回招降！
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 12 }}>
            {prisoners.map((p) => {
              const origFac = state.factions.find((f) => f.id === p.factionId);
              const freeRate = calcPersuadeRate(state, p, false);
              const bribeRate = calcPersuadeRate(state, p, true);
              const ransomVal = p.role === 'ace' ? 14000 : 6500;
              return (
                <div key={p.id} className="card accent-red" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <PilotAvatarBadge pilot={p} size={58} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>⛓️ {p.name}</strong>
                        <span className="tag" style={{ color: origFac?.color ?? '#94a3b8' }}>
                          {origFac?.shortName ?? '流浪'}
                        </span>
                      </div>
                      <span className="muted">{p.traitName} · 铁楔 {p.neuralTier} 阶</span>
                    </div>
                  </div>

                  {p.skills && p.skills.length > 0 && (
                    <div className="btn-group">
                      {p.skills.map((sid) => {
                        const def = getPilotSkill(sid);
                        if (!def) return null;
                        return (
                          <span
                            key={sid}
                            className="tag"
                            style={{ color: '#e879f9', borderColor: '#7e22ce', background: 'rgba(88,28,135,0.28)' }}
                            title={def.shortDesc}
                          >
                            {def.icon} {def.name}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <StatMeterBar label="近战" value={p.melee} color="#f59e0b" />
                    <StatMeterBar label="射击" value={p.ranged} color="#38bdf8" />
                    <StatMeterBar label="反应" value={p.reflex} color="#10b981" />
                  </div>

                  <div className="btn-group">
                    <button
                      className="success"
                      style={{ flex: 1 }}
                      onClick={() => onPersuadePrisoner?.(p.id, false)}
                    >
                      🤝 劝降 ({freeRate}%)
                    </button>
                    <button
                      className="primary"
                      style={{ flex: 1 }}
                      disabled={state.credits < 4000}
                      onClick={() => onPersuadePrisoner?.(p.id, true)}
                      title="花费 4,000 信用重金招降"
                    >
                      💰 礼金招降 ({bribeRate}%)
                    </button>
                  </div>

                  <div className="btn-group">
                    <button
                      className="cyan"
                      style={{ flex: 1 }}
                      onClick={() => onRansomPrisoner?.(p.id)}
                    >
                      换赎金 (+{ransomVal.toLocaleString()})
                    </button>
                    <button
                      style={{ flex: 1 }}
                      onClick={() => onReleasePrisoner?.(p.id)}
                    >
                      🕊️ 义释 (+关系/声望)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Diplomacy & Contracts View
  const aiFactions = state.factions.filter((f) => f.id !== 'player');
  const interactionPairs = aiFactions.flatMap((first, firstIndex) =>
    aiFactions.slice(firstIndex + 1).map((second) => ({ first, second, relation: state.factionRelations?.[first.id]?.[second.id] ?? 0 }))
  );
  const expansionPhase = state.turn < 5 ? '前线整备期' : state.turn < 9 ? '中立据点争夺期' : state.turn < 13 ? '战区扩张期' : '全面战争期';

  return (
    <div className="split-layout">
      {/* Left: Clean Faction Cards */}
      <div className="scroll-y pane-primary" style={{ gap: 10 }}>
        <div className="data-row">
          <strong>我方舰队战力 EP {myEP}</strong>
          {state.debtToCorp > 0 && (
            <div className="btn-group">
              <span className="tag warn">财团旧债 {state.debtToCorp.toLocaleString()}</span>
              <button className="primary" disabled={state.credits < 10000} onClick={onPayDebt}>
                还 10,000
              </button>
            </div>
          )}
        </div>

        <div className="card" style={{ borderColor: 'rgba(168,85,247,0.5)', background: 'rgba(30,20,48,0.48)' }}>
          <div className="section-title" style={{ marginBottom: 7 }}>
            <span><Handshake size={15} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />势力互动态势</span>
            <span className="tag orbit"><TrendingUp size={13} /> {expansionPhase}</span>
          </div>
          <div className="btn-group" style={{ flexWrap: 'wrap' }}>
            {interactionPairs.map(({ first, second, relation }) => {
              const pact = state.factionPacts?.find(
                (candidate) => (candidate.firstFactionId === first.id && candidate.secondFactionId === second.id) || (candidate.firstFactionId === second.id && candidate.secondFactionId === first.id)
              );
              const relationLabel = pact?.type === 'war' ? '战争' : pact?.type === 'military' ? '军事互保' : pact?.type === 'trade' ? '贸易协定' : relation <= -40 ? '冲突' : relation >= 38 ? '互保' : '竞争';
              const relationColor = relation <= -40 ? '#f87171' : relation >= 38 ? '#34d399' : '#facc15';
              return (
                <span key={`${first.id}_${second.id}`} className="tag" style={{ color: relationColor, borderColor: relationColor }}>
                  {pact?.type === 'war' ? <Swords size={12} /> : pact?.type === 'military' ? <Shield size={12} /> : <Handshake size={12} />}
                  {first.shortName} ↔ {second.shortName} {relationLabel} {relation > 0 ? '+' : ''}{relation}
                </span>
              );
            })}
          </div>
        </div>

        {aiFactions.map((fac) => {
          const nodes = state.nodes.filter((n) => n.ownerId === fac.id);
          const power = getFactionTotalPower(state, fac.id);
          const frontlinePressure = (state.enemyFleets ?? [])
            .filter((enemyFleet) => enemyFleet.factionId === fac.id)
            .reduce((sum, enemyFleet) => sum + enemyFleet.power, 0);
          const strategyLabel: Record<string, string> = { expand: '扩张前线', mine: '争夺矿脉', raid: '袭扰掠夺', fortify: '巩固防线', trade: '控制贸易' };
          const strategyTarget = fac.strategyTargetNodeId ? state.nodes.find((n) => n.id === fac.strategyTargetNodeId) : undefined;
          const diplomacyLabel: Record<string, string> = { neutral: '中立', truce: '缓和', war: '敌对', allied: '同盟', vassal: '附庸' };
          return (
            <div
              key={fac.id}
              className="card"
              style={{
                opacity: fac.eliminated ? 0.48 : 1,
                borderLeft: `3px solid ${fac.color}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div className="btn-group">
                  <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{fac.name}</strong>
                  {fac.eliminated && <span className="tag warn">已吞并</span>}
                  {fac.isVassal && !fac.eliminated && <span className="tag ok">附庸</span>}
                  {fac.isAllied && !fac.isVassal && !fac.eliminated && <span className="tag orbit">同盟</span>}
                  {fac.debtToPlayer > 0 && !fac.eliminated && (
                    <span className="tag warn">债权 {fac.debtToPlayer.toLocaleString()}</span>
                  )}
                  {fac.diplomaticStatus && <span className={`tag ${fac.diplomaticStatus === 'war' ? 'danger' : fac.diplomaticStatus === 'allied' || fac.diplomaticStatus === 'vassal' ? 'ok' : ''}`}>{diplomacyLabel[fac.diplomaticStatus]}</span>}
                </div>

                <div className="btn-group">
                  <span className="tag">{nodes.length} 据点</span>
                  <span className="tag">EP {power}</span>
                  {frontlinePressure > 0 && <span className="tag danger">军势 {frontlinePressure}</span>}
                  <span
                    className="tag"
                    style={{
                      color: fac.relation >= 25 ? '#10b981' : fac.relation <= -15 ? '#ef4444' : '#f59e0b',
                    }}
                  >
                    关系 {fac.relation > 0 ? `+${fac.relation}` : fac.relation}
                  </span>
                </div>
              </div>

              {!fac.eliminated && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span className="tag" style={{ color: fac.color }}>
                  <TrendingUp size={12} /> {strategyLabel[fac.strategyGoal ?? 'expand']} · {strategyTarget?.name ?? '正在评估战区'}
                </span>
                  <div className="btn-group">
                    <button onClick={() => onDiplomacyAction(fac.id, 'gift')} title="花费 5,000 信用，关系 +18">
                      赠礼
                    </button>
                    <button className="success" onClick={() => onDiplomacyAction(fac.id, 'aid')} title="花费 7,000 信用和 30 合金，提供军援并改善关系">
                      军援
                    </button>
                    {fac.diplomaticStatus === 'war' ? (
                      <button className="cyan" onClick={() => onDiplomacyAction(fac.id, 'propose_truce')} title="花费 6,000 信用，尝试停战">
                        提议停战
                      </button>
                    ) : (
                      <button className="danger" onClick={() => onDiplomacyAction(fac.id, 'declare_war')} title="撕毁现有关系，立即进入敌对状态">
                        宣战
                      </button>
                    )}
                    {!fac.isAllied && (
                      <button className="cyan" onClick={() => onDiplomacyAction(fac.id, 'ally')} title="需关系 ≥ +45">
                        结盟
                      </button>
                    )}
                    {!fac.isVassal && (
                      <button className="success" onClick={() => onDiplomacyAction(fac.id, 'vassalize')} title="需关系 ≥ +35 且战力 1.4x">
                        收附庸
                      </button>
                    )}
                    <button onClick={() => onDiplomacyAction(fac.id, 'lend')} title="放贷 15,000 信用，铺垫债务吞并">
                      放贷
                    </button>
                  </div>

                  <div className="btn-group">
                    <button className="primary" onClick={() => onDiplomacyAction(fac.id, 'annex_intimidate')} title="战力 ≥ 1.8x 且对方 ≤ 2城">
                      威慑吞并
                    </button>
                    {fac.isVassal && (
                      <button className="success" onClick={() => onDiplomacyAction(fac.id, 'annex_peace')} title="附庸关系 ≥ +75 和平合并">
                        和平合并
                      </button>
                    )}
                    {fac.debtToPlayer > 0 && (
                      <button className="danger" onClick={() => onDiplomacyAction(fac.id, 'annex_debt')} title="债权违约强制法拍吞并">
                        债务吞并
                      </button>
                    )}
                    <button onClick={() => onDiplomacyAction(fac.id, 'scheme_bait')} title="花 5,000 削弱其守军 18%">
                      二虎竞食
                    </button>
                    <button onClick={() => onDiplomacyAction(fac.id, 'scheme_strike')} title="花 6,000 降民心与守军">
                      煽动罢工
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Right: Clean Contracts List */}
      <div className="panel scroll-y pane-side">
        <div className="section-title">雇佣契约 ({state.contracts.length})</div>
        <div className="data-list">
          {state.contracts.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>暂无可接契约</div>
          ) : (
            state.contracts.map((c) => {
              const emp = state.factions.find((f) => f.id === c.employerId);
              return (
                <div key={c.id} className={`card ${c.accepted ? 'accent-green' : 'accent-left'}`} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{c.title}</strong>
                    <span className="tag warn">{c.turnsLeft}旬</span>
                  </div>
                  <div className="data-row" style={{ padding: '6px 9px' }}>
                    <span style={{ color: emp?.color }}>{emp?.shortName}</span>
                    <span className="btn-group">
                      {c.chainId && <span className="tag orbit">任务线 {c.chainStep ?? 1}</span>}
                      <strong style={{ color: '#facc15' }}>+{c.rewardCredits.toLocaleString()}</strong>
                    </span>
                  </div>
                  {c.accepted ? (
                    <span className="tag ok" style={{ textAlign: 'center', padding: 5 }}>已接单 · 前往目标据点执行</span>
                  ) : (
                    <button className="primary" onClick={() => onAcceptContract(c.id)}>
                      签署契约
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
