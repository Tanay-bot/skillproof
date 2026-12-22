import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as tar from 'tar';
import { FetchError, SkillFormatError } from '../src/core/errors.js';
import {
  collectFiles,
  extractFrontmatter,
  extractTarball,
  fetchSkill,
  listSkillDirs,
  loadLocalSkill,
  normalizeSubpath,
  parseLocator,
  parseSkillMeta,
  resolveSkillFolder,
  validateSkillDir,
} from '../src/fetch/index.js';

const SKIP_NETWORK = process.env.SKILLPROOF_SKIP_NETWORK === '1';
const temps: string[] = [];

function makeTmp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function writeSkill(dir: string, frontmatter: string, body = '# Body\n', fileName = 'SKILL.md'): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fileName), `---\n${frontmatter}\n---\n${body}`);
}

const GITHUB_CONTEXT = {
  owner: 'acme',
  repo: 'tools',
  ref: 'main',
  subpath: 'skills/demo',
  source: 'github' as const,
  sourceUrl: 'https://github.com/acme/tools/tree/main/skills/demo',
};

describe('parseLocator', () => {
  test('parses GitHub short forms', () => {
    assert.deepEqual(parseLocator('owner/repo'), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: null });
    assert.deepEqual(parseLocator('owner/repo/skills/pdf'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'skills/pdf',
      ref: null,
    });
    assert.deepEqual(parseLocator('owner/repo@v1.2.0'), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: 'v1.2.0' });
    assert.deepEqual(parseLocator('owner/repo/sub/dir@feature/x'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'sub/dir',
      ref: 'feature/x',
    });
    assert.deepEqual(parseLocator('owner/repo.git'), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: null });
    assert.deepEqual(parseLocator('  owner/repo/  '), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: null });
    assert.deepEqual(parseLocator('owner/repo//skills//pdf/'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'skills/pdf',
      ref: null,
    });
  });

  test('parses GitHub URLs', () => {
    assert.deepEqual(parseLocator('https://github.com/owner/repo'), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: null });
    assert.deepEqual(parseLocator('https://github.com/anthropics/skills/tree/main/skills/pdf'), {
      kind: 'github',
      owner: 'anthropics',
      repo: 'skills',
      subpath: 'skills/pdf',
      ref: 'main',
    });
    assert.deepEqual(parseLocator('https://github.com/owner/repo/blob/main/skills/pdf/SKILL.md'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'skills/pdf',
      ref: 'main',
    });
    assert.deepEqual(parseLocator('https://www.github.com/owner/repo/tree/v2'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: null,
      ref: 'v2',
    });
    assert.deepEqual(parseLocator('https://github.com/owner/repo/blob/main/SKILL.md'), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: null,
      ref: 'main',
    });
  });

  test('options override ref and path', () => {
    assert.deepEqual(parseLocator('owner/repo', { ref: 'dev', path: './sub/dir/' }), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'sub/dir',
      ref: 'dev',
    });
    assert.deepEqual(parseLocator('owner/repo/skills/pdf@main', { ref: 'v9' }), {
      kind: 'github',
      owner: 'owner',
      repo: 'repo',
      subpath: 'skills/pdf',
      ref: 'v9',
    });
    // An empty override is treated as "not provided" and keeps the ref from the locator.
    assert.deepEqual(parseLocator('owner/repo@main', { ref: '' }), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: 'main' });
    assert.deepEqual(parseLocator('owner/repo@main', { ref: 'dev' }), { kind: 'github', owner: 'owner', repo: 'repo', subpath: null, ref: 'dev' });
  });

  test('parses local paths', () => {
    const tmp = makeTmp('sp-loc-');
    const local = parseLocator('./my-skill');
    assert.equal(local.kind, 'local');
    if (local.kind === 'local') assert.equal(local.path, resolve('./my-skill'));

    const dot = parseLocator('.');
    assert.equal(dot.kind, 'local');
    if (dot.kind === 'local') assert.equal(dot.path, resolve('.'));

    const absDir = join(tmp, 'abs-skill');
    mkdirSync(absDir);
    const abs = parseLocator(absDir);
    assert.deepEqual(abs, { kind: 'local', path: absDir });

    const url = parseLocator(pathToFileURL(absDir).href);
    assert.deepEqual(url, { kind: 'local', path: absDir });

    // An existing directory wins over the owner/repo form.
    const nested = join(tmp, 'myorg', 'myrepo');
    mkdirSync(nested, { recursive: true });
    const prev = process.cwd();
    try {
      process.chdir(tmp);
      assert.deepEqual(parseLocator('myorg/myrepo'), { kind: 'local', path: realpathSync(nested) });
    } finally {
      process.chdir(prev);
    }
  });

  test('rejects bad locators with helpful errors', () => {
    const cases: Array<[string, RegExp]> = [
      ['', /No skill locator given/],
      ['   ', /No skill locator given/],
      ['justoneword', /Could not understand the locator/],
      ['owner/repo/../etc', /"\.\." is not allowed/],
      ['owner/repo@', /Missing ref after "@"/],
      ['https://gitlab.com/owner/repo', /Unsupported host/],
      ['https://github.com/owner/repo/issues/1', /Unsupported GitHub URL/],
      ['https://github.com/owner', /does not contain an owner and a repository/],
      ['owner /repo', /not a valid GitHub owner name/],
    ];
    for (const [input, pattern] of cases) {
      assert.throws(() => parseLocator(input), (err: unknown) => {
        assert.ok(err instanceof FetchError, `expected FetchError for ${JSON.stringify(input)}`);
        assert.match(err.message, pattern);
        return true;
      });
    }
    assert.throws(() => normalizeSubpath('a/../../b'), /"\.\." is not allowed/);
    assert.equal(normalizeSubpath('  ./a//b/ '), 'a/b');
    assert.equal(normalizeSubpath(''), null);
  });
});

