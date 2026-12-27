import React, { useRef, useState } from 'react';
import { INITIAL_NODES } from '../data/world';
import {
  deleteSlot,
  exportSaveToFile,
  listAllSaves,
  loadFromSlot,
  MANUAL_SLOTS,
  parseImportedSave,
  saveToSlot,
} from '../engine/saveSystem';
import { sound } from '../engine/sound';
import { GameState } from '../types';

interface SaveLoadModalProps {
  currentState?: GameState | null; // null if opened from Title/StartSelect screen (load-only)
  onLoadState: (state: GameState, label: string) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  currentState,
  onLoadState,
  onNotify,
  onClose,
}) => {
  const [saves, setSaves] = useState(() => listAllSaves());
  const [noteInput, setNoteInput] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = () => setSaves(listAllSaves());

  const handleSave = (slotId: string) => {
    if (!currentState) return;
    sound.playEquip();
    const meta = saveToSlot(slotId, currentState, noteInput.trim() || undefined);
    if (meta) {
      setNoteInput('');
      refresh();
      onNotify(`💾 已保存至【${meta.label}】（${meta.dateStr}）`);
    } else {
      onNotify('⚠️ 浏览器本地存储空间不足，保存失败。');
    }
  };

  const handleLoad = (slotId: string) => {
    const bundle = loadFromSlot(slotId);
    if (!bundle) {
      onNotify('⚠️ 该槽位无有效存档。');
      return;
    }
    sound.playTurnAdvance();
    onLoadState(bundle.state, bundle.meta.label);
    onClose();
  };

  const handleDelete = (slotId: string) => {
    sound.playClick();
    deleteSlot(slotId);
    refresh();
    onNotify('🗑️ 已删除存档槽位。');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedSave(String(reader.result ?? ''));
      if (parsed) {
        sound.playVictory();
        onLoadState(parsed, file.name);
        onClose();
      } else {
        onNotify('❌ 存档文件格式无效，导入失败。');
      }
    };
    reader.readAsText(file);
  };

  const slotIds = ['auto', ...MANUAL_SLOTS];

  return (
    <div className="focus-backdrop" onClick={onClose}>
      <div className="focus-stage focus-compact" onClick={(e) => e.stopPropagation()}>
        <div className="focus-stage-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="brand-badge">战役档案</span>
            <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>💾 存档与读档管理中心</strong>
          </div>
          <button className="primary" onClick={onClose}>
            ✕ 关闭
          </button>
        </div>

        <div className="focus-stage-body">
          {/* Save Note + Export/Import Bar */}
          <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {currentState && (
              <input
                placeholder="可选：给本次存档写个备注（如：攻打赤砂前 / 拿到修罗后）"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                style={{ flex: 1, minWidth: 200 }}
              />
            )}
            {currentState && (
              <button
                className="cyan"
                onClick={() => {
                  sound.playClick();
                  exportSaveToFile(currentState);
                  onNotify('📤 已导出 .json 存档文件！可拷贝到其他设备或手机导入。');
                }}
              >
                📤 导出存档文件 (.json)
              </button>
            )}
            <button
              onClick={() => fileRef.current?.click()}
            >
              📥 导入存档文件
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>

          {/* Save Slots List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {slotIds.map((slotId) => {
              const meta = saves[slotId];
              const isAuto = slotId === 'auto';
              return (
                <div
                  key={slotId}
                  className="card"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                    borderColor: isAuto ? '#38bdf8' : meta ? 'rgba(245,158,11,0.45)' : 'var(--border)',
                    background: isAuto ? 'rgba(14, 42, 68, 0.35)' : 'var(--bg-card)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span className={`tag ${isAuto ? 'orbit' : meta ? 'ok' : ''}`}>
                        {isAuto ? 'AUTO 自动存档' : `槽位 ${slotId.replace('slot_', '#')}`}
                      </span>
                      <strong style={{ color: '#fff', fontSize: 'var(--fs-sm)' }}>
                        {meta ? meta.label : '（空槽位）'}
                      </strong>
                      {meta && <span style={{ fontSize: 'var(--fs-xs)', color: '#94a3b8' }}>保存于 {meta.savedAt}</span>}
                    </div>
                    {meta ? (
                      <div style={{ fontSize: 'var(--fs-xs)', color: '#cbd5e1', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <span>📅 {meta.dateStr} (第{meta.turn}旬)</span>
                        <span>🚩 据点 {meta.nodeCount}/{INITIAL_NODES.length}（{meta.capitalName}）</span>
                        <span style={{ color: '#facc15' }}>💰 {meta.credits.toLocaleString()}</span>
                        <span style={{ color: '#38bdf8' }}>🪨 {meta.alloy}</span>
                        <span>⚔️ EP {meta.fleetEP}</span>
                      </div>
                    ) : (
                      <div style={{ fontSize: 'var(--fs-xs)', color: '#64748b' }}>
                        {isAuto ? '推进旬数或完成战斗后自动记录当前进度。' : '点击右侧「保存」将当前战役存入此槽位。'}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {currentState && !isAuto && (
                      <button className="primary" onClick={() => handleSave(slotId)}>
                        💾 {meta ? '覆盖保存' : '保存到此槽'}
                      </button>
                    )}
                    <button
                      className="success"
                      disabled={!meta}
                      onClick={() => handleLoad(slotId)}
                    >
                      📂 读取进度
                    </button>
                    {meta && !isAuto && (
                      <button className="danger" onClick={() => handleDelete(slotId)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
