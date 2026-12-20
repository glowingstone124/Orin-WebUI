import React from 'react';

export type ViewType =
  | 'dashboard'
  | 'pipelines'
  | 'scripts'
  | 'compute'
  | 'jobs'
  | 'tests'
  | 'cluster'
  | 'service-logs'
  | 'shell'
  | 'settings';

interface SidebarProps {
  currentView: ViewType;
  onSelectView: (view: ViewType) => void;
  jobsCount: number;
  pipelinesCount: number;
  scriptsCount?: number;
  activeJobsCount?: number;
}

const NAV_ITEMS: {
  id: ViewType;
  label: string;
  icon: string;
  shortcut: string;
  count?: 'jobs' | 'pipelines' | 'scripts';
}[] = [
  { id: 'dashboard', label: '控制台总览', icon: 'dashboard', shortcut: '1' },
  { id: 'pipelines', label: '流水线配置', icon: 'account_tree', shortcut: '2', count: 'pipelines' },
  { id: 'scripts', label: '动作脚本库', icon: 'terminal', shortcut: '3', count: 'scripts' },
  { id: 'jobs', label: '任务队列', icon: 'list_alt', shortcut: '4', count: 'jobs' },
  { id: 'tests', label: '测试洞察', icon: 'science', shortcut: '5' },
  { id: 'compute', label: '远程计算', icon: 'memory', shortcut: '0' },
  { id: 'cluster', label: '多节点集群', icon: 'hub', shortcut: '6' },
  { id: 'service-logs', label: '服务日志', icon: 'receipt_long', shortcut: '8' },
  { id: 'shell', label: 'Shell', icon: 'terminal', shortcut: '9' },
  { id: 'settings', label: '服务设置', icon: 'settings', shortcut: '7' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  jobsCount,
  pipelinesCount,
  scriptsCount,
  activeJobsCount = 0,
}) => (
  <aside className="orin-sidebar">
    <nav aria-label="侧边导航">
      <ul>
        {NAV_ITEMS.map((item) => {
          const isActive = currentView === item.id;
          const count =
            item.count === 'jobs'
              ? activeJobsCount > 0
                ? activeJobsCount
                : jobsCount
              : item.count === 'pipelines'
                ? pipelinesCount
                : item.count === 'scripts'
                  ? scriptsCount
                  : undefined;

          return (
            <li key={item.id}>
              <button
                type="button"
                className="orin-nav-link m3-ripple-host"
                onClick={() => onSelectView(item.id)}
                title={`${item.label}（Alt+${item.shortcut}）`}
                aria-current={isActive ? 'page' : undefined}
              >
                <md-ripple />
                <span className="material-symbols-rounded orin-nav-link__icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="orin-nav-link__label">{item.label}</span>
                {count !== undefined && (
                  <span
                    className="orin-nav-count"
                    title={
                      item.id === 'jobs' && activeJobsCount > 0
                        ? `${activeJobsCount} 个正在运行或排队中的任务`
                        : undefined
                    }
                  >
                    {count}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>

    <div className="orin-sidebar-footer">Holographic Lab</div>
  </aside>
);
