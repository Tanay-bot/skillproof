#!/usr/bin/env bash
set -euo pipefail
cat > CHANGELOG.md <<'MD_EOF'
# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Added a `--dry-run` flag to `bin/deploy.mjs`. It prints a dry-run message and applies no changes.

### Changed
- The default deploy timeout (`DEPLOY_TIMEOUT`) is now 60 seconds, up from 30 seconds.

### Fixed
- Fixed a crash when the config file is empty: `loadConfig` now returns `{}` for blank input.

### Removed
- Removed the `--legacy` flag from `bin/deploy.mjs`.

## [1.4.0] - 2026-11-02

### Added
- Initial public release.
MD_EOF