describe('SKILL.md validation', () => {
  test('parses all optional frontmatter fields', async () => {
    const tmp = makeTmp('sp-val-');
    const dir = join(tmp, 'demo');
    writeSkill(
      dir,
      [
        'name: demo-skill',
        'description: "Does demo things: quickly and safely."',
        'license: MIT',
        'version: 1.2',
        'compatibility: claude-code, codex',
        'allowed-tools: Read Grep  Bash',
        'metadata:',
        '  author: acme',
        '  revision: 3',
      ].join('\n'),
    );
    const skill = await validateSkillDir(dir, GITHUB_CONTEXT);
    assert.equal(skill.name, 'demo-skill');
    assert.equal(skill.slug, 'demo-skill');
    assert.equal(skill.id, 'acme/demo-skill');
    assert.equal(skill.meta.description, 'Does demo things: quickly and safely.');
    assert.equal(skill.meta.license, 'MIT');
    assert.equal(skill.meta.version, '1.2');
    assert.equal(skill.meta.compatibility, 'claude-code, codex');
    assert.deepEqual(skill.meta.allowedTools, ['Read', 'Grep', 'Bash']);
    assert.deepEqual(skill.meta.metadata, { author: 'acme', revision: '3' });
    assert.equal(skill.source, 'github');
    assert.equal(skill.sourceUrl, GITHUB_CONTEXT.sourceUrl);
    assert.equal(skill.dir, resolve(dir));
    assert.ok(skill.skillMd.includes('# Body'));
    assert.ok(!Number.isNaN(Date.parse(skill.fetchedAt)));
  });

  test('accepts allowed-tools as a YAML list and tolerates unknown fields', async () => {
    const tmp = makeTmp('sp-val-');
    const dir = join(tmp, 'list-skill');
    writeSkill(
      dir,
      ['name: list-skill', 'description: Uses a list of tools.', 'allowed-tools:', '  - Read', '  - Write', 'unknown-field: 42'].join('\n'),
    );
    const skill = await validateSkillDir(dir, GITHUB_CONTEXT);
    assert.deepEqual(skill.meta.allowedTools, ['Read', 'Write']);
    assert.equal(skill.meta.license, undefined);
  });

  test('accepts CRLF line endings and a BOM', async () => {
    const tmp = makeTmp('sp-val-');
    const dir = join(tmp, 'crlf');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '\uFEFF---\r\nname: crlf-skill\r\ndescription: Works with CRLF.\r\n---\r\nBody\r\n');
    const skill = await validateSkillDir(dir, GITHUB_CONTEXT);
    assert.equal(skill.name, 'crlf-skill');
    assert.equal(skill.meta.description, 'Works with CRLF.');
  });

  test('collectFiles lists files, skips .git, never follows symlinks', () => {
    const tmp = makeTmp('sp-val-');
    const dir = join(tmp, 'files-skill');
    writeSkill(dir, 'name: files-skill\ndescription: Has files.');
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    writeFileSync(join(dir, 'scripts', 'run.sh'), '#!/bin/sh\necho hi\n');
    chmodSync(join(dir, 'scripts', 'run.sh'), 0o755);
    writeFileSync(join(dir, 'scripts', 'data.bin'), Buffer.from([0x50, 0x4b, 0x00, 0x01, 0x02]));
    writeFileSync(join(dir, 'notes.txt'), 'plain text\n');
    symlinkSync(join(dir, 'notes.txt'), join(dir, 'link.md'));
    mkdirSync(join(dir, '.git'), { recursive: true });
    writeFileSync(join(dir, '.git', 'config'), '[core]\n');

    const files = collectFiles(dir);
    assert.deepEqual(
      files.map((f) => f.path),
      ['SKILL.md', 'link.md', 'notes.txt', 'scripts/data.bin', 'scripts/run.sh'],
    );
    const byPath = new Map(files.map((f) => [f.path, f]));
    assert.equal(byPath.get('SKILL.md')?.kind, 'text');
    assert.equal(byPath.get('link.md')?.kind, 'symlink');
    assert.equal(byPath.get('scripts/data.bin')?.kind, 'binary');
    assert.equal(byPath.get('scripts/run.sh')?.executable, true);
    assert.equal(byPath.get('notes.txt')?.executable, false);
  });

  test('reports clear errors for format violations', async () => {
    const cases: Array<{ label: string; setup: (dir: string) => void; pattern: RegExp; kind: 'format' }> = [
      { label: 'no SKILL.md', setup: (d) => mkdirSync(d, { recursive: true }), pattern: /No SKILL\.md found/, kind: 'format' },
      { label: 'no frontmatter', setup: (d) => { mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'SKILL.md'), '# Just markdown\n'); }, pattern: /no YAML frontmatter/, kind: 'format' },
      { label: 'unclosed frontmatter', setup: (d) => { mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'SKILL.md'), '---\nname: x\ndescription: y\n'); }, pattern: /not closed/, kind: 'format' },
      { label: 'invalid YAML', setup: (d) => writeSkill(d, 'name: [unclosed\ndescription: nope'), pattern: /not valid YAML/, kind: 'format' },
      { label: 'scalar frontmatter', setup: (d) => writeSkill(d, 'just a string'), pattern: /must be a YAML mapping/, kind: 'format' },
      { label: 'missing name', setup: (d) => writeSkill(d, 'description: Something.'), pattern: /missing the required field "name"/, kind: 'format' },
      { label: 'non-string name', setup: (d) => writeSkill(d, 'name: 123\ndescription: Something.'), pattern: /name must be a string/, kind: 'format' },
      { label: 'empty name', setup: (d) => writeSkill(d, 'name: "  "\ndescription: Something.'), pattern: /"name" is empty/, kind: 'format' },
      { label: 'uppercase name', setup: (d) => writeSkill(d, 'name: MySkill\ndescription: Something.'), pattern: /must be lowercase/, kind: 'format' },
      { label: 'double hyphen', setup: (d) => writeSkill(d, 'name: my--skill\ndescription: Something.'), pattern: /"--"/, kind: 'format' },
      { label: 'leading hyphen', setup: (d) => writeSkill(d, 'name: -skill\ndescription: Something.'), pattern: /can not start or end/, kind: 'format' },
      { label: 'underscore name', setup: (d) => writeSkill(d, 'name: my_skill\ndescription: Something.'), pattern: /not allowed/, kind: 'format' },
      { label: 'long name', setup: (d) => writeSkill(d, `name: ${'a'.repeat(65)}\ndescription: Something.`), pattern: /name is too long/, kind: 'format' },
      { label: 'missing description', setup: (d) => writeSkill(d, 'name: ok-skill'), pattern: /missing the required field "description"/, kind: 'format' },
      { label: 'empty description', setup: (d) => writeSkill(d, 'name: ok-skill\ndescription: "   "'), pattern: /"description" is empty/, kind: 'format' },
      { label: 'long description', setup: (d) => writeSkill(d, `name: ok-skill\ndescription: ${'a'.repeat(1025)}`), pattern: /description is too long/, kind: 'format' },
    ];
    const tmp = makeTmp('sp-bad-');
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const dir = join(tmp, `case-${i}`);
      c.setup(dir);
      await assert.rejects(
        validateSkillDir(dir, GITHUB_CONTEXT),
        (err: unknown) => {
          assert.ok(err instanceof SkillFormatError, `${c.label}: expected SkillFormatError, got ${String(err)}`);
          assert.match(err.message, c.pattern, c.label);
          assert.ok(err.hint && err.hint.length > 0, `${c.label}: expected a hint`);
          return true;
        },
        c.label,
      );
    }
  });

  test('rejects a symlinked SKILL.md', async () => {
    const tmp = makeTmp('sp-bad-');
    const real = join(tmp, 'real.md');
    writeFileSync(real, '---\nname: linked-skill\ndescription: Linked.\n---\n');
    const dir = join(tmp, 'linked');
    mkdirSync(dir);
    symlinkSync(real, join(dir, 'SKILL.md'));
    await assert.rejects(validateSkillDir(dir, GITHUB_CONTEXT), /must be a regular file/);
  });

  test('rejects a missing folder', async () => {
    await assert.rejects(validateSkillDir('/definitely/not/here/skill', GITHUB_CONTEXT), (err: unknown) => {
      assert.ok(err instanceof SkillFormatError);
      assert.match(err.message, /Skill folder not found/);
      return true;
    });
  });

  test('extractFrontmatter and parseSkillMeta helpers behave', () => {
    const { raw, body } = extractFrontmatter('---\nname: a\ndescription: b\n---\nHello\n');
    assert.equal(raw, 'name: a\ndescription: b');
    assert.equal(body, 'Hello\n');
    assert.equal(parseSkillMeta('---\nname: a\ndescription: b\n---\n').name, 'a');
  });
});

