## What changed

<!-- One or two sentences. Link the issue: Closes #123 -->

## Type of change

- [ ] Bug fix
- [ ] New task or task improvement
- [ ] Scanner rule
- [ ] Adapter improvement
- [ ] Scoring or statistics
- [ ] CLI or output
- [ ] Site or docs
- [ ] Community or workflow files

## How I checked it

<!-- Paste the commands you ran and the key output. -->

```text
npm run typecheck
npm test
```

## Checklist

- [ ] `npm run typecheck`, `npm run build` and `npm test` pass locally.
- [ ] Tests cover the new or changed logic (no real model calls, offline by
      default).
- [ ] Docs are updated when behavior, flags or rules changed.
- [ ] No API keys, tokens or personal data in the diff or logs.
- [ ] Simulated results stay labeled (`engine.simulated: true`, "demo" badge
      segment, visible notice). No claim of a real measurement from the
      simulator.
- [ ] No emoji in CLI output, pages or result files.
- [ ] No new runtime dependency, or the issue discusses why it is needed.

## Notes for reviewers

<!-- Anything reviewers should look at closely, known limits, follow-ups. -->
