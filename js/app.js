/* ==========================================================================
   StudyMate IB — Main Application Controller
   Dynamic IB Subject CRUD + Paper-Specialized AI Assistant + Persistence
   ========================================================================== */

(function (global) {
  'use strict';

  const { Storage, Markdown, Gemini, SampleData } = global.StudyApp;

  const LEGACY_COLOR_HEX = {
    emerald: '#059669',
    blue: '#2563eb',
    violet: '#7c3aed',
    amber: '#d97706',
    rose: '#e11d48',
    teal: '#0d9488',
    indigo: '#4f46e5',
    orange: '#ea580c',
  };

  const PASTEL_PALETTE = [
    { hex: '#dcfce7', label: '민트 파스텔' },
    { hex: '#dbeafe', label: '스카이 파스텔' },
    { hex: '#ede9fe', label: '라벤더 파스텔' },
    { hex: '#fef3c7', label: '버터 파스텔' },
    { hex: '#ffe4e6', label: '로즈 파스텔' },
    { hex: '#cffafe', label: '아쿠아 파스텔' },
  ];

  const VIVID_PALETTE = [
    { hex: '#059669', label: '에메랄드 비비드' },
    { hex: '#2563eb', label: '코발트 비비드' },
    { hex: '#7c3aed', label: '바이올렛 비비드' },
    { hex: '#d97706', label: '앰버 비비드' },
    { hex: '#e11d48', label: '크림슨 비비드' },
    { hex: '#0f766e', label: '딥틸 비비드' },
  ];

  function getSubjectBgHex(subject) {
    if (!subject) return '#059669';
    if (subject.bgColor && /^#[0-9a-f]{6}$/i.test(subject.bgColor)) {
      return subject.bgColor.toLowerCase();
    }
    return LEGACY_COLOR_HEX[subject.color] || '#059669';
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#059669').replace('#', '');
    if (clean.length !== 6) return { r: 5, g: 150, b: 105 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  /**
   * Computes readable foreground text color (#0f172a dark or #ffffff white)
   * automatically from a hex background color's perceived luminance.
   */
  function getContrastTextColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return brightness > 0.62 ? '#0f172a' : '#ffffff';
  }

  /**
   * Derives a readable accent ink color for text/borders in the current Light/Dark theme
   * so bright pastels stay legible in Light mode and deep colors stay legible in Dark mode.
   */
  function getReadableAccentInk(hex) {
    const { r, g, b } = hexToRgb(hex);
    const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    if (!isDark && brightness > 0.68) {
      // Darken very bright pastel for readable Light-mode text/border ink
      return rgbToHex(r * 0.52, g * 0.52, b * 0.52);
    }
    if (isDark && brightness < 0.35) {
      // Lift very dark shade for readable Dark-mode text/border ink
      return rgbToHex(r + (255 - r) * 0.45, g + (255 - g) * 0.45, b + (255 - b) * 0.45);
    }
    return hex;
  }

  const APP_THEME_PRESETS = [
    { hex: '#059669', label: '포레스트 그린' },
    { hex: '#9f1239', label: '버건디 레드' },
    { hex: '#1e3a8a', label: '네이비 블루' },
    { hex: '#334155', label: '슬레이트' },
    { hex: '#4f46e5', label: '딥 인디고' },
  ];

  function applyFixedAppThemeColor(hex) {
    const color =
      hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : Storage.getUiThemeColor();
    const { r, g, b } = hexToRgb(color);
    const ink = getReadableAccentInk(color);
    const { r: ir, g: ig, b: ib } = hexToRgb(ink);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    document.body.style.setProperty('--subject-header-accent', color);
    document.body.style.setProperty('--accent', ink);
    document.body.style.setProperty(
      '--accent-hover',
      isDark
        ? rgbToHex(ir + (255 - ir) * 0.12, ig + (255 - ig) * 0.12, ib + (255 - ib) * 0.12)
        : rgbToHex(ir * 0.85, ig * 0.85, ib * 0.85)
    );
    document.body.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.16 : 0.12})`);
    document.body.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.38 : 0.4})`);
    document.body.style.setProperty('--accent-ring', `rgba(${r}, ${g}, ${b}, 0.24)`);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', color);
  }

  const CATEGORY_LABELS = {
    auto: 'AI 자동 인식',
    ee: 'IB Extended Essay (EE 전담)',
    math: 'IB Mathematics',
    science: 'IB Sciences',
    humanities: 'IB Individuals & Societies',
    language: 'IB Language & Literature',
  };

  const GENERAL_CATEGORY_LABELS = {
    auto: '자동 인식 (2022 개정)',
    korean: '국어',
    math: '수학',
    english: '영어',
    science: '과학탐구',
    social: '사회탐구',
    info_etc: '정보·기타',
  };

  function resolveGeneralCategoryLabel(subj) {
    if (!subj) return '일반과정 교과';
    if (subj.category && GENERAL_CATEGORY_LABELS[subj.category]) {
      return GENERAL_CATEGORY_LABELS[subj.category];
    }
    const n = String(subj.name || '');
    if (/국어|문학|독서|화법|언어와 매체/.test(n)) return '국어';
    if (/수학|대수|미적분|확률|기하/.test(n)) return '수학';
    if (/영어|english/i.test(n)) return '영어';
    if (/과학|물리|화학|생명|지구/.test(n)) return '과학탐구';
    if (/사회|한국사|세계사|지리|경제|정치|법|윤리/.test(n)) return '사회탐구';
    return '정보·기타';
  }

  const state = {
    subjects: [],
    notes: [],
    activeSubjectId: null,
    activeNoteId: null,
    activeAiTab: 'summary', // 'summary' | 'quiz' | 'chat'
    editorMode: 'preview', // 'preview' | 'edit' (KaTeX preview default)
    mobilePane: 'material', // 'material' | 'ai'
    draggedSubjectId: null,
    searchQuery: '',
    quizMode: 'mixed', // 'mixed' | 'mc' | 'short'
    weaknessSort: 'mistakes', // 'mistakes' | 'importance'
    loading: {
      summary: false,
      quiz: false,
      chat: false,
      weakness: false,
      'ee-rq': false,
      'ee-rubric': false,
      'ee-rrs': false,
      statusText: '',
    },
    aiError: {
      summary: '',
      quiz: '',
      weakness: '',
      'ee-rq': '',
      'ee-rubric': '',
      'ee-rrs': '',
    },
    editingSubjectId: null,
    selectedSubjectBg: '#0d9488',
    pendingAppThemeColor: '#059669',
    activeSettingsTab: 'theme',
    activePreviewBlobUrl: null,
    confirmCallback: null,
  };

  let saveDebounceTimer = null;
  let modelFetchDebounceTimer = null;
  let deferredInstallPrompt = null;
  let lastConvertedScore = null;
  let pendingExportKind = null;

  const timerState = {
    running: false,
    mode: 'idle', // 'idle' | 'studying' | 'resting'
    windowFocused: typeof document.hasFocus === 'function' ? document.hasFocus() : true,
    lastTickAt: 0,
    intervalId: null,
    reportScope: 'today', // 'today' | 'all'
  };

  const FALLBACK_MODELS = [
    { id: 'gemini-3.5-flash-lite', displayName: '기본 추천 · 초고속 멀티모달' },
    { id: 'gemini-3-flash-preview', displayName: 'Gemini 3 Flash · 고성능 멀티모달' },
  ];

  // =========================================================================
  // DOM & Data Helpers
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function formatTimeAgo(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return '방금 전';
    if (min < 60) return `${min}분 전`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}시간 전`;
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function showToast(message, type, options) {
    const opts = options || {};
    if (!opts.force && Storage && typeof Storage.getNotificationPrefs === 'function') {
      const prefs = Storage.getNotificationPrefs();
      if (prefs.categories && prefs.categories.muteInAppToasts) {
        return;
      }
    }
    const container = $('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type || ''}`;
    toast.textContent = message;
    container.appendChild(toast);
    const duration = type === 'error' ? 5500 : 3000;
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 200ms ease';
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  function getActiveSubject() {
    return state.subjects.find((s) => s.id === state.activeSubjectId) || null;
  }

  function getActiveNote() {
    return state.notes.find((n) => n.id === state.activeNoteId) || null;
  }

  function getSubjectNotes(subjectId) {
    if (!subjectId) return [];
    const q = state.searchQuery.trim().toLowerCase();
    return state.notes
      .filter((n) => n.subject === subjectId)
      .filter((n) => {
        if (!q) return true;
        return (
          (n.title || '').toLowerCase().includes(q) ||
          (n.unitTag || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function formatSubjectDisplay(subject) {
    if (!subject) return '과목 없음';
    return subject.level ? `${subject.name} ${subject.level}` : subject.name;
  }

  // =========================================================================
  // Theme & API Status
  // =========================================================================
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    Storage.setTheme(t);
    $('icon-moon').classList.toggle('hidden', t === 'dark');
    $('icon-sun').classList.toggle('hidden', t !== 'dark');
    applyFixedAppThemeColor(Storage.getUiThemeColor());
  }

  function updateApiStatusUI() {
    const hasKey = Boolean(Storage.getApiKey());
    const btn = $('btn-open-settings');
    const label = $('api-status-label');
    btn.classList.toggle('connected', hasKey);
    btn.title = hasKey
      ? '통합 설정 (API 연결됨 · UI 테마 · 채팅 · 백업)'
      : '통합 설정 (API 키 미설정 · UI 테마 · 채팅 · 백업)';
    label.textContent = '설정';
    renderQuotaWidget();
  }

  // =========================================================================
  // AI Free Tier Quota Status Widget & Popover
  // =========================================================================
  let quotaTickInterval = null;

  function getQuotaLevelClass(pct, isRateLimited) {
    if (isRateLimited || pct >= 90) return 'danger';
    if (pct >= 70) return 'warn';
    return 'ok';
  }

  function renderQuotaWidget() {
    const pillBtn = $('btn-quota-widget');
    if (!pillBtn) return;

    const quota = Storage.getQuotaData();
    const model = Storage.getModel();
    const limits = Storage.getModelFreeTierLimits(model);
    const hasKey = Boolean(Storage.getApiKey());

    const rpmCount = quota.recentTimestamps.length;
    const rpdCount = quota.rpdCount || 0;
    const rpmPct = Math.min(100, (rpmCount / limits.rpm) * 100);
    const rpdPct = Math.min(100, (rpdCount / limits.rpd) * 100);
    const worstPct = Math.max(rpmPct, rpdPct);

    const is429Rpd = quota.last429Type === 'rpd' || rpdCount >= limits.rpd;
    const is429Rpm = quota.last429Type === 'rpm' || rpmCount >= limits.rpm;
    const overallLevel = getQuotaLevelClass(worstPct, is429Rpd || is429Rpm);

    // Header compact pill
    pillBtn.className = `quota-pill ${overallLevel}`;
    $('quota-pill-label').textContent = `${rpdCount}/${limits.rpd}`;
    $('quota-mini-fill').style.width = `${Math.max(worstPct > 0 ? 5 : 0, worstPct)}%`;

    // Popover details
    $('quota-pop-model').textContent = model;

    const badge = $('quota-status-badge');
    if (!hasKey) {
      badge.className = 'quota-status-badge warn';
      badge.textContent = 'API 키 미설정';
    } else if (is429Rpd) {
      badge.className = 'quota-status-badge danger';
      badge.textContent = '일일 한도 초과';
    } else if (is429Rpm) {
      badge.className = 'quota-status-badge danger';
      badge.textContent = '분당 대기 필요';
    } else if (overallLevel === 'danger') {
      badge.className = 'quota-status-badge danger';
      badge.textContent = '한도 임박';
    } else if (overallLevel === 'warn') {
      badge.className = 'quota-status-badge warn';
      badge.textContent = '사용량 주의';
    } else {
      badge.className = 'quota-status-badge ok';
      badge.textContent = '정상';
    }

    // RPM bar & 60s countdown
    const rpmLevel = getQuotaLevelClass(rpmPct, is429Rpm);
    $('quota-rpm-text').textContent = `${rpmCount} / ${limits.rpm}회`;
    const rpmFill = $('quota-rpm-fill');
    rpmFill.className = `quota-bar-fill ${rpmLevel}`;
    rpmFill.style.width = `${rpmPct}%`;

    const countdownEl = $('quota-rpm-countdown');
    if (rpmCount > 0) {
      const oldest = Math.min(...quota.recentTimestamps);
      const secLeft = Math.max(1, Math.ceil((oldest + 60000 - Date.now()) / 1000));
      countdownEl.textContent = `1분 리셋까지 ${secLeft}초 남음`;
    } else {
      countdownEl.textContent = '대기 없음 · 즉시 요청 가능';
    }

    // RPD bar
    const rpdLevel = getQuotaLevelClass(rpdPct, is429Rpd);
    $('quota-rpd-text').textContent = `${rpdCount.toLocaleString()} / ${limits.rpd.toLocaleString()}회`;
    const rpdFill = $('quota-rpd-fill');
    rpdFill.className = `quota-bar-fill ${rpdLevel}`;
    rpdFill.style.width = `${rpdPct}%`;
    $('quota-rpd-reset').textContent = `기준일(PT): ${quota.dateKey} · 태평양 자정 자동 리셋`;

    // Tokens
    $('quota-tokens-total').textContent = `${(quota.totalTokens || 0).toLocaleString()} tokens`;
    $('quota-tokens-breakdown').textContent = `입력 ${(quota.promptTokens || 0).toLocaleString()} · 출력 ${(quota.candidatesTokens || 0).toLocaleString()}`;

    // Manage 1-second ticker when popover is open or active RPM timestamps exist
    const popOpen = !$('quota-popover').classList.contains('hidden');
    if ((popOpen || rpmCount > 0) && !quotaTickInterval) {
      quotaTickInterval = setInterval(renderQuotaWidget, 1000);
    } else if (!popOpen && rpmCount === 0 && quotaTickInterval) {
      clearInterval(quotaTickInterval);
      quotaTickInterval = null;
    }
  }

  function closeQuotaPopover() {
    const pop = $('quota-popover');
    const btn = $('btn-quota-widget');
    if (pop) pop.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  // =========================================================================
  // Persistence & Auto-Save
  // =========================================================================
  async function persistNote(note, immediate) {
    if (!note) return;
    const indicator = $('save-indicator');

    const doSave = async () => {
      try {
        const saved = await Storage.saveNote(note);
        note.updatedAt = saved.updatedAt;
        if (indicator) indicator.textContent = '자동 저장됨';
        renderSubjectTabs();
        renderSidebar();
        updateContextPill();
      } catch (err) {
        console.error(err);
        if (indicator) indicator.textContent = '저장 오류';
        showToast('브라우저 저장 중 오류가 발생했습니다.', 'error');
      }
    };

    if (immediate) {
      clearTimeout(saveDebounceTimer);
      await doSave();
    } else {
      if (indicator) indicator.textContent = '저장 중...';
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = setTimeout(doSave, 450);
    }
  }

  function persistLastState() {
    Storage.setLastState({
      subjectId: state.activeSubjectId,
      noteId: state.activeNoteId,
    });
  }

  // =========================================================================
  // Rendering — Dynamic IB Subject Tabs & Sidebar
  // =========================================================================
  function renderSubjectTabs() {
    const buildTabHtml = () => {
      if (state.subjects.length === 0) {
        return `<span style="padding: 5px 10px; font-size: 12.5px; color: var(--text-muted);">등록된 IB 과목이 없습니다</span>`;
      }
      return state.subjects
        .map((subj) => {
          const isActive = subj.id === state.activeSubjectId;
          const count = state.notes.filter((n) => n.subject === subj.id).length;
          const bgHex = getSubjectBgHex(subj);
          const fgHex = getContrastTextColor(bgHex);
          const pillBg = fgHex === '#ffffff' ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.12)';
          const activeStyle = isActive
            ? `style="background-color: ${bgHex}; color: ${fgHex}; border-color: transparent;"`
            : '';
          const dotStyle = isActive
            ? `style="background-color: ${fgHex}; opacity: 0.85;"`
            : `style="background-color: ${bgHex};"`;
          const pillStyle = isActive
            ? `style="background-color: ${pillBg}; color: ${fgHex};"`
            : '';

          return `
            <button
              class="subject-tab ${isActive ? 'active' : ''}"
              type="button"
              role="tab"
              draggable="true"
              aria-selected="${isActive}"
              data-subject-id="${Markdown.escapeHtml(subj.id)}"
              title="클릭하여 전환 · 드래그하거나 ◀ ▶ 버튼으로 순서 변경"
              ${activeStyle}
            >
              <span class="subject-dot" ${dotStyle}></span>
              <span>${Markdown.escapeHtml(subj.name)}</span>
              ${subj.level ? `<span class="subject-level-pill" ${pillStyle}>${Markdown.escapeHtml(subj.level)}</span>` : ''}
              <span class="subject-count" ${pillStyle}>${count}</span>
            </button>
          `;
        })
        .join('');
    };

    const desktopTabs = $('desktop-subject-tabs');
    const mobileTabs = $('mobile-subject-tabs');
    if (desktopTabs || mobileTabs) {
      const html = buildTabHtml();
      if (desktopTabs) desktopTabs.innerHTML = html;
      if (mobileTabs) mobileTabs.innerHTML = html;
    }

    // Update ◀ / ▶ move buttons enabled state
    const activeIdx = state.subjects.findIndex((s) => s.id === state.activeSubjectId);
    const canMoveLeft = activeIdx > 0;
    const canMoveRight = activeIdx >= 0 && activeIdx < state.subjects.length - 1;
    ['btn-move-subject-left', 'btn-move-subject-left-mobile'].forEach((id) => {
      const el = $(id);
      if (el) el.disabled = !canMoveLeft;
    });
    ['btn-move-subject-right', 'btn-move-subject-right-mobile'].forEach((id) => {
      const el = $(id);
      if (el) el.disabled = !canMoveRight;
    });

    const activeSubject = getActiveSubject();
    const activeBgHex = getSubjectBgHex(activeSubject);

    const sidebarDot = $('sidebar-subject-dot');
    const sidebarName = $('sidebar-subject-name');
    const sidebarTitleRow = sidebarName.closest('.sidebar-title-row');

    sidebarDot.className = 'subject-dot';
    sidebarDot.style.backgroundColor = activeSubject ? activeBgHex : 'var(--accent)';
    sidebarName.textContent = activeSubject ? formatSubjectDisplay(activeSubject) : 'IB 과목 없음';

    if (sidebarTitleRow) {
      sidebarTitleRow.classList.remove('sidebar-subject-banner');
      sidebarTitleRow.style.backgroundColor = '';
      sidebarTitleRow.style.color = '';
      sidebarName.style.color = '';
    }
    $('btn-new-note').disabled = !activeSubject;

    const activeNoteCount = state.notes.filter((n) =>
      state.subjects.some((s) => s.id === n.subject)
    ).length;
    $('sidebar-total-info').textContent = `과목 ${state.subjects.length}개 · 노트 ${activeNoteCount}개`;

    renderStrategyBanner();
    const switcherMenu = $('subject-switcher-menu');
    if (switcherMenu && !switcherMenu.classList.contains('hidden')) {
      renderSubjectSwitcherMenu();
    }
    updateAssignmentNavBadge();
  }

  function renderSubjectSwitcherMenu() {
    const menu = $('subject-switcher-menu');
    if (!menu) return;

    const itemsHtml = state.subjects.length === 0
      ? '<div style="padding: 10px; font-size: 12px; color: var(--text-muted); text-align: center;">등록된 과목이 없습니다.</div>'
      : state.subjects.map((subj) => {
          const isActive = subj.id === state.activeSubjectId;
          const count = state.notes.filter((n) => n.subject === subj.id).length;
          const bgHex = getSubjectBgHex(subj);
          const displayName = formatSubjectDisplay(subj);
          return `
            <div class="subject-switcher-row ${isActive ? 'active' : ''}">
              <button
                type="button"
                class="subject-switcher-item"
                role="option"
                aria-selected="${isActive ? 'true' : 'false'}"
                data-switch-subject-id="${Markdown.escapeHtml(subj.id)}"
              >
                <span class="subject-dot" style="background-color: ${Markdown.escapeHtml(bgHex)};"></span>
                <span class="subject-switcher-item-name">${Markdown.escapeHtml(displayName)}</span>
                <span class="subject-switcher-item-meta">
                  <span>${count}</span>
                  ${isActive ? '<span aria-hidden="true">✓</span>' : ''}
                </span>
              </button>
              <div class="subject-switcher-row-actions">
                <button
                  type="button"
                  class="subject-switcher-action-btn"
                  data-switch-edit-subject="${Markdown.escapeHtml(subj.id)}"
                  title="과목 이름·색상 수정"
                  aria-label="${Markdown.escapeHtml(displayName)} 수정"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                </button>
                <button
                  type="button"
                  class="subject-switcher-action-btn danger"
                  data-switch-delete-subject="${Markdown.escapeHtml(subj.id)}"
                  title="과목 삭제"
                  aria-label="${Markdown.escapeHtml(displayName)} 삭제"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </div>
            </div>
          `;
        }).join('');

    menu.innerHTML = `
      <div class="subject-switcher-list">${itemsHtml}</div>
      <div class="subject-switcher-divider"></div>
      <div class="subject-switcher-footer-actions">
        <button type="button" class="subject-switcher-add" data-switch-bulk-add="true">
          <span>☑️ 과목 일괄 선택</span>
        </button>
        <button type="button" class="subject-switcher-add" data-switch-add-subject="true">
          <span>+ 과목 설정</span>
        </button>
      </div>
    `;
  }

  function toggleSubjectSwitcher(forceOpen) {
    const btn = $('btn-subject-switcher');
    const menu = $('subject-switcher-menu');
    if (!btn || !menu) return;

    const isOpen = !menu.classList.contains('hidden');
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;

    if (nextOpen) {
      renderSubjectSwitcherMenu();
      menu.classList.remove('hidden');
      btn.setAttribute('aria-expanded', 'true');
    } else {
      menu.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }
  }

  function ensureNoteType(note) {
    if (!note) return 'concept';
    if (!note.noteType || !Gemini.NOTE_TYPE_LABELS[note.noteType]) {
      note.noteType = Gemini.detectNoteType(note.title, note.unitTag, note.content);
    }
    return note.noteType;
  }

  function renderNoteTypeChips(note) {
    const chipsContainer = $('note-type-chips');
    const row = chipsContainer && chipsContainer.closest('.note-type-row');
    if (!chipsContainer || !row) return;

    if (!note || isActiveSubjectEE()) {
      row.classList.add('hidden');
      return;
    }

    row.classList.remove('hidden');
    const currentType = ensureNoteType(note);
    chipsContainer.querySelectorAll('[data-note-type]').forEach((btn) => {
      const active = btn.dataset.noteType === currentType;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function isGeneralTrack() {
    return Storage.getCurriculumTrack() === 'general';
  }

  function applyCurriculumTrackUI() {
    const gen = isGeneralTrack();

    document.title = 'study mate';

    const brandTitle = $('brand-title-text');
    if (brandTitle) brandTitle.textContent = 'study mate';

    const modeIaeaBtn = $('btn-mode-iaea');
    if (modeIaeaBtn) {
      modeIaeaBtn.classList.toggle('hidden', gen);
      modeIaeaBtn.textContent = '🎯 IA · EA 대비실';
    }
    const modeGenStratBtn = $('btn-mode-gen-strategy');
    if (modeGenStratBtn) {
      modeGenStratBtn.classList.toggle('hidden', !gen);
      modeGenStratBtn.textContent = '📝 내신·수행평가 대비실';
    }

    // Filter Study Sites Quick Links by track
    document.querySelectorAll('#study-links-modal .study-link-card[data-track]').forEach((card) => {
      const tr = card.dataset.track;
      const hide = (gen && tr === 'ib') || (!gen && tr === 'general');
      card.classList.toggle('hidden', hide);
    });

    // Subject Modal: 2022 Curriculum Classification vs IB Level
    const subjLevelLabel = $('label-subject-level');
    const subjLevelSel = $('select-subject-level');
    const subjSemGroup = $('subject-semester-group');
    if (subjLevelLabel) subjLevelLabel.textContent = gen ? '과목 이수 구분' : 'IB 레벨';
    if (subjLevelSel) {
      const prevVal = subjLevelSel.value;
      subjLevelSel.innerHTML = gen
        ? '<option value="공통과목">공통과목</option><option value="일반선택">일반선택</option><option value="진로선택">진로선택</option><option value="융합선택">융합선택</option>'
        : '<option value="HL">HL (Higher)</option><option value="SL">SL (Standard)</option><option value="Core">Core (TOK/EE)</option>';
      if (Array.from(subjLevelSel.options).some((o) => o.value === prevVal)) {
        subjLevelSel.value = prevVal;
      }
    }
    if (subjSemGroup) subjSemGroup.classList.toggle('hidden', !gen);

    // Note Type Chips: 4 General Track Study Formats vs IB Note Types
    const genNoteLabels = {
      concept: '📘 내신 지필평가 대비',
      exam: '🎯 수능·학평 기출 분석',
      ee: '📑 수행평가 · 탐구보고서',
      flashcard: '🗂️ 개념 암기 · 빈칸 복습',
    };
    const ibNoteLabels = {
      concept: '📖 개념 정리',
      exam: '📝 기출/Paper 풀이',
      ee: '🎓 EE/IA 초안',
      flashcard: '🗂️ 암기 카드',
    };
    document.querySelectorAll('.note-type-chip[data-note-type]').forEach((chip) => {
      const t = chip.dataset.noteType;
      if (gen && genNoteLabels[t]) chip.textContent = genNoteLabels[t];
      else if (!gen && ibNoteLabels[t]) chip.textContent = ibNoteLabels[t];
    });

    const aiTitle = $('ai-pane-title-text');
    if (aiTitle) aiTitle.textContent = gen ? '내신·수능 AI 학습 도우미' : 'IB AI 학습 도우미';
    const paneAiEl = $('pane-ai');
    if (paneAiEl) paneAiEl.setAttribute('aria-label', gen ? '내신·수능 AI 학습 도우미' : 'IB AI 학습 도우미');

    const quizTabLabel = $('ai-tab-label-quiz');
    if (quizTabLabel) quizTabLabel.textContent = gen ? '내신·수능 퀴즈' : 'IB 실전 퀴즈';
    const chatTabLabel = $('ai-tab-label-chat');
    if (chatTabLabel) chatTabLabel.textContent = gen ? '1:1 AI 튜터' : '1:1 IB 튜터';

    const advDiffBtn = document.querySelector('#pane-ai .diff-pill[data-difficulty="advanced"]');
    if (advDiffBtn) {
      advDiffBtn.textContent = gen ? '심화 (킬러·1등급)' : '심화 (킬러·7점)';
    }

    const unitInput = $('note-unit-input');
    if (unitInput) {
      unitInput.placeholder = gen
        ? '단원 / 시험 (예: 2단원 · 중간고사)'
        : 'Topic / Paper (예: Topic 5 · Paper 1)';
    }

    const noteTypeHelp = $('note-type-help-tip');
    if (noteTypeHelp) {
      noteTypeHelp.setAttribute(
        'data-tip',
        gen
          ? '선택한 노트 종류(개념·내신 기출·수행평가·서술형/세특)와 과목군에 맞춰 오른쪽 AI 평가 전략이 맞춤 적용됩니다.'
          : '선택한 노트 종류(개념·기출·IA·에세이/IO)와 과목 계열의 조합에 따라 오른쪽 AI 평가 전략군 버튼이 자동으로 맞춤 전환됩니다.'
      );
    }

    const noteTypeMap = gen
      ? {
          concept: '개념·이론 정리',
          pastpaper: '내신·기출 풀이',
          ia: '수행평가·탐구',
          essay_io: '서술형·세특 정리',
        }
      : {
          concept: '개념·이론 정리',
          pastpaper: '기출·문제 풀이',
          ia: '실험·탐구 (IA)',
          essay_io: '에세이·작품 / IO',
        };
    document.querySelectorAll('#note-type-chips .note-type-chip').forEach((chip) => {
      const t = chip.dataset.noteType;
      if (t && noteTypeMap[t]) chip.textContent = noteTypeMap[t];
    });

    const stratHelp = $('ib-strategy-help-tip');
    if (stratHelp) {
      stratHelp.setAttribute(
        'data-tip',
        gen
          ? '2022 개정 교육과정 과목군(복수 선택 가능)과 평가 유형에 맞춘 AI 전략을 실행합니다. 과목을 2개 이상 선택하면 자동 과목 인식 모드가 기본 적용됩니다.'
          : '과목 계열(과학·수학·인문·언어·EE)과 왼쪽 노트 종류를 조합해 IB 공식 채점 기준에 맞는 전용 AI 전략 버튼을 제공합니다.'
      );
    }

    const levelLabel = $('label-subject-level');
    const levelSelect = $('select-subject-level');
    if (levelLabel) levelLabel.textContent = gen ? '교과 구분' : 'IB 레벨';
    if (levelSelect) {
      levelSelect.innerHTML = gen
        ? '<option value="공통">공통 과목</option><option value="일반선택">일반선택</option><option value="진로선택">진로선택</option><option value="융합선택">융합선택</option>'
        : '<option value="HL">HL (Higher)</option><option value="SL">SL (Standard)</option><option value="Core">Core (TOK/EE)</option>';
    }

    const catSelect = $('select-subject-category');
    if (catSelect) {
      catSelect.innerHTML = gen
        ? [
            '<option value="auto">자동 인식 (과목명 기반 2022 개정 교육과정 자동 분류)</option>',
            '<option value="korean">국어 (공통국어 · 문학 · 독서와 작문 · 화법과 언어 · 주제 탐구 독서)</option>',
            '<option value="math">수학 (공통수학 · 대수 · 미적분Ⅰ·Ⅱ · 확률과 통계 · 기하)</option>',
            '<option value="english">영어 (공통영어 · 영어Ⅰ·Ⅱ · 영어 독해와 작문 · 심화 영어)</option>',
            '<option value="science">과학탐구 (통합과학 · 과학탐구실험 · 물리학 · 화학 · 생명과학 · 지구과학)</option>',
            '<option value="social">사회탐구 (통합사회 · 한국사 · 세계사 · 한국지리 · 사회와 문화 · 경제 · 정치 · 법과 사회)</option>',
            '<option value="info_etc">정보·기타 (정보 · 제2외국어/한문 등 직접 입력)</option>',
          ].join('')
        : [
            '<option value="auto">자동 인식 (과목명 기반 IB Syllabus·Paper·EE 자동 전환)</option>',
            '<option value="ee">IB Extended Essay (EE · 소논문 전담 작성 도우미 모드)</option>',
            '<option value="math">IB Mathematics (AA / AI · Paper 1/2 수식·증명 특화)</option>',
            '<option value="science">IB Sciences (Physics / Chemistry / Biology · 실험·단위·플래시카드)</option>',
            '<option value="humanities">IB Individuals &amp; Societies (History / Economics · OPVL·Historiography)</option>',
            '<option value="language">IB Language &amp; Literature (English / Korean · Paper 1 지문분석)</option>',
          ].join('');
    }

    const catHint = $('subject-category-hint');
    if (catHint) {
      catHint.innerHTML = gen
        ? '새로운 과목(예: 정보, 일본어, 한문 등)을 추가해도 <strong>자동 인식</strong>을 선택하면 AI가 2022 개정 교육과정 평가 기준에 맞춰 프롬프트를 자동 전환합니다.'
        : '새로운 과목(예: Biology, Economics, TOK, Psychology)을 추가해도 <strong>자동 인식</strong>을 선택하면 AI가 해당 IB 과목의 평가 기준에 맞춰 프롬프트를 자동 전환합니다.';
    }

    const subjListLabel = $('subject-list-label');
    if (subjListLabel) {
      subjListLabel.textContent = gen ? '등록된 일반과정 과목 목록' : '등록된 IB 과목 목록';
    }
    const subjFormHeading = $('subject-form-heading');
    if (subjFormHeading && !state.editingSubjectId) {
      subjFormHeading.textContent = gen ? '+ 새 일반과정 과목 추가' : '+ 새 IB 과목 추가';
    }
    const subjNameInput = $('input-subject-name');
    if (subjNameInput) {
      subjNameInput.placeholder = gen
        ? '예: 공통국어, 대수, 물리학, 경제, 정보'
        : '예: EE, Extended Essay, Biology, Economics, TOK';
    }

    const presetsLabel = $('subject-presets-label');
    if (presetsLabel) {
      presetsLabel.textContent = gen
        ? '2022 개정 교육과정 일반과정 기본 과목 (학년별 선택 + 직접 입력)'
        : '기본 IB 과목 빠른 선택 (9종 + 직접 입력)';
    }

    const subjModalTitle = $('subject-modal-title');
    if (subjModalTitle) {
      subjModalTitle.textContent = gen ? '일반과정 과목 설정 (추가 · 수정 · 삭제)' : 'IB 과목 설정 (추가 · 수정 · 삭제)';
    }

    const settingsTitle = $('settings-modal-title');
    if (settingsTitle) {
      settingsTitle.textContent = '통합 설정 (study mate)';
    }

    const scoreTitle = $('score-calc-modal-title');
    if (scoreTitle) {
      scoreTitle.textContent = gen ? '내신·수능 등급컷 & 목표 점수 시뮬레이터' : '100점 만점 점수 환산 계산기';
    }
    const scoreLabelInput = $('input-score-label');
    if (scoreLabelInput) {
      scoreLabelInput.placeholder = gen ? '예: 1학기 중간고사, 6월 학평, 단원평가' : '예: Paper 1 기출, 단원 평가, Mock Exam';
    }
    if (global.StudyApp && global.StudyApp.IAEA && typeof global.StudyApp.IAEA.syncTriggerLabel === 'function') {
      global.StudyApp.IAEA.syncTriggerLabel();
    }
  }

  function openTrackLauncher(allowClose) {
    const overlay = $('track-launcher-overlay');
    const closeBtn = $('btn-close-track-launcher');
    if (!overlay) return;
    if (closeBtn) closeBtn.classList.toggle('hidden', !allowClose);
    overlay.classList.remove('hidden');
  }

  function closeTrackLauncher() {
    const overlay = $('track-launcher-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function selectTrackFromLauncher(track) {
    const nextTrack = track === 'general' ? 'general' : 'ib';
    const wasFirstSelection = !Storage.hasSelectedTrack();
    Storage.setCurriculumTrack(nextTrack);
    applyCurriculumTrackUI();

    state.subjects = Storage.getSubjects(nextTrack);
    const last = Storage.getLastState(nextTrack);
    if (last.subjectId && state.subjects.some((s) => s.id === last.subjectId)) {
      state.activeSubjectId = last.subjectId;
    } else {
      state.activeSubjectId = state.subjects[0]?.id || null;
    }
    state.activeNoteId = null;

    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    renderTimerUI();
    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.onSubjectChanged();
    }
    updateAssignmentNavBadge();
    if (global.StudyApp && global.StudyApp.IAEA && global.StudyApp.IAEA.getMode() === 'assignments') {
      renderAssignmentsWorkspace();
    }
    closeTrackLauncher();

    showToast(
      nextTrack === 'general'
        ? '일반과정 모드(내신·수능·세특)로 시작합니다!'
        : 'IB Diploma 과정 모드로 시작합니다!',
      'success'
    );

    if (wasFirstSelection && !Storage.getApiKey() && !Storage.isOnboardingDismissed()) {
      setTimeout(() => openModal('onboarding-modal'), 260);
    }
  }

  function switchCurriculumTrack(track) {
    const nextTrack = track === 'general' ? 'general' : 'ib';
    if (Storage.getCurriculumTrack() === nextTrack) return;

    if (timerState.running) {
      flushStudyTimerDelta();
    }

    Storage.setCurriculumTrack(nextTrack);
    applyCurriculumTrackUI();

    state.subjects = Storage.getSubjects(nextTrack);
    const last = Storage.getLastState(nextTrack);
    if (last.subjectId && state.subjects.some((s) => s.id === last.subjectId)) {
      state.activeSubjectId = last.subjectId;
    } else {
      state.activeSubjectId = state.subjects[0]?.id || null;
    }
    state.activeNoteId = null;
    state.searchQuery = '';
    const searchEl = $('note-search-input');
    if (searchEl) searchEl.value = '';

    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    renderTimerUI();
    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.onSubjectChanged();
    }
    showToast(
      nextTrack === 'general'
        ? '일반과정 모드(내신·수능·세특)로 전환되었습니다.'
        : 'IB Diploma 과정 모드로 전환되었습니다.',
      'success'
    );
  }

  function renderStrategyBanner() {
    const activeSubject = getActiveSubject();
    if (!activeSubject) return;
    const note = getActiveNote();
    const noteType = ensureNoteType(note);
    const gen = isGeneralTrack();
    const GenStrat = global.StudyApp && global.StudyApp.GenStrategy;
    const genCtx = gen && GenStrat ? GenStrat.getSelectionContext() : null;
    const matrix = gen
      ? Gemini.getGeneralStrategyMatrix(activeSubject, genCtx)
      : Gemini.getStrategyMatrix(activeSubject, noteType);

    $('ib-strategy-badge').textContent = matrix.badgeLabel || matrix.badge || '';
    $('ib-strategy-text').textContent = matrix.subtext || '';

    // General Track inline multi-select subject group & evaluation type picker
    const inlinePicker = $('gen-inline-strategy-picker');
    if (inlinePicker) {
      if (!gen || !GenStrat || !genCtx) {
        inlinePicker.classList.add('hidden');
        inlinePicker.innerHTML = '';
      } else {
        const st = genCtx.state;
        const domainChips = Object.values(GenStrat.DOMAIN_SPECS)
          .map((dom) => {
            const checked = st.selectedDomains.includes(dom.id);
            return `
              <button type="button" class="gen-inline-chip ${checked ? 'active' : ''}" data-inline-gen-domain="${dom.id}" aria-pressed="${checked}" title="${Markdown.escapeHtml(dom.subSubjects)}">
                <span class="gen-chip-check" aria-hidden="true">${checked ? '✓' : '+'}</span>
                <span>${Markdown.escapeHtml(dom.label)}</span>
              </button>
            `;
          })
          .join('');

        const goalChips = Object.values(GenStrat.GOAL_SPECS)
          .map((g) => {
            const active = st.goal === g.id;
            return `
              <button type="button" class="gen-inline-chip goal ${active ? 'active' : ''}" data-inline-gen-goal="${g.id}" aria-pressed="${active}">
                ${Markdown.escapeHtml(g.label)}
              </button>
            `;
          })
          .join('');

        const hasInfoEtc = st.selectedDomains.includes('info_etc');
        const autoBarHtml = genCtx.isMulti
          ? `
            <div class="gen-inline-autodetect ${genCtx.autoDetectMode ? 'is-auto' : 'is-integrated'}">
              <span class="gen-inline-autodetect-label">
                ${genCtx.autoDetectMode ? '✨ 자동 과목 인식 모드 (기본 적용 중)' : '🔗 다과목 통합 · 융합 평가 모드'}
              </span>
              <label class="gen-autodetect-toggle compact">
                <input id="chk-inline-gen-autodetect" type="checkbox" ${genCtx.autoDetectMode ? 'checked' : ''} />
                <span>자동 인식</span>
              </label>
            </div>
          `
          : '';

        inlinePicker.classList.remove('hidden');
        inlinePicker.innerHTML = `
          <div class="gen-inline-row">
            <span class="gen-inline-label">과목군 <small>(복수)</small></span>
            <div class="gen-inline-chips">${domainChips}</div>
          </div>
          ${
            hasInfoEtc
              ? `
            <div class="gen-inline-row">
              <span class="gen-inline-label">직접입력</span>
              <input id="input-inline-gen-custom" type="text" class="form-input gen-inline-custom-input" placeholder="정보, 제2외국어, 한문 등 직접 입력" value="${Markdown.escapeHtml(st.customSubject)}" />
            </div>
          `
              : ''
          }
          <div class="gen-inline-row">
            <span class="gen-inline-label">평가유형</span>
            <div class="gen-inline-chips">${goalChips}</div>
          </div>
          ${autoBarHtml}
        `;

        inlinePicker.querySelectorAll('[data-inline-gen-domain]').forEach((btn) => {
          btn.addEventListener('click', () => {
            GenStrat.toggleDomainSelection(btn.dataset.inlineGenDomain);
            renderStrategyBanner();
          });
        });
        inlinePicker.querySelectorAll('[data-inline-gen-goal]').forEach((btn) => {
          btn.addEventListener('click', () => {
            Storage.saveGenStrategyData({ goal: btn.dataset.inlineGenGoal });
            renderStrategyBanner();
          });
        });
        const inlineAutoChk = $('chk-inline-gen-autodetect');
        if (inlineAutoChk) {
          inlineAutoChk.addEventListener('change', () => {
            GenStrat.setAutoDetectMode(inlineAutoChk.checked);
            renderStrategyBanner();
          });
        }
        const inlineCustom = $('input-inline-gen-custom');
        if (inlineCustom) {
          inlineCustom.addEventListener('input', () => {
            Storage.saveGenStrategyData({ customSubject: inlineCustom.value });
          });
        }
      }
    }

    const actionsEl = $('ib-strategy-actions');
    if (!actionsEl) return;

    if (!matrix.actions || matrix.actions.length === 0) {
      actionsEl.innerHTML = '';
      actionsEl.classList.add('hidden');
      return;
    }

    const nums = ['①', '②', '③', '④'];
    actionsEl.classList.remove('hidden');
    actionsEl.innerHTML = matrix.actions
      .map(
        (act, idx) => `
          <button type="button" class="strategy-action-btn" data-strategy-action="${Markdown.escapeHtml(act.id)}" title="${Markdown.escapeHtml(act.promptFocus)}">
            <span class="strategy-num">${nums[idx] || idx + 1}</span>
            <span>${Markdown.escapeHtml(act.label)}</span>
          </button>
        `
      )
      .join('');
  }

  function renderSidebar() {
    const listEl = $('note-list');
    const activeSubject = getActiveSubject();

    if (!activeSubject) {
      listEl.innerHTML = `<div style="padding: 24px 12px; text-align: center; font-size: 13px; color: var(--text-muted);">상단 [과목 관리]에서 IB 과목을 먼저 추가해 주세요.</div>`;
      return;
    }

    const notes = getSubjectNotes(activeSubject.id);

    if (notes.length === 0) {
      listEl.innerHTML = state.searchQuery.trim()
        ? `<div style="padding: 24px 12px; text-align: center; font-size: 13px; color: var(--text-muted);">검색 결과가 없습니다.</div>`
        : `<div style="padding: 24px 12px; text-align: center; font-size: 13px; color: var(--text-muted);">등록된 ${Markdown.escapeHtml(formatSubjectDisplay(activeSubject))} 노트가 없습니다.<br/>상단 [새 노트]를 눌러 시작하세요.</div>`;
      return;
    }

    listEl.innerHTML = notes
      .map((note) => {
        const isActive = note.id === state.activeNoteId;
        const preview = (note.content || '')
          .replace(/[#*`>$]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 48);
        const attachCount = (note.attachments || []).length;
        const badges = [];
        if (note.unitTag) {
          badges.push(`<span class="badge accent">${Markdown.escapeHtml(note.unitTag)}</span>`);
        }
        if (attachCount > 0) {
          badges.push(`<span class="badge">첨부 ${attachCount}</span>`);
        }
        if (note.summary) {
          badges.push(`<span class="badge">요약</span>`);
        }
        if (note.quiz) {
          badges.push(`<span class="badge">퀴즈</span>`);
        }

        return `
          <button type="button" class="note-card ${isActive ? 'active' : ''}" data-note-id="${Markdown.escapeHtml(note.id)}">
            <div class="note-card-top">
              <span class="note-card-title">${Markdown.escapeHtml(note.title || '제목 없는 학습 노트')}</span>
            </div>
            <div class="note-card-preview">${Markdown.escapeHtml(preview || (attachCount > 0 ? `첨부 파일 ${attachCount}개` : '영문 자료를 입력하거나 PDF/이미지를 첨부하세요'))}</div>
            <div class="note-card-meta">
              <div class="note-badges">${badges.join('')}</div>
              <span>${formatTimeAgo(note.updatedAt)}</span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  // =========================================================================
  // Rendering — Workspace & Material Editor
  // =========================================================================
  function updateContextPill() {
    const note = getActiveNote();
    const pill = $('ai-context-pill');
    if (!note) {
      pill.textContent = '노트 없음';
      return;
    }
    const textLen = (note.content || '').trim().length;
    const fileLen = (note.attachments || []).length;
    const parts = [];
    if (textLen > 0) parts.push(`텍스트 ${textLen.toLocaleString()}자`);
    if (fileLen > 0) parts.push(`파일 ${fileLen}개`);
    pill.textContent = parts.length > 0 ? `근거: ${parts.join(' · ')}` : '자료를 입력해 주세요';
  }

  function renderAttachments(note) {
    const grid = $('attachments-grid');
    const files = note.attachments || [];
    $('attachment-count-label').textContent = `${files.length}개 첨부됨`;

    if (files.length === 0) {
      grid.innerHTML = '';
      return;
    }

    grid.innerHTML = files
      .map((file) => {
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isLarge = (file.size || 0) > 20 * 1024 * 1024;
        const thumbHtml = isPdf
          ? `<div class="pdf-thumb">
               <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15h6"/><path d="M9 11h6"/></svg>
               <span>${isLarge ? '대용량 PDF' : 'PDF 문서'}</span>
             </div>`
          : `<img src="${file.dataUrl}" alt="${Markdown.escapeHtml(file.name)}" loading="lazy" />`;

        return `
          <div class="attachment-card" data-preview-file="${Markdown.escapeHtml(file.id)}" title="${Markdown.escapeHtml(file.name)} 클릭하여 미리보기">
            <button type="button" class="attachment-remove" data-remove-file="${Markdown.escapeHtml(file.id)}" aria-label="파일 삭제" title="삭제">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
            <div class="attachment-thumb">${thumbHtml}</div>
            <div class="attachment-info">
              <span class="attachment-name">${Markdown.escapeHtml(file.name)}</span>
              <span class="attachment-size">${formatBytes(file.size)}${isLarge ? ' · File API' : ''}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderEditorMode(note) {
    const isPreview = state.editorMode === 'preview';
    $('btn-mode-edit').classList.toggle('active', !isPreview);
    $('btn-mode-preview').classList.toggle('active', isPreview);
    $('note-content-input').classList.toggle('hidden', isPreview);
    $('note-content-preview').classList.toggle('hidden', !isPreview);

    if (isPreview && note) {
      const content = (note.content || '').trim();
      $('note-content-preview').innerHTML = content
        ? Markdown.render(content)
        : '<p style="color: var(--text-muted);">미리볼 텍스트가 없습니다. [편집] 모드에서 내용을 입력해 주세요.</p>';
    }
  }

  function isActiveSubjectEE() {
    return Gemini.isEESubject(getActiveSubject());
  }

  function countWordsForEE(text) {
    const cleaned = String(text || '')
      .replace(/```[\s\S]*?```/g, (m) => m.replace(/```/g, ' '))
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_`~>|]/g, ' ')
      .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  function renderEEWordCount(note) {
    const bar = $('ee-wordcount-bar');
    if (!bar) return;

    if (!isActiveSubjectEE() || !note) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    const rawText = String(note.content || '');
    const words = countWordsForEE(rawText);
    const charNoSpace = rawText.replace(/\s+/g, '').length;
    const limit = 4000;
    const pct = Math.min(100, (words / limit) * 100);
    const pctText = ((words / limit) * 100).toFixed(1);

    let level = 'low';
    let pillLabel = '부족';
    let hint = '부족 (초안 작성 중 · 논증 보강 필요)';

    if (words > 4000) {
      const over = words - 4000;
      level = 'danger';
      pillLabel = `초과 (+${over.toLocaleString()})`;
      hint = `초과 (4,000단어 상한 초과 · 분량 축약 필수 — 현재 ${over.toLocaleString()}단어 초과)`;
    } else if (words >= 3500) {
      const remain = 4000 - words;
      level = 'ok';
      pillLabel = '양호';
      hint = `양호 (제출 적정 분량 · 상한까지 ${remain.toLocaleString()}단어 여유)`;
    } else if (words >= 2500) {
      const toGood = 3500 - words;
      level = 'warn';
      pillLabel = '미달';
      hint = `미달 (권장 분량까지 조금 더 보충 필요 · 적정 분량까지 ${toGood.toLocaleString()}단어 남음)`;
    }

    bar.className = `ee-wordcount-bar ${level}`;
    const pill = $('ee-wc-status-pill');
    pill.className = `ee-wc-pill ${level}`;
    pill.textContent = pillLabel;
    $('ee-wc-numbers').textContent = `${words.toLocaleString()} / 4,000 words (${pctText}%) · ${charNoSpace.toLocaleString()}자`;

    const fill = $('ee-wc-fill');
    fill.className = `quota-bar-fill ${level}`;
    fill.style.width = `${pct}%`;
    $('ee-wc-hint').textContent = hint;
  }

  function positionHeaderPopover(triggerEl, popEl) {
    if (!popEl) return;
    if (!triggerEl || window.innerWidth <= 1150) {
      popEl.style.position = '';
      popEl.style.top = '';
      popEl.style.right = '';
      popEl.style.left = '';
      popEl.style.maxHeight = '';
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const popWidth = Math.min(360, window.innerWidth - 24);
    const rightPx = Math.max(12, Math.min(window.innerWidth - popWidth - 12, window.innerWidth - rect.right));
    popEl.style.position = 'fixed';
    popEl.style.top = `${Math.round(rect.bottom + 8)}px`;
    popEl.style.right = `${Math.round(rightPx)}px`;
    popEl.style.left = 'auto';
    popEl.style.maxHeight = `calc(100dvh - ${Math.round(rect.bottom + 20)}px)`;
  }

  function renderWorkspace() {
    if (global.StudyApp && global.StudyApp.IAEA && global.StudyApp.IAEA.getMode() === 'auto-review') {
      return;
    }
    const activeSubject = getActiveSubject();
    const note = getActiveNote();
    const emptyEl = $('empty-workspace');
    const paneMaterial = $('pane-material');
    const paneAi = $('pane-ai');

    if (!activeSubject) {
      const gen = isGeneralTrack();
      emptyEl.classList.remove('hidden');
      paneMaterial.classList.add('hidden');
      paneAi.classList.add('hidden');
      $('empty-subject-title').textContent = gen ? '등록된 과목이 없습니다' : '등록된 IB 과목이 없습니다';
      $('empty-subject-desc').textContent = gen
        ? '왼쪽 [☑️ 과목 일괄 선택] 또는 [과목 설정]에서 원하는 교과목을 추가해 학습을 시작하세요.'
        : '과목 설정에서 Mathematics AA HL, Physics, History 등 원하는 IB 과목을 추가해 학습을 시작하세요.';
      $('btn-empty-new-note').textContent = gen ? '+ 과목 추가하기' : '+ IB 과목 추가하기';
      return;
    }

    if (!note) {
      emptyEl.classList.remove('hidden');
      paneMaterial.classList.add('hidden');
      paneAi.classList.add('hidden');
      const hasNotes = getSubjectNotes(activeSubject.id).length > 0;
      const gen = isGeneralTrack();
      if (hasNotes) {
        $('empty-subject-title').textContent = '학습할 노트를 선택해 주세요';
        $('empty-subject-desc').textContent = gen
          ? `왼쪽 ${formatSubjectDisplay(activeSubject)} 목록에서 노트를 클릭해 열람하거나, 새 학습 노트를 만들어 내신·수능 AI 학습을 시작해 보세요.`
          : `왼쪽 ${formatSubjectDisplay(activeSubject)} 목록에서 노트를 클릭해 열람하거나, 새 학습 노트를 만들어 IB AI 학습을 시작해 보세요.`;
        $('btn-empty-new-note').textContent = '+ 새 학습 노트 만들기';
      } else {
        $('empty-subject-title').textContent = `아직 등록된 ${formatSubjectDisplay(activeSubject)} 노트가 없습니다`;
        $('empty-subject-desc').textContent = gen
          ? '교과서, 수업 프린트, 기출문제(PDF/이미지/텍스트)를 업로드하고 2022 개정 교육과정 맞춤 AI 학습을 시작해 보세요.'
          : '영문 교재, 슬라이드, 워크시트, 기출문제(PDF/이미지/텍스트)를 업로드하고 IB 평가 기준에 맞춘 AI 학습을 시작해 보세요.';
        $('btn-empty-new-note').textContent = '+ 첫 학습 노트 만들기';
      }
      return;
    }

    emptyEl.classList.add('hidden');
    paneMaterial.classList.remove('hidden');
    paneAi.classList.remove('hidden');

    $('note-title-input').value = note.title || '';
    $('note-unit-input').value = note.unitTag || '';
    $('note-content-input').value = note.content || '';
    $('save-indicator').textContent = '자동 저장됨';

    renderEditorMode(note);
    renderNoteTypeChips(note);
    renderStrategyBanner();
    renderEEWordCount(note);
    renderAttachments(note);
    loadHandwritingForNote(note);
    renderCoachingCard(note);
    updateContextPill();
    renderAiPanel();
    if (global.StudyApp && global.StudyApp.Translator) {
      global.StudyApp.Translator.onNoteChanged();
    }
    if (global.StudyApp && global.StudyApp.AutoReview) {
      global.StudyApp.AutoReview.renderUI();
    }
  }

  // =========================================================================
  // Rendering — IB AI Panels (Exam Prep Mode & Extended Essay Dedicated Mode)
  // =========================================================================
  function renderAiTabs() {
    const tabsEl = $('ai-feature-tabs');
    if (!tabsEl) return;

    const isEE = isActiveSubjectEE();
    tabsEl.classList.toggle('ee-mode', isEE);
    tabsEl.classList.toggle('four-tabs', !isEE);

    if (isEE) {
      if (!['ee-rq', 'ee-rubric', 'ee-rrs', 'chat'].includes(state.activeAiTab)) {
        state.activeAiTab = 'ee-rq';
      }
      tabsEl.innerHTML = `
        <button class="ai-tab-btn ${state.activeAiTab === 'ee-rq' ? 'active' : ''}" type="button" role="tab" data-ai-tab="ee-rq">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          RQ &amp; 목차
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'ee-rubric' ? 'active' : ''}" type="button" role="tab" data-ai-tab="ee-rubric">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          루브릭 첨삭
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'ee-rrs' ? 'active' : ''}" type="button" role="tab" data-ai-tab="ee-rrs">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          RRS 성찰
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'chat' ? 'active' : ''}" type="button" role="tab" data-ai-tab="chat">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          EE 멘토
        </button>
      `;
    } else {
      if (!['summary', 'quiz', 'weakness', 'chat'].includes(state.activeAiTab)) {
        state.activeAiTab = 'summary';
      }
      const wkCount = Storage.getWeaknesses(state.activeSubjectId).length;
      const wkBadge = wkCount > 0 ? `<span class="tab-count-dot">${wkCount}</span>` : '';
      tabsEl.innerHTML = `
        <button class="ai-tab-btn ${state.activeAiTab === 'summary' ? 'active' : ''}" type="button" role="tab" data-ai-tab="summary">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
          핵심 요약
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'quiz' ? 'active' : ''}" type="button" role="tab" data-ai-tab="quiz">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          실전 퀴즈
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'weakness' ? 'active' : ''}" type="button" role="tab" data-ai-tab="weakness">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          약점 복습 ${wkBadge}
        </button>
        <button class="ai-tab-btn ${state.activeAiTab === 'chat' ? 'active' : ''}" type="button" role="tab" data-ai-tab="chat">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          1:1 튜터
        </button>
      `;
    }
  }

  const EE_PANEL_META = {
    'ee-rq': {
      field: 'eeRqOutline',
      title: '① 연구 질문(RQ) & 목차 설계',
      desc: '입력한 주제, 과목(Math·Physics·History 등), 아이디어 메모를 바탕으로 IB 4,000단어 기준에 부합하는 구체적 RQ 후보 3가지와 서론·본론·결론 세부 목차 및 권장 단어 수 배분을 제안합니다.',
      btnLabel: 'RQ 후보 3가지 & 목차 설계하기',
      loadingTitle: 'IB EE 연구 질문(RQ)과 4,000단어 목차를 설계하고 있어요...',
    },
    'ee-rubric': {
      field: 'eeRubricReview',
      title: '② IB 공식 루브릭(Criterion A~E) 초안 첨삭',
      desc: '작성한 EE 초안이나 선행연구 분석 글을 IB 공식 루브릭 5개 항목(A:6 · B:6 · C:12 · D:4 · E:6 — 총 34점 만점)으로 채점하고 감점 요인과 Before→After 수정 문장 예시를 제공합니다.',
      btnLabel: 'Criterion A~E(34점) 초안 첨삭받기',
      loadingTitle: 'IB EE 공식 루브릭(Criterion A~E · 34점 만점)으로 첨삭 중이에요...',
    },
    'ee-rrs': {
      field: 'eeRrsDraft',
      title: '③ RRS(Researcher\'s Reflection Space) 성찰 일지 도우미',
      desc: '연구 과정의 시행착오, 방법론 변경 이유, 선행연구 한계 메모를 입력하면 IB 공식 RPPF(500단어) 및 Criterion E(Engagement · 6점) 고득점용 학술 성찰 일지 초안으로 다듬어 드립니다.',
      btnLabel: 'RRS / RPPF 학술 성찰 초안 생성하기',
      loadingTitle: 'Criterion E(Engagement) 고득점용 RRS/RPPF 성찰 초안을 작성 중이에요...',
    },
  };

  function renderEEDocPanel(container, note, kind) {
    const meta = EE_PANEL_META[kind];
    if (!meta) return;

    if (state.loading[kind]) {
      container.innerHTML = `
        <div class="pane-scroll">
          <div class="loading-card">
            <div class="spinner"></div>
            <div>
              <strong>${meta.loadingTitle}</strong>
              <p id="ai-loading-status" style="margin: 6px 0 0; font-size: 13px; color: var(--text-muted);">${Markdown.escapeHtml(state.loading.statusText || '업로드된 초안, 메모 및 첨부 자료를 분석 중입니다.')}</p>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const errBanner = state.aiError[kind]
      ? `<div class="alert-box error" style="margin-bottom: 14px;"><strong>EE 작성 도우미 오류</strong><br/>${Markdown.escapeHtml(state.aiError[kind])}</div>`
      : '';

    const savedDoc = note[meta.field];
    if (!savedDoc || !savedDoc.content) {
      container.innerHTML = `
        <div class="pane-scroll">
          ${errBanner}
          <div class="ai-empty-card">
            <div class="ai-empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            </div>
            <h3>${meta.title}</h3>
            <p>${meta.desc}</p>
            <button class="btn btn-primary" type="button" data-run-ee="${kind}" style="margin-top: 6px;">
              ${meta.btnLabel}
            </button>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="pane-scroll">
        ${errBanner}
        <div class="result-card">
          <div class="result-toolbar">
            <span class="result-meta">${Markdown.escapeHtml(savedDoc.model || 'Gemini')} · ${formatTimeAgo(savedDoc.updatedAt)}</span>
            <div class="result-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-copy-ee="${kind}">결과 복사</button>
              <button class="btn btn-secondary btn-sm" type="button" data-export-pdf="${kind}">PDF 저장</button>
              <button class="btn btn-secondary btn-sm" type="button" data-export-gdocs="${kind}">Google Docs</button>
              <button class="btn btn-primary btn-sm" type="button" data-run-ee="${kind}">다시 생성</button>
            </div>
          </div>
          <div class="markdown-body">${Markdown.render(savedDoc.content)}</div>
        </div>
      </div>
    `;
  }

  function renderAiPanel() {
    renderAiTabs();
    const note = getActiveNote();
    const subject = getActiveSubject();
    const container = $('ai-panel-content');
    const paneAi = $('pane-ai');
    if (paneAi) {
      paneAi.classList.toggle('is-chat-mode', state.activeAiTab === 'chat');
    }
    if (!note || !subject) {
      container.innerHTML = '';
      return;
    }

    if (EE_PANEL_META[state.activeAiTab]) {
      renderEEDocPanel(container, note, state.activeAiTab);
    } else if (state.activeAiTab === 'summary') {
      renderSummaryPanel(container, note, subject);
    } else if (state.activeAiTab === 'quiz') {
      renderQuizPanel(container, note, subject);
    } else if (state.activeAiTab === 'weakness') {
      renderWeaknessPanel(container, note, subject);
    } else {
      renderChatPanel(container, note, subject);
    }
  }

  function getSortedWeaknesses(subjectId) {
    const raw = Storage.getWeaknesses(subjectId).slice();
    const impRank = { high: 3, medium: 2, low: 1 };
    raw.sort((a, b) => {
      if (state.weaknessSort === 'importance') {
        const diff = (impRank[b.importance] || 2) - (impRank[a.importance] || 2);
        if (diff !== 0) return diff;
        if ((b.mistakeCount || 1) !== (a.mistakeCount || 1)) {
          return (b.mistakeCount || 1) - (a.mistakeCount || 1);
        }
        return (b.lastMissedAt || 0) - (a.lastMissedAt || 0);
      }
      // Default: most mistakes first
      if ((b.mistakeCount || 1) !== (a.mistakeCount || 1)) {
        return (b.mistakeCount || 1) - (a.mistakeCount || 1);
      }
      const impDiff = (impRank[b.importance] || 2) - (impRank[a.importance] || 2);
      if (impDiff !== 0) return impDiff;
      return (b.lastMissedAt || 0) - (a.lastMissedAt || 0);
    });
    return raw;
  }

  function renderWeaknessPanel(container, note, subject) {
    if (state.loading.weakness) {
      container.innerHTML = `
        <div class="pane-scroll">
          <div class="loading-card">
            <div class="spinner"></div>
            <div>
              <strong>맞춤형 약점 복습(오답 클리닉) 자료를 생성 중이에요...</strong>
              <p id="ai-loading-status" style="margin: 6px 0 0; font-size: 13px; color: var(--text-muted);">${Markdown.escapeHtml(state.loading.statusText || '누적 오답과 놓친 IB Markscheme 키워드를 분석 중입니다.')}</p>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const items = getSortedWeaknesses(subject.id);
    const savedSummary = Storage.getWeaknessSummary(subject.id);
    const errBanner = state.aiError.weakness
      ? `<div class="alert-box error" style="margin-bottom: 14px;"><strong>약점 클리닉 오류</strong><br/>${Markdown.escapeHtml(state.aiError.weakness)}</div>`
      : '';

    const toolbarHtml = `
      <div class="weakness-toolbar">
        <div class="sort-toggle" role="group" aria-label="약점 정렬 기준">
          <button type="button" class="${state.weaknessSort === 'mistakes' ? 'active' : ''}" data-weakness-sort="mistakes">실수 많은 순</button>
          <button type="button" class="${state.weaknessSort === 'importance' ? 'active' : ''}" data-weakness-sort="importance">시험 중요도 순</button>
        </div>
        <span class="result-meta">누적 오답 ${items.length}개</span>
      </div>
    `;

    if (items.length === 0) {
      container.innerHTML = `
        <div class="pane-scroll">
          ${errBanner}
          ${toolbarHtml}
          <div class="ai-empty-card">
            <div class="ai-empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            </div>
            <h3>아직 누적된 오답이 없습니다</h3>
            <p>[실전 퀴즈]를 풀고 채점하면 틀린 문제, 놓친 IB Markscheme 필수 키워드, 출제 중요도(상/중/하)가 이곳에 자동 누적되어 맞춤형 약점 복습을 도와드립니다.</p>
          </div>
        </div>
      `;
      return;
    }

    const impLabels = { high: '중요도 상', medium: '중요도 중', low: '중요도 하' };
    const listHtml = items
      .map((w) => {
        const imp = w.importance || 'medium';
        const kwChips = (w.missedKeywords || [])
          .map((kw) => `<span class="keyword-chip">${Markdown.renderInline(kw)}</span>`)
          .join('');
        return `
          <div class="weakness-item">
            <div class="weakness-item-top">
              <div class="quiz-tags-row">
                <span class="mistake-count-pill">오답 ${w.mistakeCount || 1}회</span>
                <span class="importance-pill ${imp}">${impLabels[imp] || '중요도 중'}</span>
                ${w.paperTag ? `<span class="paper-tag-pill">${Markdown.escapeHtml(w.paperTag)}</span>` : ''}
                ${w.commandTerm ? `<span class="command-term-pill">${Markdown.escapeHtml(w.commandTerm)}</span>` : ''}
              </div>
              <button type="button" class="btn btn-ghost btn-sm" data-resolve-weakness="${Markdown.escapeHtml(w.id)}" style="padding: 2px 8px; font-size: 11.5px;">복습 완료 ✓</button>
            </div>
            <div class="weakness-q-text">${Markdown.renderInline(w.question)}</div>
            ${
              kwChips
                ? `<div class="keyword-chips">${kwChips}</div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    const summaryCardHtml =
      savedSummary && savedSummary.content
        ? `
          <div class="result-card" style="margin-bottom: 16px;">
            <div class="result-toolbar">
              <span class="result-meta">${Markdown.escapeHtml(savedSummary.sortLabel || '맞춤형 약점 요약')} · ${formatTimeAgo(savedSummary.updatedAt)}</span>
              <div class="result-actions">
                <button id="btn-copy-weakness-summary" class="btn btn-secondary btn-sm" type="button">요약 복사</button>
                <button class="btn btn-secondary btn-sm" type="button" data-export-pdf="weakness">PDF 저장</button>
                <button class="btn btn-secondary btn-sm" type="button" data-export-gdocs="weakness">Google Docs</button>
              </div>
            </div>
            <div class="markdown-body">${Markdown.render(savedSummary.content)}</div>
          </div>
        `
        : '';

    container.innerHTML = `
      <div class="pane-scroll">
        ${errBanner}
        ${toolbarHtml}
        <div class="weakness-actions-bar">
          <button id="btn-weakness-summary" class="btn btn-primary btn-sm" type="button">취약 개념 맞춤 요약</button>
          <button id="btn-weakness-quiz" class="btn btn-secondary btn-sm" type="button">변형 재도전 퀴즈 5문제</button>
          <button id="btn-weakness-clear" class="btn btn-ghost btn-sm" type="button">오답 기록 비우기</button>
        </div>
        ${summaryCardHtml}
        <div class="weakness-list">${listHtml}</div>
      </div>
    `;
  }

  function renderSummaryPanel(container, note, subject) {
    const profile = Gemini.resolveIBProfile(subject);

    if (state.loading.summary) {
      container.innerHTML = `
        <div class="pane-scroll">
          <div class="loading-card">
            <div class="spinner"></div>
            <div>
              <strong>IB ${Markdown.escapeHtml(profile.fullTitle)} 평가 기준에 맞춰 핵심 요약을 생성하고 있어요...</strong>
              <p id="ai-loading-status" style="margin: 6px 0 0; font-size: 13px; color: var(--text-muted);">${Markdown.escapeHtml(state.loading.statusText || '영문 전문 용어(Terminology), Command Terms 및 첨부 자료(PDF/이미지)를 함께 분석 중입니다.')}</p>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const errorBannerHtml = state.aiError.summary
      ? `<div class="alert-box error" style="margin-bottom: 14px;"><strong>요약 생성 오류</strong><br/>${Markdown.escapeHtml(state.aiError.summary)}</div>`
      : '';

    if (!note.summary || !note.summary.content) {
      const gen = isGeneralTrack();
      const summaryHeading = gen
        ? `${formatSubjectDisplay(subject)} 맞춤 핵심 요약`
        : `IB ${profile.fullTitle} 맞춤 핵심 요약`;
      const summaryDesc = gen
        ? '2022 개정 교육과정 기준으로 교과 핵심 개념, 필수 공식, 내신 서술형·수능 출제 포인트를 한눈에 구조화합니다.'
        : `${profile.strategySummary}. 영문 전문 용어와 IB Command Terms를 한국어 해설과 함께 구조화합니다.`;
      const summaryBtnLabel = gen ? '핵심 내용 요약 생성하기' : 'IB 핵심 내용 요약 생성하기';
      container.innerHTML = `
        <div class="pane-scroll">
          ${errorBannerHtml}
          <div class="ai-empty-card">
            <div class="ai-empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            </div>
            <h3>${Markdown.escapeHtml(summaryHeading)}</h3>
            <p>${Markdown.escapeHtml(summaryDesc)}</p>
            <button id="btn-generate-summary" class="btn btn-primary" type="button" style="margin-top: 6px;">
              ${summaryBtnLabel}
            </button>
          </div>
        </div>
      `;
      return;
    }

    const renderedHtml = Markdown.render(note.summary.content);
    container.innerHTML = `
      <div class="pane-scroll">
        ${errorBannerHtml}
        <div class="result-card">
          <div class="result-toolbar">
            <span class="result-meta">${Markdown.escapeHtml(note.summary.model || 'Gemini')} · ${formatTimeAgo(note.summary.updatedAt)}</span>
            <div class="result-actions">
              <button id="btn-copy-summary" class="btn btn-secondary btn-sm" type="button">요약 복사</button>
              <button class="btn btn-secondary btn-sm" type="button" data-export-pdf="summary">PDF 저장</button>
              <button class="btn btn-secondary btn-sm" type="button" data-export-gdocs="summary">Google Docs</button>
              <button id="btn-generate-summary" class="btn btn-primary btn-sm" type="button">다시 요약</button>
            </div>
          </div>
          <div class="markdown-body">${renderedHtml}</div>
        </div>
      </div>
    `;
  }

  function normalizeAnswer(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/\$|\\\(|\\\)/g, '')
      .replace(/\s+/g, '')
      .trim();
  }

  function isQuestionCorrect(quiz, q) {
    const userVal = quiz.userAnswers ? quiz.userAnswers[q.id] : undefined;
    if (q.type === 'multiple_choice') {
      return Number(userVal) === Number(q.correctIndex);
    }
    if (quiz.overrides && typeof quiz.overrides[q.id] === 'boolean') {
      return quiz.overrides[q.id];
    }
    const normUser = normalizeAnswer(userVal);
    if (!normUser) return false;
    const candidates = [q.correctAnswer, ...(q.acceptableAnswers || [])].map(normalizeAnswer);
    return candidates.includes(normUser);
  }

  function renderQuizPanel(container, note, subject) {
    const gen = isGeneralTrack();
    const profile = Gemini.resolveIBProfile(subject);

    if (state.loading.quiz) {
      container.innerHTML = `
        <div class="pane-scroll">
          <div class="loading-card">
            <div class="spinner"></div>
            <div>
              <strong>${gen ? `${Markdown.escapeHtml(formatSubjectDisplay(subject))} 내신·수능 실전 퀴즈 5문제를 출제 중이에요...` : `IB ${Markdown.escapeHtml(profile.fullTitle)} 기출 스타일 실전 퀴즈 5문제를 출제 중이에요...`}</strong>
              <p id="ai-loading-status" style="margin: 6px 0 0; font-size: 13px; color: var(--text-muted);">${Markdown.escapeHtml(state.loading.statusText || (gen ? '2022 개정 교육과정 성취기준과 선지별 정오답 해설을 함께 준비하고 있습니다.' : 'IB Command Terms와 Markscheme 기준 해설을 함께 준비하고 있습니다.'))}</p>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const modeSelector = gen
      ? `
      <select id="quiz-mode-select" class="quiz-type-select" aria-label="퀴즈 유형 선택">
        <option value="mixed" ${state.quizMode === 'mixed' ? 'selected' : ''}>혼합 5문제 (객관식 3 + 서답형 2)</option>
        <option value="mc" ${state.quizMode === 'mc' ? 'selected' : ''}>객관식 5문제 (5지선다)</option>
        <option value="short" ${state.quizMode === 'short' ? 'selected' : ''}>단답 · 서술형 5문제</option>
      </select>
    `
      : `
      <select id="quiz-mode-select" class="quiz-type-select" aria-label="퀴즈 유형 선택">
        <option value="mixed" ${state.quizMode === 'mixed' ? 'selected' : ''}>혼합 5문제 (Paper 1 객관식3 + Paper 2 단답2)</option>
        <option value="mc" ${state.quizMode === 'mc' ? 'selected' : ''}>Paper 1 객관식 5문제</option>
        <option value="short" ${state.quizMode === 'short' ? 'selected' : ''}>Paper 2 단답·응용형 5문제</option>
      </select>
    `;

    const quizErrorBannerHtml = state.aiError.quiz
      ? `<div class="alert-box error" style="margin-bottom: 14px;"><strong>퀴즈 생성 오류</strong><br/>${Markdown.escapeHtml(state.aiError.quiz)}</div>`
      : '';

    const quiz = note.quiz;
    if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      container.innerHTML = `
        <div class="pane-scroll">
          ${quizErrorBannerHtml}
          <div class="ai-empty-card">
            <div class="ai-empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <h3>${gen ? `${Markdown.escapeHtml(formatSubjectDisplay(subject))} 내신·수능 실전 퀴즈 5문제` : `IB ${Markdown.escapeHtml(profile.fullTitle)} 실전 퀴즈 5문제`}</h3>
            <p>${gen ? '2022 개정 교육과정 출제 경향에 맞춰 5지선다 정오답 근거와 서술형 채점 키워드 해설을 제공합니다.' : `${Markdown.escapeHtml(profile.strategySummary)}. IB Command Terms와 Markscheme 기준 해설이 제공됩니다.`}</p>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 6px;">
              ${modeSelector}
              <button id="btn-generate-quiz" class="btn btn-primary" type="button">${gen ? '실전 퀴즈 생성' : 'IB 실전 퀴즈 생성'}</button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    let scoreBannerHtml = '';
    if (quiz.graded) {
      const total = quiz.questions.length;
      const correctCount = quiz.questions.filter((q) => isQuestionCorrect(quiz, q)).length;
      const pct = Math.round((correctCount / total) * 100);
      scoreBannerHtml = `
        <div class="quiz-score-banner">
          <div>
            <div style="font-size: 12px; font-weight: 700; color: var(--text-muted); margin-bottom: 2px;">${gen ? '실전 채점 결과' : 'IB 실전 채점 결과'}</div>
            <div class="quiz-score-value">${correctCount} / ${total} 정답 <span style="font-size: 15px; font-weight: 600;">(${pct}점)</span></div>
          </div>
          <button id="btn-retry-quiz" class="btn btn-secondary btn-sm" type="button">다시 풀기</button>
        </div>
      `;
    }

    const questionsHtml = quiz.questions
      .map((q, idx) => {
        const userAns = quiz.userAnswers ? quiz.userAnswers[q.id] : undefined;
        const graded = Boolean(quiz.graded);
        const correct = graded ? isQuestionCorrect(quiz, q) : null;
        const cardClass = graded ? (correct ? 'correct' : 'incorrect') : '';

        let bodyHtml = '';
        if (q.type === 'multiple_choice') {
          const opts = (q.options || []).map((optText, oIdx) => {
            const isSelected = userAns !== undefined && Number(userAns) === oIdx;
            let optClass = isSelected ? 'selected' : '';
            if (graded) {
              if (oIdx === Number(q.correctIndex)) {
                optClass = 'correct-answer';
              } else if (isSelected && oIdx !== Number(q.correctIndex)) {
                optClass = 'wrong-answer';
              }
            }
            return `
              <button type="button" class="quiz-option ${optClass}" data-quiz-q="${q.id}" data-quiz-opt="${oIdx}" ${graded ? 'disabled' : ''}>
                <span class="quiz-opt-index">${oIdx + 1}</span>
                <span>${Markdown.renderInline(optText)}</span>
              </button>
            `;
          });
          bodyHtml = `<div class="quiz-options">${opts.join('')}</div>`;
        } else {
          bodyHtml = `
            <input
              type="text"
              class="quiz-short-input"
              data-quiz-short="${q.id}"
              value="${Markdown.escapeHtml(userAns || '')}"
              placeholder="정답을 입력하세요..."
              ${graded ? 'disabled' : ''}
            />
          `;
        }

        let explanationHtml = '';
        if (graded) {
          const overrideBtn =
            q.type === 'short_answer'
              ? `<button type="button" class="btn btn-ghost btn-sm" data-quiz-override="${q.id}" style="padding: 2px 8px; font-size: 11.5px;">${
                  correct ? '오답으로 변경' : '정답으로 인정'
                }</button>`
              : '';

          const keywords = Array.isArray(q.markschemeKeywords) ? q.markschemeKeywords.filter(Boolean) : [];
          const markschemeHtml =
            keywords.length > 0 || q.commandTermFeedback
              ? `
                <div class="markscheme-box">
                  ${
                    keywords.length > 0
                      ? `<div>
                           <div class="markscheme-row-label">IB Markscheme 필수 키워드</div>
                           <div class="keyword-chips">${keywords
                             .map((kw) => `<span class="keyword-chip">${Markdown.renderInline(kw)}</span>`)
                             .join('')}</div>
                         </div>`
                      : ''
                  }
                  ${
                    q.commandTermFeedback
                      ? `<div>
                           <div class="markscheme-row-label">지시어(Command Term) 요구 수준 체크</div>
                           <div class="ao-feedback-text">${Markdown.renderInline(q.commandTermFeedback)}</div>
                         </div>`
                      : ''
                  }
                </div>
              `
              : '';

          explanationHtml = `
            <div class="quiz-explanation">
              <div class="quiz-explanation-title">
                <span>정답: ${Markdown.renderInline(q.correctAnswer)}</span>
                ${overrideBtn}
              </div>
              <div class="markdown-body" style="font-size: 13.5px;">${Markdown.render(q.explanation)}</div>
              ${markschemeHtml}
            </div>
          `;
        }

        const pillHtml = graded
          ? `<span class="quiz-result-pill ${correct ? 'correct' : 'incorrect'}">${correct ? '정답 O' : '오답 X'}</span>`
          : `<span class="badge">${q.type === 'multiple_choice' ? '객관식' : '주관식'}</span>`;

        const paperTagHtml = q.paperTag
          ? `<span class="paper-tag-pill">${Markdown.escapeHtml(q.paperTag)}</span>`
          : '';
        const commandTermHtml = q.commandTerm
          ? `<span class="command-term-pill">${Markdown.escapeHtml(q.commandTerm)}</span>`
          : '';

        return `
          <div class="quiz-card ${cardClass}">
            <div class="quiz-q-header">
              <div class="quiz-tags-row">
                <span class="quiz-q-num">문제 ${idx + 1}</span>
                ${paperTagHtml}
                ${commandTermHtml}
              </div>
              ${pillHtml}
            </div>
            <div class="quiz-question-text">${Markdown.renderInline(q.question)}</div>
            ${bodyHtml}
            ${explanationHtml}
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="pane-scroll">
        ${quizErrorBannerHtml}
        <div class="quiz-controls-bar">
          <span class="result-meta">${Markdown.escapeHtml(quiz.model || 'Gemini')} · ${formatTimeAgo(quiz.generatedAt)}</span>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            ${modeSelector}
            <button class="btn btn-secondary btn-sm" type="button" data-export-pdf="quiz">PDF 저장</button>
            <button class="btn btn-secondary btn-sm" type="button" data-export-gdocs="quiz">Google Docs</button>
            <button id="btn-generate-quiz" class="btn btn-secondary btn-sm" type="button">새 퀴즈 생성</button>
          </div>
        </div>
        ${scoreBannerHtml}
        <div class="quiz-list">${questionsHtml}</div>
        <div class="quiz-submit-bar">
          ${
            quiz.graded
              ? `<button id="btn-retry-quiz-bottom" class="btn btn-secondary" type="button">다시 풀기</button>
                 <button id="btn-generate-quiz-bottom" class="btn btn-primary" type="button">새 5문제 출제</button>`
              : `<button id="btn-grade-quiz" class="btn btn-primary" type="button">채점하고 해설 보기</button>`
          }
        </div>
      </div>
    `;
  }

  function renderChatPanel(container, note, subject) {
    const history = note.chatHistory || [];
    const profile = Gemini.resolveIBProfile(subject);

    let messagesHtml = '';
    if (history.length === 0) {
      const chips = profile.suggestions
        .map((q) => `<button type="button" class="suggestion-chip" data-chat-suggest="${Markdown.escapeHtml(q)}">${Markdown.escapeHtml(q)}</button>`)
        .join('');
      messagesHtml = `
        <div class="chat-empty">
          <div class="ai-empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h3 style="margin: 0; font-size: 16px;">${
            profile.isEE
              ? 'IB Extended Essay 1:1 연구 멘토 채팅'
              : `IB ${Markdown.escapeHtml(profile.fullTitle)} 1:1 질문 채팅`
          }</h3>
          <p style="margin: 0; font-size: 13.5px; color: var(--text-secondary); max-width: 390px;">
            ${
              profile.isEE
                ? '연구 방법론 검증, 선행연구 비판적 연결(Synthesis), APA 7th / MLA 9th 참고문헌 및 인용 표기법 교정을 전문으로 답변합니다.'
                : '업로드한 영문 교재·슬라이드·기출문제를 근거로 IB 전문 용어, Command Terms, Markscheme 기준에 맞춰 답변합니다.'
            }
          </p>
          <div class="chat-suggestions">${chips}</div>
        </div>
      `;
    } else {
      messagesHtml = history
        .map((msg) => {
          const isUser = msg.role === 'user';
          const contentHtml = isUser
            ? Markdown.escapeHtml(msg.text).replace(/\n/g, '<br>')
            : `<div class="markdown-body">${Markdown.render(msg.text)}</div>`;
          return `
            <div class="chat-bubble-row ${isUser ? 'user' : 'model'}">
              <div class="chat-bubble">${contentHtml}</div>
              <span class="chat-time">${isUser ? '나' : 'IB AI 튜터'} · ${formatTimeAgo(msg.timestamp)}</span>
            </div>
          `;
        })
        .join('');

      if (state.loading.chat) {
        messagesHtml += `
          <div class="chat-bubble-row model">
            <div class="chat-bubble" style="display: flex; align-items: center; gap: 10px;">
              <div class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></div>
              <span id="ai-loading-status" style="font-size: 13.5px; color: var(--text-muted);">${Markdown.escapeHtml(state.loading.statusText || 'IB 채점 기준과 자료를 참고해 답변을 작성 중입니다...')}</span>
            </div>
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="chat-container">
        <div class="chat-export-toolbar">
          <span style="font-size: 12px; font-weight: 700; color: var(--text-secondary);">AI 튜터 대화 (${history.length}개 메시지)</span>
          <div class="chat-export-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-export-pdf="chat">📑 PDF로 저장</button>
            <button class="btn btn-secondary btn-sm" type="button" data-export-gdocs="chat">📄 Google Docs로 내보내기</button>
          </div>
        </div>
        <div id="chat-messages" class="chat-messages">${messagesHtml}</div>
        <div class="chat-input-bar">
          <div class="chat-input-row">
            <textarea
              id="chat-input"
              class="chat-textarea"
              rows="1"
              placeholder="자료 내용, Paper 풀이, Command Terms에 대해 질문하세요... (Enter 전송)"
              ${state.loading.chat ? 'disabled' : ''}
            ></textarea>
            <button id="btn-send-chat" class="btn btn-primary" type="button" style="height: 42px;" ${state.loading.chat ? 'disabled' : ''}>
              전송
            </button>
          </div>
          <div class="chat-footer-meta">
            <span>대화 내역은 노트에 자동 저장됩니다</span>
            ${
              history.length > 0
                ? `<button id="btn-clear-chat" class="btn btn-ghost btn-sm" type="button" style="padding: 2px 6px; font-size: 11.5px;">대화 초기화</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const msgBox = $('chat-messages');
    if (msgBox) {
      msgBox.scrollTop = msgBox.scrollHeight;
    }
    autoResizeChatInput($('chat-input'));
  }

  function autoResizeChatInput(el) {
    const target = el || $('chat-input');
    if (!target) return;
    target.style.height = 'auto';
    const maxH = 160;
    const nextH = Math.max(44, Math.min(target.scrollHeight, maxH));
    target.style.height = `${nextH}px`;
    target.style.overflowY = target.scrollHeight > maxH ? 'auto' : 'hidden';
  }

  // =========================================================================
  // IB Subject Manager Modal (Add / Edit / Delete + Custom BG Color Picker)
  // =========================================================================
  function updateSubjectColorPreview() {
    const hex = state.selectedSubjectBg || '#059669';
    const picker = $('input-subject-color-picker');
    const hexLabel = $('subject-color-hex');

    if (picker) picker.value = hex;
    if (hexLabel) hexLabel.textContent = hex.toUpperCase();
  }

  function renderColorSwatches() {
    const buildSwatches = (palette) =>
      palette
        .map(
          (c) => `
            <button
              type="button"
              class="color-swatch-btn ${state.selectedSubjectBg.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''}"
              style="background: ${c.hex};"
              data-bg-hex="${c.hex}"
              title="${c.label} (${c.hex})"
              aria-label="${c.label}"
            ></button>
          `
        )
        .join('');

    const pastelEl = $('subject-pastel-swatches');
    const vividEl = $('subject-vivid-swatches');
    if (pastelEl) pastelEl.innerHTML = buildSwatches(PASTEL_PALETTE);
    if (vividEl) vividEl.innerHTML = buildSwatches(VIVID_PALETTE);
    updateSubjectColorPreview();
  }

  function renderSubjectManagerList() {
    const listEl = $('subject-manager-list');
    const gen = isGeneralTrack();
    updateBulkDeleteBar();

    if (state.subjects.length === 0) {
      listEl.innerHTML = `<div style="padding: 14px; text-align: center; font-size: 13px; color: var(--text-muted); border: 1px dashed var(--border-default); border-radius: var(--radius-sm);">등록된 과목이 없습니다. 아래에서 새 ${gen ? '일반과정' : 'IB'} 과목을 추가하거나 [☑️ 과목 일괄 선택]을 이용해 보세요.</div>`;
      return;
    }

    listEl.innerHTML = state.subjects
      .map((subj, idx) => {
        const noteCount = state.notes.filter((n) => n.subject === subj.id).length;
        const isEditing = state.editingSubjectId === subj.id;
        let catText = '';
        if (gen) {
          const resolvedGen = resolveGeneralCategoryLabel(subj);
          catText = subj.category === 'auto' ? `자동 인식 → ${resolvedGen}` : resolvedGen;
        } else {
          const profile = Gemini.resolveIBProfile(subj);
          catText = subj.category === 'auto' ? `자동 인식 → ${profile.groupLabel}` : CATEGORY_LABELS[subj.category] || profile.groupLabel;
        }
        const bgHex = getSubjectBgHex(subj);
        const fgHex = getContrastTextColor(bgHex);
        const isBulkChecked = bulkDeleteSelectedIds.has(subj.id);

        return `
          <div class="subject-manager-item ${isEditing ? 'editing' : ''} ${bulkDeleteMode && isBulkChecked ? 'bulk-selected' : ''}">
            <div class="subject-manager-info">
              ${
                bulkDeleteMode
                  ? `<input type="checkbox" class="bulk-del-checkbox" data-bulk-del-id="${Markdown.escapeHtml(subj.id)}" ${isBulkChecked ? 'checked' : ''} aria-label="${Markdown.escapeHtml(subj.name)} 삭제 선택" />`
                  : ''
              }
              <span class="subject-dot" style="background: ${bgHex}; width: 12px; height: 12px;"></span>
              <div style="min-width: 0;">
                <div class="subject-manager-name">
                  ${Markdown.escapeHtml(subj.name)}
                  ${subj.level ? `<span class="subject-level-pill" style="margin-left: 4px; background: ${bgHex}; color: ${fgHex};">${Markdown.escapeHtml(subj.level)}</span>` : ''}
                </div>
                <div class="subject-manager-meta">${Markdown.escapeHtml(catText)} · 노트 ${noteCount}개</div>
              </div>
            </div>
            ${
              bulkDeleteMode
                ? ''
                : `
            <div class="subject-manager-actions">
              <button type="button" class="subject-move-btn" data-move-subject-up="${Markdown.escapeHtml(subj.id)}" title="앞으로 이동" aria-label="앞으로 이동" ${idx === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="subject-move-btn" data-move-subject-down="${Markdown.escapeHtml(subj.id)}" title="뒤로 이동" aria-label="뒤로 이동" ${idx === state.subjects.length - 1 ? 'disabled' : ''}>▼</button>
              <button type="button" class="btn btn-secondary btn-sm" data-edit-subject="${Markdown.escapeHtml(subj.id)}">수정</button>
              <button type="button" class="btn btn-danger btn-sm" data-delete-subject="${Markdown.escapeHtml(subj.id)}">삭제</button>
            </div>
            `
            }
          </div>
        `;
      })
      .join('');
  }

  const DEFAULT_SUBJECT_PRESETS = [
    { name: '언어와 문학', category: 'language', bgColor: '#e11d48', level: 'HL' },
    { name: '수학', category: 'math', bgColor: '#059669', level: 'HL' },
    { name: 'English', category: 'language', bgColor: '#6366f1', level: 'SL' },
    { name: '역사', category: 'humanities', bgColor: '#d97706', level: 'HL' },
    { name: '생명과학', category: 'science', bgColor: '#16a34a', level: 'HL' },
    { name: '화학', category: 'science', bgColor: '#0891b2', level: 'SL' },
    { name: '물리', category: 'science', bgColor: '#2563eb', level: 'HL' },
    { name: '영어연극', category: 'language', bgColor: '#9333ea', level: 'SL' },
    { name: '경제', category: 'humanities', bgColor: '#ea580c', level: 'HL' },
  ];

  const GENERAL_GRADE1_PRESETS = [
    { name: '공통국어', category: 'korean', bgColor: '#e11d48', level: '공통', grade: '1' },
    { name: '공통수학', category: 'math', bgColor: '#059669', level: '공통', grade: '1' },
    { name: '공통영어', category: 'english', bgColor: '#6366f1', level: '공통', grade: '1' },
    { name: '통합사회', category: 'social', bgColor: '#d97706', level: '공통', grade: '1' },
    { name: '통합과학', category: 'science', bgColor: '#2563eb', level: '공통', grade: '1' },
    { name: '과학탐구실험', category: 'science', bgColor: '#0284c7', level: '공통', grade: '1' },
    { name: '한국사', category: 'social', bgColor: '#7c3aed', level: '공통', grade: '1' },
    { name: '정보', category: 'info_etc', bgColor: '#0d9488', level: '공통', grade: '1' },
  ];

  const GENERAL_GRADE2_PRESETS = [
    { name: '문학', category: 'korean', bgColor: '#e11d48', level: '일반선택', grade: '2' },
    { name: '독서와 작문', category: 'korean', bgColor: '#db2777', level: '일반선택', grade: '2' },
    { name: '화법과 언어', category: 'korean', bgColor: '#f43f5e', level: '일반선택', grade: '2' },
    { name: '주제 탐구 독서', category: 'korean', bgColor: '#be123c', level: '진로선택', grade: '2' },
    { name: '대수', category: 'math', bgColor: '#059669', level: '일반선택', grade: '2' },
    { name: '미적분Ⅰ', category: 'math', bgColor: '#10b981', level: '일반선택', grade: '2' },
    { name: '영어Ⅰ', category: 'english', bgColor: '#6366f1', level: '일반선택', grade: '2' },
    { name: '영어Ⅱ', category: 'english', bgColor: '#4f46e5', level: '일반선택', grade: '2' },
    { name: '물리학', category: 'science', bgColor: '#2563eb', level: '일반선택', grade: '2' },
    { name: '화학', category: 'science', bgColor: '#0891b2', level: '일반선택', grade: '2' },
    { name: '생명과학', category: 'science', bgColor: '#16a34a', level: '일반선택', grade: '2' },
    { name: '지구과학', category: 'science', bgColor: '#0284c7', level: '일반선택', grade: '2' },
    { name: '경제', category: 'social', bgColor: '#ea580c', level: '일반선택', grade: '2' },
    { name: '정치', category: 'social', bgColor: '#d97706', level: '일반선택', grade: '2' },
    { name: '법과 사회', category: 'social', bgColor: '#b45309', level: '진로선택', grade: '2' },
    { name: '사회와 문화', category: 'social', bgColor: '#ca8a04', level: '일반선택', grade: '2' },
    { name: '세계사', category: 'social', bgColor: '#9333ea', level: '일반선택', grade: '2' },
  ];

  const GENERAL_GRADE3_PRESETS = [
    { name: '화법과 작문', category: 'korean', bgColor: '#e11d48', level: '진로선택', grade: '3' },
    { name: '언어와 매체', category: 'korean', bgColor: '#be123c', level: '진로선택', grade: '3' },
    { name: '미적분', category: 'math', bgColor: '#059669', level: '진로선택', grade: '3' },
    { name: '미적분Ⅱ', category: 'math', bgColor: '#047857', level: '진로선택', grade: '3' },
    { name: '확률과 통계', category: 'math', bgColor: '#0d9488', level: '일반선택', grade: '3' },
    { name: '기하', category: 'math', bgColor: '#0f766e', level: '진로선택', grade: '3' },
    { name: '영어 독해와 작문', category: 'english', bgColor: '#6366f1', level: '진로선택', grade: '3' },
    { name: '심화 영어', category: 'english', bgColor: '#4338ca', level: '진로선택', grade: '3' },
    { name: '물리학Ⅱ', category: 'science', bgColor: '#1d4ed8', level: '진로선택', grade: '3' },
    { name: '화학Ⅱ', category: 'science', bgColor: '#0e7490', level: '진로선택', grade: '3' },
    { name: '생명과학Ⅱ', category: 'science', bgColor: '#15803d', level: '진로선택', grade: '3' },
    { name: '지구과학Ⅱ', category: 'science', bgColor: '#0369a1', level: '진로선택', grade: '3' },
    { name: '생활과 윤리', category: 'social', bgColor: '#d97706', level: '일반선택', grade: '3' },
    { name: '윤리와 사상', category: 'social', bgColor: '#b45309', level: '일반선택', grade: '3' },
    { name: '한국지리', category: 'social', bgColor: '#ca8a04', level: '일반선택', grade: '3' },
    { name: '세계지리', category: 'social', bgColor: '#a16207', level: '일반선택', grade: '3' },
    { name: '사회·문화', category: 'social', bgColor: '#ea580c', level: '일반선택', grade: '3' },
    { name: '정치와 법', category: 'social', bgColor: '#c2410c', level: '일반선택', grade: '3' },
    { name: '경제 (수능)', category: 'social', bgColor: '#9a3412', level: '일반선택', grade: '3' },
  ];

  let activePresetGradeFilter = 'all'; // 'all' | 'korean' | 'math' | 'english' | 'social' | 'science' | 'etc'
  let bulkDeleteMode = false;
  let bulkDeleteSelectedIds = new Set();
  let bulkAddActiveTab = 'all';
  let bulkAddSearchQuery = '';
  let bulkAddSelectedNames = new Set();

  function getGeneralCatalogList() {
    if (SampleData && Array.isArray(SampleData.GENERAL_CURRICULUM_CATALOG)) {
      return SampleData.GENERAL_CURRICULUM_CATALOG;
    }
    return [...GENERAL_GRADE1_PRESETS, ...GENERAL_GRADE2_PRESETS, ...GENERAL_GRADE3_PRESETS];
  }

  function getGeneralGroupList() {
    if (SampleData && Array.isArray(SampleData.GENERAL_CURRICULUM_GROUPS)) {
      return SampleData.GENERAL_CURRICULUM_GROUPS;
    }
    return [{ id: 'all', label: '전체' }];
  }

  function renderSubjectPresetChips(selectedName, isCustomMode) {
    const container = $('subject-preset-chips');
    if (!container) return;

    const gen = isGeneralTrack();
    const renderChip = (p) => {
      const isActive = !isCustomMode && selectedName === p.name;
      return `
        <button
          type="button"
          class="subject-preset-chip ${isActive ? 'active' : ''}"
          data-preset-name="${Markdown.escapeHtml(p.name)}"
          data-preset-cat="${Markdown.escapeHtml(p.category)}"
          data-preset-bg="${Markdown.escapeHtml(p.bgColor)}"
          data-preset-level="${Markdown.escapeHtml(p.level || '')}"
        >
          <span class="subject-dot" style="background: ${p.bgColor}; width: 7px; height: 7px;"></span>
          <span>${Markdown.escapeHtml(p.name)}</span>
        </button>
      `;
    };

    const allPresets = gen ? getGeneralCatalogList() : DEFAULT_SUBJECT_PRESETS;
    const matchedPreset = !isCustomMode && allPresets.some((p) => p.name === selectedName);
    const customActive = isCustomMode || (Boolean(selectedName) && !matchedPreset);

    if (gen) {
      const groups = getGeneralGroupList();
      if (!groups.some((g) => g.id === activePresetGradeFilter)) {
        activePresetGradeFilter = 'korean';
      }
      const filterTabsHtml = `
        <div class="preset-grade-tabs" role="tablist" aria-label="교과군별 과목 필터">
          ${groups
            .map(
              (g) => `
            <button type="button" class="preset-grade-tab ${activePresetGradeFilter === g.id ? 'active' : ''}" data-preset-grade="${g.id}">${Markdown.escapeHtml(g.label)}</button>
          `
            )
            .join('')}
        </div>
      `;
      const visibleItems =
        activePresetGradeFilter === 'all'
          ? allPresets
          : allPresets.filter((p) => p.group === activePresetGradeFilter);

      container.innerHTML = `
        ${filterTabsHtml}
        <div class="preset-chips-scroll-box">
          ${visibleItems.map(renderChip).join('')}
          <button type="button" class="subject-preset-chip custom ${customActive ? 'active' : ''}" data-preset-custom="true">
            <span>✎ 직접 입력</span>
          </button>
        </div>
      `;
    } else {
      container.innerHTML = `
        ${DEFAULT_SUBJECT_PRESETS.map(renderChip).join('')}
        <button type="button" class="subject-preset-chip custom ${customActive ? 'active' : ''}" data-preset-custom="true">
          <span>✎ 직접 입력</span>
        </button>
      `;
    }
  }

  // =========================================================================
  // Bulk Subject Select & Add Modal + Bulk Delete Mode
  // =========================================================================
  function getBulkAddCatalog() {
    if (isGeneralTrack()) {
      return getGeneralCatalogList();
    }
    return DEFAULT_SUBJECT_PRESETS.map((p) => ({
      ...p,
      group: p.category || 'all',
    }));
  }

  function getBulkAddGroups() {
    if (isGeneralTrack()) {
      return getGeneralGroupList();
    }
    return [{ id: 'all', label: '전체 IB 기본 과목' }];
  }

  function getFilteredBulkCatalog() {
    const catalog = getBulkAddCatalog();
    const q = bulkAddSearchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (bulkAddActiveTab !== 'all' && item.group !== bulkAddActiveTab) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function openBulkSubjectModal() {
    bulkAddActiveTab = 'all';
    bulkAddSearchQuery = '';
    bulkAddSelectedNames = new Set();
    const searchEl = $('bulk-subject-search');
    if (searchEl) searchEl.value = '';
    const subEl = $('bulk-subject-modal-sub');
    if (subEl) {
      subEl.textContent = isGeneralTrack()
        ? `전체 ${getBulkAddCatalog().length}개 교육과정 과목 중 원하는 과목을 한꺼번에 체크해 추가하세요.`
        : '원하는 IB 기본 과목을 한꺼번에 체크해 추가하세요.';
    }
    renderBulkSubjectModal();
    openModal('bulk-subject-modal');
  }

  function renderBulkSubjectModal() {
    const tabsEl = $('bulk-subject-tabs');
    const gridEl = $('bulk-subject-grid');
    const infoEl = $('bulk-subject-selected-info');
    const submitBtn = $('btn-bulk-add-submit');
    if (!tabsEl || !gridEl) return;

    const catalog = getBulkAddCatalog();
    const groups = getBulkAddGroups();
    const existingNames = new Set(state.subjects.map((s) => String(s.name || '').trim().toLowerCase()));

    tabsEl.innerHTML = groups
      .map((g) => {
        const cnt = g.id === 'all' ? catalog.length : catalog.filter((c) => c.group === g.id).length;
        return `
          <button type="button" class="bulk-tab-btn ${bulkAddActiveTab === g.id ? 'active' : ''}" data-bulk-tab="${g.id}" role="tab" aria-selected="${bulkAddActiveTab === g.id}">
            ${Markdown.escapeHtml(g.label)} <span class="bulk-tab-cnt">${cnt}</span>
          </button>
        `;
      })
      .join('');

    const filtered = getFilteredBulkCatalog();
    if (filtered.length === 0) {
      gridEl.innerHTML = `<div class="bulk-empty-msg">검색 조건에 맞는 과목이 없습니다.</div>`;
    } else {
      gridEl.innerHTML = filtered
        .map((item) => {
          const alreadyExists = existingNames.has(item.name.trim().toLowerCase());
          const checked = !alreadyExists && bulkAddSelectedNames.has(item.name);
          return `
            <label class="bulk-subject-item ${checked ? 'selected' : ''} ${alreadyExists ? 'registered' : ''}">
              <input
                type="checkbox"
                data-bulk-subject-name="${Markdown.escapeHtml(item.name)}"
                ${checked ? 'checked' : ''}
                ${alreadyExists ? 'disabled' : ''}
              />
              <span class="subject-dot" style="background: ${item.bgColor}; width: 9px; height: 9px; flex-shrink: 0;"></span>
              <span class="bulk-subject-name">${Markdown.escapeHtml(item.name)}</span>
              ${
                alreadyExists
                  ? '<span class="bulk-subject-tag registered">등록됨</span>'
                  : item.level
                    ? `<span class="bulk-subject-tag">${Markdown.escapeHtml(item.level)}</span>`
                    : ''
              }
            </label>
          `;
        })
        .join('');
    }

    const selCount = bulkAddSelectedNames.size;
    if (infoEl) infoEl.textContent = `${selCount}개 과목 선택됨`;
    if (submitBtn) {
      submitBtn.disabled = selCount === 0;
      submitBtn.textContent = `선택한 ${selCount}개 과목 한꺼번에 추가`;
    }
  }

  function handleBulkAddSubjects() {
    const catalog = getBulkAddCatalog();
    const existingNames = new Set(state.subjects.map((s) => String(s.name || '').trim().toLowerCase()));
    const toAdd = catalog.filter(
      (item) => bulkAddSelectedNames.has(item.name) && !existingNames.has(item.name.trim().toLowerCase())
    );
    if (toAdd.length === 0) {
      showToast('새로 추가할 과목을 1개 이상 선택해 주세요.', 'info');
      return;
    }

    const now = Date.now();
    const created = toAdd.map((item, idx) => ({
      id: generateId(isGeneralTrack() ? 'gen-subj' : 'ib-subj') + '_' + idx,
      name: item.name,
      level: item.level || (isGeneralTrack() ? '일반선택' : 'HL'),
      category: item.category || 'auto',
      color: 'emerald',
      bgColor: item.bgColor || '#059669',
      createdAt: now + idx,
    }));

    state.subjects = [...state.subjects, ...created];
    Storage.saveSubjects(state.subjects);

    if (!state.activeSubjectId && created[0]) {
      state.activeSubjectId = created[0].id;
      state.activeNoteId = null;
      persistLastState();
    }

    bulkAddSelectedNames = new Set();
    closeModal('bulk-subject-modal');
    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    renderSubjectManagerList();
    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.onSubjectChanged();
    }
    showToast(`${created.length}개 과목이 한꺼번에 추가되었습니다.`, 'success');
  }

  function updateBulkDeleteBar() {
    const bar = $('subject-bulk-delete-bar');
    const toggleBtn = $('btn-toggle-bulk-delete');
    const confirmBtn = $('btn-bulk-del-confirm');
    if (bar) bar.classList.toggle('hidden', !bulkDeleteMode);
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', bulkDeleteMode);
      toggleBtn.textContent = bulkDeleteMode ? '✕ 일괄 삭제 종료' : '🗑️ 과목 일괄 삭제';
    }
    if (confirmBtn) {
      const n = bulkDeleteSelectedIds.size;
      confirmBtn.disabled = n === 0;
      confirmBtn.textContent = `선택한 ${n}개 과목 한꺼번에 삭제`;
    }
  }

  function setBulkDeleteMode(enabled) {
    bulkDeleteMode = Boolean(enabled);
    if (!bulkDeleteMode) {
      bulkDeleteSelectedIds = new Set();
    }
    renderSubjectManagerList();
  }

  function requestBulkDeleteSubjects() {
    const ids = Array.from(bulkDeleteSelectedIds).filter((id) => state.subjects.some((s) => s.id === id));
    if (ids.length === 0) {
      showToast('삭제할 과목을 1개 이상 선택해 주세요.', 'info');
      return;
    }
    const targetNames = state.subjects
      .filter((s) => ids.includes(s.id))
      .map((s) => s.name);
    const previewNames =
      targetNames.length <= 4
        ? targetNames.join(', ')
        : `${targetNames.slice(0, 4).join(', ')} 외 ${targetNames.length - 4}개`;
    const noteCount = state.notes.filter((n) => ids.includes(n.subject)).length;
    const noteWarn =
      noteCount > 0
        ? `연결된 학습 노트 ${noteCount}개와 첨부 파일·요약·퀴즈 기록도 함께 삭제됩니다.`
        : '선택한 과목들을 내 목록에서 일괄 제거합니다.';

    openConfirmModal(
      `과목 ${ids.length}개 일괄 삭제 확인`,
      `[${previewNames}] 총 ${ids.length}개 과목을 한꺼번에 삭제할까요? ${noteWarn}`,
      async () => {
        for (const sid of ids) {
          await Storage.deleteNotesBySubject(sid);
        }
        const idSet = new Set(ids);
        state.notes = state.notes.filter((n) => !idSet.has(n.subject));
        state.subjects = state.subjects.filter((s) => !idSet.has(s.id));
        Storage.saveSubjects(state.subjects);

        if (state.editingSubjectId && idSet.has(state.editingSubjectId)) {
          state.editingSubjectId = null;
        }
        if (state.activeSubjectId && idSet.has(state.activeSubjectId)) {
          const nextSubj = state.subjects[0] || null;
          state.activeSubjectId = nextSubj ? nextSubj.id : null;
          state.activeNoteId = null;
          persistLastState();
        }

        bulkDeleteMode = false;
        bulkDeleteSelectedIds = new Set();
        renderSubjectTabs();
        renderSidebar();
        renderWorkspace();
        resetSubjectForm();
        if (global.StudyApp && global.StudyApp.IAEA) {
          global.StudyApp.IAEA.onSubjectChanged();
        }
        showToast(`${ids.length}개 과목이 한꺼번에 삭제되었습니다.`, 'success');
      }
    );
  }

  function resetSubjectForm() {
    const gen = isGeneralTrack();
    state.editingSubjectId = null;
    $('input-subject-name').value = '';
    $('select-subject-level').value = gen ? '공통' : 'HL';
    $('select-subject-category').value = 'auto';
    state.selectedSubjectBg = '#059669';
    renderSubjectPresetChips('', false);
    $('subject-form-heading').textContent = gen ? '+ 새 일반과정 과목 추가' : '+ 새 IB 과목 추가';
    $('btn-submit-subject').textContent = '과목 추가';
    $('btn-cancel-edit-subject').classList.add('hidden');
    renderColorSwatches();
    renderSubjectManagerList();
  }

  function startEditSubject(subjectId) {
    const subj = state.subjects.find((s) => s.id === subjectId);
    if (!subj) return;
    const gen = isGeneralTrack();
    state.editingSubjectId = subj.id;
    $('input-subject-name').value = subj.name;
    $('select-subject-level').value = subj.level || (gen ? '공통' : 'HL');
    const catSelect = $('select-subject-category');
    let mappedCat = subj.category || 'auto';
    if (gen && !Array.from(catSelect.options).some((o) => o.value === mappedCat)) {
      if (mappedCat === 'humanities') mappedCat = 'social';
      else if (mappedCat === 'language') mappedCat = /영어|english/i.test(subj.name) ? 'english' : 'korean';
      else mappedCat = 'auto';
    }
    catSelect.value = mappedCat;
    state.selectedSubjectBg = getSubjectBgHex(subj);
    $('subject-form-heading').textContent = `과목 수정: ${formatSubjectDisplay(subj)}`;
    $('btn-submit-subject').textContent = '수정 저장';
    $('btn-cancel-edit-subject').classList.remove('hidden');
    renderSubjectPresetChips(subj.name, false);
    renderColorSwatches();
    renderSubjectManagerList();
    $('input-subject-name').focus();
  }

  function openSubjectManagerModal() {
    resetSubjectForm();
    openModal('subject-modal');
  }

  function handleSubjectFormSubmit(e) {
    e.preventDefault();
    const name = $('input-subject-name').value.trim();
    const level = $('select-subject-level').value;
    const category = $('select-subject-category').value;
    const bgColor = state.selectedSubjectBg || '#059669';

    if (!name) {
      showToast('과목명을 입력해 주세요.', 'error');
      return;
    }

    if (state.editingSubjectId) {
      const target = state.subjects.find((s) => s.id === state.editingSubjectId);
      if (target) {
        target.name = name;
        target.level = level;
        target.category = category;
        target.bgColor = bgColor;
        Storage.saveSubjects(state.subjects);
        renderSubjectTabs();
        renderSidebar();
        renderWorkspace();
        resetSubjectForm();
        showToast(`"${formatSubjectDisplay(target)}" 과목이 수정되었습니다.`, 'success');
      }
      return;
    }

    const newSubject = {
      id: generateId('ib-subj'),
      name,
      level,
      category,
      color: 'emerald',
      bgColor,
      createdAt: Date.now(),
    };

    state.subjects.push(newSubject);
    Storage.saveSubjects(state.subjects);

    // Switch to the newly added subject
    selectSubject(newSubject.id);
    resetSubjectForm();
    showToast(`"${formatSubjectDisplay(newSubject)}" IB 과목이 추가되었습니다.`, 'success');
  }

  function requestDeleteSubject(subjectId) {
    const subj = state.subjects.find((s) => s.id === subjectId);
    if (!subj) return;
    const noteCount = state.notes.filter((n) => n.subject === subjectId).length;
    const noteWarn =
      noteCount > 0
        ? `이 과목에 저장된 학습 노트 ${noteCount}개와 첨부 파일·요약·퀴즈 기록이 모두 함께 삭제됩니다.`
        : '이 과목을 목록에서 삭제합니다.';

    openConfirmModal(
      'IB 과목 삭제 확인',
      `"${formatSubjectDisplay(subj)}" 과목을 정말 삭제할까요? ${noteWarn}`,
      async () => {
        await Storage.deleteNotesBySubject(subjectId);
        state.notes = state.notes.filter((n) => n.subject !== subjectId);
        state.subjects = state.subjects.filter((s) => s.id !== subjectId);
        Storage.saveSubjects(state.subjects);

        if (state.editingSubjectId === subjectId) {
          state.editingSubjectId = null;
        }

        if (state.activeSubjectId === subjectId) {
          const nextSubj = state.subjects[0] || null;
          state.activeSubjectId = nextSubj ? nextSubj.id : null;
          const nextNotes = nextSubj ? getSubjectNotes(nextSubj.id) : [];
          state.activeNoteId = nextNotes[0]?.id || null;
          persistLastState();
        }

        renderSubjectTabs();
        renderSidebar();
        renderWorkspace();
        resetSubjectForm();
        showToast(`"${formatSubjectDisplay(subj)}" 과목이 삭제되었습니다.`);
      }
    );
  }

  // =========================================================================
  // File Upload: Automatic Image Optimization (Max 1600px, JPEG 0.8) & Large PDF
  // =========================================================================
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Automatically compresses all uploaded images to max width 1600px, JPEG quality 0.8
   * while preserving crisp legibility for textbook text & math formulas.
   */
  function optimizeImageFile(file, maxWidth, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        let { width, height } = img;
        if (width > maxWidth) {
          const ratio = maxWidth / width;
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        // Fill white background so transparent PNG screenshots don't turn black in JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const commaIdx = dataUrl.indexOf(',');
        const base64Len = commaIdx !== -1 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
        const compressedSize = Math.round((base64Len * 3) / 4);
        resolve({
          dataUrl,
          size: compressedSize,
          type: 'image/jpeg',
          width,
          height,
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('이미지 최적화 중 오류가 발생했습니다.'));
      };
      img.src = objUrl;
    });
  }

  async function handleFilesUpload(fileList) {
    const note = getActiveNote();
    if (!note) {
      showToast('먼저 학습 노트를 생성하거나 선택해 주세요.', 'error');
      return;
    }

    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    let addedCount = 0;
    let totalSavedBytes = 0;
    let totalOrigImgBytes = 0;

    for (const file of files) {
      const isImage = file.type.startsWith('image/');
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

      if (!isImage && !isPdf) {
        showToast(`지원하지 않는 파일 형식입니다: ${file.name} (이미지·PDF만 가능)`, 'error');
        continue;
      }

      if (isPdf && file.size > 200 * 1024 * 1024) {
        showToast(`브라우저 안정성을 위해 단일 PDF는 200MB 이하를 권장합니다: ${file.name}`, 'error');
        continue;
      }

      try {
        note.attachments = note.attachments || [];

        if (isImage) {
          const optimized = await optimizeImageFile(file, 1600, 0.8);
          let finalDataUrl = optimized.dataUrl;
          let finalSize = optimized.size;
          let finalType = optimized.type;

          // If original image was already tiny and smaller than JPEG, keep original
          if (file.size < optimized.size && file.size < 150 * 1024) {
            finalDataUrl = await readFileAsDataUrl(file);
            finalSize = file.size;
            finalType = file.type;
          } else {
            totalOrigImgBytes += file.size;
            totalSavedBytes += Math.max(0, file.size - finalSize);
          }

          note.attachments.push({
            id: generateId('file'),
            name: file.name || `붙여넣은_이미지_${new Date().toLocaleTimeString()}.jpg`,
            type: finalType,
            size: finalSize,
            originalSize: file.size,
            dataUrl: finalDataUrl,
            addedAt: Date.now(),
          });
          addedCount++;
        } else {
          // PDF: Store large PDFs (>15MB) as native Blob in IndexedDB to avoid base64 memory bloat
          const useBlobStorage = file.size > 15 * 1024 * 1024;
          const attachment = {
            id: generateId('file'),
            name: file.name || 'study-material.pdf',
            type: 'application/pdf',
            size: file.size,
            addedAt: Date.now(),
          };
          if (useBlobStorage) {
            attachment.blob = file;
          } else {
            attachment.dataUrl = await readFileAsDataUrl(file);
          }
          note.attachments.push(attachment);
          addedCount++;
        }
      } catch (err) {
        console.error(err);
        showToast(`파일 업로드 실패: ${file.name}`, 'error');
      }
    }

    if (addedCount > 0) {
      renderAttachments(note);
      updateContextPill();
      await persistNote(note, true);
      if (totalOrigImgBytes > 0 && totalSavedBytes > 0) {
        const pct = Math.round((totalSavedBytes / totalOrigImgBytes) * 100);
        showToast(
          `${addedCount}개 첨부 완료 · 이미지 자동 최적화 (${formatBytes(totalSavedBytes)} 절감, -${pct}%)`,
          'success'
        );
      } else {
        showToast(`${addedCount}개 학습 자료가 첨부되었습니다.`, 'success');
      }
    }
  }

  function openAttachmentPreview(fileId) {
    const note = getActiveNote();
    if (!note) return;
    const file = (note.attachments || []).find((f) => f.id === fileId);
    if (!file) return;

    if (state.activePreviewBlobUrl) {
      URL.revokeObjectURL(state.activePreviewBlobUrl);
      state.activePreviewBlobUrl = null;
    }

    $('preview-modal-title').textContent = file.name;
    const body = $('preview-modal-body');
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    if (isPdf) {
      try {
        let blob;
        if (file.blob instanceof Blob) {
          blob = file.blob;
        } else if (file.dataUrl) {
          const comma = file.dataUrl.indexOf(',');
          const bin = atob(file.dataUrl.slice(comma + 1));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          blob = new Blob([bytes], { type: 'application/pdf' });
        }
        if (blob) {
          const blobUrl = URL.createObjectURL(blob);
          state.activePreviewBlobUrl = blobUrl;
          body.innerHTML = `<iframe src="${blobUrl}" title="${Markdown.escapeHtml(file.name)}"></iframe>`;
        } else {
          body.innerHTML = `<p style="color: var(--text-muted);">PDF 미리보기를 불러올 수 없습니다.</p>`;
        }
      } catch (_) {
        body.innerHTML = `<iframe src="${file.dataUrl || ''}" title="${Markdown.escapeHtml(file.name)}"></iframe>`;
      }
    } else {
      body.innerHTML = `<img src="${file.dataUrl}" alt="${Markdown.escapeHtml(file.name)}" />`;
    }

    openModal('preview-modal');
  }

  // =========================================================================
  // AI Actions
  // =========================================================================
  function ensureApiKeyOrPrompt() {
    const key = Storage.getApiKey();
    if (!key) {
      showToast('먼저 통합 설정에서 Google Gemini API Key를 입력해 주세요.', 'error');
      openSettingsModal('api');
      return null;
    }
    return key;
  }

  function updateLoadingStatusText(text) {
    state.loading.statusText = text;
    const el = $('ai-loading-status');
    if (el) el.textContent = text;
  }

  async function handleGenerateWeaknessSummary() {
    const subject = getActiveSubject();
    if (!subject || state.loading.weakness) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const sorted = getSortedWeaknesses(subject.id);
    if (sorted.length === 0) {
      showToast('누적된 오답이 없습니다. 먼저 퀴즈를 풀고 채점해 주세요.', 'error');
      return;
    }

    const model = Storage.getModel();
    state.loading.weakness = true;
    state.loading.statusText = '';
    state.aiError.weakness = '';
    renderAiPanel();

    try {
      const text = await Gemini.generateWeaknessSummary(
        subject,
        sorted,
        state.weaknessSort,
        apiKey,
        model,
        updateLoadingStatusText
      );
      Storage.saveWeaknessSummary(subject.id, {
        content: text,
        sortLabel: state.weaknessSort === 'importance' ? '시험 중요도 순 맞춤 요약' : '실수 많은 순 맞춤 요약',
        updatedAt: Date.now(),
        model,
      });
      showToast('취약 개념 맞춤 요약이 생성되었습니다.', 'success');
    } catch (err) {
      console.error(err);
      state.aiError.weakness = err.message || '약점 요약 생성 중 오류가 발생했습니다.';
      showToast(state.aiError.weakness, 'error');
    } finally {
      state.loading.weakness = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleGenerateWeaknessQuiz() {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || state.loading.weakness) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const sorted = getSortedWeaknesses(subject.id);
    if (sorted.length === 0) {
      showToast('누적된 오답이 없습니다. 먼저 퀴즈를 풀고 채점해 주세요.', 'error');
      return;
    }

    const model = Storage.getModel();
    state.loading.weakness = true;
    state.loading.statusText = '';
    state.aiError.weakness = '';
    renderAiPanel();

    try {
      const questions = await Gemini.generateWeaknessQuiz(
        subject,
        sorted,
        state.weaknessSort,
        apiKey,
        model,
        updateLoadingStatusText
      );
      note.quiz = {
        generatedAt: Date.now(),
        model: `오답 클리닉 변형 퀴즈 · ${model}`,
        questions,
        userAnswers: {},
        graded: false,
        overrides: {},
      };
      await persistNote(note, true);
      state.activeAiTab = 'quiz';
      showToast('약점 공략 변형 재도전 퀴즈 5문제가 생성되었습니다!', 'success');
    } catch (err) {
      console.error(err);
      state.aiError.weakness = err.message || '변형 퀴즈 생성 중 오류가 발생했습니다.';
      showToast(state.aiError.weakness, 'error');
    } finally {
      state.loading.weakness = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleGenerateEE(kind) {
    const meta = EE_PANEL_META[kind];
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!meta || !note || !subject || state.loading[kind]) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const model = Storage.getModel();
    state.loading[kind] = true;
    state.loading.statusText = '';
    state.aiError[kind] = '';
    renderAiPanel();

    try {
      let resultText = '';
      if (kind === 'ee-rq') {
        resultText = await Gemini.generateEERqOutline(note, subject, apiKey, model, updateLoadingStatusText);
      } else if (kind === 'ee-rubric') {
        resultText = await Gemini.generateEERubricFeedback(note, subject, apiKey, model, updateLoadingStatusText);
      } else if (kind === 'ee-rrs') {
        resultText = await Gemini.generateEERrsDraft(note, subject, apiKey, model, updateLoadingStatusText);
      }

      note[meta.field] = {
        content: resultText,
        updatedAt: Date.now(),
        model: `IB EE · ${model}`,
      };
      await persistNote(note, true);
      showToast(`${meta.title} 결과가 생성되었습니다.`, 'success');
    } catch (err) {
      console.error(err);
      state.aiError[kind] = err.message || 'EE AI 생성 중 오류가 발생했습니다.';
      showToast(state.aiError[kind], 'error');
    } finally {
      state.loading[kind] = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleRunStrategyAction(actionId) {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || state.loading.summary) return;

    const noteType = ensureNoteType(note);
    const gen = isGeneralTrack();
    const genCtx = gen && global.StudyApp.GenStrategy ? global.StudyApp.GenStrategy.getSelectionContext() : null;
    const matrix = gen
      ? Gemini.getGeneralStrategyMatrix(subject, genCtx)
      : Gemini.getStrategyMatrix(subject, noteType);
    const actionItem = (matrix.actions || []).find((a) => a.id === actionId);
    if (!actionItem) return;

    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const model = Storage.getModel();
    state.activeAiTab = 'summary';
    state.loading.summary = true;
    state.loading.statusText = `[${actionItem.label}] 분석을 준비 중입니다...`;
    state.aiError.summary = '';
    renderAiPanel();

    try {
      const resultText = await Gemini.runStrategyAction(
        note,
        subject,
        noteType,
        actionItem,
        apiKey,
        model,
        updateLoadingStatusText,
        genCtx
      );
      note.summary = {
        content: resultText,
        updatedAt: Date.now(),
        model: `${actionItem.label} · ${model}`,
      };
      await persistNote(note, true);
      showToast(`[${actionItem.label}] 분석이 완료되었습니다.`, 'success');
    } catch (err) {
      console.error(err);
      state.aiError.summary = err.message || '전략 분석 생성 중 오류가 발생했습니다.';
      showToast(state.aiError.summary, 'error');
    } finally {
      state.loading.summary = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleGenerateSummary() {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || state.loading.summary) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const model = Storage.getModel();
    state.loading.summary = true;
    state.loading.statusText = '';
    state.aiError.summary = '';
    renderAiPanel();

    try {
      const summaryText = await Gemini.generateSummary(note, subject, apiKey, model, updateLoadingStatusText);
      note.summary = {
        content: summaryText,
        updatedAt: Date.now(),
        model: `${formatSubjectDisplay(subject)} · ${model}`,
      };
      await persistNote(note, true);
      showToast('IB 맞춤 핵심 요약이 생성되었습니다.', 'success');
    } catch (err) {
      console.error(err);
      state.aiError.summary = err.message || '요약 생성 중 오류가 발생했습니다.';
      showToast(state.aiError.summary, 'error');
    } finally {
      state.loading.summary = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleGenerateQuiz() {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || state.loading.quiz) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const model = Storage.getModel();
    state.loading.quiz = true;
    state.loading.statusText = '';
    state.aiError.quiz = '';
    renderAiPanel();

    try {
      const questions = await Gemini.generateQuiz(note, subject, apiKey, model, state.quizMode, updateLoadingStatusText);
      note.quiz = {
        generatedAt: Date.now(),
        model: `${formatSubjectDisplay(subject)} · ${model}`,
        questions,
        userAnswers: {},
        graded: false,
        overrides: {},
      };
      await persistNote(note, true);
      showToast(`IB 실전 퀴즈 ${questions.length}문제가 생성되었습니다.`, 'success');
    } catch (err) {
      console.error(err);
      state.aiError.quiz = err.message || '퀴즈 생성 중 오류가 발생했습니다.';
      showToast(state.aiError.quiz, 'error');
    } finally {
      state.loading.quiz = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  async function handleSendChat(presetQuestion) {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || state.loading.chat) return;

    const inputEl = $('chat-input');
    const question = (presetQuestion !== undefined ? presetQuestion : inputEl?.value || '').trim();
    if (!question) return;

    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const model = Storage.getModel();
    note.chatHistory = note.chatHistory || [];

    const historyBefore = note.chatHistory.slice();
    note.chatHistory.push({
      id: generateId('msg'),
      role: 'user',
      text: question,
      timestamp: Date.now(),
    });

    if (inputEl) {
      inputEl.value = '';
      autoResizeChatInput(inputEl);
    }
    state.loading.chat = true;
    state.loading.statusText = '';
    renderAiPanel();

    try {
      const reply = await Gemini.askTutor(note, subject, historyBefore, question, apiKey, model, updateLoadingStatusText);
      note.chatHistory.push({
        id: generateId('msg'),
        role: 'model',
        text: reply,
        timestamp: Date.now(),
      });
      await persistNote(note, true);
    } catch (err) {
      console.error(err);
      note.chatHistory.push({
        id: generateId('msg'),
        role: 'model',
        text: `⚠️ **오류가 발생했습니다**: ${err.message || '답변을 생성하지 못했습니다.'}`,
        timestamp: Date.now(),
      });
      await persistNote(note, true);
      showToast(err.message || '질문 응답 생성에 실패했습니다.', 'error');
    } finally {
      state.loading.chat = false;
      state.loading.statusText = '';
      renderAiPanel();
    }
  }

  // =========================================================================
  // Note CRUD & Subject Switching
  // =========================================================================
  async function createNewNote() {
    const activeSubject = getActiveSubject();
    if (!activeSubject) {
      openSubjectManagerModal();
      return;
    }

    const subjectCount = state.notes.filter((n) => n.subject === activeSubject.id).length + 1;
    const now = Date.now();
    const newNote = {
      id: generateId('note'),
      subject: activeSubject.id,
      title: `${formatSubjectDisplay(activeSubject)} Study Note ${subjectCount}`,
      unitTag: '',
      noteType: 'concept',
      noteTypeManual: false,
      content: '',
      attachments: [],
      summary: null,
      quiz: null,
      chatHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    state.notes.unshift(newNote);
    state.activeNoteId = newNote.id;
    state.editorMode = 'edit';
    state.searchQuery = '';
    $('note-search-input').value = '';

    await Storage.saveNote(newNote);
    persistLastState();
    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    closeMobileSidebar();
    setMobilePane('material');

    showToast('새 학습 노트가 추가되었습니다.', 'success');
  }

  function moveSubjectOrder(subjectId, delta) {
    const idx = state.subjects.findIndex((s) => s.id === subjectId);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= state.subjects.length) return;

    const [moved] = state.subjects.splice(idx, 1);
    state.subjects.splice(targetIdx, 0, moved);
    Storage.saveSubjects(state.subjects);
    renderSubjectTabs();
    if ($('subject-modal').classList.contains('open')) {
      renderSubjectManagerList();
    }
  }

  function reorderSubjectByDrag(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const fromIdx = state.subjects.findIndex((s) => s.id === sourceId);
    const toIdx = state.subjects.findIndex((s) => s.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = state.subjects.splice(fromIdx, 1);
    state.subjects.splice(toIdx, 0, moved);
    Storage.saveSubjects(state.subjects);
    renderSubjectTabs();
    showToast(`"${formatSubjectDisplay(moved)}" 과목 순서가 변경되었습니다.`);
  }

  function selectSubject(subjectId) {
    const exists = state.subjects.some((s) => s.id === subjectId);
    if (!exists) return;

    // Flush elapsed study seconds to the previous subject before switching
    if (timerState.running) {
      flushStudyTimerDelta();
    }

    state.activeSubjectId = subjectId;
    state.searchQuery = '';
    $('note-search-input').value = '';

    const subjectNotes = getSubjectNotes(subjectId);
    state.activeNoteId = subjectNotes.length > 0 ? subjectNotes[0].id : null;
    state.editorMode = 'preview';

    persistLastState();
    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.onSubjectChanged();
    }
    resetMobileTransientUI(true);
  }

  function selectNote(noteId) {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;
    state.activeNoteId = note.id;
    state.editorMode = 'preview';
    persistLastState();
    renderSidebar();
    renderWorkspace();
    resetMobileTransientUI(true);
  }

  function requestDeleteActiveNote() {
    const note = getActiveNote();
    if (!note) return;
    openConfirmModal(
      '노트 삭제',
      `"${note.title || '제목 없는 노트'}"와 첨부 파일, 요약·퀴즈·채팅 기록이 모두 삭제됩니다. 계속할까요?`,
      async () => {
        await Storage.deleteNote(note.id);
        state.notes = state.notes.filter((n) => n.id !== note.id);
        const remaining = getSubjectNotes(state.activeSubjectId);
        state.activeNoteId = remaining.length > 0 ? remaining[0].id : null;
        persistLastState();
        renderSubjectTabs();
        renderSidebar();
        renderWorkspace();
        showToast('노트가 삭제되었습니다.');
      }
    );
  }

  // =========================================================================
  // Modals & Mobile Navigation
  // =========================================================================
  function restoreViewportAfterModal(resetScrollTop) {
    // 1. Dismiss any mobile virtual keyboard cleanly
    const activeEl = document.activeElement;
    if (
      activeEl &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
    ) {
      try {
        activeEl.blur();
      } catch (_) {}
    }

    // 2. Remove any scroll-lock classes or inline overflow/height overrides
    const anyModalOpen = Boolean(document.querySelector('.modal-backdrop.open'));
    if (!anyModalOpen) {
      document.documentElement.classList.remove('modal-open', 'no-scroll');
      document.body.classList.remove('modal-open', 'no-scroll');
      document.documentElement.style.overflow = '';
      document.documentElement.style.overflowY = '';
      document.documentElement.style.height = '';
      document.body.style.overflow = '';
      document.body.style.overflowY = '';
      document.body.style.position = '';
      document.body.style.height = '';
      document.body.style.top = '';
      document.body.style.width = '';
    }

    const syncVhNow = () => {
      const vhPx = (window.visualViewport ? window.visualViewport.height : window.innerHeight) * 0.01;
      if (vhPx > 0) {
        document.documentElement.style.setProperty('--vh', `${vhPx}px`);
      }
      if (window.innerWidth <= 1150) {
        if (resetScrollTop) {
          try {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          } catch (_) {
            window.scrollTo(0, 0);
          }
        }
      } else {
        window.dispatchEvent(new Event('resize'));
      }
    };

    requestAnimationFrame(() => {
      syncVhNow();
      setTimeout(syncVhNow, 120);
    });
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('open');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.remove('open');
    if (id === 'settings-modal') {
      applyFixedAppThemeColor(Storage.getUiThemeColor());
    }
    if (id === 'preview-modal' && state.activePreviewBlobUrl) {
      URL.revokeObjectURL(state.activePreviewBlobUrl);
      state.activePreviewBlobUrl = null;
      $('preview-modal-body').innerHTML = '';
    }
    restoreViewportAfterModal(id === 'assignment-modal');
  }

  function openConfirmModal(title, message, onConfirm) {
    $('confirm-modal-title').textContent = title;
    $('confirm-modal-message').textContent = message;
    state.confirmCallback = onConfirm;
    openModal('confirm-modal');
  }

  // =========================================================================
  // Settings: Dynamic Model Discovery, Storage Monitor & Scoped Backup
  // =========================================================================
  function populateModelDropdown(modelsList, selectedModel, recommendedId) {
    const selectEl = $('select-model');
    const customInput = $('input-custom-model');
    const list = Array.isArray(modelsList) && modelsList.length > 0 ? modelsList : FALLBACK_MODELS;

    const optionsHtml = list
      .map((m) => {
        const recTag = recommendedId && m.id === recommendedId ? ' ★ 추천' : '';
        const label =
          m.displayName && m.displayName !== m.id
            ? `${m.id} (${m.displayName})${recTag}`
            : `${m.id}${recTag}`;
        return `<option value="${Markdown.escapeHtml(m.id)}">${Markdown.escapeHtml(label)}</option>`;
      })
      .join('');

    selectEl.innerHTML = `${optionsHtml}<option value="custom">직접 모델명 입력...</option>`;

    const current = (selectedModel || Storage.getModel()).trim();
    if (list.some((m) => m.id === current)) {
      selectEl.value = current;
      customInput.classList.add('hidden');
      customInput.value = '';
    } else if (current) {
      selectEl.value = 'custom';
      customInput.classList.remove('hidden');
      customInput.value = current;
    } else {
      selectEl.value = list[0].id;
      customInput.classList.add('hidden');
    }
  }

  async function refreshAvailableModels(apiKey, options) {
    const opts = options || {};
    const key = (apiKey !== undefined ? apiKey : $('input-api-key').value).trim();
    const statusEl = $('model-fetch-status');

    if (!key) {
      populateModelDropdown(FALLBACK_MODELS, Storage.getModel());
      if (statusEl) {
        statusEl.textContent = 'API 키를 입력하면 사용 가능한 모델 목록을 자동으로 불러옵니다.';
      }
      return null;
    }

    if (statusEl) {
      statusEl.textContent = '내 API 키로 사용 가능한 Gemini 모델 목록을 불러오는 중...';
    }

    try {
      const { models, recommendedDefault } = await Gemini.fetchAvailableModels(key);
      Storage.setCachedModels(models);

      const savedModel = Storage.getModel();
      const isSavedValid = models.some((m) => m.id === savedModel);
      const nextModel = isSavedValid && !opts.forceRecommended ? savedModel : recommendedDefault;

      populateModelDropdown(models, nextModel, recommendedDefault);

      if (!isSavedValid || opts.autoSaveDefault) {
        Storage.setModel(nextModel);
      }

      if (statusEl) {
        statusEl.textContent = `사용 가능한 Gemini 모델 ${models.length}개 불러옴 · 기본 모델: ${nextModel}`;
      }
      return { models, recommendedDefault, selectedModel: nextModel };
    } catch (err) {
      const cached = Storage.getCachedModels();
      populateModelDropdown(cached || FALLBACK_MODELS, Storage.getModel());
      if (statusEl) {
        statusEl.textContent = `모델 목록 자동 조회 실패: ${err.message || 'API 키를 확인해 주세요.'}`;
      }
      return null;
    }
  }

  async function renderStorageMonitor() {
    const est = await Storage.estimateStorage();
    const fillEl = $('storage-progress-fill');
    const pctEl = $('storage-usage-percent');
    const usedEl = $('storage-used-text');
    const remainEl = $('storage-remain-text');
    const detailEl = $('storage-app-detail');

    let totalAttachments = 0;
    let totalAttachBytes = 0;
    for (const n of state.notes) {
      const atts = n.attachments || [];
      totalAttachments += atts.length;
      for (const a of atts) totalAttachBytes += a.size || 0;
    }

    if (est.supported && est.quota > 0) {
      const pctDisplay = est.percent < 0.1 && est.usage > 0 ? '< 0.1%' : `${est.percent.toFixed(1)}%`;
      pctEl.textContent = pctDisplay;
      fillEl.style.width = `${Math.max(est.usage > 0 ? 1.5 : 0, est.percent)}%`;
      fillEl.classList.remove('warn', 'danger');
      if (est.percent >= 85) fillEl.classList.add('danger');
      else if (est.percent >= 65) fillEl.classList.add('warn');

      usedEl.textContent = `사용 중: ${formatBytes(est.usage)}`;
      remainEl.textContent = `여유 공간: ${formatBytes(est.remaining)} (총 ${formatBytes(est.quota)})`;
    } else {
      pctEl.textContent = '지원 안 됨';
      fillEl.style.width = '0%';
      usedEl.textContent = `앱 첨부 용량: ${formatBytes(totalAttachBytes)}`;
      remainEl.textContent = '브라우저 용량 추정 API 미지원';
    }

    detailEl.textContent = `현재 저장됨: IB 과목 ${state.subjects.length}개 · 학습 노트 ${state.notes.length}개 · 첨부 파일 ${totalAttachments}개 (${formatBytes(totalAttachBytes)})`;

    // Populate backup scope selector
    const scopeSelect = $('select-backup-scope');
    const prevScope = scopeSelect.value || 'all';
    const subjectOpts = state.subjects
      .map((subj) => {
        const sNotes = state.notes.filter((n) => n.subject === subj.id);
        let sBytes = 0;
        for (const n of sNotes) {
          for (const a of n.attachments || []) sBytes += a.size || 0;
        }
        return `<option value="${Markdown.escapeHtml(subj.id)}">${Markdown.escapeHtml(formatSubjectDisplay(subj))} (노트 ${sNotes.length}개 · ${formatBytes(sBytes)})</option>`;
      })
      .join('');

    scopeSelect.innerHTML = `<option value="all">전체 학습 데이터 (모든 IB 과목 · 노트 ${state.notes.length}개)</option>${subjectOpts}`;
    if (prevScope === 'all' || state.subjects.some((s) => s.id === prevScope)) {
      scopeSelect.value = prevScope;
    }
  }

  function switchSettingsTab(tabName) {
    state.activeSettingsTab = tabName || 'theme';
    document.querySelectorAll('#settings-tabs [data-settings-tab]').forEach((btn) => {
      const active = btn.dataset.settingsTab === state.activeSettingsTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('#settings-modal [data-settings-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.settingsPanel !== state.activeSettingsTab);
    });
    if (state.activeSettingsTab === 'data') {
      renderStorageMonitor();
      const dangerZone = $('settings-account-danger-zone');
      if (dangerZone) {
        const curUser = Storage.getCurrentUser();
        dangerZone.classList.toggle('hidden', !curUser || Boolean(curUser.isGuest));
      }
    } else if (state.activeSettingsTab === 'notifications') {
      if (global.StudyApp && global.StudyApp.AutoReview && typeof global.StudyApp.AutoReview.renderNotificationBlockCard === 'function') {
        global.StudyApp.AutoReview.renderNotificationBlockCard($('settings-notifications-container'), { showGuide: true });
      }
    }
  }

  function renderAppThemePresets() {
    const container = $('app-theme-presets');
    if (!container) return;
    const current = (state.pendingAppThemeColor || Storage.getUiThemeColor()).toLowerCase();
    const picker = $('input-app-theme-color');
    const hexLabel = $('app-theme-color-hex');
    if (picker) picker.value = current;
    if (hexLabel) hexLabel.textContent = current.toUpperCase();

    container.innerHTML = APP_THEME_PRESETS.map(
      (p) => `
        <button
          type="button"
          class="theme-preset-card ${current === p.hex.toLowerCase() ? 'active' : ''}"
          data-app-theme-hex="${p.hex}"
        >
          <span class="theme-preset-dot" style="background: ${p.hex};"></span>
          <span>${Markdown.escapeHtml(p.label)}</span>
        </button>
      `
    ).join('');
  }

  function openSettingsModal(initialTab) {
    const savedKey = Storage.getApiKey();
    $('input-api-key').value = savedKey;
    $('input-api-key').type = 'password';
    $('btn-toggle-key-visibility').textContent = '보기';

    const fbInput = $('input-firebase-url');
    if (fbInput) fbInput.value = Storage.getFirebaseUrl();
    const nickInput = $('input-chat-nickname');
    if (nickInput) nickInput.value = Storage.getChatNickname();

    state.pendingAppThemeColor = Storage.getUiThemeColor();
    renderAppThemePresets();

    const cached = Storage.getCachedModels();
    populateModelDropdown(cached || FALLBACK_MODELS, Storage.getModel());
    $('api-test-alert').classList.add('hidden');

    switchSettingsTab(initialTab || 'theme');
    renderStorageMonitor();
    openModal('settings-modal');

    if (savedKey) {
      refreshAvailableModels(savedKey, { autoSaveDefault: false });
    } else {
      $('model-fetch-status').textContent = 'API 키를 입력하면 사용 가능한 모델 목록을 자동으로 불러옵니다.';
    }
  }

  function getSelectedModalModel() {
    const val = $('select-model').value;
    if (val === 'custom') {
      return $('input-custom-model').value.trim() || 'gemini-3.5-flash-lite';
    }
    return val;
  }

  function openMobileSidebar() {
    $('sidebar').classList.add('open');
    $('sidebar-backdrop').classList.add('open');
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.remove('open');
  }

  function resetMobileTransientUI(shouldScrollTop) {
    closeMobileSidebar();
    toggleSubjectSwitcher(false);
    closeQuotaPopover();
    closeTimerPopover();
    if (global.StudyApp && global.StudyApp.Translator) {
      global.StudyApp.Translator.hidePopover(false);
    }
    if (shouldScrollTop !== false && window.innerWidth <= 1150) {
      try {
        window.scrollTo({ top: 0, behavior: 'instant' });
      } catch (_) {
        window.scrollTo(0, 0);
      }
    }
  }

  function setMobilePane(pane) {
    state.mobilePane = pane;
    $('workspace').setAttribute('data-mobile-pane', pane);
    document.querySelectorAll('.pane-switch-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mobileTarget === pane);
    });
    resetMobileTransientUI(true);
  }

  // =========================================================================
  // Event Listeners Binding
  // =========================================================================
  // =========================================================================
  // PWA Install Prompt (`beforeinstallprompt`) Controller
  // =========================================================================
  function isRunningStandalonePwa() {
    return (
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
      global.navigator.standalone === true
    );
  }

  function updatePwaInstallUI() {
    const headerBtn = $('btn-install-pwa-header');
    const modalBtn = $('btn-install-pwa');
    const statusEl = $('pwa-install-status');

    if (isRunningStandalonePwa()) {
      if (headerBtn) headerBtn.classList.add('hidden');
      if (modalBtn) modalBtn.classList.add('hidden');
      if (statusEl) statusEl.textContent = '이미 기기에 독립 앱(PWA)으로 설치되어 실행 중입니다.';
      return;
    }

    if (deferredInstallPrompt) {
      if (headerBtn) headerBtn.classList.remove('hidden');
      if (modalBtn) modalBtn.classList.remove('hidden');
      if (statusEl) {
        statusEl.textContent = '지금 바로 기기에 독립 앱으로 설치할 수 있습니다. (오프라인 노트 열람 지원)';
      }
      return;
    }

    if (headerBtn) headerBtn.classList.add('hidden');
    if (modalBtn) modalBtn.classList.add('hidden');

    if (statusEl) {
      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !global.MSStream;
      statusEl.textContent = isIos
        ? 'iOS Safari: 하단 [공유] 버튼 → [홈 화면에 추가]를 선택해 앱으로 설치하세요.'
        : '브라우저 주소창 우측 설치 아이콘 또는 메뉴에서 앱 설치를 지원할 때 [기기에 앱으로 설치] 버튼이 활성화됩니다.';
    }
  }

  async function triggerPwaInstall() {
    if (!deferredInstallPrompt) {
      showToast('현재 브라우저에서 설치 프롬프트를 준비 중이거나 이미 설치되었습니다.');
      return;
    }
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') {
        showToast('study mate 앱 설치를 시작합니다!', 'success');
      }
    } catch (err) {
      console.warn('[PWA] Install prompt error:', err);
    } finally {
      deferredInstallPrompt = null;
      updatePwaInstallUI();
    }
  }

  // =========================================================================
  // 100-Point Score Converter & Per-Subject Grade Log
  // =========================================================================
  let activeGradeSystem = '5'; // '5' (2022 개정 5등급제) | '9' (수능 9등급제)

  function getGeneralGradeInfo(score100, system) {
    const cuts =
      system === '9'
        ? [
            { grade: 1, min: 92, pct: '상위 4%' },
            { grade: 2, min: 85, pct: '상위 11%' },
            { grade: 3, min: 77, pct: '상위 23%' },
            { grade: 4, min: 68, pct: '상위 40%' },
            { grade: 5, min: 58, pct: '상위 60%' },
            { grade: 6, min: 48, pct: '상위 77%' },
            { grade: 7, min: 38, pct: '상위 89%' },
            { grade: 8, min: 28, pct: '상위 96%' },
            { grade: 9, min: 0, pct: '하위 4%' },
          ]
        : [
            { grade: 1, min: 90, pct: '상위 10%' },
            { grade: 2, min: 78, pct: '상위 34%' },
            { grade: 3, min: 62, pct: '상위 66%' },
            { grade: 4, min: 44, pct: '상위 90%' },
            { grade: 5, min: 0, pct: '하위 10%' },
          ];
    const idx = cuts.findIndex((c) => score100 >= c.min);
    const current = cuts[idx === -1 ? cuts.length - 1 : idx];
    const nextHigher = idx > 0 ? cuts[idx - 1] : null;
    return { current, nextHigher, systemLabel: system === '9' ? '9등급제 (수능)' : '5등급제 (2022 개정)' };
  }

  function renderGeneralGradeSimulator() {
    const box = $('score-general-grade-box');
    if (!box) return;
    if (!isGeneralTrack() || !lastConvertedScore) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const { current, nextHigher, systemLabel } = getGeneralGradeInfo(lastConvertedScore.converted, activeGradeSystem);
    const badgeEl = $('grade-sim-badge');
    const detailEl = $('grade-sim-detail');
    if (badgeEl) badgeEl.textContent = `예상 ${current.grade}등급 (${current.pct} · ${systemLabel})`;
    if (detailEl) {
      if (nextHigher) {
        const neededRaw = Math.ceil((nextHigher.min / 100) * lastConvertedScore.maxScore * 10) / 10;
        const deltaRaw = Math.max(0, Math.round((neededRaw - lastConvertedScore.userScore) * 10) / 10);
        detailEl.innerHTML = `다음 목표인 <strong>${nextHigher.grade}등급 (${nextHigher.min}점 이상)</strong>까지 원점수 <strong>+${deltaRaw}점</strong> (목표 원점수 ${neededRaw} / ${lastConvertedScore.maxScore}점) 필요합니다.`;
      } else {
        detailEl.innerHTML = `축하합니다! 현재 점수는 <strong>최상위 1등급</strong> 안정권입니다. 만점 유지를 목표로 오답 원인 클리닉을 점검해 보세요.`;
      }
    }
    box.querySelectorAll('[data-grade-system]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gradeSystem === activeGradeSystem);
    });
  }

  function getScoreAchievementTier(score100) {
    if (isGeneralTrack()) {
      const { current } = getGeneralGradeInfo(score100, activeGradeSystem);
      const level = current.grade === 1 ? 'ok' : current.grade === 2 ? 'low' : current.grade <= 3 ? 'warn' : 'danger';
      return { level, label: `예상 ${current.grade}등급 (${current.pct})` };
    }
    if (score100 >= 80) {
      return { level: 'ok', label: '최상위권 (IB 7점권 참고)' };
    }
    if (score100 >= 65) {
      return { level: 'low', label: '우수 (IB 5~6점권 참고)' };
    }
    if (score100 >= 50) {
      return { level: 'warn', label: '보통 (IB 4점권 참고)' };
    }
    return { level: 'danger', label: '보완 필요 (IB 1~3점권 참고)' };
  }

  function renderScoreHistory() {
    const subject = getActiveSubject();
    const listEl = $('score-history-list');
    const avgEl = $('score-history-avg');
    const headingEl = $('score-history-heading');

    if (!subject) {
      if (headingEl) headingEl.textContent = '과목 성적 기록';
      if (avgEl) avgEl.textContent = '과목 없음';
      if (listEl) listEl.innerHTML = `<div class="form-hint">과목을 먼저 선택해 주세요.</div>`;
      return;
    }

    const records = Storage.getScoreRecords(subject.id);
    if (headingEl) headingEl.textContent = `${formatSubjectDisplay(subject)} 성적 기록`;

    if (records.length === 0) {
      if (avgEl) avgEl.textContent = '기록 없음';
      if (listEl) {
        listEl.innerHTML = `<div style="padding: 14px; text-align: center; font-size: 12.5px; color: var(--text-muted); border: 1px dashed var(--border-default); border-radius: var(--radius-sm);">아직 기록된 성적이 없습니다. 위에서 점수를 환산한 뒤 [현재 과목 성적표에 기록]을 눌러 추이를 쌓아보세요.</div>`;
      }
      return;
    }

    const avg = records.reduce((sum, r) => sum + Number(r.converted || 0), 0) / records.length;
    if (avgEl) avgEl.textContent = `평균 ${avg.toFixed(1)}점 · ${records.length}회`;

    listEl.innerHTML = records
      .map((r) => {
        const tier = getScoreAchievementTier(Number(r.converted || 0));
        return `
          <div class="score-history-item">
            <div class="score-history-info">
              <span class="score-history-title">${Markdown.escapeHtml(r.label || '시험/평가 기록')}</span>
              <span class="score-history-sub">${Markdown.escapeHtml(r.dateStr || '')} · 원점수 ${r.userScore} / ${r.maxScore}</span>
            </div>
            <div class="score-history-right">
              <span class="ee-wc-pill ${tier.level}" style="font-size: 10px;">${tier.label.split(' ')[0]}</span>
              <span class="score-history-pct">${Number(r.converted).toFixed(1)}점</span>
              <button type="button" class="btn-icon" data-delete-score="${Markdown.escapeHtml(r.id)}" title="기록 삭제" aria-label="기록 삭제" style="width: 26px; height: 26px;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Custom Written / Performance Score Ratio State & Renderer
  let activeScoreTab = 'single';
  let currentWeightCfg = null;

  function switchScoreCalcTab(tab) {
    activeScoreTab = tab === 'weighted' ? 'weighted' : 'single';
    document.querySelectorAll('[data-score-tab]').forEach((b) => {
      const act = b.dataset.scoreTab === activeScoreTab;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', String(act));
    });
    const singleEl = $('score-tab-single');
    const weightedEl = $('score-tab-weighted');
    if (singleEl) singleEl.classList.toggle('hidden', activeScoreTab !== 'single');
    if (weightedEl) weightedEl.classList.toggle('hidden', activeScoreTab !== 'weighted');
    if (activeScoreTab === 'weighted') {
      renderWeightedScoreUI();
    }
  }

  function renderWeightedScoreUI() {
    const subject = getActiveSubject();
    if (!currentWeightCfg) {
      currentWeightCfg = Storage.getScoreWeights(subject ? subject.id : null);
    }

    const slider = $('input-weight-slider');
    const wInput = $('input-written-pct');
    const pInput = $('input-perf-pct');
    if (slider) slider.value = String(currentWeightCfg.writtenPct);
    if (wInput) wInput.value = String(currentWeightCfg.writtenPct);
    if (pInput) pInput.value = String(currentWeightCfg.perfPct);
    if ($('weight-written-label')) $('weight-written-label').textContent = `${currentWeightCfg.writtenPct}%`;
    if ($('weight-perf-label')) $('weight-perf-label').textContent = `${currentWeightCfg.perfPct}%`;

    const renderList = (containerId, items, group) => {
      const box = $(containerId);
      if (!box) return;
      box.innerHTML = items
        .map(
          (item, idx) => `
          <div class="weight-item-row" data-weight-group="${group}" data-weight-idx="${idx}">
            <input type="text" class="form-input" data-wf="name" value="${Markdown.escapeHtml(item.name)}" placeholder="항목명" />
            <input type="number" class="form-input" data-wf="weight" min="0" max="100" step="1" value="${item.weight}" placeholder="비율%" title="반영 비율(%)" />
            <input type="number" class="form-input" data-wf="max" min="1" step="any" value="${item.max}" placeholder="만점" title="만점 점수" />
            <input type="number" class="form-input" data-wf="score" min="0" step="any" value="${item.score === '' ? '' : item.score}" placeholder="내 점수" title="내 점수" />
            <button type="button" class="btn-icon" data-remove-weight-item="${group}:${idx}" title="항목 삭제" aria-label="항목 삭제" ${items.length <= 1 ? 'disabled' : ''}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        `
        )
        .join('');
    };

    renderList('weight-written-list', currentWeightCfg.writtenItems, 'written');
    renderList('weight-perf-list', currentWeightCfg.perfItems, 'perf');
    recalcWeightedTotals();
  }

  function recalcWeightedTotals() {
    if (!currentWeightCfg) return;
    const subject = getActiveSubject();
    if (subject) Storage.saveScoreWeights(subject.id, currentWeightCfg);

    const writtenSumPct = currentWeightCfg.writtenItems.reduce((s, it) => s + (Number(it.weight) || 0), 0);
    const perfSumPct = currentWeightCfg.perfItems.reduce((s, it) => s + (Number(it.weight) || 0), 0);
    const topSum = (Number(currentWeightCfg.writtenPct) || 0) + (Number(currentWeightCfg.perfPct) || 0);
    const itemTotalPct = writtenSumPct + perfSumPct;

    const totalBadge = $('weight-total-badge');
    const warnBox = $('weight-warning-box');
    if (totalBadge) {
      totalBadge.textContent = `세부 합계 ${itemTotalPct}%`;
      totalBadge.className = itemTotalPct === 100 && topSum === 100 ? 'badge accent' : 'badge';
    }

    const warnings = [];
    if (topSum !== 100) {
      warnings.push(`지필(${currentWeightCfg.writtenPct}%) + 수행(${currentWeightCfg.perfPct}%) 합계가 ${topSum}%입니다. 총합이 100%가 되도록 맞춰 주세요.`);
    }
    if (itemTotalPct !== 100) {
      warnings.push(`세부 평가 항목 비율 합계가 ${itemTotalPct}%입니다. (지필 세부 ${writtenSumPct}% + 수행 세부 ${perfSumPct}% → 100% 권장)`);
    }
    if (warnBox) {
      if (warnings.length > 0) {
        warnBox.textContent = warnings.join(' ');
        warnBox.classList.remove('hidden');
      } else {
        warnBox.classList.add('hidden');
      }
    }

    const calcGroupScore = (items) =>
      items.reduce((sum, it) => {
        const w = Number(it.weight) || 0;
        const m = Number(it.max) || 0;
        const sc = it.score === '' ? NaN : Number(it.score);
        if (m > 0 && Number.isFinite(sc) && sc >= 0) {
          return sum + Math.min(sc, m) / m * w;
        }
        return sum;
      }, 0);

    const wEarned = calcGroupScore(currentWeightCfg.writtenItems);
    const pEarned = calcGroupScore(currentWeightCfg.perfItems);
    const totalEarned = Math.round((wEarned + pEarned) * 10) / 10;

    if ($('weight-final-value')) {
      $('weight-final-value').innerHTML = `${totalEarned.toFixed(1)}점 <span class="score-result-denom">/ 100점</span>`;
    }
    if ($('weight-result-breakdown')) {
      const tier = getScoreAchievementTier(totalEarned);
      $('weight-result-breakdown').textContent = `지필 ${wEarned.toFixed(1)}점 + 수행 ${pEarned.toFixed(1)}점 · ${tier.label}`;
    }
  }

  function applyWeightPreset(writtenPct, perfPct) {
    if (!currentWeightCfg) return;
    currentWeightCfg.writtenPct = writtenPct;
    currentWeightCfg.perfPct = perfPct;

    const distribute = (items, target) => {
      if (!items.length) return;
      const base = Math.floor(target / items.length);
      let rem = target - base * items.length;
      items.forEach((it) => {
        it.weight = base + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      });
    };
    distribute(currentWeightCfg.writtenItems, writtenPct);
    distribute(currentWeightCfg.perfItems, perfPct);
    renderWeightedScoreUI();
  }

  function openScoreCalcModal() {
    const subject = getActiveSubject();
    const pill = $('score-calc-subject-pill');
    if (pill) pill.textContent = subject ? formatSubjectDisplay(subject) : '과목 미선택';

    currentWeightCfg = Storage.getScoreWeights(subject ? subject.id : null);
    $('score-calc-error').classList.add('hidden');
    $('score-calc-result').classList.add('hidden');
    lastConvertedScore = null;
    renderScoreHistory();
    renderWeightedScoreUI();
    openModal('score-calc-modal');
    setTimeout(() => $('input-score-max')?.focus(), 100);
  }

  function handleScoreConvertSubmit(e) {
    e.preventDefault();
    const errEl = $('score-calc-error');
    const resEl = $('score-calc-result');
    const maxRaw = $('input-score-max').value.trim();
    const userRaw = $('input-score-user').value.trim();
    const labelVal = $('input-score-label').value.trim();

    const maxScore = Number(maxRaw);
    const userScore = Number(userRaw);

    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
      resEl.classList.add('hidden');
      lastConvertedScore = null;
    };

    if (!maxRaw || !Number.isFinite(maxScore) || maxScore <= 0) {
      showErr('만점 점수는 0보다 큰 숫자로 입력해 주세요. (예: 45, 80, 110)');
      return;
    }
    if (userRaw === '' || !Number.isFinite(userScore) || userScore < 0) {
      showErr('내 점수(사용자 점수)는 0 이상의 숫자로 입력해 주세요.');
      return;
    }
    if (userScore > maxScore) {
      showErr(`내 점수(${userScore})가 만점 점수(${maxScore})를 초과할 수 없습니다.`);
      return;
    }

    errEl.classList.add('hidden');
    const converted = Math.round((userScore / maxScore) * 1000) / 10;
    const tier = getScoreAchievementTier(converted);

    lastConvertedScore = {
      label: labelVal || '시험/평가',
      maxScore,
      userScore,
      converted,
    };

    $('score-result-value').innerHTML = `${converted.toFixed(1)}점 <span class="score-result-denom">/ 100점</span>`;
    const fill = $('score-result-fill');
    fill.className = `quota-bar-fill ${tier.level}`;
    fill.style.width = `${Math.min(100, converted)}%`;

    const badge = $('score-result-badge');
    badge.className = `ee-wc-pill ${tier.level}`;
    badge.textContent = tier.label;
    $('score-result-raw').textContent = `원점수 ${userScore} / ${maxScore}`;
    renderGeneralGradeSimulator();

    resEl.classList.remove('hidden');
  }

  function handleSaveScoreRecord() {
    const subject = getActiveSubject();
    if (!subject) {
      showToast('먼저 상단에서 과목을 선택해 주세요.', 'error');
      return;
    }
    if (!lastConvertedScore) {
      showToast('먼저 [환산] 버튼을 눌러 점수를 계산해 주세요.', 'error');
      return;
    }

    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

    Storage.addScoreRecord(subject.id, {
      id: generateId('score'),
      label: lastConvertedScore.label,
      maxScore: lastConvertedScore.maxScore,
      userScore: lastConvertedScore.userScore,
      converted: lastConvertedScore.converted,
      dateStr,
      createdAt: Date.now(),
    });

    renderScoreHistory();
    showToast(`${formatSubjectDisplay(subject)} 성적표에 ${lastConvertedScore.converted.toFixed(1)}점이 기록되었습니다.`, 'success');
  }

  // =========================================================================
  // Export to A4 PDF (@media print) & Google Docs (Rich HTML Copy + .doc)
  // =========================================================================
  function getTodayStamp() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return { dateStr: `${yyyy}.${mm}.${dd}`, yyyymmdd: `${yyyy}${mm}${dd}` };
  }

  function sanitizeFilenamePart(str) {
    return String(str || 'study mate')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 40);
  }

  function buildQuizMarkdownAndPrintHtml(quiz) {
    const questions = (quiz && Array.isArray(quiz.questions)) ? quiz.questions : [];
    const mdLines = [];
    const htmlBlocks = [];

    questions.forEach((q, idx) => {
      const tags = [q.paperTag, q.commandTerm].filter(Boolean).join(' · ');
      mdLines.push(`### 문제 ${idx + 1}${tags ? ` (${tags})` : ''}`);
      mdLines.push(q.question || '');
      if (q.type === 'multiple_choice' && Array.isArray(q.options)) {
        q.options.forEach((opt, oIdx) => mdLines.push(`${oIdx + 1}. ${opt}`));
      }
      mdLines.push(`\n- **정답**: ${q.correctAnswer || ''}`);
      if (Array.isArray(q.markschemeKeywords) && q.markschemeKeywords.length > 0) {
        mdLines.push(`- **IB Markscheme 필수 키워드**: ${q.markschemeKeywords.join(', ')}`);
      }
      if (q.commandTermFeedback) {
        mdLines.push(`- **지시어 요구 수준**: ${q.commandTermFeedback}`);
      }
      mdLines.push(`- **해설**: ${q.explanation || ''}\n`);

      const optsHtml =
        q.type === 'multiple_choice' && Array.isArray(q.options)
          ? `<ol style="margin: 6px 0 8px 18px; padding: 0;">${q.options
              .map((opt) => `<li style="margin: 2px 0;">${Markdown.renderInline(opt)}</li>`)
              .join('')}</ol>`
          : '';
      const kwHtml =
        Array.isArray(q.markschemeKeywords) && q.markschemeKeywords.length > 0
          ? `<p style="margin: 4px 0;"><strong>IB Markscheme 필수 키워드:</strong> ${q.markschemeKeywords
              .map((kw) => Markdown.renderInline(kw))
              .join(' · ')}</p>`
          : '';
      const ctHtml = q.commandTermFeedback
        ? `<p style="margin: 4px 0;"><strong>지시어 요구 수준:</strong> ${Markdown.renderInline(q.commandTermFeedback)}</p>`
        : '';

      htmlBlocks.push(`
        <div class="print-quiz-item">
          <h3 style="margin: 0 0 6px;">문제 ${idx + 1}${tags ? ` (${Markdown.escapeHtml(tags)})` : ''}</h3>
          <p style="margin: 0 0 6px; font-weight: 600;">${Markdown.renderInline(q.question)}</p>
          ${optsHtml}
          <p style="margin: 6px 0 4px;"><strong>정답:</strong> ${Markdown.renderInline(q.correctAnswer)}</p>
          ${kwHtml}
          ${ctHtml}
          <div style="margin-top: 4px;"><strong>해설:</strong> ${Markdown.render(q.explanation)}</div>
        </div>
      `);
    });

    return {
      markdown: mdLines.join('\n'),
      bodyHtml: htmlBlocks.join(''),
    };
  }

  /**
   * Produces clean, Google-Docs-friendly HTML with inline styles and deduplicated KaTeX
   * (removes hidden .katex-mathml so pasting into Google Docs never duplicates formulas).
   */
  function buildGoogleDocsRichHtml(headerInfo, renderedBodyHtml) {
    const temp = document.createElement('div');
    temp.innerHTML = renderedBodyHtml;

    temp.querySelectorAll('.katex-mathml').forEach((el) => el.remove());

    temp.querySelectorAll('h1').forEach((el) => {
      el.setAttribute('style', 'font-size: 18pt; font-weight: 700; color: #0f172a; margin: 14pt 0 6pt;');
    });
    temp.querySelectorAll('h2').forEach((el) => {
      el.setAttribute('style', 'font-size: 14pt; font-weight: 700; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4pt; margin: 14pt 0 6pt;');
    });
    temp.querySelectorAll('h3').forEach((el) => {
      el.setAttribute('style', 'font-size: 12pt; font-weight: 700; color: #1e293b; margin: 10pt 0 4pt;');
    });
    temp.querySelectorAll('p').forEach((el) => {
      el.setAttribute('style', 'margin: 5pt 0; line-height: 1.6;');
    });
    temp.querySelectorAll('table').forEach((el) => {
      el.setAttribute('style', 'width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10pt;');
    });
    temp.querySelectorAll('th').forEach((el) => {
      el.setAttribute('style', 'border: 1px solid #94a3b8; background-color: #f1f5f9; padding: 6pt 8pt; font-weight: 700; text-align: left;');
    });
    temp.querySelectorAll('td').forEach((el) => {
      el.setAttribute('style', 'border: 1px solid #cbd5e1; padding: 6pt 8pt; text-align: left;');
    });
    temp.querySelectorAll('blockquote').forEach((el) => {
      el.setAttribute('style', 'border-left: 3px solid #334155; background-color: #f8fafc; padding: 8pt 10pt; margin: 8pt 0; color: #1e293b;');
    });
    temp.querySelectorAll('ul, ol').forEach((el) => {
      el.setAttribute('style', 'margin: 6pt 0 6pt 18pt;');
    });

    return `
      <div style="font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', Arial, sans-serif; color: #111827; font-size: 10.5pt; line-height: 1.6;">
        <p style="font-size: 9.5pt; color: #475569; margin: 0 0 4pt;"><strong>study mate</strong> · ${Markdown.escapeHtml(headerInfo.subjectName)} · ${Markdown.escapeHtml(headerInfo.docTypeLabel)} · ${headerInfo.dateStr}</p>
        <h1 style="font-size: 18pt; font-weight: 800; color: #0f172a; margin: 0 0 4pt;">${Markdown.escapeHtml(headerInfo.title)}</h1>
        ${headerInfo.unitTag ? `<p style="font-size: 10pt; color: #64748b; margin: 0 0 12pt;">${Markdown.escapeHtml(headerInfo.unitTag)}</p>` : ''}
        <hr style="border: none; border-top: 2px solid #0f172a; margin: 8pt 0 14pt;" />
        ${temp.innerHTML}
      </div>
    `.trim();
  }

  function buildExportPayload(kind, customTitle) {
    const subject = getActiveSubject();
    const note = getActiveNote();
    if (!subject) return null;

    const subjectName = formatSubjectDisplay(subject);
    const { dateStr, yyyymmdd } = getTodayStamp();

    let docTypeLabel = '학습 요약';
    let title = note?.title || `${subjectName} 학습 자료`;
    let unitTag = note?.unitTag || '';
    let markdown = '';
    let bodyHtml = '';

    if (kind === 'summary') {
      if (!String(note?.summary?.content || '').trim()) return null;
      docTypeLabel = '핵심요약';
      markdown = note.summary.content;
      bodyHtml = Markdown.render(markdown);
    } else if (kind === 'quiz') {
      if (!note?.quiz?.questions?.length) return null;
      docTypeLabel = '실전퀴즈_해설';
      const built = buildQuizMarkdownAndPrintHtml(note.quiz);
      if (!String(built.markdown || '').trim()) return null;
      markdown = built.markdown;
      bodyHtml = built.bodyHtml;
    } else if (kind === 'weakness') {
      const saved = Storage.getWeaknessSummary(subject.id);
      if (!String(saved?.content || '').trim()) return null;
      docTypeLabel = '약점클리닉';
      title = `${subjectName} 맞춤형 약점 복습 요약`;
      unitTag = saved.sortLabel || '';
      markdown = saved.content;
      bodyHtml = Markdown.render(markdown);
    } else if (kind === 'chat') {
      const history = Array.isArray(note?.chatHistory) ? note.chatHistory : [];
      if (history.length === 0) return null;
      docTypeLabel = 'AI튜터_대화노트';
      markdown = history
        .map((m) => `${m.role === 'user' ? '### 🙋 사용자 질문' : '### ✨ AI 튜터 답변'}\n${m.text || ''}`)
        .join('\n\n---\n\n');
      bodyHtml = history
        .map(
          (m) => `
          <div class="print-quiz-item">
            <div style="font-size: 11px; font-weight: 800; color: ${m.role === 'user' ? '#0f766e' : '#1d4ed8'}; margin-bottom: 6px;">
              ${m.role === 'user' ? '🙋 사용자 질문' : '✨ AI 튜터 답변'}
            </div>
            <div>${Markdown.render(m.text || '')}</div>
          </div>
        `
        )
        .join('');
    } else if (kind === 'translation') {
      if (!String(note?.translation?.content || '').trim()) return null;
      docTypeLabel = `전체번역_${note.translation.targetLang || '번역'}`;
      const origMd = String(note.content || '').trim();
      markdown = origMd
        ? `## 원문 (Original)\n\n${origMd}\n\n---\n\n## 번역문 (${note.translation.targetLang || '번역'})\n\n${note.translation.content}`
        : note.translation.content;
      bodyHtml = origMd
        ? `<h2>원문 (Original)</h2>${Markdown.render(origMd)}<hr /><h2>번역문 (${Markdown.escapeHtml(note.translation.targetLang || '번역')})</h2>${Markdown.render(note.translation.content)}`
        : Markdown.render(note.translation.content);
    } else if (kind === 'gen-clinic' || kind === 'gen-rubric') {
      const meta = global.StudyApp?.GenStrategy?.getExportMeta?.(kind);
      if (!meta || !String(meta.content || '').trim()) return null;
      docTypeLabel = meta.docTypeLabel;
      title = meta.title;
      markdown = meta.content;
      bodyHtml = Markdown.render(markdown);
    } else if (EE_PANEL_META[kind]) {
      const meta = EE_PANEL_META[kind];
      const saved = note && note[meta.field];
      if (!String(saved?.content || '').trim()) return null;
      docTypeLabel =
        kind === 'ee-rq' ? 'EE_RQ목차' : kind === 'ee-rubric' ? 'EE_루브릭첨삭' : 'EE_RRS성찰';
      markdown = saved.content;
      bodyHtml = Markdown.render(markdown);
    } else {
      return null;
    }

    if (typeof customTitle === 'string' && customTitle.trim()) {
      title = customTitle.trim();
    }

    const fileNameBase = `${sanitizeFilenamePart(subjectName)}_${sanitizeFilenamePart(docTypeLabel)}_${yyyymmdd}`;
    const headerInfo = { subjectName, docTypeLabel, title, unitTag, dateStr };

    const printHtml = `
      <div class="print-header">
        <div class="print-meta-row">
          <span class="print-subject-badge">${Markdown.escapeHtml(subjectName)} · ${Markdown.escapeHtml(docTypeLabel.replace(/_/g, ' '))}</span>
          <span>study mate · 생성일 ${dateStr}</span>
        </div>
        <h1 class="print-doc-title">${Markdown.escapeHtml(title)}</h1>
        ${unitTag ? `<div class="print-doc-sub">${Markdown.escapeHtml(unitTag)}</div>` : ''}
      </div>
      <div class="markdown-body">${bodyHtml}</div>
    `;

    const gdocsHtml = buildGoogleDocsRichHtml(headerInfo, bodyHtml);

    return {
      subjectName,
      docTypeLabel,
      title,
      unitTag,
      dateStr,
      yyyymmdd,
      fileNameBase,
      printHtml,
      gdocsHtml,
      plainText: `${subjectName} - ${docTypeLabel}\n${title}\n(${dateStr})\n\n${markdown}`,
    };
  }

  // Mobile & In-App Browser Detection Helpers
  function detectInAppBrowser() {
    const ua = navigator.userAgent || '';
    return /KAKAOTALK|Instagram|NAVER|FBAN|FBAV|Line\/|BAND|DaumApps/i.test(ua);
  }

  function isMobileDevice() {
    const ua = navigator.userAgent || '';
    return window.innerWidth <= 1150 || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  }

  function isIOSSafari() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  }

  let pendingInAppPdfContext = null;

  async function executePdfGeneration(payload, triggerBtn) {
    if (typeof global.html2pdf !== 'function') {
      showToast('PDF 변환 라이브러리(html2pdf)를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.', 'error');
      return;
    }

    const originalText = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'PDF 파일 생성 중...';
    }

    const filename = `${payload.fileNameBase}.pdf`;
    const pdfHost = document.createElement('div');
    pdfHost.className = 'pdf-export-sheet';
    pdfHost.innerHTML = payload.printHtml;

    try {
      const opt = {
        margin: [10, 10, 12, 10],
        filename,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: {
          scale: isMobileDevice() ? 1.6 : 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
        },
        jsPDF: {
          unit: 'mm',
          format: 'a4',
          orientation: 'portrait',
        },
        pagebreak: { mode: ['css', 'legacy'] },
      };

      // PC Desktop: standard direct download
      if (!isMobileDevice()) {
        await global.html2pdf().set(opt).from(pdfHost).save();
        showToast(`${filename} 파일이 다운로드되었습니다.`, 'success');
        return;
      }

      // Mobile: generate PDF Blob -> (1) Web Share API native sheet -> (2) Blob download / iOS Safari preview
      const pdfBlob = await global.html2pdf().set(opt).from(pdfHost).outputPdf('blob');
      let shared = false;

      if (typeof File !== 'undefined' && typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
        try {
          const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
          if (navigator.canShare({ files: [pdfFile] })) {
            await navigator.share({
              files: [pdfFile],
              title: payload.title || filename,
            });
            shared = true;
            showToast('PDF 공유 시트가 열렸습니다. "파일에 저장" 또는 원하는 앱을 선택하세요.', 'success');
          }
        } catch (shareErr) {
          if (shareErr && shareErr.name === 'AbortError') {
            shared = true; // user closed share sheet intentionally
          }
        }
      }

      if (!shared) {
        const blobUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        a.rel = 'noopener noreferrer';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 6000);

        if (isIOSSafari()) {
          showToast('PDF가 열리면 하단 공유 아이콘(□↑) → "파일에 저장"을 눌러 기기에 저장하세요.', 'success');
        } else {
          showToast(`${filename} 파일이 다운로드되었습니다.`, 'success');
        }
      }
    } catch (err) {
      console.error('[IB StudyMate] PDF 생성 오류:', err);
      showToast('PDF 파일 생성 중 오류가 발생했습니다. 다시 시도해 주세요.', 'error');
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText || 'PDF 저장';
      }
    }
  }

  async function handleExportPdf(kind, triggerBtn) {
    const payload = buildExportPayload(kind);
    if (!payload) {
      showToast('먼저 요약이나 AI 분석 결과를 생성해 주세요.', 'error');
      return;
    }

    if (detectInAppBrowser()) {
      pendingInAppPdfContext = { payload, triggerBtn };
      openModal('inapp-export-modal');
      return;
    }

    await executePdfGeneration(payload, triggerBtn);
  }

  function renderGdocsPreviewContent() {
    const titleInput = $('input-gdocs-title');
    const customTitle = titleInput ? titleInput.value : '';
    const payload = buildExportPayload(pendingExportKind, customTitle);
    if (!payload) return null;

    const previewPage = $('gdocs-preview-page');
    if (previewPage) {
      previewPage.innerHTML = payload.gdocsHtml;
    }
    return payload;
  }

  function openGdocsExportModal(kind) {
    const payload = buildExportPayload(kind);
    if (!payload) {
      showToast('먼저 요약이나 AI 분석 결과를 생성해 주세요.', 'error');
      return;
    }
    pendingExportKind = kind;
    $('gdocs-export-meta').textContent = `${payload.subjectName} · ${payload.docTypeLabel.replace(/_/g, ' ')} · ${payload.dateStr}`;

    const inappWarn = $('gdocs-inapp-warning');
    if (inappWarn) inappWarn.classList.toggle('hidden', !detectInAppBrowser());
    const popupFallback = $('gdocs-popup-fallback');
    if (popupFallback) popupFallback.classList.add('hidden');

    const titleInput = $('input-gdocs-title');
    if (titleInput) {
      titleInput.value = payload.title;
    }
    renderGdocsPreviewContent();
    openModal('gdocs-export-modal');
  }

  function copyRichHtmlSync(htmlString) {
    try {
      const host = document.createElement('div');
      host.contentEditable = 'true';
      host.style.position = 'fixed';
      host.style.left = '-9999px';
      host.style.top = '0';
      host.innerHTML = htmlString;
      document.body.appendChild(host);
      const range = document.createRange();
      range.selectNodeContents(host);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const ok = document.execCommand('copy');
      sel.removeAllRanges();
      host.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyRichHtmlToClipboard(htmlString, plainText) {
    if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
      try {
        const htmlBlob = new Blob([htmlString], { type: 'text/html' });
        const textBlob = new Blob([plainText], { type: 'text/plain' });
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob }),
        ]);
        return { ok: true, mode: 'rich' };
      } catch (_) {}
    }

    if (copyRichHtmlSync(htmlString)) {
      return { ok: true, mode: 'rich' };
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(plainText);
        return { ok: true, mode: 'text' };
      } catch (_) {}
    }

    return { ok: false, mode: 'none' };
  }

  async function handleGdocsCopyAndOpen() {
    const titleInput = $('input-gdocs-title');
    const payload = buildExportPayload(pendingExportKind, titleInput ? titleInput.value : '');
    if (!payload) {
      showToast('먼저 요약이나 AI 분석 결과를 생성해 주세요.', 'error');
      return;
    }

    // 1) Synchronous copy + immediate window.open inside user gesture (prevents mobile popup blocker!)
    const syncCopied = copyRichHtmlSync(payload.gdocsHtml);
    const docsWin = window.open('https://docs.new', '_blank', 'noopener,noreferrer');
    const popupBlocked = !docsWin || docsWin.closed;

    // 2) Also ensure Async Clipboard API copy completes if sync copy wasn't supported
    let copyResult = syncCopied ? { ok: true, mode: 'rich' } : await copyRichHtmlToClipboard(payload.gdocsHtml, payload.plainText);

    if (popupBlocked) {
      // Keep modal open and reveal direct clickable Google Docs link button!
      const fallbackBox = $('gdocs-popup-fallback');
      if (fallbackBox) fallbackBox.classList.remove('hidden');
      showToast(
        copyResult.ok
          ? '서식이 복사되었습니다! 아래 [Google Docs 새 문서 열기 ↗] 버튼을 눌러 이동 후 붙여넣기하세요.'
          : '팝업이 차단되었습니다. 아래 [Google Docs 새 문서 열기 ↗] 또는 .doc 다운로드를 이용해 주세요.'
      );
      return;
    }

    closeModal('gdocs-export-modal');
    if (copyResult.ok && copyResult.mode === 'rich') {
      showToast('서식이 클립보드에 복사되었습니다! 열린 Google Docs에서 붙여넣기(Ctrl+V)를 눌러주세요.', 'success');
    } else if (copyResult.ok && copyResult.mode === 'text') {
      showToast('일반 텍스트로 복사되었습니다. 열린 Google Docs에서 붙여넣기해 주세요.', 'success');
    } else {
      showToast('새 Google Docs 창을 열었습니다. 복사 권한이 제한된 경우 [.doc 파일 다운로드]를 이용해 주세요.');
    }
  }

  function handleGdocsDownloadDoc() {
    const titleInput = $('input-gdocs-title');
    const payload = buildExportPayload(pendingExportKind, titleInput ? titleInput.value : '');
    if (!payload) {
      showToast('먼저 요약이나 AI 분석 결과를 생성해 주세요.', 'error');
      return;
    }

    const wordDocHtml = [
      '<!DOCTYPE html>',
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">',
      '<head>',
      '<meta charset="utf-8" />',
      `<title>${Markdown.escapeHtml(payload.title)}</title>`,
      '<style>@page { size: A4; margin: 20mm; } body { font-family: "Malgun Gothic", Arial, sans-serif; color: #111827; }</style>',
      '</head>',
      '<body>',
      payload.gdocsHtml,
      '</body>',
      '</html>',
    ].join('\n');

    const blob = new Blob(['\ufeff' + wordDocHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.fileNameBase}.doc`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    closeModal('gdocs-export-modal');
    showToast(`${payload.fileNameBase}.doc 파일이 다운로드되었습니다. Google Drive에 올려 바로 열 수 있습니다.`, 'success');
  }

  // =========================================================================
  // Study / Rest Auto-Presence Focus Timer (`visibilitychange` + `blur`/`focus`)
  // =========================================================================
  function formatDurationHMS(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function flushStudyTimerDelta() {
    if (!timerState.running || !timerState.lastTickAt) return;
    const now = Date.now();
    const elapsedSec = Math.floor((now - timerState.lastTickAt) / 1000);
    if (elapsedSec <= 0) return;

    timerState.lastTickAt += elapsedSec * 1000;

    if (timerState.mode === 'studying') {
      Storage.addStudyTimeDelta({
        studySec: elapsedSec,
        subjectId: state.activeSubjectId,
      });
    } else if (timerState.mode === 'resting') {
      Storage.addStudyTimeDelta({
        restSec: elapsedSec,
      });
    }
  }

  function computePresenceMode() {
    const visible = document.visibilityState === 'visible';
    return visible && timerState.windowFocused ? 'studying' : 'resting';
  }

  function syncTimerPresenceMode() {
    if (!timerState.running) return;
    flushStudyTimerDelta();
    timerState.mode = computePresenceMode();
    renderTimerUI();
  }

  function startStudyTimer() {
    if (timerState.running) return;
    timerState.running = true;
    timerState.windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    timerState.mode = computePresenceMode();
    timerState.lastTickAt = Date.now();

    if (timerState.intervalId) clearInterval(timerState.intervalId);
    timerState.intervalId = setInterval(() => {
      flushStudyTimerDelta();
      renderTimerUI();
    }, 1000);

    renderTimerUI();
    showToast('공부·휴식 자동 감지 타이머를 시작했습니다.', 'success');
  }

  function stopStudyTimer() {
    if (!timerState.running) return;
    flushStudyTimerDelta();
    timerState.running = false;
    timerState.mode = 'idle';
    timerState.lastTickAt = 0;
    if (timerState.intervalId) {
      clearInterval(timerState.intervalId);
      timerState.intervalId = null;
    }
    renderTimerUI();
    showToast('타이머를 종료했습니다. 오늘 기록이 자동 저장되었습니다.');
  }

  function closeTimerPopover() {
    const pop = $('timer-popover');
    const btn = $('btn-timer-stats');
    if (pop) pop.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function renderTimerUI() {
    const toggleBtn = $('btn-timer-toggle');
    const toggleIcon = $('timer-toggle-icon');
    const toggleText = $('timer-toggle-text');
    const stateBadge = $('timer-state-badge');
    const liveDisplay = $('timer-live-display');
    if (!toggleBtn) return;

    const today = Storage.getTodayStudyTime();

    toggleBtn.classList.toggle('running', timerState.running);
    if (toggleIcon) toggleIcon.textContent = timerState.running ? '■' : '▶';
    if (toggleText) toggleText.textContent = timerState.running ? '타이머 종료' : '타이머 시작';

    if (stateBadge) {
      stateBadge.classList.add('hidden');
    }

    if (liveDisplay) {
      liveDisplay.textContent = formatDurationHMS(today.studySec);
    }

    const pop = $('timer-popover');
    if (pop && !pop.classList.contains('hidden')) {
      renderTimerPopover(today);
    }
  }

  function renderTimerPopover(todayData) {
    const today = todayData || Storage.getTodayStudyTime();
    const store = Storage.getStudyTimeStore();
    const allDates = Object.keys(store.byDate || {}).sort().reverse();

    let totalStudy = today.studySec;
    let totalRest = today.restSec;
    let subjectMap = Object.assign({}, today.bySubject);

    if (timerState.reportScope === 'all') {
      totalStudy = 0;
      totalRest = 0;
      subjectMap = {};
      for (const dk of allDates) {
        const entry = store.byDate[dk];
        if (!entry) continue;
        totalStudy += Number(entry.studySec || 0);
        totalRest += Number(entry.restSec || 0);
        const bySubj = entry.bySubject || {};
        for (const [sid, sec] of Object.entries(bySubj)) {
          subjectMap[sid] = (subjectMap[sid] || 0) + Number(sec || 0);
        }
      }
    }

    const totalAll = totalStudy + totalRest;
    const focusPct = totalAll > 0 ? (totalStudy / totalAll) * 100 : 0;
    const focusLevel = focusPct >= 80 ? 'ok' : focusPct >= 60 ? 'low' : 'warn';

    $('timer-pop-date').textContent =
      timerState.reportScope === 'all'
        ? `전체 누적 (${allDates.length}일 기록)`
        : `오늘 (${today.dateKey})`;

    const focusBadge = $('timer-focus-rate-badge');
    focusBadge.className = `quota-status-badge ${totalAll > 0 ? focusLevel : 'ok'}`;
    focusBadge.textContent = `집중률 ${Math.round(focusPct)}%`;

    $('timer-stat-study').textContent = formatDurationHMS(totalStudy);
    $('timer-stat-rest').textContent = formatDurationHMS(totalRest);
    $('timer-focus-pct-text').textContent = `${focusPct.toFixed(1)}%`;

    const fill = $('timer-focus-fill');
    fill.className = `quota-bar-fill ${totalAll > 0 ? focusLevel : 'ok'}`;
    fill.style.width = `${focusPct}%`;

    document.querySelectorAll('#timer-popover [data-timer-scope]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.timerScope === timerState.reportScope);
    });

    const barsEl = $('timer-subject-bars');
    const entries = Object.entries(subjectMap)
      .filter(([, sec]) => sec > 0)
      .sort((a, b) => b[1] - a[1]);

    if (entries.length === 0) {
      barsEl.innerHTML = `<div class="form-hint" style="text-align: center; padding: 8px 0;">아직 과목별 공부 시간 기록이 없습니다. [▶ 타이머 시작]을 눌러 측정을 시작하세요.</div>`;
    } else {
      barsEl.innerHTML = entries
        .map(([sid, sec]) => {
          const subj = state.subjects.find((s) => s.id === sid);
          const name = subj ? formatSubjectDisplay(subj) : sid;
          const color = subj ? getSubjectBgHex(subj) : '#059669';
          const pct = totalStudy > 0 ? (sec / totalStudy) * 100 : 0;
          return `
            <div class="timer-subj-row">
              <div class="timer-subj-top">
                <span class="timer-subj-name">
                  <span class="subject-dot" style="background: ${color};"></span>
                  <span>${Markdown.escapeHtml(name)}</span>
                </span>
                <span class="timer-subj-val">${formatDurationHMS(sec)} (${pct.toFixed(0)}%)</span>
              </div>
              <div class="storage-progress-track" style="height: 6px;">
                <div style="height: 100%; width: ${pct}%; background: ${color}; border-radius: var(--radius-full);"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const datesEl = $('timer-recent-dates');
    if (allDates.length === 0) {
      datesEl.innerHTML = '';
    } else {
      const recentHtml = allDates
        .slice(0, 5)
        .map((dk) => {
          const e = store.byDate[dk];
          const s = Number(e?.studySec || 0);
          const r = Number(e?.restSec || 0);
          const p = s + r > 0 ? Math.round((s / (s + r)) * 100) : 0;
          return `<div class="timer-date-row"><span>${dk}</span><span>공부 ${formatDurationHMS(s)} · 휴식 ${formatDurationHMS(r)} (${p}%)</span></div>`;
        })
        .join('');
      datesEl.innerHTML = `<div style="font-weight: 700; color: var(--text-secondary); margin-bottom: 2px;">날짜별 기록</div>${recentHtml}`;
    }
  }

  // =========================================================================
  // Assignment & Deadline Tracker (IB + General Track)
  // =========================================================================
  const ASSIGN_TYPES_IB = ['IA', 'EE', 'TOK', 'Problem Set', '기타'];
  const ASSIGN_TYPES_GENERAL = ['수행평가', '교과 프린트·숙제', '탐구 보고서', '지필 대비', '기타'];
  const ASSIGN_STATUS_LABELS = {
    todo: '시작 전',
    in_progress: '진행 중',
    review: '검토·수정',
    done: '제출 완료',
  };
  const ASSIGN_PRIORITY_LABELS = {
    high: '높음',
    medium: '보통',
    low: '낮음',
  };

  const assignState = {
    filterMode: 'all', // 'all' | 'urgent' | 'active' | 'done'
    subjectFilter: 'all',
    searchQuery: '',
    editingId: null,
    busySubtaskId: null,
  };

  function getLocalTodayIso(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function computeDDayInfo(dueDateStr, isDone) {
    if (isDone) {
      return { diffDays: 9999, label: '제출 완료', badgeClass: 'done', isUrgent: false, isOverdue: false };
    }
    if (!dueDateStr) {
      return { diffDays: 999, label: '마감 미정', badgeClass: 'normal', isUrgent: false, isOverdue: false };
    }
    const [y, m, d] = dueDateStr.split('-').map(Number);
    const due = new Date(y, (m || 1) - 1, d || 1);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        diffDays,
        label: `지연(D+${Math.abs(diffDays)})`,
        badgeClass: 'overdue',
        isUrgent: true,
        isOverdue: true,
      };
    }
    if (diffDays === 0) {
      return { diffDays: 0, label: 'D-Day', badgeClass: 'dday', isUrgent: true, isOverdue: false };
    }
    if (diffDays <= 3) {
      return { diffDays, label: `D-${diffDays}`, badgeClass: 'soon', isUrgent: true, isOverdue: false };
    }
    return { diffDays, label: `D-${diffDays}`, badgeClass: 'normal', isUrgent: false, isOverdue: false };
  }

  function updateAssignmentNavBadge() {
    const badge = $('assignment-nav-badge');
    const triggerBadge = $('ws-trigger-badge');
    const blocked =
      Storage &&
      typeof Storage.isNotificationBlocked === 'function' &&
      Storage.isNotificationBlocked('assignmentDeadline');
    const list = Storage.getAssignments();
    const activeSubjId = state.activeSubjectId;
    const incompleteCount = activeSubjId
      ? list.filter((a) => a.subjectId === activeSubjId && a.status !== 'done').length
      : list.filter((a) => a.status !== 'done').length;

    [badge, triggerBadge].forEach((el) => {
      if (!el) return;
      if (!blocked && incompleteCount > 0) {
        el.textContent = String(incompleteCount);
        el.classList.remove('hidden');
      } else {
        el.textContent = '0';
        el.classList.add('hidden');
      }
    });
  }

  function populateAssignmentModalSelects(selectedSubjectId, selectedType) {
    const gen = isGeneralTrack();
    const subjSelect = $('assign-subject-select');
    const typeSelect = $('assign-type-select');
    const titleInput = $('assign-title-input');

    if (subjSelect) {
      if (state.subjects.length === 0) {
        subjSelect.innerHTML = '<option value="">등록된 과목 없음</option>';
      } else {
        subjSelect.innerHTML = state.subjects
          .map((s) => `<option value="${Markdown.escapeHtml(s.id)}">${Markdown.escapeHtml(formatSubjectDisplay(s))}</option>`)
          .join('');
        const targetId =
          selectedSubjectId && state.subjects.some((s) => s.id === selectedSubjectId)
            ? selectedSubjectId
            : state.activeSubjectId || state.subjects[0].id;
        subjSelect.value = targetId;
      }
    }

    if (typeSelect) {
      const types = gen ? ASSIGN_TYPES_GENERAL : ASSIGN_TYPES_IB;
      typeSelect.innerHTML = types
        .map((t) => `<option value="${Markdown.escapeHtml(t)}">${Markdown.escapeHtml(t)}</option>`)
        .join('');
      typeSelect.value = selectedType && types.includes(selectedType) ? selectedType : types[0];
    }

    if (titleInput) {
      titleInput.placeholder = gen
        ? '예: 물리학 역학과 에너지 수행평가 보고서'
        : '예: IB Math HL IA 초안 제출, History Paper 1 과제';
    }
  }

  function openAssignmentModal(editId) {
    const list = Storage.getAssignments();
    const target = editId ? list.find((a) => a.id === editId) : null;
    assignState.editingId = target ? target.id : null;

    $('assignment-modal-title').textContent = target ? '과제 수정' : '+ 새 과제 추가';
    $('btn-save-assignment').textContent = target ? '수정 저장' : '과제 저장';

    populateAssignmentModalSelects(target?.subjectId, target?.type);
    $('assign-title-input').value = target ? target.title : '';
    $('assign-memo-input').value = target ? target.memo || '' : '';
    $('assign-due-input').value = target?.dueDate || getLocalTodayIso(3);
    $('assign-priority-select').value = target?.priority || 'medium';
    $('assign-status-select').value = target?.status || 'todo';

    openModal('assignment-modal');
    setTimeout(() => $('assign-title-input')?.focus(), 50);
  }

  function handleAssignmentFormSubmit(e) {
    e.preventDefault();
    const subjectId = $('assign-subject-select').value;
    const type = $('assign-type-select').value;
    const title = $('assign-title-input').value.trim();
    const memo = $('assign-memo-input').value.trim();
    const dueDate = $('assign-due-input').value;
    const priority = $('assign-priority-select').value || 'medium';
    const status = $('assign-status-select').value || 'todo';

    if (!title) {
      showToast('과제명을 입력해 주세요.', 'error');
      return;
    }
    if (!dueDate) {
      showToast('마감일을 선택해 주세요.', 'error');
      return;
    }

    const subj = state.subjects.find((s) => s.id === subjectId);
    const list = Storage.getAssignments().slice();

    if (assignState.editingId) {
      const idx = list.findIndex((a) => a.id === assignState.editingId);
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          subjectId,
          subjectName: subj ? formatSubjectDisplay(subj) : list[idx].subjectName || '기타 과목',
          subjectColor: subj ? getSubjectBgHex(subj) : list[idx].subjectColor || '#059669',
          type,
          title,
          memo,
          dueDate,
          priority,
          status,
          updatedAt: Date.now(),
        };
      }
      Storage.saveAssignments(list);
      showToast('과제가 수정되었습니다.', 'success');
    } else {
      const newItem = {
        id: generateId('assign'),
        subjectId,
        subjectName: subj ? formatSubjectDisplay(subj) : '기타 과목',
        subjectColor: subj ? getSubjectBgHex(subj) : '#059669',
        type,
        title,
        memo,
        dueDate,
        priority,
        status,
        subtasks: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      list.unshift(newItem);
      Storage.saveAssignments(list);
      showToast('새 과제가 등록되었습니다.', 'success');
    }

    closeModal('assignment-modal');
    updateAssignmentNavBadge();
    renderAssignmentsWorkspace();
  }

  async function handleGenerateAssignmentSubtasks(assignId) {
    if (assignState.busySubtaskId) return;
    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const list = Storage.getAssignments().slice();
    const target = list.find((a) => a.id === assignId);
    if (!target) return;

    assignState.busySubtaskId = assignId;
    renderAssignmentsWorkspace();

    try {
      const steps = await Gemini.generateAssignmentSubtasks({
        apiKey,
        model: Storage.getModel(),
        subjectName: target.subjectName,
        assignmentTitle: target.title,
        assignmentType: target.type,
        dueDate: target.dueDate,
        memo: target.memo,
        isGeneral: isGeneralTrack(),
      });
      target.subtasks = steps;
      if (target.status === 'todo') target.status = 'in_progress';
      target.updatedAt = Date.now();
      Storage.saveAssignments(list);
      showToast(`AI 단계별 실행 계획 ${steps.length}단계가 생성되었습니다.`, 'success');
    } catch (err) {
      showToast(err.message || '단계별 계획 생성 중 오류가 발생했습니다.', 'error');
    } finally {
      assignState.busySubtaskId = null;
      updateAssignmentNavBadge();
      renderAssignmentsWorkspace();
    }
  }

  async function continueAssignmentInTutor(assignId) {
    const list = Storage.getAssignments();
    const target = list.find((a) => a.id === assignId);
    if (!target) return;

    if (target.subjectId && state.subjects.some((s) => s.id === target.subjectId)) {
      state.activeSubjectId = target.subjectId;
    }

    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.setMode('study');
    }

    const subj = getActiveSubject();
    const subjLabel = target.subjectName || (subj ? formatSubjectDisplay(subj) : '과목');
    const subtasks = Array.isArray(target.subtasks) ? target.subtasks : [];
    const assignmentContext = {
      id: target.id,
      title: target.title,
      subjectName: subjLabel,
      type: target.type || '기타',
      dueDate: target.dueDate || '',
      memo: target.memo || '',
      subtasks: subtasks.map((st) => ({ text: st.text, done: Boolean(st.done) })),
    };

    const subjNotes = subj ? getSubjectNotes(subj.id) : [];
    let targetNote = null;
    if (subjNotes.length > 0) {
      state.activeNoteId = subjNotes[0].id;
      targetNote = subjNotes[0];
      targetNote.assignmentContext = assignmentContext;
      await Storage.saveNote(targetNote);
    } else if (subj) {
      const newNote = {
        id: generateId('note'),
        subject: subj.id,
        title: target.title,
        unitTag: target.type || '',
        noteType: 'ia',
        content: target.memo ? `### 과제 메모\n${target.memo}` : '',
        attachments: [],
        summary: null,
        quiz: null,
        chatHistory: [],
        assignmentContext,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      state.notes.unshift(newNote);
      state.activeNoteId = newNote.id;
      await Storage.saveNote(newNote);
    }

    state.activeAiTab = 'chat';
    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    setMobilePane('ai');

    const subtaskLines =
      subtasks.length > 0
        ? `단계별 계획:\n${subtasks.map((s, i) => `  ${i + 1}. [${s.done ? '완료' : '미완료'}] ${s.text}`).join('\n')}`
        : '';

    const draftPrompt = [
      `[${subjLabel} · ${target.type}] "${target.title}" 과제를 이어서 작성하려고 해.`,
      target.dueDate ? `마감일: ${target.dueDate}` : '',
      target.memo ? `세부 조건/메모: ${target.memo}` : '',
      subtaskLines,
      '이 과제의 핵심 구조(초안 개요)와 감점 방지 포인트를 먼저 잡아줘.',
    ]
      .filter(Boolean)
      .join('\n');

    const applyPromptToChatInput = () => {
      const chatInput = $('chat-input');
      if (!chatInput) return;
      chatInput.value = draftPrompt;
      chatInput.dispatchEvent(new Event('input', { bubbles: true }));
      autoResizeChatInput(chatInput);
      chatInput.focus();
      const len = chatInput.value.length;
      try {
        chatInput.setSelectionRange(len, len);
      } catch (_) {}
      chatInput.scrollTop = chatInput.scrollHeight;
      if (window.innerWidth <= 1150) {
        chatInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    requestAnimationFrame(() => {
      applyPromptToChatInput();
      setTimeout(applyPromptToChatInput, 60);
    });

    showToast('과제 문맥과 함께 AI 튜터 입력창에 세팅되었습니다. 전송을 눌러 시작하세요!', 'success');
  }

  function renderAssignmentsWorkspace() {
    const summaryEl = $('assignments-summary-bar');
    const listEl = $('assignments-list-scroll');
    const subjFilterEl = $('assign-filter-subject');
    if (!summaryEl || !listEl) return;

    const gen = isGeneralTrack();
    const titleEl = $('assignments-ws-title');
    if (titleEl) {
      titleEl.textContent = gen ? '📋 과제 관리 (수행평가 · 마감 트래커)' : '📋 과제 관리 (Assignment & Deadline Tracker)';
    }

    if (subjFilterEl) {
      const prevVal = assignState.subjectFilter;
      const activeSubj = getActiveSubject();
      const opts = [
        '<option value="all">전체 과목</option>',
        activeSubj ? `<option value="current">현재 과목 (${Markdown.escapeHtml(activeSubj.name)})</option>` : '',
        ...state.subjects.map(
          (s) => `<option value="${Markdown.escapeHtml(s.id)}">${Markdown.escapeHtml(formatSubjectDisplay(s))}</option>`
        ),
      ];
      subjFilterEl.innerHTML = opts.filter(Boolean).join('');
      if (Array.from(subjFilterEl.options).some((o) => o.value === prevVal)) {
        subjFilterEl.value = prevVal;
      } else {
        assignState.subjectFilter = 'all';
        subjFilterEl.value = 'all';
      }
    }

    document.querySelectorAll('#assignments-filter-pills [data-assign-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.assignFilter === assignState.filterMode);
    });

    const allItems = Storage.getAssignments();
    const totalCount = allItems.length;
    const doneCount = allItems.filter((a) => a.status === 'done').length;
    const activeCount = totalCount - doneCount;
    const urgentCount = allItems.filter((a) => {
      if (a.status === 'done') return false;
      return computeDDayInfo(a.dueDate, false).isUrgent;
    }).length;
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    summaryEl.innerHTML = `
      <div class="assign-kpi-grid">
        <div class="assign-kpi-box">
          <span class="assign-kpi-label">전체 과제</span>
          <strong class="assign-kpi-value">${totalCount}</strong>
        </div>
        <div class="assign-kpi-box">
          <span class="assign-kpi-label">진행 중</span>
          <strong class="assign-kpi-value">${activeCount}</strong>
        </div>
        <div class="assign-kpi-box urgent">
          <span class="assign-kpi-label">오늘·임박 마감 (D-3 이내)</span>
          <strong class="assign-kpi-value">${urgentCount}</strong>
        </div>
        <div class="assign-kpi-box done">
          <span class="assign-kpi-label">완료율</span>
          <strong class="assign-kpi-value">${pct}%</strong>
        </div>
      </div>
      <div class="assign-progress-wrap">
        <div class="storage-progress-track">
          <div class="quota-bar-fill ok" style="width: ${pct}%;"></div>
        </div>
      </div>
    `;

    const q = assignState.searchQuery.trim().toLowerCase();
    let filtered = allItems.filter((item) => {
      if (assignState.filterMode === 'active' && item.status === 'done') return false;
      if (assignState.filterMode === 'done' && item.status !== 'done') return false;

      if (assignState.subjectFilter === 'current') {
        if (state.activeSubjectId && item.subjectId !== state.activeSubjectId) return false;
      } else if (assignState.subjectFilter !== 'all') {
        if (item.subjectId !== assignState.subjectFilter) return false;
      }

      if (q) {
        const hay = `${item.title} ${item.memo || ''} ${item.subjectName || ''} ${item.type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered = filtered
      .map((item) => ({ item, dday: computeDDayInfo(item.dueDate, item.status === 'done') }))
      .sort((a, b) => {
        const aDone = a.item.status === 'done' ? 1 : 0;
        const bDone = b.item.status === 'done' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        if (a.dday.isUrgent !== b.dday.isUrgent) return a.dday.isUrgent ? -1 : 1;
        if (a.dday.diffDays !== b.dday.diffDays) return a.dday.diffDays - b.dday.diffDays;
        const priRank = { high: 0, medium: 1, low: 2 };
        return (priRank[a.item.priority] ?? 1) - (priRank[b.item.priority] ?? 1);
      });

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="assign-empty-state">
          <div style="font-size: 30px; margin-bottom: 8px;">📋</div>
          <h3>${totalCount === 0 ? '등록된 과제가 아직 없습니다' : '조건에 맞는 과제가 없습니다'}</h3>
          <p>${totalCount === 0 ? '상단 [+ 새 과제 추가] 버튼으로 마감일과 과제를 등록하고 AI 단계별 계획을 받아보세요.' : '다른 필터를 선택하거나 검색어를 지워보세요.'}</p>
          ${totalCount === 0 ? '<button id="btn-empty-add-assignment" class="btn btn-primary" type="button">+ 첫 과제 추가하기</button>' : ''}
        </div>
      `;
      return;
    }

    listEl.innerHTML = `
      <div class="assign-cards-list">
        ${filtered
          .map(({ item, dday }) => {
            const subj = state.subjects.find((s) => s.id === item.subjectId);
            const subjLabel = subj ? formatSubjectDisplay(subj) : item.subjectName || '기타 과목';
            const subjColor = subj ? getSubjectBgHex(subj) : item.subjectColor || '#059669';
            const isDone = item.status === 'done';
            const subtasks = Array.isArray(item.subtasks) ? item.subtasks : [];
            const subDone = subtasks.filter((st) => st.done).length;
            const subPct = subtasks.length > 0 ? Math.round((subDone / subtasks.length) * 100) : 0;
            const isBusy = assignState.busySubtaskId === item.id;

            const statusOptions = Object.keys(ASSIGN_STATUS_LABELS)
              .map(
                (k) =>
                  `<option value="${k}" ${item.status === k ? 'selected' : ''}>${ASSIGN_STATUS_LABELS[k]}</option>`
              )
              .join('');

            return `
              <article class="assign-card ${isDone ? 'is-done' : ''} ${dday.isUrgent ? 'is-urgent' : ''} ${dday.isOverdue ? 'is-overdue' : ''}" data-assign-id="${Markdown.escapeHtml(item.id)}">
                <div class="assign-card-top">
                  <div class="assign-card-title-wrap">
                    <input
                      type="checkbox"
                      class="assign-complete-chk"
                      data-assign-toggle-done="${Markdown.escapeHtml(item.id)}"
                      ${isDone ? 'checked' : ''}
                      aria-label="${Markdown.escapeHtml(item.title)} 완료 표시"
                    />
                    <div class="assign-card-head-text">
                      <div class="assign-badges-row">
                        <span class="assign-dday-badge ${dday.badgeClass}">${Markdown.escapeHtml(dday.label)}</span>
                        <span class="assign-subject-pill">
                          <span class="subject-dot" style="background: ${Markdown.escapeHtml(subjColor)}; width: 8px; height: 8px;"></span>
                          ${Markdown.escapeHtml(subjLabel)}
                        </span>
                        <span class="assign-type-pill">${Markdown.escapeHtml(item.type || '기타')}</span>
                        <span class="assign-priority-pill ${item.priority || 'medium'}">우선순위: ${ASSIGN_PRIORITY_LABELS[item.priority] || '보통'}</span>
                      </div>
                      <h3 class="assign-card-title">${Markdown.escapeHtml(item.title)}</h3>
                      <div class="assign-card-due">마감일: ${Markdown.escapeHtml(item.dueDate || '미정')}</div>
                    </div>
                  </div>

                  <div class="assign-card-controls">
                    <select class="form-select assign-status-select" data-assign-status="${Markdown.escapeHtml(item.id)}" aria-label="진행 단계 변경">
                      ${statusOptions}
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm" data-assign-edit="${Markdown.escapeHtml(item.id)}" title="과제 수정">수정</button>
                    <button type="button" class="btn btn-danger btn-sm" data-assign-delete="${Markdown.escapeHtml(item.id)}" title="과제 삭제">삭제</button>
                  </div>
                </div>

                ${item.memo ? `<div class="assign-card-memo">${Markdown.escapeHtml(item.memo)}</div>` : ''}

                ${
                  subtasks.length > 0
                    ? `
                  <div class="assign-subtasks-box">
                    <div class="assign-subtasks-head">
                      <span>📌 세부 실행 체크리스트 (${subDone}/${subtasks.length} 완료 · ${subPct}%)</span>
                    </div>
                    <div class="storage-progress-track" style="height: 5px; margin-bottom: 8px;">
                      <div class="quota-bar-fill ok" style="width: ${subPct}%;"></div>
                    </div>
                    <div class="assign-subtasks-list">
                      ${subtasks
                        .map(
                          (st, sIdx) => `
                        <label class="assign-subtask-item ${st.done ? 'checked' : ''}">
                          <input type="checkbox" data-assign-subtask="${Markdown.escapeHtml(item.id)}" data-subtask-idx="${sIdx}" ${st.done ? 'checked' : ''} />
                          <span>${Markdown.escapeHtml(st.text)}</span>
                        </label>
                      `
                        )
                        .join('')}
                    </div>
                  </div>
                `
                    : ''
                }

                <div class="assign-card-footer">
                  <button type="button" class="btn btn-secondary btn-sm" data-assign-gen-subtasks="${Markdown.escapeHtml(item.id)}" ${isBusy ? 'disabled' : ''}>
                    ${isBusy ? '✨ AI 단계별 계획 생성 중...' : subtasks.length > 0 ? '✨ AI 단계별 계획 다시 생성' : '✨ AI 단계별 계획 생성'}
                  </button>
                  <button type="button" class="btn btn-primary btn-sm" data-assign-open-tutor="${Markdown.escapeHtml(item.id)}">
                    🤖 AI 튜터에서 이어서 작성
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function bindAssignmentEvents() {
    const btnOpenNewAssign = $('btn-open-new-assignment');
    if (btnOpenNewAssign) {
      btnOpenNewAssign.addEventListener('click', () => openAssignmentModal(null));
    }
    const assignForm = $('assignment-form');
    if (assignForm) {
      assignForm.addEventListener('submit', handleAssignmentFormSubmit);
    }
    const assignFilterPills = $('assignments-filter-pills');
    if (assignFilterPills) {
      assignFilterPills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-assign-filter]');
        if (!btn) return;
        assignState.filterMode = btn.dataset.assignFilter || 'all';
        renderAssignmentsWorkspace();
      });
    }
    const assignSubjFilter = $('assign-filter-subject');
    if (assignSubjFilter) {
      assignSubjFilter.addEventListener('change', () => {
        assignState.subjectFilter = assignSubjFilter.value || 'all';
        renderAssignmentsWorkspace();
      });
    }
    const assignSearchEl = $('assign-search-input');
    if (assignSearchEl) {
      assignSearchEl.addEventListener('input', () => {
        assignState.searchQuery = assignSearchEl.value;
        renderAssignmentsWorkspace();
      });
    }
    const assignListScroll = $('assignments-list-scroll');
    if (assignListScroll) {
      assignListScroll.addEventListener('click', (e) => {
        if (e.target.closest('#btn-empty-add-assignment')) {
          openAssignmentModal(null);
          return;
        }
        const editBtn = e.target.closest('[data-assign-edit]');
        if (editBtn) {
          openAssignmentModal(editBtn.dataset.assignEdit);
          return;
        }
        const delBtn = e.target.closest('[data-assign-delete]');
        if (delBtn) {
          const aid = delBtn.dataset.assignDelete;
          const list = Storage.getAssignments();
          const target = list.find((a) => a.id === aid);
          if (!target) return;
          openConfirmModal('과제 삭제 확인', `"${target.title}" 과제를 삭제할까요?`, () => {
            const next = Storage.getAssignments().filter((a) => a.id !== aid);
            Storage.saveAssignments(next);
            updateAssignmentNavBadge();
            renderAssignmentsWorkspace();
            showToast('과제가 삭제되었습니다.');
          });
          return;
        }
        const subBtn = e.target.closest('[data-assign-gen-subtasks]');
        if (subBtn) {
          handleGenerateAssignmentSubtasks(subBtn.dataset.assignGenSubtasks);
          return;
        }
        const tutorBtn = e.target.closest('[data-assign-open-tutor]');
        if (tutorBtn) {
          continueAssignmentInTutor(tutorBtn.dataset.assignOpenTutor);
        }
      });

      assignListScroll.addEventListener('change', (e) => {
        const doneChk = e.target.closest('[data-assign-toggle-done]');
        if (doneChk) {
          const aid = doneChk.dataset.assignToggleDone;
          const list = Storage.getAssignments().slice();
          const target = list.find((a) => a.id === aid);
          if (!target) return;
          target.status = doneChk.checked ? 'done' : 'in_progress';
          target.updatedAt = Date.now();
          Storage.saveAssignments(list);
          updateAssignmentNavBadge();
          renderAssignmentsWorkspace();
          return;
        }
        const statusSel = e.target.closest('[data-assign-status]');
        if (statusSel) {
          const aid = statusSel.dataset.assignStatus;
          const list = Storage.getAssignments().slice();
          const target = list.find((a) => a.id === aid);
          if (!target) return;
          target.status = statusSel.value;
          target.updatedAt = Date.now();
          Storage.saveAssignments(list);
          updateAssignmentNavBadge();
          renderAssignmentsWorkspace();
          return;
        }
        const subChk = e.target.closest('[data-assign-subtask]');
        if (subChk) {
          const aid = subChk.dataset.assignSubtask;
          const sIdx = Number(subChk.dataset.subtaskIdx);
          const list = Storage.getAssignments().slice();
          const target = list.find((a) => a.id === aid);
          if (!target || !Array.isArray(target.subtasks) || !target.subtasks[sIdx]) return;
          target.subtasks[sIdx].done = subChk.checked;
          if (target.subtasks.every((s) => s.done)) {
            target.status = 'review';
          }
          target.updatedAt = Date.now();
          Storage.saveAssignments(list);
          updateAssignmentNavBadge();
          renderAssignmentsWorkspace();
        }
      });
    }
  }

  // =========================================================================
  // Handwriting & Formula Canvas Pad + AI Coaching Diagnostic
  // =========================================================================
  const hwState = {
    open: false,
    color: 'auto', // 'auto' | '#2563eb' | '#dc2626' | '#eab308'
    highlight: false,
    width: 4,
    eraser: false,
    spenMode: 'hold', // 'hold' (누르는 동안 지우개) | 'toggle' (한 번 눌러 전환)
    spenHoldErasing: false,
    spenPrevBarrelDown: false,
    spenOnly: false, // Palm Rejection: ignore touch when true
    grid: 'grid', // 'blank' | 'grid' | 'lined'
    drawing: false,
    hasInk: false,
    undoStack: [],
    lastX: 0,
    lastY: 0,
    coachingBusy: false,
    loadedNoteId: null,
  };

  function isStylusBarrelButtonPressed(e) {
    if (!e || e.pointerType !== 'pen') return false;
    const btns = Number(e.buttons || 0);
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      return btns === 2 || btns === 32 || (btns & 2) !== 0 || (btns & 32) !== 0;
    }
    return (
      btns === 2 ||
      btns === 32 ||
      (btns & 2) !== 0 ||
      (btns & 32) !== 0 ||
      (e.type === 'pointerdown' && (e.button === 2 || e.button === 5))
    );
  }

  function isEffectiveEraser() {
    return Boolean(hwState.eraser || hwState.spenHoldErasing);
  }

  function updateHwEraserUI() {
    const eraserBtn = $('btn-hw-eraser');
    const stage = $('hw-canvas-stage');
    const statusEl = $('hw-save-status');
    const active = isEffectiveEraser();
    if (eraserBtn) {
      eraserBtn.classList.toggle('active', active);
      eraserBtn.classList.toggle('spen-eraser-active', Boolean(hwState.spenHoldErasing));
      eraserBtn.textContent = hwState.spenHoldErasing ? '지우개 (S펜)' : '지우개';
    }
    if (stage) {
      stage.classList.toggle('eraser-mode', active);
    }
    if (statusEl && hwState.spenHoldErasing) {
      statusEl.textContent = '✨ S펜 측면 버튼 지우개 활성 중 (떼면 펜으로 자동 복귀)';
    }
    if (!active) {
      const ring = $('hw-eraser-cursor');
      if (ring) ring.classList.add('hidden');
    }
  }

  function ensureEraserCursorEl() {
    let ring = $('hw-eraser-cursor');
    if (!ring) {
      const stage = $('hw-canvas-stage');
      if (!stage) return null;
      ring = document.createElement('div');
      ring.id = 'hw-eraser-cursor';
      ring.className = 'hw-eraser-cursor hidden';
      ring.setAttribute('aria-hidden', 'true');
      stage.appendChild(ring);
    }
    return ring;
  }

  function updateEraserHoverRing(pos) {
    const ring = ensureEraserCursorEl();
    if (!ring) return;
    if (!isEffectiveEraser() || !pos) {
      ring.classList.add('hidden');
      return;
    }
    const size = Math.max(14, Math.round(hwState.width * 3.5));
    ring.style.width = `${size}px`;
    ring.style.height = `${size}px`;
    ring.style.left = `${pos.x}px`;
    ring.style.top = `${pos.y}px`;
    ring.classList.remove('hidden');
  }

  function getResolvedHwStrokeColor() {
    if (hwState.color !== 'auto') return hwState.color;
    return document.documentElement.getAttribute('data-theme') === 'dark' ? '#f8fafc' : '#0f172a';
  }

  function resizeHandwritingCanvas(preserveInk) {
    const canvas = $('handwriting-canvas');
    const stage = $('hw-canvas-stage');
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const cssW = Math.max(280, Math.floor(rect.width || stage.clientWidth || 560));
    const cssH = Math.max(260, Math.floor(rect.height || 320));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let snapshot = null;
    if (preserveInk && canvas.width > 0 && canvas.height > 0 && hwState.hasInk) {
      snapshot = canvas.toDataURL('image/png');
    }

    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (snapshot) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, cssW, cssH);
        };
        img.src = snapshot;
      }
    }
  }

  function drawDataUrlOnCanvas(dataUrl) {
    const canvas = $('handwriting-canvas');
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cssW, cssH);
    if (!dataUrl) {
      hwState.hasInk = false;
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, cssW, cssH);
      hwState.hasInk = true;
    };
    img.src = dataUrl;
  }

  function pushHwUndoSnapshot() {
    const canvas = $('handwriting-canvas');
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;
    hwState.undoStack.push({
      dataUrl: hwState.hasInk ? canvas.toDataURL('image/png') : null,
      hasInk: hwState.hasInk,
    });
    if (hwState.undoStack.length > 25) {
      hwState.undoStack.shift();
    }
  }

  function saveCurrentHandwriting() {
    const note = getActiveNote();
    const canvas = $('handwriting-canvas');
    if (!note || !canvas) return;
    if (!hwState.hasInk) {
      Storage.deleteNoteCanvas(note.id);
    } else {
      Storage.saveNoteCanvas(note.id, {
        dataUrl: canvas.toDataURL('image/png'),
        grid: hwState.grid,
      });
    }
    const statusEl = $('hw-save-status');
    if (statusEl) statusEl.textContent = '손글씨 필기가 자동 저장되었습니다 ✓';
  }

  function applyHwGridClass() {
    const stage = $('hw-canvas-stage');
    if (!stage) return;
    stage.classList.remove('grid-blank', 'grid-grid', 'grid-lined');
    stage.classList.add(`grid-${hwState.grid}`);
    document.querySelectorAll('[data-hw-grid]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.hwGrid === hwState.grid);
    });
  }

  function loadHandwritingForNote(note) {
    const wrap = $('handwriting-pad-wrap');
    const toggleBtn = $('btn-toggle-handwriting');
    if (!wrap) return;
    hwState.undoStack = [];
    hwState.loadedNoteId = note ? note.id : null;
    const saved = note ? Storage.getNoteCanvas(note.id) : null;

    if (saved && saved.grid) {
      hwState.grid = saved.grid;
    }
    applyHwGridClass();

    const shouldShow = hwState.open || Boolean(saved && saved.dataUrl);
    hwState.open = shouldShow;
    wrap.classList.toggle('hidden', !shouldShow);
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', shouldShow);
      toggleBtn.setAttribute('aria-pressed', String(shouldShow));
    }

    if (shouldShow) {
      requestAnimationFrame(() => {
        resizeHandwritingCanvas(false);
        if (saved && saved.dataUrl) {
          drawDataUrlOnCanvas(saved.dataUrl);
        } else {
          hwState.hasInk = false;
        }
      });
    } else {
      hwState.hasInk = Boolean(saved && saved.dataUrl);
    }
  }

  function toggleHandwritingPad(forceOpen) {
    const next = typeof forceOpen === 'boolean' ? forceOpen : !hwState.open;
    hwState.open = next;
    const wrap = $('handwriting-pad-wrap');
    const toggleBtn = $('btn-toggle-handwriting');
    if (wrap) wrap.classList.toggle('hidden', !next);
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', next);
      toggleBtn.setAttribute('aria-pressed', String(next));
    }
    if (next) {
      requestAnimationFrame(() => {
        resizeHandwritingCanvas(false);
        const note = getActiveNote();
        const saved = note ? Storage.getNoteCanvas(note.id) : null;
        if (saved && saved.dataUrl) {
          drawDataUrlOnCanvas(saved.dataUrl);
        }
      });
    }
  }

  function exportHighContrastCanvasDataUrl() {
    const note = getActiveNote();
    const canvas = $('handwriting-canvas');
    if (!hwState.hasInk || !canvas || canvas.width === 0 || canvas.height === 0) {
      const saved = note ? Storage.getNoteCanvas(note.id) : null;
      return saved && saved.dataUrl ? saved.dataUrl : null;
    }

    const w = canvas.width;
    const h = canvas.height;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return canvas.toDataURL('image/png');

    // Fill pure white background for optimal OCR contrast
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, w, h);

    // Draw original strokes onto temporary transparent canvas to remap bright dark-mode strokes to #111827
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (tctx) {
      tctx.drawImage(canvas, 0, 0);
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        const imgData = tctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 20 && d[i] > 195 && d[i + 1] > 195 && d[i + 2] > 195) {
            d[i] = 17;
            d[i + 1] = 24;
            d[i + 2] = 39;
          }
        }
        tctx.putImageData(imgData, 0, 0);
      }
      octx.drawImage(tmp, 0, 0);
    }
    return off.toDataURL('image/png');
  }

  function renderCoachingCard(note) {
    const card = $('handwriting-coaching-card');
    const body = $('handwriting-coaching-body');
    const meta = $('hw-coach-meta');
    if (!card || !body) return;

    if (!note || !note.coachingResult || !note.coachingResult.content) {
      card.classList.add('hidden');
      body.innerHTML = '';
      return;
    }

    card.classList.remove('hidden');
    if (meta) {
      meta.textContent = formatTimeAgo(note.coachingResult.updatedAt || Date.now());
    }
    body.innerHTML = Markdown.render(note.coachingResult.content);
  }

  async function handleAnalyzeHandwritingCoaching() {
    const note = getActiveNote();
    const subject = getActiveSubject();
    if (!note || !subject || hwState.coachingBusy) return;

    const canvasBase64 = exportHighContrastCanvasDataUrl();
    const noteText = String(note.content || '').trim();
    if (!canvasBase64 && !noteText) {
      showToast('먼저 손글씨 캔버스에 풀이를 적거나 텍스트 노트에 문제를 입력해 주세요.', 'info');
      if (!hwState.open) toggleHandwritingPad(true);
      return;
    }

    const apiKey = ensureApiKeyOrPrompt();
    if (!apiKey) return;

    const topBtn = $('btn-analyze-handwriting');
    const botBtn = $('btn-analyze-handwriting-bottom');
    const setBusyUI = (busy) => {
      hwState.coachingBusy = busy;
      [topBtn, botBtn].forEach((b) => {
        if (!b) return;
        b.disabled = busy;
        b.textContent = busy ? '🧠 필기·풀이 분석 중...' : '🧠 풀이 분석 & 막힌 부분 도움받기';
      });
    };

    setBusyUI(true);
    const card = $('handwriting-coaching-card');
    const body = $('handwriting-coaching-body');
    if (card && body) {
      card.classList.remove('hidden');
      body.innerHTML = `<div class="loading-card"><div class="spinner"></div><div><strong>AI가 손글씨 필기와 풀이 과정을 분석하고 있어요...</strong><p style="margin:4px 0 0;font-size:12.5px;color:var(--text-muted);">필기 인식 요약 → 막힌 지점 진단 → 다음 한 단계 힌트를 준비 중입니다.</p></div></div>`;
    }

    try {
      const reply = await Gemini.analyzeHandwritingCoaching({
        apiKey,
        model: Storage.getModel(),
        subject,
        noteTitle: note.title,
        noteContent: noteText,
        canvasBase64,
        isGeneral: isGeneralTrack(),
      });

      note.coachingResult = {
        content: reply,
        updatedAt: Date.now(),
        hadCanvas: Boolean(canvasBase64),
      };

      // Sync to 1:1 AI Tutor chat history so the student can immediately ask follow-up questions
      note.chatHistory = Array.isArray(note.chatHistory) ? note.chatHistory : [];
      note.chatHistory.push({
        id: generateId('msg'),
        role: 'user',
        text: `[✍️ 손글씨·풀이 막힘 진단 요청] ${note.title || formatSubjectDisplay(subject)}${canvasBase64 ? ' (손글씨 필기 이미지 포함)' : ''}`,
        timestamp: Date.now(),
      });
      note.chatHistory.push({
        id: generateId('msg'),
        role: 'model',
        text: reply,
        timestamp: Date.now() + 1,
      });

      await persistNote(note, true);
      renderCoachingCard(note);
      renderAiPanel();
      showToast('AI 풀이 진단 & 단계별 힌트가 생성되었습니다. 1:1 튜터에서도 이어서 질문할 수 있어요!', 'success');
    } catch (err) {
      console.error(err);
      renderCoachingCard(note);
      showToast(err.message || '풀이 분석 중 오류가 발생했습니다.', 'error');
    } finally {
      setBusyUI(false);
    }
  }

  function bindHandwritingEvents() {
    const toggleBtn = $('btn-toggle-handwriting');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => toggleHandwritingPad());
    }

    const analyzeTop = $('btn-analyze-handwriting');
    const analyzeBot = $('btn-analyze-handwriting-bottom');
    if (analyzeTop) analyzeTop.addEventListener('click', handleAnalyzeHandwritingCoaching);
    if (analyzeBot) analyzeBot.addEventListener('click', handleAnalyzeHandwritingCoaching);

    const openTutorBtn = $('btn-hw-open-tutor');
    if (openTutorBtn) {
      openTutorBtn.addEventListener('click', () => {
        state.activeAiTab = 'chat';
        renderAiPanel();
        setMobilePane('ai');
        setTimeout(() => {
          const chatInput = $('chat-input');
          if (chatInput) chatInput.focus();
        }, 60);
      });
    }

    const closeCoachBtn = $('btn-hw-close-coach');
    if (closeCoachBtn) {
      closeCoachBtn.addEventListener('click', () => {
        const card = $('handwriting-coaching-card');
        if (card) card.classList.add('hidden');
      });
    }

    document.querySelectorAll('[data-hw-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hwState.eraser = false;
        hwState.color = btn.dataset.hwColor || 'auto';
        hwState.highlight = btn.dataset.hwHighlight === 'true';
        document.querySelectorAll('[data-hw-color]').forEach((b) => b.classList.toggle('active', b === btn));
        $('btn-hw-eraser')?.classList.remove('active');
      });
    });

    document.querySelectorAll('[data-hw-width]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hwState.width = Number(btn.dataset.hwWidth) || 4;
        document.querySelectorAll('[data-hw-width]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const eraserBtn = $('btn-hw-eraser');
    if (eraserBtn) {
      eraserBtn.addEventListener('click', () => {
        hwState.eraser = !hwState.eraser;
        hwState.spenHoldErasing = false;
        updateHwEraserUI();
      });
    }

    const spenModeSelect = $('select-hw-spen-mode');
    if (spenModeSelect) {
      spenModeSelect.addEventListener('change', () => {
        hwState.spenMode = spenModeSelect.value === 'toggle' ? 'toggle' : 'hold';
        hwState.spenHoldErasing = false;
        hwState.spenPrevBarrelDown = false;
        updateHwEraserUI();
        showToast(
          hwState.spenMode === 'toggle'
            ? 'S펜 버튼: 공중에서 한 번 누르면 펜 ↔ 지우개가 전환됩니다.'
            : 'S펜 버튼: 누르는 동안만 임시 지우개로 동작합니다.'
        );
      });
    }

    const spenOnlyBtn = $('btn-hw-spen-only');
    if (spenOnlyBtn) {
      spenOnlyBtn.addEventListener('click', () => {
        hwState.spenOnly = !hwState.spenOnly;
        spenOnlyBtn.classList.toggle('active', hwState.spenOnly);
        spenOnlyBtn.setAttribute('aria-pressed', String(hwState.spenOnly));
        showToast(
          hwState.spenOnly
            ? '✋ 손가락 터치 차단(S펜 전용)이 켜졌습니다.'
            : '손가락 터치 + S펜 모두 입력 가능 모드로 전환되었습니다.'
        );
      });
    }

    const undoBtn = $('btn-hw-undo');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if (hwState.undoStack.length === 0) return;
        const prev = hwState.undoStack.pop();
        drawDataUrlOnCanvas(prev.dataUrl);
        hwState.hasInk = Boolean(prev.hasInk);
        setTimeout(saveCurrentHandwriting, 40);
      });
    }

    const clearBtn = $('btn-hw-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        const canvas = $('handwriting-canvas');
        if (!canvas) return;
        pushHwUndoSnapshot();
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        hwState.hasInk = false;
        saveCurrentHandwriting();
      });
    }

    document.querySelectorAll('[data-hw-grid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hwState.grid = btn.dataset.hwGrid || 'grid';
        applyHwGridClass();
        saveCurrentHandwriting();
      });
    });

    const canvas = $('handwriting-canvas');
    const stage = $('hw-canvas-stage');
    if (stage) {
      stage.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    if (canvas) {
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        };
      };

      const finishStroke = (e) => {
        if (hwState.drawing) {
          hwState.drawing = false;
          saveCurrentHandwriting();
        }
        if (hwState.spenMode === 'hold' && (!e || !isStylusBarrelButtonPressed(e))) {
          if (hwState.spenHoldErasing) {
            hwState.spenHoldErasing = false;
            updateHwEraserUI();
          }
        }
      };

      canvas.addEventListener('pointerdown', (e) => {
        // Palm Rejection: ignore finger/palm touch when S-Pen-only mode is active
        if (hwState.spenOnly && e.pointerType === 'touch') return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        const isPen = e.pointerType === 'pen';
        const barrelPressed = isStylusBarrelButtonPressed(e);

        if (isPen) {
          if (hwState.spenMode === 'toggle' && barrelPressed) {
            // Hover or press click with barrel button toggles Pen <-> Eraser
            if (e.pressure === 0) {
              e.preventDefault();
              hwState.eraser = !hwState.eraser;
              updateHwEraserUI();
              updateEraserHoverRing(getPos(e));
              return;
            }
          } else if (hwState.spenMode === 'hold') {
            hwState.spenHoldErasing = barrelPressed;
            updateHwEraserUI();
          }
        }

        // Strict contact verification: do not start drawing if stylus is hovering with 0 pressure and 0 buttons
        if (isPen && e.pressure === 0 && Number(e.buttons || 0) === 0) {
          return;
        }

        e.preventDefault();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        pushHwUndoSnapshot();
        hwState.drawing = true;
        const pos = getPos(e);
        hwState.lastX = pos.x;
        hwState.lastY = pos.y;
        updateEraserHoverRing(pos);

        const erasing = isEffectiveEraser();
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
          ctx.globalAlpha = erasing ? 1 : hwState.highlight ? 0.35 : 1;
          ctx.fillStyle = getResolvedHwStrokeColor();
          const r = (erasing ? hwState.width * 3.5 : hwState.highlight ? hwState.width * 3 : hwState.width) / 2;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          hwState.hasInk = true;
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        if (hwState.spenOnly && e.pointerType === 'touch') return;
        const pos = getPos(e);
        const isPen = e.pointerType === 'pen';
        const barrelNow = isStylusBarrelButtonPressed(e);

        if (!hwState.drawing) {
          // Hover state (stylus hovering above screen or mouse moving)
          if (isPen) {
            if (hwState.spenMode === 'toggle') {
              if (barrelNow && !hwState.spenPrevBarrelDown && e.pressure === 0) {
                hwState.eraser = !hwState.eraser;
                updateHwEraserUI();
              }
              hwState.spenPrevBarrelDown = barrelNow;
            } else {
              if (hwState.spenHoldErasing !== barrelNow) {
                hwState.spenHoldErasing = barrelNow;
                updateHwEraserUI();
              }
            }
          }
          updateEraserHoverRing(pos);
          return;
        }

        // Strict contact guard: never draw/erase when hovering with 0 pressure & 0 buttons
        const hasContact = isPen ? e.pressure > 0 || Number(e.buttons || 0) > 0 : Number(e.buttons || 0) > 0;
        if (!hasContact) {
          finishStroke(e);
          updateEraserHoverRing(pos);
          return;
        }

        if (isPen && hwState.spenMode === 'hold' && hwState.spenHoldErasing !== barrelNow) {
          hwState.spenHoldErasing = barrelNow;
          updateHwEraserUI();
        }

        e.preventDefault();
        updateEraserHoverRing(pos);
        const erasing = isEffectiveEraser();
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
          ctx.globalAlpha = erasing ? 1 : hwState.highlight ? 0.35 : 1;
          ctx.strokeStyle = getResolvedHwStrokeColor();
          const pressureFactor = isPen && e.pressure > 0 ? 0.65 + e.pressure * 0.7 : 1;
          ctx.lineWidth = (erasing ? hwState.width * 3.5 : hwState.highlight ? hwState.width * 3 : hwState.width) * pressureFactor;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(hwState.lastX, hwState.lastY);
          ctx.lineTo(pos.x, pos.y);
          ctx.stroke();
          ctx.restore();
          hwState.hasInk = true;
        }
        hwState.lastX = pos.x;
        hwState.lastY = pos.y;
      });

      canvas.addEventListener('pointerup', finishStroke);
      canvas.addEventListener('pointercancel', finishStroke);
      canvas.addEventListener('pointerleave', () => {
        hwState.spenPrevBarrelDown = false;
        const ring = $('hw-eraser-cursor');
        if (ring) ring.classList.add('hidden');
      });
    }
  }

  function bindEvents() {
    bindAssignmentEvents();
    bindHandwritingEvents();

    // Smooth horizontal mouse-wheel scrolling for PC header utility bar when narrow
    const headerRightEl = document.querySelector('.header-right');
    if (headerRightEl) {
      headerRightEl.addEventListener(
        'wheel',
        (e) => {
          if (window.innerWidth > 1150 && headerRightEl.scrollWidth > headerRightEl.clientWidth && e.deltaY !== 0) {
            headerRightEl.scrollLeft += e.deltaY;
            e.preventDefault();
          }
        },
        { passive: false }
      );
    }
    // Unified Subject Settings Dropdown (Switch · Edit · Delete · Add)
    const btnSubjectSwitcher = $('btn-subject-switcher');
    const subjectSwitcherMenu = $('subject-switcher-menu');
    if (btnSubjectSwitcher && subjectSwitcherMenu) {
      btnSubjectSwitcher.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSubjectSwitcher();
      });

      subjectSwitcherMenu.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-switch-edit-subject]');
        if (editBtn) {
          e.stopPropagation();
          const targetId = editBtn.dataset.switchEditSubject;
          toggleSubjectSwitcher(false);
          openModal('subject-modal');
          startEditSubject(targetId);
          return;
        }
        const delBtn = e.target.closest('[data-switch-delete-subject]');
        if (delBtn) {
          e.stopPropagation();
          const targetId = delBtn.dataset.switchDeleteSubject;
          toggleSubjectSwitcher(false);
          requestDeleteSubject(targetId);
          return;
        }
        const subjBtn = e.target.closest('[data-switch-subject-id]');
        if (subjBtn) {
          const targetId = subjBtn.dataset.switchSubjectId;
          toggleSubjectSwitcher(false);
          if (targetId && targetId !== state.activeSubjectId) {
            selectSubject(targetId);
          }
          return;
        }
        const bulkAddBtn = e.target.closest('[data-switch-bulk-add]');
        if (bulkAddBtn) {
          toggleSubjectSwitcher(false);
          openBulkSubjectModal();
          return;
        }
        const addBtn = e.target.closest('[data-switch-add-subject]');
        if (addBtn) {
          toggleSubjectSwitcher(false);
          openSubjectManagerModal();
          setTimeout(() => {
            const nameInput = $('input-subject-name');
            if (nameInput) nameInput.focus();
          }, 60);
        }
      });

      document.addEventListener('click', (e) => {
        if (subjectSwitcherMenu.classList.contains('hidden')) return;
        if (!subjectSwitcherMenu.contains(e.target) && !btnSubjectSwitcher.contains(e.target)) {
          toggleSubjectSwitcher(false);
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !subjectSwitcherMenu.classList.contains('hidden')) {
          toggleSubjectSwitcher(false);
          btnSubjectSwitcher.focus();
        }
      });
    }
    $('subject-form').addEventListener('submit', handleSubjectFormSubmit);
    $('btn-cancel-edit-subject').addEventListener('click', resetSubjectForm);

    const presetChipsEl = $('subject-preset-chips');
    if (presetChipsEl) {
      presetChipsEl.addEventListener('click', (e) => {
        const gradeBtn = e.target.closest('[data-preset-grade]');
        if (gradeBtn) {
          activePresetGradeFilter = gradeBtn.dataset.presetGrade || 'all';
          renderSubjectPresetChips($('input-subject-name').value.trim(), false);
          return;
        }
        const presetBtn = e.target.closest('[data-preset-name]');
        if (presetBtn) {
          const pName = presetBtn.dataset.presetName;
          const pCat = presetBtn.dataset.presetCat || 'auto';
          const pBg = presetBtn.dataset.presetBg || '#059669';
          const pLevel = presetBtn.dataset.presetLevel || '';
          $('input-subject-name').value = pName;
          $('select-subject-category').value = pCat;
          if (pLevel && $('select-subject-level')) {
            $('select-subject-level').value = pLevel;
          }
          state.selectedSubjectBg = pBg;
          renderSubjectPresetChips(pName, false);
          renderColorSwatches();
          return;
        }
        const customBtn = e.target.closest('[data-preset-custom]');
        if (customBtn) {
          const nameInput = $('input-subject-name');
          if (!state.editingSubjectId) {
            nameInput.value = '';
            $('select-subject-category').value = 'auto';
          }
          renderSubjectPresetChips('', true);
          nameInput.focus();
        }
      });
    }

    $('input-subject-color-picker').addEventListener('input', (e) => {
      state.selectedSubjectBg = e.target.value;
      renderColorSwatches();
    });

    $('input-subject-name').addEventListener('input', updateSubjectColorPreview);
    $('select-subject-level').addEventListener('change', updateSubjectColorPreview);

    ['subject-pastel-swatches', 'subject-vivid-swatches'].forEach((id) => {
      $(id).addEventListener('click', (e) => {
        const btn = e.target.closest('[data-bg-hex]');
        if (btn) {
          state.selectedSubjectBg = btn.dataset.bgHex;
          renderColorSwatches();
        }
      });
    });

    $('subject-manager-list').addEventListener('click', (e) => {
      if (bulkDeleteMode) {
        const cb = e.target.closest('[data-bulk-del-id]');
        if (cb) {
          const sid = cb.dataset.bulkDelId;
          if (cb.checked) bulkDeleteSelectedIds.add(sid);
          else bulkDeleteSelectedIds.delete(sid);
          cb.closest('.subject-manager-item')?.classList.toggle('bulk-selected', cb.checked);
          updateBulkDeleteBar();
          return;
        }
        const row = e.target.closest('.subject-manager-item');
        if (row) {
          const rowCb = row.querySelector('[data-bulk-del-id]');
          if (rowCb) {
            rowCb.checked = !rowCb.checked;
            const sid = rowCb.dataset.bulkDelId;
            if (rowCb.checked) bulkDeleteSelectedIds.add(sid);
            else bulkDeleteSelectedIds.delete(sid);
            row.classList.toggle('bulk-selected', rowCb.checked);
            updateBulkDeleteBar();
          }
        }
        return;
      }
      const upBtn = e.target.closest('[data-move-subject-up]');
      if (upBtn) {
        moveSubjectOrder(upBtn.dataset.moveSubjectUp, -1);
        return;
      }
      const downBtn = e.target.closest('[data-move-subject-down]');
      if (downBtn) {
        moveSubjectOrder(downBtn.dataset.moveSubjectDown, 1);
        return;
      }
      const editBtn = e.target.closest('[data-edit-subject]');
      if (editBtn) {
        startEditSubject(editBtn.dataset.editSubject);
        return;
      }
      const delBtn = e.target.closest('[data-delete-subject]');
      if (delBtn) {
        requestDeleteSubject(delBtn.dataset.deleteSubject);
      }
    });

    // Bulk Subject Select & Bulk Delete Controls
    const btnSidebarBulkAdd = $('btn-sidebar-bulk-add');
    if (btnSidebarBulkAdd) {
      btnSidebarBulkAdd.addEventListener('click', () => {
        closeMobileSidebar();
        openBulkSubjectModal();
      });
    }
    const btnSidebarBulkDel = $('btn-sidebar-bulk-delete');
    if (btnSidebarBulkDel) {
      btnSidebarBulkDel.addEventListener('click', () => {
        closeMobileSidebar();
        openSubjectManagerModal();
        setBulkDeleteMode(true);
      });
    }
    const btnModalBulkAdd = $('btn-modal-bulk-add');
    if (btnModalBulkAdd) {
      btnModalBulkAdd.addEventListener('click', () => {
        closeModal('subject-modal');
        openBulkSubjectModal();
      });
    }
    const btnToggleBulkDel = $('btn-toggle-bulk-delete');
    if (btnToggleBulkDel) {
      btnToggleBulkDel.addEventListener('click', () => setBulkDeleteMode(!bulkDeleteMode));
    }
    const btnBulkDelSelectAll = $('btn-bulk-del-select-all');
    if (btnBulkDelSelectAll) {
      btnBulkDelSelectAll.addEventListener('click', () => {
        bulkDeleteSelectedIds = new Set(state.subjects.map((s) => s.id));
        renderSubjectManagerList();
      });
    }
    const btnBulkDelDeselectAll = $('btn-bulk-del-deselect-all');
    if (btnBulkDelDeselectAll) {
      btnBulkDelDeselectAll.addEventListener('click', () => {
        bulkDeleteSelectedIds = new Set();
        renderSubjectManagerList();
      });
    }
    const btnBulkDelConfirm = $('btn-bulk-del-confirm');
    if (btnBulkDelConfirm) {
      btnBulkDelConfirm.addEventListener('click', requestBulkDeleteSubjects);
    }
    const btnBulkDelCancel = $('btn-bulk-del-cancel');
    if (btnBulkDelCancel) {
      btnBulkDelCancel.addEventListener('click', () => setBulkDeleteMode(false));
    }

    const bulkTabsEl = $('bulk-subject-tabs');
    if (bulkTabsEl) {
      bulkTabsEl.addEventListener('click', (e) => {
        const tabBtn = e.target.closest('[data-bulk-tab]');
        if (!tabBtn) return;
        bulkAddActiveTab = tabBtn.dataset.bulkTab || 'all';
        renderBulkSubjectModal();
      });
    }
    const bulkSearchEl = $('bulk-subject-search');
    if (bulkSearchEl) {
      bulkSearchEl.addEventListener('input', () => {
        bulkAddSearchQuery = bulkSearchEl.value;
        renderBulkSubjectModal();
      });
    }
    const btnBulkSelectTabAll = $('btn-bulk-select-tab-all');
    if (btnBulkSelectTabAll) {
      btnBulkSelectTabAll.addEventListener('click', () => {
        const existingNames = new Set(state.subjects.map((s) => String(s.name || '').trim().toLowerCase()));
        getFilteredBulkCatalog().forEach((item) => {
          if (!existingNames.has(item.name.trim().toLowerCase())) {
            bulkAddSelectedNames.add(item.name);
          }
        });
        renderBulkSubjectModal();
      });
    }
    const btnBulkClearSel = $('btn-bulk-clear-selection');
    if (btnBulkClearSel) {
      btnBulkClearSel.addEventListener('click', () => {
        bulkAddSelectedNames = new Set();
        renderBulkSubjectModal();
      });
    }
    const bulkGridEl = $('bulk-subject-grid');
    if (bulkGridEl) {
      bulkGridEl.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-bulk-subject-name]');
        if (!cb) return;
        const sName = cb.dataset.bulkSubjectName;
        if (cb.checked) bulkAddSelectedNames.add(sName);
        else bulkAddSelectedNames.delete(sName);
        cb.closest('.bulk-subject-item')?.classList.toggle('selected', cb.checked);
        const selCount = bulkAddSelectedNames.size;
        const infoEl = $('bulk-subject-selected-info');
        const submitBtn = $('btn-bulk-add-submit');
        if (infoEl) infoEl.textContent = `${selCount}개 과목 선택됨`;
        if (submitBtn) {
          submitBtn.disabled = selCount === 0;
          submitBtn.textContent = `선택한 ${selCount}개 과목 한꺼번에 추가`;
        }
      });
    }
    const btnBulkAddSubmit = $('btn-bulk-add-submit');
    if (btnBulkAddSubmit) {
      btnBulkAddSubmit.addEventListener('click', handleBulkAddSubjects);
    }

    // Mobile drawer & pane switcher
    $('btn-mobile-menu').addEventListener('click', openMobileSidebar);
    $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);
    document.querySelectorAll('.pane-switch-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMobilePane(btn.dataset.mobileTarget));
    });

    // Theme toggle
    $('btn-toggle-theme').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // New Note & Delete Note
    $('btn-new-note').addEventListener('click', createNewNote);
    $('btn-empty-new-note').addEventListener('click', () => {
      if (!getActiveSubject()) {
        openSubjectManagerModal();
      } else {
        createNewNote();
      }
    });
    $('btn-delete-note').addEventListener('click', requestDeleteActiveNote);

    // Search notes
    $('note-search-input').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderSidebar();
    });

    // Select note (delegated)
    $('note-list').addEventListener('click', (e) => {
      const card = e.target.closest('[data-note-id]');
      if (card) selectNote(card.dataset.noteId);
    });

    // Note title / unitTag / content live auto-save + automatic Note Type recommendation
    function maybeAutoDetectNoteType(note) {
      if (!note || note.noteTypeManual || isActiveSubjectEE()) return;
      const detected = Gemini.detectNoteType(note.title, note.unitTag, note.content);
      if (detected !== note.noteType) {
        note.noteType = detected;
        renderNoteTypeChips(note);
        renderStrategyBanner();
      }
    }

    $('note-title-input').addEventListener('input', (e) => {
      const note = getActiveNote();
      if (!note) return;
      note.title = e.target.value;
      maybeAutoDetectNoteType(note);
      persistNote(note, false);
    });

    $('note-unit-input').addEventListener('input', (e) => {
      const note = getActiveNote();
      if (!note) return;
      note.unitTag = e.target.value;
      maybeAutoDetectNoteType(note);
      persistNote(note, false);
    });

    $('note-content-input').addEventListener('input', (e) => {
      const note = getActiveNote();
      if (!note) return;
      note.content = e.target.value;
      updateContextPill();
      renderEEWordCount(note);
      maybeAutoDetectNoteType(note);
      persistNote(note, false);
    });

    // Manual Note Type selection chips
    $('note-type-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-note-type]');
      if (!btn) return;
      const note = getActiveNote();
      if (!note) return;
      note.noteType = btn.dataset.noteType;
      note.noteTypeManual = true;
      renderNoteTypeChips(note);
      renderStrategyBanner();
      persistNote(note, true);
    });

    // Dynamic IB Evaluation Strategy action buttons
    $('ib-strategy-actions').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-strategy-action]');
      if (!btn) return;
      handleRunStrategyAction(btn.dataset.strategyAction);
    });

    // Editor / Preview toggle
    $('btn-mode-edit').addEventListener('click', () => {
      state.editorMode = 'edit';
      renderEditorMode(getActiveNote());
    });
    $('btn-mode-preview').addEventListener('click', () => {
      state.editorMode = 'preview';
      renderEditorMode(getActiveNote());
    });

    // File Upload Dropzone
    const dropzone = $('upload-dropzone');
    const fileInput = $('file-input');

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', (e) => {
      handleFilesUpload(e.target.files);
      fileInput.value = '';
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      handleFilesUpload(e.dataTransfer.files);
    });

    // Clipboard image paste support (Ctrl+V)
    document.addEventListener('paste', (e) => {
      const note = getActiveNote();
      if (!note) return;
      if ($('settings-modal').classList.contains('open') || $('subject-modal').classList.contains('open')) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const pastedFiles = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleFilesUpload(pastedFiles);
      }
    });

    // Attachments grid clicks
    $('attachments-grid').addEventListener('click', async (e) => {
      const removeBtn = e.target.closest('[data-remove-file]');
      if (removeBtn) {
        e.stopPropagation();
        const fileId = removeBtn.dataset.removeFile;
        const note = getActiveNote();
        if (!note) return;
        note.attachments = (note.attachments || []).filter((f) => f.id !== fileId);
        renderAttachments(note);
        updateContextPill();
        await persistNote(note, true);
        showToast('첨부 파일이 삭제되었습니다.');
        return;
      }

      const card = e.target.closest('[data-preview-file]');
      if (card) {
        openAttachmentPreview(card.dataset.previewFile);
      }
    });

    // AI Feature Tabs (delegated so dynamic Exam <-> EE tab switching works seamlessly)
    $('ai-feature-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ai-tab]');
      if (!btn) return;
      state.activeAiTab = btn.dataset.aiTab;
      renderAiPanel();
    });

    // Delegated AI Panel Interactions
    const aiPanel = $('ai-panel-content');

    aiPanel.addEventListener('click', async (e) => {
      const note = getActiveNote();
      if (!note) return;

      const exportPdfBtn = e.target.closest('[data-export-pdf]');
      if (exportPdfBtn) {
        handleExportPdf(exportPdfBtn.dataset.exportPdf, exportPdfBtn);
        return;
      }

      const exportGdocsBtn = e.target.closest('[data-export-gdocs]');
      if (exportGdocsBtn) {
        openGdocsExportModal(exportGdocsBtn.dataset.exportGdocs);
        return;
      }

      const runEeBtn = e.target.closest('[data-run-ee]');
      if (runEeBtn) {
        handleGenerateEE(runEeBtn.dataset.runEe);
        return;
      }

      const copyEeBtn = e.target.closest('[data-copy-ee]');
      if (copyEeBtn) {
        const meta = EE_PANEL_META[copyEeBtn.dataset.copyEe];
        const savedDoc = meta && note[meta.field];
        if (savedDoc && savedDoc.content) {
          try {
            await navigator.clipboard.writeText(savedDoc.content);
            showToast('EE 결과가 클립보드에 복사되었습니다.', 'success');
          } catch (_) {
            showToast('클립보드 복사에 실패했습니다.', 'error');
          }
        }
        return;
      }

      if (e.target.closest('#btn-generate-summary')) {
        handleGenerateSummary();
        return;
      }

      if (e.target.closest('#btn-copy-summary')) {
        if (note.summary && note.summary.content) {
          try {
            await navigator.clipboard.writeText(note.summary.content);
            showToast('요약 내용이 클립보드에 복사되었습니다.', 'success');
          } catch (_) {
            showToast('클립보드 복사에 실패했습니다.', 'error');
          }
        }
        return;
      }

      if (e.target.closest('#btn-generate-quiz') || e.target.closest('#btn-generate-quiz-bottom')) {
        handleGenerateQuiz();
        return;
      }

      const optBtn = e.target.closest('[data-quiz-opt]');
      if (optBtn && note.quiz && !note.quiz.graded) {
        const qId = Number(optBtn.dataset.quizQ);
        const oIdx = Number(optBtn.dataset.quizOpt);
        note.quiz.userAnswers = note.quiz.userAnswers || {};
        note.quiz.userAnswers[qId] = oIdx;
        await persistNote(note, false);
        renderAiPanel();
        return;
      }

      // Weakness Clinic interactions
      const sortBtn = e.target.closest('[data-weakness-sort]');
      if (sortBtn) {
        state.weaknessSort = sortBtn.dataset.weaknessSort;
        renderAiPanel();
        return;
      }

      if (e.target.closest('#btn-weakness-summary')) {
        handleGenerateWeaknessSummary();
        return;
      }

      if (e.target.closest('#btn-weakness-quiz')) {
        handleGenerateWeaknessQuiz();
        return;
      }

      if (e.target.closest('#btn-copy-weakness-summary')) {
        const saved = Storage.getWeaknessSummary(state.activeSubjectId);
        if (saved && saved.content) {
          try {
            await navigator.clipboard.writeText(saved.content);
            showToast('약점 요약이 클립보드에 복사되었습니다.', 'success');
          } catch (_) {
            showToast('클립보드 복사에 실패했습니다.', 'error');
          }
        }
        return;
      }

      const resolveBtn = e.target.closest('[data-resolve-weakness]');
      if (resolveBtn) {
        Storage.removeWeakness(state.activeSubjectId, resolveBtn.dataset.resolveWeakness);
        renderAiPanel();
        showToast('해당 약점 항목을 복습 완료 처리했습니다.', 'success');
        return;
      }

      if (e.target.closest('#btn-weakness-clear')) {
        openConfirmModal('오답 기록 비우기', '현재 과목에 누적된 오답 기록과 약점 요약을 모두 초기화할까요?', () => {
          Storage.clearWeaknesses(state.activeSubjectId);
          Storage.saveWeaknessSummary(state.activeSubjectId, null);
          renderAiPanel();
          showToast('오답 기록이 초기화되었습니다.');
        });
        return;
      }

      if (e.target.closest('#btn-grade-quiz') && note.quiz) {
        note.quiz.graded = true;
        const wrongQs = (note.quiz.questions || []).filter((q) => !isQuestionCorrect(note.quiz, q));
        if (wrongQs.length > 0 && state.activeSubjectId) {
          Storage.recordWeaknesses(state.activeSubjectId, note, wrongQs);
          showToast(`오답 ${wrongQs.length}개가 [약점 복습] 클리닉에 자동 누적되었습니다.`, 'success');
        }
        await persistNote(note, true);
        renderAiPanel();
        return;
      }

      if ((e.target.closest('#btn-retry-quiz') || e.target.closest('#btn-retry-quiz-bottom')) && note.quiz) {
        note.quiz.userAnswers = {};
        note.quiz.overrides = {};
        note.quiz.graded = false;
        await persistNote(note, true);
        renderAiPanel();
        return;
      }

      const overrideBtn = e.target.closest('[data-quiz-override]');
      if (overrideBtn && note.quiz && note.quiz.graded) {
        const qId = Number(overrideBtn.dataset.quizOverride);
        const q = note.quiz.questions.find((item) => item.id === qId);
        if (q) {
          const currentlyCorrect = isQuestionCorrect(note.quiz, q);
          note.quiz.overrides = note.quiz.overrides || {};
          note.quiz.overrides[qId] = !currentlyCorrect;
          await persistNote(note, true);
          renderAiPanel();
        }
        return;
      }

      const chip = e.target.closest('[data-chat-suggest]');
      if (chip) {
        handleSendChat(chip.dataset.chatSuggest);
        return;
      }

      if (e.target.closest('#btn-send-chat')) {
        handleSendChat();
        return;
      }

      if (e.target.closest('#btn-clear-chat')) {
        openConfirmModal('채팅 기록 초기화', '현재 노트의 1:1 IB 튜터 대화 기록을 모두 지울까요?', async () => {
          note.chatHistory = [];
          await persistNote(note, true);
          renderAiPanel();
          showToast('대화 기록이 초기화되었습니다.');
        });
      }
    });

    aiPanel.addEventListener('change', (e) => {
      if (e.target.id === 'quiz-mode-select') {
        state.quizMode = e.target.value;
      }
    });

    aiPanel.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'chat-input') {
        autoResizeChatInput(e.target);
        return;
      }
      const shortInput = e.target.closest('[data-quiz-short]');
      if (shortInput) {
        const note = getActiveNote();
        if (note && note.quiz && !note.quiz.graded) {
          const qId = Number(shortInput.dataset.quizShort);
          note.quiz.userAnswers = note.quiz.userAnswers || {};
          note.quiz.userAnswers[qId] = shortInput.value;
          persistNote(note, false);
        }
      }
    });

    aiPanel.addEventListener('keydown', (e) => {
      if (e.target.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSendChat();
      }
    });

    // Unified Settings Modal Controls
    $('btn-open-settings').addEventListener('click', () => openSettingsModal('theme'));

    $('settings-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-settings-tab]');
      if (btn) switchSettingsTab(btn.dataset.settingsTab);
    });

    $('input-app-theme-color').addEventListener('input', (e) => {
      state.pendingAppThemeColor = e.target.value;
      renderAppThemePresets();
      applyFixedAppThemeColor(state.pendingAppThemeColor);
    });

    $('app-theme-presets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-app-theme-hex]');
      if (!btn) return;
      state.pendingAppThemeColor = btn.dataset.appThemeHex;
      renderAppThemePresets();
      applyFixedAppThemeColor(state.pendingAppThemeColor);
    });

    $('btn-save-theme-color').addEventListener('click', () => {
      Storage.setUiThemeColor(state.pendingAppThemeColor);
      applyFixedAppThemeColor(state.pendingAppThemeColor);
      showToast(`앱 기본 UI 테마 색상(${state.pendingAppThemeColor.toUpperCase()})이 저장되었습니다.`, 'success');
    });

    $('btn-reset-theme-color').addEventListener('click', () => {
      const defColor = Storage.getDefaultUiThemeColor();
      state.pendingAppThemeColor = defColor;
      Storage.setUiThemeColor(defColor);
      renderAppThemePresets();
      applyFixedAppThemeColor(defColor);
      showToast('앱 UI 테마 색상이 기본값(포레스트 그린)으로 초기화되었습니다.');
    });

    // Automatically fetch available Gemini models when user enters/pastes API key
    $('input-api-key').addEventListener('input', (e) => {
      const val = e.target.value.trim();
      clearTimeout(modelFetchDebounceTimer);
      if (val.length >= 30) {
        modelFetchDebounceTimer = setTimeout(() => {
          refreshAvailableModels(val, { autoSaveDefault: true });
        }, 500);
      }
    });

    $('input-api-key').addEventListener('change', (e) => {
      const val = e.target.value.trim();
      clearTimeout(modelFetchDebounceTimer);
      if (val.length >= 20) {
        refreshAvailableModels(val, { autoSaveDefault: true });
      }
    });

    $('btn-refresh-models').addEventListener('click', () => {
      refreshAvailableModels($('input-api-key').value, { autoSaveDefault: true });
    });

    $('btn-toggle-key-visibility').addEventListener('click', () => {
      const inp = $('input-api-key');
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';
      $('btn-toggle-key-visibility').textContent = isPass ? '숨기기' : '보기';
    });

    $('select-model').addEventListener('change', (e) => {
      $('input-custom-model').classList.toggle('hidden', e.target.value !== 'custom');
    });

    $('btn-save-settings').addEventListener('click', async () => {
      const prevKey = Storage.getApiKey();
      const newKey = $('input-api-key').value.trim();
      Storage.setApiKey(newKey);

      Storage.setUiThemeColor(state.pendingAppThemeColor);
      applyFixedAppThemeColor(state.pendingAppThemeColor);

      const fbInput = $('input-firebase-url');
      if (fbInput) Storage.setFirebaseUrl(fbInput.value);
      const nickInput = $('input-chat-nickname');
      if (nickInput) Storage.setChatNickname(nickInput.value);

      if (newKey) {
        Storage.setOnboardingDismissed(true);
      }

      // If user just entered a brand-new key and clicked Save immediately, sync working models first
      if (newKey && newKey !== prevKey) {
        const result = await refreshAvailableModels(newKey, { autoSaveDefault: true });
        if (result && result.selectedModel) {
          Storage.setModel(result.selectedModel);
        } else {
          Storage.setModel(getSelectedModalModel());
        }
      } else {
        Storage.setModel(getSelectedModalModel());
      }

      updateApiStatusUI();
      closeModal('settings-modal');
      showToast(`설정이 저장되었습니다. (사용 모델: ${Storage.getModel()})`, 'success');
    });

    $('btn-clear-api').addEventListener('click', () => {
      $('input-api-key').value = '';
      Storage.setApiKey('');
      Storage.setCachedModels(null);
      populateModelDropdown(FALLBACK_MODELS, Storage.getModel());
      $('model-fetch-status').textContent = 'API 키를 입력하면 사용 가능한 모델 목록을 자동으로 불러옵니다.';
      updateApiStatusUI();
      const alertBox = $('api-test-alert');
      alertBox.className = 'alert-box';
      alertBox.textContent = '브라우저에 저장된 API Key가 삭제되었습니다.';
    });

    $('btn-test-api').addEventListener('click', async () => {
      const key = $('input-api-key').value.trim();
      const model = getSelectedModalModel();
      const alertBox = $('api-test-alert');

      if (!key) {
        alertBox.className = 'alert-box error';
        alertBox.textContent = '먼저 API Key를 입력해 주세요.';
        return;
      }

      alertBox.className = 'alert-box';
      alertBox.textContent = `Gemini (${model}) 연결을 확인하는 중...`;

      try {
        await Gemini.testConnection(key, model);
        alertBox.className = 'alert-box success';
        alertBox.textContent = `연결 성공! (${model}) — [설정 저장]을 눌러 적용하세요.`;
      } catch (err) {
        alertBox.className = 'alert-box error';
        alertBox.textContent = err.message || 'API 연결에 실패했습니다.';
      }
    });

    // Scoped Backup Export / Import / Clear Storage / Restore Samples
    $('btn-export-data').addEventListener('click', async () => {
      const scope = $('select-backup-scope').value || 'all';
      try {
        const data = await Storage.exportAllData(scope);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const scopeTag =
          scope === 'all'
            ? 'all'
            : (state.subjects.find((s) => s.id === scope)?.name || scope).replace(/[^a-zA-Z0-9가-힣_-]+/g, '-');
        a.download = `studymate-ib-backup-${scopeTag}-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(
          `JSON 백업 다운로드 완료 (노트 ${data.notes.length}개 · ${formatBytes(blob.size)})`,
          'success'
        );
      } catch (err) {
        console.error(err);
        showToast('백업 내보내기에 실패했습니다.', 'error');
      }
    });

    $('btn-import-data').addEventListener('click', () => $('import-file-input').click());
    $('import-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !Array.isArray(parsed.notes)) {
          throw new Error('올바른 study mate 백업 파일이 아닙니다.');
        }
        // Merge imported subjects safely without deleting unrelated existing subjects
        if (Array.isArray(parsed.subjects) && parsed.subjects.length > 0) {
          for (const impSubj of parsed.subjects) {
            if (!impSubj || !impSubj.id) continue;
            const existingIdx = state.subjects.findIndex((s) => s.id === impSubj.id);
            if (existingIdx >= 0) {
              state.subjects[existingIdx] = impSubj;
            } else {
              state.subjects.push(impSubj);
            }
          }
          Storage.saveSubjects(state.subjects);
        }
        // Merge imported weaknesses & score records if present in backup v3
        if (parsed.weaknesses && typeof parsed.weaknesses === 'object') {
          const curW = Storage.getAllWeaknessesMap();
          Object.assign(curW, parsed.weaknesses);
          Storage.saveAllWeaknessesMap(curW);
        }
        if (parsed.scoreRecords && typeof parsed.scoreRecords === 'object') {
          const curS = Storage.getAllScoreRecordsMap();
          Object.assign(curS, parsed.scoreRecords);
          Storage.saveAllScoreRecordsMap(curS);
        }
        await Storage.bulkImportNotes(parsed.notes);
        state.notes = await Storage.getAllNotes();
        if (!state.subjects.some((s) => s.id === state.activeSubjectId)) {
          state.activeSubjectId = state.subjects[0]?.id || null;
        }
        const notes = getSubjectNotes(state.activeSubjectId);
        state.activeNoteId = notes[0]?.id || null;
        renderSubjectTabs();
        renderSidebar();
        renderWorkspace();
        await renderStorageMonitor();
        showToast(`${parsed.notes.length}개의 노트를 성공적으로 복원했습니다.`, 'success');
      } catch (err) {
        showToast(err.message || '백업 파일 불러오기에 실패했습니다.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    $('btn-clear-scope-data').addEventListener('click', () => {
      const scope = $('select-backup-scope').value || 'all';
      if (scope === 'all') {
        openConfirmModal(
          '전체 학습 노트 비우기',
          `모든 IB 과목의 학습 노트 ${state.notes.length}개와 첨부 파일을 삭제해 브라우저 저장 공간을 비울까요? (삭제 전 JSON 백업을 권장합니다.)`,
          async () => {
            await Storage.clearAllNotes();
            state.notes = [];
            state.activeNoteId = null;
            renderSubjectTabs();
            renderSidebar();
            renderWorkspace();
            await renderStorageMonitor();
            showToast('전체 학습 노트를 비워 저장 공간을 확보했습니다.');
          }
        );
      } else {
        const subj = state.subjects.find((s) => s.id === scope);
        const count = state.notes.filter((n) => n.subject === scope).length;
        if (count === 0) {
          showToast('선택한 과목에 비울 노트가 없습니다.');
          return;
        }
        openConfirmModal(
          '선택 과목 자료 비우기',
          `"${formatSubjectDisplay(subj)}" 과목의 노트 ${count}개와 첨부 파일을 모두 비울까요? (과목 탭은 유지됩니다. 필요 시 먼저 백업해 주세요.)`,
          async () => {
            await Storage.deleteNotesBySubject(scope);
            state.notes = state.notes.filter((n) => n.subject !== scope);
            if (state.activeSubjectId === scope) {
              state.activeNoteId = null;
            }
            renderSubjectTabs();
            renderSidebar();
            renderWorkspace();
            await renderStorageMonitor();
            showToast(`"${formatSubjectDisplay(subj)}" 자료를 비워 용량을 확보했습니다.`);
          }
        );
      }
    });

    $('btn-restore-samples').addEventListener('click', async () => {
      const defaults = Storage.getDefaultSubjects();
      for (const defSubj of defaults) {
        if (!state.subjects.some((s) => s.id === defSubj.id)) {
          state.subjects.push(defSubj);
        }
      }
      Storage.saveSubjects(state.subjects);
      const samples = SampleData.createSampleNotes();
      await Storage.bulkImportNotes(samples);
      state.notes = await Storage.getAllNotes();
      selectSubject(defaults[0].id);
      await renderStorageMonitor();
      showToast('IB 기본 과목 및 샘플 노트가 복원되었습니다.', 'success');
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    $('btn-confirm-ok').addEventListener('click', async () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeModal('confirm-modal');
      if (typeof cb === 'function') await cb();
    });

    // PWA Install events (`beforeinstallprompt` & `appinstalled`)
    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updatePwaInstallUI();
    });

    global.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updatePwaInstallUI();
      showToast('study mate가 기기에 앱으로 설치되었습니다!', 'success');
    });

    const headerInstallBtn = $('btn-install-pwa-header');
    const modalInstallBtn = $('btn-install-pwa');
    if (headerInstallBtn) headerInstallBtn.addEventListener('click', triggerPwaInstall);
    if (modalInstallBtn) modalInstallBtn.addEventListener('click', triggerPwaInstall);
    updatePwaInstallUI();

    // AI Quota Status Widget popover toggle & manual reset
    $('btn-quota-widget').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('quota-popover');
      const willOpen = pop.classList.contains('hidden');
      pop.classList.toggle('hidden', !willOpen);
      $('btn-quota-widget').setAttribute('aria-expanded', String(willOpen));
      if (willOpen) positionHeaderPopover($('btn-quota-widget'), pop);
      renderQuotaWidget();
    });

    $('btn-reset-quota').addEventListener('click', () => {
      Storage.resetQuotaData();
      renderQuotaWidget();
      showToast('오늘 AI 사용량 카운트가 0으로 초기화되었습니다.', 'success');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.quota-widget-wrap')) {
        closeQuotaPopover();
      }
    });

    global.addEventListener('studymate:quota-updated', renderQuotaWidget);

    // Study / Rest Auto-Presence Timer Controls
    $('btn-timer-toggle').addEventListener('click', () => {
      if (timerState.running) stopStudyTimer();
      else startStudyTimer();
    });

    $('btn-timer-stats').addEventListener('click', (e) => {
      e.stopPropagation();
      closeQuotaPopover();
      const pop = $('timer-popover');
      const willOpen = pop.classList.contains('hidden');
      pop.classList.toggle('hidden', !willOpen);
      $('btn-timer-stats').setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        positionHeaderPopover($('btn-timer-stats'), pop);
        if (timerState.running) flushStudyTimerDelta();
        renderTimerUI();
      }
    });

    $('timer-popover').addEventListener('click', (e) => {
      const scopeBtn = e.target.closest('[data-timer-scope]');
      if (scopeBtn) {
        timerState.reportScope = scopeBtn.dataset.timerScope;
        renderTimerPopover();
      }
    });

    $('btn-reset-timer-today').addEventListener('click', () => {
      Storage.resetStudyTime('today');
      if (timerState.running) timerState.lastTickAt = Date.now();
      renderTimerUI();
      showToast('오늘 공부·휴식 시간 기록이 초기화되었습니다.');
    });

    $('btn-reset-timer-all').addEventListener('click', () => {
      openConfirmModal('전체 공부 시간 기록 초기화', '모든 날짜의 공부·휴식 시간 통계를 초기화할까요?', () => {
        Storage.resetStudyTime('all');
        if (timerState.running) timerState.lastTickAt = Date.now();
        renderTimerUI();
        showToast('전체 공부 시간 기록이 초기화되었습니다.');
      });
    });

    document.addEventListener('visibilitychange', () => {
      if (timerState.running) syncTimerPresenceMode();
    });

    global.addEventListener('blur', () => {
      timerState.windowFocused = false;
      if (timerState.running) syncTimerPresenceMode();
    });

    global.addEventListener('focus', () => {
      timerState.windowFocused = true;
      if (timerState.running) syncTimerPresenceMode();
    });

    global.addEventListener('beforeunload', () => {
      if (timerState.running) flushStudyTimerDelta();
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.study-timer-wrap')) {
        closeTimerPopover();
      }
    });

    // Google Docs Export Modal Controls
    $('btn-gdocs-copy-open').addEventListener('click', handleGdocsCopyAndOpen);
    $('btn-gdocs-download-doc').addEventListener('click', handleGdocsDownloadDoc);
    const gdocsInappCopyBtn = $('btn-gdocs-inapp-copy');
    if (gdocsInappCopyBtn) {
      gdocsInappCopyBtn.addEventListener('click', async () => {
        const titleInput = $('input-gdocs-title');
        const payload = buildExportPayload(pendingExportKind, titleInput ? titleInput.value : '');
        if (!payload) return;
        const res = await copyRichHtmlToClipboard(payload.gdocsHtml, payload.plainText);
        showToast(res.ok ? '전체 내용이 클립보드에 복사되었습니다!' : '복사가 제한되었습니다.', res.ok ? 'success' : 'error');
      });
    }
    const inappCopyBtn = $('btn-inapp-copy-text');
    if (inappCopyBtn) {
      inappCopyBtn.addEventListener('click', async () => {
        if (!pendingInAppPdfContext?.payload) return;
        const p = pendingInAppPdfContext.payload;
        const res = await copyRichHtmlToClipboard(p.gdocsHtml, p.plainText);
        closeModal('inapp-export-modal');
        showToast(res.ok ? '전체 텍스트가 클립보드에 복사되었습니다! 메모장·카톡 등에 붙여넣으세요.' : '복사가 제한되었습니다.', res.ok ? 'success' : 'error');
      });
    }
    const inappTryPdfBtn = $('btn-inapp-try-pdf');
    if (inappTryPdfBtn) {
      inappTryPdfBtn.addEventListener('click', async () => {
        const ctx = pendingInAppPdfContext;
        closeModal('inapp-export-modal');
        if (ctx?.payload) {
          await executePdfGeneration(ctx.payload, ctx.triggerBtn);
        }
      });
    }
    const gdocsTitleInput = $('input-gdocs-title');
    if (gdocsTitleInput) {
      gdocsTitleInput.addEventListener('input', renderGdocsPreviewContent);
    }

    // Brand Logo Click -> Reopen 2-Column Curriculum Track Launcher (preserves current work state)
    const brandHomeBtn = $('btn-brand-home');
    if (brandHomeBtn) {
      brandHomeBtn.addEventListener('click', () => openTrackLauncher(true));
    }
    const closeLauncherBtn = $('btn-close-track-launcher');
    if (closeLauncherBtn) {
      closeLauncherBtn.addEventListener('click', closeTrackLauncher);
    }
    document.querySelectorAll('[data-launch-track]').forEach((card) => {
      card.addEventListener('click', () => selectTrackFromLauncher(card.dataset.launchTrack));
    });

    // General Track Grade System Toggle (5등급제 <-> 9등급제)
    const gradeBox = $('score-general-grade-box');
    if (gradeBox) {
      gradeBox.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-grade-system]');
        if (!btn) return;
        activeGradeSystem = btn.dataset.gradeSystem === '9' ? '9' : '5';
        renderGeneralGradeSimulator();
        if (lastConvertedScore) {
          const tier = getScoreAchievementTier(lastConvertedScore.converted);
          const badge = $('score-result-badge');
          if (badge) {
            badge.className = `ee-wc-pill ${tier.level}`;
            badge.textContent = tier.label;
          }
        }
      });
    }

    // Reset scroll & close transient overlays whenever switching top workspace modes or IA·EA subtabs on mobile
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-workspace-mode], [data-iaea-tab], [data-gen-tool], [data-ai-tab]')) {
        resetMobileTransientUI(true);
        restoreViewportAfterModal(true);
      }
    });

    // Update stable --vh token on orientation / width changes (avoids mobile address-bar jitter)
    let lastVhWidth = window.innerWidth;
    const syncViewportVh = () => {
      const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      document.documentElement.style.setProperty('--vh', `${h * 0.01}px`);
    };
    syncViewportVh();
    window.addEventListener('orientationchange', () => setTimeout(syncViewportVh, 150));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        if (!document.activeElement || !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
          syncViewportVh();
        }
      });
    }
    window.addEventListener('resize', () => {
      if (Math.abs(window.innerWidth - lastVhWidth) > 20) {
        lastVhWidth = window.innerWidth;
        syncViewportVh();
      }
    });

    // Global AI Difficulty Selector Sync (Basic / Standard / Advanced)
    const syncDifficultyUI = () => {
      const cur = Storage.getDifficulty();
      document.querySelectorAll('[data-difficulty]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.difficulty === cur);
      });
    };
    syncDifficultyUI();
    document.addEventListener('click', (e) => {
      const diffBtn = e.target.closest('[data-difficulty]');
      if (!diffBtn) return;
      const next = diffBtn.dataset.difficulty;
      Storage.setDifficulty(next);
      syncDifficultyUI();
      const labels = { basic: '기본 (개념 확인)', standard: '표준 (실전 대비)', advanced: '심화 (킬러·7점)' };
      showToast(`AI 난이도가 [${labels[next] || '표준'}]으로 설정되었습니다.`);
    });

    // Weighted Score Ratio Tab & Controls
    document.querySelectorAll('[data-score-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchScoreCalcTab(btn.dataset.scoreTab));
    });
    document.querySelectorAll('[data-weight-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [w, p] = String(btn.dataset.weightPreset || '60-40').split('-').map(Number);
        applyWeightPreset(w, p);
      });
    });
    const weightSlider = $('input-weight-slider');
    if (weightSlider) {
      weightSlider.addEventListener('input', () => {
        const w = Number(weightSlider.value) || 0;
        applyWeightPreset(w, 100 - w);
      });
    }
    const wPctInput = $('input-written-pct');
    const pPctInput = $('input-perf-pct');
    if (wPctInput) {
      wPctInput.addEventListener('input', () => {
        if (!currentWeightCfg) return;
        currentWeightCfg.writtenPct = Math.max(0, Math.min(100, Number(wPctInput.value) || 0));
        if ($('weight-written-label')) $('weight-written-label').textContent = `${currentWeightCfg.writtenPct}%`;
        if (weightSlider) weightSlider.value = String(currentWeightCfg.writtenPct);
        recalcWeightedTotals();
      });
    }
    if (pPctInput) {
      pPctInput.addEventListener('input', () => {
        if (!currentWeightCfg) return;
        currentWeightCfg.perfPct = Math.max(0, Math.min(100, Number(pPctInput.value) || 0));
        if ($('weight-perf-label')) $('weight-perf-label').textContent = `${currentWeightCfg.perfPct}%`;
        recalcWeightedTotals();
      });
    }
    const addWrittenBtn = $('btn-add-written-item');
    if (addWrittenBtn) {
      addWrittenBtn.addEventListener('click', () => {
        if (!currentWeightCfg) return;
        const n = currentWeightCfg.writtenItems.length + 1;
        currentWeightCfg.writtenItems.push({ id: `w${Date.now()}`, name: `지필 ${n}`, weight: 10, max: 100, score: '' });
        renderWeightedScoreUI();
      });
    }
    const addPerfBtn = $('btn-add-perf-item');
    if (addPerfBtn) {
      addPerfBtn.addEventListener('click', () => {
        if (!currentWeightCfg) return;
        const n = currentWeightCfg.perfItems.length + 1;
        currentWeightCfg.perfItems.push({ id: `p${Date.now()}`, name: `수행평가 ${n}`, weight: 10, max: 100, score: '' });
        renderWeightedScoreUI();
      });
    }
    const weightedTabEl = $('score-tab-weighted');
    if (weightedTabEl) {
      weightedTabEl.addEventListener('input', (e) => {
        const row = e.target.closest('.weight-item-row');
        if (!row || !currentWeightCfg) return;
        const grp = row.dataset.weightGroup;
        const idx = Number(row.dataset.weightIdx);
        const list = grp === 'written' ? currentWeightCfg.writtenItems : currentWeightCfg.perfItems;
        const item = list[idx];
        if (!item) return;
        const field = e.target.dataset.wf;
        if (field === 'name') item.name = e.target.value;
        else if (field === 'score') item.score = e.target.value === '' ? '' : Number(e.target.value);
        else if (field === 'weight' || field === 'max') item[field] = Number(e.target.value) || 0;
        recalcWeightedTotals();
      });
      weightedTabEl.addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-remove-weight-item]');
        if (!delBtn || !currentWeightCfg) return;
        const [grp, idxStr] = delBtn.dataset.removeWeightItem.split(':');
        const list = grp === 'written' ? currentWeightCfg.writtenItems : currentWeightCfg.perfItems;
        if (list.length <= 1) return;
        list.splice(Number(idxStr), 1);
        renderWeightedScoreUI();
      });
    }
    const saveWeightedBtn = $('btn-save-weighted-record');
    if (saveWeightedBtn) {
      saveWeightedBtn.addEventListener('click', () => {
        const subject = getActiveSubject();
        if (!subject || !currentWeightCfg) return;
        const totalText = ($('weight-final-value')?.textContent || '0').replace(/[^0-9.]/g, '');
        const totalScore = Math.round((Number(totalText) || 0) * 10) / 10;
        const { dateStr } = getTodayStamp();
        Storage.addScoreRecord(subject.id, {
          id: generateId('score'),
          label: `지필(${currentWeightCfg.writtenPct}%)·수행(${currentWeightCfg.perfPct}%) 합산`,
          maxScore: 100,
          userScore: totalScore,
          converted: totalScore,
          dateStr,
          createdAt: Date.now(),
        });
        renderScoreHistory();
        showToast(`${formatSubjectDisplay(subject)} 합산 예상 점수(${totalScore.toFixed(1)}점)가 기록되었습니다.`, 'success');
      });
    }

    // 100-Point Score Converter Modal Controls
    $('btn-open-score-calc').addEventListener('click', openScoreCalcModal);
    $('score-calc-form').addEventListener('submit', handleScoreConvertSubmit);
    $('btn-save-score-record').addEventListener('click', handleSaveScoreRecord);
    $('score-history-list').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-score]');
      if (!delBtn) return;
      const subject = getActiveSubject();
      if (!subject) return;
      Storage.deleteScoreRecord(subject.id, delBtn.dataset.deleteScore);
      renderScoreHistory();
      showToast('성적 기록이 삭제되었습니다.');
    });

    // Expose clean hooks for the Interactive Guide module & IA·EA Workspace
    global.StudyApp = global.StudyApp || {};
    global.StudyApp.positionHeaderPopover = positionHeaderPopover;
    global.StudyApp.IAEAHooks = {
      getSubjects: () => state.subjects.slice(),
      getActiveSubject: () => getActiveSubject(),
      selectSubject: (id) => selectSubject(id),
      formatSubject: (s) => formatSubjectDisplay(s),
      getSubjectBgHex: (s) => getSubjectBgHex(s),
      showToast: (msg, type) => showToast(msg, type),
      openSettingsApi: () => openSettingsModal('api'),
      exportPdf: (kind, btn) => handleExportPdf(kind, btn),
      exportGdocs: (kind) => openGdocsExportModal(kind),
      onEnterAssignments: () => renderAssignmentsWorkspace(),
      onEnterAutoReview: () => {
        if (global.StudyApp.AutoReview && global.StudyApp.AutoReview.renderWorkspacePane) {
          global.StudyApp.AutoReview.renderWorkspacePane();
        }
      },
      onEnterStudy: () => renderWorkspace(),
    };
    if (global.StudyApp.IAEA) {
      global.StudyApp.IAEA.init();
    }

    global.StudyApp.GuideHooks = {
      openSettingsTab: (tab) => openSettingsModal(tab || 'api'),
      selectSubject: (id) => selectSubject(id),
      getSubjects: () => state.subjects.slice(),
      openSubjectManager: () => openSubjectManagerModal(),
      openQuickSwitcher: () => toggleSubjectSwitcher(true),
      openTrackLauncher: () => openTrackLauncher(true),
      showToast: (msg, type) => showToast(msg, type),
      setWorkspaceMode: (mode, subTab) => {
        if (global.StudyApp && global.StudyApp.IAEA) {
          global.StudyApp.IAEA.setMode(mode, subTab);
        }
      },
    };

    // AI Context Translator Module
    if (global.StudyApp && global.StudyApp.Translator) {
      global.StudyApp.Translator.init({
        getActiveNote: () => getActiveNote(),
        getSubjectLabel: () => {
          const s = getActiveSubject();
          return s ? formatSubjectDisplay(s) : '일반 학습';
        },
        persistNote: (note, immediate) => persistNote(note, immediate),
        appendToActiveNote: async (entryText, heading) => {
          const note = getActiveNote();
          if (!note) {
            showToast('먼저 저장할 학습 노트를 선택해 주세요.', 'error');
            return false;
          }
          const cur = String(note.content || '').trimEnd();
          const sectionTitle = heading || '### 🌐 문맥 번역 · 핵심 단어장';
          note.content = cur.includes(sectionTitle)
            ? `${cur}${entryText}`
            : `${cur ? `${cur}\n\n` : ''}${sectionTitle}${entryText}`;
          $('note-content-input').value = note.content;
          renderEditorMode(note);
          await persistNote(note, true);
          return true;
        },
        exportPdf: (kind, btn) => handleExportPdf(kind, btn),
        exportGdocs: (kind) => openGdocsExportModal(kind),
        openSettingsApi: () => openSettingsModal('api'),
        showToast: (msg, type, opts) => showToast(msg, type, opts),
        onNotificationPrefsChanged: () => updateAssignmentNavBadge(),
      });
    }

    // Beta Feedback Module (Google Apps Script Webhook)
    if (global.StudyApp && global.StudyApp.Feedback) {
      global.StudyApp.Feedback.init({
        getTrackLabel: () => (isGeneralTrack() ? '일반과정 (내신·수능)' : 'IB 과정 (IB Diploma)'),
        getSubjectLabel: () => {
          const activeSubj = getActiveSubject();
          return activeSubj ? formatSubjectDisplay(activeSubj) : '미선택';
        },
        getModeLabel: () =>
          global.StudyApp?.IAEA?.getMode?.() === 'iaea'
            ? isGeneralTrack()
              ? '내신·수능 대비실'
              : 'IA·EA 대비실'
            : '일반 학습',
        getDateStr: () => getTodayStamp().dateStr,
        showToast: (msg, type, opts) => showToast(msg, type, opts),
        onNotificationPrefsChanged: () => updateAssignmentNavBadge(),
        openModal: (id) => openModal(id),
        closeModal: (id) => closeModal(id),
      });
    }

    // Help Guide & Onboarding Modal Controls
    const openHelpGuideModal = () => {
      if (global.StudyApp && global.StudyApp.Guide) {
        global.StudyApp.Guide.clearSpotlight();
        global.StudyApp.Guide.init();
      }
      openModal('help-modal');
    };
    $('btn-open-help').addEventListener('click', openHelpGuideModal);
    $('btn-reopen-onboarding').addEventListener('click', () => {
      closeModal('settings-modal');
      openModal('onboarding-modal');
    });
    $('btn-help-open-onboarding').addEventListener('click', () => {
      closeModal('help-modal');
      openModal('onboarding-modal');
    });
    $('btn-onboarding-go-settings').addEventListener('click', () => {
      Storage.setOnboardingDismissed(true);
      closeModal('onboarding-modal');
      openSettingsModal('api');
      setTimeout(() => $('input-api-key')?.focus(), 120);
    });
    $('btn-onboarding-help').addEventListener('click', () => {
      closeModal('onboarding-modal');
      openHelpGuideModal();
    });
    $('btn-onboarding-later').addEventListener('click', () => {
      Storage.setOnboardingDismissed(true);
      closeModal('onboarding-modal');
    });

    // Escape key closes modals / mobile drawer / quota popover
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (global.StudyApp && global.StudyApp.Guide) {
          global.StudyApp.Guide.clearSpotlight();
        }
        if (global.StudyApp && global.StudyApp.Translator) {
          global.StudyApp.Translator.hidePopover();
        }
        closeModal('settings-modal');
        closeModal('subject-modal');
        closeModal('preview-modal');
        closeModal('confirm-modal');
        closeModal('onboarding-modal');
        closeModal('help-modal');
        closeModal('score-calc-modal');
        closeModal('gdocs-export-modal');
        closeModal('inapp-export-modal');
        closeModal('feedback-modal');
        closeMobileSidebar();
        closeQuotaPopover();
        closeTimerPopover();
      }
    });
  }

  // =========================================================================
  // Pre-App Authentication Gate (Login / Sign Up / Guest / Logout)
  // =========================================================================
  function setAuthTab(tab) {
    const isSignup = tab === 'signup';
    const loginForm = $('auth-login-form');
    const signupForm = $('auth-signup-form');
    const loginTab = $('btn-auth-tab-login');
    const signupTab = $('btn-auth-tab-signup');
    const loginErr = $('auth-login-error');
    const signupErr = $('auth-signup-error');

    if (loginForm) loginForm.classList.toggle('hidden', isSignup);
    if (signupForm) signupForm.classList.toggle('hidden', !isSignup);
    if (loginTab) {
      loginTab.classList.toggle('active', !isSignup);
      loginTab.setAttribute('aria-selected', String(!isSignup));
    }
    if (signupTab) {
      signupTab.classList.toggle('active', isSignup);
      signupTab.setAttribute('aria-selected', String(isSignup));
    }
    if (loginErr) loginErr.classList.add('hidden');
    if (signupErr) signupErr.classList.add('hidden');
  }

  function showAuthError(elId, msg) {
    const el = $(elId);
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  let isGuestUpgradeMode = false;

  function openAuthGate(defaultTab, options) {
    const opts = options || {};
    isGuestUpgradeMode = Boolean(opts.fromGuestUpgrade);
    const overlay = $('auth-gate-overlay');
    if (!overlay) return;
    setAuthTab(defaultTab || 'login');
    const migrateBanner = $('auth-guest-migrate-banner');
    if (migrateBanner) {
      migrateBanner.classList.toggle('hidden', !isGuestUpgradeMode);
    }
    if (isGuestUpgradeMode) {
      const curTrack = Storage.getCurriculumTrack();
      const radio = document.querySelector(`input[name="auth-signup-track"][value="${curTrack}"]`);
      if (radio) radio.checked = true;
    }
    overlay.classList.remove('hidden');
    const pill = $('header-user-pill');
    if (pill) pill.classList.add('hidden');
  }

  function closeAuthGate() {
    isGuestUpgradeMode = false;
    const migrateBanner = $('auth-guest-migrate-banner');
    if (migrateBanner) migrateBanner.classList.add('hidden');
    const overlay = $('auth-gate-overlay');
    if (overlay) overlay.classList.add('hidden');
    restoreViewportAfterModal(true);
  }

  function updateHeaderUserUI() {
    const user = Storage.getCurrentUser();
    const pill = $('header-user-pill');
    const nickEl = $('header-user-nickname');
    const hintEl = $('header-guest-hint');
    const upgradeBtn = $('btn-guest-upgrade');
    const logoutBtn = $('btn-header-logout');
    if (!pill || !nickEl) return;
    if (!user) {
      pill.classList.add('hidden');
      return;
    }
    const isGuest = Boolean(user.isGuest);
    pill.classList.toggle('is-guest', isGuest);
    nickEl.textContent = isGuest ? '게스트' : user.nickname || user.id;
    if (hintEl) hintEl.classList.toggle('hidden', !isGuest);
    if (upgradeBtn) upgradeBtn.classList.toggle('hidden', !isGuest);
    if (logoutBtn) logoutBtn.textContent = isGuest ? '게스트 종료' : '로그아웃';
    pill.classList.remove('hidden');
    syncUnifiedHubUI();
  }

  function applyHeaderMode(mode, opts) {
    const nextMode = mode === 'expanded' ? 'expanded' : 'unified';
    document.body.setAttribute('data-header-mode', nextMode);
    if (opts && opts.persist) {
      Storage.setHeaderMode(nextMode);
    }
    const uBtn = $('hub-mode-unified');
    const eBtn = $('hub-mode-expanded');
    if (uBtn) uBtn.classList.toggle('active', nextMode === 'unified');
    if (eBtn) eBtn.classList.toggle('active', nextMode === 'expanded');
  }

  function closeUnifiedHub() {
    const pop = $('unified-hub-popover');
    const btn = $('btn-unified-hub');
    if (pop) pop.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function syncUnifiedHubUI() {
    const user = Storage.getCurrentUser();
    const isGuest = !user || Boolean(user.isGuest);
    const nameEl = $('hub-user-name');
    const subEl = $('hub-user-sub');
    const upgBtn = $('hub-btn-guest-upgrade');
    const logoutLabel = $('hub-logout-label');
    const delBtn = $('hub-btn-delete-account');

    if (nameEl) nameEl.textContent = isGuest ? '게스트' : user.nickname || user.id;
    if (subEl) subEl.textContent = isGuest ? '임시 체험 모드 (종료 시 삭제)' : `@${user.id} · 회원 저장소`;
    if (upgBtn) upgBtn.classList.toggle('hidden', !isGuest);
    if (logoutLabel) logoutLabel.textContent = isGuest ? '게스트 종료' : '로그아웃';
    if (delBtn) delBtn.classList.toggle('hidden', isGuest);

    const themeLabel = $('hub-theme-label');
    if (themeLabel) {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      themeLabel.textContent = isDark ? '다크' : '라이트';
    }

    const quotaSummary = $('hub-quota-summary');
    const quotaPillLabel = $('quota-pill-label');
    if (quotaSummary && quotaPillLabel) {
      quotaSummary.textContent = quotaPillLabel.textContent;
    }

    const pwaHdr = $('btn-install-pwa-header');
    const pwaHub = $('hub-btn-pwa');
    if (pwaHub && pwaHdr) {
      pwaHub.classList.toggle('hidden', pwaHdr.classList.contains('hidden'));
    }

    // Unread / due notification badge from AutoReview FSRS
    let dueCount = 0;
    try {
      const ar = global.StudyApp && global.StudyApp.AutoReview;
      const fsrs = global.StudyApp && global.StudyApp.FSRS;
      if (ar && fsrs) {
        const st = ar.getState();
        dueCount = Object.values(st.items || {}).filter(
          (it) => fsrs.getItemRetrievability(it, st.calibration) < fsrs.TARGET_RETENTION
        ).length;
      }
    } catch (_) {}

    const hubBadge = $('unified-hub-badge');
    const itemBadge = $('hub-notif-badge');
    [hubBadge, itemBadge].forEach((b) => {
      if (!b) return;
      b.textContent = String(dueCount);
      b.classList.toggle('hidden', dueCount <= 0);
    });
  }

  function normalizeSafeStudyUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
      return null; // Block javascript:, data:, vbscript:, etc.
    }
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const u = new URL(candidate);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.href;
    } catch (_) {
      return null;
    }
  }

  function renderCustomStudyLinks() {
    const section = $('custom-study-links-section');
    const grid = $('custom-study-links-grid');
    if (!section || !grid) return;
    const curTrack = isGeneralTrack() ? 'general' : 'ib';
    const allLinks = Storage.getCustomStudyLinks();
    const visibleLinks = allLinks.filter((l) => l && (l.scope === 'all' || l.scope === curTrack));

    if (visibleLinks.length === 0) {
      section.classList.add('hidden');
      grid.innerHTML = '';
      return;
    }

    section.classList.remove('hidden');
    grid.innerHTML = visibleLinks
      .map((l) => {
        const scopeText = l.scope === 'all' ? '공통' : curTrack === 'general' ? '일반과정' : 'IB 과정';
        let hostText = l.url;
        try {
          hostText = new URL(l.url).hostname;
        } catch (_) {}
        return `
          <div class="custom-link-card-wrap">
            <a class="study-link-card" href="${Markdown.escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">
              <strong>🔗 ${Markdown.escapeHtml(l.name)} <span class="custom-link-badge">내 링크</span></strong>
              <span>${Markdown.escapeHtml(hostText)} · ${scopeText}</span>
            </a>
            <button class="custom-link-del-btn" type="button" data-del-custom-link="${Markdown.escapeHtml(l.id)}" aria-label="${Markdown.escapeHtml(l.name)} 삭제" title="삭제">×</button>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-del-custom-link]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.delCustomLink;
        const next = Storage.getCustomStudyLinks().filter((l) => l.id !== id);
        Storage.saveCustomStudyLinks(next);
        renderCustomStudyLinks();
        showToast('학습 사이트를 삭제했습니다.', 'info');
      });
    });
  }

  function bindCustomStudyLinksEvents() {
    const toggleBtn = $('btn-toggle-add-study-link');
    const cancelBtn = $('btn-cancel-add-study-link');
    const form = $('study-link-add-form');
    const errEl = $('custom-link-form-error');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = 'true';

    toggleBtn?.addEventListener('click', () => {
      form.classList.toggle('hidden');
      if (errEl) errEl.classList.add('hidden');
      if (!form.classList.contains('hidden')) {
        $('input-custom-link-name')?.focus();
      }
    });

    cancelBtn?.addEventListener('click', () => {
      form.classList.add('hidden');
      form.reset();
      if (errEl) errEl.classList.add('hidden');
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = $('input-custom-link-name');
      const urlInput = $('input-custom-link-url');
      const scopeSel = $('select-custom-link-scope');
      const name = String(nameInput?.value || '').trim();
      const safeUrl = normalizeSafeStudyUrl(urlInput?.value || '');
      if (!name) {
        if (errEl) {
          errEl.textContent = '사이트 이름을 입력해 주세요.';
          errEl.classList.remove('hidden');
        }
        return;
      }
      if (!safeUrl) {
        if (errEl) {
          errEl.textContent = '올바른 http/https URL을 입력해 주세요. (javascript: 등은 차단됩니다)';
          errEl.classList.remove('hidden');
        }
        return;
      }
      const scopeVal = scopeSel?.value === 'all' ? 'all' : isGeneralTrack() ? 'general' : 'ib';
      const list = Storage.getCustomStudyLinks();
      list.unshift({
        id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        url: safeUrl,
        scope: scopeVal,
      });
      Storage.saveCustomStudyLinks(list);
      form.reset();
      form.classList.add('hidden');
      if (errEl) errEl.classList.add('hidden');
      renderCustomStudyLinks();
      showToast(`"${name}" 사이트가 추가되었습니다.`, 'success');
    });
  }

  function bindUnifiedHubEvents() {
    const trigger = $('btn-unified-hub');
    const pop = $('unified-hub-popover');
    const wrap = $('unified-hub-wrap');
    if (trigger && pop && !trigger.dataset.bound) {
      trigger.dataset.bound = 'true';
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = pop.classList.contains('hidden');
        closeQuotaPopover();
        closeTimerPopover();
        const arPop = $('auto-review-popover');
        if (arPop) arPop.classList.add('hidden');
        if (willOpen) syncUnifiedHubUI();
        pop.classList.toggle('hidden', !willOpen);
        trigger.setAttribute('aria-expanded', String(willOpen));
      });

      document.addEventListener('click', (e) => {
        if (!pop.classList.contains('hidden') && wrap && !wrap.contains(e.target)) {
          closeUnifiedHub();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !pop.classList.contains('hidden')) {
          closeUnifiedHub();
          trigger.focus();
        }
      });
    }

    document.querySelectorAll('[data-set-header-mode]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = 'true';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.dataset.setHeaderMode;
        applyHeaderMode(mode, { persist: true });
        if (mode === 'expanded') {
          closeUnifiedHub();
          showToast('상단 바를 원래대로 모두 펼쳤습니다.', 'info');
        } else {
          showToast('상단 바를 통합 메뉴 모드로 전환했습니다.', 'info');
        }
      });
    });

    $('btn-collapse-header-mode')?.addEventListener('click', (e) => {
      e.stopPropagation();
      applyHeaderMode('unified', { persist: true });
      syncUnifiedHubUI();
      showToast('상단 바를 통합 메뉴 모드로 전환했습니다.', 'info');
    });

    $('hub-btn-study-links')?.addEventListener('click', () => {
      closeUnifiedHub();
      renderCustomStudyLinks();
      openModal('study-links-modal');
    });

    $('hub-btn-sci-calc')?.addEventListener('click', () => {
      closeUnifiedHub();
      global.StudyApp?.SciCalc?.open();
    });

    $('btn-open-sci-calc')?.addEventListener('click', () => {
      global.StudyApp?.SciCalc?.open();
    });

    $('hub-btn-score-calc')?.addEventListener('click', () => {
      closeUnifiedHub();
      $('btn-open-score-calc')?.click();
    });

    bindCustomStudyLinksEvents();

    $('hub-btn-notifications')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeUnifiedHub();
      const arPop = $('auto-review-popover');
      if (!arPop) return;
      arPop.classList.add('hidden');
      $('btn-auto-review-menu')?.click();
      arPop.style.position = 'fixed';
      arPop.style.top = '56px';
      arPop.style.right = '12px';
      arPop.style.left = 'auto';
      arPop.style.maxWidth = 'calc(100vw - 24px)';
      arPop.style.maxHeight = 'calc(100dvh - 72px)';
      arPop.style.zIndex = '9999';
      arPop.classList.remove('hidden');
    });

    $('hub-btn-quota')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeUnifiedHub();
      const qPop = $('quota-popover');
      if (!qPop) return;
      qPop.style.position = 'fixed';
      qPop.style.top = '56px';
      qPop.style.right = '12px';
      qPop.style.left = 'auto';
      qPop.style.maxWidth = 'calc(100vw - 24px)';
      qPop.style.maxHeight = 'calc(100dvh - 72px)';
      qPop.style.zIndex = '9999';
      qPop.classList.remove('hidden');
      renderQuotaWidget();
    });

    $('hub-btn-theme')?.addEventListener('click', () => {
      $('btn-toggle-theme')?.click();
      syncUnifiedHubUI();
    });

    $('hub-btn-settings')?.addEventListener('click', () => {
      closeUnifiedHub();
      openSettingsModal();
    });

    $('hub-btn-help')?.addEventListener('click', () => {
      closeUnifiedHub();
      $('btn-open-help')?.click();
    });

    $('hub-btn-feedback')?.addEventListener('click', () => {
      closeUnifiedHub();
      $('btn-open-feedback')?.click();
    });

    $('hub-btn-pwa')?.addEventListener('click', () => {
      closeUnifiedHub();
      $('btn-install-pwa-header')?.click();
    });

    $('hub-btn-guest-upgrade')?.addEventListener('click', () => {
      closeUnifiedHub();
      $('btn-guest-upgrade')?.click();
    });

    $('hub-btn-logout')?.addEventListener('click', () => {
      closeUnifiedHub();
      handleLogout();
    });

    $('hub-btn-delete-account')?.addEventListener('click', () => {
      closeUnifiedHub();
      openDeleteAccountModal();
    });
  }

  async function enterAppForCurrentUser(options) {
    const opts = options || {};
    closeAuthGate();
    applyHeaderMode(Storage.getHeaderMode(), { persist: false });
    bindUnifiedHubEvents();
    updateHeaderUserUI();
    applyCurriculumTrackUI();

    state.subjects = Storage.getSubjects();
    let notes = await Storage.getAllNotes();
    if (!Storage.isSeeded()) {
      const samples = isGeneralTrack() && SampleData.createGeneralSampleNotes
        ? SampleData.createGeneralSampleNotes()
        : SampleData.createSampleNotes();
      await Storage.bulkImportNotes(samples);
      Storage.markSeeded();
      notes = await Storage.getAllNotes();
    }

    state.notes = notes;
    const last = Storage.getLastState();
    if (last.subjectId && state.subjects.some((s) => s.id === last.subjectId)) {
      state.activeSubjectId = last.subjectId;
    } else {
      state.activeSubjectId = state.subjects[0]?.id || null;
    }
    state.activeNoteId = null;

    if (global.StudyApp && global.StudyApp.IAEA) {
      global.StudyApp.IAEA.setMode('study');
    }

    renderSubjectTabs();
    renderSidebar();
    renderWorkspace();
    renderTimerUI();
    updateAssignmentNavBadge();

    if (global.StudyApp && global.StudyApp.AutoReview) {
      global.StudyApp.AutoReview.init({
        getNotes: () => state.notes.slice(),
        getActiveNote: () => getActiveNote(),
        getSubjects: () => state.subjects.slice(),
        showToast: (msg, type, opts) => showToast(msg, type, opts),
        onNotificationPrefsChanged: () => updateAssignmentNavBadge(),
        openNoteById: (noteId) => {
          const target = state.notes.find((n) => n.id === noteId);
          if (!target) return;
          if (global.StudyApp && global.StudyApp.IAEA) {
            global.StudyApp.IAEA.setMode('study');
          }
          if (target.subject && state.activeSubjectId !== target.subject) {
            state.activeSubjectId = target.subject;
          }
          state.activeNoteId = target.id;
          state.editorMode = 'preview';
          persistLastState();
          renderSubjectTabs();
          renderSidebar();
          renderWorkspace();
          setMobilePane('material');
        },
      });
    }

    const savedKey = Storage.getApiKey();
    if (!Storage.hasSelectedTrack() && !opts.skipTrackLauncher) {
      openTrackLauncher(false);
    } else if (savedKey) {
      refreshAvailableModels(savedKey, { autoSaveDefault: false });
    } else if (!Storage.isOnboardingDismissed() && !opts.skipOnboarding) {
      setTimeout(() => openModal('onboarding-modal'), 250);
    }
  }

  async function handleLogout() {
    if (timerState.running) {
      stopStudyTimer();
    }
    if (global.StudyApp && global.StudyApp.AutoReview) {
      global.StudyApp.AutoReview.cancelAllScheduledNotifications();
    }
    const wasGuest = Boolean(Storage.getCurrentUser()?.isGuest);
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
    closeTrackLauncher();
    await Storage.logoutUser();
    state.subjects = [];
    state.notes = [];
    state.activeSubjectId = null;
    state.activeNoteId = null;
    const loginPw = $('auth-login-pw');
    const signupPw = $('auth-signup-pw');
    const signupPw2 = $('auth-signup-pw2');
    if (loginPw) loginPw.value = '';
    if (signupPw) signupPw.value = '';
    if (signupPw2) signupPw2.value = '';
    openAuthGate('login');
    showToast(
      wasGuest
        ? '게스트 모드가 종료되어 임시 데이터가 모두 자동 삭제되었습니다.'
        : '로그아웃되었습니다. 다른 계정으로 로그인하거나 새 계정을 만들 수 있습니다.'
    );
  }

  function openDeleteAccountModal() {
    const curUser = Storage.getCurrentUser();
    if (!curUser || curUser.isGuest) return;
    closeModal('settings-modal');
    const matched = Storage.getUsers().find(
      (u) => String(u.id || '').toLowerCase() === String(curUser.id || '').toLowerCase()
    );
    const hasPw = Boolean(matched && matched.passwordHash);
    const label = $('delete-account-confirm-label');
    const input = $('delete-account-confirm-input');
    const errEl = $('delete-account-error');
    const confirmBtn = $('btn-confirm-delete-account');
    if (label) {
      label.textContent = hasPw
        ? '현재 비밀번호 입력'
        : `확인 입력 (아이디 "${curUser.id}" 또는 "삭제")`;
    }
    if (input) {
      input.type = hasPw ? 'password' : 'text';
      input.placeholder = hasPw ? '현재 비밀번호를 입력하세요' : `아이디(${curUser.id}) 또는 "삭제" 입력`;
      input.value = '';
    }
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (confirmBtn) confirmBtn.disabled = true;
    openModal('delete-account-modal');
    setTimeout(() => input?.focus(), 60);
  }

  async function handleConfirmDeleteAccount() {
    const input = $('delete-account-confirm-input');
    const errEl = $('delete-account-error');
    const confirmBtn = $('btn-confirm-delete-account');
    const val = input ? input.value : '';
    if (confirmBtn) confirmBtn.disabled = true;

    const res = await Storage.deleteCurrentAccount(val);
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || '계정 삭제에 실패했습니다.';
        errEl.classList.remove('hidden');
      }
      if (confirmBtn) confirmBtn.disabled = !String(val || '').trim();
      return;
    }

    if (timerState.running) stopStudyTimer();
    if (global.StudyApp && global.StudyApp.AutoReview) {
      global.StudyApp.AutoReview.cancelAllScheduledNotifications();
    }
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
    closeTrackLauncher();

    state.subjects = [];
    state.notes = [];
    state.activeSubjectId = null;
    state.activeNoteId = null;
    const loginId = $('auth-login-id');
    const loginPw = $('auth-login-pw');
    const signupPw = $('auth-signup-pw');
    const signupPw2 = $('auth-signup-pw2');
    if (loginId) loginId.value = '';
    if (loginPw) loginPw.value = '';
    if (signupPw) signupPw.value = '';
    if (signupPw2) signupPw2.value = '';

    openAuthGate('login');
    showToast('계정과 모든 학습 데이터가 안전하게 삭제되었습니다.', 'success');
  }

  function bindAuthEvents() {
    $('btn-open-delete-account')?.addEventListener('click', openDeleteAccountModal);
    $('delete-account-confirm-input')?.addEventListener('input', (e) => {
      const errEl = $('delete-account-error');
      if (errEl) errEl.classList.add('hidden');
      const confirmBtn = $('btn-confirm-delete-account');
      if (confirmBtn) confirmBtn.disabled = !String(e.target.value || '').trim();
    });
    $('btn-confirm-delete-account')?.addEventListener('click', handleConfirmDeleteAccount);
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.authTab === 'login') {
          isGuestUpgradeMode = false;
          const migrateBanner = $('auth-guest-migrate-banner');
          if (migrateBanner) migrateBanner.classList.add('hidden');
        }
        setAuthTab(btn.dataset.authTab);
      });
    });

    const loginForm = $('auth-login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const userId = $('auth-login-id').value;
        const password = $('auth-login-pw').value;
        const remember = Boolean($('auth-remember-chk')?.checked);
        const res = Storage.loginUser({ userId, password, remember });
        if (!res.ok) {
          showAuthError('auth-login-error', res.error);
          return;
        }
        $('auth-login-pw').value = '';
        await enterAppForCurrentUser();
        showToast(`${res.user.nickname}님, 환영합니다!`, 'success');
      });
    }

    const signupForm = $('auth-signup-form');
    if (signupForm) {
      signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nickname = $('auth-signup-nick').value;
        const userId = $('auth-signup-id').value;
        const password = $('auth-signup-pw').value;
        const password2 = $('auth-signup-pw2').value;
        const trackRadio = document.querySelector('input[name="auth-signup-track"]:checked');
        const defaultTrack = trackRadio ? trackRadio.value : 'ib';

        if (password !== password2) {
          showAuthError('auth-signup-error', '비밀번호와 비밀번호 확인이 일치하지 않습니다.');
          return;
        }

        const shouldMigrateGuest = isGuestUpgradeMode && Boolean(Storage.getCurrentUser()?.isGuest);
        const res = Storage.registerUser({ nickname, userId, password, defaultTrack });
        if (!res.ok) {
          showAuthError('auth-signup-error', res.error);
          return;
        }

        if (shouldMigrateGuest) {
          await Storage.migrateGuestToUser(res.user.id, defaultTrack);
        }

        signupForm.reset();
        await enterAppForCurrentUser({ skipTrackLauncher: true });
        showToast(
          shouldMigrateGuest
            ? `${res.user.nickname}님 계정 생성 완료! 게스트에서 작성한 내용이 모두 저장되었습니다.`
            : `${res.user.nickname}님 계정 생성 완료! (${defaultTrack === 'general' ? '일반과정' : 'IB 과정'} 시작)`,
          'success'
        );
      });
    }

    const guestBtn = $('btn-auth-guest');
    if (guestBtn) {
      guestBtn.addEventListener('click', async () => {
        await Storage.loginAsGuest();
        await enterAppForCurrentUser();
        showToast('게스트(체험하기) 모드로 시작합니다. 나가면 임시 데이터는 자동 삭제됩니다.', 'info');
      });
    }

    const guestUpgradeBtn = $('btn-guest-upgrade');
    if (guestUpgradeBtn) {
      guestUpgradeBtn.addEventListener('click', () => {
        openAuthGate('signup', { fromGuestUpgrade: true });
      });
    }

    const logoutBtn = $('btn-header-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', handleLogout);
    }

    // Immediate guest data purge when closing tab/window or navigating away
    const purgeGuestOnExit = () => {
      const curUser = Storage.getCurrentUser();
      if (!curUser || curUser.isGuest) {
        Storage.clearGuestDataSync();
      }
    };
    window.addEventListener('pagehide', purgeGuestOnExit);
    window.addEventListener('beforeunload', purgeGuestOnExit);
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    applyTheme(Storage.getTheme());
    applyCurriculumTrackUI();
    updateApiStatusUI();
    closeMobileSidebar();
    bindEvents();
    bindAuthEvents();

    try {
      await Storage.init();

      const activeUser = Storage.getCurrentUser();
      if (!activeUser || activeUser.isGuest) {
        // Clean any leftover guest data on fresh load so every guest session starts clean
        await Storage.clearGuestData();
        openAuthGate('login');
        return;
      }

      await enterAppForCurrentUser();
    } catch (err) {
      console.error('Initialization failed:', err);
      showToast('저장소 초기화에 실패했습니다. 브라우저 설정을 확인해 주세요.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
