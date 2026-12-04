import React, { useState } from 'react';
import {
  deleteInstanceProfile,
  exportInstancesConfig,
  getInstanceToken,
  importInstancesConfig,
  probeInstance,
  setInstanceToken,
  upsertInstanceProfile,
  validateInstanceUrl,
} from '../api/instances';
import { InstanceHealth, InstanceSource, OrinInstanceProfile } from '../types/orin';

interface InstanceManagerProps {
  mode: 'gate' | 'settings';
  instances: OrinInstanceProfile[];
  activeId: string;
  health: Record<string, InstanceHealth>;
  busy?: boolean;
  onActivate: (profile: OrinInstanceProfile) => void | Promise<void>;
  onProfilesChanged: () => void;
  onProbed: (profile: OrinInstanceProfile, health: InstanceHealth) => void;
}

const SOURCE_LABEL: Record<InstanceSource, string> = {
  deployed: '部署配置',
  imported: '导入配置',
  manual: '手动添加',
  dev: '开发代理',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  backgroundColor: 'var(--background)',
  color: 'var(--text-main)',
  border: '1px solid var(--split)',
  fontFamily: 'var(--font-mono)',
};

const buttonStyle: React.CSSProperties = {
  padding: '5px 10px',
  fontSize: '0.75rem',
  fontFamily: 'var(--font-mono)',
  fontWeight: 600,
  backgroundColor: 'var(--card-surface)',
  color: 'var(--text-main)',
  border: '1px solid var(--split)',
  cursor: 'pointer',
};

function healthBadge(health: InstanceHealth | undefined): React.ReactNode {
  if (!health) {
    return <span className="m3-state-chip">未知</span>;
  }
  return (
    <span
      className={`m3-state-chip ${health.reachable ? 'is-success' : 'is-error'}`}
      title={health.error || undefined}
    >
      <span
        className={`m3-state-chip__dot${health.reachable ? ' is-success' : ' is-error'}`}
        aria-hidden="true"
      />
      {health.reachable ? '在线' : '离线'}
      {health.latencyMs != null ? (
        <span className="m3-state-chip__meta">{health.latencyMs} ms</span>
      ) : null}
    </span>
  );
}

