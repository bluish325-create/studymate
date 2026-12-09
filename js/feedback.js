/* ==========================================================================
   StudyMate — Beta Feedback Submission via Google Apps Script Webhook
   ========================================================================== */

// 아래 따옴표 안에 발급받은 Google Apps Script 웹 앱 URL(https://script.google.com/macros/s/.../exec)을 붙여넣으세요.
const GOOGLE_SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbwqfThdom9RqfjytAzrEnQbpGCENRDe9NGA1UzMCTwFuSypIlNi02I3VkW0mv08edOM/exec";
const APP_VERSION = "v0.9 Beta";

(function (global) {
  'use strict';

  let selectedType = '버그 제보';
  let isSending = false;
  let lastFailedReport = '';
  let hooks = {};

  function $(id) {
    return document.getElementById(id);
  }

  function getDeviceSummary() {
    const ua = navigator.userAgent || '';
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
    let os = 'Unknown OS';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Mac OS X/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';

    return `${isMobile ? 'Mobile' : 'Desktop'} · ${os} · ${browser} (${window.innerWidth}x${window.innerHeight})`;
  }

  function isWebhookConfigured() {
    const url = String(GOOGLE_SHEET_WEBHOOK_URL || '').trim();
    return /^https?:\/\/.+/i.test(url) && !url.includes('여기에_발급받은_웹앱_URL_붙여넣기');
  }

  async function copyTextFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  function setStatus(msg, kind) {
    const el = $('feedback-status-msg');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.className = 'alert-box hidden';
      return;
    }
    el.textContent = msg;
    el.className = `alert-box ${kind || ''}`.trim();
  }

  function hideFallbackBox() {
    const box = $('feedback-fallback-box');
    if (box) box.classList.add('hidden');
  }

  function showFallbackBox(reasonText, reportText) {
    lastFailedReport = reportText;
    const box = $('feedback-fallback-box');
    const reasonEl = $('feedback-fallback-reason');
    if (reasonEl) reasonEl.textContent = reasonText;
    if (box) box.classList.remove('hidden');
  }

  function openFeedbackModal() {
    const trackLabel = hooks.getTrackLabel ? hooks.getTrackLabel() : 'IB 과정 (IB Diploma)';
    const subjLabel = hooks.getSubjectLabel ? hooks.getSubjectLabel() : '미선택';
    const modeLabel = hooks.getModeLabel ? hooks.getModeLabel() : '일반 학습';
    const dateStr = hooks.getDateStr ? hooks.getDateStr() : new Date().toISOString().slice(0, 10);

    const envEl = $('feedback-env-summary');
    if (envEl) {
      envEl.textContent = `자동 첨부 정보: ${trackLabel} · ${modeLabel} · ${subjLabel} · ${APP_VERSION} · ${dateStr} (API 키·개인 노트 미포함)`;
    }

    setStatus('');
    hideFallbackBox();
    hooks.openModal?.('feedback-modal');
    setTimeout(() => $('input-feedback-text')?.focus(), 80);
  }

  async function handleSendFeedback() {
    if (isSending) return;
    const textEl = $('input-feedback-text');
    const sendBtn = $('btn-send-feedback');
    const message = (textEl ? textEl.value : '').trim();

    if (!message) {
      hooks.showToast?.('피드백 내용을 먼저 입력해 주세요.', 'error');
      textEl?.focus();
      return;
    }

    const trackLabel = hooks.getTrackLabel ? hooks.getTrackLabel() : 'IB 과정 (IB Diploma)';
    const subjLabel = hooks.getSubjectLabel ? hooks.getSubjectLabel() : '미선택';
    const payload = {
      type: selectedType,
      track: trackLabel,
      message,
      version: APP_VERSION,
      device: getDeviceSummary(),
    };

    const plainReport = [
      `[StudyMate 베타 피드백 (${APP_VERSION})]`,
      `- 유형: ${payload.type}`,
      `- 과정/과목: ${payload.track} · ${subjLabel}`,
      `- 기기: ${payload.device}`,
      `- 내용:`,
      payload.message,
    ].join('\n');

    setStatus('');
    hideFallbackBox();

    if (!isWebhookConfigured()) {
      const copied = await copyTextFallback(plainReport);
      showFallbackBox(
        copied
          ? '구글 시트 웹 앱 URL이 아직 설정되지 않아, 대신 피드백 내용을 클립보드에 복사했습니다. 카톡·DM에 바로 붙여넣어 전달해 주세요!'
          : '구글 시트 웹 앱 URL이 아직 설정되지 않았습니다. 아래 버튼으로 내용을 복사해 카톡·DM으로 전달해 주세요.',
        plainReport
      );
      return;
    }

    isSending = true;
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = '전송 중...';
    }

    try {
      await fetch(GOOGLE_SHEET_WEBHOOK_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (textEl) textEl.value = '';
      setStatus('피드백이 전달되었습니다! 감사합니다.', 'success');
      hooks.showToast?.('피드백이 전달되었습니다! 감사합니다.', 'success');

      setTimeout(() => {
        hooks.closeModal?.('feedback-modal');
        setStatus('');
      }, 1500);
    } catch (err) {
      console.error('[StudyMate Feedback] 전송 오류:', err);
      const copied = await copyTextFallback(plainReport);
      showFallbackBox(
        copied
          ? '네트워크 오류로 자동 전송에 실패해 내용을 클립보드에 자동 복사했습니다. 카톡·DM에 붙여넣어 전달해 주세요!'
          : '네트워크 오류로 자동 전송에 실패했습니다. 아래 버튼으로 내용을 복사해 카톡·DM으로 전달해 주세요.',
        plainReport
      );
      hooks.showToast?.('전송에 실패했습니다. 복사 안내를 이용해 주세요.', 'error');
    } finally {
      isSending = false;
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = '🚀 피드백 바로 전송';
      }
    }
  }

  function init(appHooks) {
    hooks = appHooks || {};

    const openBtn = $('btn-open-feedback');
    if (openBtn && !openBtn.dataset.bound) {
      openBtn.dataset.bound = 'true';
      openBtn.addEventListener('click', openFeedbackModal);
    }

    const chips = $('feedback-type-chips');
    if (chips && !chips.dataset.bound) {
      chips.dataset.bound = 'true';
      chips.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-feedback-type]');
        if (!chip) return;
        selectedType = chip.dataset.feedbackType;
        chips.querySelectorAll('[data-feedback-type]').forEach((b) => {
          b.classList.toggle('active', b === chip);
        });
      });
    }

    const sendBtn = $('btn-send-feedback');
    if (sendBtn && !sendBtn.dataset.bound) {
      sendBtn.dataset.bound = 'true';
      sendBtn.addEventListener('click', handleSendFeedback);
    }

    const fallbackCopyBtn = $('btn-feedback-fallback-copy');
    if (fallbackCopyBtn && !fallbackCopyBtn.dataset.bound) {
      fallbackCopyBtn.dataset.bound = 'true';
      fallbackCopyBtn.addEventListener('click', async () => {
        if (!lastFailedReport) return;
        const ok = await copyTextFallback(lastFailedReport);
        if (ok) {
          hooks.showToast?.('피드백 내용이 클립보드에 복사되었습니다! 카톡이나 DM에 붙여넣어 주세요.', 'success');
        } else {
          hooks.showToast?.('클립보드 복사가 제한되었습니다. 입력창 내용을 직접 복사해 주세요.', 'error');
        }
      });
    }
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.Feedback = {
    init,
    open: openFeedbackModal,
  };
})(window);
