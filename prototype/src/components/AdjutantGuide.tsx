import React, { useState } from 'react';
import { sound } from '../engine/sound';
import { getPlayerMonthlyEconomy } from '../engine/strategicEngine';
import { GameState } from '../types';

export type GuideJumpTarget = 'node_ops' | 'market' | 'hangar' | 'diplomacy' | 'pilots' | null;

interface AdjutantGuideProps {
  mode: 'tutorial' | 'advisor';
  state: GameState;
  onJump: (target: GuideJumpTarget) => void;
  onClose: (markCompleted: boolean) => void;
  onSwitchToTutorial: () => void;
}

interface TutorialStep {
  title: string;
  mood: string;
  text: string;
  actionLabel?: string;
  actionTarget?: GuideJumpTarget;
  highlightTip: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: '欢迎上任，团长！',
    mood: '微笑致敬',
    text: '我是黑铁佣兵社的战术参谋【米拉】。咱们刚接手社团，眼下最关键的是两件事：让每月收支转正、还清财团旧债。别紧张，花 30 秒我带你熟悉怎么运营！',
    highlightTip: '👀 看顶部状态条：信用点、稀有合金、据点数和旧债倒计时一目了然。',
  },
  {
    title: '第一步：看懂火星星图与出兵',
    mood: '战术简报',
    text: '先看舰队脚下的据点和橙色航道。橙色航道是本旬可抵达的区域，⚡ 代表限时资源点，🚚 代表商队。点选节点后，右侧会告诉你能否移动、运营或发起战斗。',
    actionLabel: '打开当前据点 →',
    actionTarget: 'node_ops',
    highlightTip: '💡 小技巧：双击星图上的任意节点，可以直接弹出它的前台运营大窗！',
  },
  {
    title: '第二步：用「社团运营」赚钱滚雪球',
    mood: '精明算账',
    text: '第一旬只做一件事就够了。进入【运营】，优先选择一个能改善现金流的动作。资源类操作不限制次数，行政类操作会消耗运营点，底部的运营点会实时显示。',
    actionLabel: '带我看看【社团运营】→',
    actionTarget: 'node_ops',
    highlightTip: '📈 矿价每旬都会波动：高价卖矿换现金，低价抄底囤合金！',
  },
  {
    title: '第三步：在「机库」魔改神机与量产',
    mood: '自信推荐',
    text: '机库先看三件事：机体当前生命值、武装热量和载重。换装后右侧预览会同步变化，前期不需要追求最复杂的组合，先把受损机体修好，再为主力机装一件适合它定位的武器。',
    actionLabel: '带我看看【机库魔改】→',
    actionTarget: 'hangar',
    highlightTip: '⚙️ 注意保持载重 ≤ 75% 可以触发「轻载奖励」：移动 +1、回避 +10%！',
  },
  {
    title: '第四步：接雇佣单、结盟与花式吞并',
    mood: '老练谋士',
    text: '外交里先看雇佣契约和势力关系。签下目标明确的合同后，再沿航道推进，完成目标就能拿到赏金。结盟、停战和吞并都需要关系与实力，前期不用急着一次处理所有势力。',
    actionLabel: '现在去签第一份雇佣单 →',
    actionTarget: 'diplomacy',
    highlightTip: '💉 想极限提升单兵战力，也可以去【💉 机师】做高风险的铁楔神经改造。',
  },
  {
    title: '最后一步：双模战斗与自动存档',
    mood: '元气鼓劲',
    text: '开打前我会算好【预估胜率】：硬仗或想拆件活捉王牌就点【亲自指挥】手操六边形战棋（导弹剥甲 + 战锤撞墙超爽！）；碾压局点【自动模拟】1 秒拿战报。每旬操作完点右下角【下一旬 ▶】，系统会自动存档！',
    highlightTip: '👩‍✈️ 以后随时点右上角的【副官】按钮，我都会根据当前战局给你出主意！',
  },
];

