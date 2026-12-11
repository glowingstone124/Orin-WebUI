import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { clusterShellClient, isSameInstance, OrinHttpError } from '../api/client';
import { getActiveInstance } from '../api/instances';
import type { ClusterShellSize, OrinInstanceProfile } from '../types/orin';
import '@xterm/xterm/css/xterm.css';

export interface ClusterShellTarget {
  node: string | null;
  name: string;
}

interface ClusterShellDialogProps {
  instance: OrinInstanceProfile;
  uid: number;
  target: ClusterShellTarget;
  targetExists: boolean;
  onClose: () => void;
}

type ShellState =
  | { phase: 'confirm' | 'connecting' | 'connected' }
  | { phase: 'closed'; exitCode: number | null }
  | { phase: 'error'; message: string };

const INPUT_CHUNK_BYTES = 4_096;
const INPUT_QUEUE_BYTES = 32_768;
const IO_TIMEOUT_MS = 15_000;
const OPEN_TIMEOUT_MS = 12_000;
const OUTPUT_INTERVAL_MS = 250;
const encoder = new TextEncoder();

function shellErrorMessage(error: unknown, phase: 'open' | 'connection' = 'connection'): string {
  if (error instanceof OrinHttpError) {
    switch (error.status) {
      case 401:
        return 'CAS 会话已失效，请重新登录。';
      case 403:
        return error.code === 'SHELL_REMOTE_DISABLED'
          ? '目标节点未启用 Shell。'
          : '当前账号无权连接，或目标节点未启用 Shell。';
      case 404:
        return phase === 'open' ? '此实例没有 Shell 接口，或目标节点已移除。' : 'Shell 会话已关闭或过期。';
      case 405:
      case 501:
        return '此实例不支持交互式 Shell。';
      case 409:
      case 429:
        return phase === 'open' ? '目标节点暂时无法接受新会话。' : '终端已关闭或暂时忙碌，未自动重连。';
      case 502:
      case 503:
      case 504:
        return '目标节点暂不可用或无响应。';
    }
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'Shell 请求超时，未自动重连。';
  return phase === 'open' ? '无法建立 Shell 会话。' : 'Shell 连接已中断，未自动重连。';
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = window.setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

function writeOutput(terminal: Terminal, bytes: Uint8Array, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || bytes.length === 0) {
      resolve();
      return;
    }
    const done = () => {
      signal.removeEventListener('abort', done);
      resolve();
    };
    signal.addEventListener('abort', done, { once: true });
    terminal.write(bytes, done);
  });
}

function readTheme() {
  const css = getComputedStyle(document.documentElement);
  return {
    background: css.getPropertyValue('--md-sys-color-surface-container-lowest').trim(),
    foreground: css.getPropertyValue('--md-sys-color-on-surface').trim(),
    cursor: css.getPropertyValue('--md-sys-color-primary').trim(),
    selectionBackground: css.getPropertyValue('--md-sys-color-secondary-container').trim(),
    selectionForeground: css.getPropertyValue('--md-sys-color-on-secondary-container').trim(),
  };
}

