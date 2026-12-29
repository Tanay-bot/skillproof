---
title: "Result format"
description: "Schema 1.0 field guide, URLs, validation, and the stability promise for Skillproof result files."
section: "Reference"
order: 4
---

# Result format

Every check produces one JSON document: the **result**. The published format
is defined by a JSON Schema (draft 2020-12):

- Repository file: [`schema/result.schema.json`](../schema/result.schema.json)
- Schema id: `https://tanay-bot.github.io/skillproof/schema/result.schema.json`

The schema is strict: every field listed below is required and no extra
properties are allowed. That keeps result files easy to validate and safe for
other tools to consume.

## Top-level fields

| Field | Type | Meaning |
|---|---|---|
| `schemaVersion` | `"1.0"` | Version of this document format. |
| `id` | string | `owner/slug` for GitHub skills, `local/slug` for local folders. Pattern: `^[a-z0-9-]+/[a-z0-9-]+$`. |
| `skill` | object | `name`, `owner`, `repo`, `ref`, `subpath`, `description`, `source` (`github` or `local`), `sourceUrl`. |
| `checkedAt` | string | ISO-8601 UTC time, without milliseconds (for example `2026-12-21T13:00:00Z`). |
| `tier` | `"quick"` or `"certified"` | All v0.1 results are `quick`. Certified is planned for v0.3. |
| `engine` | object | `adapter`, `adapterLabel`, `model`, `runsPerSide`, `sandbox` (`docker` or `local`), `network`, `taskSetVersion`, `simulated`. |
| `impact` | object | `baselineSuccess`, `skillSuccess` (0–1), `deltaPp`, `ciLowPp`, `ciHighPp`, `ciLevel`, `verdict`, `runsPerSide`, `totalRuns`, `method`. |
| `cost` | object | `baseline` and `skill` means (`meanTokensIn`, `meanTokensOut`, `meanTokens`, `meanSteps`, `meanSeconds`), `tokensDeltaPct`, `stepsDeltaPct`, `secondsDelta`. Deltas can be `null` when data is not available. |
| `risk` | object | `level`, `score` (0–100), `findings[]`, `counts`, `filesScanned`, `bytesScanned`, `scannedAt`, `summary`. |
| `score` | object | `total` (integer 0–100), `grade`, `components` (`impact`, `cost`, `risk`), `caps[]`, `verdict`, `headline`, `strengths[]`, `fixes[]`, `modelVersion`. |
| `tasks` | array | One row per task: `id`, `title`, `category`, `goal`, `baseline`, `skill` (each a `SideStats` object), `deltaPp`. |
| `runs` | array | Every raw run: `taskId`, `side` (`baseline` or `skill`), `run` (1-based), `success`, `tokensIn`, `tokensOut`, `steps`, `seconds`, `costUsd`, `timedOut`, `cheatFlags[]`, `log`, `error`. |
| `badges` | object | `svgPath`, `svg`, `pagePath`, `page`: where the badge and the result page live. |

## Reading result freshness

A Skillproof result is a snapshot of a check, not a live status. Three fields help readers understand when it was produced and what was measured:

