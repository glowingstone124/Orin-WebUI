import React from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { CodeStats, JobItem, OrinStatus, OverallDurationMetrics, Pipeline, TestRun } from '../types/orin';

interface DashboardViewProps {
  status: OrinStatus | null;
  pipelines: Pipeline[];
  jobs: JobItem[];
  testRuns: TestRun[];
  codeStats: CodeStats[];
  metrics: OverallDurationMetrics | null;
  onSelectPipeline: (pipeline: Pipeline) => void;
  onSelectJob: (jobId: string) => void;
  onNavigate: (view: 'pipelines' | 'jobs' | 'tests' | 'cluster' | 'settings') => void;
  onOpenEvaluate: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  status,
  pipelines,
  jobs,
  testRuns,
  codeStats,
  metrics,
  onSelectPipeline,
  onSelectJob,
  onNavigate,
  onOpenEvaluate,
}) => {
  const recentJobs = jobs.slice(0, 5);
  const queue = status?.queue;

  const latestTest = testRuns.length > 0 ? testRuns[0] : null;
  const finishedTests = testRuns.filter((r) => r.status !== 'ERROR');
  const passedTests = finishedTests.filter((r) => r.status === 'PASSED').length;
  const testPassRate =
    finishedTests.length > 0
      ? Math.round((passedTests / finishedTests.length) * 100)
      : null;

  const latestStats = codeStats.length > 0 ? codeStats[0] : null;
  const formatLines = (n: number): string =>
    n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString();
  const testStatusLabel = (value: string): string => {
    if (value === 'PASSED') return '通过';
    if (value === 'FAILED') return '失败';
    if (value === 'ERROR') return '错误';
    return value;
  };

  const cards = [
    {
      label: 'Runner 队列状态',
      value: `${queue?.queuedCount ?? 0} / ${queue?.capacity ?? 100}`,
      desc: `运行中：${queue?.activeCount ?? 0}`,
      statusColor: (queue?.activeCount ?? 0) > 0 ? 'var(--primary)' : 'var(--text-main)',
      action: () => onNavigate('jobs'),
    },
    {
      label: '已配置流水线',
      value: pipelines.length.toString(),
      desc: `已启用：${pipelines.filter((p) => p.enabled).length}`,
      statusColor: 'var(--text-main)',
      action: () => onNavigate('pipelines'),
    },
    {
      label: '平均执行耗时',
      value: metrics && metrics.totalRuns > 0 ? `${(metrics.avgDurationMs / 1000).toFixed(2)}s` : '--',
      desc: metrics?.minDurationMs != null ? `最快 ${(metrics.minDurationMs / 1000).toFixed(1)}s / 最慢 ${(metrics.maxDurationMs! / 1000).toFixed(1)}s` : '点击查看详细评估',
      statusColor: 'var(--primary)',
      action: onOpenEvaluate,
    },
    {
      label: '累计执行任务',
      value: (queue?.completedCount ?? jobs.length).toString(),
      desc: `成功率: ${
        jobs.length > 0
          ? `${Math.round(
              (jobs.filter((j) => j.status === 'SUCCESS').length / jobs.length) * 100
            )}%`
          : '暂无数据'
      }`,
      statusColor: 'var(--success)',
      action: () => onNavigate('jobs'),
    },
    {
      label: '自动测试',
      value: latestTest ? testStatusLabel(latestTest.status) : '--',
      desc:
        testPassRate != null
          ? `通过率：${testPassRate}%（${testRuns.length} 次）`
          : '推送后自动运行，启用 autoTest 开始',
      statusColor:
        latestTest?.status === 'PASSED'
          ? 'var(--success)'
          : latestTest?.status === 'FAILED' || latestTest?.status === 'ERROR'
            ? 'var(--error)'
            : 'var(--text-main)',
      action: () => onNavigate('tests'),
    },
    {
      label: '代码行数 (最近推送)',
      value: latestStats ? formatLines(latestStats.totalLines) : '--',
      desc: latestStats
        ? `${latestStats.fileCount} 个文件 | ${latestStats.repository || '未知仓库'} @ ${latestStats.commitSha.slice(0, 7)}`
        : '启用代码统计后自动更新',
      statusColor: 'var(--text-main)',
      action: () => onNavigate('tests'),
    },
    {
      label: '集群远程节点',
      value: (status?.remotesCount ?? 0).toString(),
      desc: '多节点分布式编排',
      statusColor: 'var(--text-main)',
      action: () => onNavigate('cluster'),
    },
  ];

  return (
    <div className="orin-page orin-page--dashboard" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1
          style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            color: 'var(--title-color)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          控制台总览
        </h1>

        <button
          type="button"
          onClick={onOpenEvaluate}
          style={{
            padding: '6px 14px',
            backgroundColor: 'var(--card-surface)',
            color: 'var(--primary)',
            border: '1px solid var(--primary)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.75rem',
            fontWeight: 600,
          }}
        >
          评估平均耗时
        </button>
      </div>

      {/* Metrics Row */}
      <div
        className="orin-stat-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '16px',
        }}
      >
        {cards.map((c, idx) => (
          <button
            type="button"
            key={idx}
            onClick={c.action}
            className="orin-stat-card"
            style={{
              padding: '16px 20px',
            }}
          >
            <md-ripple />
            <div
              style={{
                fontSize: '0.75rem',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)',
                fontWeight: 600,
                marginBottom: '8px',
                textTransform: 'none',
              }}
            >
              {c.label}
            </div>
            <div
              style={{
                fontSize: '1.75rem',
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                color: c.statusColor,
                lineHeight: 1.2,
                marginBottom: '4px',
              }}
            >
              {c.value}
            </div>
            <div
              style={{
                fontSize: '0.75rem',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-mono)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {c.desc}
            </div>
          </button>
        ))}
      </div>

      {/* Pipelines Quick Trigger */}
      <div
        style={{
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          padding: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
          }}
        >
          <h2
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              fontFamily: 'var(--font-mono)',
              color: 'var(--title-color)',
            }}
          >
            流水线列表与平均耗时
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('pipelines')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
            }}
          >
            管理流水线（{pipelines.length}）
          </button>
        </div>

        {pipelines.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            尚未配置任何 Pipeline。请点击管理流水线新建。
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: '12px',
            }}
          >
            {pipelines.map((p) => {
              const pm = p.metrics;
              return (
                <div
                  key={p.name}
                  style={{
                    padding: '12px 16px',
                    backgroundColor: 'var(--background-secondary)',
                    border: '1px solid var(--split)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.875rem',
                        color: 'var(--title-color)',
                      }}
                    >
                      {p.name}
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        marginTop: '2px',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {pm && pm.runsCount > 0 ? (
                        <span style={{ color: 'var(--primary)' }}>
                          均耗: {(pm.avgDurationMs / 1000).toFixed(1)}s ({pm.runsCount}次)
                        </span>
                      ) : (
                        <span>无运行样本</span>
                      )}
                      {p.repository && ` | ${p.repository}`}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectPipeline(p)}
                    disabled={!p.enabled}
                    style={{
                      padding: '6px 12px',
                      backgroundColor: 'var(--button-primary-bg)',
                      color: 'var(--button-primary-text)',
                      border: 'none',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                    }}
                  >
                    触发
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/*       近期任务 Table */}
      <div
        style={{
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          padding: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
          }}
        >
          <h2
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              fontFamily: 'var(--font-mono)',
              color: 'var(--title-color)',
            }}
          >
            近期任务
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
            }}
          >
            查看全部任务（{jobs.length}）
          </button>
        </div>

        {recentJobs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            暂无任务记录。
          </div>
        ) : (
          <table
            className="orin-recent-table"
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '0.8125rem',
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: '2px solid var(--split)',
                  textAlign: 'left',
                  color: 'var(--text-secondary)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <th style={{ padding: '8px 12px' }}>状态</th>
                <th style={{ padding: '8px 12px' }}>流水线</th>
                <th style={{ padding: '8px 12px' }}>触发方式</th>
                <th style={{ padding: '8px 12px' }}>耗时</th>
                <th style={{ padding: '8px 12px' }}>开始时间</th>
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {recentJobs.map((job) => (
                <tr
                  key={job.id}
                  style={{
                    borderBottom: '1px solid var(--split)',
                    cursor: 'pointer',
                  }}
                  onClick={() => onSelectJob(job.id)}
                >
                  <td data-label="状态" style={{ padding: '10px 12px' }}>
                    <StatusBadge status={job.status} />
                  </td>
                  <td
                    data-label="流水线"
                    style={{
                      padding: '10px 12px',
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      color: 'var(--title-color)',
                    }}
                  >
                    {job.pipelineName}
                  </td>
                  <td
                    data-label="触发方式"
                    style={{
                      padding: '10px 12px',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {job.trigger === 'MANUAL'
                      ? '手动'
                      : job.trigger === 'GITHUB'
                        ? 'GitHub'
                        : job.trigger}
                  </td>
                  <td
                    data-label="耗时"
                    style={{
                      padding: '10px 12px',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {job.durationMs != null ? `${(job.durationMs / 1000).toFixed(1)}s` : '--'}
                  </td>
                  <td
                    data-label="开始时间"
                    style={{
                      padding: '10px 12px',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {new Date(job.createdAt).toLocaleTimeString()}
                  </td>
                  <td data-label="操作" style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectJob(job.id);
                      }}
                      style={{
                        padding: '4px 10px',
                        backgroundColor: 'transparent',
                        color: 'var(--primary)',
                        border: '1px solid var(--split)',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                      }}
                    >
                      查看日志
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
