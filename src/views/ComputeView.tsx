import { useEffect, useRef, useState } from 'react';
import { computeRequest, OrinHttpError } from '../api/client';
import type { OrinInstanceProfile } from '../types/orin';
import './compute.css';

type Limits = { cpu: number; memoryMiB: number; timeoutSeconds: number };
type Job = {
  jobId: string;
  requestId: string;
  profile: string;
  status: string;
  node: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  exitCode?: number;
  domains: string[];
  sha: string;
  limits: Limits;
  metrics?: { cpuSeconds: number; memoryBytes: number; peakBytes: number; oomKills: number };
  tests?: { total: number; passed: number; failed: number; skipped: number };
  artifactAvailable: boolean;
  artifactBytes?: number;
  artifactSha256?: string;
  error?: string;
};
type Overview = { jobs: Job[]; sessions: number[] };
type Plan = { ahead: number; node: string; estimatedMs?: number; estimatedWaitMs?: number };
type Page = { text: string; nextSeq: number; hasMore: boolean };
const labels: Record<string, string> = {
  RUNNING: '运行中',
  QUEUED: '排队中',
  SUCCESS: '已完成',
  FAILED: '失败',
  CANCELLED: '已取消',
  CANCELLING: '取消中',
  LOST: '执行中断',
  DENIED: '未获授权',
  PENDING_NETWORK: '等待联网批准',
  TIMED_OUT: '已超时',
};
const ongoing = (s: string) => ['QUEUED', 'PENDING_NETWORK', 'RUNNING', 'CANCELLING'].includes(s);
const title = (p: string) => (p === 'python' ? 'Python' : p === 'shell' ? 'Bash' : 'Lattice 全量测试');
const duration = (ms?: number) =>
  ms == null
    ? '暂无数据'
    : ms < 60000
      ? (ms / 1000).toFixed(1) + ' 秒'
      : Math.floor(ms / 60000) + ' 分 ' + Math.floor((ms % 60000) / 1000) + ' 秒';
const size = (n: number) =>
  n < 1048576
    ? (n / 1024).toFixed(1) + ' KiB'
    : n < 1073741824
      ? (n / 1048576).toFixed(1) + ' MiB'
      : (n / 1073741824).toFixed(2) + ' GiB';
const message = (e: unknown) =>
  e instanceof OrinHttpError && e.status === 404
    ? '当前节点未启用远程计算，请切换到 local-1。'
    : e instanceof Error
      ? e.message
      : '操作失败';
const tonal = 'm3-action-button m3-action-button--tonal';
const primary = 'm3-action-button m3-action-button--primary';
const outline = 'm3-action-button m3-action-button--outlined';
const presets: Record<string, string> = {
  python:
    "from pathlib import Path\n\nvalue = sum(i*i for i in range(1_000_000))\nprint(value)\nPath('output/result.txt').write_text(str(value))",
  shell: 'set -eu\nprintf \'%s\\n\' "$((123 * 456))" | tee output/result.txt',
};

function JobOutput({ job, instance }: { job: Job; instance: OrinInstanceProfile }) {
  const [log, setLog] = useState('');
  const [error, setError] = useState('');
  const cursor = useRef(0);
  const pane = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    async function read() {
      try {
        const page = await computeRequest<Page>(
          instance,
          'logs',
          { jobId: job.jobId, afterSeq: cursor.current, maxBytes: 131072 },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        cursor.current = page.nextSeq;
        setLog((value) => value + page.text);
        setError('');
        if (page.hasMore || ongoing(job.status)) timer = window.setTimeout(read, page.hasMore ? 50 : 1600);
      } catch (e) {
        if (!controller.signal.aborted) setError(message(e));
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [instance.id, job.jobId, job.status]);
  useEffect(() => {
    if (pane.current && follow.current) pane.current.scrollTop = pane.current.scrollHeight;
  }, [log]);
  return (
    <>
      <div className="compute-row">
        <h3>运行日志</h3>
        <button
          className={outline}
          disabled={!log}
          onClick={() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([log], { type: 'text/plain' }));
            a.download = job.jobId + '.log';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}
        >
          保存日志
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <pre
        className="compute-log"
        tabIndex={0}
        ref={pane}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 30;
        }}
      >
        {log || '暂无输出'}
      </pre>
    </>
  );
}

