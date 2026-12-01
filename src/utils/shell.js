export const findNode = (tree, path) => {
  if (!tree) return null;
  let node = tree;
  for (const name of path.split('/').filter(Boolean)) {
    node = (node.children || []).find((c) => c.name === name);
    if (!node) return null;
  }
  return node;
};

const join = (base, name) => (base ? `${base}/${name}` : name);
const under = (p, base) => p === base || p.startsWith(`${base}/`);
const lineList = (t) => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));
const sorted = (kids) => [...kids].sort((a, b) =>
  a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1);
const collect = (node, path) => (node.type === 'file'
  ? [{ path, node }]
  : (node.children || []).flatMap((c) => collect(c, join(path, c.name))));

const globRe = (pat) => {
  const body = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp('^' + body + '$');
};

const resolvePath = (cwd, input) => {
  const base = input.startsWith('/') || input.startsWith('~') ? [] : cwd.split('/').filter(Boolean);
  for (const part of input.replace(/^~/, '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') base.pop();
    else base.push(part);
  }
  return base.join('/');
};

const tokenize = (line) => {
  const out = [];
  let cur = '';
  let quoted = false;
  let started = false;
  let quote = null;
  const push = () => {
    if (started) out.push({ w: cur, q: quoted });
    cur = '';
    quoted = false;
    started = false;
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && (line[i + 1] === '"' || line[i + 1] === '\\')) cur += line[++i];
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      quoted = true;
      started = true;
    } else if (c === '\\' && i + 1 < line.length) {
      cur += line[++i];
      quoted = true;
      started = true;
    } else if (/\s/.test(c)) {
      push();
    } else if (c === '&' && line[i + 1] === '&') {
      push();
      out.push({ op: '&&' });
      i++;
    } else if (c === ';' || c === '|') {
      push();
      out.push({ op: c });
    } else if (c === '>') {
      push();
      if (line[i + 1] === '>') {
        out.push({ op: '>>' });
        i++;
      } else out.push({ op: '>' });
    } else {
      cur += c;
      started = true;
    }
  }
  if (quote) throw new Error('unterminated quote');
  push();
  return out;
};

const parse = (toks) => {
  const seq = [];
  let pipe = [];
  let cmd = { args: [] };
  let link = ';';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.op === '>' || t.op === '>>') {
      const target = toks[i + 1];
      if (!target || target.op) throw new Error('syntax error near redirect');
      cmd.redir = { append: t.op === '>>', target: target.w };
      i++;
    } else if (t.op === '|') {
      if (!cmd.args.length) throw new Error('syntax error near |');
      pipe.push(cmd);
      cmd = { args: [] };
    } else if (t.op) {
      if (!cmd.args.length) {
        if (t.op === ';' && !pipe.length) continue;
        throw new Error(`syntax error near ${t.op}`);
      }
      pipe.push(cmd);
      seq.push({ link, pipe });
      pipe = [];
      cmd = { args: [] };
      link = t.op;
    } else cmd.args.push(t);
  }
  if (cmd.args.length) {
    pipe.push(cmd);
    seq.push({ link, pipe });
  } else if (pipe.length) throw new Error('syntax error: unexpected end');
  return seq;
};

const fmt = (v) => {
  if (typeof v === 'string') return v;
  if (v !== null && typeof v === 'object') {
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v);
    }
  }
  return String(v);
};

const runCode = async (src, expr) => {
  const logs = [];
  const log = (...a) => logs.push(a.map(fmt).join(' '));
  const sandbox = { log, info: log, warn: log, error: log, debug: log, table: log };
  let fn = null;
  if (expr) {
    try {
      fn = new Function('console', `"use strict"; return (async () => (${src}\n))();`);
    } catch {
      fn = null;
    }
  }
  if (!fn) fn = new Function('console', `"use strict"; return (async () => {\n${src}\n})();`);
  const value = await fn(sandbox);
  if (expr && value !== undefined) logs.push(fmt(value));
  return logs.join('\n');
};

const HELP = [
  'ls [-a] [-l] [path]     list files',
  'cd, pwd                 move around',
  'cat, head, tail, wc     read files',
  'echo text > file        write (>> appends)',
  'touch, mkdir [-p]       create',
  'rm [-r], mv, cp [-r]    remove, move, copy',
  'grep [-i -n -r] regex   search text',
  'find [path] -name pat   find files',
  'tree [path]             folder tree',
  'open file               open in the editor',
  'node file.js            run a JS file here',
  'js "1 + 1"              evaluate JavaScript',
  'clear, history, exit',
  '',
  'Use | to pipe, && to chain, * for globs, Tab to complete.',
  'This is a browser shell over your project, not a real OS shell.',
].join('\n');

