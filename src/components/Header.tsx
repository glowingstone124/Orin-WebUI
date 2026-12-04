import React, { useEffect, useRef, useState } from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import { InstanceHealth, OrinInstanceProfile, OrinStatus } from '../types/orin';

interface HeaderProps {
  status: OrinStatus | null;
  loading: boolean;
  theme: 'light' | 'dark';
  casUser: QoAuthUser | null;
  instances: OrinInstanceProfile[];
  activeInstanceId: string;
  health: Record<string, InstanceHealth>;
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
  health,
  onSelectInstance,
  onManageInstances,
  onToggleTheme,
  onRefresh,
  onSignOut,
}) => {
  const queueSize = status?.queue.queuedCount ?? 0;
  const activeCount = status?.queue.activeCount ?? 0;
  const [instanceMenuOpen, setInstanceMenuOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const instanceMenuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeInstance = instances.find((instance) => instance.id === activeInstanceId) ?? instances[0];

  useEffect(() => {
    if (!instanceMenuOpen) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      if (!switcherRef.current?.contains(event.target as Node)) {
        setInstanceMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setInstanceMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointer);
    document.addEventListener('keydown', handleEscape);
    const frame = window.requestAnimationFrame(() => {
      instanceMenuRef.current
        ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
        ?.focus();
    });

    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
      document.removeEventListener('keydown', handleEscape);
      window.cancelAnimationFrame(frame);
    };
  }, [instanceMenuOpen]);

  const getInstanceStatus = (instanceId: string): 'online' | 'offline' | 'unknown' => {
    const probe = health[instanceId];
    if (!probe) return 'unknown';
    return probe.reachable ? 'online' : 'offline';
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setInstanceMenuOpen(true);
    }
  };

  const handleOptionKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex = index;
    if (event.key === 'ArrowDown') nextIndex = Math.min(instances.length - 1, index + 1);
    else if (event.key === 'ArrowUp') nextIndex = Math.max(0, index - 1);
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = instances.length - 1;
    else return;

    event.preventDefault();
    instanceMenuRef.current
      ?.querySelector<HTMLButtonElement>(`[data-instance-index="${nextIndex}"]`)
      ?.focus();
  };

  return (
    <header className="orin-app-header">
      <a href="#main-content" className="skip-link">
        跳至主内容区
      </a>

      <div className="orin-header-inner">
        <div className="orin-header-brand">
          <span className="orin-brand-mark" aria-hidden="true">
            <span className="material-symbols-rounded">deployed_code</span>
          </span>
          <div className="orin-brand-copy">
            <h1 className="orin-brand-title">Orin</h1>
          </div>
        </div>

        <div ref={switcherRef} className="orin-header-instance">
          <div className="orin-instance-switcher">
            <button
              ref={triggerRef}
              type="button"
              className="orin-instance-trigger"
              aria-haspopup="listbox"
              aria-expanded={instanceMenuOpen}
              aria-label={`选择实例：${activeInstance?.name ?? '未选择'}，${
                getInstanceStatus(activeInstance?.id ?? '') === 'online'
                  ? '在线'
                  : getInstanceStatus(activeInstance?.id ?? '') === 'offline'
                    ? '离线'
                    : '状态未知'
              }`}
              onClick={() => setInstanceMenuOpen((open) => !open)}
              onKeyDown={handleTriggerKeyDown}
            >
              <md-ripple />
              <span
                className={`material-symbols-rounded orin-instance-trigger__status is-${getInstanceStatus(activeInstance?.id ?? '')}`}
                title={
                  getInstanceStatus(activeInstance?.id ?? '') === 'online'
                    ? '在线'
                    : getInstanceStatus(activeInstance?.id ?? '') === 'offline'
                      ? '离线'
                      : '状态未知'
                }
                aria-hidden="true"
              >
                {getInstanceStatus(activeInstance?.id ?? '') === 'online'
                  ? 'check_circle'
                  : getInstanceStatus(activeInstance?.id ?? '') === 'offline'
                    ? 'error'
                    : 'help'}
              </span>
              <span className="orin-instance-trigger__copy">
                <span className="orin-instance-trigger__name">
                  {activeInstance?.name ?? '选择实例'}
                </span>
                <span className="orin-instance-trigger__endpoint">
                  {activeInstance?.url || '开发代理'}
                </span>
              </span>
              <span className="material-symbols-rounded orin-instance-trigger__arrow" aria-hidden="true">
                {instanceMenuOpen ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
              </span>
            </button>
            {instanceMenuOpen && (
              <div
                ref={instanceMenuRef}
                className="orin-instance-menu"
                role="listbox"
                aria-label="Orin 实例列表"
              >
                {instances.map((instance, index) => {
                  const probe = health[instance.id];
                  const instanceStatus = getInstanceStatus(instance.id);
                  const statusLabel =
                    instanceStatus === 'online'
                      ? '在线'
                      : instanceStatus === 'offline'
                        ? '离线'
                        : '状态未知';
                  const selected = instance.id === activeInstanceId;
                  return (
                    <button
                      key={instance.id}
                      id={`orin-instance-option-${index}`}
                      data-instance-index={index}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      aria-label={`${instance.name}，${statusLabel}${
                        probe?.latencyMs != null ? `，延迟 ${probe.latencyMs} 毫秒` : ''
                      }`}
                      title={statusLabel}
                      className="orin-instance-option"
                      onKeyDown={(event) => handleOptionKeyDown(event, index)}
                      onClick={() => {
                        onSelectInstance(instance.id);
                        setInstanceMenuOpen(false);
                        triggerRef.current?.focus();
                      }}
                    >
                      <span
                        className={`material-symbols-rounded orin-instance-option__status is-${instanceStatus}`}
                        aria-hidden="true"
                      >
                        {instanceStatus === 'online'
                          ? 'check_circle'
                          : instanceStatus === 'offline'
                            ? 'error'
                            : 'help'}
                      </span>
                      <span className="orin-instance-option__copy">
                        <span className="orin-instance-option__name">{instance.name}</span>
                        <span className="orin-instance-option__endpoint">
                          {instance.url || '开发代理'}
                        </span>
                      </span>
                      <span className="orin-instance-option__meta">
                        {probe?.latencyMs != null ? `${probe.latencyMs} ms` : ''}
                      </span>
                      {selected ? (
                        <span className="material-symbols-rounded orin-instance-option__selected" aria-hidden="true">
                          check
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            className="m3-action-button"
            onClick={onManageInstances}
            aria-label="管理 Orin 实例"
            title="管理 Orin 实例列表"
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              dns
            </span>
            <span>节点</span>
          </button>
        </div>

        <div className="orin-header-actions">
          <span className="m3-metric-chip" title="正在运行的任务数">
            <span className="material-symbols-rounded" aria-hidden="true">
              monitoring
            </span>
            <span>运行中</span>
            <strong>{activeCount}</strong>
          </span>
          <span className="m3-metric-chip" title="等待执行的任务数">
            <span className="material-symbols-rounded" aria-hidden="true">
              schedule
            </span>
            <span>排队</span>
            <strong>
              {queueSize} / {status?.queue.capacity ?? 100}
            </strong>
          </span>

          <span className="m3-state-chip">
            <span className={`m3-state-chip__dot${casUser ? ' is-success' : ''}`} aria-hidden="true" />
            {casUser ? `CAS ${casUser.user}` : 'Instance Token'}
          </span>

          <button
            type="button"
            className="m3-icon-button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="刷新状态"
            title="刷新状态"
          >
            <md-ripple disabled={loading || undefined} />
            <span className="material-symbols-rounded" aria-hidden="true">
              refresh
            </span>
          </button>

          <button
            type="button"
            className="m3-theme-button"
            onClick={onToggleTheme}
            aria-label={`切换到${theme === 'light' ? '暗色' : '亮色'}主题`}
            title={`切换到${theme === 'light' ? '暗色' : '亮色'}主题`}
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              {theme === 'light' ? 'dark_mode' : 'light_mode'}
            </span>
            <span>{theme === 'light' ? '深色' : '浅色'}</span>
          </button>

          <button
            type="button"
            className="m3-icon-button"
            onClick={onSignOut}
            aria-label="退出当前登录会话"
            title="退出登录"
          >
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
