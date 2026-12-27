import React from 'react';
import { CAMPAIGN_CHAPTERS } from '../data/campaignChapters';
import { GameState } from '../types';

interface TurnBriefModalProps {
  state: GameState;
  onClose: () => void;
}

export const TurnBriefModal: React.FC<TurnBriefModalProps> = ({ state, onClose }) => {
  const brief = state.lastTurnBrief;
  if (!brief) return null;
  const positiveCredits = (brief.netCredits ?? 0) >= 0;
  const positiveAlloy = (brief.incomeAlloy ?? 0) >= 0;
  const chapter = CAMPAIGN_CHAPTERS[state.chapterId ?? 'prologue'];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="回合简报">
      <div className="modal-box turn-brief-modal">
        <div className="turn-brief-hero">
          <div>
            <span className="tag orbit">{chapter?.title ?? '回合结算'}</span>
            <h2>第 {brief.turn} 旬 · {brief.dateStr}</h2>
            <p>{brief.isMonthly ? '月度账本已结算，新的招募池已经刷新。' : '航道、资源点与舰队状态已完成更新。'}</p>
          </div>
          <div className="turn-brief-signal" aria-hidden="true">⌁</div>
        </div>

        <div className="kpi-grid turn-brief-kpis">
          <div className="kpi-box">
            <span className="kpi-label">信用点变化</span>
            <strong className="kpi-val" style={{ color: positiveCredits ? '#34d399' : '#f87171' }}>
              {(brief.netCredits ?? 0) >= 0 ? '+' : ''}{(brief.netCredits ?? 0).toLocaleString()}
            </strong>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">合金变化</span>
            <strong className="kpi-val" style={{ color: positiveAlloy ? '#38bdf8' : '#f87171' }}>
              {(brief.incomeAlloy ?? 0) >= 0 ? '+' : ''}{brief.incomeAlloy ?? 0}
            </strong>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">当前现金</span>
            <strong className="kpi-val" style={{ color: state.credits < 0 ? '#f87171' : '#facc15' }}>
              {state.credits.toLocaleString()}
            </strong>
          </div>
        </div>

        <div className="card accent-cyan turn-brief-feed">
          <div className="section-title"><span>副官米拉的重点播报</span><span>最多 6 条</span></div>
          {brief.highlights.length === 0 ? (
            <div className="muted">本旬没有新的战报。</div>
          ) : (
            brief.highlights.map((highlight, index) => (
              <div className="turn-brief-item" key={`${highlight}-${index}`}>
                <span className="turn-brief-index">{String(index + 1).padStart(2, '0')}</span>
                <span>{highlight}</span>
              </div>
            ))
          )}
        </div>

        <button className="primary" style={{ width: '100%', padding: 11 }} onClick={onClose} autoFocus>
          继续部署
        </button>
      </div>
    </div>
  );
};

interface CampaignOutcomeModalProps {
  state: GameState;
  onRestart: () => void;
  onClose: () => void;
}

export const CampaignOutcomeModal: React.FC<CampaignOutcomeModalProps> = ({ state, onRestart, onClose }) => {
  const outcome = state.campaignOutcome;
  if (!outcome) return null;
  const victory = outcome.status === 'victory';
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="战役结局">
      <div className="modal-box campaign-outcome-modal">
        <div className={`campaign-outcome-banner ${victory ? 'is-victory' : 'is-defeat'}`}>
          <span className="campaign-outcome-kicker">战役结局 · {victory ? '胜利' : '失败'}</span>
          <h2>{outcome.title}</h2>
          <p>{outcome.summary}</p>
        </div>
        <div className="card">
          <div className="section-title"><span>最终数据</span><span>P.C.{state.year}</span></div>
          <div className="kpi-grid">
            <div className="kpi-box"><span className="kpi-label">控制据点</span><strong className="kpi-val">{state.nodes.filter((n) => n.ownerId === 'player').length}/{state.nodes.length}</strong></div>
            <div className="kpi-box"><span className="kpi-label">声望 / 恶名</span><strong className="kpi-val">{state.renown} / {state.infamy}</strong></div>
            <div className="kpi-box"><span className="kpi-label">回合</span><strong className="kpi-val">{state.turn}</strong></div>
          </div>
        </div>
        <div className="btn-group" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onClose}>查看战局</button>
          <button className="primary" onClick={onRestart}>开启新战役</button>
        </div>
      </div>
    </div>
  );
};