function connectShell(
  host: HTMLDivElement,
  instance: OrinInstanceProfile,
  uid: number,
  target: ClusterShellTarget,
  setState: (state: ShellState) => void,
  setNotice: (notice: string) => void,
): () => void {
  const api = clusterShellClient(instance, uid);
  const controller = new AbortController();
  const signal = controller.signal;
  const ioSignal = () => AbortSignal.any([signal, AbortSignal.timeout(IO_TIMEOUT_MS)]);
  const terminal = new Terminal({
    cursorBlink: false,
    disableStdin: true,
    fontFamily: '"JetBrains Mono", monospace',
    fontSize: 13,
    scrollback: 2_000,
    theme: readTheme(),
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  // Interpret terminal text and styling, but never let output set page metadata, add links, or access the clipboard.
  for (const code of [0, 1, 2, 8, 52]) terminal.parser.registerOscHandler(code, () => true);
  terminal.open(host);
  terminal.textarea?.setAttribute('aria-label', `${target.name} Shell 输入`);

  let sessionId: string | null = null;
  let offset = 0;
  let pendingInputs: Uint8Array[] = [];
  let pendingBytes = 0;
  let writing = false;
  let desiredSize: ClusterShellSize | null = null;
  let sentSize: ClusterShellSize | null = null;

  const observer = new ResizeObserver(() => { void syncSize(); });

  function stop() {
    if (!signal.aborted) {
      controller.abort();
      observer.disconnect();
      terminal.options.disableStdin = true;
      pendingInputs = [];
      pendingBytes = 0;
      desiredSize = null;
    }
    if (sessionId) {
      const closingId = sessionId;
      sessionId = null;
      void api.close(closingId, AbortSignal.timeout(5_000)).catch(() => {});
    }
  }

  function fitSize(): ClusterShellSize {
    const proposal = fit.proposeDimensions();
    const cols = Math.max(2, Math.min(240, proposal?.cols ?? 80));
    const rows = Math.max(2, Math.min(120, proposal?.rows ?? 24));
    if (cols !== terminal.cols || rows !== terminal.rows) terminal.resize(cols, rows);
    return { cols, rows };
  }

  function syncSize() {
    if (signal.aborted) return;
    desiredSize = fitSize();
    void flushWrites();
  }

  // The worker serializes writes to the PTY pipe. Input and resize must not race each other.
  async function flushWrites() {
    if (writing || !sessionId || signal.aborted) return;
    writing = true;
    let sendingInput = false;
    try {
      while (sessionId && !signal.aborted) {
        const size = desiredSize;
        desiredSize = null;
        if (size && (sentSize?.cols !== size.cols || sentSize?.rows !== size.rows)) {
          sendingInput = false;
          await api.resize(sessionId, size, ioSignal());
          sentSize = size;
        }
        if (!sessionId || signal.aborted) break;
        if (!pendingBytes) {
          if (desiredSize) continue;
          break;
        }
        sendingInput = true;
        const packet = new Uint8Array(Math.min(INPUT_CHUNK_BYTES, pendingBytes));
        for (let filled = 0; filled < packet.length;) {
          const chunk = pendingInputs[0];
          const count = Math.min(chunk.length, packet.length - filled);
          packet.set(chunk.subarray(0, count), filled);
          if (count === chunk.length) pendingInputs.shift();
          else pendingInputs[0] = chunk.subarray(count);
          filled += count;
        }
        pendingBytes -= packet.length;
        await api.input(sessionId, btoa(String.fromCharCode(...packet)), ioSignal());
      }
    } catch (error: unknown) {
      if (!signal.aborted) {
        setState({ phase: 'error', message: shellErrorMessage(error) });
        if (sendingInput) setNotice('未确认收到的终端输入不会自动重发。');
        stop();
      }
    } finally {
      writing = false;
    }
  }

  function queueInput(bytes: Uint8Array) {
    if (!sessionId || signal.aborted || !bytes.length) return;
    if (pendingBytes + bytes.length > INPUT_QUEUE_BYTES) {
      setNotice('输入过长或积压过多；这次输入未发送。');
      return;
    }
    for (let start = 0; start < bytes.length; start += INPUT_CHUNK_BYTES) {
      pendingInputs.push(bytes.subarray(start, start + INPUT_CHUNK_BYTES));
    }
    pendingBytes += bytes.length;
    void flushWrites();
  }

  terminal.onData((data) => queueInput(encoder.encode(data)));
  terminal.onBinary((data) => queueInput(Uint8Array.from(data, (ch) => ch.charCodeAt(0))));
  observer.observe(host);
  void document.fonts.ready.then(() => { if (!signal.aborted) void syncSize(); });

  async function readOutput(id: string) {
    while (!signal.aborted) {
      const result = await api.output(id, offset, ioSignal());
      if (signal.aborted) return;
      if (typeof result.data !== 'string' || typeof result.closed !== 'boolean' ||
          !Number.isSafeInteger(result.offset) || result.offset < offset) {
        throw new Error('Invalid terminal output');
      }
      const bytes = Uint8Array.from(atob(result.data), (ch) => ch.charCodeAt(0));
      if (result.offset < offset + bytes.length || (!result.dropped && result.offset !== offset + bytes.length)) {
        throw new Error('Invalid terminal offset');
      }
      if (result.dropped) {
        terminal.reset();
        setNotice('较早的输出超过服务端保留范围，已跳过。');
      }
      offset = result.offset;
      await writeOutput(terminal, bytes, signal);
      if (signal.aborted) return;
      if (result.closed) {
        setState({ phase: 'closed', exitCode: Number.isInteger(result.exitCode) ? result.exitCode ?? null : null });
        stop();
        return;
      }
      if (bytes.length === 0) await delay(OUTPUT_INTERVAL_MS, signal);
    }
  }

  void (async () => {
    try {
      const size = fitSize();
      sentSize = size;
      // Do not discard a late open response: it contains the ID needed to close the original session.
      const opened = await api.open({ node: target.node, ...size }, AbortSignal.timeout(OPEN_TIMEOUT_MS));
      if (typeof opened?.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(opened.sessionId)) {
        throw new Error('Invalid session ID');
      }
      sessionId = opened.sessionId;
      if (signal.aborted || !isSameInstance(instance, getActiveInstance())) {
        if (!signal.aborted) setState({ phase: 'closed', exitCode: null });
        stop();
        return;
      }
      terminal.options.disableStdin = false;
      setState({ phase: 'connected' });
      terminal.focus();
      void syncSize();
      await readOutput(opened.sessionId);
    } catch (error: unknown) {
      if (!signal.aborted) {
        setState({ phase: 'error', message: shellErrorMessage(error, sessionId ? 'connection' : 'open') });
        stop();
      }
    }
  })();

  return () => {
    stop();
    terminal.dispose();
  };
}

export const ClusterShellDialog: React.FC<ClusterShellDialogProps> = ({ instance, uid, target, targetExists, onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmed = useRef(false);
  const started = useRef(false);
  const disposeConnection = useRef<(() => void) | null>(null);
  const [state, setState] = useState<ShellState>({ phase: 'confirm' });
  const [notice, setNotice] = useState<string | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  const terminate = useCallback(() => {
    disposeConnection.current?.();
    disposeConnection.current = null;
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const pagehide = () => {
      terminate();
      if (confirmed.current) setState({ phase: 'closed', exitCode: null });
    };
    window.addEventListener('pagehide', pagehide);
    return () => {
      terminate();
      element.close();
      window.removeEventListener('pagehide', pagehide);
    };
  }, [terminate]);

  const bindTerminal = useCallback((host: HTMLDivElement | null) => {
    if (host && confirmed.current && !started.current) {
      started.current = true;
      try {
        disposeConnection.current = connectShell(host, instance, uid, target, setState, setNotice);
      } catch {
        setState({ phase: 'error', message: '无法初始化浏览器终端。' });
      }
    }
  }, [instance, uid, target]);

  function close() {
    terminate();
    dialog.current?.close();
    onClose();
  }

  function open() {
    if (!targetExists || confirmed.current || !isSameInstance(instance, getActiveInstance())) return;
    confirmed.current = true;
    setState({ phase: 'connecting' });
  }

  return (
    <dialog className="orin-cluster-shell" ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="orin-cluster-shell__body">
        <h2 id={titleId}>Shell：{target.name}</h2>
        <p className="orin-cluster-shell__instance">
          Orin 实例 {instance.name} / {instance.url || '本地开发代理'} / {target.node === null ? '当前节点' : '远程节点'}
        </p>
        <p className="orin-cluster-shell__description" id={descriptionId}>
          {state.phase === 'confirm' ? '在此节点启动交互式终端。操作会在目标节点执行，终端历史不持久保存。' :
            '关闭面板会请求结束此会话。断网时由服务端超时清理。'}
        </p>
        {state.phase === 'confirm' && !targetExists && (
          <p className="m3-banner m3-banner--warning" role="alert">目标节点已不在节点列表中，请关闭后重新选择。</p>
        )}
        {state.phase !== 'confirm' && (
          <>
            <div className="orin-cluster-shell__surface">
              <div className="orin-cluster-shell__terminal" ref={bindTerminal} />
            </div>
            <p className={state.phase === 'error' ? 'm3-banner m3-banner--error' : 'orin-cluster-shell__state'}
              role={state.phase === 'error' ? 'alert' : 'status'}>
              {state.phase === 'connecting' && '正在连接'}
              {state.phase === 'connected' && '已连接'}
              {state.phase === 'closed' && (state.exitCode == null ? '会话已关闭' : `会话已结束，退出码 ${state.exitCode}`)}
              {state.phase === 'error' && state.message}
            </p>
          </>
        )}
        {notice && <p className="m3-banner m3-banner--warning" role="status">{notice}</p>}
        <div className="orin-cluster-shell__footer">
          <button type="button" className="m3-action-button m3-action-button--outlined" onClick={close} autoFocus>
            <md-ripple />
            {state.phase === 'confirm' ? '取消' : '关闭会话'}
          </button>
          {state.phase === 'confirm' && (
            <button type="button" className="m3-action-button m3-action-button--primary" disabled={!targetExists} onClick={open}>
              <md-ripple />
              确认连接
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
};
