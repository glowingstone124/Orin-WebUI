import React, { useEffect, useRef, useState } from 'react';
import { isSameInstance } from '../api/client';
import { getActiveInstance } from '../api/instances';
import { connectShell, type ShellState } from '../components/ClusterTerminal';
import type { OrinInstanceProfile, RemoteNode } from '../types/orin';
import './shell.css';

interface ShellViewProps {
  instance: OrinInstanceProfile;
  uid: number | null;
  nodes: RemoteNode[];
  selectedNode: string | null;
  onSelectNode: (node: string | null) => void;
}

export const ShellView: React.FC<ShellViewProps> = ({ instance, uid, nodes, selectedNode, onSelectNode }) => {
  const host = useRef<HTMLDivElement>(null);
  const connection = useRef<ReturnType<typeof connectShell> | null>(null);
  const busy = useRef(false);
  const [state, setState] = useState<ShellState>({ phase: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const active = state.phase === 'connecting' || state.phase === 'connected';
  const remoteExists = selectedNode === null || nodes.some((node) => node.name === selectedNode);

  function disconnect() {
    connection.current?.disconnect();
    busy.current = false;
    setState({ phase: 'closed', exitCode: null });
  }

  useEffect(() => {
    const pagehide = () => {
      if (busy.current) disconnect();
    };
    window.addEventListener('pagehide', pagehide);
    return () => {
      window.removeEventListener('pagehide', pagehide);
      connection.current?.dispose();
      connection.current = null;
      busy.current = false;
    };
  }, []);

  function connect() {
    if (!host.current || uid === null || !remoteExists || busy.current ||
        !isSameInstance(instance, getActiveInstance())) return;
    busy.current = true;
    connection.current?.dispose();
    connection.current = null;
    setNotice(null);
    setHasSelection(false);
    setState({ phase: 'connecting' });
    try {
      connection.current = connectShell(host.current, instance, uid, {
        node: selectedNode,
        name: selectedNode ?? instance.name,
      }, (nextState) => {
        if (nextState.phase === 'closed' || nextState.phase === 'error') busy.current = false;
        setState(nextState);
      }, setNotice, setHasSelection);
    } catch {
      busy.current = false;
      setState({ phase: 'error', message: '无法初始化浏览器终端。' });
    }
  }

  function selectNode(node: string | null) {
    connection.current?.dispose();
    connection.current = null;
    setState({ phase: 'idle' });
    setNotice(null);
    setHasSelection(false);
    onSelectNode(node);
  }

  async function copySelection() {
    const selected = connection.current?.getSelection();
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected);
    } catch {
      setNotice('无法访问剪贴板，可用系统快捷键复制选区。');
    }
  }

  async function pasteClipboard() {
    const current = connection.current;
    if (!current) return;
    try {
      current.paste(await navigator.clipboard.readText());
    } catch {
      setNotice('无法读取剪贴板，可在终端内使用系统粘贴快捷键。');
    }
  }

  return (
    <section className="orin-page orin-shell-view" aria-labelledby="shell-title">
      <header className="orin-shell-view__header">
        <h1 id="shell-title">Shell</h1>
        <div className="orin-shell-view__controls">
          <label htmlFor="shell-node">节点</label>
          <select id="shell-node" value={selectedNode ?? ''} disabled={active || uid === null}
            onChange={(event) => selectNode(event.currentTarget.value || null)}>
            <option value="">{instance.name}（当前节点）</option>
            {!remoteExists && <option value={selectedNode ?? ''} disabled>{selectedNode}（不可用）</option>}
            {nodes.map((node) => <option key={node.name} value={node.name}>{node.name}</option>)}
          </select>
          <button type="button"
            className={`m3-action-button ${active ? 'm3-action-button--outlined' : 'm3-action-button--primary'}`}
            disabled={uid === null || (!active && !remoteExists)}
            onClick={active ? disconnect : connect}>
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">{active ? 'stop_circle' : 'terminal'}</span>
            {active ? '断开' : '连接'}
          </button>
        </div>
      </header>
      <div className="orin-shell-view__tools" role="group" aria-label="终端操作">
        <button type="button" className="m3-action-button m3-action-button--outlined"
          title="复制选区" aria-label="复制选区" disabled={!hasSelection} onClick={() => void copySelection()}>
          <span className="material-symbols-rounded" aria-hidden="true">content_copy</span>
        </button>
        <button type="button" className="m3-action-button m3-action-button--outlined"
          title="粘贴" aria-label="粘贴" disabled={state.phase !== 'connected'} onClick={() => void pasteClipboard()}>
          <span className="material-symbols-rounded" aria-hidden="true">content_paste</span>
        </button>
      </div>
      <div className="orin-shell-view__surface">
        <div className="orin-shell-view__terminal" ref={host} />
      </div>
      <p className={state.phase === 'error' ? 'm3-banner m3-banner--error' : 'orin-shell-view__state'}
        role={state.phase === 'error' ? 'alert' : 'status'}>
        {uid === null ? 'Shell 需要经授权的 CAS 管理员会话。' : <>
          {state.phase === 'idle' && '未连接'}
          {state.phase === 'connecting' && '正在连接'}
          {state.phase === 'connected' && '已连接'}
          {state.phase === 'closed' && (state.exitCode == null ? '会话已关闭' : `会话已结束，退出码 ${state.exitCode}`)}
          {state.phase === 'error' && state.message}
        </>}
      </p>
      {notice && <p className="m3-banner m3-banner--warning" role="status">{notice}</p>}
    </section>
  );
};
