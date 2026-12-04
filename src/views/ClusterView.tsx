import React, { useState } from 'react';
import { api } from '../api/client';
import { RemoteNode, RemoteNodeHealth } from '../types/orin';

interface ClusterViewProps {
  nodes: RemoteNode[];
  onRefresh: () => void;
}

export const ClusterView: React.FC<ClusterViewProps> = ({ nodes, onRefresh }) => {
  const [healthByNode, setHealthByNode] = useState<Record<string, RemoteNodeHealth>>({});
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);

  const handleProbeAll = async () => {
    setProbing(true);
    setProbeError(null);
    try {
      const results = await api.getClusterNodesHealth();
      const map: Record<string, RemoteNodeHealth> = {};
      for (const item of results) {
        map[item.name] = item;
      }
      setHealthByNode(map);
    } catch (err: unknown) {
      setProbeError(err instanceof Error ? err.message : String(err));
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="orin-page orin-page--cluster" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1
            style={{
              fontSize: '1.5rem',
              fontWeight: 700,
              color: 'var(--title-color)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            多节点集群编排 ({nodes.length} 远程节点)
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => void handleProbeAll()}
            disabled={probing || nodes.length === 0}
            style={{
              padding: '6px 14px',
              backgroundColor: 'var(--card-surface)',
              color: 'var(--primary)',
              border: '1px solid var(--primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: probing || nodes.length === 0 ? 'not-allowed' : 'pointer',
              opacity: nodes.length === 0 ? 0.6 : 1,
            }}
          >
            {probing ? '正在探测' : '探测全部节点'}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            style={{
              padding: '6px 14px',
              backgroundColor: 'var(--card-surface)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
            }}
          >
            刷新节点
          </button>
        </div>
      </div>

      {probeError && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            border: '1px solid var(--error)',
            backgroundColor: 'color-mix(in srgb, var(--error) 10%, transparent)',
            color: 'var(--error)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.8125rem',
          }}
        >
          节点连通性探测失败: {probeError}
        </div>
      )}

      {/* Cluster Topology Diagram */}
      <div
        style={{
          padding: '20px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
        }}
      >
        <div
          style={{
            fontSize: '0.75rem',
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-secondary)',
            fontWeight: 600,
            marginBottom: '12px',
          }}
        >
          集群拓扑
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px',
            padding: '16px',
            backgroundColor: 'var(--background-secondary)',
            border: '1px solid var(--split)',
          }}
        >
          <div
            style={{
              padding: '12px 20px',
              backgroundColor: 'var(--card-surface)',
              border: '2px solid var(--primary)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            <div style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 700 }}>
              主节点
            </div>
            <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--title-color)' }}>
              当前 Orin 实例
            </div>
          </div>

          <div
            style={{
              fontSize: '1.25rem',
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-muted)',
            }}
          >
            {'⇄'}
          </div>

          {nodes.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', fontFamily: 'var(--font-mono)' }}>
              (暂无注册远程节点，可通过 config.toml 中的 [[Remote]] 配置)
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {nodes.map((node) => (
                <div
                  key={node.name}
                  style={{
                    padding: '12px 16px',
                    backgroundColor: 'var(--card-surface)',
                    border: '1px solid var(--split)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    远程工作节点
                  </div>
                  <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>{node.name}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nodes Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '16px',
        }}
      >
        {nodes.map((node) => {
          const ping = healthByNode[node.name];

          return (
            <div
              key={node.name}
              style={{
                backgroundColor: 'var(--card-surface)',
                border: '1px solid var(--split)',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '8px',
                  }}
                >
                  <h2
                    style={{
                      fontSize: '1.125rem',
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--title-color)',
                    }}
                  >
                    {node.name}
                  </h2>
                  {ping && (
                    <span
                      style={{
                        fontSize: '0.6875rem',
                        fontWeight: 600,
                        fontFamily: 'var(--font-mono)',
                        padding: '2px 6px',
                        border: '1px solid currentColor',
                        color:
                          ping.status === 'ONLINE'
                            ? 'var(--success)'
                            : 'var(--error)',
                      }}
                    >
                      {ping.status === 'ONLINE'
                        ? '在线'
                        : ping.status === 'OFFLINE'
                          ? '离线'
                          : '状态未知'}{' '}
                      {ping.latencyMs != null ? `(${ping.latencyMs} ms)` : ''}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    fontSize: '0.8125rem',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-secondary)',
                    wordBreak: 'break-all',
                  }}
                >
                  地址：{node.url}
                </div>

                <div
                  style={{
                    fontSize: '0.75rem',
                    fontFamily: 'var(--font-mono)',
                    color: node.hasToken ? 'var(--success)' : 'var(--text-muted)',
                    marginTop: '6px',
                  }}
                >
                  访问令牌：{node.hasToken ? '已配置' : '未配置'}
                </div>

                {ping?.error && (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--error)',
                      marginTop: '6px',
                      wordBreak: 'break-word',
                    }}
                  >
                    {ping.error}
                  </div>
                )}
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--split)',
                  paddingTop: '12px',
                  display: 'flex',
                  justifyContent: 'flex-end',
                }}
              >
                <button
                  type="button"
                  onClick={() => void handleProbeAll()}
                  disabled={probing}
                  style={{
                    padding: '6px 14px',
                    backgroundColor: 'var(--card-surface)',
                    color: 'var(--primary)',
                    border: '1px solid var(--primary)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: probing ? 'not-allowed' : 'pointer',
                  }}
                >
                  {probing ? '正在探测' : '通过主节点测试'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
