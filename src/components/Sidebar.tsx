import React from 'react';

export type ViewType = 'dashboard' | 'pipelines' | 'scripts' | 'jobs' | 'cluster' | 'settings';

export interface SidebarProps {
  currentView: ViewType;
  onSelectView: (view: ViewType) => void;
  jobsCount: number;
  pipelinesCount: number;
  scriptsCount?: number;
  activeJobsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  jobsCount,
  pipelinesCount,
  scriptsCount,
  activeJobsCount = 0,
}) => {
  const navItems: { id: ViewType; label: string; shortcut: string; count?: number }[] = [
    { id: 'dashboard', label: '控制台总览', shortcut: '1' },
    { id: 'pipelines', label: '流水线配置', shortcut: '2', count: pipelinesCount },
    { id: 'scripts', label: '动作脚本库', shortcut: '3', count: scriptsCount },
    { id: 'jobs', label: '任务队列', shortcut: '4', count: jobsCount },
    { id: 'cluster', label: '多节点集群', shortcut: '5' },
    { id: 'settings', label: '服务设置', shortcut: '6' },
  ];

  return (
    <aside
      style={{
        width: '240px',
        backgroundColor: 'var(--card-surface)',
        borderRight: '1px solid var(--split)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        flexShrink: 0,
      }}
    >
      <nav aria-label="侧边导航" style={{ padding: '16px 0' }}>
        <ul style={{ listStyle: 'none' }}>
          {navItems.map((item) => {
            const isActive = currentView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  title={`快捷键: Alt+${item.shortcut} 或 ${item.shortcut}`}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 18px',
                    backgroundColor: isActive
                      ? 'color-mix(in srgb, var(--primary) 12%, transparent)'
                      : 'transparent',
                    border: 'none',
                    borderLeft: isActive
                      ? '3px solid var(--primary)'
                      : '3px solid transparent',
                    color: isActive ? 'var(--primary)' : 'var(--text-main)',
                    fontWeight: isActive ? 600 : 400,
                    fontSize: '0.875rem',
                    textAlign: 'left',
                    transition: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: isActive ? 'var(--primary)' : 'var(--text-secondary)',
                      }}
                    >
                      [{item.shortcut}]
                    </span>
                    <span>{item.label}</span>
                    {item.id === 'jobs' && activeJobsCount > 0 && (
                      <span
                        title={`${activeJobsCount} 个正在运行或排队中的任务`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '1px 5px',
                          fontSize: '0.6875rem',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          backgroundColor: 'color-mix(in srgb, var(--primary) 15%, transparent)',
                          color: 'var(--primary)',
                          border: '1px solid var(--primary)',
                          lineHeight: '14px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-block',
                            width: '4px',
                            height: '4px',
                            marginRight: '3px',
                            backgroundColor: 'var(--primary)',
                            flexShrink: 0,
                          }}
                        />
                        {activeJobsCount}
                      </span>
                    )}
                  </div>
                  {item.count !== undefined && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        padding: '1px 6px',
                        backgroundColor: isActive
                          ? 'var(--primary)'
                          : 'var(--background-secondary)',
                        color: isActive ? 'var(--card-surface)' : 'var(--text-secondary)',
                        border: '1px solid var(--split)',
                      }}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div
        style={{
          padding: '16px 20px',
          borderTop: '1px solid var(--split)',
          fontSize: '0.75rem',
          fontFamily: 'var(--font-mono)',
          color: 'var(--text-muted)',
        }}
      >
        2026 Holographic Lab
      </div>
    </aside>
  );
};