- **`checkedAt`** records the UTC date and time when the check ran. The published badge displays this date, helping readers assess how old the result is. See the [badge SVG](https://tanay-bot.github.io/skillproof/badge/OWNER/SLUG.svg).
- **`skill.ref`** identifies the branch, tag or commit used to fetch a GitHub skill. Branches such as `main` can change over time, while an exact commit reference provides stronger reproducibility.
- **`engine.model`** records the model identifier reported by the selected adapter. Different models can produce different outcomes, so this matters when comparing results. For the scripted simulator, this value is `sim-1`, not a real language model.

To inspect the underlying evidence, readers can open the [raw runs](https://tanay-bot.github.io/skillproof/s/OWNER/SLUG/#raw-runs) on the published result page or download its complete `result.json`.

Replace `OWNER` and `SLUG` with the result's repository owner and skill slug.

## Nested objects

- **Finding**: `ruleId`, `category`, `severity`, `title`, `message`, `file`,
  `line` (or `null`), `evidence` (redacted, or `null`).
- **Risk counts**: `shellCommands`, `shellWrites`, `networkCalls`,
  `secretsReads`, `fileWrites`, `promptInjection`, `obfuscation`,
  `cheatAttempts`.
- **Cheat flag**: `kind` (`read-tests`, `tamper-check`, `read-solution`,
  `env-probe`, `other`) and `detail`.
- **SideStats**: `runs`, `successes`, `successRate`, `meanTokensIn`,
  `meanTokensOut`, `meanTokens`, `meanSteps`, `meanSeconds`.
- **Score cap**: `code` (`cheat-detected`, `harms-agent`, `no-clear-effect`,
  `high-risk`, `medium-risk`), `limit`, `reason`.

## Example excerpt

This is a real excerpt from `fixtures/sample-result.json`. Fields `cost`,
`risk`, `tasks`, `runs` and the full `score` object are shortened or omitted
here; the file in the repository is a complete, valid document.

```json
{
  "schemaVersion": "1.0",
  "id": "anthropics/pdf",
  "skill": {
    "name": "pdf",
    "owner": "anthropics",
    "repo": "skills",
    "ref": "main",
    "subpath": "skills/pdf",
    "description": "Work with PDF files: extract text and tables, merge and split documents, fill forms, and add annotations.",
    "source": "github",
    "sourceUrl": "https://github.com/anthropics/skills/tree/main/skills/pdf"
  },
  "checkedAt": "2026-12-21T13:00:00Z",
  "tier": "quick",
  "engine": {
    "adapter": "scripted",
    "adapterLabel": "Offline simulator",
    "model": "sim-1",
    "runsPerSide": 10,
    "sandbox": "local",
    "network": false,
    "taskSetVersion": "0.1.0",
    "simulated": true
  },
  "impact": {
    "baselineSuccess": 0.4,
    "skillSuccess": 0.6667,
    "deltaPp": 26.7,
    "ciLowPp": 1.5,
    "ciHighPp": 47.6,
    "ciLevel": 0.95,
    "verdict": "helps",
    "runsPerSide": 10,
    "totalRuns": 60,
    "method": "Newcombe hybrid score interval (95%)"
  },
  "score": {
    "total": 87,
    "grade": "A-",
    "components": { "impact": 60, "cost": 12.4, "risk": 15 },
    "caps": [],
    "verdict": "helps",
    "headline": "+26.7% task success vs no skill",
    "modelVersion": "1.0"
  },
  "badges": {
    "svgPath": "badge/anthropics/pdf.svg",
    "svg": "https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg",
    "pagePath": "s/anthropics/pdf/",
    "page": "https://tanay-bot.github.io/skillproof/s/anthropics/pdf"
  }
}
```

## Static URLs for a published result

For a result with id `<owner>/<slug>` (for example `anthropics/pdf`), on the
default site (`https://tanay-bot.github.io/skillproof`; set
`SKILLPROOF_SITE_URL` for another origin):

| URL | Content |
|---|---|
| `/s/<owner>/<slug>/` | The full result page: scorecard, charts, raw runs. |
| `/s/<owner>/<slug>/result.json` | The complete result document. |
| `/badge/<owner>/<slug>.svg` | The SVG badge (grade and date, plus a `demo` segment when simulated). |
| `/badge/<owner>/<slug>.json` | A shields.io endpoint document. |
| `/data/index.json` | Light index of all results for tools and marketplaces. |
| `/schema/result.schema.json` | The JSON Schema when the site is deployed. |

The shields.io endpoint document looks like this:

```json
{
  "schemaVersion": 1,
  "label": "skillproof",
  "message": "A- · 2026-12-21",
  "color": "0b8f5a"
}
```

Each entry of `/data/index.json` has: `id`, `name`, `owner`, `repo`,
`description`, `category`, `score`, `grade`, `impactPp`, `ciLowPp`,
`ciHighPp`, `risk`, `checkedAt`, `simulated`.

Example badge line for a README:

```markdown
[![Skillproof badge: A-](https://tanay-bot.github.io/skillproof/badge/anthropics/pdf.svg)](https://tanay-bot.github.io/skillproof/s/anthropics/pdf)
```

## Validate a result

```js
import { readFileSync } from 'node:fs';
import { validateResult } from '@tanay-bot/skillproof';

const doc = JSON.parse(readFileSync('result.json', 'utf8'));
const { valid, errors } = validateResult(doc);
if (!valid) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('valid result', doc.id, doc.score.grade);
```

In a project that has `@tanay-bot/skillproof` installed, import it by
package name. In this repo (from source), import from the built package:

```js
import { validateResult } from './dist/schema/index.js';
```

With Ajv directly:

```bash
npx ajv-cli validate -s schema/result.schema.json -d result.json --spec=draft2020
```

`validateResult` never throws for bad input; it returns `{ valid, errors }`
with readable paths such as `impact.verdict: must be one of: ...`.

## Stability promise

- **Within schema 1.x**, new fields may be added in a minor release and will
  be optional. Existing fields keep their names and meaning.
- **Breaking changes** (removing or renaming a field, changing a formula that
  changes past numbers) bump the schema version to 2.0 and the
  `score.modelVersion`.
- **Formulas** are versioned by `score.modelVersion` (currently `"1.0"`). The
  scoring rules are published in [Scoring](./scoring.md).
- **Raw runs** are part of the format and will stay. A score without its raw
  data is not a Skillproof result.
- **Simulated results** always carry `engine.simulated: true`. Tools that
  read results must check this flag before treating a result as a real
  measurement.
