/* Skillproof site.js — vanilla, no dependencies.
   - Copy buttons (commands, code blocks, badge snippets)
   - Leaderboard filters, sort, URL state (progressive enhancement over the server-rendered table)
   - Mobile navigation details behaviour
*/
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Copy buttons                                                        */
  /* ------------------------------------------------------------------ */
  var copyTimers = new WeakMap();
  var copyLabels = new WeakMap();

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        },
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('[data-copy]') : null;
    if (!btn) return;
    var text = btn.getAttribute('data-copy') || '';
    if (!copyLabels.has(btn)) copyLabels.set(btn, btn.textContent || 'Copy');
    copyText(text).then(function (ok) {
      var previous = copyTimers.get(btn);
      if (previous) clearTimeout(previous);
      btn.textContent = ok ? 'Copied' : 'Copy failed';
      btn.classList.toggle('is-copied', ok);
      var timer = setTimeout(function () {
        btn.textContent = copyLabels.get(btn) || 'Copy';
        btn.classList.remove('is-copied');
        copyTimers.delete(btn);
      }, 1600);
      copyTimers.set(btn, timer);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Mobile navigation                                                   */
  /* ------------------------------------------------------------------ */
  document.addEventListener('click', function (event) {
    var nav = document.querySelector('details.mobile-nav');
    if (!nav) return;
    if (event.target.closest && event.target.closest('.mobile-nav-panel a')) {
      nav.open = false;
      return;
    }
    if (nav.open && !nav.contains(event.target)) nav.open = false;
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var nav = document.querySelector('details.mobile-nav');
    if (nav && nav.open) {
      nav.open = false;
      var summary = nav.querySelector('summary');
      if (summary) summary.focus();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Leaderboard                                                         */
  /* ------------------------------------------------------------------ */
  var dataEl = document.getElementById('lb-data');
  var tbody = document.getElementById('lb-body');
  if (!dataEl || !tbody) return;

  var rows = [];
  try {
    rows = JSON.parse(dataEl.textContent || '[]');
  } catch (err) {
    rows = [];
  }
  if (!Array.isArray(rows) || rows.length === 0) return;

  /* The generator sets this meta value when the site is served from a subpath. */
  var baseMeta = document.querySelector('meta[name="skillproof-base"]');
  var basePath = (baseMeta && baseMeta.getAttribute('content')) || '';

  var form = document.getElementById('lb-controls');
  var qInput = document.getElementById('lb-q');
  var agentSelect = document.getElementById('lb-agent');
  var riskSelect = document.getElementById('lb-risk');
  var sortSelect = document.getElementById('lb-sort');
  var countEl = document.getElementById('lb-count');
  var resetBtn = document.getElementById('lb-reset');
  var table = document.getElementById('lb-table');
  if (!form || !qInput || !agentSelect || !riskSelect || !sortSelect || !table) return;

  var chips = Array.prototype.slice.call(document.querySelectorAll('.lb-chips .chip'));
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll('.th-sort[data-sort]'));
  var sortHeaders = Array.prototype.slice.call(document.querySelectorAll('th[data-col]'));

  var DEFAULTS = { q: '', category: 'all', agent: 'all', risk: 'all', sort: 'impact' };
  var SORTS = ['impact', 'score', 'cost', 'newest'];
  var RISKS = ['LOW', 'MEDIUM', 'HIGH'];
  var CATEGORIES = chips.map(function (c) {
    return c.getAttribute('data-category') || 'all';
  });
  var AGENTS = Array.prototype.slice.call(agentSelect.options).map(function (o) {
    return o.value;
  });

  var state = { q: DEFAULTS.q, category: DEFAULTS.category, agent: DEFAULTS.agent, risk: DEFAULTS.risk, sort: DEFAULTS.sort };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var key in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, key)) node.setAttribute(key, String(attrs[key]));
    }
    return node;
  }

  function round1(value) {
    var r = Math.round((value + Number.EPSILON) * 10) / 10;
    return Object.is(r, -0) ? 0 : r;
  }

  function signed(value) {
    var r = round1(value);
    var abs = Math.abs(r);
    var body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace(/0+$/, '').replace(/\.$/, '');
    if (r > 0) return '+' + body;
    if (r < 0) return '-' + body;
    return '0';
  }

  function pp(value) {
    var s = signed(value);
    return s === '0' ? '0 pp' : s + ' pp';
  }

  function truncate(text, max) {
    var str = String(text || '');
    if (str.length <= max) return str;
    return str.slice(0, max - 1).trimEnd() + '\u2026';
  }

  function dateOnly(iso) {
    return String(iso || '').slice(0, 10);
  }

  function gradeColor(grade) {
    if (grade.charAt(0) === 'A') return '#0B8F5A';
    if (grade.charAt(0) === 'B') return '#1F5FBF';
    if (grade.charAt(0) === 'C') return '#B45309';
    if (grade.charAt(0) === 'D') return '#C2410C';
    return '#C0392B';
  }

  /* Mirrors ciBarSvg() from site/lib/charts.ts (width 156, no axis). */
  function ciBar(row) {
    var width = 156;
    var height = 28;
    var x0 = 8;
    var x1 = width - 8;
    var zeroX = (x0 + x1) / 2;
    var half = (x1 - x0) / 2;
    var domain = 40;
    var cy = 14;
    function xFor(v) {
      var c = Math.max(-domain, Math.min(domain, v));
      return zeroX + (c / domain) * half;
    }
    var dx = xFor(row.impactPp);
    var lx = xFor(row.ciLowPp);
    var hx = xFor(row.ciHighPp);
    var color = row.impactPp >= 0 ? '#0B8F5A' : '#C0392B';
    var label =
      'Impact ' + signed(row.impactPp) + ' percentage points, 95% interval ' + signed(row.ciLowPp) + ' to ' + signed(row.ciHighPp);

    var svg = svgEl('svg', {
      class: 'ci-bar',
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 ' + width + ' ' + height,
      width: width,
      height: height,
      role: 'img',
      'aria-label': label,
    });
    var title = svgEl('title', {});
    title.textContent = label;
    svg.appendChild(title);
    svg.appendChild(svgEl('line', { x1: zeroX, y1: cy - 10, x2: zeroX, y2: cy + 10, stroke: '#10151B', 'stroke-opacity': '0.5', 'stroke-width': 1 }));
    var bx = Math.min(zeroX, dx);
    var bw = Math.max(1.5, Math.abs(dx - zeroX));
    svg.appendChild(svgEl('rect', { x: bx.toFixed(1), y: cy - 3.5, width: bw.toFixed(1), height: 7, fill: color, 'fill-opacity': '0.85' }));
    svg.appendChild(svgEl('line', { x1: lx.toFixed(1), y1: cy, x2: hx.toFixed(1), y2: cy, stroke: '#10151B', 'stroke-width': 1.6 }));
    svg.appendChild(svgEl('line', { x1: lx.toFixed(1), y1: cy - 6, x2: lx.toFixed(1), y2: cy + 6, stroke: '#10151B', 'stroke-width': 1.6 }));
    svg.appendChild(svgEl('line', { x1: hx.toFixed(1), y1: cy - 6, x2: hx.toFixed(1), y2: cy + 6, stroke: '#10151B', 'stroke-width': 1.6 }));
    if (row.ciLowPp < -domain) {
      svg.appendChild(svgEl('path', { d: 'M' + (x0 + 6) + ' ' + (cy - 4) + ' L' + x0 + ' ' + cy + ' L' + (x0 + 6) + ' ' + (cy + 4) + ' Z', fill: '#10151B' }));
    }
    if (row.ciHighPp > domain) {
      svg.appendChild(svgEl('path', { d: 'M' + (x1 - 6) + ' ' + (cy - 4) + ' L' + x1 + ' ' + cy + ' L' + (x1 - 6) + ' ' + (cy + 4) + ' Z', fill: '#10151B' }));
    }
    svg.appendChild(svgEl('circle', { cx: dx.toFixed(1), cy: cy, r: 2.6, fill: '#10151B' }));
    return svg;
  }

  function buildRow(row, rank) {
    var tr = el('tr', 'lb-row');
    tr.setAttribute('data-id', row.id);
    tr.setAttribute('data-href', basePath + '/s/' + row.path + '/');

    var tdRank = el('td', 'lb-rank mono', String(rank).padStart(2, '0'));
    tdRank.setAttribute('data-label', 'Rank');

    var tdSkill = el('td', 'lb-skill');
    tdSkill.setAttribute('data-label', 'Skill');
    var a = el('a', 'lb-name', row.name);
    a.href = basePath + '/s/' + row.path + '/';
    tdSkill.appendChild(a);
    if (row.simulated) {
      tdSkill.appendChild(document.createTextNode(' '));
      var demo = el('span', 'mini-demo', 'demo');
      demo.title = 'Simulated preview';
      tdSkill.appendChild(demo);
    }
    tdSkill.appendChild(el('span', 'lb-owner', (row.owner || 'local') + (row.repo ? '/' + row.repo : '')));
    tdSkill.appendChild(el('span', 'lb-desc', truncate(row.description, 110)));

    var tdCat = el('td', 'lb-cat');
    tdCat.setAttribute('data-label', 'Category');
    tdCat.appendChild(el('span', 'tag', row.category));

    var tdImpact = el('td', 'lb-impact');
    tdImpact.setAttribute('data-label', 'Impact');
    var inner = el('div', 'lb-impact-inner');
    inner.appendChild(ciBar(row));
    var textWrap = el('span', 'lb-impact-text');
    var deltaCls = row.impactPp > 0 ? 'delta delta-up' : row.impactPp < 0 ? 'delta delta-down' : 'delta';
    textWrap.appendChild(el('b', deltaCls, pp(row.impactPp)));
    textWrap.appendChild(el('span', 'lb-ci', '95% CI ' + pp(row.ciLowPp) + ' to ' + pp(row.ciHighPp)));
    inner.appendChild(textWrap);
    tdImpact.appendChild(inner);

    var tdScore = el('td', 'lb-score');
    tdScore.setAttribute('data-label', 'Score');
    tdScore.appendChild(el('span', 'score-num', row.score));
    tdScore.appendChild(document.createTextNode(' '));
    var chip = el('span', 'grade-chip', row.grade);
    chip.style.setProperty('--grade-color', gradeColor(String(row.grade)));
    tdScore.appendChild(chip);

    var tdRisk = el('td', 'lb-risk');
    tdRisk.setAttribute('data-label', 'Risk');
    var pill = el('span', 'pill risk-' + String(row.risk).toLowerCase());
    var dot = el('span', 'dot');
    dot.setAttribute('aria-hidden', 'true');
    pill.appendChild(dot);
    pill.appendChild(document.createTextNode(String(row.risk)));
    tdRisk.appendChild(pill);

    var tdDate = el('td', 'lb-date');
    tdDate.setAttribute('data-label', 'Checked');
    var time = el('time', '', dateOnly(row.checkedAt));
    time.setAttribute('datetime', String(row.checkedAt));
    tdDate.appendChild(time);

    tr.appendChild(tdRank);
    tr.appendChild(tdSkill);
    tr.appendChild(tdCat);
    tr.appendChild(tdImpact);
    tr.appendChild(tdScore);
    tr.appendChild(tdRisk);
    tr.appendChild(tdDate);
    return tr;
  }

  function emptyRow() {
    var tr = el('tr', 'lb-empty-row');
    var td = el('td', '');
    td.colSpan = 7;
    var box = el('div', 'lb-empty');
    box.appendChild(el('p', 'eyebrow eyebrow-tight', 'No matches'));
    box.appendChild(el('h2', '', 'No skills match these filters.'));
    box.appendChild(el('p', '', 'Try a different search, category, agent or risk level.'));
    var btn = el('button', 'btn btn-primary', 'Reset filters');
    btn.type = 'button';
    btn.setAttribute('data-reset', '');
    box.appendChild(btn);
    td.appendChild(box);
    tr.appendChild(td);
    return tr;
  }

  var sorters = {
    impact: function (a, b) {
      return b.impactPp - a.impactPp || b.score - a.score || a.id.localeCompare(b.id);
    },
    score: function (a, b) {
      return b.score - a.score || b.impactPp - a.impactPp || a.id.localeCompare(b.id);
    },
    cost: function (a, b) {
      return b.costScore - a.costScore || b.score - a.score || a.id.localeCompare(b.id);
    },
    newest: function (a, b) {
      return String(b.checkedAt).localeCompare(String(a.checkedAt)) || b.score - a.score || a.id.localeCompare(b.id);
    },
  };

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.agent !== 'all' && r.adapter !== state.agent) return false;
      if (state.risk !== 'all' && r.risk !== state.risk) return false;
      if (q) {
        var hay = (r.name + ' ' + (r.owner || '') + ' ' + (r.repo || '') + ' ' + (r.description || '') + ' ' + r.id).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    list.sort(sorters[state.sort] || sorters.impact);
    return list;
  }

  function isDirty() {
    return (
      state.q.trim() !== DEFAULTS.q ||
      state.category !== DEFAULTS.category ||
      state.agent !== DEFAULTS.agent ||
      state.risk !== DEFAULTS.risk ||
      state.sort !== DEFAULTS.sort
    );
  }

  function syncControls() {
    if (qInput.value !== state.q) qInput.value = state.q;
    if (agentSelect.value !== state.agent) agentSelect.value = state.agent;
    if (riskSelect.value !== state.risk) riskSelect.value = state.risk;
    if (sortSelect.value !== state.sort) sortSelect.value = state.sort;
    chips.forEach(function (chip) {
      var active = (chip.getAttribute('data-category') || 'all') === state.category;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncSortHeaders() {
    sortHeaders.forEach(function (th) {
      var col = th.getAttribute('data-col');
      var active = col === state.sort;
      th.setAttribute('aria-sort', active ? 'descending' : 'none');
      var arrow = th.querySelector('.th-arrow');
      if (arrow) arrow.textContent = active ? '\u2193' : '';
    });
  }

  function syncReset() {
    if (resetBtn) resetBtn.hidden = !isDirty();
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState) return;
    var params = new URLSearchParams();
    if (state.q.trim() !== '') params.set('q', state.q.trim());
    if (state.category !== 'all') params.set('category', state.category);
    if (state.agent !== 'all') params.set('agent', state.agent);
    if (state.risk !== 'all') params.set('risk', state.risk);
    if (state.sort !== 'impact') params.set('sort', state.sort);
    var query = params.toString();
    var url = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
    try {
      window.history.replaceState(null, '', url);
    } catch (err) {
      /* ignore */
    }
  }

  function readUrl() {
    var params = new URLSearchParams(window.location.search);
    var q = params.get('q') || '';
    var category = params.get('category') || 'all';
    var agent = params.get('agent') || 'all';
    var risk = params.get('risk') || 'all';
    var sort = params.get('sort') || 'impact';
    state.q = q;
    state.category = CATEGORIES.indexOf(category) !== -1 ? category : 'all';
    state.agent = AGENTS.indexOf(agent) !== -1 ? agent : 'all';
    state.risk = RISKS.indexOf(risk) !== -1 ? risk : 'all';
    state.sort = SORTS.indexOf(sort) !== -1 ? sort : 'impact';
  }

  function render() {
    var list = filtered();
    var frag = document.createDocumentFragment();
    if (list.length === 0) {
      frag.appendChild(emptyRow());
    } else {
      list.forEach(function (row, index) {
        frag.appendChild(buildRow(row, index + 1));
      });
    }
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    tbody.appendChild(frag);

    if (countEl) {
      var total = rows.length;
      var label;
      if (list.length === total && !isDirty()) {
        label = 'Showing all ' + total + (total === 1 ? ' skill' : ' skills');
      } else {
        label = 'Showing ' + list.length + ' of ' + total + (total === 1 ? ' skill' : ' skills');
      }
      countEl.textContent = label;
    }
    syncSortHeaders();
    syncReset();
  }

  function update() {
    render();
    syncUrl();
  }

  function resetState() {
    state.q = DEFAULTS.q;
    state.category = DEFAULTS.category;
    state.agent = DEFAULTS.agent;
    state.risk = DEFAULTS.risk;
    state.sort = DEFAULTS.sort;
    syncControls();
    update();
    if (qInput) qInput.focus();
  }

  qInput.addEventListener('input', function () {
    state.q = qInput.value;
    update();
  });

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var value = chip.getAttribute('data-category') || 'all';
      state.category = value;
      syncControls();
      update();
    });
  });

  agentSelect.addEventListener('change', function () {
    state.agent = agentSelect.value;
    update();
  });
  riskSelect.addEventListener('change', function () {
    state.risk = riskSelect.value;
    update();
  });
  sortSelect.addEventListener('change', function () {
    state.sort = SORTS.indexOf(sortSelect.value) !== -1 ? sortSelect.value : 'impact';
    update();
  });

  sortButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var value = btn.getAttribute('data-sort') || 'impact';
      if (SORTS.indexOf(value) === -1) return;
      state.sort = value;
      syncControls();
      update();
    });
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', resetState);
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
  });

  tbody.addEventListener('click', function (event) {
    var reset = event.target.closest ? event.target.closest('[data-reset]') : null;
    if (reset) {
      resetState();
      return;
    }
    if (event.target.closest && event.target.closest('a, button, summary, details')) return;
    var tr = event.target.closest ? event.target.closest('tr[data-href]') : null;
    if (tr) window.location.href = tr.getAttribute('data-href');
  });

  window.addEventListener('popstate', function () {
    readUrl();
    syncControls();
    render();
  });

  readUrl();
  syncControls();
  syncSortHeaders();
  syncReset();
  // The server already rendered the default order; only re-render when the URL asks for something else.
  if (isDirty() || window.location.search) render();
})();
