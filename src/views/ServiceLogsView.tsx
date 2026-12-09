import { useEffect, useRef, useState } from 'react';
import { api, OrinHttpError } from '../api/client';
import { OrinInstanceProfile, ServiceLogPage, ServiceLogQuery, ServiceLogSource } from '../types/orin';
import './service-logs.css';

const LEVELS = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL', 'UNKNOWN'];
const PAGE_SIZE = 100;
const timestamp = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  fractionalSecondDigits: 3, hour12: false,
});

export function ServiceLogsView({ instance }: { instance: OrinInstanceProfile }) {
  const [sources, setSources] = useState<ServiceLogSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    api.getServiceLogSources(instance, signal).then(setSources).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      setError(failure instanceof OrinHttpError && failure.status === 404
        ? '此 Orin 实例未启用服务日志。' : '无法读取日志源。');
    });
    return () => controller.abort();
  }, [instance, attempt]);

  return (
    <div className="orin-page service-logs">
      <h1>服务日志</h1>
      {sources && <LogBrowser instance={instance} sources={sources} />}
      {!sources && !error && <p role="status">正在读取日志源…</p>}
      {error && (
        <div className="m3-banner m3-banner--warning" role="status">
          {error}
          <button className="m3-action-button m3-action-button--outlined" type="button"
            onClick={() => { setError(null); setAttempt(attempt + 1); }}>重试</button>
        </div>
      )}
    </div>
  );
}

function LogBrowser({ instance, sources }: { instance: OrinInstanceProfile; sources: ServiceLogSource[] }) {
  const [query, setQuery] = useState<ServiceLogQuery>({ limit: PAGE_SIZE });
  const [search, setSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const services = [...new Set(sources.filter((source) => !query.node || source.node === query.node)
    .flatMap((source) => source.services))].sort();

  const updateQuery = (update: ServiceLogQuery) => {
    setQuery((current) => ({ ...current, ...update, before: undefined }));
  };

  return (
    <>
      <form className="service-logs__filters" onSubmit={(event) => {
        event.preventDefault();
        updateQuery({ q: search.trim() });
      }}>
        <div className="service-logs__field">
          <label htmlFor="service-logs-node">节点</label>
          <select id="service-logs-node" value={query.node ?? ''}
            onChange={(event) => updateQuery({ node: event.target.value, service: '' })}>
            <option value="">全部节点</option>
            {sources.map((source) => <option key={source.node}>{source.node}</option>)}
          </select>
        </div>
        <div className="service-logs__field">
          <label htmlFor="service-logs-service">服务</label>
          <select id="service-logs-service" value={query.service ?? ''}
            onChange={(event) => updateQuery({ service: event.target.value })}>
            <option value="">全部服务</option>
            {services.map((service) => <option key={service}>{service}</option>)}
          </select>
        </div>
        <div className="service-logs__field">
          <label htmlFor="service-logs-level">级别</label>
          <select id="service-logs-level" value={query.level ?? ''}
            onChange={(event) => updateQuery({ level: event.target.value })}>
            <option value="">全部级别</option>
            {LEVELS.map((level) => <option key={level}>{level}</option>)}
          </select>
        </div>
        <div className="service-logs__field service-logs__keyword">
          <label htmlFor="service-logs-keyword">关键词</label>
          <input id="service-logs-keyword" type="search" value={search} maxLength={200}
            onChange={(event) => setSearch(event.target.value)} />
        </div>
        <button className="m3-action-button m3-action-button--tonal" type="submit">
          <md-ripple />
          <span className="material-symbols-rounded" aria-hidden="true">search</span>
          搜索
        </button>
      </form>
      <div className="service-logs__actions">
        <label><input type="checkbox" checked={follow && query.before === undefined}
          onChange={(event) => {
            setFollow(event.target.checked);
            if (event.target.checked && query.before !== undefined) updateQuery({});
          }} /> 实时更新</label>
        <button className="m3-action-button m3-action-button--outlined" type="button"
          onClick={() => { updateQuery({}); setRefresh(refresh + 1); }}>
          {query.before === undefined ? '刷新' : '回到最新'}
        </button>
      </div>
      <LogResults key={JSON.stringify([query, refresh])} instance={instance} query={query}
        follow={follow && query.before === undefined} onOlder={(before) => setQuery({ ...query, before })} />
    </>
  );
}

function LogResults({ instance, query, follow, onOlder }: {
  instance: OrinInstanceProfile;
  query: ServiceLogQuery;
  follow: boolean;
  onOlder: (before: number) => void;
}) {
  const [page, setPage] = useState<ServiceLogPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cursor = useRef(0);
  const ready = page !== null;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    api.getServiceLogs(instance, query, signal).then((result) => {
      cursor.current = result.cursor;
      setPage(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError('无法读取日志，请刷新重试。');
    });
    return () => controller.abort();
  }, [instance, query]);

  useEffect(() => {
    if (!follow || !ready) return;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      let interval = 2_000;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
        const next = await api.getServiceLogs(instance, { ...query, after: cursor.current }, signal);
        cursor.current = next.cursor;
        if (next.entries.length > 0) {
          setPage((current) => {
            if (!current) return current;
            const entries = [...next.entries].reverse().concat(current.entries);
            return { ...next, entries: entries.slice(0, PAGE_SIZE), hasMore: current.hasMore || entries.length > PAGE_SIZE };
          });
        }
        setError(null);
        if (next.hasMore) interval = 250;
      } catch {
        if (!controller.signal.aborted) setError('实时更新中断，正在重试。');
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(poll, interval);
      }
    };
    timer = window.setTimeout(poll, 2_000);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [instance, query, follow, ready]);

  const oldest = page?.entries.at(-1);
  return (
    <>
      {error && <p className="m3-banner m3-banner--warning" role="status">{error}</p>}
      {!page && !error && <p role="status">正在读取日志…</p>}
      {page?.entries.length === 0 && <p className="service-logs__empty" role="status">没有符合条件的日志。</p>}
      {page && page.entries.length > 0 && (
        <ol className="service-logs__entries" aria-label="日志列表">
          {page.entries.map((entry) => (
            <li key={entry.id}>
              <div className="service-logs__meta">
                <time dateTime={new Date(entry.timestamp).toISOString()}>{timestamp.format(entry.timestamp)}</time>
                <strong>{entry.service}</strong>
                <span>{entry.node}</span>
                <span className="service-logs__level" data-level={entry.level}>{entry.level}</span>
              </div>
              <pre>{entry.message}</pre>
            </li>
          ))}
        </ol>
      )}
      {page?.hasMore && oldest && (
        <button className="m3-action-button m3-action-button--outlined service-logs__older" type="button"
          onClick={() => onOlder(oldest.id)}>查看更早日志</button>
      )}
    </>
  );
}