const UNAVAILABLE = ['npm', 'npx', 'git', 'python', 'python3', 'pip', 'apk', 'sudo', 'curl', 'wget', 'vim', 'nano', 'ssh'];
const NO_PROJECT = ['help', 'echo', 'date', 'whoami', 'uname', 'js'];

export const createShell = (api) => {
  let cwd = '';
  const lookup = (p) => findNode(api.tree(), p);
  const resolve = (p) => resolvePath(cwd, p);
  const at = (p) => {
    const path = resolve(p);
    const node = lookup(path);
    if (!node) throw new Error(`${p}: no such file or directory`);
    return { path, node };
  };
  const readText = async (node, name) => {
    if (node.type === 'directory') throw new Error(`${name}: is a folder`);
    if (node.base64) throw new Error(`${name}: binary file`);
    return api.read(node);
  };
  const expand = (tokens) => tokens.flatMap((t) => {
    if (t.q || !/[*?]/.test(t.w)) return [t.w];
    const slash = t.w.lastIndexOf('/');
    const dirPart = slash >= 0 ? t.w.slice(0, slash + 1) : '';
    const pattern = t.w.slice(slash + 1);
    const dir = lookup(resolve(dirPart || '.'));
    if (!dir || dir.type !== 'directory') return [t.w];
    const re = globRe(pattern);
    const names = (dir.children || []).map((c) => c.name)
      .filter((n) => re.test(n) && (!n.startsWith('.') || pattern.startsWith('.'))).sort();
    return names.length ? names.map((n) => dirPart + n) : [t.w];
  });

  const plan = (a, verb) => {
    const rec = a.some((x) => /^-[a-zA-Z]*[rR]/.test(x));
    const names = a.filter((x) => !x.startsWith('-'));
    if (names.length !== 2) throw new Error(`usage: ${verb} source destination`);
    const src = at(names[0]);
    if (!src.path) throw new Error('cannot use the project root');
    let dest = resolve(names[1]);
    const hit = lookup(dest);
    if (hit && hit.type === 'directory') dest = join(dest, src.node.name);
    else if (hit && src.node.type === 'directory') throw new Error(`${names[1]}: is a file`);
    if (dest === src.path) throw new Error('source and destination are the same');
    if (under(dest, src.path)) throw new Error('cannot copy a folder into itself');
    const existing = lookup(dest);
    if (existing && existing.type === 'directory') throw new Error(`${dest}: already exists as a folder`);
    return { src, dest, rec };
  };

  const headTail = (tail) => async (a, input) => {
    let n = 10;
    const rest = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i] === '-n') n = parseInt(a[++i], 10) || 10;
      else if (/^-\d+$/.test(a[i])) n = -parseInt(a[i], 10);
      else rest.push(a[i]);
    }
    const text = rest.length ? await readText(at(rest[0]).node, rest[0]) : (input ?? '');
    const lines = lineList(text);
    return (tail ? lines.slice(-n) : lines.slice(0, n)).join('\n');
  };

  const commands = {
    help: () => HELP,
    pwd: () => `/${cwd}`,
    echo: (a) => `${a.join(' ')}\n`,
    date: () => new Date().toString(),
    whoami: () => 'aftercode',
    uname: () => 'AfterCode browser shell',
    cd: (a) => {
      const { path, node } = at(a[0] ?? '~');
      if (node.type !== 'directory') throw new Error(`${a[0]}: not a folder`);
      cwd = path;
      return '';
    },
    ls: (a) => {
      const flags = a.filter((x) => x.startsWith('-')).join('');
      const paths = a.filter((x) => !x.startsWith('-'));
      const targets = paths.length ? paths : ['.'];
      return targets.map((t) => {
        const { node } = at(t);
        if (node.type === 'file') return t;
        const names = sorted(node.children || []).map((c) => c.name + (c.type === 'directory' ? '/' : ''));
        const shown = flags.includes('a') ? names : names.filter((n) => !n.startsWith('.'));
        const text = shown.join(flags.includes('l') ? '\n' : '  ');
        return targets.length > 1 ? `${t}:\n${text}` : text;
      }).join('\n\n');
    },
    cat: async (a, input) => {
      if (!a.length) return input ?? '';
      const parts = [];
      for (const p of a) parts.push(await readText(at(p).node, p));
      return parts.join('');
    },
    head: headTail(false),
    tail: headTail(true),
    wc: async (a, input) => {
      const onlyLines = a.includes('-l');
      const count = (t) => {
        const l = lineList(t).length;
        return onlyLines ? String(l) : `${l} ${t.split(/\s+/).filter(Boolean).length} ${t.length}`;
      };
      const files = a.filter((x) => !x.startsWith('-'));
      if (!files.length) return count(input ?? '');
      const out = [];
      for (const f of files) out.push(`${count(await readText(at(f).node, f))} ${f}`);
      return out.join('\n');
    },
    touch: (a) => {
      if (!a.length) throw new Error('missing file name');
      for (const p of a) {
        const path = resolve(p);
        if (!path) throw new Error('invalid path');
        if (!lookup(path)) api.write(path, '');
      }
      return '';
    },
    mkdir: (a) => {
      const parents = a.includes('-p');
      const names = a.filter((x) => x !== '-p');
      if (!names.length) throw new Error('missing folder name');
      for (const name of names) {
        const path = resolve(name);
        if (!path) throw new Error('invalid path');
        const hit = lookup(path);
        if (hit) {
          if (parents && hit.type === 'directory') continue;
          throw new Error(`${name}: already exists`);
        }
        const parent = path.split('/').slice(0, -1).join('/');
        if (!parents && !lookup(parent)) throw new Error(`${name}: parent folder missing (use -p)`);
        api.mkdir(path);
      }
      return '';
    },
    rm: (a) => {
      const rec = a.some((x) => /^-[a-zA-Z]*[rR]/.test(x));
      const force = a.some((x) => /^-[a-zA-Z]*f/.test(x));
      const names = a.filter((x) => !x.startsWith('-'));
      if (!names.length) throw new Error('missing file name');
      for (const name of names) {
        const path = resolve(name);
        const node = lookup(path);
        if (!node) {
          if (force) continue;
          throw new Error(`${name}: no such file or directory`);
        }
        if (!path) throw new Error('refusing to remove the project root');
        if (node.type === 'directory') {
          if (!rec) throw new Error(`${name}: is a folder (use -r)`);
          if (!force && !window.confirm(`Delete folder ${name} and everything in it?`)) throw new Error('cancelled');
        }
        api.remove(path);
        if (under(cwd, path)) cwd = path.split('/').slice(0, -1).join('/');
      }
      return '';
    },
    mv: async (a) => {
      const { src, dest } = plan(a, 'mv');
      api.move(src.path, dest);
      if (under(cwd, src.path)) cwd = '';
      return '';
    },
    cp: async (a) => {
      const { src, dest, rec } = plan(a, 'cp');
      if (src.node.type === 'directory' && !rec) throw new Error('is a folder (use -r)');
      const walk = async (node, to) => {
        if (node.type === 'directory') {
          api.mkdir(to);
          for (const c of node.children || []) await walk(c, join(to, c.name));
        } else api.write(to, await readText(node, node.path));
      };
      await walk(src.node, dest);
      return '';
    },
    grep: async (a, input) => {
      const isFlag = (x) => /^-[a-zA-Z]+$/.test(x);
      const flags = a.filter(isFlag).join('');
      const rest = a.filter((x) => !isFlag(x));
      const pattern = rest.shift();
      if (pattern === undefined) throw new Error('usage: grep [-i -n -r] pattern [files]');
      let re;
      try {
        re = new RegExp(pattern, flags.includes('i') ? 'i' : '');
      } catch {
        throw new Error('invalid pattern');
      }
      const rec = /[rR]/.test(flags);
      const num = flags.includes('n');
      const hits = [];
      const scan = (label, text) => lineList(text).forEach((line, i) => {
        if (re.test(line)) hits.push(`${label ? `${label}:` : ''}${num ? `${i + 1}:` : ''}${line}`);
      });
      if (!rest.length && input !== undefined) scan('', input);
      else {
        const targets = rest.length ? rest : ['.'];
        if (!rest.length && !rec) throw new Error('usage: grep [-i -n -r] pattern [files]');
        const files = [];
        for (const t of targets) {
          const { path, node } = at(t);
          if (node.type === 'directory') {
            if (!rec) throw new Error(`${t}: is a folder (use -r)`);
            files.push(...collect(node, path));
          } else files.push({ path, node });
        }
        for (const f of files) {
          if (f.node.base64) continue;
          scan(files.length > 1 || rec ? f.path : '', await api.read(f.node));
        }
      }
      return hits.join('\n');
    },
    find: (a) => {
      const nameAt = a.indexOf('-name');
      const re = nameAt >= 0 && a[nameAt + 1] ? globRe(a[nameAt + 1]) : null;
      const start = a[0] && !a[0].startsWith('-') ? a[0] : '.';
      const { path, node } = at(start);
      const out = [];
      const show = (p) => {
        const rest = p.slice(path.length).replace(/^\//, '');
        return rest ? `${start.replace(/\/$/, '')}/${rest}` : start;
      };
      const walk = (n, p) => {
        if (!re || re.test(n.name)) out.push(show(p));
        (n.children || []).forEach((c) => walk(c, join(p, c.name)));
      };
      walk(node, path);
      return out.join('\n');
    },
    tree: (a) => {
      const start = a[0] ?? '.';
      const { node } = at(start);
      const lines = [start];
      const walk = (n, prefix) => {
        const kids = sorted(n.children || []);
        kids.forEach((c, i) => {
          const last = i === kids.length - 1;
          lines.push(`${prefix}${last ? '└── ' : '├── '}${c.name}${c.type === 'directory' ? '/' : ''}`);
          if (c.type === 'directory') walk(c, prefix + (last ? '    ' : '│   '));
        });
      };
      walk(node, '');
      return lines.join('\n');
    },
    open: async (a) => {
      if (!a[0]) throw new Error('usage: open file');
      const { node } = at(a[0]);
      if (node.type !== 'file') throw new Error(`${a[0]}: is a folder`);
      await api.open(node);
      return '';
    },
    node: async (a) => {
      if (!a[0]) throw new Error('usage: node file.js');
      const { node } = at(a[0]);
      return runCode(await readText(node, a[0]), false);
    },
    js: (a) => {
      if (!a.length) throw new Error('usage: js "expression"');
      return runCode(a.join(' '), true);
    },
  };

  const exec = async (name, args, input) => {
    if (Object.hasOwn(commands, name)) return commands[name](args, input);
    if (UNAVAILABLE.includes(name)) throw new Error('not available, this terminal runs inside the browser');
    throw new Error('command not found');
  };

  const run = async (line) => {
    const lines = [];
    const say = (kind, text) => lines.push({ kind, text });
    if (cwd && !lookup(cwd)) cwd = '';
    let seq;
    try {
      seq = parse(tokenize(line));
    } catch (e) {
      say('err', e.message);
      return lines;
    }
    let ok = true;
    for (const { link, pipe } of seq) {
      if (link === '&&' && !ok) continue;
      ok = true;
      let input;
      for (let i = 0; i < pipe.length && ok; i++) {
        const cmd = pipe[i];
        const words = expand(cmd.args);
        const name = words[0];
        try {
          if (!api.tree() && !NO_PROJECT.includes(name)) {
            throw new Error('no project open, create or upload one first');
          }
          let out = await exec(name, words.slice(1), input);
          if (cmd.redir) {
            const path = resolve(cmd.redir.target);
            let text = out === '' || out.endsWith('\n') ? out : `${out}\n`;
            if (cmd.redir.append) {
              const old = lookup(path);
              if (old && old.type === 'file') text = (await readText(old, cmd.redir.target)) + text;
            }
            api.write(path, text);
            out = '';
          }
          input = out;
          if (i === pipe.length - 1 && out !== '') {
            out.replace(/\n$/, '').split('\n').forEach((t) => say('out', t));
          }
        } catch (e) {
          say('err', `${name}: ${e.message}`);
          ok = false;
        }
      }
    }
    return lines;
  };

  const complete = (line) => {
    const word = /(\S*)$/.exec(line)[1];
    const head = line.slice(0, line.length - word.length);
    const first = !head.trim();
    let dirPart = '';
    let candidates;
    if (first) candidates = Object.keys(commands).filter((c) => c.startsWith(word));
    else {
      const slash = word.lastIndexOf('/');
      dirPart = slash >= 0 ? word.slice(0, slash + 1) : '';
      const dir = lookup(resolve(dirPart || '.'));
      if (!dir || dir.type !== 'directory') return null;
      candidates = (dir.children || [])
        .filter((c) => c.name.startsWith(word.slice(slash + 1)))
        .map((c) => dirPart + c.name + (c.type === 'directory' ? '/' : ''));
    }
    if (!candidates.length) return null;
    if (candidates.length === 1) {
      const only = candidates[0];
      return { line: head + only + (only.endsWith('/') ? '' : ' ') };
    }
    let prefix = candidates[0];
    for (const c of candidates) while (!c.startsWith(prefix)) prefix = prefix.slice(0, -1);
    return { line: head + prefix, options: candidates.map((c) => c.slice(dirPart.length)) };
  };

  return { run, complete, label: () => `~${cwd ? `/${cwd}` : ''}` };
};
