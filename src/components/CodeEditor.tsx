import React, { useEffect, useRef } from 'react';
import { Compartment, EditorState, Extension } from '@codemirror/state';
import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { StreamLanguage } from '@codemirror/language';
import { autocompletion } from '@codemirror/autocomplete';
import { kotlin as kotlinMode } from '@codemirror/legacy-modes/mode/clike';
import { shell as shellMode } from '@codemirror/legacy-modes/mode/shell';
import { toml as tomlMode } from '@codemirror/legacy-modes/mode/toml';
import { createOrinCompletionSource } from '../lib/orinCompletions';

export type Language = 'kotlin' | 'shell' | 'toml' | 'plain';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: Language;
  ariaLabel: string;
  placeholder?: string;
  height?: number;
}

const languageCompartment = new Compartment();
const autocompletionCompartment = new Compartment();

function languageExtension(language: Language): Extension {
  switch (language) {
    case 'kotlin':
      return StreamLanguage.define(kotlinMode);
    case 'shell':
      return StreamLanguage.define(shellMode);
    case 'toml':
      return StreamLanguage.define(tomlMode);
    default:
      return [];
  }
}

function autocompletionExtension(language: Language): Extension {
  // Static API-aware completion for the injected orin/context surface in KTS actions.
  return language === 'kotlin'
    ? autocompletion({ override: [createOrinCompletionSource(language)] })
    : [];
}

function editorTheme(height: number): Extension {
  return EditorView.theme({
    '&': {
      height: `${height}px`,
      backgroundColor: 'var(--background)',
      color: 'var(--text-main)',
    },
    '.cm-content': {
      fontFamily: 'var(--font-mono)',
      fontSize: '0.8125rem',
      caretColor: 'var(--primary)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--background-secondary)',
      color: 'var(--text-muted)',
      border: 'none',
      borderRight: '1px solid var(--split)',
    },
    '.cm-activeLine': {
      backgroundColor: 'color-mix(in srgb, var(--primary) 6%, transparent)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'color-mix(in srgb, var(--primary) 8%, transparent)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--primary) 20%, transparent)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--card-surface)',
      border: '1px solid var(--split)',
      fontFamily: 'var(--font-mono)',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: 'var(--primary)',
      color: 'var(--button-primary-text)',
    },
  });
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language,
  ariaLabel,
  placeholder,
  height = 340,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  valueRef.current = value;

  // Mount the editor once; language and external value changes are applied below.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const view = new EditorView({
      state: EditorState.create({
        doc: valueRef.current,
        extensions: [
          basicSetup,
          languageCompartment.of(languageExtension(language)),
          autocompletionCompartment.of(autocompletionExtension(language)),
          cmPlaceholder(placeholder ?? ''),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          editorTheme(height),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
        ],
      }),
      parent: container,
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (e.g. loading a different script) into the editor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(languageExtension(language)),
        autocompletionCompartment.reconfigure(autocompletionExtension(language)),
      ],
    });
  }, [language]);

  return (
    <div
      ref={containerRef}
      aria-label={ariaLabel}
      style={{
        height,
        overflow: 'hidden',
        border: '1px solid var(--split)',
        backgroundColor: 'var(--background)',
      }}
    />
  );
};