export const AdjutantGuide: React.FC<AdjutantGuideProps> = ({
  mode,
  state,
  onJump,
  onClose,
  onSwitchToTutorial,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const econ = getPlayerMonthlyEconomy(state);
  const fleet = state.fleets[0];
  const unacceptedContract = state.contracts.find((c) => !c.accepted);
  const damagedMech = state.mechs.some((m) => m.factionId === 'player' && m.currentHp < m.maxHp);
  const currentNode = state.nodes.find((n) => n.id === fleet.nodeId)!;
  const nearbyPoi = state.wildPois.find(
    (p) => p.nodeId === fleet.nodeId || currentNode.neighbors.includes(p.nodeId)
  );
  const hasCargo = fleet.cargo.credits > 0 || fleet.cargo.alloy > 0 || fleet.cargo.parts.length > 0;
  const onboardingChecks = [
    { label: '现金流', done: econ.netCredits >= 0 },
    { label: '雇佣契约', done: state.contracts.some((c) => c.accepted) },
    { label: '机体整备', done: state.inventoryParts.length > 0 || damagedMech },
    { label: '前线据点', done: state.nodes.filter((n) => n.ownerId === 'player').length >= 2 },
  ];

  // Dynamic live advice when user clicks the Adjutant button mid-game
  const buildLiveAdvice = (): { headline: string; advice: string; actionLabel?: string; target?: GuideJumpTarget } => {
    if (hasCargo) {
      return {
        headline: '战利品还在船舱里！',
        advice: `团长，渔火号货舱里装着 ${fleet.cargo.credits.toLocaleString()} 信用和 ${fleet.cargo.alloy} 合金，滞留在敌控区会被海盗截胡！快开回己方据点点「卸货」落袋为安。`,
      };
    }
    if (unacceptedContract) {
      return {
        headline: '有现成的赏金雇佣单！',
        advice: `外交板上有【${unacceptedContract.title}】，干完直接给 ${unacceptedContract.rewardCredits.toLocaleString()} 信用点！先签单再出兵，一鱼两吃最划算。`,
        actionLabel: '去签雇佣单 →',
        target: 'diplomacy',
      };
    }
    if (state.marketTrend === 'surge' && state.alloy >= 20) {
      return {
        headline: '黑市合金大涨价啦！',
        advice: `现在稀有合金收购价飙到了 ${state.marketAlloyPrice} 信用/吨！咱们手里有 ${state.alloy} 合金，趁现在高价出货一批，马上就能补齐现金流！`,
        actionLabel: '去黑市卖矿 →',
        target: 'market',
      };
    }
    if (damagedMech) {
      return {
        headline: '有机甲带伤，先修一下吧',
        advice: '上场仗打完有几台机甲装甲受损了，进机库点一下「一键全修」，顺便看看有没有打捞到好武器可以装上去！',
        actionLabel: '前往机库整备 →',
        target: 'hangar',
      };
    }
    if (nearbyPoi && !fleet.movedThisTurn) {
      return {
        headline: '附近刷出野生资源点了！',
        advice: `雷达在附近发现了【${nearbyPoi.name}】（剩 ${nearbyPoi.turnsLeft} 旬），趁赤砂团和财阀还没抢走，赶紧派渔火号过去打捞一笔！`,
        actionLabel: '打开据点运营 →',
        target: 'node_ops',
      };
    }
    if (econ.netCredits < 0) {
      return {
        headline: '本月现金流还是赤字哦',
        advice: `咱们目前每月净亏 ${Math.abs(econ.netCredits).toLocaleString()} 信用点。建议攻下相邻据点，或者进「运营」升级商业税收、安抚民心，尽快把月收拉成正数！`,
        actionLabel: '打开社团运营 →',
        target: 'node_ops',
      };
    }
    return {
      headline: '社团运转很稳健，团长！',
      advice: `目前月度净赚 +${econ.netCredits.toLocaleString()} 信用点，军费宽裕！可以考虑攒钱把渔火号升级成 10 机甲位重巡洋舰，或者去外交用放贷/威慑吞并周边社团！`,
      actionLabel: '去看看战舰升级 →',
      target: 'node_ops',
    };
  };

  const step = TUTORIAL_STEPS[stepIdx];
  const live = buildLiveAdvice();
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  return (
    <div
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 74,
        transform: 'translateX(-50%)',
        width: 'min(860px, calc(100vw - 24px))',
        zIndex: 180,
        animation: 'focusPopIn 0.2s ease-out',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: 14,
          background: 'linear-gradient(135deg, rgba(16, 21, 32, 0.97), rgba(24, 20, 18, 0.97))',
          border: '2px solid #f59e0b',
          borderRadius: 12,
          padding: 14,
          boxShadow: '0 22px 60px rgba(0, 0, 0, 0.85), 0 0 24px rgba(245, 158, 11, 0.22)',
          flexWrap: 'wrap',
        }}
      >
        {/* Adjutant Portrait */}
        <div
          style={{
            width: 132,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              width: 126,
              height: 126,
              borderRadius: 10,
              overflow: 'hidden',
              border: '2px solid rgba(245, 158, 11, 0.8)',
              boxShadow: '0 0 18px rgba(245, 158, 11, 0.25)',
              background: '#0f172a',
            }}
          >
            <img
              src="/art/adjutant_mira.jpg"
              alt="副官米拉"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
          <div style={{ textAlign: 'center', lineHeight: 1.25 }}>
            <strong style={{ color: '#fde047', fontSize: 'var(--fs-sm)', display: 'block' }}>米拉·范</strong>
            <span className="muted">黑铁社副官</span>
          </div>
        </div>

        {/* Dialogue Content */}
        <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          {mode === 'tutorial' ? (
            <>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  <div className="btn-group">
                    <span className="brand-badge">新手指引 {stepIdx + 1}/{TUTORIAL_STEPS.length}</span>
                    <span className="tag orbit">{step.mood}</span>
                    <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{step.title}</strong>
                  </div>
                  <button style={{ padding: '3px 10px' }} onClick={() => onClose(true)}>
                    跳过指引
                  </button>
                </div>

                <div style={{ fontSize: 'var(--fs-base)', color: '#eef2f8', lineHeight: 1.6, marginBottom: 8 }}>
                  “{step.text}”
                </div>

                <div
                  style={{
                    background: 'rgba(56, 189, 248, 0.1)',
                    borderLeft: '3px solid #38bdf8',
                    padding: '6px 10px',
                    borderRadius: 4,
                    fontSize: 'var(--fs-xs)',
                    color: '#bae6fd',
                  }}
                >
                  {step.highlightTip}
                </div>
                <div className="btn-group" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  {onboardingChecks.map((check) => (
                    <span key={check.label} className={`tag ${check.done ? 'ok' : ''}`} style={{ opacity: check.done ? 1 : 0.72 }}>
                      {check.done ? '✓' : '○'} {check.label}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div className="btn-group">
                  {step.actionTarget && step.actionLabel && (
                    <button
                      className="cyan"
                      onClick={() => {
                        sound.playClick();
                        onJump(step.actionTarget!);
                        onClose(false);
                      }}
                    >
                      {step.actionLabel}
                    </button>
                  )}
                </div>

                <div className="btn-group">
                  <button
                    disabled={stepIdx === 0}
                    onClick={() => {
                      sound.playClick();
                      setStepIdx((i) => Math.max(0, i - 1));
                    }}
                  >
                    上一步
                  </button>
                  {!isLast ? (
                    <button
                      className="primary"
                      onClick={() => {
                        sound.playClick();
                        setStepIdx((i) => i + 1);
                      }}
                    >
                      下一步 ▶
                    </button>
                  ) : (
                    <button
                      className="success"
                      onClick={() => {
                        sound.playVictory();
                        onClose(true);
                      }}
                    >
                      明白了，开始征战！
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  <div className="btn-group">
                    <span className="tag orbit">副官实时建议</span>
                    <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{live.headline}</strong>
                  </div>
                  <button style={{ padding: '3px 10px' }} onClick={() => onClose(false)}>
                    ✕ 收起
                  </button>
                </div>

                <div style={{ fontSize: 'var(--fs-base)', color: '#eef2f8', lineHeight: 1.6 }}>
                  “{live.advice}”
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => {
                    sound.playClick();
                    onSwitchToTutorial();
                  }}
                >
                  📖 重看完整新手指引
                </button>
                <div className="btn-group">
                  {live.target && live.actionLabel && (
                    <button
                      className="primary"
                      onClick={() => {
                        sound.playClick();
                        onJump(live.target!);
                        onClose(false);
                      }}
                    >
                      {live.actionLabel}
                    </button>
                  )}
                  <button className="success" onClick={() => onClose(false)}>
                    收到！
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