export default function ComputeView({
  instance,
  loggedIn,
}: {
  instance: OrinInstanceProfile;
  loggedIn: boolean;
}) {
  const [overview, setOverview] = useState<Overview>();
  const [active, setActive] = useState('');
  const [fault, setFault] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const [pair, setPair] = useState(sessionStorage.getItem('orin.compute.pair') || '');
  const [profile, setProfile] = useState('python');
  const [scripts, setScripts] = useState(presets);
  const [sha, setSha] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const [hosts, setHosts] = useState('');
  const [limits, setLimits] = useState<Limits>({ cpu: 2, memoryMiB: 2048, timeoutSeconds: 300 });
  const [plan, setPlan] = useState<Plan>();
  const requestId = useRef(crypto.randomUUID());
  const jobs = overview?.jobs || [];
  const job = jobs.find((j) => j.jobId === active);
  const lattice = profile === 'gradle-all-tests';
  const reload = async (signal?: AbortSignal) => {
    const response = await computeRequest<Overview>(instance, '', {}, signal);
    if (!signal?.aborted) {
      setOverview(response);
      setFault('');
    }
  };
  useEffect(() => {
    if (!loggedIn) return;
    const controller = new AbortController();
    let timer = 0;
    async function poll() {
      try {
        await reload(controller.signal);
      } catch (e) {
        if (!controller.signal.aborted) setFault(message(e));
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [instance.id, loggedIn]);
  async function act(fn: () => Promise<void>) {
    setWarning('');
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      setWarning(message(e));
    } finally {
      setBusy(false);
    }
  }
  function clearPair() {
    sessionStorage.removeItem('orin.compute.pair');
    setPair('');
  }
  async function submit() {
    const inputs: Record<string, string> = {};
    if (!lattice) {
      const files = Array.from(fileInput.current?.files || []);
      if (files.reduce((sum, file) => sum + file.size, 0) > 620000 || files.length > 32)
        throw Error('最多 32 个文件，合计不超过 620 KB');
      for (const file of files) {
        if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,119}$/.test(file.name))
          throw Error('文件名请使用英文字母、数字、下划线、点和短横线');
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        inputs[file.name] = btoa(binary);
      }
    }
    const response = await computeRequest<Job>(instance, 'submit', {
      requestId: requestId.current,
      profile,
      limits,
      ...(lattice ? { sha } : { script: scripts[profile], files: inputs }),
      domains: hosts
        .trim()
        .split(/[,\s，]+/)
        .filter(Boolean),
    });
    requestId.current = crypto.randomUUID();
    setOverview((old) => ({
      jobs: [response, ...(old?.jobs || []).filter((j) => j.jobId !== response.jobId)],
      sessions: old?.sessions || [],
    }));
    setActive(response.jobId);
    setHosts('');
    setPlan(undefined);
  }
  if (!loggedIn)
    return (
      <section className="orin-page">
        <h1>远程计算</h1>
        <p>请先使用 QuantumOriginal CAS 登录。</p>
      </section>
    );
  return (
    <section className="orin-page compute">
      <div className="compute-row">
        <h1>远程计算</h1>
        <button
          className={primary}
          onClick={() => {
            setActive('');
            setWarning('');
          }}
        >
          <span className="material-symbols-rounded">add</span>新建任务
        </button>
      </div>
      {fault && (
        <div role="status" className="m3-banner m3-banner--warning">
          {fault}
        </div>
      )}
      {warning && (
        <div role="alert" className="m3-banner m3-banner--error">
          {warning}
        </div>
      )}
      {pair && (
        <div className="compute-pair">
          <div>
            <h2>连接本机 Agent</h2>
            <p>
              请核对终端配对码 <strong>{pair.slice(0, 10).toUpperCase()}</strong>
              。仅在你主动发起登录时授权。会话有效期最长 8 小时。
            </p>
          </div>
          <button className={outline} onClick={clearPair}>
            拒绝
          </button>
          <button
            className={primary}
            disabled={busy || !overview || instance.url !== 'https://local-1.qoriginal.vip'}
            onClick={() =>
              act(async () => {
                await computeRequest(instance, 'pair', { challenge: pair });
                clearPair();
              })
            }
          >
            确认配对
          </button>
        </div>
      )}
      <div className="compute-grid">
        <aside>
          <section className="compute-card">
            <h2>本机 MCP</h2>
            <p>
              {overview?.sessions.length
                ? '已连接 ' + overview.sessions.length + ' 个会话'
                : '在 Mac 终端中运行以下命令并完成 CAS 登录。'}
            </p>
            {overview?.sessions.length ? (
              <>
                <p>最近到期时间 {new Date(Math.min(...overview.sessions)).toLocaleTimeString()}</p>
                <button
                  disabled={busy}
                  className={outline}
                  onClick={() =>
                    act(async () => {
                      await computeRequest(instance, 'revoke');
                    })
                  }
                >
                  撤销所有连接
                </button>
              </>
            ) : (
              <code>~/.local/bin/orin-mcp login</code>
            )}
          </section>
          <section className="compute-card">
            <h2>我的任务</h2>
            {!jobs.length && <p>{overview ? '暂无计算任务' : '正在读取任务'}</p>}
            <div className="compute-history">
              {jobs.map((j) => (
                <button
                  key={j.jobId}
                  aria-current={j.jobId === active}
                  onClick={() => {
                    setActive(j.jobId);
                    setWarning('');
                  }}
                >
                  <span className="compute-row">
                    <b>{title(j.profile)}</b>
                    <span>{labels[j.status]}</span>
                  </span>
                  <small>
                    {new Date(j.createdAt).toLocaleString()} / {j.jobId.slice(0, 8)}
                  </small>
                </button>
              ))}
            </div>
          </section>
        </aside>
        {!job ? (
          <form
            className="compute-card"
            onChange={() => {
              requestId.current = crypto.randomUUID();
              setPlan(undefined);
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void act(submit);
            }}
          >
            <h2>单次计算</h2>
            <label>
              运行环境
              <select
                value={profile}
                onChange={(e) => {
                  const p = e.target.value;
                  setProfile(p);
                  setLimits(
                    p === 'gradle-all-tests'
                      ? { cpu: 8, memoryMiB: 16384, timeoutSeconds: 2400 }
                      : { cpu: 2, memoryMiB: 2048, timeoutSeconds: 300 },
                  );
                }}
              >
                <option value="python">Python 3.12</option>
                <option value="shell">Bash</option>
                <option value="gradle-all-tests">Lattice 全量测试</option>
              </select>
            </label>
            {lattice ? (
              <label>
                控制器已检出的 Git 提交
                <input
                  required
                  value={sha}
                  placeholder="40 位 SHA"
                  pattern="[0-9a-f]{40}"
                  onChange={(e) => setSha(e.target.value.trim())}
                />
              </label>
            ) : (
              <>
                <label>
                  脚本
                  <textarea
                    spellCheck={false}
                    required
                    rows={8}
                    value={scripts[profile]}
                    maxLength={131072}
                    onChange={(e) => setScripts({ ...scripts, [profile]: e.target.value })}
                  />
                </label>
                <label>
                  输入文件
                  <input type="file" multiple ref={fileInput} />
                </label>
                <p>
                  从 <code>input/</code> 读取文件，写入 <code>output/</code> 的结果将打包为 ZIP，最多 32
                  MiB，保留 24 小时。
                </p>
              </>
            )}
            <div className="compute-fields">
              {(
                [
                  ['cpu', 'CPU 核数', 1, 8],
                  ['memoryMiB', '内存 MiB', 256, 16384],
                  ['timeoutSeconds', '超时秒数', 5, 2400],
                ] as const
              ).map(([key, text, min, max]) => (
                <label key={key}>
                  {text}
                  <input
                    type="number"
                    min={min}
                    max={max}
                    required
                    value={limits[key] || ''}
                    onChange={(e) => setLimits({ ...limits, [key]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
            <label>
              HTTPS 域名（可选）
              <input
                value={hosts}
                onChange={(e) => setHosts(e.target.value)}
                placeholder="多个域名用逗号分隔"
              />
            </label>
            <p>默认禁网。填写域名后需在本机弹窗逐次批准，仅开放指定公网地址的 443 端口。</p>
            {plan && (
              <p role="status">
                {plan.node} / 前方 {plan.ahead} 个任务 / 预计等待 {duration(plan.estimatedWaitMs)} / 预计运行{' '}
                {duration(plan.estimatedMs)}
              </p>
            )}
            <div className="compute-actions">
              <button
                type="button"
                className={outline}
                disabled={busy || !overview}
                onClick={() =>
                  act(async () =>
                    setPlan(await computeRequest<Plan>(instance, 'plan', { profile, limits, sha })),
                  )
                }
              >
                估算用时
              </button>
              <button className={primary} disabled={busy || !overview || jobs.some((j) => ongoing(j.status))}>
                {jobs.some((j) => ongoing(j.status)) ? '已有任务在执行' : '提交计算'}
              </button>
            </div>
          </form>
        ) : (
          <article className="compute-card">
            <div className="compute-row">
              <h2>{title(job.profile)}</h2>
              <strong>{labels[job.status]}</strong>
            </div>
            <code>{job.jobId}</code>
            <p>
              {job.node} / {job.limits.cpu} 核 / {job.limits.memoryMiB} MiB / 上限 {job.limits.timeoutSeconds}{' '}
              秒
            </p>
            {job.tests && (
              <p>
                共 {job.tests.total} 个测试，通过 {job.tests.passed}，失败 {job.tests.failed}，跳过{' '}
                {job.tests.skipped}
              </p>
            )}
            {job.sha && <code>{job.sha}</code>}
            {job.domains.length > 0 && <p>申请联网 {job.domains.join('，')}</p>}
            {job.status === 'PENDING_NETWORK' && (
              <p role="status">请在已登录的 Mac 上核对弹窗。未批准的申请将在 5 分钟后失效。</p>
            )}
            <dl className="compute-fields">
              {[
                [
                  '运行时长',
                  job.startedAt ? duration((job.finishedAt || Date.now()) - job.startedAt) : '等待执行',
                ],
                ['CPU 累计', job.metrics ? job.metrics.cpuSeconds.toFixed(2) + ' 核秒' : '—'],
                ['内存峰值', job.metrics ? size(job.metrics.peakBytes) : '—'],
                ['最近内存采样', job.metrics ? size(job.metrics.memoryBytes) : '—'],
                ['内存超限终止', job.metrics?.oomKills ?? '—'],
                ['退出码', job.exitCode ?? '—'],
              ].map(([name, v]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {job.error && <p role="alert">{job.error}</p>}
            <div className="compute-actions">
              {ongoing(job.status) && (
                <button
                  disabled={busy || job.status === 'CANCELLING'}
                  className={outline}
                  onClick={() =>
                    act(async () => {
                      await computeRequest(instance, 'cancel', { jobId: job.jobId });
                    })
                  }
                >
                  取消任务
                </button>
              )}
              {job.artifactAvailable && (
                <button
                  className={tonal}
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      const { url } = await computeRequest<{ url: string }>(instance, 'artifact', {
                        jobId: job.jobId,
                      });
                      if (new URL(url).origin !== new URL(instance.url || location.origin).origin)
                        throw Error('下载地址与实例不一致');
                      const a = document.createElement('a');
                      a.href = url;
                      a.rel = 'noreferrer';
                      a.click();
                    })
                  }
                >
                  下载 ZIP {size(job.artifactBytes || 0)}
                </button>
              )}
            </div>
            {job.artifactAvailable && <code>SHA-256 {job.artifactSha256}</code>}
            <JobOutput key={job.jobId} instance={instance} job={job} />
          </article>
        )}
      </div>
    </section>
  );
}
