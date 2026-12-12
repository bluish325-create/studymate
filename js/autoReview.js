/* ==========================================================================
   StudyMate — Ebbinghaus Forgetting-Curve Local Review Reminder Module
   - Zero server push: uses local storage + Browser Notification API / SW scheduler
   - Idle detection (default 5 min, configurable) + background/exit trigger
   ========================================================================== */

(function (global) {
  'use strict';

  // 에빙하우스 망각곡선 기본 복습 간격 (분 단위): 20분, 1시간, 1일, 3일, 7일, 30일
  const EBBINGHAUS_INTERVALS_MIN = [20, 60, 1440, 4320, 10080, 43200];
  const EBBINGHAUS_LABELS = ['20분 후', '1시간 후', '1일 후', '3일 후', '7일 후', '30일 후'];
  const DEFAULT_IDLE_MINUTES = 5;

  let hooks = {};
  let isIdle = false;
  let idleSinceAt = null;
  let idleTimerId = null;
  let lastActivityThrottle = 0;
  let localTimers = new Map(); // itemId -> timeoutId
  let initialized = false;
  let selectedItemId = null;
  let sessionNotifiedFsrs = false;

  function getFSRS() {
    return global.StudyApp && global.StudyApp.FSRS;
  }

  function getStorage() {
    return global.StudyApp && global.StudyApp.Storage;
  }

  function getState() {
    const Storage = getStorage();
    const FSRS = getFSRS();
    const saved = Storage && typeof Storage.getAutoReviewState === 'function'
      ? Storage.getAutoReviewState()
      : null;
    const rawCal = saved && saved.calibration ? saved.calibration : null;
    return {
      autoReviewEnabled: Boolean(saved && saved.autoReviewEnabled),
      idleMinutes:
        saved && Number.isFinite(Number(saved.idleMinutes)) && Number(saved.idleMinutes) > 0
          ? Number(saved.idleMinutes)
          : DEFAULT_IDLE_MINUTES,
      items: saved && saved.items && typeof saved.items === 'object' ? saved.items : {},
      scheduledIds: Array.isArray(saved && saved.scheduledIds) ? saved.scheduledIds : [],
      calibration: FSRS ? FSRS.normalizeCalibration(rawCal) : rawCal,
    };
  }

  function saveState(patch) {
    const Storage = getStorage();
    if (!Storage || typeof Storage.saveAutoReviewState !== 'function') return getState();
    const cur = getState();
    const next = { ...cur, ...(patch || {}), updatedAt: Date.now() };
    Storage.saveAutoReviewState(next);
    return next;
  }

  function formatIntervalLabel(stageIndex) {
    const idx = Math.max(0, Math.min(EBBINGHAUS_INTERVALS_MIN.length - 1, Number(stageIndex) || 0));
    return EBBINGHAUS_LABELS[idx] || `${EBBINGHAUS_INTERVALS_MIN[idx]}분 후`;
  }

  function formatDateTimeShort(ts) {
    if (!ts) return '미예약';
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  function getNotificationPermission() {
    if (!('Notification' in global)) return 'unsupported';
    return global.Notification.permission;
  }

  async function ensureNotificationPermission() {
    if (!('Notification' in global)) {
      hooks.showToast?.('이 브라우저는 로컬 알림(Notification API)을 지원하지 않습니다.', 'error');
      return false;
    }
    if (global.Notification.permission === 'granted') return true;
    if (global.Notification.permission === 'denied') {
      hooks.showToast?.('브라우저 알림 권한이 차단되어 있습니다. 사이트 설정에서 알림을 허용해 주세요.', 'error');
      return false;
    }
    try {
      const result = await global.Notification.requestPermission();
      if (result === 'granted') return true;
      hooks.showToast?.('알림 권한이 허용되지 않아 자동 복습 알림을 켤 수 없습니다.', 'info');
      return false;
    } catch (_) {
      return false;
    }
  }

  function syncItemsWithNotes() {
    const st = getState();
    const FSRS = getFSRS();
    const notes = typeof hooks.getNotes === 'function' ? hooks.getNotes() : [];
    const subjects = typeof hooks.getSubjects === 'function' ? hooks.getSubjects() : [];
    const subjMap = new Map(subjects.map((s) => [s.id, s.name]));
    const nextItems = { ...st.items };
    let changed = false;
    const now = Date.now();

    for (const n of notes) {
      if (!n || !n.id) continue;
      if (!nextItems[n.id]) {
        const base = n.updatedAt || now;
        const initCard = FSRS
          ? FSRS.ensureCardMemory({ createdAt: base }, now)
          : { stability: 0.4, difficulty: 7.19, lastReview: null, reps: 0, lapses: 0, history: [] };
        nextItems[n.id] = {
          ...initCard,
          itemId: n.id,
          title: n.title || '제목 없는 학습 노트',
          subjectName: subjMap.get(n.subject) || '',
          stageIndex: 0,
          completed: false,
          lastReviewedAt: null,
          nextReviewAt: base + EBBINGHAUS_INTERVALS_MIN[0] * 60 * 1000,
          scheduledAt: null,
        };
        changed = true;
      } else {
        const cur = nextItems[n.id];
        const newTitle = n.title || '제목 없는 학습 노트';
        const newSubj = subjMap.get(n.subject) || cur.subjectName || '';
        const needsFsrs = !Number.isFinite(Number(cur.stability)) || !Array.isArray(cur.history);
        if (cur.title !== newTitle || cur.subjectName !== newSubj || needsFsrs) {
          const ensured = FSRS ? FSRS.ensureCardMemory(cur, now) : cur;
          nextItems[n.id] = { ...ensured, title: newTitle, subjectName: newSubj };
          changed = true;
        }
      }
    }

    // Remove deleted notes
    const noteIds = new Set(notes.map((n) => n && n.id).filter(Boolean));
    for (const id of Object.keys(nextItems)) {
      if (!noteIds.has(id)) {
        delete nextItems[id];
        changed = true;
      }
    }

    if (changed) {
      saveState({ items: nextItems });
    }
    return nextItems;
  }

  function getIncompleteItems() {
    const items = syncItemsWithNotes();
    return Object.values(items).filter((it) => !it.completed && it.stageIndex < EBBINGHAUS_INTERVALS_MIN.length);
  }

  function postMessageToSW(payload) {
    try {
      if (!('serviceWorker' in navigator)) return;
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage(payload);
      } else {
        navigator.serviceWorker.ready
          .then((reg) => reg && reg.active && reg.active.postMessage(payload))
          .catch(() => {});
      }
    } catch (_) {}
  }

  function clearPageTimers() {
    localTimers.forEach((tid) => clearTimeout(tid));
    localTimers.clear();
  }

  function getNotifPrefs() {
    const Storage = getStorage();
    if (Storage && typeof Storage.getNotificationPrefs === 'function') {
      return Storage.getNotificationPrefs();
    }
    return {
      notifications_blocked: false,
      categories: {
        assignmentDeadline: true,
        studyTimer: true,
        dailyReminder: true,
        muteInAppToasts: false,
      },
    };
  }

  function syncBlockFlagToSW(blocked) {
    postMessageToSW({ type: 'SET_NOTIFICATION_BLOCKED', blocked: Boolean(blocked) });
  }

  function isMasterBlocked() {
    const prefs = getNotifPrefs();
    return Boolean(prefs.notifications_blocked) || getNotificationPermission() === 'denied';
  }

  function showLocalNotificationNow(item, categoryKey) {
    const prefs = getNotifPrefs();
    if (prefs.notifications_blocked) return;
    if (categoryKey && prefs.categories && prefs.categories[categoryKey] === false) return;
    if (getNotificationPermission() !== 'granted') return;
    const stageLabel = formatIntervalLabel(item.stageIndex);
    const title = `🧠 에빙하우스 복습 알림 (${stageLabel})`;
    const body = `${item.subjectName ? `[${item.subjectName}] ` : ''}${item.title} — 지금 복습하면 기억 정착률이 크게 높아집니다.`;
    const data = { itemId: item.itemId, stageIndex: item.stageIndex };

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      postMessageToSW({
        type: 'SHOW_AUTO_REVIEW_NOW',
        title,
        body,
        tag: `studymate-review-${item.itemId}`,
        data,
      });
      return;
    }

    try {
      const notif = new global.Notification(title, {
        body,
        tag: `studymate-review-${item.itemId}`,
        data,
      });
      notif.onclick = () => {
        try {
          global.focus();
        } catch (_) {}
        handleNotificationClick(item.itemId, item.stageIndex);
        notif.close();
      };
    } catch (_) {}
  }

  function cancelAllScheduledNotifications() {
    clearPageTimers();
    postMessageToSW({ type: 'CANCEL_ALL_AUTO_REVIEW' });
    const st = getState();
    const nextItems = { ...st.items };
    let changed = false;
    Object.keys(nextItems).forEach((id) => {
      if (nextItems[id].scheduledAt) {
        nextItems[id] = { ...nextItems[id], scheduledAt: null };
        changed = true;
      }
    });
    if (changed || st.scheduledIds.length > 0) {
      saveState({ items: nextItems, scheduledIds: [] });
    }
  }

  function scheduleReviewNotificationsOnExit(reason) {
    const st = getState();
    const prefs = getNotifPrefs();
    if (!st.autoReviewEnabled) return 0;
    if (prefs.notifications_blocked || prefs.categories.dailyReminder === false) return 0;
    if (getNotificationPermission() !== 'granted') return 0;

    // 유휴 상태 진입 시각(idleSinceAt) 또는 이탈 시점을 기준 시각(baseTime)으로 사용
    const baseTime = isIdle && idleSinceAt ? idleSinceAt : Date.now();
    const incomplete = getIncompleteItems();
    if (incomplete.length === 0) return 0;

    clearPageTimers();
    const nextItems = { ...st.items };
    const scheduledPayloads = [];
    const scheduledIds = [];

    incomplete.forEach((item) => {
      const stageIdx = Math.max(0, Math.min(EBBINGHAUS_INTERVALS_MIN.length - 1, Number(item.stageIndex) || 0));
      const intervalMs = EBBINGHAUS_INTERVALS_MIN[stageIdx] * 60 * 1000;
      const fsrsTargetAt = Number(item.nextReviewAt) > Date.now() ? Number(item.nextReviewAt) : 0;
      const scheduledAt = fsrsTargetAt || Math.max(Date.now() + 1000, baseTime + intervalMs);
      const delayMs = Math.max(1000, scheduledAt - Date.now());

      nextItems[item.itemId] = {
        ...item,
        scheduledAt,
        nextReviewAt: scheduledAt,
      };
      scheduledIds.push(item.itemId);

      const stageLabel = formatIntervalLabel(stageIdx);
      const title = `🧠 에빙하우스 복습 알림 (${stageLabel})`;
      const body = `${item.subjectName ? `[${item.subjectName}] ` : ''}${item.title} — 복습할 시간입니다!`;

      scheduledPayloads.push({
        itemId: item.itemId,
        stageIndex: stageIdx,
        title,
        body,
        scheduledAt,
        delayMs,
        tag: `studymate-review-${item.itemId}`,
        data: { itemId: item.itemId, stageIndex: stageIdx },
      });

      // Fallback in-page timer (useful when tab stays in background without full OS sleep)
      if (delayMs <= 2147483647) {
        const tid = setTimeout(() => {
          localTimers.delete(item.itemId);
          showLocalNotificationNow(nextItems[item.itemId]);
        }, delayMs);
        localTimers.set(item.itemId, tid);
      }
    });

    saveState({ items: nextItems, scheduledIds });
    postMessageToSW({
      type: 'SCHEDULE_AUTO_REVIEW_BATCH',
      reason: reason || 'exit',
      notifications: scheduledPayloads,
    });
    renderUI();
    return scheduledPayloads.length;
  }

  function resetIdleTimer() {
    if (idleTimerId) {
      clearTimeout(idleTimerId);
      idleTimerId = null;
    }
    if (isIdle) {
      isIdle = false;
      idleSinceAt = null;
      renderUI();
    }
    const st = getState();
    if (!st.autoReviewEnabled) return;
    const waitMs = Math.max(1, st.idleMinutes) * 60 * 1000;
    idleTimerId = setTimeout(() => {
      isIdle = true;
      idleSinceAt = Date.now();
      renderUI();
    }, waitMs);
  }

  function handleUserActivity() {
    const now = Date.now();
    if (now - lastActivityThrottle < 1000 && !isIdle) return;
    lastActivityThrottle = now;
    resetIdleTimer();
  }

  function handleAppReturn() {
    const st = getState();
    if (!st.autoReviewEnabled) return;
    // 사용자가 앱으로 복귀하면 아직 발송되지 않은 예약 로컬 알림을 취소
    cancelAllScheduledNotifications();
    resetIdleTimer();
    renderUI();
  }

  function markItemReviewed(itemId, gradeOrQuality) {
    if (!itemId) return null;
    const FSRS = getFSRS();
    const st = getState();
    const items = syncItemsWithNotes();
    const item = items[itemId];
    if (!item) return null;

    let grade = 3;
    if (gradeOrQuality === 1 || gradeOrQuality === '1' || gradeOrQuality === 'again') grade = 1;
    else if (gradeOrQuality === 2 || gradeOrQuality === '2' || gradeOrQuality === 'hard') grade = 2;
    else if (gradeOrQuality === 3 || gradeOrQuality === '3' || gradeOrQuality === 'good') grade = 3;
    else if (gradeOrQuality === 4 || gradeOrQuality === '4' || gradeOrQuality === 'easy') grade = 4;

    const now = Date.now();
    if (FSRS) {
      const res = FSRS.applyReview(item, grade, st.calibration, now);
      const updated = {
        ...res.updatedItem,
        stageIndex: Math.min(EBBINGHAUS_INTERVALS_MIN.length - 1, Math.max(0, res.updatedItem.reps - 1)),
      };
      items[itemId] = updated;
      const nextCal = FSRS.calibrateFromItems(items, st.calibration);
      saveState({ items, calibration: nextCal });
      renderUI();
      hooks.showToast?.(
        `"${updated.title}" 기록 완료! 기억 안정성 S'=${updated.stability.toFixed(1)}일 · 다음 복습: ${res.simulation.intervalLabel}`,
        grade === 1 ? 'info' : 'success'
      );
      return updated;
    }

    const currentStage = Number(item.stageIndex) || 0;
    const nextStage = grade === 1 ? 0 : grade === 4 ? currentStage + 2 : currentStage + 1;
    const nextReviewAt = now + EBBINGHAUS_INTERVALS_MIN[Math.min(nextStage, EBBINGHAUS_INTERVALS_MIN.length - 1)] * 60 * 1000;
    const updated = {
      ...item,
      stageIndex: Math.min(nextStage, EBBINGHAUS_INTERVALS_MIN.length - 1),
      completed: false,
      lastReviewedAt: now,
      nextReviewAt,
      scheduledAt: null,
    };
    items[itemId] = updated;
    saveState({ items });
    renderUI();
    return updated;
  }

  function handleNotificationClick(itemId, stageIndex) {
    if (!itemId) return;
    if (typeof hooks.openNoteById === 'function') {
      hooks.openNoteById(itemId);
    }
    const items = syncItemsWithNotes();
    const item = items[itemId];
    const stageTxt = formatIntervalLabel(stageIndex != null ? stageIndex : item?.stageIndex || 0);
    hooks.showToast?.(`에빙하우스 복습 알림(${stageTxt}) 항목으로 이동했습니다.`, 'info');
    renderUI();
  }

  function setMasterBlocked(blocked) {
    const Storage = getStorage();
    const nextBlocked = Boolean(blocked);
    if (Storage && typeof Storage.saveNotificationPrefs === 'function') {
      Storage.saveNotificationPrefs({ notifications_blocked: nextBlocked });
    }
    syncBlockFlagToSW(nextBlocked);
    if (nextBlocked) {
      cancelAllScheduledNotifications();
    } else if (getState().autoReviewEnabled) {
      resetIdleTimer();
    }
    hooks.onNotificationPrefsChanged?.();
    renderUI();
    hooks.showToast?.(
      nextBlocked
        ? '🔕 브라우저 및 시스템 알림이 즉시 차단되었습니다.'
        : '🔔 알림 차단이 해제되었습니다.',
      'info',
      { force: true }
    );
  }

  function setCategoryPref(catKey, enabled) {
    const Storage = getStorage();
    if (Storage && typeof Storage.saveNotificationPrefs === 'function') {
      Storage.saveNotificationPrefs({ categories: { [catKey]: Boolean(enabled) } });
    }
    if (catKey === 'dailyReminder' && !enabled) {
      cancelAllScheduledNotifications();
    }
    hooks.onNotificationPrefsChanged?.();
    renderUI();
  }

  async function toggleAutoReview(forceVal) {
    const st = getState();
    const nextEnabled = typeof forceVal === 'boolean' ? forceVal : !st.autoReviewEnabled;

    if (nextEnabled) {
      if (getNotifPrefs().notifications_blocked) {
        hooks.showToast?.('현재 알림 차단(방해 금지) 상태입니다. 알림 설정에서 차단을 먼저 해제해 주세요.', 'info', { force: true });
        const pop = document.getElementById('auto-review-popover');
        if (pop) {
          pop.classList.remove('hidden');
          renderPopover(getState());
        }
        return false;
      }
      const granted = await ensureNotificationPermission();
      if (!granted) {
        saveState({ autoReviewEnabled: false });
        renderUI();
        return false;
      }
      saveState({ autoReviewEnabled: true });
      syncItemsWithNotes();
      resetIdleTimer();
      renderUI();
      hooks.showToast?.(
        `자동 복습이 켜졌습니다! (${st.idleMinutes}분 비활동 또는 앱 이탈 시 에빙하우스 로컬 알림 예약)`,
        'success'
      );
      return true;
    } else {
      saveState({ autoReviewEnabled: false });
      isIdle = false;
      idleSinceAt = null;
      if (idleTimerId) {
        clearTimeout(idleTimerId);
        idleTimerId = null;
      }
      cancelAllScheduledNotifications();
      renderUI();
      hooks.showToast?.('자동 복습이 꺼졌으며 예약된 로컬 알림이 모두 취소되었습니다.', 'info');
      return false;
    }
  }

  function setIdleMinutes(mins) {
    const valid = Math.max(1, Math.min(120, Math.round(Number(mins) || DEFAULT_IDLE_MINUTES)));
    saveState({ idleMinutes: valid });
    resetIdleTimer();
    renderUI();
  }

  function renderUI() {
    const st = getState();
    const prefs = getNotifPrefs();
    const permDenied = getNotificationPermission() === 'denied';
    const blocked = Boolean(prefs.notifications_blocked) || permDenied;
    const wrap = document.getElementById('auto-review-wrap');
    const toggleBtn = document.getElementById('btn-auto-review-toggle');
    const bellIcon = document.getElementById('auto-review-bell-icon');
    const stateLabel = document.getElementById('auto-review-btn-state');
    const pop = document.getElementById('auto-review-popover');

    if (wrap) {
      wrap.classList.toggle('is-blocked', blocked);
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', !blocked && st.autoReviewEnabled);
      toggleBtn.classList.toggle('is-blocked', blocked);
      toggleBtn.setAttribute('aria-pressed', String(!blocked && st.autoReviewEnabled));
      toggleBtn.title = blocked
        ? '알림 차단됨 (방해 금지 모드) — 클릭하거나 ▾ 메뉴에서 해제'
        : '에빙하우스 망각곡선 기반 자동 복습 로컬 알림 켜기/끄기';
    }
    if (bellIcon) {
      bellIcon.textContent = blocked ? '🔕' : '🔔';
    }
    const FSRS = getFSRS();
    const dueCount = FSRS
      ? Object.values(st.items || {}).filter((it) => FSRS.getItemRetrievability(it, st.calibration) < FSRS.TARGET_RETENTION).length
      : 0;

    if (stateLabel) {
      stateLabel.textContent = blocked
        ? '차단'
        : st.autoReviewEnabled
          ? dueCount > 0 ? `ON·${dueCount}` : 'ON'
          : dueCount > 0 ? `OFF·${dueCount}` : 'OFF';
    }

    if (!blocked && st.autoReviewEnabled && dueCount > 0 && !sessionNotifiedFsrs && prefs.categories.dailyReminder !== false) {
      sessionNotifiedFsrs = true;
      hooks.showToast?.(`기억률 90% 미만 복습 권장 항목 ${dueCount}건이 있습니다. [자동학습]에서 복습하세요.`, 'info');
    }

    if (pop && !pop.classList.contains('hidden')) {
      renderPopover(st);
    }

    const settingsNotifPanel = document.getElementById('settings-notifications-container');
    if (settingsNotifPanel) {
      renderNotificationBlockCard(settingsNotifPanel, { showGuide: true });
    }

    renderActiveNoteReviewBanner(st);

    const arPane = document.getElementById('pane-auto-review');
    if (arPane && !arPane.classList.contains('hidden')) {
      renderWorkspacePane(st);
    }
  }

  function renderForgettingCurveSvg(item, cal, now) {
    const FSRS = getFSRS();
    if (!FSRS || !item) return '';
    const w20 = cal ? cal.w20 : FSRS.DEFAULT_W20;
    const card = FSRS.ensureCardMemory(item, now);
    const sPersonal = Math.max(0.1, card.stability);
    const sBaseline = FSRS.DEFAULT_WEIGHTS[0];
    const elapsedDays = FSRS.getElapsedDays(card, now);
    const optInterval = FSRS.computeOptimalInterval(sPersonal, FSRS.TARGET_RETENTION, w20);
    const maxDays = Math.max(7, Math.ceil(Math.max(optInterval * 1.4, elapsedDays * 1.25, 10)));

    const W = 520;
    const H = 190;
    const padL = 40;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const toX = (d) => padL + (Math.min(maxDays, Math.max(0, d)) / maxDays) * plotW;
    const toY = (r) => padT + (1 - Math.min(1, Math.max(0, r))) * plotH;

    const steps = 36;
    const basePts = [];
    const persPts = [];
    for (let i = 0; i <= steps; i++) {
      const d = (maxDays * i) / steps;
      const rBase = FSRS.computeRetrievability(d, sBaseline, FSRS.DEFAULT_W20);
      const rPers = FSRS.computeRetrievability(d, sPersonal, w20);
      basePts.push(`${toX(d).toFixed(1)},${toY(rBase).toFixed(1)}`);
      persPts.push(`${toX(d).toFixed(1)},${toY(rPers).toFixed(1)}`);
    }

    const y90 = toY(0.9).toFixed(1);
    const curR = FSRS.computeRetrievability(elapsedDays, sPersonal, w20);
    const curX = toX(elapsedDays).toFixed(1);
    const curY = toY(curR).toFixed(1);
    const optX = toX(optInterval).toFixed(1);

    return `
      <svg class="ar-curve-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="개인 FSRS 결합 망각곡선 그래프">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" class="ar-axis-line" />
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" class="ar-axis-line" />
        <line x1="${padL}" y1="${y90}" x2="${W - padR}" y2="${y90}" class="ar-target-line" />
        <text x="${padL + 4}" y="${Number(y90) - 4}" class="ar-target-label">목표 90%</text>
        <polyline points="${basePts.join(' ')}" class="ar-curve-baseline" fill="none" />
        <polyline points="${persPts.join(' ')}" class="ar-curve-personal" fill="none" />
        <line x1="${optX}" y1="${y90}" x2="${optX}" y2="${H - padB}" class="ar-opt-line" />
        <circle cx="${optX}" cy="${y90}" r="4.5" class="ar-opt-dot" />
        <circle cx="${curX}" cy="${curY}" r="5" class="ar-cur-dot" />
        <text x="${padL}" y="${H - 8}" class="ar-axis-text">0일</text>
        <text x="${W - padR}" y="${H - 8}" text-anchor="end" class="ar-axis-text">${maxDays}일</text>
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="ar-axis-text">100%</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="ar-axis-text">0%</text>
      </svg>
    `;
  }

  function renderWorkspacePane(stateOverride) {
    const container = document.getElementById('pane-auto-review');
    if (!container) return;
    const FSRS = getFSRS();
    const st = stateOverride || getState();
    const cal = st.calibration || (FSRS ? FSRS.getDefaultCalibration() : { w20: 0.2, sampleCount: 0 });
    const prefs = getNotifPrefs();
    const blocked = Boolean(prefs.notifications_blocked) || getNotificationPermission() === 'denied';
    const now = Date.now();
    const items = Object.values(syncItemsWithNotes())
      .map((it) => {
        const card = FSRS ? FSRS.ensureCardMemory(it, now) : it;
        const rNow = FSRS ? FSRS.getItemRetrievability(card, cal, now) : 1;
        return { ...card, rNow };
      })
      .sort((a, b) => a.rNow - b.rNow || (a.nextReviewAt || 0) - (b.nextReviewAt || 0));

    const notesById = {};
    (typeof hooks.getNotes === 'function' ? hooks.getNotes() : []).forEach((n) => {
      if (n && n.id) notesById[n.id] = n;
    });

    if (!selectedItemId || !items.some((it) => it.itemId === selectedItemId)) {
      selectedItemId = items[0] ? items[0].itemId : null;
    }
    const selectedItem = items.find((it) => it.itemId === selectedItemId) || items[0] || null;

    const dueItems = items.filter((it) => it.rNow < (FSRS ? FSRS.TARGET_RETENTION : 0.9));
    const avgS = items.length ? items.reduce((s, it) => s + (it.stability || 0), 0) / items.length : 0;
    const avgR = items.length ? (items.reduce((s, it) => s + it.rNow, 0) / items.length) * 100 : 100;
    const esc = global.StudyApp?.Markdown?.escapeHtml || ((s) => String(s || ''));

    container.innerHTML = `
      <div class="pane-header ar-ws-header">
        <div class="ar-ws-title-group">
          <h2 class="ar-ws-title">🧠 FSRS 개인 기억 안정성 · 자동학습</h2>
          <span class="ar-ws-badge ${dueItems.length > 0 ? 'due' : ''}">권장 복습(R&lt;90%) ${dueItems.length}건</span>
        </div>
        <div class="ar-ws-actions">
          <button id="btn-ar-ws-toggle" class="btn btn-sm ${!blocked && st.autoReviewEnabled ? 'btn-primary' : 'btn-secondary'}" type="button">
            ${blocked ? '🔕 알림 차단됨' : st.autoReviewEnabled ? '🔔 자동 복습 ON' : '🔔 자동 복습 OFF'}
          </button>
          <button id="btn-ar-ws-back-study" class="btn btn-secondary btn-sm" type="button">📚 일반 학습</button>
        </div>
      </div>
      <div class="pane-scroll ar-ws-scroll">
        <div class="ar-ws-summary-grid">
          <div class="ar-ws-stat-card">
            <span class="ar-ws-stat-label">평균 기억 안정성 (S')</span>
            <strong class="ar-ws-stat-value">${avgS.toFixed(1)}일</strong>
          </div>
          <div class="ar-ws-stat-card">
            <span class="ar-ws-stat-label">현재 예측 기억률 (R)</span>
            <strong class="ar-ws-stat-value">${avgR.toFixed(1)}%</strong>
          </div>
          <div class="ar-ws-stat-card">
            <span class="ar-ws-stat-label">오늘 복습 권장</span>
            <strong class="ar-ws-stat-value ${dueItems.length > 0 ? 'is-warn' : ''}">${dueItems.length}건</strong>
          </div>
          <div class="ar-ws-stat-card">
            <span class="ar-ws-stat-label">개인 보정 (w20=${cal.w20})</span>
            <select id="select-ar-ws-idle" class="form-select ar-idle-select" aria-label="비활동 기준 시간">
              <option value="1" ${st.idleMinutes === 1 ? 'selected' : ''}>유휴 1분</option>
              <option value="3" ${st.idleMinutes === 3 ? 'selected' : ''}>유휴 3분</option>
              <option value="5" ${st.idleMinutes === 5 ? 'selected' : ''}>유휴 5분</option>
              <option value="10" ${st.idleMinutes === 10 ? 'selected' : ''}>유휴 10분</option>
              <option value="15" ${st.idleMinutes === 15 ? 'selected' : ''}>유휴 15분</option>
            </select>
          </div>
        </div>

        ${
          selectedItem && FSRS
            ? `
            <section class="ar-curve-panel" aria-label="항목별 FSRS 결합 망각곡선">
              <div class="ar-curve-head">
                <div>
                  <div class="ar-curve-title">📈 망각곡선 분석: ${esc(selectedItem.title)}</div>
                  <div class="ar-curve-sub">
                    안정성 S'=${selectedItem.stability.toFixed(1)}일 · 난이도 D=${selectedItem.difficulty.toFixed(1)} · 현재 기억률 R=${(selectedItem.rNow * 100).toFixed(1)}% · 개인 보정 ${cal.sampleCount || 0}회 누적
                  </div>
                </div>
                <div class="ar-curve-legend">
                  <span class="ar-leg-item"><i class="ar-leg-dash"></i>초기 곡선</span>
                  <span class="ar-leg-item"><i class="ar-leg-solid"></i>내 FSRS 곡선(S')</span>
                </div>
              </div>
              ${renderForgettingCurveSvg(selectedItem, cal, now)}
            </section>
          `
            : ''
        }

        <div class="ar-ws-cards">
          ${
            items.length === 0
              ? '<div class="ar-ws-empty">저장된 학습 노트가 아직 없습니다. 일반 학습에서 노트를 작성하면 자동으로 FSRS 기억 안정성 추적 대기열에 추가됩니다.</div>'
              : items
                  .map((it) => {
                    const noteObj = notesById[it.itemId];
                    const rawText = (noteObj?.content || '').replace(/\s+/g, ' ').trim();
                    const snippet = rawText ? (rawText.length > 160 ? rawText.slice(0, 160) + '…' : rawText) : '작성된 본문 미리보기가 없습니다.';
                    const isDue = it.rNow < (FSRS ? FSRS.TARGET_RETENTION : 0.9);
                    const isSelected = selectedItem && selectedItem.itemId === it.itemId;
                    const previews = FSRS ? FSRS.previewAllGrades(it, cal, now) : [];
                    return `
                      <article class="ar-ws-card ${isDue ? 'is-due' : ''} ${isSelected ? 'is-selected' : ''}" data-ar-select-item="${it.itemId}">
                        <div class="ar-ws-card-top">
                          <div class="ar-ws-card-meta">
                            <span class="ar-ws-subj-pill">${esc(it.subjectName || '과목')}</span>
                            <span class="ar-ws-stage-pill ${isDue ? 'due' : ''}">R ${(it.rNow * 100).toFixed(1)}%</span>
                            <span class="ar-ws-stage-pill">S' ${it.stability.toFixed(1)}일 · D ${it.difficulty.toFixed(1)}</span>
                            ${isDue ? '<span class="ar-ws-due-tag">복습 권장</span>' : ''}
                          </div>
                          <span class="ar-ws-next-time">복습 ${it.reps}회 · 망각 ${it.lapses}회</span>
                        </div>
                        <h3 class="ar-ws-card-title">${esc(it.title || '제목 없는 노트')}</h3>
                        <p class="ar-ws-snippet">${esc(snippet)}</p>
                        <div class="ar-fsrs-grade-grid">
                          ${previews
                            .map(
                              (pv) => `
                              <button type="button" class="ar-grade-btn grade-${pv.key}" data-ar-ws-rate="${it.itemId}" data-grade="${pv.grade}">
                                <span class="ar-grade-preview">S' ${pv.stability}일 · ${pv.intervalLabel}</span>
                                <strong class="ar-grade-label">${pv.label} (${pv.sub})</strong>
                              </button>
                            `
                            )
                            .join('')}
                        </div>
                        <div class="ar-ws-card-actions">
                          <button type="button" class="btn btn-secondary btn-sm" data-ar-select-btn="${it.itemId}">📈 곡선 보기</button>
                          <button type="button" class="btn btn-ghost btn-sm" data-ar-ws-open="${it.itemId}">노트에서 열기 →</button>
                        </div>
                      </article>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    const wsToggle = document.getElementById('btn-ar-ws-toggle');
    if (wsToggle) wsToggle.addEventListener('click', () => toggleAutoReview());

    const wsBack = document.getElementById('btn-ar-ws-back-study');
    if (wsBack) wsBack.addEventListener('click', () => global.StudyApp?.IAEA?.setMode('study'));

    const wsIdleSel = document.getElementById('select-ar-ws-idle');
    if (wsIdleSel) wsIdleSel.addEventListener('change', () => setIdleMinutes(wsIdleSel.value));

    container.querySelectorAll('[data-ar-ws-rate]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedItemId = btn.dataset.arWsRate;
        markItemReviewed(btn.dataset.arWsRate, Number(btn.dataset.grade));
      });
    });

    container.querySelectorAll('[data-ar-select-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedItemId = btn.dataset.arSelectBtn;
        renderWorkspacePane();
      });
    });

    container.querySelectorAll('[data-ar-ws-open]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleNotificationClick(btn.dataset.arWsOpen);
      });
    });
  }

  function renderNotificationBlockCard(container, options) {
    if (!container) return;
    const prefs = getNotifPrefs();
    const perm = getNotificationPermission();
    const permDenied = perm === 'denied';
    const masterBlocked = Boolean(prefs.notifications_blocked) || permDenied;
    const opts = options || {};

    container.innerHTML = `
      <div class="notif-block-card ${masterBlocked ? 'is-blocked' : ''}">
        <div class="notif-master-row">
          <div class="notif-master-info">
            <span class="notif-master-title">${masterBlocked ? '🔕 브라우저 알림 차단됨 (방해 금지)' : '🔔 브라우저 및 앱 알림 허용 중'}</span>
            ${
              permDenied
                ? '<span class="notif-denied-badge">브라우저에서 차단됨</span>'
                : '<span class="notif-master-sub">켜면 시스템 알림과 비프음을 즉시 100% 차단합니다.</span>'
            }
          </div>
          <button
            type="button"
            class="btn ${masterBlocked ? 'btn-primary' : 'btn-danger'} btn-sm"
            data-notif-master-toggle="true"
            ${permDenied ? 'disabled' : ''}
          >
            ${masterBlocked ? '🔔 알림 차단 해제' : '🔕 브라우저 알림 차단 (끄기)'}
          </button>
        </div>

        <div class="notif-category-list">
          <label class="notif-cat-row">
            <span>📌 과제 마감 임박 알림 (D-1 / D-Day)</span>
            <input type="checkbox" data-notif-cat="assignmentDeadline" ${prefs.categories.assignmentDeadline ? 'checked' : ''} ${masterBlocked ? 'disabled' : ''} />
          </label>
          <label class="notif-cat-row">
            <span>⏱️ 공부 타이머 완료 알림</span>
            <input type="checkbox" data-notif-cat="studyTimer" ${prefs.categories.studyTimer ? 'checked' : ''} ${masterBlocked ? 'disabled' : ''} />
          </label>
          <label class="notif-cat-row">
            <span>🧠 일일 학습 리마인더 (자동 복습)</span>
            <input type="checkbox" data-notif-cat="dailyReminder" ${prefs.categories.dailyReminder ? 'checked' : ''} ${masterBlocked ? 'disabled' : ''} />
          </label>
          <label class="notif-cat-row">
            <span>🤫 앱 내 토스트 팝업까지 모두 숨기기 (완전 방해 금지)</span>
            <input type="checkbox" data-notif-cat="muteInAppToasts" ${prefs.categories.muteInAppToasts ? 'checked' : ''} />
          </label>
        </div>

        ${
          opts.showGuide !== false
            ? `
          <div class="notif-browser-guide">
            앱 내 스위치를 끄면 StudyMate의 모든 알림이 즉시 중단됩니다. 브라우저 자체 권한까지 차단하려면 주소창 왼쪽 자물쇠(또는 설정) 아이콘 → '알림'을 '차단'으로 변경하세요.
          </div>
        `
            : ''
        }
      </div>
    `;

    const masterBtn = container.querySelector('[data-notif-master-toggle]');
    if (masterBtn) {
      masterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (permDenied) return;
        setMasterBlocked(!prefs.notifications_blocked);
      });
    }

    container.querySelectorAll('[data-notif-cat]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        e.stopPropagation();
        setCategoryPref(chk.dataset.notifCat, chk.checked);
      });
    });
  }

  function renderActiveNoteReviewBanner(st) {
    const banner = document.getElementById('auto-review-note-banner');
    if (!banner) return;
    const activeNote = typeof hooks.getActiveNote === 'function' ? hooks.getActiveNote() : null;
    if (!activeNote || !st.autoReviewEnabled) {
      banner.classList.add('hidden');
      return;
    }
    const items = syncItemsWithNotes();
    const item = items[activeNote.id];
    if (!item) {
      banner.classList.add('hidden');
      return;
    }

    banner.classList.remove('hidden');
    const stageTxt = item.completed
      ? '6단계 최종 마스터 완료'
      : `${item.stageIndex + 1}단계 (${formatIntervalLabel(item.stageIndex)}) · 예정: ${formatDateTimeShort(item.nextReviewAt)}`;
    banner.innerHTML = `
      <div class="ar-banner-info">
        <span class="ar-banner-pill">🔔 에빙하우스 복습</span>
        <span class="ar-banner-text">${stageTxt}</span>
      </div>
      <button id="btn-ar-complete-active" class="btn btn-primary btn-sm" type="button" ${item.completed ? 'disabled' : ''}>
        ${item.completed ? '✓ 마스터 완료' : '✓ 복습 완료 (다음 단계)'}
      </button>
    `;
    const btn = document.getElementById('btn-ar-complete-active');
    if (btn && !item.completed) {
      btn.addEventListener('click', () => markItemReviewed(item.itemId));
    }
  }

  function renderPopover(st) {
    const body = document.getElementById('auto-review-pop-body');
    if (!body) return;
    const perm = getNotificationPermission();
    const permText =
      perm === 'granted' ? '허용됨' : perm === 'denied' ? '차단됨' : perm === 'unsupported' ? '미지원' : '요청 필요';
    const items = Object.values(syncItemsWithNotes()).sort(
      (a, b) => Number(a.completed) - Number(b.completed) || (a.nextReviewAt || 0) - (b.nextReviewAt || 0)
    );

    const idleStatusText = isIdle
      ? `유휴 상태 (${formatDateTimeShort(idleSinceAt)}~)`
      : st.autoReviewEnabled
        ? `활동 감지 중 (${st.idleMinutes}분 유휴 기준)`
        : '비활성';

    body.innerHTML = `
      <div id="ar-pop-notif-controls"></div>

      <div class="ar-pop-meta-row">
        <span>알림 권한: <strong>${permText}</strong></span>
        <span>상태: <strong>${idleStatusText}</strong></span>
      </div>

      <div class="ar-pop-setting-row">
        <label for="select-ar-idle-min">비활동 기준 시간</label>
        <select id="select-ar-idle-min" class="form-select ar-idle-select">
          <option value="1" ${st.idleMinutes === 1 ? 'selected' : ''}>1분 (테스트용)</option>
          <option value="3" ${st.idleMinutes === 3 ? 'selected' : ''}>3분</option>
          <option value="5" ${st.idleMinutes === 5 ? 'selected' : ''}>5분 (기본값)</option>
          <option value="10" ${st.idleMinutes === 10 ? 'selected' : ''}>10분</option>
          <option value="15" ${st.idleMinutes === 15 ? 'selected' : ''}>15분</option>
        </select>
      </div>

      <div class="ar-pop-intervals">
        망각곡선 간격: ${EBBINGHAUS_LABELS.join(' → ')}
      </div>

      <div class="ar-pop-list">
        ${
          items.length === 0
            ? '<div class="ar-pop-empty">복습할 학습 노트가 없습니다.</div>'
            : items
                .slice(0, 8)
                .map(
                  (it) => `
                  <div class="ar-item-row ${it.completed ? 'done' : ''}">
                    <div class="ar-item-main" data-ar-open-item="${it.itemId}">
                      <div class="ar-item-title">${global.StudyApp.Markdown.escapeHtml(it.title)}</div>
                      <div class="ar-item-sub">
                        ${it.completed ? '완료됨 (마스터)' : `${it.stageIndex + 1}단계 (${formatIntervalLabel(it.stageIndex)}) · ${formatDateTimeShort(it.nextReviewAt)}`}
                      </div>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm" data-ar-done-item="${it.itemId}" ${it.completed ? 'disabled' : ''}>
                      ${it.completed ? '✓' : '복습 완료'}
                    </button>
                  </div>
                `
                )
                .join('')
        }
      </div>

      <div class="ar-pop-footer">
        <button id="btn-ar-open-workspace" class="btn btn-primary btn-sm" type="button">🧠 전체 자동학습 화면 열기</button>
        <button id="btn-ar-test-notif" class="btn btn-secondary btn-sm" type="button">🔔 테스트 알림 즉시 보내기</button>
      </div>
    `;

    renderNotificationBlockCard(document.getElementById('ar-pop-notif-controls'), { showGuide: true });

    const idleSel = document.getElementById('select-ar-idle-min');
    if (idleSel) {
      idleSel.addEventListener('change', () => setIdleMinutes(idleSel.value));
    }

    body.querySelectorAll('[data-ar-done-item]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        markItemReviewed(btn.dataset.arDoneItem);
      });
    });

    body.querySelectorAll('[data-ar-open-item]').forEach((el) => {
      el.addEventListener('click', () => {
        handleNotificationClick(el.dataset.arOpenItem);
        const p = document.getElementById('auto-review-popover');
        if (p) p.classList.add('hidden');
      });
    });

    const openWsBtn = document.getElementById('btn-ar-open-workspace');
    if (openWsBtn) {
      openWsBtn.addEventListener('click', () => {
        const p = document.getElementById('auto-review-popover');
        const m = document.getElementById('btn-auto-review-menu');
        if (p) p.classList.add('hidden');
        if (m) m.setAttribute('aria-expanded', 'false');
        global.StudyApp?.IAEA?.setMode('auto-review');
      });
    }

    const testBtn = document.getElementById('btn-ar-test-notif');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        const ok = await ensureNotificationPermission();
        if (!ok) return;
        const sample = items[0] || {
          itemId: 'test',
          title: 'StudyMate 에빙하우스 복습 테스트',
          subjectName: '자동 복습',
          stageIndex: 0,
        };
        showLocalNotificationNow(sample);
        hooks.showToast?.('로컬 테스트 알림을 발송했습니다.', 'success');
      });
    }
  }

  function bindEvents() {
    const toggleBtn = document.getElementById('btn-auto-review-toggle');
    const menuBtn = document.getElementById('btn-auto-review-menu');
    const pop = document.getElementById('auto-review-popover');
    const wrap = document.getElementById('auto-review-wrap');

    if (toggleBtn && !toggleBtn.dataset.bound) {
      toggleBtn.dataset.bound = 'true';
      toggleBtn.addEventListener('click', () => toggleAutoReview());
    }

    if (menuBtn && pop && !menuBtn.dataset.bound) {
      menuBtn.dataset.bound = 'true';
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = pop.classList.contains('hidden');
        pop.classList.toggle('hidden', !willOpen);
        menuBtn.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) {
          global.StudyApp?.positionHeaderPopover?.(menuBtn, pop);
          renderPopover(getState());
        }
      });

      document.addEventListener('click', (e) => {
        if (!pop.classList.contains('hidden') && wrap && !wrap.contains(e.target)) {
          pop.classList.add('hidden');
          menuBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    // Idle tracking listeners
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((evt) => {
      global.addEventListener(evt, handleUserActivity, { passive: true });
    });

    // Background / exit & return triggers
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        scheduleReviewNotificationsOnExit('visibility_hidden');
      } else if (document.visibilityState === 'visible') {
        handleAppReturn();
      }
    });

    global.addEventListener('pagehide', () => {
      scheduleReviewNotificationsOnExit('pagehide');
    });

    global.addEventListener('focus', () => {
      handleAppReturn();
    });

    // Listen for SW notification click messages
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'AUTO_REVIEW_CLICK' && e.data.itemId) {
          handleNotificationClick(e.data.itemId, e.data.stageIndex);
        }
      });
    }
  }

  function init(appHooks) {
    hooks = appHooks || {};
    if (!initialized) {
      initialized = true;
      bindEvents();
    }

    // Check URL query param if launched by clicking an OS notification
    try {
      const params = new URLSearchParams(global.location.search);
      const itemId = params.get('reviewItemId');
      const stageIdx = params.get('stageIndex');
      if (itemId) {
        setTimeout(() => handleNotificationClick(itemId, stageIdx), 200);
      }
    } catch (_) {}

    const st = getState();
    const prefs = getNotifPrefs();
    syncBlockFlagToSW(Boolean(prefs.notifications_blocked) || getNotificationPermission() === 'denied');
    if (st.autoReviewEnabled && !prefs.notifications_blocked) {
      cancelAllScheduledNotifications();
      resetIdleTimer();
    }
    renderUI();
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.AutoReview = {
    EBBINGHAUS_INTERVALS_MIN,
    DEFAULT_IDLE_MINUTES,
    init,
    toggleAutoReview,
    setMasterBlocked,
    setCategoryPref,
    setIdleMinutes,
    markItemReviewed,
    scheduleReviewNotificationsOnExit,
    cancelAllScheduledNotifications,
    renderNotificationBlockCard,
    getState,
    getIdleStatus: () => ({ isIdle, idleSinceAt }),
    renderUI,
    renderWorkspacePane,
  };
})(window);
