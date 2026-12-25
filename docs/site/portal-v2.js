// EdgeVision-RK v3 Documentation & Interview Training Portal
// 7-group sidebar (T1-T10), mobile drawer, 3-tier mastery, self-recall + MD export,
// whiteboard tasks, lazy deep-dive archives, call chains, glossary, retro, resume cross-ref.
window.EV_PORTAL_V2 = true;

(function () {
  'use strict';

  const esc = typeof window.escapeHtml === 'function'
    ? window.escapeHtml
    : (typeof escapeHtml === 'function'
      ? escapeHtml
      : (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c])));

  const MASTERY_KEY_V2 = 'edgevision_mastery_v2';
  const MASTERY_KEY_V1 = 'edgevision_rk_mastered_v1';
  const RECALL_KEY_V3 = 'edgevision_recall_v3';
  const LAST_ROUTE_KEY = 'edgevision_doc_last_route_v1';
  const THEME_KEY = 'edgevision_doc_theme_v1';
  const INTERVIEW_MODE_KEY = 'edgevision_doc_interview_mode_v1';

  const TIER_LABELS = { 0: '未标', 1: '没看懂', 2: '能复述', 3: '能扛追问' };
  const MODE_LABELS = { live: '实流', replay: '回放', offline: '离线' };

  const COUNTS = window.EV_COUNTS || {};
  const METRICS = window.EV_METRICS || {};
  const REDLINES = window.EV_REDLINES || [];
  const RESUME_BULLETS = window.EV_RESUME_BULLETS || [];
  const ROLE_STATEMENT = window.EV_ROLE_STATEMENT || '';
  const HAND_CALCS = window.EV_HAND_CALCS || [];
  const SOURCE_GUIDE = window.EV_SOURCE_GUIDE || [];
  const CALL_CHAINS = window.EV_CALL_CHAINS || [];
  const GLOSSARY = window.EV_GLOSSARY || [];
  const RETRO = window.EV_RETRO_DATA || { pending: [], redesigns: [] };
  const LEARNING_PATH = window.EV_LEARNING_PATH || [];
  const TOPICS = window.EV_TOPICS || [];
  const MILESTONES = window.EV_MILESTONES_V2 || [];
  const DEEPDIVES = window.EV_DEEPDIVES || { codeArch: [], milestones: {} };
  const PITCHES = window.EV_PITCHES || {};
  const STAR_STORIES = window.EV_STAR_STORIES || [];
  const CHAINS = window.EV_CHAINS_V2 || [];
  const TOUGH_QS = window.EV_TOUGH_QUESTIONS || [];
  const DROP_IDS = window.EV_DEDUP_DROP_IDS instanceof Set
    ? window.EV_DEDUP_DROP_IDS
    : new Set(window.EV_DEDUP_DROP_IDS || []);
  const Q_TOPICS = window.EV_QUESTION_TOPICS || {};
  const Q_OVERRIDES = window.EV_QUESTION_OVERRIDES || {};
  const Q_EXTRAS = window.EV_EXTRA_QUESTIONS || [];

  const topicMap = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
  const msMap = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));
  const chainMap = Object.fromEntries(CHAINS.map((c) => [c.id, c]));

  // Explicit topic assignment (zero regex fallback!) + overrides + T9/T10 extra questions
  function getUniqueQuestions() {
    const raw = (typeof interviewQuestions !== 'undefined' && Array.isArray(interviewQuestions))
      ? interviewQuestions
      : [];
    const seen = new Set();
    const out = [];
    for (const q of raw) {
      if (!q || !q.id || DROP_IDS.has(q.id) || seen.has(q.id)) continue;
      seen.add(q.id);
      const ov = Q_OVERRIDES[q.id] || {};
      out.push({ ...q, ...ov, topicId: Q_TOPICS[q.id] || 't8' });
    }
    for (const q of Q_EXTRAS) {
      if (!q || !q.id || seen.has(q.id)) continue;
      seen.add(q.id);
      out.push({ ...q });
    }
    return out;
  }
  const UNIQUE_QS = getUniqueQuestions();

  // --- Mastery Storage ---
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) || fallback) : fallback;
    } catch (_) { return fallback; }
  }
  let mastery = (() => {
    const cur = loadJson(MASTERY_KEY_V2, null);
    if (cur) return cur;
    const migrated = {};
    const legacy = loadJson(MASTERY_KEY_V1, []);
    if (Array.isArray(legacy) && legacy.length) {
      legacy.forEach((id) => {
        if (typeof id === 'string' && !DROP_IDS.has(id)) migrated[id] = 2;
      });
      try { localStorage.setItem(MASTERY_KEY_V2, JSON.stringify(migrated)); } catch (_) {}
    }
    return migrated;
  })();

  let recalls = loadJson(RECALL_KEY_V3, {});

  function saveMastery() {
    try { localStorage.setItem(MASTERY_KEY_V2, JSON.stringify(mastery)); } catch (_) {}
  }
  function saveRecalls() {
    try { localStorage.setItem(RECALL_KEY_V3, JSON.stringify(recalls)); } catch (_) {}
  }

  function exportRecallsMarkdown(btn) {
    const lines = ['# EdgeVision-RK 我的复述笔记', ''];
    let count = 0;
    TOPICS.forEach((t) => {
      const val = (recalls['topic:' + t.id] || '').trim();
      if (val) { lines.push(`## ${t.code} · ${t.title}`, '', val, ''); count++; }
    });
    STAR_STORIES.forEach((s) => {
      const val = (recalls['star:' + s.id] || '').trim();
      if (val) { lines.push(`## STAR · ${s.title}`, '', val, ''); count++; }
    });
    if (!count) lines.push('（尚未填写任何复述内容）');
    const md = lines.join('\n');
    try {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'edgevision-recall-notes.md';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) {
      copyText(md, btn);
    }
    if (btn) {
      const old = btn.textContent;
      btn.textContent = count ? `已导出 ${count} 条` : '已导出空模板';
      setTimeout(() => { btn.textContent = old; }, 1400);
    }
  }

  function getTier(id) {
    const v = Number(mastery[id] || 0);
    return (v >= 1 && v <= 3) ? v : 0;
  }
  function setTier(id, tier) {
    const next = getTier(id) === tier ? 0 : tier;
    if (next === 0) delete mastery[id];
    else mastery[id] = next;
    saveMastery();
    updateProgressUI();
  }
  function getTrackableIds() {
    return [
      ...TOPICS.map((t) => 'topic:' + t.id),
      ...CHAINS.map((c) => 'chain:' + c.id),
      ...STAR_STORIES.map((s) => 'star:' + s.id),
      ...UNIQUE_QS.map((q) => q.id),
    ];
  }
  function computeStats() {
    const ids = getTrackableIds();
    let t1 = 0; let t2 = 0; let t3 = 0;
    ids.forEach((id) => {
      const tier = getTier(id);
      if (tier === 1) t1++;
      else if (tier === 2) t2++;
      else if (tier === 3) t3++;
    });
    const total = ids.length || 1;
    const pct = Math.round(((t2 * 0.7 + t3) / total) * 100);
    const topicDone = TOPICS.filter((t) => getTier('topic:' + t.id) >= 2).length;
    const weakTopics = TOPICS.filter((t) => getTier('topic:' + t.id) <= 1);
    return { total, t1, t2, t3, pct, topicDone, weakTopics };
  }

  function renderMasteryControl(id, compact = false) {
    const cur = getTier(id);
    const label = compact ? '' : '<span class="v2-meta">掌握度：</span>';
    return `<div class="v2-mastery" data-mastery-id="${esc(id)}">${label}` +
      [1, 2, 3].map((t) =>
        `<button type="button" class="v2-mastery-btn ${cur === t ? 'is-active-' + t : ''}" data-set-mastery="${esc(id)}" data-tier="${t}">${TIER_LABELS[t]}</button>`
      ).join('') +
      '</div>';
  }

  function renderRecallBox(recallId, title, checklist = []) {
    const val = recalls[recallId] || '';
    const checksHtml = checklist.length
      ? `<details class="v2-details" style="margin-top:8px;"><summary>对照要点清单（写完再展开自查）</summary><div class="v2-details-body"><ul class="v2-list">${checklist.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div></details>`
      : '';
    return `<div class="v2-card" style="background:var(--surface-alt);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <h3 style="margin:0;">用自己的话复述 · ${esc(title)}</h3>
        <button type="button" class="v2-btn" data-export-recalls="1">导出全部为 Markdown</button>
      </div>
      <textarea class="v2-recall-textarea" data-recall-id="${esc(recallId)}" placeholder="合上资料，写下你的理解、关键数字、权衡与容易漏的边界（自动保存到浏览器 localStorage）…">${esc(val)}</textarea>
      ${checksHtml}
    </div>`;
  }

  function highlightTodos(text) {
    return esc(text).replace(/(【待用户填写[^】]*】)/g, '<span class="v2-todo-mark">$1</span>');
  }

  function copyText(text, btn) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        if (btn) {
          const old = btn.textContent;
          btn.textContent = '已复制';
          setTimeout(() => { btn.textContent = old; }, 1200);
        }
      }).catch(() => {});
    }
  }

  function metricTooltip(m) {
    if (!m) return '';
    return `${m.condition} | 模式:${MODE_LABELS[m.mode] || m.mode} | 数据源:${m.sources || '-'} | 板端:${m.board} | 重复:${m.repeats} | 来源:${m.source}`;
  }

  function renderMetricRows(keys) {
    return keys.map((k) => {
      const m = METRICS[k];
      if (!m) return '';
      const modeLabel = MODE_LABELS[m.mode] || m.mode;
      const modeCls = m.mode === 'live' ? 'is-ok' : (m.mode === 'replay' ? 'is-warn' : '');
      const boardLabel = m.board === 'dual' ? '双板' : '单板';
      return `<tr>
        <td class="v2-label-cell" data-label="指标"><strong>${esc(m.label)}</strong><div class="v2-meta">${esc(m.milestone)}</div></td>
        <td class="v2-num-cell" data-label="实测值"><strong style="font-family:var(--font-mono);color:var(--ink);">${esc(m.value)} ${esc(m.unit)}</strong></td>
        <td data-label="测量条件">${esc(m.condition)}${m.sources ? `<div class="v2-meta" style="margin-top:3px;">数据源：${esc(m.sources)}</div>` : ''}</td>
        <td data-label="口径"><span class="v2-chip ${modeCls}">${esc(modeLabel)}</span> <span class="v2-chip">${esc(boardLabel)}</span><div class="v2-meta" style="margin-top:4px;">${esc(m.repeats)}</div></td>
        <td class="v2-src-cell" data-label="证据来源"><code>${esc(m.source)}</code></td>
      </tr>`;
    }).join('');
  }

  function renderMetricTable(keys) {
    return `<div class="v2-table-wrap"><table class="v2-table v2-table-cards">
      <thead><tr><th>指标</th><th>实测值</th><th>测量条件 / 数据源</th><th>口径</th><th>证据来源</th></tr></thead>
      <tbody>${renderMetricRows(keys)}</tbody>
    </table></div>`;
  }

  // --- 7-Group Sidebar ---
  const NAV_GROUPS = [
    { title: '0 首页', items: [{ route: '#/home', label: '项目总览与入口' }] },
    { title: '1 学习路径', items: [{ route: '#/path', label: '4 周计划与掌握进度' }] },
    {
      title: '2 系统全景',
      items: [
        { route: '#/arch', label: '架构、代码地图与 M7–M12' },
        { route: '#/arch/journey', label: '一帧图像的旅程 (15站)' },
        { route: '#/arch/concurrency', label: '并发、生命周期与对象' },
        { route: '#/arch/memory', label: '内存预算与 CMA/DMA' },
        { route: '#/arch/decisions', label: '核心设计取舍' },
      ],
    },
    {
      title: '3 核心技术主题',
      items: TOPICS.map((t) => ({
        route: `#/topic/${t.id}`,
        label: `${t.code} ${t.title}`,
        masteryId: `topic:${t.id}`,
      })),
    },
    {
      title: '4 里程碑档案',
      items: [
        { route: '#/m', label: 'M0–M12 时间轴总览' },
        ...MILESTONES.map((m) => ({ route: `#/m/${m.id}`, label: `${m.code} ${m.title}` })),
      ],
    },
    {
      title: '5 面试训练场',
      items: [
        { route: '#/train', label: '3 档项目自述 (30s/2m/5m)' },
        { route: '#/train/resume', label: '简历对照与数字应答' },
        { route: '#/train/star', label: `难点故事 STAR (${STAR_STORIES.length})` },
        { route: '#/train/chains', label: `连环追问树 (${CHAINS.length}×6层)` },
        { route: '#/train/bank', label: `复核题库 (${UNIQUE_QS.length}题)` },
        { route: '#/train/tough', label: `刁钻问题 (${TOUGH_QS.length})` },
        { route: '#/train/mock', label: '模拟面试向导' },
        { route: '#/train/retro', label: '如果重做 / 下一步' },
      ],
    },
    {
      title: '6 证据与附录',
      items: [
        { route: '#/ref/metrics', label: '实测口径总表' },
        { route: '#/ref/redlines', label: '红线与复测推翻' },
        { route: '#/ref/calc', label: `手算练习 (${HAND_CALCS.length})` },
        { route: '#/ref/source', label: `调用链与源码导读` },
        { route: '#/ref/glossary', label: `术语表 (${GLOSSARY.length})` },
        { route: '#/ref/bg', label: '背景知识附录 (折叠)' },
        { route: '#/ref/runbook', label: '双板运行手册' },
      ],
    },
  ];

  const LEGACY_MAP = {
    '#/overview': '#/home',
    '#/roadmap': '#/m',
    '#/metrics': '#/ref/metrics',
    '#/project/single-board-overview': '#/arch',
    '#/project/frame-journey': '#/arch/journey',
    '#/project/concurrency-map': '#/arch/concurrency',
    '#/project/lifecycle': '#/arch/concurrency',
    '#/project/objects': '#/arch/concurrency',
    '#/project/memory-budget': '#/arch/memory',
    '#/project/design-decisions': '#/arch/decisions',
    '#/project/quickstart': '#/ref/runbook',
    '#/project/arch': '#/arch',
    '#/project/m0': '#/m/m0', '#/project/m1': '#/m/m1', '#/project/m2': '#/m/m2',
    '#/project/m3': '#/m/m3', '#/project/m4': '#/m/m4', '#/project/m5': '#/m/m5',
    '#/project/m6': '#/m/m6', '#/project/m7': '#/m/m7', '#/project/m8': '#/m/m8',
    '#/project/m9': '#/m/m9', '#/project/m10': '#/m/m10', '#/project/m11': '#/m/m11',
    '#/project/m12': '#/m/m12',
    '#/cpp': '#/ref/bg?open=cpp',
    '#/linux': '#/ref/bg?open=v4l2',
    '#/linux/v4l2': '#/ref/bg?open=v4l2',
    '#/linux/ipc': '#/ref/bg?open=ipc',
    '#/network': '#/ref/bg?open=net',
    '#/os': '#/ref/bg?open=os',
    '#/edge-ai': '#/ref/bg?open=ai',
    '#/interview': '#/train',
    '#/interview/cockpit': '#/train',
    '#/interview/chains': '#/train/chains',
    '#/interview/bank': '#/train/bank',
  };

  function resolveRoute(rawHash) {
    const clean = (rawHash || '#/home').trim();
    const [pathPart, queryPart = ''] = clean.split('?');
    const base = pathPart.startsWith('#/') ? pathPart : '#/home';
    if (LEGACY_MAP[base]) return { redirect: LEGACY_MAP[base] };
    const qMatch = base.match(/^#\/interview\/(q\d+)$/i);
    if (qMatch) return { redirect: `#/train/bank?q=${qMatch[1].toLowerCase()}` };
    return { path: base, params: new URLSearchParams(queryPart), full: clean };
  }

  // --- Shell DOM Refs ---
  const docSidebar = document.getElementById('docSidebar');
  const docMenuBtn = document.getElementById('docMenuBtn');
  const docSidebarBackdrop = document.getElementById('docSidebarBackdrop');
  const docPageHeader = document.getElementById('docPageHeader');
  const docToc = document.getElementById('docToc');
  const docPager = document.getElementById('docPager');
  const docMain = document.getElementById('docMain');
  const progressText = document.getElementById('docOverallProgressText');
  const progressPill = document.getElementById('docProgressPill');
  const themeBtn = document.getElementById('docThemeBtn');
  const themeIcon = document.getElementById('docThemeIcon');
  const themeLabel = document.getElementById('docThemeLabel');
  const interviewBtn = document.getElementById('docInterviewModeBtn');
  const restoredBanner = document.getElementById('docRestoredBanner');
  const restoredText = document.getElementById('docRestoredText');
  const restoredClose = document.getElementById('docRestoredClose');

  // --- Mobile Drawer Controller (P0-2) ---
  function setDrawerOpen(open, restoreFocus = false) {
    if (!docSidebar) return;
    docSidebar.classList.toggle('is-open', open);
    if (docMenuBtn) docMenuBtn.setAttribute('aria-expanded', String(open));
    if (docSidebarBackdrop) docSidebarBackdrop.hidden = !open;
    if (open) {
      const firstLink = docSidebar.querySelector('a, button');
      if (firstLink) firstLink.focus();
    } else if (restoreFocus && docMenuBtn) {
      docMenuBtn.focus();
    }
  }
  if (docMenuBtn) docMenuBtn.addEventListener('click', () => {
    setDrawerOpen(!docSidebar.classList.contains('is-open'));
  });
  if (docSidebarBackdrop) docSidebarBackdrop.addEventListener('click', () => setDrawerOpen(false, true));

  function renderSidebar(activePath) {
    if (!docSidebar) return;
    docSidebar.innerHTML = NAV_GROUPS.map((g) => {
      const links = g.items.map((item) => {
        const isActive = activePath === item.route;
        const dot = item.masteryId
          ? `<span class="v2-nav-dot tier-${getTier(item.masteryId)}" title="${TIER_LABELS[getTier(item.masteryId)]}"></span>`
          : '';
        return `<a href="${esc(item.route)}" class="v2-nav-link ${isActive ? 'active' : ''}" title="${esc(item.label)}"><span class="v2-nav-label">${esc(item.label)}</span>${dot}</a>`;
      }).join('');
      return `<div class="v2-nav-group">
        <div class="v2-nav-group-title"><span>${esc(g.title)}</span></div>
        <div class="v2-nav-list">${links}</div>
      </div>`;
    }).join('');
  }

  function updateProgressUI() {
    const s = computeStats();
    if (progressText) progressText.textContent = `${s.pct}%`;
    const tocBar = document.getElementById('v2TocProgressBar');
    if (tocBar) {
      tocBar.innerHTML = `<div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>` +
        `<div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>` +
        `<div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>`;
    }
    const tocStats = document.getElementById('v2TocStats');
    if (tocStats) {
      tocStats.innerHTML = `能扛追问 <strong>${s.t3}</strong> · 能复述 <strong>${s.t2}</strong> · 没看懂 <strong>${s.t1}</strong><br>核心主题过关：<strong>${s.topicDone}/${TOPICS.length}</strong>`;
    }
    document.querySelectorAll('[data-mastery-id]').forEach((wrap) => {
      const id = wrap.getAttribute('data-mastery-id');
      const cur = getTier(id);
      wrap.querySelectorAll('[data-set-mastery]').forEach((btn) => {
        const t = Number(btn.getAttribute('data-tier'));
        btn.classList.remove('is-active-1', 'is-active-2', 'is-active-3');
        if (cur === t) btn.classList.add('is-active-' + t);
      });
    });
    const curPath = resolveRoute(location.hash).path || '#/home';
    renderSidebar(curPath);
  }

  function setHeader(title, subtitle) {
    if (!docPageHeader) return;
    docPageHeader.innerHTML = `<div class="v2-topic-head">
      <div style="min-width:0;flex:1;">
        <h1 style="margin:0 0 4px;font-size:20px;line-height:1.35;color:var(--ink);">${esc(title)}</h1>
        <p style="margin:0;font-size:13.5px;color:var(--subtle);line-height:1.55;">${subtitle}</p>
      </div>
    </div>`;
  }

  // Right TOC: uses data-target + scrollIntoView for in-page sections (never hijacks hash!)
  function setToc(items, masteryId = null) {
    if (!docToc) return;
    const s = computeStats();
    const links = (items || []).map((it) => {
      if (it.target) {
        return `<button type="button" class="doc-toc-link" data-target="${esc(it.target)}" title="${esc(it.label)}">${esc(it.label)}</button>`;
      }
      return `<a href="${esc(it.href)}" class="doc-toc-link" title="${esc(it.label)}">${esc(it.label)}</a>`;
    }).join('');
    docToc.innerHTML = `
      <div class="doc-toc-title">本页导航</div>
      <div class="doc-toc-list">${links || '<span class="v2-meta">使用左侧 7 组目录切换视图</span>'}</div>
      ${masteryId ? `<hr class="doc-toc-divider"><div class="doc-toc-title">本页掌握度</div>${renderMasteryControl(masteryId, true)}` : ''}
      <hr class="doc-toc-divider">
      <div class="doc-toc-title">全局进度</div>
      <div class="v2-progress-track" id="v2TocProgressBar" aria-label="学习进度">
        <div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>
        <div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>
        <div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>
      </div>
      <div class="v2-meta" id="v2TocStats" style="margin-top:8px;line-height:1.6;">
        能扛追问 <strong>${s.t3}</strong> · 能复述 <strong>${s.t2}</strong> · 没看懂 <strong>${s.t1}</strong><br>
        核心主题过关：<strong>${s.topicDone}/${TOPICS.length}</strong>
      </div>
      <div class="doc-toc-quick-card">
        <a href="#/train/mock" class="v2-btn v2-btn-primary" style="width:100%;justify-content:center;margin-bottom:6px;">开始模拟面试</a>
        <a href="#/ref/redlines" class="v2-btn" style="width:100%;justify-content:center;">查看 7 条口述红线</a>
      </div>`;
  }

  function setPager(prev, next) {
    if (!docPager) return;
    if (!prev && !next) { docPager.innerHTML = ''; return; }
    docPager.innerHTML = `
      ${prev ? `<a class="doc-pager-card" href="${esc(prev.route)}"><span class="doc-pager-dir">← 上一节</span><span class="doc-pager-title">${esc(prev.label)}</span></a>` : '<span></span>'}
      ${next ? `<a class="doc-pager-card next" href="${esc(next.route)}"><span class="doc-pager-dir">下一节 →</span><span class="doc-pager-title">${esc(next.label)}</span></a>` : '<span></span>'}`;
  }

  function showSections(ids) {
    if (!docMain) return;
    const set = new Set(ids);
    docMain.querySelectorAll(':scope > section').forEach((sec) => {
      sec.classList.toggle('doc-section-active', set.has(sec.id));
    });
  }

  // --- Views ---
  function renderHome() {
    const host = document.getElementById('v2-home');
    if (!host) return;
    const s = computeStats();
    const kpiKeys = ['soak_12h_fps', 'm5_p99_config_c', 'soak_12h_rss', 'm11_coco500_map', 'm11_ipc_hw', 'm12_soak_30m'];
    const kpiHtml = kpiKeys.map((k) => {
      const m = METRICS[k];
      if (!m) return '';
      return `<div class="v2-kpi" title="${esc(metricTooltip(m))}">
        <div class="v2-kpi-label">${esc(m.label)} (${esc(m.milestone)})</div>
        <div class="v2-kpi-value">${esc(m.value)}<span>${esc(m.unit)}</span></div>
        <div class="v2-kpi-sub">${esc(MODE_LABELS[m.mode] || m.mode)} · ${esc(m.board === 'dual' ? '双板' : '单板')} · ${esc(m.sources || m.repeats)}</div>
      </div>`;
    }).join('');
    const weakHtml = s.weakTopics.length
      ? s.weakTopics.slice(0, 5).map((t) => `<a href="#/topic/${esc(t.id)}" class="v2-chip is-warn">${esc(t.code)} ${esc(t.title)}</a>`).join(' ')
      : '<span class="v2-chip is-ok">10 个核心主题全部至少达到「能复述」</span>';

    const bulletsHtml = RESUME_BULLETS.map((b) => `
      <div class="v2-resume-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:14px;color:var(--ink);">${esc(b.title)}</strong>
          <a href="${esc(b.route)}" class="v2-chip is-primary">直达主题 ↗</a>
        </div>
        <div class="v2-meta"><strong>简历版：</strong>${esc(b.short || b.text)}</div>
      </div>`).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-hero">
        <div>
          <p class="v2-meta" style="margin:0 0 6px;">${COUNTS.milestones || 13} 里程碑（M0–M12） · ${COUNTS.libs || 19} CMake 库（${COUNTS.staticLibs || 18} 静态） · ${COUNTS.exes || 31} 可执行目标 · ${COUNTS.tests || 19} 单测 · Rel/ASan ${esc(COUNTS.ctestRel)} · TSan ${esc(COUNTS.ctestTsan)}</p>
          <h1>EdgeVision-RK：学懂项目、扛住面试拷问</h1>
          <p class="v2-lead" style="margin-top:8px;">围绕 <strong>T1–T10 核心主题</strong>、<strong>M0–M12 可展开深挖档案</strong>、<strong>真实调用链</strong> 与 <strong>面试训练场</strong> 重构；无实验证据的解释一律标 <span class="v2-chip is-warn">推断</span>，已推翻的旧口径隔离至 <a href="#/ref/redlines">红线页</a>。</p>
        </div>
        <div class="v2-dual-grid">
          <div class="v2-line-card">
            <h3>A 线 · 双板网关（M0–M6）</h3>
            <p>鲁班猫 1N（RK3566 + IMX415 2-lane）→ H.264/RTSP（4.804 Mbps）→ 鲁班猫 4（RK3588S）RGA + 3 核 RKNN INT8 + ByteTrack + OSD + MQTT。1 路真机 + 3 路回放模拟流 12h 稳态 2,592,094 帧。</p>
            <div class="v2-btn-row"><a href="#/m/m5" class="v2-chip is-ok">M5 12h 长测</a><a href="#/arch/journey" class="v2-chip">15 站帧旅程</a></div>
          </div>
          <div class="v2-line-card">
            <h3>B 线 · 单板深化与网关（M7–M12）</h3>
            <p>6-out 去 CPU 分支、OpenCL DMA-BUF（LRU 按 st_dev/st_ino）、4×A76 扫库、SCM_RIGHTS 零拷贝 IPC、M11 科学复测（推翻 3 条旧结论）与 M12 事件驱动 YAML 多模态网关（合成视频回放 30m）。</p>
            <div class="v2-btn-row"><a href="#/m/m11" class="v2-chip is-warn">M11 推翻了什么</a><a href="#/topic/t9" class="v2-chip is-primary">T9 产品化网关</a></div>
          </div>
        </div>
        <div class="v2-btn-row">
          <a href="#/path" class="v2-btn v2-btn-primary">4 周学习路径</a>
          <a href="#/topic/t1" class="v2-btn">从 T1 开始</a>
          <a href="#/train/mock" class="v2-btn">模拟面试</a>
          <a href="#/ref/glossary" class="v2-btn">术语表 (${GLOSSARY.length})</a>
          <a href="#/ref/source" class="v2-btn">4 条调用链</a>
        </div>
      </div>

      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <h2 style="margin:0;">6 项核心实测指标（悬停看数据源与口径）</h2>
          <a href="#/ref/metrics" class="v2-chip">全部 ${Object.keys(METRICS).length} 项 →</a>
        </div>
        <div class="v2-kpi-grid">${kpiHtml}</div>
      </div>

      <div class="v2-grid-2">
        <div class="v2-card">
          <h2>当前薄弱点与进度</h2>
          <p>已过关主题 <strong>${s.topicDone}/${TOPICS.length}</strong> · 总进度 <strong>${s.pct}%</strong>（能扛追问 ${s.t3} / 能复述 ${s.t2} / 没看懂 ${s.t1}）。</p>
          <div class="v2-progress-track" style="margin:10px 0 12px;">
            <div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>
            <div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>
            <div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${weakHtml}</div>
        </div>
        <div class="v2-card">
          <h2>真实分工说明（P0 如实口径）</h2>
          <p>${highlightTodos(ROLE_STATEMENT)}</p>
          <div class="v2-btn-row" style="margin-top:10px;">
            <a href="#/train/tough" class="v2-chip is-warn">看「是你写的吗」应答策略</a>
            <a href="#/ref/redlines" class="v2-chip is-danger">7 条口述红线</a>
          </div>
        </div>
      </div>

      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <h2 style="margin:0;">4 条简历要点（精简版）</h2>
          <a href="#/train/resume" class="v2-chip is-primary">进入简历对照页（含数字 30s 应答）→</a>
        </div>
        <div class="v2-grid-2">${bulletsHtml}</div>
      </div>
    </div>`;

    setHeader('学习首页', '先理解 T1–T10 核心原理与调用链，再用 M0–M12 深挖档案和面试训练场扛住追问。');
    setToc([
      { href: '#/path', label: '4 周学习路径' },
      { href: '#/topic/t9', label: 'T9 产品化网关' },
      { href: '#/topic/t10', label: 'T10 工程化与门禁' },
      { href: '#/train/resume', label: '简历对照页' },
      { href: '#/train/retro', label: '如果重做 / 下一步' },
    ]);
    setPager(null, { route: '#/path', label: '1 学习路径（4 周计划）' });
  }

  function renderPath() {
    const host = document.getElementById('v2-path');
    if (!host) return;
    const s = computeStats();
    const weeksHtml = LEARNING_PATH.map((w, idx) => `
      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <h2 style="margin:0;">${esc(w.week)} · ${esc(w.title)}</h2>
          <span class="v2-chip is-primary">阶段 ${idx + 1}/4</span>
        </div>
        <p>${esc(w.goal)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 12px;">
          ${w.tasks.map((t) => `<a href="${esc(t.route)}" class="v2-btn">${esc(t.label)}</a>`).join('')}
        </div>
        <div class="v2-ok-box"><strong>本周达标检验：</strong>${esc(w.check)}</div>
      </div>`).join('');

    const topicRows = TOPICS.map((t) => `
      <tr>
        <td data-label="核心主题"><a href="#/topic/${esc(t.id)}"><strong>${esc(t.code)} ${esc(t.title)}</strong></a></td>
        <td data-label="主题理解度">${renderMasteryControl('topic:' + t.id, true)}</td>
        <td data-label="6 层追问链">${renderMasteryControl('chain:' + t.chainId, true)}</td>
        <td data-label="跳转"><a href="#/train/chains?c=${esc(t.chainId)}" class="v2-chip">追问链</a></td>
      </tr>`).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <h2>掌握度总览（本地自动保存）</h2>
        <div class="v2-progress-track" style="margin:10px 0 8px;">
          <div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>
          <div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>
          <div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>
        </div>
        <div class="v2-meta">能扛追问 ${s.t3} · 能复述 ${s.t2} · 没看懂 ${s.t1} · 未标 ${s.total - s.t1 - s.t2 - s.t3} · 主题过关 ${s.topicDone}/${TOPICS.length}</div>
      </div>
      ${weeksHtml}
      <div class="v2-card">
        <h2 style="margin-bottom:10px;">T1–T10 掌握矩阵</h2>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>核心主题</th><th>主题理解度</th><th>6 层追问链</th><th>跳转</th></tr></thead>
          <tbody>${topicRows}</tbody>
        </table></div>
      </div>
    </div>`;

    setHeader('学习路径（4 周达标计划）', '覆盖 T1–T10 核心主题、调用链走读、术语表与面试模拟。');
    setToc([{ href: '#/topic/t1', label: 'T1–T10 主题' }, { href: '#/ref/glossary', label: '术语表' }, { href: '#/train/bank', label: `复核题库 (${UNIQUE_QS.length})` }]);
    setPager({ route: '#/home', label: '0 首页' }, { route: '#/arch', label: '2 系统全景' });
  }

  function renderArchOverview() {
    const host = document.getElementById('v2-arch-overview');
    if (!host) return;
    const archMods = (DEEPDIVES.codeArch || []).map((mod, idx) => `
      <details class="v2-details" ${idx === 1 ? 'open' : ''}>
        <summary><span>${esc(mod.title)}</span></summary>
        <div class="v2-details-body v2-deepdive-body">
          <div class="v2-info-box" style="margin-bottom:10px;"><strong>回答哪个追问：</strong>${esc(mod.ask)}</div>
          ${mod.html}
        </div>
      </details>`).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <h2>仓库规模与双线结构</h2>
        <div class="v2-grid-4" style="margin-top:10px;">
          <div class="v2-kpi"><div class="v2-kpi-label">里程碑</div><div class="v2-kpi-value">${COUNTS.milestones || 13}<span>个</span></div><div class="v2-kpi-sub">M0–M6 双板 + M7–M12 单板</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">CMake 库</div><div class="v2-kpi-value">${COUNTS.libs || 19}<span>个</span></div><div class="v2-kpi-sub">${COUNTS.staticLibs || 18} 静态 + ev_build_options</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">可执行目标</div><div class="v2-kpi-value">${COUNTS.exes || 31}<span>个</span></div><div class="v2-kpi-sub">主网关 + 基准 + ${COUNTS.tests || 19} 单测</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">CTest 门禁</div><div class="v2-kpi-value">${esc(COUNTS.ctestRel)}<span>Rel/ASan</span></div><div class="v2-kpi-sub">TSan ${esc(COUNTS.ctestTsan)} 全绿</div></div>
        </div>
        <div class="v2-btn-row" style="margin-top:14px;">
          <a href="#/arch/journey" class="v2-btn v2-btn-primary">15 站帧旅程</a>
          <a href="#/arch/concurrency" class="v2-btn">并发与生命周期</a>
          <a href="#/arch/memory" class="v2-btn">内存预算</a>
          <a href="#/arch/decisions" class="v2-btn">设计取舍</a>
          <a href="#/ref/source" class="v2-btn">4 条端到端调用链</a>
        </div>
      </div>
      <div class="v2-card">
        <h2 style="margin-bottom:10px;">代码地图与分层架构（迁自原版 code-arch）</h2>
        ${archMods || '<p class="v2-meta">暂无深挖数据</p>'}
      </div>
    </div>`;
    setHeader('系统全景、代码地图与 M7–M12 链路', '分层依赖、关键类/函数速查与 M7–M12 链路总览统一收口于此。');
    setToc([
      { href: '#/arch/journey', label: '一帧 15 站旅程' },
      { href: '#/arch/concurrency', label: '并发与生命周期' },
      { href: '#/arch/memory', label: '内存预算' },
      { href: '#/ref/source', label: '调用链与源码导读' },
    ]);
    setPager({ route: '#/path', label: '1 学习路径' }, { route: '#/arch/journey', label: '一帧图像的旅程' });
  }

  function renderTopic(id) {
    const host = document.getElementById('v2-topic');
    const t = topicMap[id] || TOPICS[0];
    if (!host || !t) return;
    const idx = TOPICS.indexOf(t);
    const prev = idx > 0 ? { route: `#/topic/${TOPICS[idx - 1].id}`, label: `${TOPICS[idx - 1].code} ${TOPICS[idx - 1].title}` } : { route: '#/arch/decisions', label: '核心设计取舍' };
    const next = idx < TOPICS.length - 1 ? { route: `#/topic/${TOPICS[idx + 1].id}`, label: `${TOPICS[idx + 1].code} ${TOPICS[idx + 1].title}` } : { route: '#/m', label: '4 里程碑档案' };

    const excerpts = Array.isArray(t.codeExcerpts) && t.codeExcerpts.length ? t.codeExcerpts : [t.codeExcerpt || {}];
    const codeHtml = excerpts.map((ce) => `
      <div class="v2-code-block">
        <div class="v2-code-head">
          <span>${esc(ce.file || '')}:${esc(ce.lines || '')}</span>
          <span>关键符号：${esc(ce.keySymbols || '')}</span>
        </div>
        <pre class="v2-code-pre">${esc(ce.code || '')}</pre>
      </div>`).join('');

    const altRows = (t.alternatives || []).map((a) => `
      <tr>
        <td data-label="方案"><strong>${esc(a.option)}</strong></td>
        <td data-label="优点">${esc(a.pros)}</td>
        <td data-label="缺点">${esc(a.cons)}</td>
        <td data-label="未选/取舍">${esc(a.whyNot)}</td>
      </tr>`).join('');

    const testsHtml = (t.selfTests || []).map((st, i) => `
      <details class="v2-details">
        <summary><span>自测 ${i + 1}：${esc(st.q)}</span></summary>
        <div class="v2-details-body">${esc(st.a)}</div>
      </details>`).join('');

    const wb = t.whiteboard || null;
    const wbHtml = wb ? `
      <div class="v2-card" id="sec-wb">
        <div class="v2-topic-sec-title">白板画图任务（检验是否真懂）</div>
        <p style="color:var(--ink);font-weight:600;">${esc(wb.prompt)}</p>
        <ul class="v2-list">${(wb.checkpoints || []).map((cp) => `<li>${esc(cp)}</li>`).join('')}</ul>
        <details class="v2-details" style="margin-top:10px;">
          <summary>展开参考图解核对</summary>
          <div class="v2-details-body"><div class="v2-svg-wrap">${t.diagramSvg || ''}</div></div>
        </details>
      </div>` : '';

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card" id="sec-def">
        <div class="v2-topic-sec-title">1. 一句话定义</div>
        <p class="v2-lead" style="color:var(--ink);font-weight:600;">${esc(t.oneLiner)}</p>
        <div style="margin-top:12px;">${renderMasteryControl('topic:' + t.id)}</div>
      </div>
      <div class="v2-card" id="sec-prob">
        <div class="v2-topic-sec-title">2. 解决什么问题</div>
        <p>${esc(t.problem)}</p>
      </div>
      <div class="v2-card" id="sec-diag">
        <div class="v2-topic-sec-title">3. 原理图解</div>
        <div class="v2-svg-wrap">${t.diagramSvg || ''}</div>
      </div>
      <div class="v2-card" id="sec-mech">
        <div class="v2-topic-sec-title">4. 核心机制</div>
        <p>${esc(t.mechanism)}</p>
      </div>
      <div class="v2-card" id="sec-code">
        <div class="v2-topic-sec-title">5. 真实源码摘录（逐字核对 src/）</div>
        ${codeHtml}
      </div>
      <div class="v2-card" id="sec-alt">
        <div class="v2-topic-sec-title">6. 备选方案对比</div>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>方案</th><th>优点</th><th>缺点</th><th>未选/取舍原因</th></tr></thead>
          <tbody>${altRows}</tbody>
        </table></div>
      </div>
      <div class="v2-card" id="sec-ev">
        <div class="v2-topic-sec-title">7. 实测证据（含口径、数据源与出处）</div>
        ${renderMetricTable(t.metricKeys || [])}
      </div>
      <div class="v2-card" id="sec-pit">
        <div class="v2-topic-sec-title">8. 边界、坑与 5 道自测题</div>
        <ul class="v2-list">${(t.pitfalls || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        <hr style="border:none;border-top:1px solid var(--border);margin:16px 0;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <h3 style="margin:0;">自测题（先想再展开）</h3>
          <a href="#/train/chains?c=${esc(t.chainId)}" class="v2-btn v2-btn-primary">练对应 6 层追问链 →</a>
        </div>
        ${testsHtml}
      </div>
      ${wbHtml}
      <div id="sec-recall">${renderRecallBox('topic:' + t.id, `${t.code} ${t.title}`, t.recallChecklist || [])}</div>
    </div>`;

    setHeader(`${t.code} · ${t.title}`, '8 段结构 + 白板画图 + 个人复述框（所有代码摘录均逐字核自仓库）');
    setToc([
      { target: 'sec-def', label: '1. 一句话定义' },
      { target: 'sec-prob', label: '2. 解决什么问题' },
      { target: 'sec-diag', label: '3. 原理图解' },
      { target: 'sec-mech', label: '4. 核心机制' },
      { target: 'sec-code', label: '5. 真实源码摘录' },
      { target: 'sec-alt', label: '6. 备选方案对比' },
      { target: 'sec-ev', label: '7. 实测证据' },
      { target: 'sec-pit', label: '8. 坑与自测题' },
      { target: 'sec-wb', label: '白板画图任务' },
      { target: 'sec-recall', label: '用自己的话复述' },
    ], 'topic:' + t.id);
    setPager(prev, next);
  }

  function renderMilestones(selectedId = null) {
    const host = document.getElementById('v2-milestones');
    if (!host) return;
    const stripHtml = `<div class="v2-ms-strip">${MILESTONES.map((m) => {
      const cls = m.id === 'm11' ? 'is-audit' : (m.line === 'dual' ? 'is-dual' : 'is-single');
      const ddCount = (DEEPDIVES.milestones[m.id] || []).length;
      return `<a href="#/m/${esc(m.id)}" class="v2-ms-tile ${cls} ${selectedId === m.id ? 'active' : ''}">
        <span class="v2-ms-tile-code">${esc(m.code)}${ddCount ? ` · ${ddCount}` : ''}</span>
        <span class="v2-ms-tile-title">${esc(m.title)}</span>
      </a>`;
    }).join('')}</div>`;

    if (!selectedId) {
      const rows = MILESTONES.map((m) => {
        const ddCount = (DEEPDIVES.milestones[m.id] || []).length;
        return `<tr>
          <td data-label="编号"><a href="#/m/${esc(m.id)}"><strong>${esc(m.code)}</strong></a></td>
          <td data-label="线别"><span class="v2-chip ${m.line === 'dual' ? 'is-ok' : (m.id === 'm11' ? 'is-warn' : 'is-primary')}">${m.line === 'dual' ? '双板 A 线' : (m.id === 'm11' ? '复测审计' : '单板 B 线')}</span></td>
          <td data-label="标题与目标"><strong>${esc(m.title)}</strong>${ddCount ? ` <span class="v2-chip">${ddCount} 深挖</span>` : ''}<div class="v2-meta">${esc(m.goal)}</div></td>
          <td data-label="关联主题">${(m.topicLinks || []).map((tl) => `<a href="#/topic/${esc(tl.id)}" class="v2-chip">${esc(tl.label)}</a>`).join(' ')}</td>
          <td data-label="局限与未做">${esc(m.limitations)}</td>
        </tr>`;
      }).join('');
      host.innerHTML = `<div class="v2-page">
        <div class="v2-card">
          <h2>M0–M12 时间轴（${MILESTONES.length} 里程碑 · 含 52 个迁入深挖子块）</h2>
          <p>点击任意里程碑可查看 6 段摘要，以及默认折叠的原版「深挖档案」。</p>
          <div style="margin-top:12px;">${stripHtml}</div>
        </div>
        <div class="v2-card">
          <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
            <thead><tr><th>编号</th><th>线别</th><th>标题与目标</th><th>关联主题</th><th>局限与未做</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>
      </div>`;
      setHeader('里程碑档案（M0–M12）', '所有原版 M1–M12 深度剖析已按需迁入各里程碑「深挖档案」区，零死代码、零丢失。');
      setToc(MILESTONES.map((m) => ({ href: `#/m/${m.id}`, label: `${m.code} ${m.title}` })));
      setPager({ route: '#/topic/t10', label: 'T10 工程化与门禁' }, { route: '#/train', label: '5 面试训练场' });
      return;
    }

    const m = msMap[selectedId] || MILESTONES[0];
    const idx = MILESTONES.indexOf(m);
    const prev = idx > 0 ? { route: `#/m/${MILESTONES[idx - 1].id}`, label: `${MILESTONES[idx - 1].code} ${MILESTONES[idx - 1].title}` } : { route: '#/m', label: 'M0–M12 总览' };
    const next = idx < MILESTONES.length - 1 ? { route: `#/m/${MILESTONES[idx + 1].id}`, label: `${MILESTONES[idx + 1].code} ${MILESTONES[idx + 1].title}` } : { route: '#/train', label: '5 面试训练场' };
    const metricBlock = (m.metricKeys && m.metricKeys.length) ? renderMetricTable(m.metricKeys) : '<div class="v2-muted-box">该里程碑以环境/骨架验证为主，无独立性能基准表。</div>';
    const dds = DEEPDIVES.milestones[m.id] || [];
    const ddBlock = dds.length ? `
      <div class="v2-card" id="ms-deepdives">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <h2 style="margin:0;">深挖档案（${dds.length} 块原版深度剖析 · 默认折叠按需展开）</h2>
          <span class="v2-meta">已按 M11/M12 及推断口径清理</span>
        </div>
        ${dds.map((d) => `
          <details class="v2-details" id="${esc(d.id)}">
            <summary><span>${esc(d.title)}</span></summary>
            <div class="v2-details-body v2-deepdive-body">
              <div class="v2-info-box" style="margin-bottom:10px;"><strong>这块回答哪个追问：</strong>${esc(d.ask)}</div>
              ${d.html}
            </div>
          </details>`).join('')}
      </div>` : '';

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card v2-card-tight">${stripHtml}</div>
      ${m.id === 'm11' ? '<div class="v2-warn-box"><strong>本章重点：</strong>M11 用 5× 重复 + 100 Hz DMC + 全量 94,402 行 ftrace + Holm 校正，主动推翻了早期 3 条核心结论。对照旧→新口径请看 <a href="#/ref/redlines">红线页</a>。</div>' : ''}
      <div class="v2-card" id="ms-goal"><div class="v2-topic-sec-title">1. 目标</div><p class="v2-lead" style="color:var(--ink);">${esc(m.goal)}</p></div>
      <div class="v2-grid-2">
        <div class="v2-card"><div class="v2-topic-sec-title">2. 核心问题</div><ul class="v2-list">${(m.problems || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>
        <div class="v2-card"><div class="v2-topic-sec-title">3. 关联核心主题</div><div class="v2-btn-row">${(m.topicLinks || []).map((tl) => `<a href="#/topic/${esc(tl.id)}" class="v2-btn">${esc(tl.label)} →</a>`).join('')}</div></div>
      </div>
      <div class="v2-card" id="ms-metrics"><div class="v2-topic-sec-title">4. 实测证据（统一口径）</div>${metricBlock}</div>
      <div class="v2-card"><div class="v2-topic-sec-title">5. 排障故事</div><ul class="v2-list">${(m.debugStories || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>
      <div class="v2-card"><div class="v2-topic-sec-title">6. 局限与未做</div><p>${esc(m.limitations)}</p></div>
      ${ddBlock}
    </div>`;

    setHeader(`${m.code} · ${m.title}`, `状态：${m.status} · 线别：${m.line === 'dual' ? '双板 A 线' : (m.id === 'm11' ? '复测与审计' : '单板 B 线')}${dds.length ? ` · 含 ${dds.length} 块深挖档案` : ''}`);
    setToc([
      { target: 'ms-goal', label: '1. 目标与核心问题' },
      { target: 'ms-metrics', label: '4. 实测证据' },
      ...(dds.length ? [{ target: 'ms-deepdives', label: `深挖档案 (${dds.length})` }] : []),
      { href: '#/m', label: '返回时间轴' },
    ]);
    setPager(prev, next);
  }

  // --- Training Ground ---
  let activePitchKey = 's30';
  function pitchToPlainText(cur) {
    if (Array.isArray(cur.sections) && cur.sections.length) {
      return cur.sections.map((s) => `【${s.k}】\n${s.v}`).join('\n\n');
    }
    return cur.text || '';
  }

  function renderTrainPitches() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    const keys = ['s30', 'm2', 'm5'].filter((k) => PITCHES[k]);
    if (!PITCHES[activePitchKey]) activePitchKey = keys[0] || 's30';
    const cur = PITCHES[activePitchKey] || { title: '', text: '' };
    // P0-1: handle both cur.text AND cur.sections[]!
    const bodyHtml = Array.isArray(cur.sections) && cur.sections.length
      ? cur.sections.map((sec) => `<div class="v2-pitch-section"><div class="v2-pitch-k">${esc(sec.k)}</div><div class="v2-pitch-v">${highlightTodos(sec.v)}</div></div>`).join('')
      : `<div class="v2-muted-box" style="font-size:15px;line-height:1.85;color:var(--ink);white-space:pre-line;">${highlightTodos(cur.text || '')}</div>`;

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <div class="v2-tabs">
            ${keys.map((k) => `<button type="button" class="v2-tab ${k === activePitchKey ? 'active' : ''}" data-pitch-key="${k}">${esc(PITCHES[k].title)}</button>`).join('')}
          </div>
          <button type="button" class="v2-btn" id="v2CopyPitchBtn">复制当前完整自述</button>
        </div>
        ${bodyHtml}
      </div>
      <div class="v2-grid-4">
        <a href="#/train/resume" class="v2-card" style="text-decoration:none;"><h3>简历对照页</h3><p>简历版 (≤60 字) + 详解版 + 每个数字 30s 应答。</p></a>
        <a href="#/train/star" class="v2-card" style="text-decoration:none;"><h3>难点故事 STAR</h3><p>${STAR_STORIES.length} 个完整排障闭环，配自写复述框。</p></a>
        <a href="#/train/chains" class="v2-card" style="text-decoration:none;"><h3>连环追问树</h3><p>${CHAINS.length} 条追问链 × 6 层（含 T9/T10）。</p></a>
        <a href="#/train/retro" class="v2-card" style="text-decoration:none;"><h3>如果重做 / 下一步</h3><p>${(RETRO.pending || []).length} 项未做与 3 个重设计决策。</p></a>
      </div>
    </div>`;

    host.querySelectorAll('[data-pitch-key]').forEach((btn) => {
      btn.addEventListener('click', () => { activePitchKey = btn.getAttribute('data-pitch-key'); renderTrainPitches(); });
    });
    const copyBtn = document.getElementById('v2CopyPitchBtn');
    if (copyBtn) copyBtn.addEventListener('click', () => copyText(pitchToPlainText(cur), copyBtn));

    setHeader('面试训练场 · 3 档项目自述', '30 秒电梯版、2 分钟速述版、5 分钟分段深度版（已修复 sections 渲染与完整复制）。');
    setToc([
      { href: '#/train/resume', label: '简历对照页' },
      { href: '#/train/star', label: `STAR 故事 (${STAR_STORIES.length})` },
      { href: '#/train/chains', label: `追问树 (${CHAINS.length}×6)` },
      { href: '#/train/bank', label: `复核题库 (${UNIQUE_QS.length})` },
      { href: '#/train/retro', label: '如果重做 / 下一步' },
    ]);
    setPager({ route: '#/m', label: '4 里程碑档案' }, { route: '#/train/resume', label: '简历对照与数字应答' });
  }

  function renderTrainResume() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-info-box">每条提供 <strong>简历版（≤60 字、1–2 个核心数字，适合直接进简历）</strong> 和 <strong>详解版（标明口径与数据源）</strong>，点击下方可逐个核对数字被追问时的 30 秒应答。</div>
      ${RESUME_BULLETS.map((b, i) => `
        <div class="v2-card" id="resume-${i + 1}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <h2 style="margin:0;">${i + 1}. ${esc(b.title)}</h2>
            <a href="${esc(b.route)}" class="v2-chip is-primary">直达对应主题 ↗</a>
          </div>
          <div class="v2-ok-box" style="margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
              <div><div class="v2-meta">简历版（${(b.short || '').length} 字符）</div><strong style="color:var(--ink);font-size:14.5px;">${esc(b.short || '')}</strong></div>
              <button type="button" class="v2-btn" data-copy-text="${esc(b.short || '')}">复制简历版</button>
            </div>
          </div>
          <div class="v2-muted-box" style="margin-bottom:10px;"><div class="v2-meta">详解版</div>${esc(b.text)}</div>
          <details class="v2-details">
            <summary>其中每个数字被追问怎么答（${(b.numberQa || []).length} 条）</summary>
            <div class="v2-details-body">
              ${(b.numberQa || []).map((nq) => `<div style="margin-bottom:10px;">
                <span class="v2-chip is-primary" style="font-family:var(--font-mono);">${esc(nq.num)}</span>
                <p style="margin:4px 0 2px;color:var(--ink);">${esc(nq.ans)}</p>
                <div class="v2-meta">出处：<code>${esc(nq.ref)}</code></div>
              </div>`).join('')}
            </div>
          </details>
        </div>`).join('')}
      <div class="v2-card">
        <h3>个人分工与 AI 协作说明</h3>
        <p>${highlightTodos(ROLE_STATEMENT)}</p>
      </div>
    </div>`;
    host.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy-text'), btn));
    });
    setHeader('简历对照与数字应答', '简历写精炼，面试答得出每个数字的测量条件、数据源和边界。');
    setToc(RESUME_BULLETS.map((b, i) => ({ target: `resume-${i + 1}`, label: `${i + 1}. ${b.title}` })));
    setPager({ route: '#/train', label: '3 档项目自述' }, { route: '#/train/star', label: '难点故事 STAR' });
  }

  function renderTrainStar() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">${STAR_STORIES.map((st, i) => `
      <div class="v2-card" id="star-card-${i + 1}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <h2 style="margin:0 0 4px;">${esc(st.title)}</h2>
            <a href="#/topic/${esc(st.topicId)}" class="v2-chip is-primary">关联主题 ${esc((topicMap[st.topicId] || {}).code || st.topicId)}</a>
          </div>
          ${renderMasteryControl('star:' + st.id, true)}
        </div>
        <div class="v2-star-grid">
          <div class="v2-star-cell"><strong>情境</strong>${esc(st.situation)}</div>
          <div class="v2-star-cell"><strong>症状</strong>${esc(st.symptom)}</div>
          <div class="v2-star-cell"><strong>假设</strong>${esc(st.hypotheses)}</div>
          <div class="v2-star-cell"><strong>验证证据</strong>${esc(st.evidence)}</div>
          <div class="v2-star-cell"><strong>根因</strong>${esc(st.rootCause)}</div>
          <div class="v2-star-cell"><strong>修复</strong>${esc(st.fix)}</div>
          <div class="v2-star-cell"><strong>实测结果</strong>${esc(st.result)}</div>
          <div class="v2-star-cell"><strong>经验教训</strong>${esc(st.lesson)}</div>
        </div>
        <details class="v2-details" style="margin-top:10px;">
          <summary>后续追问（${(st.followUps || []).length} 条）</summary>
          <div class="v2-details-body"><ul class="v2-list">${(st.followUps || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
        </details>
        <div style="margin-top:10px;">${renderRecallBox('star:' + st.id, st.title.slice(0, 18), st.followUps || [])}</div>
      </div>`).join('')}</div>`;
    setHeader(`难点故事 STAR（${STAR_STORIES.length} 个）`, '按 假设 → 证据 → 根因 → 量化结果 口述，下方可写个人复述笔记。');
    setToc(STAR_STORIES.map((s, i) => ({ target: `star-card-${i + 1}`, label: `${i + 1}. ${s.title}` })));
    setPager({ route: '#/train/resume', label: '简历对照页' }, { route: '#/train/chains', label: '连环追问树' });
  }

  let activeChainId = CHAINS[0] ? CHAINS[0].id : 'c1';
  let chainRevealCount = 1;
  function renderTrainChains(params) {
    const host = document.getElementById('v2-train');
    if (!host) return;
    const reqC = params && params.get('c');
    if (reqC && chainMap[reqC]) { activeChainId = reqC; chainRevealCount = 1; }
    const ch = chainMap[activeChainId] || CHAINS[0];
    if (!ch) return;
    const steps = ch.steps || [];

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-tabs" style="margin-bottom:12px;">
          ${CHAINS.map((c) => `<button type="button" class="v2-tab ${c.id === ch.id ? 'active' : ''}" data-chain-tab="${esc(c.id)}">${esc(c.title)}</button>`).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div class="v2-btn-row">
            <a href="#/topic/${esc(ch.topicId)}" class="v2-chip is-primary">回看主题 ${esc((topicMap[ch.topicId] || {}).code || '')}</a>
            <span class="v2-meta">已揭示 ${chainRevealCount}/${steps.length} 层</span>
          </div>
          ${renderMasteryControl('chain:' + ch.id)}
        </div>
      </div>
      ${steps.slice(0, chainRevealCount).map((st, idx) => {
        const isCounter = idx === steps.length - 1;
        return `<div class="v2-chain-step ${isCounter ? 'is-counter' : ''}">
          <div class="v2-chain-stage">${esc(st.stage)}${isCounter ? ' · 必考权衡' : ''}</div>
          <div style="font-size:15px;font-weight:700;color:var(--ink);">${esc(st.ask)}</div>
          <details class="v2-details">
            <summary>先自己口述 30 秒，再核对关键词与答案</summary>
            <div class="v2-details-body">
              <div style="margin-bottom:6px;"><span class="v2-chip is-primary">关键词：${esc(st.keywords)}</span></div>
              <div>${esc(st.ans)}</div>
            </div>
          </details>
        </div>`;
      }).join('')}
      <div class="v2-btn-row">
        ${chainRevealCount < steps.length ? `<button type="button" class="v2-btn v2-btn-primary" id="v2ChainNextBtn">继续下一层 (${chainRevealCount + 1}/${steps.length})</button>` : '<span class="v2-chip is-ok">已展开全部 6 层</span>'}
        <button type="button" class="v2-btn" id="v2ChainAllBtn">全部展开</button>
        <button type="button" class="v2-btn" id="v2ChainResetBtn">重置到第 1 层</button>
      </div>
    </div>`;

    host.querySelectorAll('[data-chain-tab]').forEach((btn) => {
      btn.addEventListener('click', () => { activeChainId = btn.getAttribute('data-chain-tab'); chainRevealCount = 1; renderTrainChains(); });
    });
    const nb = document.getElementById('v2ChainNextBtn'); if (nb) nb.addEventListener('click', () => { chainRevealCount = Math.min(steps.length, chainRevealCount + 1); renderTrainChains(); });
    const ab = document.getElementById('v2ChainAllBtn'); if (ab) ab.addEventListener('click', () => { chainRevealCount = steps.length; renderTrainChains(); });
    const rb = document.getElementById('v2ChainResetBtn'); if (rb) rb.addEventListener('click', () => { chainRevealCount = 1; renderTrainChains(); });

    setHeader(`连环追问树（${CHAINS.length} 条 × 6 层）`, '覆盖 T1–T10 全部核心主题，最后一层专考反事实与条件变化权衡。');
    setToc(CHAINS.map((c) => ({ href: `#/train/chains?c=${c.id}`, label: c.title })));
    setPager({ route: '#/train/star', label: '难点故事 STAR' }, { route: '#/train/bank', label: `复核题库 (${UNIQUE_QS.length})` });
  }

  let bankTopic = 'all'; let bankOnlyUnmastered = false; let bankQuery = ''; let bankRandomSet = null; let bankHighlightId = null;
  function renderTrainBank(params) {
    const host = document.getElementById('v2-train');
    if (!host) return;
    const reqQ = params && params.get('q');
    if (reqQ) { bankTopic = 'all'; bankOnlyUnmastered = false; bankQuery = ''; bankRandomSet = null; bankHighlightId = reqQ.toLowerCase(); }

    const list = UNIQUE_QS.filter((q) => {
      if (bankRandomSet && !bankRandomSet.has(q.id)) return false;
      if (bankTopic !== 'all' && q.topicId !== bankTopic) return false;
      if (bankOnlyUnmastered && getTier(q.id) >= 2) return false;
      if (bankQuery) {
        const hay = `${q.id} ${q.question} ${q.tag || ''} ${q.focus || ''} ${q.answer || ''}`.toLowerCase();
        if (!hay.includes(bankQuery.toLowerCase())) return false;
      }
      return true;
    });

    const cardsHtml = list.length ? list.map((q) => {
      const t = topicMap[q.topicId];
      const isHi = bankHighlightId === q.id.toLowerCase();
      return `<div class="v2-q-card ${isHi ? 'is-highlight' : ''}" id="bank-${esc(q.id)}">
        <div class="v2-q-head">
          <div class="v2-btn-row" style="gap:6px;">
            <span class="v2-chip">${esc(q.id.toUpperCase())}</span>
            ${t ? `<a href="#/topic/${esc(t.id)}" class="v2-chip is-primary">${esc(t.code)} ${esc(t.title)}</a>` : ''}
            ${q.tag ? `<span class="v2-meta">${esc(q.tag)}</span>` : ''}
          </div>
          ${renderMasteryControl(q.id, true)}
        </div>
        <h3 class="v2-q-title">${esc(q.question)}</h3>
        ${q.focus ? `<div class="v2-meta">考察意图：${esc(q.focus)}</div>` : ''}
        <details class="v2-details" ${isHi ? 'open' : ''}>
          <summary>参考回答（默认折叠）</summary>
          <div class="v2-details-body">
            <div>${esc(q.answer || '')}</div>
            ${q.ref ? `<div class="v2-meta" style="margin-top:8px;">源码/文档：<code>${esc(q.ref)}</code></div>` : ''}
          </div>
        </details>
      </div>`;
    }).join('') : '<div class="v2-card"><p>当前筛选条件下没有题目。</p></div>';

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-filter-bar" style="margin-bottom:10px;">
          <input type="text" class="v2-input" id="v2BankSearch" placeholder="按关键词/题号筛选（如 ByteTrack、TSan、q36）…" value="${esc(bankQuery)}">
          <select class="v2-select" id="v2BankTopic">
            <option value="all" ${bankTopic === 'all' ? 'selected' : ''}>全部主题 (${UNIQUE_QS.length})</option>
            ${TOPICS.map((t) => `<option value="${esc(t.id)}" ${bankTopic === t.id ? 'selected' : ''}>${esc(t.code)} ${esc(t.title)}</option>`).join('')}
          </select>
          <label class="v2-btn" style="cursor:pointer;"><input type="checkbox" id="v2BankUnmastered" ${bankOnlyUnmastered ? 'checked' : ''}> 只看未掌握</label>
        </div>
        <div class="v2-btn-row" style="justify-content:space-between;">
          <div class="v2-btn-row">
            <span class="v2-meta">随机抽练：</span>
            <button type="button" class="v2-btn" data-rand-n="5">抽 5 题</button>
            <button type="button" class="v2-btn" data-rand-n="10">抽 10 题</button>
            <button type="button" class="v2-btn" data-rand-n="20">抽 20 题</button>
            ${bankRandomSet ? '<button type="button" class="v2-btn" id="v2BankClearRand">恢复全部</button>' : ''}
          </div>
          <span class="v2-meta">显示 <strong>${list.length}</strong> / ${UNIQUE_QS.length} 题（显式主题归类 · 含 ${Q_EXTRAS.length} 道 T9/T10 新题）</span>
        </div>
      </div>
      ${cardsHtml}
    </div>`;

    const si = document.getElementById('v2BankSearch');
    if (si) si.addEventListener('input', () => {
      bankQuery = si.value.trim(); bankHighlightId = null;
      const pos = si.selectionStart;
      renderTrainBank();
      const ni = document.getElementById('v2BankSearch');
      if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
    });
    const ts = document.getElementById('v2BankTopic'); if (ts) ts.addEventListener('change', () => { bankTopic = ts.value; bankRandomSet = null; bankHighlightId = null; renderTrainBank(); });
    const um = document.getElementById('v2BankUnmastered'); if (um) um.addEventListener('change', () => { bankOnlyUnmastered = um.checked; bankHighlightId = null; renderTrainBank(); });
    host.querySelectorAll('[data-rand-n]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const n = Number(btn.getAttribute('data-rand-n'));
        const pool = UNIQUE_QS.filter((q) => (bankTopic === 'all' || q.topicId === bankTopic) && (!bankOnlyUnmastered || getTier(q.id) < 2));
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        bankRandomSet = new Set(pool.slice(0, n).map((q) => q.id)); bankHighlightId = null; renderTrainBank();
      });
    });
    const clr = document.getElementById('v2BankClearRand'); if (clr) clr.addEventListener('click', () => { bankRandomSet = null; renderTrainBank(); });
    if (bankHighlightId) setTimeout(() => { const el = document.getElementById('bank-' + bankHighlightId); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);

    setHeader(`复核题库（共 ${UNIQUE_QS.length} 题）`, `115 道去重旧题已全部人工显式归类至 T1–T10 并修正冲突口径，另新增 ${Q_EXTRAS.length} 道 T9/T10 题。`);
    setToc([{ href: '#/train/chains', label: '连环追问树' }, { href: '#/train/tough', label: '刁钻问题' }, { href: '#/train/mock', label: '模拟面试向导' }]);
    setPager({ route: '#/train/chains', label: '连环追问树' }, { route: '#/train/tough', label: '刁钻问题' });
  }

  function renderTrainTough() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">${TOUGH_QS.map((tq, i) => `
      <div class="v2-card" id="tq-${i + 1}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="v2-chip is-warn">刁钻题 ${i + 1}</span>
          ${tq.link ? `<a href="${esc(tq.link)}" class="v2-chip">证据/源码 ↗</a>` : ''}
        </div>
        <h3 style="margin:0 0 6px;">${esc(tq.q)}</h3>
        <div class="v2-meta" style="margin-bottom:4px;"><strong>意图：</strong>${esc(tq.intent)}</div>
        <div class="v2-meta" style="margin-bottom:10px;"><strong>策略：</strong>${esc(tq.strategy)}</div>
        <details class="v2-details">
          <summary>展开参考话术</summary>
          <div class="v2-details-body">${highlightTodos(tq.answer)}</div>
        </details>
      </div>`).join('')}</div>`;
    setHeader(`刁钻问题专区（${TOUGH_QS.length} 题）`, '含 AI 协作坦诚表述、白板手写、为何不用 GStreamer、16 路扩展瓶颈等高压题。');
    setToc(TOUGH_QS.map((q, i) => ({ target: `tq-${i + 1}`, label: `${i + 1}. ${q.q}` })));
    setPager({ route: '#/train/bank', label: `复核题库 (${UNIQUE_QS.length})` }, { route: '#/train/mock', label: '模拟面试向导' });
  }

  let mockState = { chainId: null, step: 0, ratings: [], revealed: false };
  function startMock(chainId) {
    mockState = { chainId: chainId || CHAINS[Math.floor(Math.random() * CHAINS.length)].id, step: 0, ratings: [], revealed: false };
    renderTrainMock();
  }
  function renderTrainMock() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    if (!mockState.chainId) {
      host.innerHTML = `<div class="v2-page">
        <div class="v2-card">
          <h2>模拟面试向导（T1–T10）</h2>
          <p>随机抽取或自选 1 个主题，模拟 6 层追问：口述 → 揭示答案 → 自评 3 档 → 总结薄弱层并直达回查链接。</p>
          <div class="v2-btn-row" style="margin-top:12px;"><button type="button" class="v2-btn v2-btn-primary" id="v2MockRandBtn">随机抽取主题开始</button></div>
        </div>
        <div class="v2-grid-2">
          ${CHAINS.map((c) => `<div class="v2-card v2-card-tight" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="min-width:0;"><strong>${esc(c.title)}</strong><div class="v2-meta">6 层追问（含反事实）</div></div>
            <button type="button" class="v2-btn" data-mock-start="${esc(c.id)}">开始</button>
          </div>`).join('')}
        </div>
      </div>`;
      document.getElementById('v2MockRandBtn').addEventListener('click', () => startMock(null));
      host.querySelectorAll('[data-mock-start]').forEach((b) => b.addEventListener('click', () => startMock(b.getAttribute('data-mock-start'))));
    } else {
      const ch = chainMap[mockState.chainId] || CHAINS[0];
      const t = topicMap[ch.topicId];
      const steps = ch.steps || [];
      if (mockState.step >= steps.length) {
        const weak = steps.map((st, i) => ({ st, i, r: mockState.ratings[i] || 0 })).filter((x) => x.r <= 1);
        const avg = mockState.ratings.length ? (mockState.ratings.reduce((a, b) => a + b, 0) / mockState.ratings.length).toFixed(2) : '0';
        host.innerHTML = `<div class="v2-page"><div class="v2-mock-card">
          <h2 style="margin:0;">模拟完成：${esc(ch.title)}</h2>
          <p class="v2-meta" style="margin:0;">平均自评：<strong>${avg} / 3.00</strong> · 需补强：<strong>${weak.length} 层</strong></p>
          <div class="v2-mock-steps-bar">${steps.map((_, i) => `<div class="v2-mock-pip is-${mockState.ratings[i] || 0}"></div>`).join('')}</div>
          ${weak.length ? `<div class="v2-warn-box"><strong>薄弱层：</strong><ul class="v2-list" style="margin-top:6px;">${weak.map((w) => `<li>${esc(w.st.stage)}：${esc(w.st.ask)}（${TIER_LABELS[w.r]}）</li>`).join('')}</ul></div>` : '<div class="v2-ok-box"><strong>全部 6 层至少达到「能复述」！</strong></div>'}
          <div class="v2-btn-row">
            <a href="#/topic/${esc(ch.topicId)}" class="v2-btn v2-btn-primary">回看主题 ${esc(t ? t.code : '')}</a>
            <button type="button" class="v2-btn" id="v2MockAgainBtn">再抽一个</button>
            <button type="button" class="v2-btn" id="v2MockMenuBtn">返回列表</button>
          </div>
        </div></div>`;
        document.getElementById('v2MockAgainBtn').addEventListener('click', () => startMock(null));
        document.getElementById('v2MockMenuBtn').addEventListener('click', () => { mockState.chainId = null; renderTrainMock(); });
      } else {
        const cur = steps[mockState.step];
        host.innerHTML = `<div class="v2-page"><div class="v2-mock-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="v2-chip is-primary">${esc(ch.title)}</span>
            <span class="v2-meta">第 ${mockState.step + 1} / ${steps.length} 层</span>
          </div>
          <div class="v2-mock-steps-bar">${steps.map((_, i) => `<div class="v2-mock-pip ${i === mockState.step ? 'is-current' : (i < mockState.step ? 'is-' + (mockState.ratings[i] || 0) : '')}"></div>`).join('')}</div>
          <div><div class="v2-chain-stage">${esc(cur.stage)}</div><h2 style="margin:6px 0 0;font-size:19px;">${esc(cur.ask)}</h2></div>
          ${!mockState.revealed
            ? `<div class="v2-btn-row"><button type="button" class="v2-btn v2-btn-primary" id="v2MockRevealBtn">已口述完毕，查看关键词与参考答案</button></div>`
            : `<div class="v2-muted-box"><div style="margin-bottom:8px;"><span class="v2-chip is-primary">关键词：${esc(cur.keywords)}</span></div><div style="color:var(--ink);">${esc(cur.ans)}</div></div>
               <div class="v2-btn-row">
                 <button type="button" class="v2-mastery-btn is-active-1" data-mock-rate="1">没看懂</button>
                 <button type="button" class="v2-mastery-btn is-active-2" data-mock-rate="2">能复述</button>
                 <button type="button" class="v2-mastery-btn is-active-3" data-mock-rate="3">能扛追问</button>
               </div>`}
          <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;justify-content:space-between;align-items:center;">
            <button type="button" class="v2-btn" id="v2MockExitBtn">退出本次模拟</button>
            <a href="#/train/tough" class="v2-meta">练刁钻问题 →</a>
          </div>
        </div></div>`;
        const rv = document.getElementById('v2MockRevealBtn'); if (rv) rv.addEventListener('click', () => { mockState.revealed = true; renderTrainMock(); });
        document.getElementById('v2MockExitBtn').addEventListener('click', () => { mockState.chainId = null; renderTrainMock(); });
        host.querySelectorAll('[data-mock-rate]').forEach((b) => b.addEventListener('click', () => {
          mockState.ratings[mockState.step] = Number(b.getAttribute('data-mock-rate'));
          if (mockState.step === steps.length - 1) {
            mastery['chain:' + ch.id] = Math.min(...mockState.ratings.filter(Boolean));
            saveMastery(); updateProgressUI();
          }
          mockState.step++; mockState.revealed = false; renderTrainMock();
        }));
      }
    }
    setHeader('模拟面试向导', '不看提示答完 6 层，再对照关键词找薄弱点。');
    setToc([{ href: '#/train/chains', label: '浏览全部追问树' }, { href: '#/train/retro', label: '如果重做 / 下一步' }]);
    setPager({ route: '#/train/tough', label: '刁钻问题' }, { route: '#/train/retro', label: '如果重做 / 下一步' });
  }

  function renderTrainRetro() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card" id="retro-redesigns">
        <h2 style="margin-bottom:10px;">如果从头再来，我会改的 3 个决策</h2>
        <div class="v2-grid-3">
          ${(RETRO.redesigns || []).map((r, i) => `<div class="v2-line-card"><h3>${i + 1}. ${esc(r.title)}</h3><p>${esc(r.detail)}</p></div>`).join('')}
        </div>
      </div>
      <div class="v2-card" id="retro-pending">
        <h2 style="margin-bottom:10px;">当前局限、BLOCKED / SKIPPED 与下一步计划（${(RETRO.pending || []).length} 项）</h2>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>事项</th><th>为什么没做</th><th>怎么做</th><th>预期收益</th><th>风险</th></tr></thead>
          <tbody>
            ${(RETRO.pending || []).map((p) => `<tr>
              <td data-label="事项"><strong>${esc(p.title)}</strong></td>
              <td data-label="为什么没做">${esc(p.whyNotDone)}</td>
              <td data-label="怎么做">${esc(p.howToDo)}</td>
              <td data-label="预期收益">${esc(p.expectedGain)}</td>
              <td data-label="风险">${esc(p.risk)}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    </div>`;
    setHeader('如果重做 / 下一步', '主动说清项目边界、为什么没做、如果给你一周先做什么，是最加分的工程成熟度体现。');
    setToc([{ target: 'retro-redesigns', label: '重做会改的 3 个决策' }, { target: 'retro-pending', label: '7 项局限与下一步' }]);
    setPager({ route: '#/train/mock', label: '模拟面试向导' }, { route: '#/ref/metrics', label: '6 证据与附录 · 口径表' });
  }

  // --- Reference & Appendix ---
  let metricModeFilter = 'all'; let metricTopicFilter = 'all';
  function renderRefMetrics() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    const keys = Object.keys(METRICS).filter((k) => {
      const m = METRICS[k];
      if (metricModeFilter !== 'all' && m.mode !== metricModeFilter && m.board !== metricModeFilter) return false;
      if (metricTopicFilter !== 'all' && m.topic !== metricTopicFilter) return false;
      return true;
    });
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-filter-bar" style="margin-bottom:12px;">
          <select class="v2-select" id="v2MetricMode">
            <option value="all" ${metricModeFilter === 'all' ? 'selected' : ''}>全部模式/板端</option>
            <option value="live" ${metricModeFilter === 'live' ? 'selected' : ''}>实流 (live)</option>
            <option value="replay" ${metricModeFilter === 'replay' ? 'selected' : ''}>回放/合成 (replay)</option>
            <option value="offline" ${metricModeFilter === 'offline' ? 'selected' : ''}>离线 (offline)</option>
            <option value="dual" ${metricModeFilter === 'dual' ? 'selected' : ''}>双板 (dual)</option>
            <option value="single" ${metricModeFilter === 'single' ? 'selected' : ''}>单板 (single)</option>
          </select>
          <select class="v2-select" id="v2MetricTopic">
            <option value="all" ${metricTopicFilter === 'all' ? 'selected' : ''}>全部主题</option>
            ${TOPICS.map((t) => `<option value="${esc(t.id)}" ${metricTopicFilter === t.id ? 'selected' : ''}>${esc(t.code)} ${esc(t.title)}</option>`).join('')}
          </select>
          <span class="v2-meta">显示 <strong>${keys.length}</strong> / ${Object.keys(METRICS).length} 项</span>
        </div>
        ${renderMetricTable(keys)}
      </div>
    </div>`;
    document.getElementById('v2MetricMode').addEventListener('change', (e) => { metricModeFilter = e.target.value; renderRefMetrics(); });
    document.getElementById('v2MetricTopic').addEventListener('change', (e) => { metricTopicFilter = e.target.value; renderRefMetrics(); });

    setHeader('实测口径总表（区分 offline / replay / live）', '证据来源已改为「文档 + 章节标题」，避免文档增删行后失效。');
    setToc([{ href: '#/ref/redlines', label: '红线与复测推翻' }, { href: '#/ref/calc', label: '手算练习 (4)' }, { href: '#/ref/source', label: '调用链与源码导读' }, { href: '#/ref/glossary', label: `术语表 (${GLOSSARY.length})` }]);
    setPager({ route: '#/train/retro', label: '如果重做 / 下一步' }, { route: '#/ref/redlines', label: '红线与复测推翻' });
  }

  function renderRefRedlines() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-warn-box"><strong>为什么单独隔离这一页？</strong> 全站其它页面已彻底删除以下旧口径，仅在此处集中保留「旧口径 → 正确口径 → 为什么错 → 面试怎么讲」。</div>
      ${REDLINES.map((r, i) => `<div class="v2-card" id="rl-${i + 1}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;">${i + 1}. ${esc(r.topic)}</h3>
          <span class="v2-chip is-danger">禁止再讲旧口径</span>
        </div>
        <div class="v2-grid-2" style="margin-bottom:10px;">
          <div class="v2-muted-box" style="border-left:3px solid #ef4444;"><div class="v2-meta">已推翻 / 笔误旧口径</div><div style="color:var(--ink);text-decoration:line-through;margin-top:3px;">${esc(r.oldClaim)}</div></div>
          <div class="v2-ok-box"><div class="v2-meta">正确实测口径</div><div style="color:var(--ink);font-weight:600;margin-top:3px;">${esc(r.correctClaim)}</div></div>
        </div>
        <p><strong>原因：</strong>${esc(r.reason)}</p>
        <p><strong>面试怎么讲：</strong>${esc(r.howToSayInInterview)}</p>
        <div class="v2-meta">依据：<code>${esc(r.source)}</code></div>
      </div>`).join('')}
    </div>`;
    setHeader(`红线与复测推翻（${REDLINES.length} 条）`, '面试前必过一遍，主动讲清边界比被追问抓出旧口径稳得多。');
    setToc(REDLINES.map((r, i) => ({ target: `rl-${i + 1}`, label: `${i + 1}. ${r.topic}` })));
    setPager({ route: '#/ref/metrics', label: '实测口径总表' }, { route: '#/ref/calc', label: '手算练习 (4)' });
  }

  function renderRefCalc() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-info-box">白板手算核心数字。标注 <strong>[待核验]</strong> / <strong>[原理]</strong> 的条目请留意区分实测事实与通用机制。</div>
      ${HAND_CALCS.map((c, i) => `<div class="v2-card" id="calc-${i + 1}">
        <h2 style="margin-bottom:6px;">练习 ${i + 1} · ${esc(c.title)}</h2>
        <p>${esc(c.prompt)}</p>
        <div class="v2-meta" style="margin-bottom:10px;">公式：<code>${esc(c.formula)}</code></div>
        <details class="v2-details">
          <summary>展开分步推导与核验</summary>
          <div class="v2-details-body">
            <ol style="margin:0 0 10px;padding-left:20px;">${(c.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            <div class="v2-ok-box"><strong>答案：</strong>${esc(c.answer)}<div class="v2-meta" style="margin-top:4px;">${esc(c.compare)}</div></div>
          </div>
        </details>
      </div>`).join('')}
    </div>`;
    setHeader(`手算练习（${HAND_CALCS.length} 题）`, 'calc1 已注明 ×2 原因待核验，calc4 已修正为 VM_PFNMAP/VM_IO 原理说明。');
    setToc(HAND_CALCS.map((c, i) => ({ target: `calc-${i + 1}`, label: `${i + 1}. ${c.title}` })));
    setPager({ route: '#/ref/redlines', label: '红线与复测推翻' }, { route: '#/ref/source', label: '调用链与源码导读' });
  }

  function renderRefSource() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    const chainsHtml = CALL_CHAINS.map((cc, i) => `
      <div class="v2-card" id="callchain-${i + 1}">
        <h2 style="margin-bottom:4px;">调用链 ${i + 1} · ${esc(cc.title)}</h2>
        <p style="margin-bottom:10px;">${esc(cc.desc)}</p>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>#</th><th>文件 : 函数 : 行号</th><th>数据形态</th><th>所有权变化</th><th>可能出错点</th></tr></thead>
          <tbody>
            ${cc.steps.map((st, idx) => `<tr>
              <td data-label="步">${idx + 1}</td>
              <td class="v2-src-cell" data-label="位置"><code>${esc(st.loc)}</code></td>
              <td data-label="数据">${esc(st.data)}</td>
              <td data-label="所有权">${esc(st.own)}</td>
              <td data-label="风险">${esc(st.risk)}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>`).join('');

    host.innerHTML = `<div class="v2-page">
      ${chainsHtml}
      <div class="v2-card" id="source-guide-table">
        <h2 style="margin-bottom:10px;">源码导读清单（${SOURCE_GUIDE.length} 条 · 全部行号核自 src/）</h2>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>源码路径</th><th>关键函数 / 符号 (行号)</th><th>面试官常问</th></tr></thead>
          <tbody>
            ${SOURCE_GUIDE.map((s) => `<tr>
              <td class="v2-src-cell" data-label="路径"><code>${esc(s.path)}</code></td>
              <td data-label="符号"><code style="color:var(--ink);">${esc(s.sym)}</code></td>
              <td data-label="常问">${esc(s.ask)}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    </div>`;
    setHeader('端到端调用链与源码导读', '4 条核心调用链 + 25 条核验过行号的真实源码入口，建议面试前亲自走读 2 条以上。');
    setToc([
      ...CALL_CHAINS.map((c, i) => ({ target: `callchain-${i + 1}`, label: `链 ${i + 1}: ${c.title}` })),
      { target: 'source-guide-table', label: `源码导读 (${SOURCE_GUIDE.length})` },
    ]);
    setPager({ route: '#/ref/calc', label: '手算练习 (4)' }, { route: '#/ref/glossary', label: `术语表 (${GLOSSARY.length})` });
  }

  let glossQuery = ''; let glossTopic = 'all';
  function renderRefGlossary() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    const rows = GLOSSARY.filter((g) => {
      if (glossTopic !== 'all' && g.topic !== glossTopic) return false;
      if (glossQuery && !`${g.term} ${g.def} ${g.pitfall}`.toLowerCase().includes(glossQuery.toLowerCase())) return false;
      return true;
    });
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-filter-bar" style="margin-bottom:12px;">
          <input type="text" class="v2-input" id="v2GlossSearch" placeholder="搜索术语（如 NC1HWC2、SCM_RIGHTS、Holm）…" value="${esc(glossQuery)}">
          <select class="v2-select" id="v2GlossTopic">
            <option value="all" ${glossTopic === 'all' ? 'selected' : ''}>全部主题 (${GLOSSARY.length})</option>
            ${TOPICS.map((t) => `<option value="${esc(t.id)}" ${glossTopic === t.id ? 'selected' : ''}>${esc(t.code)} ${esc(t.title)}</option>`).join('')}
          </select>
          <span class="v2-meta">显示 <strong>${rows.length}</strong> / ${GLOSSARY.length} 条</span>
        </div>
        <div class="v2-table-wrap"><table class="v2-table v2-table-cards">
          <thead><tr><th>术语</th><th>一句话定义</th><th>本项目位置</th><th>常见误区</th></tr></thead>
          <tbody>
            ${rows.map((g) => `<tr>
              <td data-label="术语"><strong>${esc(g.term)}</strong></td>
              <td data-label="定义">${esc(g.def)}</td>
              <td data-label="位置"><a href="#/topic/${esc(g.topic)}" class="v2-chip is-primary">${esc((topicMap[g.topic] || {}).code || g.topic.toUpperCase())}</a></td>
              <td data-label="常见误区">${esc(g.pitfall)}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    </div>`;
    const gi = document.getElementById('v2GlossSearch');
    if (gi) gi.addEventListener('input', () => {
      glossQuery = gi.value.trim(); const pos = gi.selectionStart;
      renderRefGlossary();
      const ng = document.getElementById('v2GlossSearch'); if (ng) { ng.focus(); try { ng.setSelectionRange(pos, pos); } catch (_) {} }
    });
    document.getElementById('v2GlossTopic').addEventListener('change', (e) => { glossTopic = e.target.value; renderRefGlossary(); });
    setHeader(`术语表（${GLOSSARY.length} 条）`, '查概念、回对应主题、避开常见误区；同时已纳入全局搜索。');
    setToc([{ href: '#/ref/source', label: '4 条调用链' }, { href: '#/ref/redlines', label: '7 条红线' }]);
    setPager({ route: '#/ref/source', label: '调用链与源码导读' }, { route: '#/ref/bg', label: '背景知识附录' });
  }

  const BG_ITEMS = [
    { key: 'cpp', sec: 'cpp17-embedded', title: 'C++17 与嵌入式基础', where: 'T1 HeldFrame / T4 ReorderBuffer / T8 线程池与无锁队列', topic: '#/topic/t1' },
    { key: 'v4l2', sec: 'v4l2-deep', title: 'V4L2 与 rkisp 采集原理', where: 'T1 摄像头 MPLANE NV12 与 EXPBUF 导出', topic: '#/topic/t1' },
    { key: 'ipc', sec: 'linux-ipc-doc', title: 'Linux IPC 机制全景', where: 'T6 Unix Domain Socket + SCM_RIGHTS 跨进程传 fd', topic: '#/topic/t6' },
    { key: 'net', sec: 'network-doc', title: '网络协议与 RTSP/MQTT', where: 'T7/T9 双板推流 (4.804 Mbps) 与事件总线', topic: '#/topic/t9' },
    { key: 'os', sec: 'os-doc', title: '操作系统与调度/内存基础', where: 'T2 Cache 一致性 / T7 SCHED_FIFO 与绑核', topic: '#/topic/t7' },
    { key: 'ai', sec: 'edge-ai-guide', title: '端侧 AI 与量化概念基础', where: 'T4 INT8 量化 / T9 ByteTrack & CLIP 检索', topic: '#/topic/t4' },
  ];
  function renderRefBg(params) {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    const openKey = params && params.get('open');
    const selected = BG_ITEMS.find((x) => x.key === openKey) || null;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <p style="margin-bottom:12px;">背景知识属于通用八股，默认折叠存放。需要补哪块时点开即可。</p>
        <div class="v2-grid-2">
          ${BG_ITEMS.map((b) => `<div class="v2-line-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <h3>${esc(b.title)}</h3>
              <a href="#/ref/bg?open=${esc(b.key)}" class="v2-btn ${openKey === b.key ? 'v2-btn-primary' : ''}">${openKey === b.key ? '已展开' : '展开'}</a>
            </div>
            <p><strong>本项目用在哪：</strong>${esc(b.where)} · <a href="${esc(b.topic)}">直达主线 ↗</a></p>
          </div>`).join('')}
        </div>
      </div>
      ${selected ? `<div class="v2-bg-note"><span>当前展开：<strong>${esc(selected.title)}</strong>（本项目用在哪：${esc(selected.where)}）</span><div class="v2-btn-row"><a href="${esc(selected.topic)}" class="v2-chip is-primary">回主线主题</a><a href="#/ref/bg" class="v2-chip">收起附录</a></div></div>` : ''}
    </div>`;
    showSections(selected ? ['v2-ref', selected.sec] : ['v2-ref']);
    setHeader('背景知识附录（默认折叠）', '通用 C++ / V4L2 / IPC / 网络 / OS / 端侧 AI 按需展开。');
    setToc(BG_ITEMS.map((b) => ({ href: `#/ref/bg?open=${b.key}`, label: b.title })));
    setPager({ route: '#/ref/glossary', label: '术语表' }, { route: '#/ref/runbook', label: '双板运行手册' });
  }

  // --- Restored Banner (ONLY on initial empty-hash restore of a non-home route) ---
  let isInitialRestore = false;

  // --- Router ---
  function navigate() {
    setDrawerOpen(false, false);
    if (!isInitialRestore && restoredBanner) restoredBanner.hidden = true;
    isInitialRestore = false;
    const res = resolveRoute(location.hash);
    if (res.redirect) {
      if (location.hash !== res.redirect) history.replaceState(null, '', res.redirect);
      navigate();
      return;
    }
    const { path, params, full } = res;
    let matched = true;
    if (path === '#/home') { showSections(['v2-home']); renderHome(); }
    else if (path === '#/path') { showSections(['v2-path']); renderPath(); }
    else if (path === '#/arch') { showSections(['v2-arch-overview', 'single-board-overview']); renderArchOverview(); }
    else if (path === '#/arch/journey') {
      showSections(['frame-journey']);
      setHeader('一帧图像的旅程（15 站交互）', '点击任意站查看格式、内存域、持有对象与源码位置。');
      setToc([{ href: '#/arch', label: '返回架构总览' }, { href: '#/arch/concurrency', label: '并发与生命周期' }]);
      setPager({ route: '#/arch', label: '架构总览' }, { route: '#/arch/concurrency', label: '并发与生命周期' });
    } else if (path === '#/arch/concurrency') {
      showSections(['concurrency-map-doc', 'lifecycle-doc', 'objects-doc']);
      setHeader('并发、生命周期与对象关系', '交互查看线程边界、析构顺序与故障模拟器。');
      setToc([{ href: '#/arch/journey', label: '一帧 15 站旅程' }, { href: '#/topic/t6', label: 'T6 并发与观测' }]);
      setPager({ route: '#/arch/journey', label: '一帧图像的旅程' }, { route: '#/arch/memory', label: '内存预算' });
    } else if (path === '#/arch/memory') {
      showSections(['memory-budget-doc']);
      setHeader('内存预算与 CMA / DMA-BUF', '区分 VmRSS 与 VM_PFNMAP/VM_IO 映射的内核 DMA 物理页。');
      setToc([{ href: '#/ref/calc', label: '手算练习 (4)' }, { href: '#/topic/t2', label: 'T2 零拷贝与 Cache' }]);
      setPager({ route: '#/arch/concurrency', label: '并发与生命周期' }, { route: '#/arch/decisions', label: '核心设计取舍' });
    } else if (path === '#/arch/decisions') {
      showSections(['design-decisions-doc']);
      setHeader('核心设计取舍', '每个“为什么用 A 不用 B”的工程背景与边界条件。');
      setToc([{ href: '#/topic/t1', label: 'T1–T10 主题' }, { href: '#/m', label: '里程碑档案' }]);
      setPager({ route: '#/arch/memory', label: '内存预算' }, { route: '#/topic/t1', label: 'T1 V4L2 采集' });
    } else if (path.startsWith('#/topic/')) {
      const tid = path.replace('#/topic/', '');
      if (topicMap[tid]) { showSections(['v2-topic']); renderTopic(tid); } else matched = false;
    } else if (path === '#/m') { showSections(['v2-milestones']); renderMilestones(null); }
    else if (path.startsWith('#/m/')) {
      const mid = path.replace('#/m/', '');
      if (msMap[mid]) { showSections(['v2-milestones']); renderMilestones(mid); } else matched = false;
    } else if (path === '#/train') { showSections(['v2-train']); renderTrainPitches(); }
    else if (path === '#/train/resume') { showSections(['v2-train']); renderTrainResume(); }
    else if (path === '#/train/star') { showSections(['v2-train']); renderTrainStar(); }
    else if (path === '#/train/chains') { showSections(['v2-train']); renderTrainChains(params); }
    else if (path === '#/train/bank') { showSections(['v2-train']); renderTrainBank(params); }
    else if (path === '#/train/tough') { showSections(['v2-train']); renderTrainTough(); }
    else if (path === '#/train/mock') { showSections(['v2-train']); renderTrainMock(); }
    else if (path === '#/train/retro') { showSections(['v2-train']); renderTrainRetro(); }
    else if (path === '#/ref/metrics') { showSections(['v2-ref']); renderRefMetrics(); }
    else if (path === '#/ref/redlines') { showSections(['v2-ref']); renderRefRedlines(); }
    else if (path === '#/ref/calc') { showSections(['v2-ref']); renderRefCalc(); }
    else if (path === '#/ref/source') { showSections(['v2-ref']); renderRefSource(); }
    else if (path === '#/ref/glossary') { showSections(['v2-ref']); renderRefGlossary(); }
    else if (path === '#/ref/bg') { renderRefBg(params); }
    else if (path === '#/ref/runbook') {
      showSections(['quickstart-doc']);
      setHeader('双板运行手册（12 步 Bring-up）', '基于真实 CMake 与板端脚本；注意物理硬件单写者约束。');
      setToc([{ href: '#/topic/t10', label: 'T10 工程化与门禁' }, { href: '#/ref/source', label: '4 条调用链' }]);
      setPager({ route: '#/ref/bg', label: '背景知识附录' }, { route: '#/home', label: '回到首页' });
    } else matched = false;

    if (!matched) { history.replaceState(null, '', '#/home'); showSections(['v2-home']); renderHome(); }
    else { try { localStorage.setItem(LAST_ROUTE_KEY, full); } catch (_) {} }
    renderSidebar(matched ? path : '#/home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // --- Global Delegations ---
  document.addEventListener('click', (e) => {
    const mBtn = e.target.closest('[data-set-mastery]');
    if (mBtn) { setTier(mBtn.getAttribute('data-set-mastery'), Number(mBtn.getAttribute('data-tier'))); return; }
    const expBtn = e.target.closest('[data-export-recalls]');
    if (expBtn) { exportRecallsMarkdown(expBtn); return; }
    const tocBtn = e.target.closest('button.doc-toc-link[data-target]');
    if (tocBtn) {
      const el = document.getElementById(tocBtn.getAttribute('data-target'));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  document.addEventListener('input', (e) => {
    const ta = e.target.closest('textarea[data-recall-id]');
    if (ta) {
      recalls[ta.getAttribute('data-recall-id')] = ta.value;
      saveRecalls();
    }
  });

  // --- Theme & Interview Mode ---
  function applyTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (themeBtn) themeBtn.setAttribute('aria-pressed', String(dark));
    if (themeIcon) themeIcon.textContent = dark ? '☀️' : '🌙';
    if (themeLabel) themeLabel.textContent = dark ? '亮色' : '暗黑';
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch (_) {}
  }
  applyTheme(localStorage.getItem(THEME_KEY) === 'dark');
  if (themeBtn) themeBtn.addEventListener('click', () => applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark'));

  function applyInterviewMode(on) {
    document.body.classList.toggle('v2-interview-mode', on);
    if (interviewBtn) interviewBtn.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(INTERVIEW_MODE_KEY, on ? '1' : '0'); } catch (_) {}
  }
  applyInterviewMode(localStorage.getItem(INTERVIEW_MODE_KEY) === '1');
  if (interviewBtn) interviewBtn.addEventListener('click', () => applyInterviewMode(!document.body.classList.contains('v2-interview-mode')));
  if (progressPill) progressPill.addEventListener('click', () => { location.hash = '#/path'; });

  // --- Global Search (Ctrl/Cmd+K in capture phase) ---
  const searchModal = document.getElementById('docSearchModal');
  const searchOpenBtn = document.getElementById('docSearchOpenBtn');
  const searchCloseBtn = document.getElementById('docSearchCloseBtn');
  const searchBackdrop = document.getElementById('docSearchBackdrop');
  const searchInput = document.getElementById('docSearchInput');
  const searchResults = document.getElementById('docSearchResults');

  const SEARCH_INDEX = [
    ...TOPICS.map((t) => ({ type: '主题', title: `${t.code} ${t.title}`, desc: t.oneLiner, route: `#/topic/${t.id}` })),
    ...GLOSSARY.map((g) => ({ type: '术语', title: g.term, desc: g.def, route: '#/ref/glossary' })),
    ...CALL_CHAINS.map((c) => ({ type: '调用链', title: c.title, desc: c.desc, route: '#/ref/source' })),
    ...Object.values(METRICS).map((m) => ({ type: '指标', title: `${m.label}: ${m.value} ${m.unit}`, desc: `${m.sources || ''} ${m.condition}`, route: '#/ref/metrics' })),
    ...REDLINES.map((r) => ({ type: '红线', title: r.topic, desc: r.correctClaim, route: '#/ref/redlines' })),
    ...MILESTONES.map((m) => ({ type: '里程碑', title: `${m.code} ${m.title}`, desc: m.goal, route: `#/m/${m.id}` })),
    ...STAR_STORIES.map((s) => ({ type: 'STAR', title: s.title, desc: s.rootCause, route: '#/train/star' })),
    ...TOUGH_QS.map((q) => ({ type: '刁钻题', title: q.q, desc: q.intent, route: '#/train/tough' })),
    ...HAND_CALCS.map((c) => ({ type: '手算', title: c.title, desc: c.formula, route: '#/ref/calc' })),
    ...SOURCE_GUIDE.map((s) => ({ type: '源码', title: s.path, desc: `${s.sym} · ${s.ask}`, route: '#/ref/source' })),
    ...UNIQUE_QS.map((q) => ({ type: '题库', title: `${q.id.toUpperCase()} · ${q.question}`, desc: q.tag || '', route: `#/train/bank?q=${q.id}` })),
  ];

  function openSearch() {
    if (!searchModal) return;
    searchModal.hidden = false;
    if (searchInput) { searchInput.value = ''; searchInput.focus(); }
    renderSearch('');
  }
  function closeSearch() { if (searchModal) searchModal.hidden = true; }
  function renderSearch(q) {
    if (!searchResults) return;
    const kw = (q || '').trim().toLowerCase();
    const hits = kw ? SEARCH_INDEX.filter((it) => `${it.type} ${it.title} ${it.desc}`.toLowerCase().includes(kw)).slice(0, 35) : SEARCH_INDEX.slice(0, 14);
    searchResults.innerHTML = hits.length ? hits.map((it) => `<a href="${esc(it.route)}" class="doc-search-item" data-close-search="1">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px;"><span class="v2-chip">${esc(it.type)}</span><strong style="color:var(--ink);font-size:13.5px;">${esc(it.title)}</strong></div>
      <div class="v2-meta" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.desc)}</div>
    </a>`).join('') : '<div style="padding:18px;text-align:center;" class="v2-meta">未找到匹配结果</div>';
  }

  if (searchOpenBtn) searchOpenBtn.addEventListener('click', openSearch);
  if (searchCloseBtn) searchCloseBtn.addEventListener('click', closeSearch);
  if (searchBackdrop) searchBackdrop.addEventListener('click', closeSearch);
  if (searchInput) searchInput.addEventListener('input', () => renderSearch(searchInput.value));
  if (searchResults) searchResults.addEventListener('click', (e) => { if (e.target.closest('[data-close-search]')) closeSearch(); });
  document.querySelectorAll('[data-search-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (searchInput) { searchInput.value = chip.getAttribute('data-search-preset'); renderSearch(searchInput.value); searchInput.focus(); }
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) {
      e.preventDefault();
      e.stopPropagation();
      if (searchModal && searchModal.hidden) openSearch();
      else closeSearch();
    } else if (e.key === 'Escape') {
      if (searchModal && !searchModal.hidden) closeSearch();
      else if (docSidebar && docSidebar.classList.contains('is-open')) setDrawerOpen(false, true);
    }
  }, true);

  // --- Restored Banner (ONLY when restoring a non-home route on initial empty hash!) ---
  const savedRoute = localStorage.getItem(LAST_ROUTE_KEY);
  const initialHash = location.hash;
  if (!initialHash && savedRoute && savedRoute !== '#/home' && savedRoute.startsWith('#/')) {
    isInitialRestore = true;
    history.replaceState(null, '', savedRoute);
    if (restoredBanner && restoredText) {
      restoredText.textContent = `已自动恢复上次阅读位置：${savedRoute}`;
      restoredBanner.hidden = false;
    }
  } else if (restoredBanner) {
    restoredBanner.hidden = true;
  }
  if (restoredClose && restoredBanner) restoredClose.addEventListener('click', () => { restoredBanner.hidden = true; });

  window.addEventListener('hashchange', navigate);
  updateProgressUI();
  navigate();
})();
