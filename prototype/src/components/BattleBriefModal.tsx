import React, { useState } from 'react';
import { estimateBattleWinRate } from '../engine/autoBattle';
import { sound } from '../engine/sound';
import { calcNodeMonthlyYield, resolveDefendingFleetForBattle } from '../engine/strategicEngine';
import { AutoTactics, BattleContext, BattleResult, GameState } from '../types';

interface BattleBriefModalProps {
  state: GameState;
  ctx: BattleContext;
  onManualFight: () => void;
  onAutoResolve: (tactics: AutoTactics) => void;
  onCancel: () => void;
}

export const BattleBriefModal: React.FC<BattleBriefModalProps> = ({
  state,
  ctx,
  onManualFight,
  onAutoResolve,
  onCancel,
}) => {
  const [tactics, setTactics] = useState<AutoTactics>({
    stance: 'balanced',
    priority: 'flagship',
  });
  const [simStage, setSimStage] = useState<number>(0); // 0=idle, 1..3=live battle progress

  const fleet = resolveDefendingFleetForBattle(state, ctx);
  const myMechs = state.mechs.filter((m) => fleet.mechIds.includes(m.id));
  const est = estimateBattleWinRate(ctx, fleet, state.mechs, state.pilots, tactics);

  const winColor = est.winRate >= 70 ? '#10b981' : est.winRate >= 45 ? '#f59e0b' : '#ef4444';

  const triggerAutoSim = () => {
    if (simStage > 0) return;
    sound.playKineticFire();
    setSimStage(1);
    setTimeout(() => {
      sound.playBluntHit();
      setSimStage(2);
    }, 300);
    setTimeout(() => {
      sound.playExplosion();
      setSimStage(3);
    }, 620);
    setTimeout(() => {
      setSimStage(0);
      onAutoResolve(tactics);
    }, 920);
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 820 }}>
        <div
          className="art-banner"
          style={{ backgroundImage: 'linear-gradient(90deg, rgba(8,12,18,0.9), rgba(8,12,18,0.38)), url("/art/battlefront_mars.png")', padding: '12px 14px', marginBottom: 12 }}
        >
          <div className="art-banner-content" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: 'var(--fs-lg)', color: '#fff' }}>⚔️ 战前战术简报：{ctx.title}</strong>
              <div style={{ fontSize: 'var(--fs-sm)', color: '#fde047' }}>
                战场环境：{ctx.env === 'mars' ? '火星地表（周期沙暴/高地）' : ctx.env === 'orbit' ? '轨道真空' : '小行星碎石带（陨石掩体）'}
              </div>
              <div style={{ fontSize: 'var(--fs-sm)', color: '#7dd3fc', marginTop: 2 }}>
                战斗目标：{{ assault: '夺取目标据点', defense: '守住目标据点', intercept: '拦截并摧毁目标编队', salvage: '击退守军并夺取残骸', capture: '瘫痪要塞指挥舰', escort: '护送商队脱离战区' }[ctx.objective ?? 'assault']}
              </div>
            </div>
            <button onClick={onCancel}>撤回行动</button>
          </div>
        </div>

        {/* Big Win Rate Bar */}
        <div className="card" style={{ marginBottom: 12, borderColor: winColor }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
            <span style={{ fontSize: 'var(--fs-sm)' }}>
              我方有效战力 <strong style={{ color: '#38bdf8', fontSize: 'var(--fs-md)' }}>{est.playerEP}</strong> vs 敌方{' '}
              <strong style={{ color: '#f87171', fontSize: 'var(--fs-md)' }}>{est.enemyEP}</strong>
            </span>
            <span>
              战前预估胜率：<strong style={{ color: winColor, fontSize: 'var(--fs-xl)' }}>{est.winRate}%</strong>
            </span>
          </div>
          <div className="bar-track" style={{ height: 12 }}>
            <div className="bar-fill" style={{ width: `${est.winRate}%`, background: winColor }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-sm)', marginTop: 6, color: 'var(--text-dim)' }}>
            <span>预计自动战损：<strong style={{ color: '#fff' }}>{est.casualtyTier}</strong></span>
            <span>{est.salvageHint}</span>
          </div>
        </div>

        {/* Forces Comparison */}
        <div className="grid-2" style={{ marginBottom: 12 }}>
          <div className="card">
            <strong style={{ color: '#38bdf8', display: 'block', marginBottom: 6 }}>🚀 我方出击编队</strong>
            <div style={{ fontSize: 'var(--fs-sm)', marginBottom: 4, color: '#f59e0b' }}>
              旗舰：{fleet.warship.name} (HP {fleet.warship.currentHp}/{fleet.warship.maxHp})
            </div>
            {myMechs.map((m) => (
              <div key={m.id} style={{ fontSize: 'var(--fs-xs)', display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>{m.name}</span>
                <span style={{ color: '#94a3b8' }}>HP {m.currentHp}/{m.maxHp}</span>
              </div>
            ))}
          </div>

          <div className="card">
            <strong style={{ color: '#f87171', display: 'block', marginBottom: 6 }}>☠️ 敌方编队（{ctx.enemyName}）</strong>
            {ctx.enemyWarship && (
              <div style={{ fontSize: 'var(--fs-sm)', marginBottom: 4, color: '#fca5a5' }}>
                敌舰：{ctx.enemyWarship.name} (HP {ctx.enemyWarship.currentHp})
              </div>
            )}
            {ctx.enemyMechs.map((m) => (
              <div key={m.id} style={{ fontSize: 'var(--fs-xs)', display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>{m.name}</span>
                <span style={{ color: '#94a3b8' }}>HP {m.maxHp}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Auto-Resolve Tactical Board */}
        <div className="card" style={{ marginBottom: 14 }}>
          <strong style={{ color: 'var(--amber)', display: 'block', marginBottom: 8 }}>
            🤖 自动模拟战术板（跳过战棋时生效）
          </strong>
          <div className="grid-2">
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)', marginBottom: 4 }}>作战姿态：</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(
                  [
                    ['cautious', '稳健保全'],
                    ['balanced', '标准交战'],
                    ['aggressive', '全力围猎'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    className={tactics.stance === k ? 'primary' : ''}
                    style={{ flex: 1 }}
                    onClick={() => setTactics({ ...tactics, stance: k })}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)', marginBottom: 4 }}>优先目标：</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(
                  [
                    ['flagship', '斩首敌舰'],
                    ['protect_ace', '保护王牌'],
                    ['salvage', '精准拆件'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    className={tactics.priority === k ? 'cyan' : ''}
                    style={{ flex: 1 }}
                    onClick={() => setTactics({ ...tactics, priority: k })}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Live Auto-Sim Progress Banner */}
        {simStage > 0 && (
          <div className="card accent-left" style={{ marginBottom: 12, borderColor: '#f59e0b', background: 'rgba(66,32,6,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ color: '#fde047' }}>
                {simStage === 1
                  ? '🔥 第1轮：渔火号主炮先手齐射，剥落敌军镀层...'
                  : simStage === 2
                  ? '⚔️ 第2轮：机甲中队近战突贯，激烈交火中...'
                  : '💥 第3轮：防线突破！正在清点战损与打捞残骸...'}
              </strong>
              <strong>{simStage * 33}%</strong>
            </div>
            <div className="bar-track" style={{ height: 10 }}>
              <div className="bar-fill" style={{ width: `${simStage * 33}%`, background: '#f59e0b' }} />
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid-2">
          <button
            className="primary"
            style={{ padding: '12px', fontSize: 'var(--fs-base)' }}
            disabled={simStage > 0}
            onClick={onManualFight}
          >
            🎮 亲自指挥（六边形战棋）
          </button>
          <button
            className="cyan"
            style={{ padding: '12px', fontSize: 'var(--fs-base)' }}
            disabled={simStage > 0}
            onClick={triggerAutoSim}
          >
            {simStage > 0 ? '⚡ 战场演算交火中...' : `⚡ 自动模拟（胜率 ${est.winRate}%）`}
          </button>
        </div>
      </div>
    </div>
  );
};

interface BattleResultModalProps {
  state: GameState;
  result: BattleResult;
  onClose: () => void;
}

export const BattleResultModal: React.FC<BattleResultModalProps> = ({ state, result, onClose }) => {
  const capturedNode = result.capturedNodeId
    ? state.nodes.find((n) => n.id === result.capturedNodeId)
    : null;
  const capturedYield = capturedNode ? calcNodeMonthlyYield(capturedNode) : null;

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 'var(--fs-lg)', color: result.victory ? '#10b981' : '#ef4444' }}>
            {result.victory ? '🏆 战役大捷' : '⚠️ 进攻受挫撤退'} — {result.title}
          </strong>
          <span className="tag">{result.method === 'manual' ? '手动战棋结算' : '自动模拟演算'}</span>
        </div>

        {/* Unmistakable Territory Conquest / Outcome Banner */}
        {capturedNode && capturedYield ? (
          <div
            className="card accent-green"
            style={{
              marginBottom: 12,
              background: 'rgba(6, 78, 59, 0.42)',
              borderColor: '#10b981',
            }}
          >
            <strong style={{ color: '#6ee7b7', fontSize: 'var(--fs-md)', display: 'block', marginBottom: 4 }}>
              🚩 占领成功！【{capturedNode.name}】现已归属黑铁佣兵社！
            </strong>
            <div style={{ fontSize: 'var(--fs-sm)', color: '#d1fae5' }}>
              渔火号舰队已进驻该据点 · 预计新增月产：💰 +{capturedYield.credits.toLocaleString()} 信用 / 🪨 +{capturedYield.alloy} 合金
            </div>
          </div>
        ) : !result.victory ? (
          <div
            className="card accent-red"
            style={{
              marginBottom: 12,
              background: 'rgba(127, 29, 29, 0.35)',
              borderColor: '#ef4444',
            }}
          >
            <strong style={{ color: '#fca5a5', fontSize: 'var(--fs-md)', display: 'block', marginBottom: 3 }}>
              ⚠️ 未能攻下目标据点，渔火号已撤回原驻地
            </strong>
            <div style={{ fontSize: 'var(--fs-sm)', color: '#fecaca' }}>
              建议先去机库修复/强化装备、或改选「亲自指挥」靠手操集火破甲翻盘！
            </div>
          </div>
        ) : null}

        <div className="card" style={{ marginBottom: 10 }}>
          <strong style={{ color: 'var(--amber)', display: 'block', marginBottom: 6 }}>📜 战况播报</strong>
          {result.logs.map((l, i) => (
            <div key={i} style={{ fontSize: 'var(--fs-sm)', marginBottom: 3, color: '#cbd5e1' }}>
              {l}
            </div>
          ))}
        </div>

        <div className="grid-2" style={{ marginBottom: 12 }}>
          <div className="card">
            <strong style={{ color: '#38bdf8', display: 'block', marginBottom: 6 }}>🔧 我方战损清单</strong>
            {result.playerMechSnapshots.map((s) => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-sm)', marginBottom: 3 }}>
                <span>{s.name}</span>
                <span style={{ color: s.hpAfter < s.maxHp * 0.4 ? '#f87171' : '#34d399' }}>
                  {s.hpAfter} / {s.maxHp} HP
                </span>
              </div>
            ))}
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)', marginTop: 6 }}>
              预估机库维修费约：{result.repairCreditsCost.toLocaleString()} 信用点
            </div>
          </div>

          <div className="card">
            <strong style={{ color: '#facc15', display: 'block', marginBottom: 6 }}>📦 战利品与战场打捞</strong>
            <div style={{ fontSize: 'var(--fs-sm)', marginBottom: 4 }}>
              信用点：<strong>+{result.lootCredits.toLocaleString()}</strong> | 稀有合金：<strong>+{result.lootAlloy}</strong>
            </div>
            {result.capturedWarshipName && (
              <div className="tag ok" style={{ marginBottom: 5 }}>
                🏴‍☠️ 跳帮夺舰：{result.capturedWarshipName}（额外赏金 +15,000）
              </div>
            )}
            {result.capturedPilots.length > 0 && (
              <div className="tag orbit" style={{ marginBottom: 5 }}>
                ⛓️ 活捉敌方机师：{result.capturedPilots.join('、')}
              </div>
            )}
            {result.salvagedParts.length === 0 ? (
              <div style={{ fontSize: 'var(--fs-xs)', color: '#64748b' }}>本次未打捞到完整部件。</div>
            ) : (
              result.salvagedParts.map((p) => (
                <div key={p.uid} style={{ fontSize: 'var(--fs-sm)', color: '#fef08a' }}>
                  · 【{p.name}】({p.condition === 'intact' ? '完整' : '受损'})
                </div>
              ))
            )}
          </div>
        </div>

        <button className="primary" style={{ width: '100%', padding: 10 }} onClick={onClose}>
          确认战报并返回大战略星图
        </button>
      </div>
    </div>
  );
};
