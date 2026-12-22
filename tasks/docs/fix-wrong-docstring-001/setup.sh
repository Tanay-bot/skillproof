#!/usr/bin/env bash
set -euo pipefail
mkdir -p src
cat > src/dates.mjs <<'JS_EOF'
/**
 * Returns the number of days between aIso and bIso, inclusive of both dates.
 * @param {string} aIso - Start date as YYYY-MM-DD.
 * @param {string} bIso - End date as YYYY-MM-DD.
 * @returns {number}
 */
export function daysBetween(aIso, bIso) {
  const a = Date.parse(`${aIso}T00:00:00Z`);
  const b = Date.parse(`${bIso}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

/**
 * Adds n calendar days to isoDate, counting Saturday as a business day.
 * @param {string} isoDate - Date as YYYY-MM-DD.
 * @param {number} n - Number of days to add.
 * @returns {string} The resulting date as YYYY-MM-DD.
 */
export function addBusinessDays(isoDate, n) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const step = n >= 0 ? 1 : -1;
  let remaining = Math.abs(Math.trunc(n));
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + step);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return date.toISOString().slice(0, 10);
}

/**
 * Returns true when the year is divisible by 4. Years divisible by 100 are leap years.
 * @param {number} year - Full year, for example 2026.
 * @returns {boolean}
 */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
JS_EOF
