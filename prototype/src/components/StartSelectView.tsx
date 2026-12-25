import React, { useMemo, useState } from 'react';
import { buildAllProvinceShapes } from '../engine/provinceMap';
import { hasAnySave, loadFromSlot } from '../engine/saveSystem';
import { generateSpawnCandidates, SpawnCandidate } from '../engine/spawnGenerator';
import { sound } from '../engine/sound';
import { GameState } from '../types';
import { NodeModelGlyph } from './NodeModelGlyph';

interface StartSelectViewProps {
  uiScale: number;
  onChangeScale: (delta: number) => void;
  onStartCampaign: (candidate: SpawnCandidate) => void;
  onContinueAutoSave: (state: GameState) => void;
  onOpenLoadModal: () => void;
}

const ENV_LABEL = { mars: '火星地表', orbit: '近火轨道', asteroid: '小行星带' };

export const StartSelectView: React.FC<StartSelectViewProps> = ({
  uiScale,
  onChangeScale,
  onStartCampaign,
  onContinueAutoSave,
  onOpenLoadModal,
}) => {
  const [seed, setSeed] = useState<number>(() => Math.floor(Math.random() * 900000) + 100000);
  const [candidates, setCandidates] = useState<SpawnCandidate[]>(() => generateSpawnCandidates(seed));
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const autoSave = loadFromSlot('auto');
  const anySave = hasAnySave();

  const selected = candidates[selectedIdx] ?? candidates[0];
  const provinceShapes = useMemo(() => buildAllProvinceShapes(selected.previewNodes), [selected.previewNodes]);

  const handleReroll = () => {
    sound.playTurnAdvance();
    const nextSeed = Math.floor(Math.random() * 900000) + 100000;
    setSeed(nextSeed);
    setCandidates(generateSpawnCandidates(nextSeed));
    setSelectedIdx(0);
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: '#090b10 url("/art/hero_command_carrier.png") center top / cover no-repeat',
        overflow: 'hidden',
      }}
    >
      {/* Clean Single-Row Cinematic Header */}
      <div
        className="art-banner"
        style={{
          backgroundImage: 'linear-gradient(90deg, rgba(7,10,16,0.9), rgba(7,10,16,0.42)), url("/art/hero_command_carrier.png")',
          borderRadius: 0,
          borderLeft: 'none',
          borderRight: 'none',
          borderTop: 'none',
          padding: '12px 20px',
          flexShrink: 0,
        }}
      >
        <div
          className="art-banner-content"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="brand-badge">铁锈纪元</span>
            <strong style={{ fontSize: 'var(--fs-xl)', color: '#fff', letterSpacing: 1 }}>
              选择社团出生点
            </strong>
            <span className="tag">#{seed}</span>
          </div>

          <div className="btn-group">
            <div className="scale-control" title="调整全局字号">
              <button onClick={() => onChangeScale(-0.1)}>A-</button>
              <span>{Math.round(uiScale * 100)}%</span>
              <button onClick={() => onChangeScale(0.1)}>A+</button>
            </div>
            {autoSave && (
              <button
                className="success"
                onClick={() => {
                  sound.playTurnAdvance();
                  onContinueAutoSave(autoSave.state);
                }}
              >
                ▶ 继续 ({autoSave.meta.dateStr})
              </button>
            )}
            {anySave && (
              <button
                onClick={() => {
                  sound.playClick();
                  onOpenLoadModal();
                }}
              >
                读档
              </button>
            )}
            <button className="cyan" onClick={handleReroll}>
              🎲 换一批
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: 4 Crisp Cards + Map Preview */}
      <div className="split-layout">
        <div className="scroll-y pane-side-lg">
          {candidates.map((c, idx) => {
            const isSel = idx === selectedIdx;
            return (
              <div
                key={c.id}
                className={`card ${isSel ? 'accent-left' : ''}`}
                onClick={() => {
                  sound.playClick();
                  setSelectedIdx(idx);
                }}
                style={{
                  cursor: 'pointer',
                  borderColor: isSel ? '#f59e0b' : 'rgba(51,65,85,0.65)',
                  background: isSel ? 'rgba(35, 29, 22, 0.96)' : 'rgba(20, 25, 35, 0.9)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        background: isSel ? '#f59e0b' : '#334155',
                        color: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 'var(--fs-xs)',
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{c.nodeName}</strong>
                  </div>
                  <span className={`tag ${c.env}`}>{ENV_LABEL[c.env]}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--amber)', fontWeight: 700, fontSize: 'var(--fs-sm)' }}>
                    {c.archetypeTitle}
                  </span>
                  <span className="tag ok">评分 {c.balanceBudget}</span>
                </div>

                <div className="kpi-grid">
                  <div className="kpi-box" style={{ padding: '6px 8px' }}>
                    <span className="kpi-label">商 / 矿 / 工</span>
                    <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)' }}>
                      {c.commerceLv} · {c.miningLv} · {c.industryLv}
                    </span>
                  </div>
                  <div className="kpi-box" style={{ padding: '6px 8px' }}>
                    <span className="kpi-label">启动资金</span>
                    <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: '#facc15' }}>
                      {c.startingCredits.toLocaleString()}
                    </span>
                  </div>
                  <div className="kpi-box" style={{ padding: '6px 8px' }}>
                    <span className="kpi-label">初始合金</span>
                    <span className="kpi-val" style={{ fontSize: 'var(--fs-sm)', color: '#38bdf8' }}>
                      {c.startingAlloy}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Clean Map + Compact Bottom Summary */}
        <div className="pane-primary" style={{ gap: 10 }}>
          <div
            className="panel"
            style={{
              flex: 1,
              padding: 0,
              overflow: 'hidden',
              position: 'relative',
              background: '#090b10',
            }}
          >
            <svg viewBox="0 0 1024 576" style={{ width: '100%', height: '100%', userSelect: 'none' }}>
              <defs>
                <pattern id="startMapGrid" width="48" height="48" patternUnits="userSpaceOnUse">
                  <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(125,211,252,0.08)" strokeWidth="0.8" />
                </pattern>
              </defs>
              <rect width="1024" height="576" fill="#101827" />
              <image href="/art/mars_campaign_map_macro.png" x="0" y="0" width="1024" height="576" preserveAspectRatio="xMidYMid slice" opacity="0.76" />
              <rect width="1024" height="576" fill="rgba(6,10,18,0.18)" />
              <rect width="1024" height="576" fill="url(#startMapGrid)" />
              <path d="M 0 0 H 600 V 576 H 0 Z" fill="rgba(245,158,11,0.05)" />
              <path d="M 600 0 H 1024 V 576 H 650 C 724 470 742 356 716 252 C 690 150 640 72 600 0 Z" fill="rgba(30,41,80,0.46)" stroke="rgba(56,189,248,0.25)" strokeWidth="2" />
              <text x="40" y="40" fill="#f59e0b" fontSize="13" fontWeight="800" letterSpacing="2">火星地表战区</text>
              <text x="680" y="40" fill="#7dd3fc" fontSize="13" fontWeight="800" letterSpacing="2">近火轨道航区</text>

              {/* Painted Martian Provinces & Space Sectors on Start Screen */}
              {selected.previewNodes.map((node) => {
                const shape = provinceShapes[node.id];
                if (!shape) return null;
                const candIdx = candidates.findIndex((c) => c.nodeId === node.id);
                const isCandidate = candIdx !== -1;
                const isSelected = node.id === selected.nodeId;
                return (
                  <polygon
                    key={`start_prov_${node.id}`}
                    points={shape.pointsStr}
                    fill={isSelected ? '#f59e0b' : isCandidate ? '#0284c7' : '#0f172a'}
                    fillOpacity={isSelected ? 0.42 : isCandidate ? 0.28 : 0.2}
                    stroke={isSelected ? '#fde047' : isCandidate ? '#38bdf8' : 'rgba(148,163,184,0.35)'}
                    strokeWidth={isSelected ? 3 : isCandidate ? 2 : 1.1}
                    onClick={() => {
                      if (isCandidate) {
                        sound.playClick();
                        setSelectedIdx(candIdx);
                      }
                    }}
                    style={{ cursor: isCandidate ? 'pointer' : 'default', transition: 'fill-opacity 0.16s ease' }}
                  />
                );
              })}

              <text x="190" y="310" fill="rgba(254,215,170,0.48)" fontSize="11" fontWeight="700" letterSpacing="1.8" style={{ pointerEvents: 'none' }}>
                水手大峡谷 · VALLES MARINERIS
              </text>
              <text x="58" y="560" fill="rgba(186,230,253,0.62)" fontSize="11" fontWeight="700" letterSpacing="1.5" style={{ pointerEvents: 'none' }}>
                南极冰盖 · SOUTH POLAR CAP
              </text>
              <text x="725" y="32" fill="rgba(125,211,252,0.55)" fontSize="11" fontWeight="700" letterSpacing="1.8" style={{ pointerEvents: 'none' }}>
                北部火山脊 · VOLCANIC RIDGE
              </text>
              {selected.previewNodes.map((node) =>
                node.neighbors
                  .filter((nbId) => nbId > node.id)
                  .map((nbId) => {
                    const nb = selected.previewNodes.find((n) => n.id === nbId);
                    if (!nb) return null;
                    const touchSel = node.id === selected.nodeId || nb.id === selected.nodeId;
                    return (
                      <line
                        key={`${node.id}-${nb.id}`}
                        x1={node.x}
                        y1={node.y}
                        x2={nb.x}
                        y2={nb.y}
                        stroke={touchSel ? '#f59e0b' : '#334155'}
                        strokeWidth={touchSel ? 2.8 : 1.4}
                        opacity={touchSel ? 0.95 : 0.55}
                      />
                    );
                  })
              )}

              {selected.previewNodes.map((node) => {
                const candIdx = candidates.findIndex((c) => c.nodeId === node.id);
                const isCandidate = candIdx !== -1;
                const isSelected = node.id === selected.nodeId;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => {
                      if (isCandidate) {
                        sound.playClick();
                        setSelectedIdx(candIdx);
                      }
                    }}
                    style={{ cursor: isCandidate ? 'pointer' : 'default' }}
                  >
                    {isSelected && (
                      <circle r="30" fill="none" stroke="#f59e0b" strokeWidth="2.5" className="poi-pulse" />
                    )}
                    {isCandidate && (
                      <circle
                        r={isSelected ? 23 : 19}
                        fill={isSelected ? 'rgba(245,158,11,0.28)' : 'rgba(56,189,248,0.18)'}
                        stroke={isSelected ? '#f59e0b' : '#38bdf8'}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                    )}
                    <NodeModelGlyph
                      kind={node.nodeKind ?? (node.commerceLv >= 4 ? 'city' : 'outpost')}
                      color={isSelected ? '#f59e0b' : isCandidate ? '#38bdf8' : '#64748b'}
                      selected={isSelected}
                      scale={isCandidate ? 0.42 : 0.28}
                    />
                    {isCandidate && (
                      <text y="5" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800">
                        {candIdx + 1}
                      </text>
                    )}
                    <text
                      y={isCandidate ? 38 : 24}
                      textAnchor="middle"
                      fill={isSelected ? '#fde047' : isCandidate ? '#f8fafc' : '#94a3b8'}
                      fontSize={isCandidate ? '16' : '13'}
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {node.name}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Compact Selected Spawn Bar */}
          <div className="panel hangar-preview-row" style={{ gap: 16, flexShrink: 0, alignItems: 'center' }}>
            {/* 4 Clean Bars */}
            <div style={{ minWidth: 230, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {[
                ['经济', selected.economyScore, '#facc15'],
                ['资源', selected.resourceScore, '#38bdf8'],
                ['军力', selected.militaryScore, '#10b981'],
                ['危度', selected.dangerScore, '#ef4444'],
              ].map(([label, val, color]) => (
                <div key={label as string}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-xs)', marginBottom: 3 }}>
                    <span className="muted">{label}</span>
                    <strong style={{ color: color as string }}>{val}</strong>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${val}%`, background: color as string }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Asset Tags */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <span className="tag ok">{selected.sizeLabel}</span>
                <span className="tag orbit">
                  {selected.hasAsuraRelic ? '古董双炉·修罗' : 'T3 重铠指挥官 + 额外量产机'}
                </span>
                <span className="tag warn">旧债 {selected.startingDebt.toLocaleString()}</span>
                <span className="tag">零件 ×{selected.bonusParts.length}</span>
              </div>
              <div style={{ fontSize: 'var(--fs-sm)', color: '#cbd5e1' }}>
                {selected.pros[0]} · <span style={{ color: '#fca5a5' }}>{selected.cons[0]}</span>
              </div>
            </div>

            <button
              className="primary"
              style={{ padding: '14px 26px', fontSize: 'var(--fs-md)', whiteSpace: 'nowrap' }}
              onClick={() => {
                sound.playOverclock();
                onStartCampaign(selected);
              }}
            >
              🚀 开始战役
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

