import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { clusterShellClient, isSameInstance, OrinHttpError } from '../api/client';
import { getActiveInstance } from '../api/instances';
import type { ClusterShellOutput, ClusterShellSize, OrinInstanceProfile } from '../types/orin';
import '@xterm/xterm/css/xterm.css';

interface ClusterShellTarget {
  node: string | null;
  name: string;
}

export type ShellState =
  | { phase: 'idle' | 'connecting' | 'connected' }
  | { phase: 'closed'; exitCode: number | null }
  | { phase: 'error'; message: string };

const INPUT_CHUNK_BYTES = 4_096;
const INPUT_QUEUE_BYTES = 32_768;
const INPUT_STREAM_CONNECT_MS = 4_000;
const IO_TIMEOUT_MS = 15_000;
const OPEN_TIMEOUT_MS = 12_000;
const STREAM_IDLE_TIMEOUT_MS = 25_000;
const MAX_EVENT_CHARS = 24_576;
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

export function connectShell(
  host: HTMLDivElement,
  instance: OrinInstanceProfile,
  uid: number,
  target: ClusterShellTarget,
  setState: (state: ShellState) => void,
  setNotice: (notice: string) => void,
  setHasSelection: (hasSelection: boolean) => void,
) {
  const api = clusterShellClient(instance, uid);
  const controller = new AbortController();
  const signal = controller.signal;
  const ioSignal = () => AbortSignal.any([signal, AbortSignal.timeout(IO_TIMEOUT_MS)]);
  const terminal = new Terminal({
    cursorBlink: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    disableStdin: true,
    fontFamily: '"JetBrains Mono", monospace',
    fontSize: 13,
    minimumContrastRatio: 4.5,
    scrollback: 5_000,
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
  let inputSocket: WebSocket | null = null;
  let inputReady = false;
  let inputTimeout = 0;
  let inFlight: number[] = [];
  let inFlightBytes = 0;
  let desiredSize: ClusterShellSize | null = null;
  let sentSize: ClusterShellSize | null = null;

  const observer = new ResizeObserver(syncSize);
  const themeObserver = new MutationObserver(() => { terminal.options.theme = readTheme(); });

  function stop() {
    if (!signal.aborted) {
      controller.abort();
      window.clearTimeout(inputTimeout);
      inputSocket?.close();
      inputSocket = null;
      inFlight = [];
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

  function takeInput(capacity = INPUT_CHUNK_BYTES): Uint8Array {
    const packet = new Uint8Array(Math.min(capacity, pendingBytes));
    for (let filled = 0; filled < packet.length;) {
      const chunk = pendingInputs[0];
      const count = Math.min(chunk.length, packet.length - filled);
      packet.set(chunk.subarray(0, count), filled);
      if (count === chunk.length) pendingInputs.shift();
      else pendingInputs[0] = chunk.subarray(count);
      filled += count;
    }
    pendingBytes -= packet.length;
    return packet;
  }

  function inputStreamFailed() {
    if (signal.aborted) return;
    setState({ phase: 'error', message: shellErrorMessage(new Error('Terminal input stream disconnected')) });
    if (inFlightBytes || pendingBytes) setNotice('未确认收到的终端输入不会自动重发。');
    stop();
  }

  function armInputTimeout() {
    window.clearTimeout(inputTimeout);
    if (inFlight.length) inputTimeout = window.setTimeout(inputStreamFailed, IO_TIMEOUT_MS);
  }

  function connectInputStream(id: string, ticket: string): Promise<void> {
    return new Promise((resolve) => {
      let socket: WebSocket;
      try {
        socket = api.inputStream(id, ticket);
      } catch {
        resolve();
        return;
      }
      inputSocket = socket;
      const finish = () => {
        window.clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        if (!inputReady) {
          inputSocket = null;
          socket.close();
        }
        resolve();
      };
      const timer = window.setTimeout(finish, INPUT_STREAM_CONNECT_MS);
      signal.addEventListener('abort', finish, { once: true });
      socket.onclose = () => {
        if (inputReady) inputStreamFailed();
        else finish();
      };
      socket.onmessage = ({ data }) => {
        if (signal.aborted || socket !== inputSocket) return;
        if (!inputReady) {
          if (data !== 'ready') return finish();
          inputReady = true;
          finish();
          return;
        }
        if (!(data instanceof ArrayBuffer) || data.byteLength !== 4 ||
            new DataView(data).getUint32(0) !== inFlight[0]) {
          inputStreamFailed();
          return;
        }
        inFlightBytes -= inFlight.shift()!;
        armInputTimeout();
        void flushWrites();
      };
    });
  }

  function flushSocket(socket: WebSocket) {
    try {
      if (!isSameInstance(instance, getActiveInstance()) || socket.readyState !== WebSocket.OPEN) {
        throw new Error('Terminal input stream is no longer available');
      }
      const sendFrame = (frame: Uint8Array) => {
        inFlight.push(frame.length);
        inFlightBytes += frame.length;
        if (inFlight.length === 1) armInputTimeout();
        socket.send(frame);
      };
      if (desiredSize && INPUT_QUEUE_BYTES - inFlightBytes >= 5) {
        const size = desiredSize;
        desiredSize = null;
        if (sentSize?.cols !== size.cols || sentSize?.rows !== size.rows) {
          const frame = new Uint8Array(5);
          const view = new DataView(frame.buffer);
          frame[0] = 1;
          view.setUint16(1, size.rows);
          view.setUint16(3, size.cols);
          sendFrame(frame);
          sentSize = size;
        }
      }
      while (!desiredSize && pendingBytes && inFlightBytes < INPUT_QUEUE_BYTES - 1) {
        const packet = takeInput(Math.min(INPUT_CHUNK_BYTES, INPUT_QUEUE_BYTES - inFlightBytes - 1));
        const frame = new Uint8Array(packet.length + 1);
        frame.set(packet, 1);
        sendFrame(frame);
      }
    } catch {
      inputStreamFailed();
    }
  }

  // The worker serializes writes to the PTY pipe. Input and resize must not race each other.
  async function flushWrites() {
    if (writing || !sessionId || signal.aborted) return;
    if (inputSocket) {
      if (inputReady) flushSocket(inputSocket);
      return;
    }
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
        const packet = takeInput();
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
    if (pendingBytes + inFlightBytes + bytes.length > INPUT_QUEUE_BYTES) {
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
  terminal.onSelectionChange(() => setHasSelection(terminal.hasSelection()));
  observer.observe(host);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] });
  void document.fonts.ready.then(() => { if (!signal.aborted) void syncSize(); });

  async function writeEvent(event: string): Promise<void> {
    const result = JSON.parse(event) as ClusterShellOutput;
    if (!result || typeof result.data !== 'string' || typeof result.closed !== 'boolean' ||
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
    if (result.closed && !signal.aborted) {
      setState({ phase: 'closed', exitCode: Number.isInteger(result.exitCode) ? result.exitCode ?? null : null });
      stop();
    }
  }

  async function readEvents(id: string, inputSetup: Promise<void>): Promise<'renew' | 'closed'> {
    const stream = new AbortController();
    const streamSignal = AbortSignal.any([signal, stream.signal]);
    let timer = 0;
    const armTimeout = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => stream.abort(new DOMException('Shell event stream timed out', 'TimeoutError')),
        STREAM_IDLE_TIMEOUT_MS);
    };
    try {
      armTimeout();
      const response = await api.events(id, offset, streamSignal);
      if (response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'text/event-stream' ||
          !response.body) throw new Error('Invalid terminal stream');
      if (terminal.options.disableStdin) {
        await inputSetup;
        signal.throwIfAborted();
        terminal.options.disableStdin = false;
        setState({ phase: 'connected' });
        terminal.focus();
        syncSize();
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      try {
        while (!signal.aborted) {
          armTimeout();
          const { value, done } = await reader.read();
          window.clearTimeout(timer);
          if (done) throw new Error('Terminal stream ended unexpectedly');
          pending += value;
          let end = pending.indexOf('\n\n');
          while (end >= 0 && !signal.aborted) {
            if (end > MAX_EVENT_CHARS) throw new Error('Invalid terminal event size');
            const event = pending.slice(0, end);
            pending = pending.slice(end + 2);
            if (event.startsWith('event: renew\n')) return 'renew';
            if (event.startsWith('event: expired\n')) {
              setState({ phase: 'closed', exitCode: null });
              stop();
            } else if (event.startsWith('data: ')) {
              await writeEvent(event.slice(6));
            }
            end = pending.indexOf('\n\n');
          }
          if (pending.length > MAX_EVENT_CHARS) throw new Error('Invalid terminal event size');
        }
        return 'closed';
      } finally {
        reader.releaseLock();
      }
    } catch (error: unknown) {
      if (stream.signal.aborted) throw stream.signal.reason;
      throw error;
    } finally {
      window.clearTimeout(timer);
      stream.abort();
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
      const inputSetup = typeof opened.inputTicket === 'string' && /^[0-9a-f-]{36}$/.test(opened.inputTicket)
        ? connectInputStream(opened.sessionId, opened.inputTicket) : Promise.resolve();
      while (!signal.aborted && await readEvents(opened.sessionId, inputSetup) === 'renew') {
        // Renew the stream at the last rendered byte, with a fresh CAS check.
      }
    } catch (error: unknown) {
      if (!signal.aborted) {
        setState({ phase: 'error', message: shellErrorMessage(error, sessionId ? 'connection' : 'open') });
        stop();
      }
    }
  })();

  return {
    disconnect: stop,
    getSelection: () => terminal.getSelection(),
    paste(text: string) {
      if (!sessionId || signal.aborted) return;
      terminal.focus();
      terminal.paste(text);
    },
    dispose() {
      stop();
      themeObserver.disconnect();
      terminal.dispose();
    },
  };
}