export const InstanceManager: React.FC<InstanceManagerProps> = ({
  mode,
  instances,
  activeId,
  health,
  busy = false,
  onActivate,
  onProfilesChanged,
  onProbed,
}) => {
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [tokenDraft, setTokenDraft] = useState(() => getInstanceToken(activeId));
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [showOthers, setShowOthers] = useState(mode === 'settings');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean; text: string } | null>(null);

  const active = instances.find((p) => p.id === activeId) || instances[0] || null;
  const others = instances.filter((p) => p.id !== active?.id);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const urlError = validateInstanceUrl(newUrl);
    if (urlError) {
      setNotice({ success: false, text: urlError });
      return;
    }
    setSubmitting(true);
    try {
      const probe = await probeInstance({ url: newUrl });
      const saved = upsertInstanceProfile({ name: newName, url: newUrl, source: 'manual', activate: false });
      onProbed(saved, probe);
      onProfilesChanged();
      setNewName('');
      setNewUrl('');
      if (probe.reachable) {
        setNotice({ success: true, text: `已添加并切换到 ${saved.name}。` });
        await onActivate(saved);
      } else {
        setNotice({
          success: false,
          text: `已保存 ${saved.name}，但探测失败（${probe.error ?? '不可达'}），未切换。`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleImport = async () => {
    setNotice(null);
    const result = importInstancesConfig(importText);
    if (result.errors.length > 0) {
      setNotice({ success: false, text: `导入失败: ${result.errors.join('; ')}` });
      return;
    }
    onProfilesChanged();
    setImportText('');
    setShowImport(false);
    setNotice({
      success: true,
      text: `导入完成: 新增 ${result.imported} 个，跳过 ${result.skipped} 个已存在实例。`,
    });
    if (result.defaultId) {
      const target = instances.find((p) => p.id === result.defaultId);
      if (target) {
        const probe = await probeInstance(target);
        onProbed(target, probe);
        if (probe.reachable) {
          await onActivate(target);
        }
      }
    }
  };

  const handleExport = async () => {
    const text = exportInstancesConfig();
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ success: true, text: '实例配置 JSON 已复制到剪贴板。' });
    } catch {
      setImportText(text);
      setShowImport(true);
      setNotice({ success: true, text: '已生成配置 JSON，请手动复制下方内容。' });
    }
  };

  const handleApplyToken = () => {
    if (!active) return;
    setInstanceToken(tokenDraft, active.id);
    setNotice({ success: true, text: `已更新 ${active.name} 的应急令牌（仅当前标签页会话）。` });
    onProfilesChanged();
  };

  const handleDelete = (profile: OrinInstanceProfile) => {
    deleteInstanceProfile(profile.id);
    onProfilesChanged();
    setNotice({ success: true, text: `已移除 ${profile.name}（含其令牌）。` });
  };

  const renderRow = (profile: OrinInstanceProfile, isActive: boolean) => (
    <div
      key={profile.id}
      className={`m3-instance-row${isActive ? ' is-active' : ''}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '10px 14px',
        fontFamily: 'var(--font-mono)',
      }}
    >
      <div className="m3-instance-row__content" style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--title-color)' }}>
            {profile.name}
          </span>
          {healthBadge(health[profile.id])}
          <span className="m3-state-chip m3-state-chip--source">
            {SOURCE_LABEL[profile.source]}
          </span>
          {isActive && (
            <span className="m3-state-chip is-primary">
              <span className="m3-state-chip__dot" aria-hidden="true" />
              当前实例
            </span>
          )}
        </div>
        <div className="m3-instance-row__url">
          {profile.url || '本地开发代理'}
        </div>
      </div>
      <div className="m3-instance-row__actions">
        <button
          type="button"
          disabled={busy || submitting}
          onClick={() => void onActivate(profile)}
          style={{
            ...buttonStyle,
            backgroundColor: isActive ? 'var(--button-primary-bg)' : 'var(--card-surface)',
            color: isActive ? 'var(--button-primary-text)' : 'var(--primary)',
            border: `1px solid ${isActive ? 'transparent' : 'var(--primary)'}`,
          }}
        >
          {mode === 'gate' ? '连接' : isActive ? '重新连接' : '使用'}
        </button>
        {!isActive && (
          <button
            type="button"
            onClick={() => handleDelete(profile)}
            aria-label={`移除实例 ${profile.name}`}
            style={{ ...buttonStyle, color: 'var(--error)' }}
          >
            移除
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={`instance-manager instance-manager--${mode}`}>
      {active && renderRow(active, true)}

      {others.length > 0 && (
        <div>
          <button
            type="button"
            className="m3-action-button m3-action-button--outlined"
            onClick={() => setShowOthers((prev) => !prev)}
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              {showOthers ? 'expand_less' : 'expand_more'}
            </span>
            {showOthers ? '隐藏其他实例' : `查看其他实例 (${others.length})`}
          </button>
          {showOthers && (
            <div className="instance-manager__other-rows">
              {others.map((profile) => renderRow(profile, false))}
            </div>
          )}
        </div>
      )}

      {active && (
        <div className="instance-manager__token-field">
          <label htmlFor={`instance-token-${mode}`} className="m3-field-label">
            应急实例令牌（{active.name}，仅当前标签页会话）
          </label>
          <div className="instance-manager__token-row">
            <input
              id={`instance-token-${mode}`}
              type="password"
              autoComplete="off"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="实例访问令牌"
              style={inputStyle}
            />
            <button
              type="button"
              className="m3-action-button m3-action-button--outlined"
              onClick={handleApplyToken}
            >
              <md-ripple />
              应用令牌
            </button>
          </div>
        </div>
      )}

      <form className="instance-manager__form" onSubmit={(e) => void handleAdd(e)}>
        <div className="instance-manager__endpoint-grid">
          <div>
            <label htmlFor={`instance-name-${mode}`} className="m3-field-label">
              节点名称（可选）
            </label>
            <input
              id={`instance-name-${mode}`}
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="主节点"
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor={`instance-url-${mode}`} className="m3-field-label">
              Orin 实例地址
            </label>
            <input
              id={`instance-url-${mode}`}
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://orin.example.internal"
              style={inputStyle}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="submit"
            className="m3-action-button m3-action-button--primary"
            disabled={submitting || busy}
          >
            <md-ripple disabled={submitting || busy || undefined} />
            <span className="material-symbols-rounded" aria-hidden="true">
              {submitting ? 'sync' : 'link'}
            </span>
            {submitting ? '正在探测' : '添加并连接'}
          </button>
          <button
            type="button"
            className="m3-action-button m3-action-button--outlined"
            onClick={() => setShowImport((prev) => !prev)}
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              {showImport ? 'close' : 'upload'}
            </span>
            {showImport ? '取消导入' : '导入配置'}
          </button>
          <button
            type="button"
            className="m3-action-button m3-action-button--outlined"
            onClick={() => void handleExport()}
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              content_copy
            </span>
            导出配置
          </button>
        </div>
      </form>

      {showImport && (
        <div>
          <label htmlFor={`instance-import-${mode}`} className="m3-field-label">
            实例配置 JSON
          </label>
          <textarea
            id={`instance-import-${mode}`}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={6}
            placeholder={'{\n  "version": 1,\n  "instances": [\n    { "name": "Node-Main", "url": "https://orin-1.internal.qoriginal.vip", "default": true }\n  ]\n}'}
            style={{ ...inputStyle, fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
          />
          <button
            type="button"
            className="m3-action-button m3-action-button--tonal"
            onClick={() => void handleImport()}
            disabled={!importText.trim()}
          >
            <md-ripple disabled={!importText.trim() || undefined} />
            应用导入
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`m3-banner ${notice.success ? 'm3-banner--success' : 'm3-banner--error'}`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
};
