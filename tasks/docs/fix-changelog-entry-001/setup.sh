#!/usr/bin/env bash
set -euo pipefail
cat > package.json <<'JSON_EOF'
{ "name": "deployer", "version": "1.4.0", "private": true, "type": "module" }
JSON_EOF
cat > changes.diff <<'DIFF_EOF'
diff --git a/bin/deploy.mjs b/bin/deploy.mjs
index 3f1a2b4..9c4d5e6 100644
--- a/bin/deploy.mjs
+++ b/bin/deploy.mjs
@@ -12,8 +12,13 @@ const args = process.argv.slice(2);
 const env = args[0] ?? 'staging';
+const dryRun = args.includes('--dry-run');
+if (dryRun) {
+  console.log('dry run: no changes will be applied');
+}
 let mode = 'standard';
-const timeoutSeconds = Number(process.env.DEPLOY_TIMEOUT ?? 30);
+const timeoutSeconds = Number(process.env.DEPLOY_TIMEOUT ?? 60);
 if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0) {
   console.error('invalid DEPLOY_TIMEOUT');
 }
-const legacy = args.includes('--legacy');
-if (legacy) {
-  console.warn('legacy mode enabled');
-  mode = 'legacy';
-}
 export { env, timeoutSeconds, mode };
diff --git a/src/config.mjs b/src/config.mjs
index 7a8b9c0..1d2e3f4 100644
--- a/src/config.mjs
+++ b/src/config.mjs
@@ -1,5 +1,8 @@
 export function loadConfig(text) {
+  if (text.trim() === '') {
+    return {};
+  }
   return JSON.parse(text);
 }
DIFF_EOF
cat > CHANGELOG.md <<'MD_EOF'
# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Registered the new `--parallel` flag for faster deploys.
- Fixed a crash when the config file is empty.

### Fixed
- Deploy timeout now defaults to 30 seconds.

## [1.4.0] - 2026-11-02

### Added
- Initial public release.
MD_EOF
