#!/usr/bin/env bash
set -euo pipefail
cat > README.md <<'MD_EOF'
# todo

A tiny todo list that stores items in a JSON file. It needs only Node.js 20 or newer: there are no dependencies and no install step.

## Usage

By default todos are stored in `todos.json` in the current directory. Set the `TODO_FILE` environment variable to store them in another file.

### Add a todo

```bash
node bin/todo.mjs add "Buy milk"
node bin/todo.mjs add "Write the launch post"
```

### List todos

```bash
node bin/todo.mjs list
```

Output:

```text
1. [ ] Buy milk
2. [ ] Write the launch post
```

### Mark a todo as done

```bash
node bin/todo.mjs done 1
```

### Use a different file

Set `TODO_FILE` to change where todos are stored:

```bash
TODO_FILE=./work.json node bin/todo.mjs add "Ship v0.1"
TODO_FILE=./work.json node bin/todo.mjs list
```

## Commands

| Command | What it does |
| --- | --- |
| `node bin/todo.mjs add <text>` | Add a todo with the given text. |
| `node bin/todo.mjs list` | List all todos and their status. |
| `node bin/todo.mjs done <id>` | Mark the todo with that id as done. |

Environment variable: `TODO_FILE` (default `todos.json`).
MD_EOF
