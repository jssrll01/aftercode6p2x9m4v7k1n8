import { usePrefs, fontFamilyFor, ensureWebFont } from '../utils/prefs.js';
import { Editor as MonacoEditor } from '@monaco-editor/react';
import { useEffect, useRef, useState } from 'react';
import { useThemeMode } from '../contexts/ThemeContext';
import { SNIPPETS } from '../utils/snippets';

let snippetsReady = false;

const registerSnippets = (monaco) => {
  if (snippetsReady) return;
  snippetsReady = true;
  const languages = [...new Set(SNIPPETS.flatMap((s) => s.languages))];
  languages.forEach((language) => {
    monaco.languages.registerCompletionItemProvider(language, {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return {
          suggestions: SNIPPETS.filter((s) => s.languages.includes(language)).map((s) => ({
            label: s.prefix,
            detail: s.label,
            documentation: s.body.replace(/\$\{\d+:?([^}]*)\}|\$\d+/g, '$1'),
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: s.body,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      },
    });
  });
};

const configure = (monaco) => {
  registerSnippets(monaco);
  const ts = monaco.languages.typescript;
  if (!ts) return;
  const diagnostics = {
    noSemanticValidation: false,
    noSyntaxValidation: false,
    diagnosticCodesToIgnore: [2307, 2792, 7016],
  };
  const compiler = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    jsx: ts.JsxEmit.Preserve,
    allowJs: true,
    allowNonTsExtensions: true,
    esModuleInterop: true,
  };
  [ts.javascriptDefaults, ts.typescriptDefaults].forEach((d) => {
    d.setDiagnosticsOptions(diagnostics);
    d.setCompilerOptions(compiler);
    d.setEagerModelSync(true);
  });
};

const query = '(max-width: 760px)';

const Editor = ({ path, code, onChange, language, onProblems, apis, paneId = 'main' }) => {
  const { mode } = useThemeMode();
  const prefs = usePrefs();
  useEffect(() => {
    ensureWebFont(prefs);
    const refit = () => { try { window.monaco?.editor?.remeasureFonts?.(); } catch { /* ignore */ } };
    const t = setTimeout(refit, 300);
    const fam = fontFamilyFor(prefs).split(',')[0];
    if (document.fonts && document.fonts.load) document.fonts.load('14px ' + fam).then(refit).catch(() => {});
    return () => clearTimeout(t);
  }, [prefs.fontKey, prefs.customFont]);
  const [small, setSmall] = useState(() => window.matchMedia(query).matches);
  const disposers = useRef([]);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setSmall(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => () => {
    disposers.current.forEach((d) => d.dispose());
    disposers.current = [];
    if (apis?.current) delete apis.current[paneId];
  }, [apis, paneId]);

  const onMount = (editor, monaco) => {
    try {
      const ai = editor.getOption(monaco.editor.EditorOption.autoIndent);
      const t = document.createElement('div');
      t.textContent = 'Editor build 7 | autoIndent=' + ai + ' (0 = none)';
      t.style.cssText = 'position:fixed;left:8px;bottom:60px;z-index:99999;background:#4f46e5;color:#fff;padding:6px 10px;border-radius:6px;font:12px sans-serif';
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 5000);
    } catch (e) { /* ignore */ }
    const dom = editor.getDomNode();
    if (dom) {
      const insertRaw = (raw) => {
        const text = raw.replace(/\r\n?/g, '\n');
        editor.pushUndoStop();
        editor.executeEdits(
          'raw-paste',
          editor.getSelections().map((range) => ({ range, text, forceMoveMarkers: true })),
          (inverse) => inverse.map((op) => new monaco.Selection(
            op.range.endLineNumber, op.range.endColumn, op.range.endLineNumber, op.range.endColumn,
          )),
        );
        editor.pushUndoStop();
        editor.revealPosition(editor.getPosition());
      };
      const onPaste = (e) => {
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (typeof text !== 'string') return;
        e.preventDefault();
        e.stopPropagation();
        insertRaw(text);
      };
      const onBeforeInput = (e) => {
        const data = e.data || (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '';
        const pasted = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop';
        const multiline = (e.inputType === 'insertText' || e.inputType === 'insertReplacementText') && /[\r\n]/.test(data);
        if (!data || !(pasted || multiline)) return;
        e.preventDefault();
        e.stopPropagation();
        insertRaw(data);
      };
      dom.addEventListener('paste', onPaste, true);
      dom.addEventListener('beforeinput', onBeforeInput, true);
      disposers.current.push({
        dispose: () => {
          dom.removeEventListener('paste', onPaste, true);
          dom.removeEventListener('beforeinput', onBeforeInput, true);
        },
      });
    }
    if (apis) {
      apis.current[paneId] = { editor, monaco };
      if (!apis.current.last) apis.current.last = paneId;
      disposers.current.push(editor.onDidFocusEditorText(() => { apis.current.last = paneId; }));
    }
    if (onProblems) {
      const report = () => {
        const model = editor.getModel();
        if (!model) return;
        const marks = monaco.editor.getModelMarkers({ resource: model.uri });
        onProblems({
          errors: marks.filter((m) => m.severity === 8).length,
          warnings: marks.filter((m) => m.severity === 4).length,
        });
      };
      disposers.current.push(monaco.editor.onDidChangeMarkers(report), editor.onDidChangeModel(report));
      report();
    }
  };

  return (
    <MonacoEditor
      height="100%"
      path={path}
      language={language}
      value={code}
      keepCurrentModel
      beforeMount={configure}
      onMount={onMount}
      onChange={(value) => onChange(value ?? '', path)}
      theme={mode === 'dark' ? 'vs-dark' : 'light'}
      loading={<span className="muted">Loading editor...</span>}
      options={{
        fontSize: prefs.fontSize || (small ? 13 : 14),
        fontFamily: fontFamilyFor(prefs),
        fontLigatures: prefs.ligatures,
        minimap: { enabled: !small },
        folding: true,
        foldingHighlight: true,
        showFoldingControls: 'always',
        lineNumbersMinChars: small ? 3 : 5,
        lineDecorationsWidth: small ? 4 : 10,
        wordWrap: 'on',
        automaticLayout: true,
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        fixedOverflowWidgets: true,
        padding: { top: 12, bottom: 12 },
        renderValidationDecorations: 'on',
        quickSuggestions: { other: true, comments: false, strings: true },
        suggestOnTriggerCharacters: true,
        acceptSuggestionOnEnter: 'smart',
        tabCompletion: 'on',
        wordBasedSuggestions: 'allDocuments',
        snippetSuggestions: 'inline',
        parameterHints: { enabled: true },
        suggest: { showWords: true, preview: true },
        autoIndent: 'none',
        editContext: false,
        detectIndentation: false,
        tabSize: 2,
        insertSpaces: true,
        formatOnPaste: false,
        autoIndentOnPaste: false,
        autoIndentOnPasteWithinString: false,
        formatOnType: false,
        matchBrackets: 'always',
        autoClosingBrackets: 'always',
        autoClosingQuotes: 'always',
        autoClosingOvertype: 'always',
        autoSurround: 'languageDefined',
        linkedEditing: true,
        occurrencesHighlight: 'singleFile',
        selectionHighlight: true,
        bracketPairColorization: { enabled: true, independentColorPoolPerBracketType: true },
        guides: { bracketPairs: true, indentation: true },
        find: { addExtraSpaceOnTop: false, seedSearchStringFromSelection: 'selection' },
      }}
    />
  );
};

export default Editor;
