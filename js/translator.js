/* ==========================================================================
   StudyMate — AI Context Translator (Selection Context + Full Document Compare)
   ========================================================================== */

(function (global) {
  'use strict';

  const Storage = global.StudyApp.Storage;
  const Gemini = global.StudyApp.Gemini;
  const Markdown = global.StudyApp.Markdown;

  const LS_LANG_KEY = 'studymate_translator_lang_v1';
  const LANGUAGES = [
    { id: '한국어', label: '한국어' },
    { id: '영어', label: '영어 (English)' },
    { id: '일본어', label: '일본어 (日本語)' },
    { id: '중국어', label: '중국어 (中文)' },
    { id: '스페인어', label: '스페인어 (Español)' },
    { id: '프랑스어', label: '프랑스어 (Français)' },
    { id: '독일어', label: '독일어 (Deutsch)' },
  ];

  let isEnabled = false;
  let targetLang = '한국어';
  let viewMode = 'compare'; // 'original' | 'translated' | 'compare'
  let fullBusy = false;
  let selectionBusy = false;
  let lastResult = null;
  let lastSelectedText = '';
  let selectionDebounce = null;
  let hooks = {};

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return Markdown.escapeHtml(String(str || ''));
  }

  function loadTargetLang() {
    try {
      const saved = localStorage.getItem(LS_LANG_KEY);
      if (saved && LANGUAGES.some((l) => l.id === saved)) {
        targetLang = saved;
      }
    } catch (_) {}
  }

  function saveTargetLang(lang) {
    targetLang = lang;
    try {
      localStorage.setItem(LS_LANG_KEY, lang);
    } catch (_) {}
  }

  function syncToolbarUI() {
    document.querySelectorAll('[data-toggle-translator]').forEach((btn) => {
      btn.classList.toggle('active', isEnabled);
      btn.setAttribute('aria-pressed', String(isEnabled));
    });

    const bar = $('translator-control-bar');
    if (bar) {
      bar.classList.toggle('hidden', !isEnabled);
    }

    const langSelect = $('translator-lang-select');
    if (langSelect) {
      langSelect.value = targetLang;
    }

    document.querySelectorAll('[data-trans-lang]').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.transLang === targetLang);
    });

    renderFullTranslationView();
  }

  function hidePopover(clearSelection) {
    const pop = $('translator-popover');
    if (pop) pop.classList.add('hidden');
    if (clearSelection && window.getSelection) {
      try {
        window.getSelection().removeAllRanges();
      } catch (_) {}
    }
  }

  function positionPopover(rect) {
    const pop = $('translator-popover');
    if (!pop) return;

    // On mobile (<= 768px), CSS handles fixed bottom-sheet layout cleanly
    if (window.innerWidth <= 768) {
      pop.style.top = '';
      pop.style.left = '';
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(390, vw - 24);
    const estH = pop.offsetHeight || 260;

    let top = rect.bottom + 10;
    if (top + estH > vh - 12 && rect.top - estH - 10 > 12) {
      top = rect.top - estH - 10;
    }
    top = Math.max(12, Math.min(vh - estH - 12, top));

    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(12, Math.min(vw - popW - 12, left));

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  function extractSurroundingContext(selection, selectedText) {
    try {
      const node = selection.anchorNode;
      const el = node && node.nodeType === 3 ? node.parentElement : node;
      const scope =
        el && el.closest
          ? el.closest('.note-preview-box, .markdown-body, .chat-bubble, .ea-question-sheet, p, li, blockquote') || el
          : null;
      const fullText = String(scope ? scope.innerText || scope.textContent || '' : selectedText).replace(/\s+/g, ' ').trim();
      if (!fullText || fullText.length <= selectedText.length + 20) return selectedText;

      // Split into sentences and grab 1-2 sentences before & after the matched sentence
      const sentences = fullText.split(/(?<=[.!?。！？\n])\s+/).filter(Boolean);
      const matchIdx = sentences.findIndex((s) => s.includes(selectedText));
      if (matchIdx !== -1) {
        const start = Math.max(0, matchIdx - 2);
        const end = Math.min(sentences.length, matchIdx + 3);
        return sentences.slice(start, end).join(' ').slice(0, 1200);
      }

      const idx = fullText.indexOf(selectedText);
      if (idx !== -1) {
        const start = Math.max(0, idx - 220);
        const end = Math.min(fullText.length, idx + selectedText.length + 220);
        return fullText.slice(start, end);
      }
      return fullText.slice(0, 800);
    } catch (_) {
      return selectedText;
    }
  }

  function isValidSelectionContainer(node) {
    const el = node && node.nodeType === 3 ? node.parentElement : node;
    if (!el || !el.closest) return false;
    if (el.closest('#translator-popover, .modal-backdrop, .app-header, #translator-control-bar')) return false;
    return Boolean(el.closest('#pane-material, #pane-ai, #iaea-workspace'));
  }

  async function translateSelection(selectedText, surroundingContext, rect) {
    const pop = $('translator-popover');
    const bodyEl = $('translator-popover-body');
    const titleEl = $('translator-popover-title');
    if (!pop || !bodyEl) return;

    lastSelectedText = selectedText;
    lastResult = null;

    if (titleEl) {
      titleEl.textContent = `🌐 문맥 번역 (${targetLang})`;
    }

    const previewExcerpt = selectedText.length > 90 ? `${selectedText.slice(0, 90)}…` : selectedText;
    bodyEl.innerHTML = `
      <div class="trans-selected-quote">"${escapeHtml(previewExcerpt)}"</div>
      <div class="trans-loading-row">
        <div class="spinner" style="width: 18px; height: 18px; border-width: 2px;"></div>
        <span>주변 문맥과 과목 용어를 분석해 번역 중입니다...</span>
      </div>
    `;

    pop.classList.remove('hidden');
    positionPopover(rect);

    const apiKey = Storage.getApiKey();
    if (!apiKey) {
      bodyEl.innerHTML = `
        <div class="trans-selected-quote">"${escapeHtml(previewExcerpt)}"</div>
        <div class="alert-box error" style="margin: 0; font-size: 12.5px;">
          문맥 번역을 사용하려면 먼저 상단 <strong>[⚙ 설정]</strong>에서 무료 Gemini API 키를 연결해 주세요.
        </div>
      `;
      positionPopover(rect);
      return;
    }

    if (selectionBusy) return;
    selectionBusy = true;

    try {
      const subjectName = hooks.getSubjectLabel ? hooks.getSubjectLabel() : '일반 학습';
      const res = await Gemini.translateSelectionWithContext({
        apiKey,
        model: Storage.getModel(),
        selectedText,
        surroundingContext,
        subjectName,
        targetLang,
      });

      lastResult = res;
      bodyEl.innerHTML = `
        <div class="trans-meta-row">
          <span class="badge">${escapeHtml(res.detectedLang)} → ${escapeHtml(targetLang)}</span>
          <span class="badge accent">${escapeHtml(res.kind)}</span>
        </div>
        <div class="trans-selected-quote">"${escapeHtml(previewExcerpt)}"</div>
        <div class="trans-section">
          <div class="trans-section-label">문맥 반영 번역</div>
          <div class="trans-result-text">${escapeHtml(res.translation)}</div>
        </div>
        ${
          res.analysis
            ? `
          <div class="trans-section">
            <div class="trans-section-label">핵심 어휘 · 문장 해설</div>
            <div class="trans-analysis-text">${Markdown.render(res.analysis)}</div>
          </div>
        `
            : ''
        }
        <div class="trans-popover-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-trans-copy">📋 복사</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-trans-save-note">📝 단어장/노트에 저장</button>
        </div>
      `;
      positionPopover(rect);

      const copyBtn = $('btn-trans-copy');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          const textToCopy = `[문맥 번역 (${res.detectedLang} → ${targetLang})]\n원문: ${selectedText}\n번역: ${res.translation}${res.analysis ? `\n해설: ${res.analysis}` : ''}`;
          try {
            await navigator.clipboard.writeText(textToCopy);
            hooks.showToast?.('문맥 번역 및 해설이 복사되었습니다.', 'success');
          } catch (_) {
            hooks.showToast?.('클립보드 복사가 제한되었습니다.', 'error');
          }
        });
      }

      const saveBtn = $('btn-trans-save-note');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          if (hooks.appendToActiveNote) {
            const entry = `\n- ${res.vocabNote || `**${selectedText}** → ${res.translation}`}${res.analysis ? `\n  - *해설:* ${res.analysis.replace(/\n+/g, ' ')}` : ''}`;
            const ok = await hooks.appendToActiveNote(entry, '### 🌐 문맥 번역 · 핵심 단어장');
            if (ok) {
              hooks.showToast?.('현재 학습 노트의 단어장 영역에 저장되었습니다!', 'success');
              hidePopover();
            }
          }
        });
      }
    } catch (err) {
      bodyEl.innerHTML = `
        <div class="trans-selected-quote">"${escapeHtml(previewExcerpt)}"</div>
        <div class="alert-box error" style="margin: 0; font-size: 12.5px;">${escapeHtml(err.message || '번역 중 오류가 발생했습니다.')}</div>
      `;
      positionPopover(rect);
    } finally {
      selectionBusy = false;
    }
  }

  function handleSelectionTrigger() {
    if (!isEnabled) return;
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const text = String(sel.toString() || '').trim();
    if (text.length < 1 || text.length > 600) return;
    if (!isValidSelectionContainer(sel.anchorNode)) return;

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    const context = extractSurroundingContext(sel, text);
    translateSelection(text, context, rect);
  }

  async function handleFullTranslate() {
    if (fullBusy) return;
    const note = hooks.getActiveNote ? hooks.getActiveNote() : null;
    if (!note) {
      hooks.showToast?.('먼저 번역할 학습 노트를 선택하거나 생성해 주세요.', 'error');
      return;
    }

    const apiKey = Storage.getApiKey();
    if (!apiKey) {
      hooks.showToast?.('먼저 상단 [⚙ 설정]에서 무료 Gemini API 키를 연결해 주세요.', 'error');
      hooks.openSettingsApi?.();
      return;
    }

    const btn = $('btn-translate-full');
    fullBusy = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '전체 번역 중...';
    }

    try {
      const subjectName = hooks.getSubjectLabel ? hooks.getSubjectLabel() : '일반 학습';
      const translated = await Gemini.translateFullMaterial({
        apiKey,
        model: Storage.getModel(),
        note,
        subjectName,
        targetLang,
        onStatus: (msg) => {
          if (btn && msg) btn.textContent = msg.slice(0, 18);
        },
      });

      note.translation = {
        targetLang,
        content: translated,
        updatedAt: Date.now(),
      };
      viewMode = 'compare';
      if (hooks.persistNote) await hooks.persistNote(note, true);
      renderFullTranslationView();
      hooks.showToast?.(`자료 전체가 ${targetLang}로 번역되었습니다! 원문과 나란히 대조해 보세요.`, 'success');
    } catch (err) {
      hooks.showToast?.(err.message || '전체 번역 중 오류가 발생했습니다.', 'error');
    } finally {
      fullBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '📄 전체 번역';
      }
    }
  }

  function renderFullTranslationView() {
    const note = hooks.getActiveNote ? hooks.getActiveNote() : null;
    const panel = $('translation-view-panel');
    const modeGroup = $('translator-view-modes');
    const exportGroup = $('translator-export-actions');
    const previewBox = $('note-content-preview');
    const textarea = $('note-content-input');

    const hasTrans = Boolean(note && note.translation && String(note.translation.content || '').trim());

    if (modeGroup) modeGroup.classList.toggle('hidden', !hasTrans);
    if (exportGroup) exportGroup.classList.toggle('hidden', !hasTrans);

    if (!panel) return;

    if (!isEnabled || !hasTrans || viewMode === 'original') {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      if (previewBox && textarea && textarea.classList.contains('hidden')) {
        previewBox.classList.remove('hidden');
      }
      if (modeGroup) {
        modeGroup.querySelectorAll('[data-trans-view]').forEach((b) => {
          b.classList.toggle('active', b.dataset.transView === viewMode);
        });
      }
      return;
    }

    if (modeGroup) {
      modeGroup.querySelectorAll('[data-trans-view]').forEach((b) => {
        b.classList.toggle('active', b.dataset.transView === viewMode);
      });
    }

    // Hide standard preview while showing translated-only or side-by-side compare panel
    if (previewBox) previewBox.classList.add('hidden');
    if (textarea) textarea.classList.add('hidden');

    const originalHtml = String(note.content || '').trim()
      ? Markdown.render(note.content)
      : '<p style="color: var(--text-muted); font-size: 13px;">(첨부된 PDF / 이미지 자료에서 추출·번역된 문서입니다)</p>';
    const translatedHtml = Markdown.render(note.translation.content);

    panel.classList.remove('hidden');
    if (viewMode === 'translated') {
      panel.innerHTML = `
        <div class="trans-doc-card">
          <div class="trans-doc-head">
            <span class="badge accent">🌐 전체 번역본 (${escapeHtml(note.translation.targetLang)})</span>
            <span class="result-meta">수식·구조 보존</span>
          </div>
          <div class="markdown-body">${translatedHtml}</div>
        </div>
      `;
    } else {
      panel.innerHTML = `
        <div class="trans-compare-grid">
          <div class="trans-doc-card">
            <div class="trans-doc-head">
              <span class="badge">원문 (Original)</span>
            </div>
            <div class="markdown-body">${originalHtml}</div>
          </div>
          <div class="trans-doc-card translated">
            <div class="trans-doc-head">
              <span class="badge accent">🌐 번역문 (${escapeHtml(note.translation.targetLang)})</span>
            </div>
            <div class="markdown-body">${translatedHtml}</div>
          </div>
        </div>
      `;
    }
  }

  function init(appHooks) {
    hooks = appHooks || {};
    loadTargetLang();

    // Populate language select options
    const langSelect = $('translator-lang-select');
    if (langSelect && langSelect.options.length === 0) {
      langSelect.innerHTML = LANGUAGES.map(
        (l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.label)}</option>`
      ).join('');
      langSelect.value = targetLang;
      langSelect.addEventListener('change', (e) => {
        saveTargetLang(e.target.value);
        syncToolbarUI();
        hooks.showToast?.(`번역 도착 언어가 [${targetLang}]로 설정되었습니다.`);
      });
    }

    document.querySelectorAll('[data-toggle-translator]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = 'true';
      btn.addEventListener('click', () => {
        isEnabled = !isEnabled;
        if (!isEnabled) hidePopover();
        syncToolbarUI();
        if (isEnabled) {
          hooks.showToast?.(`문맥 번역 모드가 켜졌습니다 (${targetLang}). 텍스트를 드래그/터치하거나 [📄 전체 번역]을 눌러보세요.`);
        }
      });
    });

    document.querySelectorAll('[data-trans-lang]').forEach((pill) => {
      if (pill.dataset.bound) return;
      pill.dataset.bound = 'true';
      pill.addEventListener('click', () => {
        saveTargetLang(pill.dataset.transLang);
        syncToolbarUI();
      });
    });

    const fullBtn = $('btn-translate-full');
    if (fullBtn && !fullBtn.dataset.bound) {
      fullBtn.dataset.bound = 'true';
      fullBtn.addEventListener('click', handleFullTranslate);
    }

    const modeGroup = $('translator-view-modes');
    if (modeGroup && !modeGroup.dataset.bound) {
      modeGroup.dataset.bound = 'true';
      modeGroup.addEventListener('click', (e) => {
        const b = e.target.closest('[data-trans-view]');
        if (!b) return;
        viewMode = b.dataset.transView;
        renderFullTranslationView();
      });
    }

    const exportGroup = $('translator-export-actions');
    if (exportGroup && !exportGroup.dataset.bound) {
      exportGroup.dataset.bound = 'true';
      exportGroup.addEventListener('click', (e) => {
        const pdfBtn = e.target.closest('[data-export-pdf]');
        if (pdfBtn) {
          hooks.exportPdf?.(pdfBtn.dataset.exportPdf, pdfBtn);
          return;
        }
        const gdocsBtn = e.target.closest('[data-export-gdocs]');
        if (gdocsBtn) {
          hooks.exportGdocs?.(gdocsBtn.dataset.exportGdocs);
        }
      });
    }

    const closePopBtn = $('btn-close-translator-popover');
    if (closePopBtn && !closePopBtn.dataset.bound) {
      closePopBtn.dataset.bound = 'true';
      closePopBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearTimeout(selectionDebounce);
        hidePopover(true);
      });
    }

    // Selection listeners (PC mouseup + Mobile touchend)
    document.addEventListener('mouseup', (e) => {
      if (!isEnabled) return;
      if (e.target && e.target.closest && e.target.closest('#translator-popover, #translator-control-bar, .modal-backdrop')) {
        return;
      }
      clearTimeout(selectionDebounce);
      selectionDebounce = setTimeout(handleSelectionTrigger, 120);
    });

    document.addEventListener('touchend', (e) => {
      if (!isEnabled) return;
      if (e.target && e.target.closest && e.target.closest('#translator-popover, #translator-control-bar, .modal-backdrop')) {
        return;
      }
      clearTimeout(selectionDebounce);
      selectionDebounce = setTimeout(handleSelectionTrigger, 220);
    });

    document.addEventListener('mousedown', (e) => {
      const pop = $('translator-popover');
      if (!pop || pop.classList.contains('hidden')) return;
      if (!pop.contains(e.target)) {
        hidePopover();
      }
    });

    syncToolbarUI();
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.Translator = {
    init,
    hidePopover,
    onNoteChanged: () => {
      hidePopover();
      renderFullTranslationView();
    },
    isEnabled: () => isEnabled,
  };
})(window);
