#!/usr/bin/env bash
set -euo pipefail
cat > src/dates.mjs <<'JS_EOF'
/**
 * Returns the whole number of days from aIso to bIso (bIso minus aIso).
 * The range is exclusive of the start date: daysBetween('2026-01-01', '2026-01-02') is 1.
 * The result is negative when bIso is earlier than aIso.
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
 * Moves isoDate by n business days. Only Monday to Friday are counted;
 * Saturday and Sunday are skipped. A negative n moves backwards in time,
 * and n = 0 returns the same date unchanged.
 * @param {string} isoDate - Date as YYYY-MM-DD.
 * @param {number} n - Number of business days to add (may be negative).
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
 * Returns true when a year is a leap year under the Gregorian rule:
 * every year divisible by 4 is a leap year, except years divisible by 100,
 * which are leap years only when they are also divisible by 400.
 * For example, 2024 and 2000 are leap years; 1900 and 2100 are not.
 * @param {number} year - Full year, for example 2026.
 * @returns {boolean}
 */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
JS_EOF