describe('loadLocalSkill', () => {
  test('loads a local folder with a local id', async () => {
    const tmp = makeTmp('sp-local-');
    const dir = join(tmp, 'my-skill');
    writeSkill(dir, 'name: My Local Skill\ndescription: Local test.'); // invalid uppercase first
    await assert.rejects(loadLocalSkill(dir), /must be lowercase/);
    writeSkill(dir, 'name: my-local-skill\ndescription: Local test.');
    const skill = await loadLocalSkill(dir);
    assert.equal(skill.id, 'local/my-local-skill');
    assert.equal(skill.source, 'local');
    assert.equal(skill.owner, null);
    assert.equal(skill.sourceUrl, null);
  });

  test('gives a hint for missing folders and files', async () => {
    await assert.rejects(loadLocalSkill('/no/such/folder/anywhere'), (err: unknown) => {
      assert.ok(err instanceof FetchError);
      assert.match(err.message, /Local folder not found/);
      assert.match(err.hint ?? '', /SKILL\.md/);
      return true;
    });
    const tmp = makeTmp('sp-local-');
    const file = join(tmp, 'file.txt');
    writeFileSync(file, 'hi');
    await assert.rejects(loadLocalSkill(file), /not a folder/);
  });
});

describe('resolveSkillFolder', () => {
  test('finds a root skill', () => {
    const tmp = makeTmp('sp-res-');
    writeSkill(tmp, 'name: root-skill\ndescription: At the root.');
    const res = resolveSkillFolder(tmp, 'acme', 'tools', null);
    assert.equal(res.subpath, null);
    assert.equal(res.skillDir, resolve(tmp));
  });

  test('finds a unique nested skill', () => {
    const tmp = makeTmp('sp-res-');
    writeSkill(join(tmp, 'skills', 'alpha'), 'name: alpha\ndescription: Nested.');
    const res = resolveSkillFolder(tmp, 'acme', 'tools', null);
    assert.equal(res.subpath, 'skills/alpha');
    assert.equal(res.skillDir, join(resolve(tmp), 'skills', 'alpha'));
    assert.deepEqual(listSkillDirs(tmp), ['skills/alpha']);
  });

  test('lists candidates when several skills exist', () => {
    const tmp = makeTmp('sp-res-');
    writeSkill(join(tmp, 'skills', 'alpha'), 'name: alpha\ndescription: One.');
    writeSkill(join(tmp, 'skills', 'beta'), 'name: beta\ndescription: Two.');
    assert.throws(
      () => resolveSkillFolder(tmp, 'acme', 'tools', null),
      (err: unknown) => {
        assert.ok(err instanceof SkillFormatError);
        assert.match(err.message, /Found 2 skills in acme\/tools/);
        assert.match(err.hint ?? '', /acme\/tools\/skills\/alpha/);
        assert.match(err.hint ?? '', /acme\/tools\/skills\/beta/);
        return true;
      },
    );
    assert.deepEqual(listSkillDirs(tmp), ['skills/alpha', 'skills/beta']);
  });

  test('uses an explicit subpath and reports bad ones', () => {
    const tmp = makeTmp('sp-res-');
    writeSkill(join(tmp, 'skills', 'alpha'), 'name: alpha\ndescription: One.');
    writeSkill(join(tmp, 'skills', 'beta'), 'name: beta\ndescription: Two.');
    mkdirSync(join(tmp, 'skills', 'empty'), { recursive: true });

    const ok = resolveSkillFolder(tmp, 'acme', 'tools', 'skills/beta');
    assert.equal(ok.subpath, 'skills/beta');

    assert.throws(() => resolveSkillFolder(tmp, 'acme', 'tools', 'skills/missing'), (err: unknown) => {
      assert.ok(err instanceof FetchError);
      assert.match(err.message, /Folder "skills\/missing" was not found in acme\/tools/);
      return true;
    });
    assert.throws(() => resolveSkillFolder(tmp, 'acme', 'tools', 'skills/empty'), (err: unknown) => {
      assert.ok(err instanceof FetchError);
      assert.match(err.message, /No SKILL\.md found in acme\/tools\/skills\/empty/);
      return true;
    });
  });

  test('reports a repository without any skill', () => {
    const tmp = makeTmp('sp-res-');
    writeFileSync(join(tmp, 'README.md'), 'nothing here');
    assert.throws(() => resolveSkillFolder(tmp, 'acme', 'empty', null), (err: unknown) => {
      assert.ok(err instanceof SkillFormatError);
      assert.match(err.message, /No SKILL\.md found in acme\/empty/);
      return true;
    });
  });
});

