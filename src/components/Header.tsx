import React from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import { OrinInstanceProfile, OrinStatus } from '../types/orin';

interface HeaderProps {
  status: OrinStatus | null;
  loading: boolean;
  theme: 'light' | 'dark';
  casUser: QoAuthUser | null;
  instances: OrinInstanceProfile[];
  activeInstanceId: string;
  onSelectInstance: (id: string) => void;
  onManageInstances: () => void;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  status,
  loading,
  theme,
  casUser,
  instances,
  activeInstanceId,
  onSelectInstance,
  onManageInstances,
  onToggleTheme,
  onRefresh,
  onSignOut,
}) => {
  const queueSize = status?.queue.queuedCount ?? 0;
  const activeCount = status?.queue.activeCount ?? 0;

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 24px',
        backgroundColor: 'var(--card-surface)',
        borderBottom: '1px solid var(--split)',
        minHeight: '60px',
        gap: '12px',
        flexWrap: 'wrap',
      }}
    >
      <a href="#main-content" className="visually-hidden">
        跳至主内容区
      </a>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              fontSize: '1.125rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: 'var(--title-color)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            ORIN
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              paddingLeft: '6px',
              borderLeft: '1px solid var(--split)',
            }}
          >
            CI/CD Engine
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <label htmlFor="header-instance-select" className="visually-hidden">
            选择 Orin 实例
          </label>
          <select
            id="header-instance-select"
            value={activeInstanceId}
            onChange={(e) => onSelectInstance(e.target.value)}
            style={{
              height: '32px',
              padding: '0 10px',
              backgroundColor: 'var(--background-secondary)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
              maxWidth: '240px',
            }}
          >
            {instances.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.url || 'DEV PROXY'})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onManageInstances}
            aria-label="管理 Orin 实例"
            title="管理 Orin 实例列表"
            style={{
              height: '32px',
              padding: '0 10px',
              backgroundColor: 'var(--card-surface)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
            }}
          >
            NODES
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '4px 12px',
            backgroundColor: 'var(--background-secondary)',
            border: '1px solid var(--split)',
            fontSize: '0.75rem',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <div>
            <span style={{ color: 'var(--text-secondary)', marginRight: '6px' }}>
              ACTIVE:
            </span>
            <strong style={{ color: activeCount > 0 ? 'var(--primary)' : 'var(--text-main)' }}>
              {activeCount}
            </strong>
          </div>
          <div style={{ borderLeft: '1px solid var(--split)', paddingLeft: '12px' }}>
            <span style={{ color: 'var(--text-secondary)', marginRight: '6px' }}>
              QUEUED:
            </span>
            <strong style={{ color: queueSize > 0 ? 'var(--warning)' : 'var(--text-main)' }}>
              {queueSize} / {status?.queue.capacity ?? 100}
            </strong>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: '32px',
            padding: '0 10px',
            backgroundColor: 'var(--background-secondary)',
            border: '1px solid var(--split)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
          }}
        >
          {casUser ? `CAS: ${casUser.user}` : 'TOKEN AUTH'}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="刷新状态"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '32px',
            padding: '0 12px',
            backgroundColor: 'var(--card-surface)',
            color: 'var(--text-main)',
            border: '1px solid var(--split)',
            fontSize: '0.75rem',
            fontWeight: 600,
            letterSpacing: '0.04em',
            fontFamily: 'var(--font-mono)',
          }}
        >
          REFRESH
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`切换到${theme === 'light' ? '暗色' : '亮色'}主题`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '32px',
            padding: '0 12px',
            backgroundColor: 'var(--card-surface)',
            color: 'var(--text-main)',
            border: '1px solid var(--split)',
            fontSize: '0.75rem',
            fontWeight: 600,
            fontFamily: 'var(--font-mono)',
          }}
        >
          {theme === 'light' ? 'THEME: LIGHT' : 'THEME: DARK'}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          aria-label="退出当前登录会话"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '32px',
            padding: '0 12px',
            backgroundColor: 'var(--card-surface)',
            color: 'var(--text-main)',
            border: '1px solid var(--split)',
            fontSize: '0.75rem',
            fontWeight: 600,
            fontFamily: 'var(--font-mono)',
          }}
        >
          SIGN OUT
        </button>
      </div>
    </header>
  );
};
