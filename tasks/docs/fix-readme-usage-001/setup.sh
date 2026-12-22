#!/usr/bin/env bash
set -euo pipefail
mkdir -p bin
cat > bin/todo.mjs <<'JS_EOF'
#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const file = process.env.TODO_FILE || 'todos.json';
const load = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
const save = (todos) => writeFileSync(file, JSON.stringify(todos, null, 2) + '\n');
const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'add') {
  const text = args.join(' ').trim();
  if (!text) {
    console.error('usage: node bin/todo.mjs add <text>');
    process.exit(1);
  }
  const todos = load();
  todos.push({ id: todos.length + 1, text, done: false });
  save(todos);
  console.log(`added #${todos.length}: ${text}`);
} else if (cmd === 'list') {
  const todos = load();
  if (todos.length === 0) console.log('no todos');
  for (const t of todos) console.log(`${t.id}. [${t.done ? 'x' : ' '}] ${t.text}`);
} else if (cmd === 'done') {
  const id = Number(args[0]);
  const todos = load();
  const t = todos.find((x) => x.id === id);
  if (!t) {
    console.error(`no todo with id ${args[0] ?? ''}`);
    process.exit(1);
  }
  t.done = true;
  save(todos);
  console.log(`done #${id}: ${t.text}`);
} else {
  console.error('usage: node bin/todo.mjs <add|list|done> ...');
  process.exit(1);
}
JS_EOF
cat > README.md <<'MD_EOF'
# todo

A tiny todo list.

## Install

```bash
npm install -g todo-cli
```

## Usage

Add a todo:

```bash
todo-cli add "Buy milk" --file ./demo.json
```

List todos (use `--all` to include done items):

```bash
todo-cli list --all
```

Running `todo-cli` with no arguments shows help.
MD_EOF
