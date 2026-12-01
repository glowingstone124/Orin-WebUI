import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  parseAnsiLogs,
  findSearchMatches,
  highlightLineSpans,
  stripAnsi,
  ParsedLogLine,
  SearchMatch,
} from '../lib/ansi';

export interface LogViewerProps {
  logs: string;
  loading?: boolean;
  onRefresh?: () => void;
  title?: string;
  onClear?: () => void;
}

export const LogViewer: React.FC<LogViewerProps> = ({
  logs,
  loading = false,
  onRefresh,
  title = 'TERMINAL OUTPUT',
  onClear,
}) => {
  // View states
  const [autoScroll, setAutoScroll] = useState(true);
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [wordWrap, setWordWrap] = useState(true);
  const [copied, setCopied] = useState(false);

  // Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [filterOnlyMatches, setFilterOnlyMatches] = useState(false);

  // Clear buffer state
  const [isCleared, setIsCleared] = useState(false);
  const [clearedSnapshot, setClearedSnapshot] = useState<string | null>(null);

  const terminalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Reset cleared state if new logs arrive
  useEffect(() => {
    if (isCleared && clearedSnapshot !== null && logs !== clearedSnapshot) {
      setIsCleared(false);
      setClearedSnapshot(null);
    }
  }, [logs, isCleared, clearedSnapshot]);

  // Parse logs into ANSI structured lines (memoized)
  const effectiveLogs = isCleared ? '' : logs || '';
  const parsedLines: ParsedLogLine[] = useMemo(() => {
    return parseAnsiLogs(effectiveLogs);
  }, [effectiveLogs]);

  // Find all search matches
  const searchMatches: SearchMatch[] = useMemo(() => {
    return findSearchMatches(parsedLines, searchQuery);
  }, [parsedLines, searchQuery]);

  const totalMatches = searchMatches.length;

  // Group search matches by line index for O(1) line lookup
  const matchesByLine = useMemo(() => {
    const map = new Map<number, SearchMatch[]>();
    for (const m of searchMatches) {
      let list = map.get(m.lineIndex);
      if (!list) {
        list = [];
        map.set(m.lineIndex, list);
      }
      list.push(m);
    }
    return map;
  }, [searchMatches]);

  // Reset active match index on query change
  useEffect(() => {
    setCurrentMatchIndex(0);
  }, [searchQuery]);

  // Auto-scroll to bottom if autoScroll is enabled and not searching
  useEffect(() => {
    if (autoScroll && !searchQuery.trim() && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [effectiveLogs, autoScroll, searchQuery]);

  // Jump to active search match
  useEffect(() => {
    if (totalMatches > 0 && currentMatchIndex >= 0) {
      const activeEl = document.getElementById('active-log-match');
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      }
    }
  }, [currentMatchIndex, totalMatches]);

  const handleNextMatch = () => {
    if (totalMatches === 0) return;
    setCurrentMatchIndex((prev) => (prev + 1) % totalMatches);
  };

  const handlePrevMatch = () => {
    if (totalMatches === 0) return;
    setCurrentMatchIndex((prev) => (prev - 1 + totalMatches) % totalMatches);
  };

  const handleCopy = () => {
    const clean = stripAnsi(effectiveLogs);
    navigator.clipboard.writeText(clean);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleClear = () => {
    setIsCleared(true);
    setClearedSnapshot(logs);
    if (onClear) {
      onClear();
    }
  };

  const handleRestore = () => {
    setIsCleared(false);
    setClearedSnapshot(null);
  };

  const handleDownload = () => {
    const clean = stripAnsi(effectiveLogs);
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const timeStr = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTitle = (title || 'log')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/--+/g, '-');
    a.download = `${safeTitle}-${timeStr}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Filtered lines if "ONLY MATCHES" mode is active
  const displayedLines = useMemo(() => {
    if (!filterOnlyMatches || !searchQuery.trim()) {
      return parsedLines;
    }
    return parsedLines.filter((l) => matchesByLine.has(l.lineNumber - 1));
  }, [parsedLines, filterOnlyMatches, searchQuery, matchesByLine]);

  // Compute dynamic gutter width based on line count
  const gutterWidth = Math.max(32, String(parsedLines.length).length * 8 + 14);

  // Common button styling helper adhering strictly to tokens.css
  const getButtonStyle = (active: boolean = false, disabled: boolean = false): React.CSSProperties => ({
    padding: '3px 8px',
    fontSize: '0.75rem',
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    backgroundColor: active
      ? 'color-mix(in srgb, var(--primary) 20%, transparent)'
      : 'transparent',
    color: disabled
      ? 'var(--text-muted)'
      : active
      ? 'var(--primary-light)'
      : 'var(--code-text)',
    border: `1px solid ${
      active ? 'var(--primary-light)' : 'var(--split)'
    }`,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    lineHeight: 1.2,
    textTransform: 'uppercase',
    userSelect: 'none',
  });

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: 'var(--code-bg)',
        border: '1px solid var(--split)',
        color: 'var(--code-text)',
        fontFamily: 'var(--font-mono)',
        boxSizing: 'border-box',
      }}
    >
      {/* Primary Header Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '8px 12px',
          backgroundColor: 'color-mix(in srgb, var(--code-bg) 85%, black)',
          borderBottom: '1px solid var(--split)',
          fontSize: '0.75rem',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Title & Line Stats */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <span
            style={{
              fontWeight: 700,
              color: 'var(--primary-light)',
              letterSpacing: '0.05em',
            }}
          >
            {title}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            ({displayedLines.length}
            {displayedLines.length !== parsedLines.length ? `/${parsedLines.length}` : ''} LINES)
          </span>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!effectiveLogs}
            style={getButtonStyle(copied, !effectiveLogs)}
            title="Copy clean logs to clipboard"
          >
            {copied ? 'COPIED' : 'COPY'}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!effectiveLogs}
            style={getButtonStyle(false, !effectiveLogs)}
            title="Download log as .txt"
          >
            DOWNLOAD
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={!effectiveLogs && !isCleared}
            style={getButtonStyle(false, !effectiveLogs && !isCleared)}
            title="Clear terminal log buffer"
          >
            CLEAR
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              style={{
                ...getButtonStyle(false, loading),
                color: 'var(--primary-light)',
                borderColor: 'var(--primary-light)',
              }}
              title="Refresh logs from server"
            >
              {loading ? 'REFRESHING...' : 'REFRESH'}
            </button>
          )}
        </div>
      </div>

      {/* Secondary Toolbar: Search & View Options */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 12px',
          backgroundColor: 'color-mix(in srgb, var(--code-bg) 95%, black)',
          borderBottom: '1px solid var(--split)',
          fontSize: '0.75rem',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Search Input & Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 auto', minWidth: '240px' }}>
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search logs... (Enter: Next, Shift+Enter: Prev)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                  handlePrevMatch();
                } else {
                  handleNextMatch();
                }
              } else if (e.key === 'Escape') {
                setSearchQuery('');
              }
            }}
            style={{
              padding: '3px 8px',
              fontSize: '0.75rem',
              fontFamily: 'var(--font-mono)',
              backgroundColor: 'var(--code-bg)',
              color: 'var(--code-text)',
              border: `1px solid ${searchQuery.trim() ? 'var(--primary)' : 'var(--split)'}`,
              width: '240px',
              maxWidth: '100%',
              outline: 'none',
            }}
          />

          {/* Match Counter Badge */}
          {searchQuery.trim() !== '' && (
            <span
              style={{
                padding: '2px 6px',
                fontSize: '0.75rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                backgroundColor: totalMatches > 0
                  ? 'color-mix(in srgb, var(--warning) 20%, transparent)'
                  : 'color-mix(in srgb, var(--error) 20%, transparent)',
                color: totalMatches > 0 ? 'var(--warning)' : 'var(--error)',
                border: `1px solid ${totalMatches > 0 ? 'var(--warning)' : 'var(--error)'}`,
                whiteSpace: 'nowrap',
              }}
            >
              {totalMatches > 0 ? `${currentMatchIndex + 1}/${totalMatches}` : '0/0 MATCHES'}
            </span>
          )}

          {/* Jump Navigation Buttons */}
          <button
            type="button"
            onClick={handlePrevMatch}
            disabled={totalMatches === 0}
            style={getButtonStyle(false, totalMatches === 0)}
            title="Previous match (Shift+Enter)"
          >
            PREV
          </button>

          <button
            type="button"
            onClick={handleNextMatch}
            disabled={totalMatches === 0}
            style={getButtonStyle(false, totalMatches === 0)}
            title="Next match (Enter)"
          >
            NEXT
          </button>

          {/* Filter Mode Toggle */}
          {searchQuery.trim() !== '' && (
            <button
              type="button"
              onClick={() => setFilterOnlyMatches(!filterOnlyMatches)}
              style={getButtonStyle(filterOnlyMatches)}
              title="Show only lines with matches"
            >
              ONLY MATCHES
            </button>
          )}

          {/* Clear Search */}
          {searchQuery.trim() !== '' && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                ...getButtonStyle(false),
                color: 'var(--text-muted)',
              }}
              title="Clear search"
            >
              RESET
            </button>
          )}
        </div>

        {/* View Layout Toggles */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setShowLineNumbers(!showLineNumbers)}
            style={getButtonStyle(showLineNumbers)}
            title="Toggle line numbers gutter"
          >
            # LINES
          </button>

          <button
            type="button"
            onClick={() => setWordWrap(!wordWrap)}
            style={getButtonStyle(wordWrap)}
            title="Toggle word wrapping"
          >
            WRAP
          </button>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
              userSelect: 'none',
              fontSize: '0.75rem',
              color: autoScroll ? 'var(--primary-light)' : 'var(--text-muted)',
              fontWeight: 600,
              padding: '3px 6px',
              border: `1px solid ${autoScroll ? 'var(--primary-light)' : 'var(--split)'}`,
              backgroundColor: autoScroll
                ? 'color-mix(in srgb, var(--primary) 20%, transparent)'
                : 'transparent',
            }}
            title="Automatically scroll to latest logs"
          >
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              style={{ margin: 0, cursor: 'pointer', accentColor: 'var(--primary)' }}
            />
            <span>AUTO-SCROLL</span>
          </label>
        </div>
      </div>

      {/* Main Terminal Output Area */}
      <div
        ref={terminalRef}
        style={{
          flex: 1,
          padding: '10px 14px',
          overflowY: 'auto',
          overflowX: wordWrap ? 'hidden' : 'auto',
          fontSize: '0.8125rem',
          lineHeight: '1.6',
          boxSizing: 'border-box',
        }}
      >
        {isCleared ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            <div style={{ marginBottom: '8px', fontWeight: 600, letterSpacing: '0.05em' }}>
              TERMINAL BUFFER CLEARED
            </div>
            <button
              type="button"
              onClick={handleRestore}
              style={{
                ...getButtonStyle(false),
                color: 'var(--primary-light)',
                borderColor: 'var(--primary-light)',
              }}
            >
              RESTORE BUFFER
            </button>
          </div>
        ) : displayedLines.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: '12px 0' }}>
            {searchQuery.trim()
              ? 'No lines match current search query.'
              : 'No logs captured yet.'}
          </div>
        ) : (
          displayedLines.map((line) => {
            const lineIndex = line.lineNumber - 1;
            const lineMatches = matchesByLine.get(lineIndex) || [];
            const activeMatchGlobalIndex =
              totalMatches > 0 ? searchMatches[currentMatchIndex]?.globalIndex : -1;

            const renderSpans = highlightLineSpans(
              line.spans,
              lineMatches,
              activeMatchGlobalIndex ?? -1
            );

            return (
              <div
                key={line.lineNumber}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  minHeight: '1.6em',
                }}
              >
                {/* Gutter Line Number */}
                {showLineNumbers && (
                  <span
                    style={{
                      color: 'var(--text-muted)',
                      userSelect: 'none',
                      width: `${gutterWidth}px`,
                      minWidth: `${gutterWidth}px`,
                      textAlign: 'right',
                      flexShrink: 0,
                      paddingRight: '12px',
                      borderRight: '1px solid var(--split)',
                      marginRight: '12px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.75rem',
                      lineHeight: '1.75',
                    }}
                  >
                    {line.lineNumber}
                  </span>
                )}

                {/* Line Content */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
                    wordBreak: wordWrap ? 'break-word' : 'normal',
                  }}
                >
                  {renderSpans.map((span, sIdx) => {
                    if (span.isMatch) {
                      if (span.isActiveMatch) {
                        return (
                          <mark
                            key={sIdx}
                            id="active-log-match"
                            style={{
                              backgroundColor: 'var(--warning)',
                              color: '#000000',
                              fontWeight: 700,
                              outline: '1px solid #ffffff',
                              padding: '0 1px',
                            }}
                          >
                            {span.text}
                          </mark>
                        );
                      }

                      return (
                        <mark
                          key={sIdx}
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--warning) 45%, transparent)',
                            color: span.color || 'var(--code-text)',
                            borderBottom: '1px solid var(--warning)',
                            padding: '0 1px',
                          }}
                        >
                          {span.text}
                        </mark>
                      );
                    }

                    return (
                      <span
                        key={sIdx}
                        style={{
                          color: span.color || 'inherit',
                          backgroundColor: span.backgroundColor || 'transparent',
                          fontWeight: span.bold ? 700 : 'inherit',
                          opacity: span.dim ? 0.65 : 1,
                          fontStyle: span.italic ? 'italic' : 'normal',
                          textDecoration: span.underline ? 'underline' : 'none',
                        }}
                      >
                        {span.text}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
