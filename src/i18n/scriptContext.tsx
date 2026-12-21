import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AppScript = 'latn' | 'cyrl';

const STORAGE_KEY = 'bito_script';

const MULTI_MAP: Array<[RegExp, string]> = [
  [/O['‘’`ʻʼ]/g, 'Ў'],
  [/o['‘’`ʻʼ]/g, 'ў'],
  [/G['‘’`ʻʼ]/g, 'Ғ'],
  [/g['‘’`ʻʼ]/g, 'ғ'],
  [/SH/g, 'Ш'],
  [/Sh/g, 'Ш'],
  [/sh/g, 'ш'],
  [/CH/g, 'Ч'],
  [/Ch/g, 'Ч'],
  [/ch/g, 'ч'],
  [/YA/g, 'Я'],
  [/Ya/g, 'Я'],
  [/ya/g, 'я'],
  [/YO/g, 'Ё'],
  [/Yo/g, 'Ё'],
  [/yo/g, 'ё'],
  [/YU/g, 'Ю'],
  [/Yu/g, 'Ю'],
  [/yu/g, 'ю'],
  [/YE/g, 'Е'],
  [/Ye/g, 'Е'],
  [/ye/g, 'е'],
];

const SINGLE_MAP: Record<string, string> = {
  A: 'А', a: 'а',
  B: 'Б', b: 'б',
  D: 'Д', d: 'д',
  E: 'Е', e: 'е',
  F: 'Ф', f: 'ф',
  G: 'Г', g: 'г',
  H: 'Ҳ', h: 'ҳ',
  I: 'И', i: 'и',
  J: 'Ж', j: 'ж',
  K: 'К', k: 'к',
  L: 'Л', l: 'л',
  M: 'М', m: 'м',
  N: 'Н', n: 'н',
  O: 'О', o: 'о',
  P: 'П', p: 'п',
  Q: 'Қ', q: 'қ',
  R: 'Р', r: 'р',
  S: 'С', s: 'с',
  T: 'Т', t: 'т',
  U: 'У', u: 'у',
  V: 'В', v: 'в',
  X: 'Х', x: 'х',
  Y: 'Й', y: 'й',
  Z: 'З', z: 'з',
};

const KEEP_EXACT_TOKENS = new Set([
  'BITO', 'POS', 'CRM', 'HR', 'API', 'ERP', 'PDF', 'CSV', 'JSON', 'QR', 'SMS',
  'PIN', 'USD', 'UZS', 'QQS', 'OFD', 'PWA', 'ID', 'SQL', 'URL', 'HTTP', 'HTTPS',
  'Click', 'Payme', 'Uzum', 'Uzcard', 'Humo', 'Google', 'Telegram', 'Excel',
  'Webhook', 'Admin', 'Android', 'iOS', 'Safari', 'Chrome', 'GitHub', 'Vercel',
]);

function transliterateWord(word: string): string {
  if (!word) return word;
  if (KEEP_EXACT_TOKENS.has(word)) return word;
  if (word.includes('@') || word.includes('http://') || word.includes('https://')) return word;
  if (!/[a-zA-Z]/.test(word)) return word;

  let out = word;
  // Convert word-initial E/e to Э/э
  out = out.replace(/^E(?=[a-zA-Z'‘’`ʻʼ])/, 'Э').replace(/^e(?=[a-zA-Z'‘’`ʻʼ])/, 'э');
  for (const [re, rep] of MULTI_MAP) {
    out = out.replace(re, rep);
  }
  // Remaining apostrophes between letters become ъ
  out = out.replace(/['‘’`ʻʼ](?=[a-zA-Zа-яА-ЯўқғҳЎҚҒҲ])/g, 'ъ');
  out = out.replace(/['‘’`ʻʼ]$/g, '');

  let res = '';
  for (const ch of out) {
    res += SINGLE_MAP[ch] ?? ch;
  }
  return res;
}

export function latinToCyrillic(input: string): string {
  if (!input || !/[a-zA-Z]/.test(input)) return input;
  // Preserve emails, URLs, and code-like identifiers
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(input) || /https?:\/\//.test(input)) {
    return input;
  }
  return input.replace(/[A-Za-z'‘’`ʻʼ]+/g, (m) => transliterateWord(m));
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'CODE',
  'PRE',
  'SVG',
  'PATH',
]);

function shouldSkipNode(node: Node): boolean {
  let el: Element | null = node.parentElement;
  while (el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.getAttribute('data-no-translit') === 'true') return true;
    if ((el as HTMLElement).isContentEditable) return true;
    el = el.parentElement;
  }
  return false;
}

interface ScriptContextValue {
  script: AppScript;
  setScript: (s: AppScript) => void;
  toggleScript: () => void;
  tr: (text: string) => string;
}

const ScriptContext = createContext<ScriptContextValue>({
  script: 'latn',
  setScript: () => {},
  toggleScript: () => {},
  tr: (t) => t,
});

export const ScriptProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [script, setScriptState] = useState<AppScript>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'cyrl' ? 'cyrl' : 'latn';
    } catch {
      return 'latn';
    }
  });

  const setScript = useCallback((next: AppScript) => {
    setScriptState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleScript = useCallback(() => {
    setScript(script === 'latn' ? 'cyrl' : 'latn');
  }, [script, setScript]);

  const tr = useCallback(
    (text: string) => (script === 'cyrl' ? latinToCyrillic(text) : text),
    [script]
  );

  useEffect(() => {
    document.documentElement.lang = script === 'cyrl' ? 'uz-Cyrl' : 'uz';
    const originals = new WeakMap<Text, string>();
    const lastApplied = new WeakMap<Text, string>();

    const applyToTextNode = (textNode: Text) => {
      if (shouldSkipNode(textNode)) return;
      const current = textNode.nodeValue ?? '';
      if (!current.trim()) return;

      if (script === 'cyrl') {
        const prevApplied = lastApplied.get(textNode);
        if (prevApplied === current) return;
        const orig = originals.get(textNode) !== undefined && prevApplied === current
          ? (originals.get(textNode) as string)
          : current;
        originals.set(textNode, orig);
        const converted = latinToCyrillic(orig);
        if (converted !== current) {
          lastApplied.set(textNode, converted);
          textNode.nodeValue = converted;
        }
      } else {
        const orig = originals.get(textNode);
        if (orig !== undefined && orig !== current) {
          textNode.nodeValue = orig;
        }
      }
    };

    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        applyToTextNode(root as Text);
        return;
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n = walker.nextNode();
      while (n) {
        applyToTextNode(n as Text);
        n = walker.nextNode();
      }
    };

    if (script === 'cyrl') {
      walk(document.body);
      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
            applyToTextNode(m.target as Text);
          } else if (m.type === 'childList') {
            m.addedNodes.forEach((node) => walk(node));
          }
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      return () => {
        observer.disconnect();
        // Restore original Latin strings cleanly when switching back
        const restoreWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let n = restoreWalker.nextNode();
        while (n) {
          const tn = n as Text;
          const orig = originals.get(tn);
          if (orig !== undefined && tn.nodeValue !== orig) {
            tn.nodeValue = orig;
          }
          n = restoreWalker.nextNode();
        }
      };
    }

    return undefined;
  }, [script]);

  return (
    <ScriptContext.Provider value={{ script, setScript, toggleScript, tr }}>
      {children}
    </ScriptContext.Provider>
  );
};

export function useScript(): ScriptContextValue {
  return useContext(ScriptContext);
}
