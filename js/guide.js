/* ==========================================================================
   IB StudyMate — Interactive Spotlight Guide & Direct Feature Launcher
   ========================================================================== */

(function (global) {
  'use strict';

  let activeTargetEl = null;
  let activeTooltipEl = null;
  let activeTimerId = null;
  let activeCleanupFn = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getHooks() {
    return (global.StudyApp && global.StudyApp.GuideHooks) || {};
  }

  function closeHelpModal() {
    const helpModal = document.getElementById('help-modal');
    if (helpModal) helpModal.classList.remove('open');
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.classList.contains('hidden')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    // offsetParent is null for hidden elements (except position:fixed / body)
    if (style.position !== 'fixed' && el.offsetParent === null && el !== document.body) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function ensureMobileContextFor(el) {
    if (!el) return false;
    let changed = false;
    const workspace = document.getElementById('workspace');
    if (workspace && window.innerWidth <= 900) {
      if (el.closest('#pane-ai') && workspace.dataset.mobilePane !== 'ai') {
        workspace.dataset.mobilePane = 'ai';
        document.querySelectorAll('[data-mobile-target]').forEach((b) => {
          b.classList.toggle('active', b.dataset.mobileTarget === 'ai');
        });
        changed = true;
      } else if (el.closest('#pane-material') && workspace.dataset.mobilePane !== 'material') {
        workspace.dataset.mobilePane = 'material';
        document.querySelectorAll('[data-mobile-target]').forEach((b) => {
          b.classList.toggle('active', b.dataset.mobileTarget === 'material');
        });
        changed = true;
      } else if (el.closest('#sidebar')) {
        const sb = document.getElementById('sidebar');
        const bd = document.getElementById('sidebar-backdrop');
        if (sb && !sb.classList.contains('open')) {
          sb.classList.add('open');
          if (bd) bd.classList.add('open');
          changed = true;
        }
      }
    }
    return changed;
  }

  function clearSpotlight() {
    if (activeTimerId) {
      clearTimeout(activeTimerId);
      activeTimerId = null;
    }
    if (activeCleanupFn) {
      activeCleanupFn();
      activeCleanupFn = null;
    }
    if (activeTargetEl) {
      activeTargetEl.classList.remove('guide-spotlight-target');
      activeTargetEl = null;
    }
    if (activeTooltipEl) {
      activeTooltipEl.remove();
      activeTooltipEl = null;
    }
  }

  function positionTooltip(el, tooltip) {
    if (!el || !tooltip) return;
    const rect = el.getBoundingClientRect();
    const tipRect = tooltip.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let placeAbove = false;
    let top = rect.bottom + margin;
    if (top + tipRect.height > vh - 10 && rect.top - margin - tipRect.height > 10) {
      top = rect.top - margin - tipRect.height;
      placeAbove = true;
    }
    top = Math.max(10, Math.min(vh - tipRect.height - 10, top));

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(12, Math.min(vw - tipRect.width - 12, left));

    tooltip.style.top = `${Math.round(top)}px`;
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.classList.toggle('above', placeAbove);
    tooltip.classList.toggle('below', !placeAbove);

    const arrowOffset = Math.max(16, Math.min(tipRect.width - 16, rect.left + rect.width / 2 - left));
    tooltip.style.setProperty('--tip-arrow-x', `${Math.round(arrowOffset)}px`);
  }

  function spotlightElement(el, tooltipText, durationMs) {
    clearSpotlight();
    if (!el) return;

    ensureMobileContextFor(el);

    const duration = typeof durationMs === 'number' ? durationMs : 4000;

    // Wait a frame so newly opened containers/modals/tabs finish layout before scrolling
    requestAnimationFrame(() => {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch (_) {}

      setTimeout(() => {
        if (!el.isConnected) return;
        activeTargetEl = el;
        el.classList.add('guide-spotlight-target');

        const tip = document.createElement('div');
        tip.id = 'guide-spotlight-tooltip';
        tip.className = 'guide-spotlight-tooltip below';
        tip.setAttribute('role', 'status');
        tip.innerHTML = `<span class="guide-tip-dot" aria-hidden="true"></span><span>${escapeHtml(tooltipText || '여기를 클릭해 사용하세요')}</span>`;
        document.body.appendChild(tip);
        activeTooltipEl = tip;

        positionTooltip(el, tip);
        requestAnimationFrame(() => {
          if (activeTooltipEl === tip) {
            tip.classList.add('visible');
            positionTooltip(el, tip);
          }
        });

        const onTargetClick = () => clearSpotlight();
        const onReposition = () => {
          if (activeTargetEl && activeTooltipEl) {
            positionTooltip(activeTargetEl, activeTooltipEl);
          }
        };

        el.addEventListener('click', onTargetClick, { capture: true, once: true });
        window.addEventListener('resize', onReposition);
        window.addEventListener('scroll', onReposition, true);

        activeCleanupFn = () => {
          el.removeEventListener('click', onTargetClick, { capture: true });
          window.removeEventListener('resize', onReposition);
          window.removeEventListener('scroll', onReposition, true);
        };

        activeTimerId = setTimeout(() => {
          if (activeTooltipEl) activeTooltipEl.classList.remove('visible');
          setTimeout(clearSpotlight, 220);
        }, duration);
      }, 150);
    });
  }

  function waitAndSpotlight(resolveEl, tooltipText, delayMs) {
    setTimeout(() => {
      requestAnimationFrame(() => {
        const el = typeof resolveEl === 'function' ? resolveEl() : resolveEl;
        if (el) spotlightElement(el, tooltipText);
      });
    }, typeof delayMs === 'number' ? delayMs : 120);
  }

  function findEeSubject() {
    const hooks = getHooks();
    const subjects = hooks.getSubjects ? hooks.getSubjects() : [];
    return subjects.find((s) => s.category === 'ee' || /\bEE\b|Extended Essay|소논문/i.test(s.name || ''));
  }

  function findNonEeSubject() {
    const hooks = getHooks();
    const subjects = hooks.getSubjects ? hooks.getSubjects() : [];
    return subjects.find((s) => s.category !== 'ee' && !/\bEE\b|Extended Essay|소논문/i.test(s.name || ''));
  }

  const GUIDE_CARDS = [
    {
      id: 'track-switch',
      badge: '과정 전환',
      title: 'IB 과정 ↔ 일반과정(내신·수능) 전환',
      desc: '좌측 상단 StudyMate 로고를 클릭하면 초기 화면으로 돌아가 IB 과정과 일반과정(내신·수능·세특)을 현재 작업 상태를 유지한 채 언제든 변경할 수 있습니다.',
      locate: () => {
        const el = document.getElementById('btn-brand-home');
        spotlightElement(el, '좌측 상단 StudyMate 로고를 클릭하면 초기 화면으로 돌아가 과정을 변경할 수 있습니다');
      },
      launch: () => {
        const hooks = getHooks();
        if (hooks.openTrackLauncher) hooks.openTrackLauncher();
        else document.getElementById('btn-brand-home')?.click();
      }
    },
    {
      id: 'api-theme',
      badge: '초기 설정',
      title: 'API 연결 & 앱 UI 테마 색상',
      desc: '상단 통합 설정창에서 무료 Gemini API 키를 브라우저에 안전하게 저장하고, 과목 전환과 무관하게 유지되는 앱 기본 UI 테마 색상을 지정합니다.',
      locate: () => {
        const btn = document.getElementById('btn-open-settings');
        if (isElementVisible(btn)) {
          spotlightElement(btn, '여기를 클릭해 API 키 연결 및 UI 테마 색상을 설정하세요');
        } else {
          const hooks = getHooks();
          if (hooks.openSettingsTab) hooks.openSettingsTab('api');
          waitAndSpotlight(() => document.getElementById('input-api-key'), '여기에 Gemini API 키를 입력하고 저장하세요', 140);
        }
      },
      launch: () => {
        const hooks = getHooks();
        if (hooks.openSettingsTab) hooks.openSettingsTab('api');
        else document.getElementById('btn-open-settings')?.click();
      }
    },
    {
      id: 'subjects-switch',
      badge: '과목 변경 · 설정',
      title: "빠른 '과목 변경' 및 '+ 과목 설정' (기본 9종 + 직접 입력)",
      desc: '좌측 상단 과목명 옆 [과목 변경 ▾]에서 등록된 과목으로 빠르게 전환·수정·삭제할 수 있으며, 하단 [+ 과목 설정]에서 기본 IB 9개 과목 선택 또는 직접 입력으로 새 과목을 추가합니다.',
      locate: () => {
        const hooks = getHooks();
        hooks.setWorkspaceMode?.('study');
        const switcher = document.getElementById('btn-subject-switcher');
        if (switcher && !isElementVisible(switcher)) {
          ensureMobileContextFor(switcher);
        }
        setTimeout(() => {
          hooks.openQuickSwitcher?.();
          spotlightElement(switcher, '여기 [과목 변경 ▾]에서 과목을 전환하고 하단 [+ 과목 설정]으로 과목을 추가·편집하세요');
        }, 120);
      },
      launch: () => {
        const hooks = getHooks();
        hooks.setWorkspaceMode?.('study');
        const switcher = document.getElementById('btn-subject-switcher');
        if (switcher && !isElementVisible(switcher)) {
          ensureMobileContextFor(switcher);
        }
        setTimeout(() => {
          if (hooks.openQuickSwitcher) hooks.openQuickSwitcher();
          else switcher?.click();
        }, 120);
      }
    },
    {
      id: 'strategy-banner',
      badge: 'AI 전략군',
      title: '노트 종류별 IB AI 평가 전략군',
      desc: '노트 상단에서 개념·기출·실험(IA)·에세이/IO 종류를 선택하면 과목 계열과 조합된 IB 공식 채점 기준 전용 AI 전략 버튼이 자동 활성화됩니다.',
      locate: () => {
        const chips = document.getElementById('note-type-chips');
        if (isElementVisible(chips)) {
          spotlightElement(chips, '노트 종류를 선택하면 오른쪽 IB AI 평가 전략 버튼이 맞춤 전환됩니다');
          return;
        }
        // If currently in EE mode (where note-type-chips is hidden), switch to a regular IB subject first
        const hooks = getHooks();
        const regularSubj = findNonEeSubject();
        if (regularSubj && hooks.selectSubject) {
          hooks.showToast?.('일반 IB 과목으로 전환해 노트 종류 선택 영역을 안내합니다.');
          hooks.selectSubject(regularSubj.id);
          waitAndSpotlight(() => {
            const c = document.getElementById('note-type-chips');
            return isElementVisible(c) ? c : document.getElementById('ib-strategy-banner');
          }, '노트 종류를 선택하면 오른쪽 IB AI 평가 전략 버튼이 맞춤 전환됩니다', 160);
        } else {
          spotlightElement(document.getElementById('ib-strategy-banner'), '여기에 과목별 IB AI 평가 전략 버튼이 표시됩니다');
        }
      },
      launch: () => {
        const banner = document.getElementById('ib-strategy-banner');
        const firstAction = banner ? banner.querySelector('.strategy-action-btn') : null;
        spotlightElement(firstAction || banner, '원하는 IB 평가 전략 버튼을 클릭해 AI 분석을 실행하세요');
      }
    },
    {
      id: 'export-pdf-docs',
      badge: '내보내기',
      title: 'PDF 저장 & Google Docs 내보내기',
      desc: 'AI 요약·퀴즈 해설·EE 첨삭 카드 상단의 [PDF 저장]으로 A4 학습지(수식·표 포함)를 출력하거나, [Google Docs]로 서식을 복사해 새 문서에 붙여넣습니다.',
      locate: () => {
        const findExportTarget = () =>
          document.querySelector('#ai-panel-content [data-export-pdf]') ||
          document.querySelector('#ai-panel-content [data-export-gdocs]');

        const existing = findExportTarget();
        if (isElementVisible(existing)) {
          spotlightElement(existing, '여기 [PDF 저장] · [Google Docs] 버튼으로 결과를 바로 내보내세요');
          return;
        }
        // Auto-switch to summary tab so export buttons become visible if a summary exists
        const summaryTab = document.querySelector('#ai-feature-tabs [data-ai-tab="summary"]');
        if (summaryTab) summaryTab.click();
        waitAndSpotlight(() => {
          const btn = findExportTarget();
          return isElementVisible(btn) ? btn : document.getElementById('ai-panel-content');
        }, 'AI 요약·분석 결과 카드 상단의 [PDF 저장] · [Google Docs] 버튼을 눌러 내보내세요', 160);
      },
      launch: () => {
        const summaryTab = document.querySelector('#ai-feature-tabs [data-ai-tab="summary"]');
        if (summaryTab) summaryTab.click();
        waitAndSpotlight(() => {
          const btn = document.querySelector('#ai-panel-content [data-export-pdf]');
          return isElementVisible(btn) ? btn : document.getElementById('ai-panel-content');
        }, '여기에서 [PDF 저장] 또는 [Google Docs]로 바로 내보낼 수 있습니다', 150);
      }
    },
    {
      id: 'ee-mode',
      badge: 'EE 소논문',
      title: 'EE 전담 모드 & 4단계 분량 게이지',
      desc: '과목이 EE / Extended Essay이면 4,000단어 실시간 4단계 분량 게이지와 RQ·목차 설계, Criterion A~E(34점) 루브릭 첨삭, RRS 성찰 모드가 자동 켜집니다.',
      locate: () => {
        const eeBar = document.getElementById('ee-wordcount-bar');
        if (isElementVisible(eeBar)) {
          spotlightElement(eeBar, 'IB 공식 4,000단어 상한 대비 현재 분량이 4단계로 실시간 표시됩니다');
          return;
        }
        // Auto-activate EE mode if an EE subject exists, otherwise open Subject Manager to create one
        const hooks = getHooks();
        const eeSubj = findEeSubject();
        if (eeSubj && hooks.selectSubject) {
          hooks.showToast?.('EE(소논문) 모드를 자동으로 활성화해 4단계 분량 게이지 위치를 안내합니다.');
          hooks.selectSubject(eeSubj.id);
          waitAndSpotlight(() => {
            const bar = document.getElementById('ee-wordcount-bar');
            return isElementVisible(bar) ? bar : document.getElementById('ai-feature-tabs');
          }, 'IB 공식 4,000단어 상한 대비 현재 분량이 4단계로 실시간 표시됩니다', 180);
        } else if (hooks.openSubjectManager) {
          hooks.showToast?.('등록된 EE 과목이 없어 과목 설정 창을 열었습니다. 과목명에 "EE"를 추가해 보세요.');
          hooks.openSubjectManager();
          waitAndSpotlight(() => document.getElementById('input-subject-name'), '과목명에 "EE"를 입력해 추가하면 소논문 전담 모드가 활성화됩니다', 180);
        }
      },
      launch: () => {
        const hooks = getHooks();
        const eeSubj = findEeSubject();
        if (eeSubj && hooks.selectSubject) {
          hooks.selectSubject(eeSubj.id);
          waitAndSpotlight(() => {
            const bar = document.getElementById('ee-wordcount-bar');
            return isElementVisible(bar) ? bar : document.getElementById('ai-feature-tabs');
          }, 'EE 전담 모드가 활성화되었습니다. 분량 게이지와 전용 AI 탭을 확인하세요', 180);
        } else if (hooks.openSubjectManager) {
          hooks.openSubjectManager();
        }
      }
    },
    {
      id: 'weakness-clinic',
      badge: '오답 클리닉',
      title: '맞춤형 약점 복습 (오답 클리닉)',
      desc: '실전 퀴즈에서 틀린 문제와 놓친 Markscheme 필수 키워드가 자동 누적됩니다. 실수 많은 순·시험 중요도 순으로 정렬해 취약 개념 요약과 재도전 퀴즈를 생성합니다.',
      locate: () => {
        const tab = document.querySelector('#ai-feature-tabs [data-ai-tab="weakness"]');
        if (isElementVisible(tab)) {
          spotlightElement(tab, '여기를 클릭해 누적된 오답과 약점 개념을 집중 복습하세요');
          return;
        }
        // If hidden because EE mode is active, auto-switch to a regular IB subject
        const hooks = getHooks();
        const regularSubj = findNonEeSubject();
        if (regularSubj && hooks.selectSubject) {
          hooks.showToast?.('일반 IB 과목으로 전환해 약점 복습 탭 위치를 안내합니다.');
          hooks.selectSubject(regularSubj.id);
          waitAndSpotlight(
            () => document.querySelector('#ai-feature-tabs [data-ai-tab="weakness"]') || document.getElementById('ai-feature-tabs'),
            '여기를 클릭해 누적된 오답과 약점 개념을 집중 복습하세요',
            180
          );
        } else {
          spotlightElement(document.getElementById('ai-feature-tabs'), '일반 IB 과목을 선택하면 [약점 복습] 탭이 나타납니다');
        }
      },
      launch: () => {
        const openWeakness = () => {
          const tab = document.querySelector('#ai-feature-tabs [data-ai-tab="weakness"]');
          if (tab) {
            tab.click();
            waitAndSpotlight(() => document.getElementById('ai-panel-content'), '정렬 기준을 선택하고 취약 개념 요약이나 재도전 퀴즈를 생성해 보세요', 150);
          }
        };
        const tab = document.querySelector('#ai-feature-tabs [data-ai-tab="weakness"]');
        if (tab) {
          openWeakness();
        } else {
          const hooks = getHooks();
          const regularSubj = findNonEeSubject();
          if (regularSubj && hooks.selectSubject) {
            hooks.selectSubject(regularSubj.id);
            setTimeout(openWeakness, 160);
          }
        }
      }
    },
    {
      id: 'score-calc',
      badge: '성적 환산',
      title: '100점 만점 점수 환산기',
      desc: '만점 점수(예: 45, 80, 110)와 내 점수를 입력해 100점 만점 기준으로 즉시 환산하고, 현재 선택된 과목의 시험 성적 로그에 자동 기록합니다.',
      locate: () => {
        const btn = document.getElementById('btn-open-score-calc');
        if (isElementVisible(btn)) {
          spotlightElement(btn, '여기를 클릭해 시험 점수를 100점 만점으로 환산하고 기록하세요');
        } else {
          btn?.click();
          waitAndSpotlight(() => document.querySelector('#score-calc-modal .score-calc-form'), '만점 점수와 내 점수를 입력해 100점 만점으로 환산하세요', 160);
        }
      },
      launch: () => {
        document.getElementById('btn-open-score-calc')?.click();
      }
    },
    {
      id: 'ia-ea-room',
      badge: 'IA · EA 대비실',
      title: '🎯 IA · EA 대비실 (전용 공간)',
      desc: '일반 학습 노트와 분리된 풀스크린 IA·EA 전용 공간입니다. 과목별 IA 공식 분량 체크 바·체크리스트·AI Criterion 채점기와 EA Paper별 실전 타이머·Markscheme 채점을 제공합니다.',
      locate: () => {
        const hooks = getHooks();
        hooks.setWorkspaceMode?.('iaea', 'ia');
        hooks.showToast?.('IA · EA 대비실 전용 공간을 열었습니다.');
        waitAndSpotlight(
          () => document.getElementById('btn-mode-iaea'),
          '상단 [🎯 IA · EA 대비실] 탭에서 언제든 일반 학습과 전용 대비실을 오갈 수 있습니다',
          140
        );
      },
      launch: () => {
        const hooks = getHooks();
        hooks.setWorkspaceMode?.('iaea', 'ia');
      }
    },
    {
      id: 'timer-chat',
      badge: '타이머 · 채팅',
      title: '공부/휴식 자동 타이머 & 스터디 채팅',
      desc: '화면 활성 상태를 감지해 공부 시간과 이탈(휴식) 시간을 자동 분리하고 과목별로 누적합니다. 설정창의 스터디 채팅 탭에서 팀원 실시간 채팅도 연동할 수 있습니다.',
      locate: () => {
        const wrap = document.getElementById('study-timer-wrap');
        if (isElementVisible(wrap)) {
          spotlightElement(wrap, '여기를 클릭해 공부/휴식 자동 타이머를 시작하거나 집중도 리포트를 확인하세요');
        } else {
          const hooks = getHooks();
          if (hooks.openSettingsTab) hooks.openSettingsTab('chat');
          waitAndSpotlight(() => document.getElementById('input-firebase-url'), '스터디 채팅 연동을 위한 Firebase URL을 설정할 수 있습니다', 160);
        }
      },
      launch: () => {
        const statsBtn = document.getElementById('btn-timer-stats');
        if (statsBtn) statsBtn.click();
      }
    }
  ];

  function renderCards() {
    const grid = document.getElementById('guide-cards-grid');
    if (!grid) return;

    grid.innerHTML = GUIDE_CARDS.map((card) => `
      <article class="guide-action-card" data-guide-card="${escapeHtml(card.id)}">
        <div class="guide-card-head">
          <span class="badge accent">${escapeHtml(card.badge)}</span>
          <h3 class="guide-card-title">${escapeHtml(card.title)}</h3>
        </div>
        <p class="guide-card-desc">${escapeHtml(card.desc)}</p>
        <div class="guide-card-actions">
          <button type="button" class="btn btn-secondary btn-sm guide-btn-locate" data-guide-locate="${escapeHtml(card.id)}">
            📍 위치 보기
          </button>
          <button type="button" class="btn btn-primary btn-sm guide-btn-launch" data-guide-launch="${escapeHtml(card.id)}">
            ▶ 바로 사용하기
          </button>
        </div>
      </article>
    `).join('');
  }

  function init() {
    renderCards();
    const grid = document.getElementById('guide-cards-grid');
    if (grid && !grid.dataset.bound) {
      grid.dataset.bound = 'true';
      grid.addEventListener('click', (e) => {
        const locateBtn = e.target.closest('[data-guide-locate]');
        if (locateBtn) {
          const card = GUIDE_CARDS.find((c) => c.id === locateBtn.dataset.guideLocate);
          if (card) {
            closeHelpModal();
            card.locate();
          }
          return;
        }
        const launchBtn = e.target.closest('[data-guide-launch]');
        if (launchBtn) {
          const card = GUIDE_CARDS.find((c) => c.id === launchBtn.dataset.guideLaunch);
          if (card) {
            closeHelpModal();
            setTimeout(() => card.launch(), 60);
          }
        }
      });
    }
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.Guide = {
    init,
    spotlightElement,
    clearSpotlight
  };
})(window);
