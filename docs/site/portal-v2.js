// EdgeVision-RK v2 Documentation & Interview Training Portal
// 7-group sidebar, 3-tier mastery (migrated from v1), legacy route redirects,
// mock interview wizard, deduplicated bank, enhanced Ctrl+K search.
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
  const LAST_ROUTE_KEY = 'edgevision_doc_last_route_v1';
  const THEME_KEY = 'edgevision_doc_theme_v1';
  const INTERVIEW_MODE_KEY = 'edgevision_doc_interview_mode_v1';

  const TIER_LABELS = { 0: '未标', 1: '没看懂', 2: '能复述', 3: '能扛追问' };

  const COUNTS = window.EV_COUNTS || {};
  const METRICS = window.EV_METRICS || {};
  const REDLINES = window.EV_REDLINES || [];
  const RESUME_BULLETS = window.EV_RESUME_BULLETS || [];
  const ROLE_STATEMENT = window.EV_ROLE_STATEMENT || '';
  const HAND_CALCS = window.EV_HAND_CALCS || [];
  const SOURCE_GUIDE = window.EV_SOURCE_GUIDE || [];
  const LEARNING_PATH = window.EV_LEARNING_PATH || [];
  const TOPICS = window.EV_TOPICS || [];
  const MILESTONES = window.EV_MILESTONES_V2 || [];
  const PITCHES = window.EV_PITCHES || {};
  const STAR_STORIES = window.EV_STAR_STORIES || [];
  const CHAINS = window.EV_CHAINS_V2 || [];
  const TOUGH_QS = window.EV_TOUGH_QUESTIONS || [];
  const DROP_IDS = window.EV_DEDUP_DROP_IDS instanceof Set
    ? window.EV_DEDUP_DROP_IDS
    : new Set(window.EV_DEDUP_DROP_IDS || []);

  const topicMap = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
  const msMap = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));
  const chainMap = Object.fromEntries(CHAINS.map((c) => [c.id, c]));

  function getUniqueQuestions() {
    const raw = (typeof interviewQuestions !== 'undefined' && Array.isArray(interviewQuestions))
      ? interviewQuestions
      : [];
    const seen = new Set();
    const out = [];
    for (const q of raw) {
      if (!q || !q.id || DROP_IDS.has(q.id) || seen.has(q.id)) continue;
      seen.add(q.id);
      const topicId = typeof window.inferTopicForQuestion === 'function'
        ? window.inferTopicForQuestion(q)
        : 'role';
      out.push({ ...q, topicId });
    }
    return out;
  }

  const UNIQUE_QS = getUniqueQuestions();

  // --- Mastery Storage (v2 3-tier + one-time v1 migration) ---
  function loadMastery() {
    let data = {};
    try {
      const raw = localStorage.getItem(MASTERY_KEY_V2);
      if (raw) data = JSON.parse(raw) || {};
    } catch (_) {
      data = {};
    }
    if (!localStorage.getItem(MASTERY_KEY_V2)) {
      try {
        const legacy = JSON.parse(localStorage.getItem(MASTERY_KEY_V1) || '[]');
        if (Array.isArray(legacy) && legacy.length) {
          legacy.forEach((id) => {
            if (typeof id === 'string' && !DROP_IDS.has(id)) data[id] = 2;
          });
          localStorage.setItem(MASTERY_KEY_V2, JSON.stringify(data));
        }
      } catch (_) {}
    }
    return data;
  }

  let mastery = loadMastery();

  function saveMastery() {
    try {
      localStorage.setItem(MASTERY_KEY_V2, JSON.stringify(mastery));
    } catch (_) {}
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
    const weakQs = UNIQUE_QS.filter((q) => getTier(q.id) === 1);
    return { total, t1, t2, t3, pct, topicDone, weakTopics, weakQs };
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

  // --- Shared Metric Helpers ---
  function metricTooltip(m) {
    if (!m) return '';
    return `${m.condition} | 模式:${m.mode} | 板端:${m.board} | 重复:${m.repeats} | 来源:${m.source}`;
  }

  function renderMetricRows(keys) {
    return keys.map((k) => {
      const m = METRICS[k];
      if (!m) return '';
      const modeLabel = m.mode === 'live' ? '实流' : (m.mode === 'offline' ? '离线' : m.mode);
      const boardLabel = m.board === 'dual' ? '双板' : (m.board === 'single' ? '单板' : m.board);
      return `<tr>
        <td class="v2-label-cell"><strong>${esc(m.label)}</strong><div class="v2-meta">${esc(m.milestone)}</div></td>
        <td class="v2-num-cell"><strong style="font-family:var(--font-mono);color:var(--ink);">${esc(m.value)} ${esc(m.unit)}</strong></td>
        <td>${esc(m.condition)}</td>
        <td><span class="v2-chip">${esc(modeLabel)}</span> <span class="v2-chip">${esc(boardLabel)}</span><div class="v2-meta" style="margin-top:4px;">${esc(m.repeats)}</div></td>
        <td><code style="font-size:11.5px;">${esc(m.source)}</code></td>
      </tr>`;
    }).join('');
  }

  function renderMetricTable(keys) {
    return `<div class="v2-table-wrap"><table class="v2-table">
      <thead><tr><th>指标</th><th>实测值</th><th>测量条件</th><th>口径</th><th>证据来源</th></tr></thead>
      <tbody>${renderMetricRows(keys)}</tbody>
    </table></div>`;
  }

  // --- 7-Group Sidebar Definition ---
  const NAV_GROUPS = [
    {
      title: '0 首页',
      items: [{ route: '#/home', label: '项目总览与入口' }],
    },
    {
      title: '1 学习路径',
      items: [{ route: '#/path', label: '4 周计划与掌握进度' }],
    },
    {
      title: '2 系统全景',
      items: [
        { route: '#/arch', label: '架构总览与 M7–M12 链路' },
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
        ...MILESTONES.map((m) => ({
          route: `#/m/${m.id}`,
          label: `${m.code} ${m.title}`,
        })),
      ],
    },
    {
      title: '5 面试训练场',
      items: [
        { route: '#/train', label: '3 档项目自述 (30s/2m/5m)' },
        { route: '#/train/star', label: `难点故事 STAR (${STAR_STORIES.length})` },
        { route: '#/train/chains', label: `连环追问树 (${CHAINS.length}×6层)` },
        { route: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length}题)` },
        { route: '#/train/tough', label: `刁钻问题 (${TOUGH_QS.length})` },
        { route: '#/train/mock', label: '模拟面试向导' },
      ],
    },
    {
      title: '6 证据与附录',
      items: [
        { route: '#/ref/metrics', label: '实测口径总表' },
        { route: '#/ref/redlines', label: '红线与复测推翻' },
        { route: '#/ref/calc', label: `手算练习 (${HAND_CALCS.length})` },
        { route: '#/ref/source', label: `源码导读 (${SOURCE_GUIDE.length})` },
        { route: '#/ref/bg', label: '背景知识附录 (折叠)' },
        { route: '#/ref/runbook', label: '双板运行手册' },
      ],
    },
  ];

  // --- Legacy Route Redirects ---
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
    '#/project/m0': '#/m/m0',
    '#/project/m1': '#/m/m1',
    '#/project/m2': '#/m/m2',
    '#/project/m3': '#/m/m3',
    '#/project/m4': '#/m/m4',
    '#/project/m5': '#/m/m5',
    '#/project/m6': '#/m/m6',
    '#/project/m7': '#/m/m7',
    '#/project/m8': '#/m/m8',
    '#/project/m9': '#/m/m9',
    '#/project/m10': '#/m/m10',
    '#/project/m11': '#/m/m11',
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

    if (LEGACY_MAP[base]) {
      return { redirect: LEGACY_MAP[base] };
    }
    const qMatch = base.match(/^#\/interview\/(q\d+)$/i);
    if (qMatch) {
      return { redirect: `#/train/bank?q=${qMatch[1].toLowerCase()}` };
    }

    const params = new URLSearchParams(queryPart);
    return { path: base, params, full: clean };
  }

  // --- Shell DOM Refs ---
  const docSidebar = document.getElementById('docSidebar');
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

  // --- Render Sidebar ---
  function renderSidebar(activePath) {
    if (!docSidebar) return;
    docSidebar.innerHTML = NAV_GROUPS.map((g) => {
      const links = g.items.map((item) => {
        const isActive = activePath === item.route;
        const dot = item.masteryId
          ? `<span class="v2-nav-dot tier-${getTier(item.masteryId)}" title="${TIER_LABELS[getTier(item.masteryId)]}"></span>`
          : '';
        return `<a href="${esc(item.route)}" class="v2-nav-link ${isActive ? 'active' : ''}"><span class="v2-nav-label">${esc(item.label)}</span>${dot}</a>`;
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

  function setHeader(title, subtitle, rightHtml = '') {
    if (!docPageHeader) return;
    docPageHeader.innerHTML = `<div class="v2-topic-head">
      <div style="min-width:0;flex:1;">
        <h1 style="margin:0 0 4px;font-size:20px;line-height:1.35;color:var(--ink);">${esc(title)}</h1>
        <p style="margin:0;font-size:13.5px;color:var(--subtle);line-height:1.55;">${subtitle}</p>
      </div>
      ${rightHtml ? `<div style="flex-shrink:0;">${rightHtml}</div>` : ''}
    </div>`;
  }

  function setToc(items, masteryId = null) {
    if (!docToc) return;
    const s = computeStats();
    const links = items.map((it) =>
      `<a href="${esc(it.href)}" class="doc-toc-link" data-v2-scroll="${esc(it.scroll || '')}">${esc(it.label)}</a>`
    ).join('');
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

  // --- View Renderers ---

  function renderHome() {
    const host = document.getElementById('v2-home');
    if (!host) return;
    const s = computeStats();
    const kpiKeys = [
      'soak_12h_fps', 'm5_p99_config_c', 'soak_12h_rss',
      'm11_coco500_map', 'm11_ipc_hw', 'm12_soak_30m',
    ];
    const kpiHtml = kpiKeys.map((k) => {
      const m = METRICS[k];
      if (!m) return '';
      return `<div class="v2-kpi" title="${esc(metricTooltip(m))}">
        <div class="v2-kpi-label">${esc(m.label)} (${esc(m.milestone)})</div>
        <div class="v2-kpi-value">${esc(m.value)}<span>${esc(m.unit)}</span></div>
        <div class="v2-kpi-sub">${esc(m.mode === 'live' ? '实流' : '离线')} · ${esc(m.board === 'dual' ? '双板' : '单板')} · ${esc(m.repeats)}</div>
      </div>`;
    }).join('');

    const weakHtml = s.weakTopics.length
      ? s.weakTopics.slice(0, 4).map((t) => `<a href="#/topic/${esc(t.id)}" class="v2-chip is-warn">${esc(t.code)} ${esc(t.title)}</a>`).join(' ')
      : '<span class="v2-chip is-ok">8 个核心主题全部至少达到「能复述」</span>';

    const bulletsHtml = RESUME_BULLETS.map((b) => `
      <div class="v2-resume-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:14px;color:var(--ink);">${esc(b.title)}</strong>
          <a href="${esc(b.route)}" class="v2-chip is-primary">直达对应主题 ↗</a>
        </div>
        <p style="margin:0;font-size:13.5px;color:var(--muted);line-height:1.65;">${esc(b.text)}</p>
      </div>`).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-hero">
        <div>
          <p class="v2-meta" style="margin:0 0 6px;">${COUNTS.milestones || 13} 个里程碑（M0–M12） · ${COUNTS.libs || 19} 个 CMake 库（${COUNTS.staticLibs || 18} 静态） · ${COUNTS.exes || 31} 个可执行目标 · Rel/ASan ${esc(COUNTS.ctestRel || '19/19')} · TSan ${esc(COUNTS.ctestTsan || '11/11')}</p>
          <h1>EdgeVision-RK：学懂项目、扛住面试拷问</h1>
          <p class="v2-lead" style="margin-top:8px;">按「核心技术主题 T1–T8 + 统一证据口径 + 面试训练场」重组：每个结论都附板端条件与原始日志路径，每段源码都摘自真实仓库，所有已推翻的旧结论已隔离至 <a href="#/ref/redlines">红线页</a>。</p>
        </div>
        <div class="v2-dual-grid">
          <div class="v2-line-card">
            <h3>A 线 · 双板网关（M0–M6）</h3>
            <p>鲁班猫 1N（RK3566 + IMX415 2-lane）→ H.264/RTSP（4.804 Mbps）→ 鲁班猫 4（RK3588S）RGA + 3 核 RKNN INT8 + ByteTrack + OSD + MQTT。1 路真机 + 3 路模拟流连续 12 小时稳态 2,592,094 帧。</p>
            <div class="v2-btn-row"><a href="#/m/m5" class="v2-chip is-ok">M5 12h 长测</a><a href="#/arch/journey" class="v2-chip">15 站帧旅程</a></div>
          </div>
          <div class="v2-line-card">
            <h3>B 线 · 单板深化与复测（M7–M12）</h3>
            <p>在 RK3588S 单板完成 6-out 去 CPU 分支、OpenCL DMA-BUF（LRU 按 st_dev/st_ino）、4×A76 DotProd 向量扫库、SCM_RIGHTS 零拷贝 IPC、QoS 核隔离、M11 科学复测（推翻 3 条旧结论）与 M12 YAML 多模态网关 30 分钟长测。</p>
            <div class="v2-btn-row"><a href="#/m/m11" class="v2-chip is-warn">M11 推翻了什么</a><a href="#/m/m12" class="v2-chip is-primary">M12 多模态网关</a></div>
          </div>
        </div>
        <div class="v2-btn-row">
          <a href="#/path" class="v2-btn v2-btn-primary">开始 4 周学习路径</a>
          <a href="#/topic/t1" class="v2-btn">从 T1 采集看起</a>
          <a href="#/train/mock" class="v2-btn">直接模拟面试</a>
          <a href="#/ref/metrics" class="v2-btn">查 33 项实测口径</a>
        </div>
      </div>

      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <h2 style="margin:0;">6 项核心实测指标（悬停看测量条件与来源）</h2>
          <a href="#/ref/metrics" class="v2-chip">查看全部 ${Object.keys(METRICS).length} 项 →</a>
        </div>
        <div class="v2-kpi-grid">${kpiHtml}</div>
      </div>

      <div class="v2-grid-2">
        <div class="v2-card">
          <h2>当前薄弱点与继续学习</h2>
          <p>已过关核心主题 <strong>${s.topicDone}/${TOPICS.length}</strong>，总进度 <strong>${s.pct}%</strong>（能扛追问 ${s.t3} / 能复述 ${s.t2} / 没看懂 ${s.t1}）。</p>
          <div class="v2-progress-track" style="margin:10px 0 12px;">
            <div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>
            <div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>
            <div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>
          </div>
          <div class="v2-meta" style="margin-bottom:6px;">建议优先补强：</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${weakHtml}</div>
        </div>
        <div class="v2-card">
          <h2>分工说明与证据红线</h2>
          <p>${highlightTodos(ROLE_STATEMENT)}</p>
          <div class="v2-warn-box" style="margin-top:10px;">
            <strong>口述前先看红线：</strong>M11 科学复测已推翻 7 条早期口径或误传数字（含 IPC 加速比、QoS policy_c、DRAM 理论带宽、旧测试数）。<a href="#/ref/redlines">进入红线核对页 →</a>
          </div>
        </div>
      </div>

      <div class="v2-card">
        <h2 style="margin-bottom:12px;">4 条简历要点（已核验版本）</h2>
        <div class="v2-grid-2">${bulletsHtml}</div>
      </div>
    </div>`;

    setHeader('学习首页', '从系统全景 → 核心技术主题 T1–T8 → 面试训练场，逐层把项目学透。');
    setToc([
      { href: '#/path', label: '4 周学习路径' },
      { href: '#/topic/t1', label: 'T1 V4L2 采集' },
      { href: '#/m/m11', label: 'M11 科学复测' },
      { href: '#/train/mock', label: '模拟面试向导' },
      { href: '#/ref/redlines', label: '红线与推翻结论' },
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
        <td><a href="#/topic/${esc(t.id)}"><strong>${esc(t.code)} ${esc(t.title)}</strong></a></td>
        <td>${renderMasteryControl('topic:' + t.id, true)}</td>
        <td>${renderMasteryControl('chain:' + t.chainId, true)}</td>
        <td><a href="#/train/chains?c=${esc(t.chainId)}" class="v2-chip">追问链</a></td>
      </tr>`).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <h2>掌握度总览（本地自动保存）</h2>
        <p>三档标准：<strong>没看懂</strong>（概念模糊需回源码） / <strong>能复述</strong>（脱稿讲清原理与数字） / <strong>能扛追问</strong>（能回答边界、权衡与反事实）。</p>
        <div class="v2-progress-track" style="margin:10px 0 8px;">
          <div class="v2-progress-seg-3" style="width:${(s.t3 / s.total * 100).toFixed(1)}%"></div>
          <div class="v2-progress-seg-2" style="width:${(s.t2 / s.total * 100).toFixed(1)}%"></div>
          <div class="v2-progress-seg-1" style="width:${(s.t1 / s.total * 100).toFixed(1)}%"></div>
        </div>
        <div class="v2-meta">已标记：能扛追问 ${s.t3} · 能复述 ${s.t2} · 没看懂 ${s.t1} · 未标记 ${s.total - s.t1 - s.t2 - s.t3} · 主题过关 ${s.topicDone}/${TOPICS.length}</div>
      </div>
      ${weeksHtml}
      <div class="v2-card">
        <h2 style="margin-bottom:10px;">T1–T8 掌握矩阵</h2>
        <div class="v2-table-wrap"><table class="v2-table">
          <thead><tr><th>核心主题</th><th>主题理解度</th><th>6 层追问链</th><th>跳转</th></tr></thead>
          <tbody>${topicRows}</tbody>
        </table></div>
      </div>
    </div>`;

    setHeader('学习路径（4 周达标计划）', '每周都有明确出口标准，不求一次看完，求讲清原理、算清数字、扛住反事实。');
    setToc([
      { href: '#/topic/t1', label: '核心主题 T1–T8' },
      { href: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length})` },
      { href: '#/ref/calc', label: '手算练习 (4)' },
    ]);
    setPager({ route: '#/home', label: '0 首页' }, { route: '#/arch', label: '2 系统全景' });
  }

  function renderArchOverview() {
    const host = document.getElementById('v2-arch-overview');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <h2>仓库规模与双线结构</h2>
        <div class="v2-grid-4" style="margin-top:10px;">
          <div class="v2-kpi"><div class="v2-kpi-label">里程碑</div><div class="v2-kpi-value">${COUNTS.milestones || 13}<span>个</span></div><div class="v2-kpi-sub">M0–M6 双板 + M7–M12 单板</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">CMake 库</div><div class="v2-kpi-value">${COUNTS.libs || 19}<span>个</span></div><div class="v2-kpi-sub">${COUNTS.staticLibs || 18} 静态 + ev_build_options</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">可执行目标</div><div class="v2-kpi-value">${COUNTS.exes || 31}<span>个</span></div><div class="v2-kpi-sub">主网关 + 基准 + 工具 + 单测</div></div>
          <div class="v2-kpi"><div class="v2-kpi-label">CTest 门禁</div><div class="v2-kpi-value">${esc(COUNTS.ctestRel || '19/19')}<span>Rel/ASan</span></div><div class="v2-kpi-sub">TSan ${esc(COUNTS.ctestTsan || '11/11')} 全绿</div></div>
        </div>
        <div class="v2-btn-row" style="margin-top:14px;">
          <a href="#/arch/journey" class="v2-btn v2-btn-primary">走一遍 15 站帧旅程</a>
          <a href="#/arch/concurrency" class="v2-btn">并发与生命周期</a>
          <a href="#/arch/memory" class="v2-btn">内存预算</a>
          <a href="#/arch/decisions" class="v2-btn">核心设计取舍</a>
          <a href="#/ref/source" class="v2-btn">源码导读</a>
        </div>
      </div>
    </div>`;
    setHeader('系统全景与 M7–M12 链路定位', '先看双板与单板全貌，再进入下方的交互流程图查看每个里程碑优化了链路的哪一段。');
    setToc([
      { href: '#/arch/journey', label: '一帧 15 站旅程' },
      { href: '#/arch/concurrency', label: '并发与生命周期' },
      { href: '#/arch/memory', label: '内存预算' },
      { href: '#/arch/decisions', label: '核心设计取舍' },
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

    const altRows = (t.alternatives || []).map((a) => `
      <tr>
        <td><strong>${esc(a.option)}</strong></td>
        <td>${esc(a.pros)}</td>
        <td>${esc(a.cons)}</td>
        <td>${esc(a.whyNot)}</td>
      </tr>`).join('');

    const testsHtml = (t.selfTests || []).map((st, i) => `
      <details class="v2-details">
        <summary><span>自测 ${i + 1}：${esc(st.q)}</span></summary>
        <div class="v2-details-body">${esc(st.a)}</div>
      </details>`).join('');

    const pitfallsHtml = (t.pitfalls || []).map((p) => `<li>${esc(p)}</li>`).join('');
    const ce = t.codeExcerpt || {};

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
        <div class="v2-topic-sec-title">5. 真实源码摘录</div>
        <div class="v2-code-block">
          <div class="v2-code-head">
            <span>${esc(ce.file || '')}:${esc(ce.lines || '')}</span>
            <span>关键符号：${esc(ce.keySymbols || '')}</span>
          </div>
          <pre class="v2-code-pre">${esc(ce.code || '')}</pre>
        </div>
      </div>

      <div class="v2-card" id="sec-alt">
        <div class="v2-topic-sec-title">6. 备选方案对比（为什么没选别的）</div>
        <div class="v2-table-wrap"><table class="v2-table">
          <thead><tr><th>方案</th><th>优点</th><th>缺点</th><th>未选/取舍原因</th></tr></thead>
          <tbody>${altRows}</tbody>
        </table></div>
      </div>

      <div class="v2-card" id="sec-ev">
        <div class="v2-topic-sec-title">7. 实测证据（含口径与日志来源）</div>
        ${renderMetricTable(t.metricKeys || [])}
      </div>

      <div class="v2-card" id="sec-pit">
        <div class="v2-topic-sec-title">8. 边界和坑</div>
        <ul class="v2-list">${pitfallsHtml}</ul>
        <hr style="border:none;border-top:1px solid var(--border);margin:16px 0;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <h3 style="margin:0;">5 道自测题（先想答案再展开）</h3>
          <a href="#/train/chains?c=${esc(t.chainId)}" class="v2-btn v2-btn-primary">去练对应 6 层追问链 →</a>
        </div>
        ${testsHtml}
      </div>
    </div>`;

    setHeader(`${t.code} · ${t.title}`, `统一 8 段结构：定义 → 问题 → 图解 → 机制 → 真实源码 → 备选对比 → 实测证据 → 坑与自测`);
    setToc([
      { href: '#sec-def', scroll: 'sec-def', label: '1. 一句话定义' },
      { href: '#sec-prob', scroll: 'sec-prob', label: '2. 解决什么问题' },
      { href: '#sec-diag', scroll: 'sec-diag', label: '3. 原理图解' },
      { href: '#sec-mech', scroll: 'sec-mech', label: '4. 核心机制' },
      { href: '#sec-code', scroll: 'sec-code', label: '5. 真实源码摘录' },
      { href: '#sec-alt', scroll: 'sec-alt', label: '6. 备选方案对比' },
      { href: '#sec-ev', scroll: 'sec-ev', label: '7. 实测证据' },
      { href: '#sec-pit', scroll: 'sec-pit', label: '8. 边界、坑与自测' },
    ], 'topic:' + t.id);
    setPager(prev, next);
  }

  function renderMilestones(selectedId = null) {
    const host = document.getElementById('v2-milestones');
    if (!host) return;

    const stripHtml = `<div class="v2-ms-strip">${MILESTONES.map((m) => {
      const cls = m.id === 'm11' ? 'is-audit' : (m.line === 'dual' ? 'is-dual' : 'is-single');
      return `<a href="#/m/${esc(m.id)}" class="v2-ms-tile ${cls} ${selectedId === m.id ? 'active' : ''}">
        <span class="v2-ms-tile-code">${esc(m.code)}</span>
        <span class="v2-ms-tile-title">${esc(m.title)}</span>
      </a>`;
    }).join('')}</div>`;

    if (!selectedId) {
      const rows = MILESTONES.map((m) => `
        <tr>
          <td><a href="#/m/${esc(m.id)}"><strong>${esc(m.code)}</strong></a></td>
          <td><span class="v2-chip ${m.line === 'dual' ? 'is-ok' : (m.id === 'm11' ? 'is-warn' : 'is-primary')}">${m.line === 'dual' ? '双板 A 线' : (m.id === 'm11' ? '复测审计' : '单板 B 线')}</span></td>
          <td><strong>${esc(m.title)}</strong><div class="v2-meta">${esc(m.goal)}</div></td>
          <td>${(m.topicLinks || []).map((tl) => `<a href="#/topic/${esc(tl.id)}" class="v2-chip">${esc(tl.label)}</a>`).join(' ')}</td>
          <td>${esc(m.limitations)}</td>
        </tr>`).join('');
      host.innerHTML = `<div class="v2-page">
        <div class="v2-card">
          <h2>M0–M12 时间轴（${MILESTONES.length} 个里程碑）</h2>
          <p>绿色顶边 = 双板 A 线（M0–M6），蓝色 = 单板 B 线（M7–M10, M12），琥珀色 = 科学复测与纠偏（M11）。点击任意节点看统一 6 段档案。</p>
          <div style="margin-top:12px;">${stripHtml}</div>
        </div>
        <div class="v2-card">
          <div class="v2-table-wrap"><table class="v2-table">
            <thead><tr><th>编号</th><th>线别</th><th>标题与目标</th><th>关联主题</th><th>局限与未做</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>
      </div>`;
      setHeader('里程碑档案（M0–M12）', '按时间顺序查历史演进，所有 M7–M10 指标已以 M11 复测结论为准。');
      setToc(MILESTONES.map((m) => ({ href: `#/m/${m.id}`, label: `${m.code} ${m.title}` })));
      setPager({ route: '#/topic/t8', label: 'T8 观测与并发' }, { route: '#/train', label: '5 面试训练场' });
      return;
    }

    const m = msMap[selectedId] || MILESTONES[0];
    const idx = MILESTONES.indexOf(m);
    const prev = idx > 0 ? { route: `#/m/${MILESTONES[idx - 1].id}`, label: `${MILESTONES[idx - 1].code} ${MILESTONES[idx - 1].title}` } : { route: '#/m', label: 'M0–M12 总览' };
    const next = idx < MILESTONES.length - 1 ? { route: `#/m/${MILESTONES[idx + 1].id}`, label: `${MILESTONES[idx + 1].code} ${MILESTONES[idx + 1].title}` } : { route: '#/train', label: '5 面试训练场' };

    const metricBlock = (m.metricKeys && m.metricKeys.length)
      ? renderMetricTable(m.metricKeys)
      : '<div class="v2-muted-box">该里程碑以环境/骨架/连通性验证为主，无独立性能基准表。</div>';

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card v2-card-tight">${stripHtml}</div>
      ${m.id === 'm11' ? '<div class="v2-warn-box"><strong>本章重点：</strong>M11 用 5× 重复 + 100 Hz DMC 采样 + 全量 94,402 条 ftrace 事件 + Holm 校正，主动推翻了 M8–M10 早期 3 条核心结论，并补齐了 B2–B4 审计修复。对照旧→新口径请看 <a href="#/ref/redlines">红线页</a>。</div>' : ''}
      <div class="v2-card">
        <div class="v2-topic-sec-title">1. 目标</div>
        <p class="v2-lead" style="color:var(--ink);">${esc(m.goal)}</p>
      </div>
      <div class="v2-grid-2">
        <div class="v2-card">
          <div class="v2-topic-sec-title">2. 核心问题</div>
          <ul class="v2-list">${(m.problems || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        </div>
        <div class="v2-card">
          <div class="v2-topic-sec-title">3. 关联核心主题</div>
          <div class="v2-btn-row">${(m.topicLinks || []).map((tl) => `<a href="#/topic/${esc(tl.id)}" class="v2-btn">${esc(tl.label)} →</a>`).join('') || '<span class="v2-meta">无</span>'}</div>
        </div>
      </div>
      <div class="v2-card">
        <div class="v2-topic-sec-title">4. 实测证据（统一口径）</div>
        ${metricBlock}
      </div>
      <div class="v2-card">
        <div class="v2-topic-sec-title">5. 排障故事</div>
        <ul class="v2-list">${(m.debugStories || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
      </div>
      <div class="v2-card">
        <div class="v2-topic-sec-title">6. 局限与未做</div>
        <p>${esc(m.limitations)}</p>
      </div>
    </div>`;

    setHeader(`${m.code} · ${m.title}`, `状态：${m.status} · 线别：${m.line === 'dual' ? '双板 A 线' : (m.id === 'm11' ? '复测与审计' : '单板 B 线')}`);
    setToc([
      { href: '#/m', label: '返回时间轴总览' },
      { href: '#/ref/redlines', label: '红线与复测推翻' },
      { href: '#/ref/metrics', label: '全部口径表' },
    ]);
    setPager(prev, next);
  }

  // --- Training Ground ---
  let activePitchKey = 's30';
  function renderTrainPitches() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    const keys = ['s30', 'm2', 'm5'].filter((k) => PITCHES[k]);
    if (!PITCHES[activePitchKey]) activePitchKey = keys[0] || 's30';
    const cur = PITCHES[activePitchKey] || { title: '', text: '' };

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <div class="v2-tabs">
            ${keys.map((k) => `<button type="button" class="v2-tab ${k === activePitchKey ? 'active' : ''}" data-pitch-key="${k}">${esc(PITCHES[k].title)}</button>`).join('')}
          </div>
          <button type="button" class="v2-btn" id="v2CopyPitchBtn">复制当前自述</button>
        </div>
        <div class="v2-muted-box" style="font-size:15px;line-height:1.85;color:var(--ink);white-space:pre-line;">${highlightTodos(cur.text)}</div>
      </div>
      <div class="v2-grid-3">
        <a href="#/train/star" class="v2-card" style="text-decoration:none;">
          <h3>难点故事 STAR</h3>
          <p>${STAR_STORIES.length} 个完整排障闭环：情境 → 症状 → 假设 → 证据 → 根因 → 修复 → 结果 → 教训 → 追问。</p>
        </a>
        <a href="#/train/chains" class="v2-card" style="text-decoration:none;">
          <h3>连环追问树</h3>
          <p>${CHAINS.length} 条追问链与 T1–T8 一一对应，每条 6 层逐级揭示，最后一层必考反事实。</p>
        </a>
        <a href="#/train/mock" class="v2-card" style="text-decoration:none;">
          <h3>模拟面试向导</h3>
          <p>随机抽主题 → 先看自述题 → 逐层过 6 道追问 → 逐层自评 → 生成薄弱点回查清单。</p>
        </a>
      </div>
    </div>`;

    host.querySelectorAll('[data-pitch-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePitchKey = btn.getAttribute('data-pitch-key');
        renderTrainPitches();
      });
    });
    const copyBtn = document.getElementById('v2CopyPitchBtn');
    if (copyBtn) copyBtn.addEventListener('click', () => copyText(cur.text, copyBtn));

    setHeader('面试训练场 · 3 档项目自述', '把项目按 30 秒电梯版、2 分钟常规版、5 分钟深聊版准备到脱口而出。');
    setToc([
      { href: '#/train/star', label: `难点故事 (${STAR_STORIES.length})` },
      { href: '#/train/chains', label: `追问树 (${CHAINS.length}×6)` },
      { href: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length})` },
      { href: '#/train/tough', label: `刁钻问题 (${TOUGH_QS.length})` },
      { href: '#/train/mock', label: '模拟面试向导' },
    ]);
    setPager({ route: '#/m', label: '4 里程碑档案' }, { route: '#/train/star', label: '难点故事 STAR' });
  }

  function renderTrainStar() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">${STAR_STORIES.map((st) => `
      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <h2 style="margin:0 0 4px;">${esc(st.title)}</h2>
            <a href="#/topic/${esc(st.topicId)}" class="v2-chip is-primary">关联主题 ${esc((topicMap[st.topicId] || {}).code || st.topicId)}</a>
          </div>
          ${renderMasteryControl('star:' + st.id, true)}
        </div>
        <div class="v2-star-grid">
          <div class="v2-star-cell"><strong>情境 (Situation)</strong>${esc(st.situation)}</div>
          <div class="v2-star-cell"><strong>症状 (Symptom)</strong>${esc(st.symptom)}</div>
          <div class="v2-star-cell"><strong>假设 (Hypotheses)</strong>${esc(st.hypotheses)}</div>
          <div class="v2-star-cell"><strong>验证证据 (Evidence)</strong>${esc(st.evidence)}</div>
          <div class="v2-star-cell"><strong>根因 (Root Cause)</strong>${esc(st.rootCause)}</div>
          <div class="v2-star-cell"><strong>修复 (Fix)</strong>${esc(st.fix)}</div>
          <div class="v2-star-cell"><strong>实测结果 (Result)</strong>${esc(st.result)}</div>
          <div class="v2-star-cell"><strong>经验教训 (Lesson)</strong>${esc(st.lesson)}</div>
        </div>
        <details class="v2-details" style="margin-top:10px;">
          <summary>可能遇到的后续追问（${(st.followUps || []).length} 条）</summary>
          <div class="v2-details-body">
            <ul class="v2-list">${(st.followUps || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
          </div>
        </details>
      </div>`).join('')}</div>`;
    setHeader(`难点故事 STAR（${STAR_STORIES.length} 个）`, '面试官问“印象最深的一次排障”时，按 假设 → 证据 → 根因 → 量化结果 的顺序讲。');
    setToc(STAR_STORIES.map((s) => ({ href: '#/train/star', label: s.title.slice(0, 18) })));
    setPager({ route: '#/train', label: '3 档项目自述' }, { route: '#/train/chains', label: '连环追问树' });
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

    const tabsHtml = CHAINS.map((c) => {
      return `<button type="button" class="v2-tab ${c.id === ch.id ? 'active' : ''}" data-chain-tab="${esc(c.id)}">${esc(c.title)}</button>`;
    }).join('');

    const stepsHtml = steps.slice(0, chainRevealCount).map((st, idx) => {
      const isCounter = idx === steps.length - 1;
      return `<div class="v2-chain-step ${isCounter ? 'is-counter' : ''}">
        <div class="v2-chain-stage">${esc(st.stage)}${isCounter ? ' · 必考权衡' : ''}</div>
        <div style="font-size:15px;font-weight:700;color:var(--ink);">${esc(st.ask)}</div>
        <details class="v2-details">
          <summary>先自己口述 30 秒，再点击核对关键词与参考答案</summary>
          <div class="v2-details-body">
            <div style="margin-bottom:6px;"><span class="v2-chip is-primary">关键词：${esc(st.keywords)}</span></div>
            <div>${esc(st.ans)}</div>
          </div>
        </details>
      </div>`;
    }).join('');

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-tabs" style="margin-bottom:12px;">${tabsHtml}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div class="v2-btn-row">
            <a href="#/topic/${esc(ch.topicId)}" class="v2-chip is-primary">回看主题 ${esc((topicMap[ch.topicId] || {}).code || '')}</a>
            <span class="v2-meta">已揭示 ${chainRevealCount}/${steps.length} 层</span>
          </div>
          ${renderMasteryControl('chain:' + ch.id)}
        </div>
      </div>
      ${stepsHtml}
      <div class="v2-btn-row">
        ${chainRevealCount < steps.length ? `<button type="button" class="v2-btn v2-btn-primary" id="v2ChainNextBtn">继续下一层追问 (${chainRevealCount + 1}/${steps.length})</button>` : '<span class="v2-chip is-ok">已展开全部 6 层</span>'}
        <button type="button" class="v2-btn" id="v2ChainAllBtn">全部展开</button>
        <button type="button" class="v2-btn" id="v2ChainResetBtn">重置到第 1 层</button>
      </div>
    </div>`;

    host.querySelectorAll('[data-chain-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeChainId = btn.getAttribute('data-chain-tab');
        chainRevealCount = 1;
        renderTrainChains();
      });
    });
    const nextBtn = document.getElementById('v2ChainNextBtn');
    if (nextBtn) nextBtn.addEventListener('click', () => { chainRevealCount = Math.min(steps.length, chainRevealCount + 1); renderTrainChains(); });
    const allBtn = document.getElementById('v2ChainAllBtn');
    if (allBtn) allBtn.addEventListener('click', () => { chainRevealCount = steps.length; renderTrainChains(); });
    const rstBtn = document.getElementById('v2ChainResetBtn');
    if (rstBtn) rstBtn.addEventListener('click', () => { chainRevealCount = 1; renderTrainChains(); });

    setHeader('连环追问树（8 条 × 6 层）', '逐层模拟面试官深挖，最后一层「反事实」专考条件变化后的取舍能力。');
    setToc(CHAINS.map((c) => ({ href: `#/train/chains?c=${c.id}`, label: c.title })));
    setPager({ route: '#/train/star', label: '难点故事 STAR' }, { route: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length})` });
  }

  // Question Bank state
  let bankTopic = 'all';
  let bankOnlyUnmastered = false;
  let bankQuery = '';
  let bankRandomSet = null;
  let bankHighlightId = null;

  function renderTrainBank(params) {
    const host = document.getElementById('v2-train');
    if (!host) return;
    const reqQ = params && params.get('q');
    if (reqQ) {
      bankTopic = 'all';
      bankOnlyUnmastered = false;
      bankQuery = '';
      bankRandomSet = null;
      bankHighlightId = reqQ.toLowerCase();
    }

    let list = UNIQUE_QS.filter((q) => {
      if (bankRandomSet && !bankRandomSet.has(q.id)) return false;
      if (bankTopic !== 'all' && q.topicId !== bankTopic) return false;
      if (bankOnlyUnmastered && getTier(q.id) >= 2) return false;
      if (bankQuery) {
        const hay = `${q.id} ${q.question} ${q.tag || ''} ${q.focus || ''} ${q.answer || ''}`.toLowerCase();
        if (!hay.includes(bankQuery.toLowerCase())) return false;
      }
      return true;
    });

    const cardsHtml = list.length
      ? list.map((q) => {
        const t = topicMap[q.topicId];
        const isHi = bankHighlightId === q.id.toLowerCase();
        return `<div class="v2-q-card ${isHi ? 'is-highlight' : ''}" id="bank-${esc(q.id)}">
          <div class="v2-q-head">
            <div class="v2-btn-row" style="gap:6px;">
              <span class="v2-chip">${esc(q.id.toUpperCase())}</span>
              ${t ? `<a href="#/topic/${esc(t.id)}" class="v2-chip is-primary">${esc(t.code)} ${esc(t.title)}</a>` : '<span class="v2-chip">综合/角色</span>'}
              ${q.tag ? `<span class="v2-meta">${esc(q.tag)}</span>` : ''}
            </div>
            ${renderMasteryControl(q.id, true)}
          </div>
          <h3 class="v2-q-title">${esc(q.question)}</h3>
          ${q.focus ? `<div class="v2-meta">考察意图：${esc(q.focus)}</div>` : ''}
          <details class="v2-details" ${isHi ? 'open' : ''}>
            <summary>参考回答（默认折叠，先自己答再看）</summary>
            <div class="v2-details-body">
              <div>${esc(q.answer || '')}</div>
              ${q.ref ? `<div class="v2-meta" style="margin-top:8px;">源码/文档：<code>${esc(q.ref)}</code></div>` : ''}
            </div>
          </details>
        </div>`;
      }).join('')
      : '<div class="v2-card"><p>当前筛选条件下没有题目，尝试清空关键词或切换筛选。</p></div>';

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <div class="v2-filter-bar" style="margin-bottom:10px;">
          <input type="text" class="v2-input" id="v2BankSearch" placeholder="按关键词/题号筛选（如 DMA-BUF、q23、seqlock）…" value="${esc(bankQuery)}">
          <select class="v2-select" id="v2BankTopic">
            <option value="all" ${bankTopic === 'all' ? 'selected' : ''}>全部主题 (${UNIQUE_QS.length})</option>
            ${TOPICS.map((t) => `<option value="${esc(t.id)}" ${bankTopic === t.id ? 'selected' : ''}>${esc(t.code)} ${esc(t.title)}</option>`).join('')}
            <option value="role" ${bankTopic === 'role' ? 'selected' : ''}>综合 / 角色与工程</option>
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
          <span class="v2-meta">当前显示 <strong>${list.length}</strong> / ${UNIQUE_QS.length} 题（已去重移除 ${DROP_IDS.size} 道旧口径重复题）</span>
        </div>
      </div>
      ${cardsHtml}
    </div>`;

    const sInput = document.getElementById('v2BankSearch');
    if (sInput) sInput.addEventListener('input', () => {
      bankQuery = sInput.value.trim();
      bankHighlightId = null;
      const pos = sInput.selectionStart;
      renderTrainBank();
      const ni = document.getElementById('v2BankSearch');
      if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (_) {} }
    });
    const tSel = document.getElementById('v2BankTopic');
    if (tSel) tSel.addEventListener('change', () => { bankTopic = tSel.value; bankRandomSet = null; bankHighlightId = null; renderTrainBank(); });
    const um = document.getElementById('v2BankUnmastered');
    if (um) um.addEventListener('change', () => { bankOnlyUnmastered = um.checked; bankHighlightId = null; renderTrainBank(); });
    host.querySelectorAll('[data-rand-n]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const n = Number(btn.getAttribute('data-rand-n'));
        const pool = UNIQUE_QS.filter((q) => (bankTopic === 'all' || q.topicId === bankTopic) && (!bankOnlyUnmastered || getTier(q.id) < 2));
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        bankRandomSet = new Set(pool.slice(0, n).map((q) => q.id));
        bankHighlightId = null;
        renderTrainBank();
      });
    });
    const clr = document.getElementById('v2BankClearRand');
    if (clr) clr.addEventListener('click', () => { bankRandomSet = null; renderTrainBank(); });

    if (bankHighlightId) {
      setTimeout(() => {
        const el = document.getElementById('bank-' + bankHighlightId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }

    setHeader(`去重题库（共 ${UNIQUE_QS.length} 题）`, `已剔除 ${DROP_IDS.size} 道被 M11 复测覆盖的重复旧题；所有答案默认折叠，鼓励先自答再核对。`);
    setToc([
      { href: '#/train/chains', label: '连环追问树' },
      { href: '#/train/tough', label: '刁钻问题' },
      { href: '#/train/mock', label: '模拟面试向导' },
    ]);
    setPager({ route: '#/train/chains', label: '连环追问树' }, { route: '#/train/tough', label: '刁钻问题' });
  }

  function renderTrainTough() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">${TOUGH_QS.map((tq, i) => `
      <div class="v2-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="v2-chip is-warn">刁钻题 ${i + 1}</span>
          ${tq.link ? `<a href="${esc(tq.link)}" class="v2-chip">证据/源码 ↗</a>` : ''}
        </div>
        <h3 style="margin:0 0 6px;">${esc(tq.q)}</h3>
        <div class="v2-meta" style="margin-bottom:4px;"><strong>面试官意图：</strong>${esc(tq.intent)}</div>
        <div class="v2-meta" style="margin-bottom:10px;"><strong>应对策略：</strong>${esc(tq.strategy)}</div>
        <details class="v2-details">
          <summary>展开参考话术</summary>
          <div class="v2-details-body">${highlightTodos(tq.answer)}</div>
        </details>
      </div>`).join('')}</div>`;
    setHeader(`刁钻问题专区（${TOUGH_QS.length} 题）`, '针对 AI 辅助、单路真机、数据口径推翻、方案局限等高压问题的坦诚回应策略。');
    setToc([{ href: '#/ref/redlines', label: '红线与复测推翻' }, { href: '#/train/mock', label: '模拟面试向导' }]);
    setPager({ route: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length})` }, { route: '#/train/mock', label: '模拟面试向导' });
  }

  // Mock Interview Wizard state
  let mockState = { chainId: null, step: 0, ratings: [], revealed: false };
  function startMock(chainId) {
    const cid = chainId || CHAINS[Math.floor(Math.random() * CHAINS.length)].id;
    mockState = { chainId: cid, step: 0, ratings: [], revealed: false };
    renderTrainMock();
  }

  function renderTrainMock() {
    const host = document.getElementById('v2-train');
    if (!host) return;
    if (!mockState.chainId) {
      host.innerHTML = `<div class="v2-page">
        <div class="v2-card">
          <h2>模拟面试向导</h2>
          <p>随机抽取或指定 1 个主题（T1–T8），模拟真实面试官连环追问 6 层：每层先口述 → 点击揭示关键词/参考答案 → 自评 3 档掌握度 → 结束后生成薄弱层与回查链接。</p>
          <div class="v2-btn-row" style="margin-top:12px;">
            <button type="button" class="v2-btn v2-btn-primary" id="v2MockRandBtn">随机抽取主题开始</button>
          </div>
        </div>
        <div class="v2-grid-2">
          ${CHAINS.map((c) => {
            return `<div class="v2-card v2-card-tight" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <div style="min-width:0;"><strong>${esc(c.title)}</strong><div class="v2-meta">6 层追问（含反事实）</div></div>
              <button type="button" class="v2-btn" data-mock-start="${esc(c.id)}">开始</button>
            </div>`;
          }).join('')}
        </div>
      </div>`;
      const rb = document.getElementById('v2MockRandBtn');
      if (rb) rb.addEventListener('click', () => startMock(null));
      host.querySelectorAll('[data-mock-start]').forEach((b) => {
        b.addEventListener('click', () => startMock(b.getAttribute('data-mock-start')));
      });
    } else {
      const ch = chainMap[mockState.chainId] || CHAINS[0];
      const t = topicMap[ch.topicId];
      const steps = ch.steps || [];

      if (mockState.step >= steps.length) {
        const weak = steps.map((st, i) => ({ st, i, r: mockState.ratings[i] || 0 })).filter((x) => x.r <= 1);
        const avg = mockState.ratings.length ? (mockState.ratings.reduce((a, b) => a + b, 0) / mockState.ratings.length).toFixed(2) : '0';
        host.innerHTML = `<div class="v2-page">
          <div class="v2-mock-card">
            <h2 style="margin:0;">模拟完成：${esc(ch.title)}</h2>
            <p class="v2-meta" style="margin:0;">平均自评：<strong>${avg} / 3.00</strong> · 需补强层数：<strong>${weak.length}</strong></p>
            <div class="v2-mock-steps-bar">
              ${steps.map((_, i) => `<div class="v2-mock-pip is-${mockState.ratings[i] || 0}"></div>`).join('')}
            </div>
            ${weak.length
              ? `<div class="v2-warn-box"><strong>建议回查以下薄弱层：</strong><ul class="v2-list" style="margin-top:6px;">${weak.map((w) => `<li>${esc(w.st.stage)}：${esc(w.st.ask)}（当前：${TIER_LABELS[w.r]}）</li>`).join('')}</ul></div>`
              : '<div class="v2-ok-box"><strong>全部 6 层至少达到「能复述」！</strong> 可以继续挑战下一个主题或抽练刁钻题。</div>'}
            <div class="v2-btn-row">
              <a href="#/topic/${esc(ch.topicId)}" class="v2-btn v2-btn-primary">回看对应主题 ${esc(t ? t.code : '')}</a>
              <button type="button" class="v2-btn" id="v2MockAgainBtn">再抽一个主题</button>
              <button type="button" class="v2-btn" id="v2MockMenuBtn">返回主题列表</button>
            </div>
          </div>
        </div>`;
        const ag = document.getElementById('v2MockAgainBtn');
        if (ag) ag.addEventListener('click', () => startMock(null));
        const mn = document.getElementById('v2MockMenuBtn');
        if (mn) mn.addEventListener('click', () => { mockState.chainId = null; renderTrainMock(); });
      } else {
        const cur = steps[mockState.step];
        const isCounter = mockState.step === steps.length - 1;
        host.innerHTML = `<div class="v2-page">
          <div class="v2-mock-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="v2-chip is-primary">${esc(ch.title)}</span>
              <span class="v2-meta">第 ${mockState.step + 1} / ${steps.length} 层${isCounter ? ' · 反事实考题' : ''}</span>
            </div>
            <div class="v2-mock-steps-bar">
              ${steps.map((_, i) => `<div class="v2-mock-pip ${i === mockState.step ? 'is-current' : (i < mockState.step ? 'is-' + (mockState.ratings[i] || 0) : '')}"></div>`).join('')}
            </div>
            ${mockState.step === 0 && t ? `<div class="v2-info-box"><strong>热身开场：</strong>请用 30 秒先讲清「${esc(t.title)}」在本项目里解决了什么问题（参考：<a href="#/topic/${esc(t.id)}">查看主题页</a>）。</div>` : ''}
            <div>
              <div class="v2-chain-stage">${esc(cur.stage)}</div>
              <h2 style="margin:6px 0 0;font-size:19px;">${esc(cur.ask)}</h2>
            </div>
            ${!mockState.revealed
              ? `<div class="v2-btn-row"><button type="button" class="v2-btn v2-btn-primary" id="v2MockRevealBtn">已口述完毕，查看关键词与参考答案</button></div>`
              : `<div class="v2-muted-box">
                  <div style="margin-bottom:8px;"><span class="v2-chip is-primary">关键词：${esc(cur.keywords)}</span></div>
                  <div style="color:var(--ink);">${esc(cur.ans)}</div>
                </div>
                <div>
                  <div class="v2-meta" style="margin-bottom:6px;">给这一层的作答打分并进入下一层：</div>
                  <div class="v2-btn-row">
                    <button type="button" class="v2-mastery-btn is-active-1" data-mock-rate="1">没看懂</button>
                    <button type="button" class="v2-mastery-btn is-active-2" data-mock-rate="2">能复述</button>
                    <button type="button" class="v2-mastery-btn is-active-3" data-mock-rate="3">能扛追问</button>
                  </div>
                </div>`}
            <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;justify-content:space-between;align-items:center;">
              <button type="button" class="v2-btn" id="v2MockExitBtn">退出本次模拟</button>
              <a href="#/train/tough" class="v2-meta">想练高压追问？看刁钻问题 →</a>
            </div>
          </div>
        </div>`;

        const rev = document.getElementById('v2MockRevealBtn');
        if (rev) rev.addEventListener('click', () => { mockState.revealed = true; renderTrainMock(); });
        const ex = document.getElementById('v2MockExitBtn');
        if (ex) ex.addEventListener('click', () => { mockState.chainId = null; renderTrainMock(); });
        host.querySelectorAll('[data-mock-rate]').forEach((b) => {
          b.addEventListener('click', () => {
            const r = Number(b.getAttribute('data-mock-rate'));
            mockState.ratings[mockState.step] = r;
            const lowest = Math.min(...mockState.ratings.filter(Boolean));
            if (mockState.step === steps.length - 1) {
              mastery['chain:' + ch.id] = lowest;
              saveMastery();
              updateProgressUI();
            }
            mockState.step++;
            mockState.revealed = false;
            renderTrainMock();
          });
        });
      }
    }

    setHeader('模拟面试向导', '不看提示自己答完 6 层，再对照关键词找缺口。');
    setToc([{ href: '#/train/chains', label: '浏览全部追问树' }, { href: '#/train/bank', label: `去重题库 (${UNIQUE_QS.length})` }]);
    setPager({ route: '#/train/tough', label: '刁钻问题' }, { route: '#/ref/metrics', label: '6 证据与附录 · 口径表' });
  }

  // --- Reference & Appendix ---
  let metricModeFilter = 'all';
  let metricTopicFilter = 'all';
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
            <option value="offline" ${metricModeFilter === 'offline' ? 'selected' : ''}>离线 (offline)</option>
            <option value="dual" ${metricModeFilter === 'dual' ? 'selected' : ''}>双板 (dual)</option>
            <option value="single" ${metricModeFilter === 'single' ? 'selected' : ''}>单板 (single)</option>
          </select>
          <select class="v2-select" id="v2MetricTopic">
            <option value="all" ${metricTopicFilter === 'all' ? 'selected' : ''}>全部主题</option>
            ${TOPICS.map((t) => `<option value="${esc(t.id)}" ${metricTopicFilter === t.id ? 'selected' : ''}>${esc(t.code)} ${esc(t.title)}</option>`).join('')}
          </select>
          <span class="v2-meta">显示 <strong>${keys.length}</strong> / ${Object.keys(METRICS).length} 项权威实测指标</span>
        </div>
        ${renderMetricTable(keys)}
      </div>
      <div class="v2-card">
        <h2 style="margin-bottom:10px;">4 条简历要点 &amp; 个人分工</h2>
        <div class="v2-grid-2" style="margin-bottom:12px;">
          ${RESUME_BULLETS.map((b) => `<div class="v2-resume-card"><strong style="color:var(--ink);font-size:14px;">${esc(b.title)}</strong><p style="margin:0;font-size:13.5px;color:var(--muted);">${esc(b.text)}</p></div>`).join('')}
        </div>
        <div class="v2-muted-box">${highlightTodos(ROLE_STATEMENT)}</div>
      </div>
    </div>`;

    document.getElementById('v2MetricMode').addEventListener('change', (e) => { metricModeFilter = e.target.value; renderRefMetrics(); });
    document.getElementById('v2MetricTopic').addEventListener('change', (e) => { metricTopicFilter = e.target.value; renderRefMetrics(); });

    setHeader('实测口径总表（Single Source of Truth）', '全站指标均引自此处，区分实流/离线、单板/双板、重复次数与原始证据文件。');
    setToc([
      { href: '#/ref/redlines', label: '红线与复测推翻' },
      { href: '#/ref/calc', label: '手算练习 (4)' },
      { href: '#/ref/source', label: '源码导读 (14)' },
    ]);
    setPager({ route: '#/train/mock', label: '模拟面试向导' }, { route: '#/ref/redlines', label: '红线与复测推翻' });
  }

  function renderRefRedlines() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-warn-box">
        <strong>为什么单独建这一页？</strong> 全站其它页面已彻底删除以下被推翻或误传的旧数字；仅在此处集中保留「旧口径 → 正确口径 → 为什么错 → 面试怎么讲」，方便你反制追问并展示工程诚信。
      </div>
      ${REDLINES.map((r, i) => `
        <div class="v2-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <h3 style="margin:0;">${i + 1}. ${esc(r.topic)}</h3>
            <span class="v2-chip is-danger">禁止再讲旧口径</span>
          </div>
          <div class="v2-grid-2" style="margin-bottom:10px;">
            <div class="v2-muted-box" style="border-left:3px solid #ef4444;">
              <div class="v2-meta">已推翻 / 误传旧口径</div>
              <div style="color:var(--ink);text-decoration:line-through;margin-top:3px;">${esc(r.oldClaim)}</div>
            </div>
            <div class="v2-ok-box">
              <div class="v2-meta">正确实测口径</div>
              <div style="color:var(--ink);font-weight:600;margin-top:3px;">${esc(r.correctClaim)}</div>
            </div>
          </div>
          <p><strong>原因：</strong>${esc(r.reason)}</p>
          <p><strong>面试怎么讲：</strong>${esc(r.howToSayInInterview)}</p>
          <div class="v2-meta">依据：<code>${esc(r.source)}</code></div>
        </div>`).join('')}
    </div>`;
    setHeader(`红线与复测推翻（${REDLINES.length} 条）`, '面试前必过一遍：宁可主动说清边界，也不要被一句追问抓出旧口径。');
    setToc([{ href: '#/m/m11', label: 'M11 复测档案' }, { href: '#/ref/metrics', label: '权威口径表' }]);
    setPager({ route: '#/ref/metrics', label: '实测口径总表' }, { route: '#/ref/calc', label: '手算练习 (4)' });
  }

  function renderRefCalc() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-info-box">面试常让白板手算单帧字节、码率、每 token 访存或理论带宽。先拿起笔自己算完，再展开核对步骤与板端实测值。</div>
      ${HAND_CALCS.map((c, i) => `
        <div class="v2-card">
          <h2 style="margin-bottom:6px;">练习 ${i + 1} · ${esc(c.title)}</h2>
          <p>${esc(c.prompt)}</p>
          <div class="v2-meta" style="margin-bottom:10px;">公式提示：<code>${esc(c.formula)}</code></div>
          <details class="v2-details">
            <summary>展开分步推导与实测对照</summary>
            <div class="v2-details-body">
              <ol style="margin:0 0 10px;padding-left:20px;">${(c.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
              <div class="v2-ok-box"><strong>答案：</strong>${esc(c.answer)}<div class="v2-meta" style="margin-top:4px;">${esc(c.compare)}</div></div>
            </div>
          </details>
        </div>`).join('')}
    </div>`;
    setHeader(`手算练习（${HAND_CALCS.length} 题）`, '核心数字自己会算，才能在白板题上稳住节奏。');
    setToc(HAND_CALCS.map((c, i) => ({ href: '#/ref/calc', label: `${i + 1}. ${c.title.slice(0, 14)}` })));
    setPager({ route: '#/ref/redlines', label: '红线与复测推翻' }, { route: '#/ref/source', label: '源码导读 (14)' });
  }

  function renderRefSource() {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <p style="margin-bottom:12px;">全部 <strong>${SOURCE_GUIDE.length}</strong> 条路径均已在本地仓库 <code>EdgeVision-RK/</code> 核验存在。面试前建议对照 IDE 走读每个关键符号，确保能说出“为什么这么写、出错会怎样”。</p>
        <div class="v2-table-wrap"><table class="v2-table">
          <thead><tr><th>源码路径</th><th>关键函数 / 符号</th><th>面试官常问</th></tr></thead>
          <tbody>
            ${SOURCE_GUIDE.map((s) => `<tr>
              <td><code>${esc(s.path)}</code></td>
              <td><code style="color:var(--ink);">${esc(s.sym)}</code></td>
              <td>${esc(s.ask)}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    </div>`;
    setHeader(`源码导读清单（${SOURCE_GUIDE.length} 条关键路径）`, '直接对着真实文件走读，比背概念稳十倍。');
    setToc([{ href: '#/topic/t1', label: '看主题里的源码摘录' }, { href: '#/ref/bg', label: '背景知识附录' }]);
    setPager({ route: '#/ref/calc', label: '手算练习 (4)' }, { route: '#/ref/bg', label: '背景知识附录' });
  }

  const BG_ITEMS = [
    { key: 'cpp', sec: 'cpp17-embedded', title: 'C++17 与嵌入式基础', where: 'T1 HeldFrame / T4 ReorderBuffer / T8 线程池与无锁队列', topic: '#/topic/t1' },
    { key: 'v4l2', sec: 'v4l2-deep', title: 'V4L2 与 rkisp 采集原理', where: 'T1 摄像头 MPLANE NV12 与 EXPBUF 导出', topic: '#/topic/t1' },
    { key: 'ipc', sec: 'linux-ipc-doc', title: 'Linux IPC 机制全景', where: 'T6 Unix Domain Socket + SCM_RIGHTS 跨进程传 fd', topic: '#/topic/t6' },
    { key: 'net', sec: 'network-doc', title: '网络协议与 RTSP/MQTT', where: 'A 线双板推流 (4.804 Mbps) 与事件总线', topic: '#/m/m4' },
    { key: 'os', sec: 'os-doc', title: '操作系统与调度/内存基础', where: 'T2 Cache 一致性 / T7 SCHED_FIFO 与绑核', topic: '#/topic/t7' },
    { key: 'ai', sec: 'edge-ai-guide', title: '端侧 AI 与量化概念基础', where: 'T3 INT8 量化 / T5 ByteTrack & CLIP 检索', topic: '#/topic/t3' },
  ];

  function renderRefBg(params) {
    const host = document.getElementById('v2-ref');
    if (!host) return;
    const openKey = params && params.get('open');
    const selected = BG_ITEMS.find((x) => x.key === openKey) || null;

    host.innerHTML = `<div class="v2-page">
      <div class="v2-card">
        <p style="margin-bottom:12px;">背景知识属于通用八股，默认折叠存放，避免喧宾夺主。需要补某一块时点开即可；顶部都标了「本项目用在哪」，学完记得回到主线主题。</p>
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

    if (selected) showSections(['v2-ref', selected.sec]);
    else showSections(['v2-ref']);

    setHeader('背景知识附录（默认折叠）', '通用 C++ / V4L2 / IPC / 网络 / OS / 端侧 AI 资料按需展开，不干扰项目主线。');
    setToc(BG_ITEMS.map((b) => ({ href: `#/ref/bg?open=${b.key}`, label: b.title })));
    setPager({ route: '#/ref/source', label: '源码导读 (14)' }, { route: '#/ref/runbook', label: '双板运行手册' });
  }

  // --- Main Router ---
  function navigate() {
    const res = resolveRoute(location.hash);
    if (res.redirect) {
      if (location.hash !== res.redirect) {
        history.replaceState(null, '', res.redirect);
      }
      navigate();
      return;
    }

    const { path, params, full } = res;
    let matched = true;

    if (path === '#/home') {
      showSections(['v2-home']);
      renderHome();
    } else if (path === '#/path') {
      showSections(['v2-path']);
      renderPath();
    } else if (path === '#/arch') {
      showSections(['v2-arch-overview', 'single-board-overview']);
      renderArchOverview();
    } else if (path === '#/arch/journey') {
      showSections(['frame-journey']);
      setHeader('一帧图像的旅程（15 站交互）', '点击任意站查看格式、所在内存、持有对象与源码位置。');
      setToc([{ href: '#/arch', label: '返回架构总览' }, { href: '#/arch/concurrency', label: '并发与生命周期' }, { href: '#/arch/memory', label: '内存预算' }]);
      setPager({ route: '#/arch', label: '架构总览' }, { route: '#/arch/concurrency', label: '并发、生命周期与对象' });
    } else if (path === '#/arch/concurrency') {
      showSections(['concurrency-map-doc', 'lifecycle-doc', 'objects-doc']);
      setHeader('并发、生命周期与对象关系', '交互查看线程边界、析构顺序与 6 种典型故障模拟器。');
      setToc([{ href: '#/arch/journey', label: '一帧 15 站旅程' }, { href: '#/topic/t8', label: 'T8 观测与并发' }, { href: '#/arch/memory', label: '内存预算' }]);
      setPager({ route: '#/arch/journey', label: '一帧图像的旅程' }, { route: '#/arch/memory', label: '内存预算' });
    } else if (path === '#/arch/memory') {
      showSections(['memory-budget-doc']);
      setHeader('内存预算与 CMA / DMA-BUF', '区分 VmRSS 与未被 CPU mmap 的内核 DRM/DMA-BUF 物理页。');
      setToc([{ href: '#/ref/calc', label: '手算练习 (4)' }, { href: '#/topic/t2', label: 'T2 DMA-BUF 零拷贝' }]);
      setPager({ route: '#/arch/concurrency', label: '并发、生命周期与对象' }, { route: '#/arch/decisions', label: '核心设计取舍' });
    } else if (path === '#/arch/decisions') {
      showSections(['design-decisions-doc']);
      setHeader('核心设计取舍', '每一个“为什么用 A 不用 B”的工程背景与边界条件。');
      setToc([{ href: '#/topic/t1', label: 'T1–T8 备选对比' }, { href: '#/m', label: '里程碑档案' }]);
      setPager({ route: '#/arch/memory', label: '内存预算' }, { route: '#/topic/t1', label: 'T1 V4L2 采集' });
    } else if (path.startsWith('#/topic/')) {
      const tid = path.replace('#/topic/', '');
      if (topicMap[tid]) {
        showSections(['v2-topic']);
        renderTopic(tid);
      } else matched = false;
    } else if (path === '#/m') {
      showSections(['v2-milestones']);
      renderMilestones(null);
    } else if (path.startsWith('#/m/')) {
      const mid = path.replace('#/m/', '');
      if (msMap[mid]) {
        showSections(['v2-milestones']);
        renderMilestones(mid);
      } else matched = false;
    } else if (path === '#/train') {
      showSections(['v2-train']);
      renderTrainPitches();
    } else if (path === '#/train/star') {
      showSections(['v2-train']);
      renderTrainStar();
    } else if (path === '#/train/chains') {
      showSections(['v2-train']);
      renderTrainChains(params);
    } else if (path === '#/train/bank') {
      showSections(['v2-train']);
      renderTrainBank(params);
    } else if (path === '#/train/tough') {
      showSections(['v2-train']);
      renderTrainTough();
    } else if (path === '#/train/mock') {
      showSections(['v2-train']);
      renderTrainMock();
    } else if (path === '#/ref/metrics') {
      showSections(['v2-ref']);
      renderRefMetrics();
    } else if (path === '#/ref/redlines') {
      showSections(['v2-ref']);
      renderRefRedlines();
    } else if (path === '#/ref/calc') {
      showSections(['v2-ref']);
      renderRefCalc();
    } else if (path === '#/ref/source') {
      showSections(['v2-ref']);
      renderRefSource();
    } else if (path === '#/ref/bg') {
      renderRefBg(params);
    } else if (path === '#/ref/runbook') {
      showSections(['quickstart-doc']);
      setHeader('双板运行手册（12 步 Bring-up）', '基于真实 CMake 与板端脚本；注意同一时刻单写者占用两块物理板。');
      setToc([{ href: '#/ref/source', label: '源码导读 (14)' }, { href: '#/ref/metrics', label: '实测口径总表' }]);
      setPager({ route: '#/ref/bg', label: '背景知识附录' }, { route: '#/home', label: '回到首页' });
    } else {
      matched = false;
    }

    if (!matched) {
      history.replaceState(null, '', '#/home');
      showSections(['v2-home']);
      renderHome();
    } else {
      try { localStorage.setItem(LAST_ROUTE_KEY, full); } catch (_) {}
    }

    renderSidebar(matched ? path : '#/home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // --- Global Mastery Delegation ---
  document.addEventListener('click', (e) => {
    const mBtn = e.target.closest('[data-set-mastery]');
    if (mBtn) {
      setTier(mBtn.getAttribute('data-set-mastery'), Number(mBtn.getAttribute('data-tier')));
      return;
    }
    const tocScroll = e.target.closest('[data-v2-scroll]');
    if (tocScroll) {
      const targetId = tocScroll.getAttribute('data-v2-scroll');
      if (targetId) {
        e.preventDefault();
        const el = document.getElementById(targetId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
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
  if (themeBtn) themeBtn.addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark');
  });

  function applyInterviewMode(on) {
    document.body.classList.toggle('v2-interview-mode', on);
    if (interviewBtn) interviewBtn.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(INTERVIEW_MODE_KEY, on ? '1' : '0'); } catch (_) {}
  }
  applyInterviewMode(localStorage.getItem(INTERVIEW_MODE_KEY) === '1');
  if (interviewBtn) interviewBtn.addEventListener('click', () => {
    applyInterviewMode(!document.body.classList.contains('v2-interview-mode'));
  });

  if (progressPill) progressPill.addEventListener('click', () => { location.hash = '#/path'; });

  // --- Enhanced Global Search (Ctrl+K) ---
  const searchModal = document.getElementById('docSearchModal');
  const searchOpenBtn = document.getElementById('docSearchOpenBtn');
  const searchCloseBtn = document.getElementById('docSearchCloseBtn');
  const searchBackdrop = document.getElementById('docSearchBackdrop');
  const searchInput = document.getElementById('docSearchInput');
  const searchResults = document.getElementById('docSearchResults');

  const SEARCH_INDEX = [
    ...TOPICS.map((t) => ({ type: '主题', title: `${t.code} ${t.title}`, desc: t.oneLiner, route: `#/topic/${t.id}` })),
    ...Object.values(METRICS).map((m) => ({ type: '指标', title: `${m.label}: ${m.value} ${m.unit}`, desc: `${m.condition} (${m.source})`, route: '#/ref/metrics' })),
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
  function closeSearch() {
    if (!searchModal) return;
    searchModal.hidden = true;
  }
  function renderSearch(q) {
    if (!searchResults) return;
    const kw = (q || '').trim().toLowerCase();
    const hits = kw
      ? SEARCH_INDEX.filter((it) => `${it.type} ${it.title} ${it.desc}`.toLowerCase().includes(kw)).slice(0, 30)
      : SEARCH_INDEX.slice(0, 14);
    searchResults.innerHTML = hits.length
      ? hits.map((it) => `<a href="${esc(it.route)}" class="doc-search-item" data-close-search="1">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px;">
            <span class="v2-chip">${esc(it.type)}</span>
            <strong style="color:var(--ink);font-size:13.5px;">${esc(it.title)}</strong>
          </div>
          <div class="v2-meta" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.desc)}</div>
        </a>`).join('')
      : '<div style="padding:18px;text-align:center;" class="v2-meta">未找到匹配结果</div>';
  }

  if (searchOpenBtn) searchOpenBtn.addEventListener('click', openSearch);
  if (searchCloseBtn) searchCloseBtn.addEventListener('click', closeSearch);
  if (searchBackdrop) searchBackdrop.addEventListener('click', closeSearch);
  if (searchInput) searchInput.addEventListener('input', () => renderSearch(searchInput.value));
  if (searchResults) searchResults.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-search]')) closeSearch();
  });
  document.querySelectorAll('[data-search-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (searchInput) {
        searchInput.value = chip.getAttribute('data-search-preset');
        renderSearch(searchInput.value);
        searchInput.focus();
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) {
      e.preventDefault();
      if (searchModal && searchModal.hidden) openSearch();
      else closeSearch();
    } else if (e.key === 'Escape' && searchModal && !searchModal.hidden) {
      closeSearch();
    }
  });

  // --- Restored Banner ---
  const savedRoute = localStorage.getItem(LAST_ROUTE_KEY);
  if (!location.hash && savedRoute && savedRoute !== '#/home' && restoredBanner && restoredText) {
    restoredText.textContent = `上次浏览：${savedRoute}`;
    restoredBanner.hidden = false;
    const go = document.createElement('a');
    go.href = savedRoute;
    go.className = 'doc-mini-link';
    go.textContent = '继续阅读';
    restoredBanner.querySelector('.doc-restored-actions').prepend(go);
  }
  if (restoredClose && restoredBanner) {
    restoredClose.addEventListener('click', () => { restoredBanner.hidden = true; });
  }

  // --- Boot ---
  window.addEventListener('hashchange', navigate);
  updateProgressUI();
  navigate();
})();