describe('extractTarball', () => {
  test('strips the top folder and skips symlinks', async () => {
    const tmp = makeTmp('sp-tar-');
    const packRoot = join(tmp, 'pack');
    const pkg = join(packRoot, 'pkg-1.0');
    writeSkill(pkg, 'name: packed-skill\ndescription: From a tarball.');
    mkdirSync(join(pkg, 'scripts'), { recursive: true });
    writeFileSync(join(pkg, 'scripts', 'run.sh'), '#!/bin/sh\necho hi\n');
    symlinkSync('/etc/hosts', join(pkg, 'escape-link'));
    const archive = join(tmp, 'pkg.tar.gz');
    await tar.c({ gzip: true, file: archive, cwd: packRoot }, ['pkg-1.0']);

    const out = join(tmp, 'extracted');
    await extractTarball(archive, out);
    assert.equal(existsSync(join(out, 'escape-link')), false, 'symlinks must not be extracted');
    assert.equal(existsSync(join(out, 'SKILL.md')), true);
    assert.equal(existsSync(join(out, 'scripts', 'run.sh')), true);
    assert.equal(existsSync(join(out, 'pkg-1.0')), false, 'top folder must be stripped');

    const skill = await validateSkillDir(out, { ...GITHUB_CONTEXT, subpath: null });
    assert.equal(skill.name, 'packed-skill');
    assert.equal(skill.id, 'acme/packed-skill');
  });
});

describe('fetchSkill (online)', { skip: SKIP_NETWORK ? 'SKILLPROOF_SKIP_NETWORK=1' : false }, () => {
  test('fetches anthropics/skills/skills/pdf', async () => {
    const res = await fetchSkill('anthropics/skills/skills/pdf');
    try {
      const { skill } = res;
      assert.equal(skill.id, 'anthropics/pdf');
      assert.equal(skill.name, 'pdf');
      assert.equal(skill.owner, 'anthropics');
      assert.equal(skill.repo, 'skills');
      assert.equal(skill.subpath, 'skills/pdf');
      assert.equal(skill.source, 'github');
      assert.ok(skill.ref && skill.ref.length > 0);
      assert.match(skill.sourceUrl ?? '', /^https:\/\/github\.com\/anthropics\/skills\/tree\/.+\/skills\/pdf$/);
      assert.ok(skill.files.some((f) => f.path === 'SKILL.md'));
      assert.ok(skill.files.length > 1);
      assert.ok(skill.meta.description.length > 20);
      assert.ok(existsSync(skill.dir));
    } finally {
      const dir = res.skill.dir;
      await res.cleanup();
      assert.equal(existsSync(dir), false, 'cleanup must remove the temp folder');
    }
  });

  test('fetches obra/superpowers/skills/brainstorming with an explicit ref', async () => {
    const res = await fetchSkill('obra/superpowers/skills/brainstorming', { ref: 'main' });
    try {
      assert.equal(res.skill.id, 'obra/brainstorming');
      assert.equal(res.skill.name, 'brainstorming');
      assert.equal(res.skill.subpath, 'skills/brainstorming');
      assert.equal(res.skill.ref, 'main');
    } finally {
      await res.cleanup();
    }
  });

  test('lists candidates for a multi-skill repository', async () => {
    await assert.rejects(fetchSkill('obra/superpowers'), (err: unknown) => {
      assert.ok(err instanceof SkillFormatError);
      assert.match(err.message, /skills in obra\/superpowers\. Pick one/);
      assert.match(err.hint ?? '', /obra\/superpowers\/skills\/brainstorming/);
      return true;
    });
  });

  test('reports a missing repository and a missing ref', async () => {
    await assert.rejects(fetchSkill('anthropics/definitely-not-a-repo-xyz-12345'), (err: unknown) => {
      assert.ok(err instanceof FetchError);
      assert.match(err.message, /not found on GitHub/);
      return true;
    });
    await assert.rejects(fetchSkill('anthropics/skills/skills/pdf@no-such-ref-xyz-123'), (err: unknown) => {
      assert.ok(err instanceof FetchError);
      assert.match(err.message, /Ref "no-such-ref-xyz-123" was not found/);
      return true;
    });
  });
});
