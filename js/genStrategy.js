/* ==========================================================================
   StudyMate — 일반과정 AI 평가 전략실 (2022 개정 교육과정 · 1·2·3학년 내신 · 수행 · 수능)
   - 트랙 엄격 분리 (일반과정 전용 과목군 6종 + 평가 유형 4종)
   - 다중 과목 선택(2개 이상) 시 '✨ 자동 과목 인식 모드' 기본 활성화 및 통합 평가 토글 지원
   ========================================================================== */

(function (global) {
  'use strict';

  const Storage = global.StudyApp.Storage;
  const Gemini = global.StudyApp.Gemini;
  const Markdown = global.StudyApp.Markdown;

  const GRADE_SPECS = {
    g1: {
      id: 'g1',
      label: '1학년 (공통과목 · 내신 기반)',
      short: '1학년 공통',
      strategy:
        '교과서 본문·학습활동·수업 프린트 3~4회독 기준 디테일 점검, 서술형 조건(글자 수·핵심 키워드 포함) 감점 방지 채점, 기초 탐구 보고서·세특 소재 연결.',
      focusPoints: [
        '교과서 본문 · 학습활동 · 수업 프린트 3~4회독 디테일 점검',
        '서술형 조건(글자 수 제한 · 핵심 키워드 포함) 감점 원천 차단',
        '교과 수업 개념에서 출발하는 기초 탐구 보고서 · 세특 소재 연결',
      ],
    },
    g2: {
      id: 'g2',
      label: '2학년 (일반선택 · 내신+모의고사 병행)',
      short: '2학년 일반선택',
      strategy:
        '내신 개념 문항과 학력평가·평가원 기출 변형 문항의 간극 보완, 시간 제한 실전 풀이 전략, 진로 연계 교과 심화 탐구 설계.',
      focusPoints: [
        '내신 개념 문항 ↔ 학력평가·평가원 기출 변형 간극 집중 보완',
        '50분 내신 / 70~100분 모의고사 시간 제한 실전 풀이 루틴',
        '진로와 맞닿은 교과 심화 탐구 보고서 · 발표 설계',
      ],
    },
    g3: {
      id: 'g3',
      label: '3학년 (진로·융합선택 · 수능 연계 집중)',
      short: '3학년 수능연계',
      strategy:
        'EBS 수능특강·수능완성 연계 지문·자료 변형 대비, 준킬러·킬러 문항 시간 배분(일반 3분 / 고난도 10분 제한) 코칭.',
      focusPoints: [
        'EBS 수능특강 · 수능완성 연계 지문 · 도표 · 자료 변형 완벽 대비',
        '준킬러·킬러 시간 배분 코칭 (일반 3분 / 고난도 10분 상한 엄수)',
        '진로·융합선택 절대평가(성취도 A) + 수능 실전 감각 동시 최적화',
      ],
    },
  };

  const DOMAIN_SPECS = {
    korean: {
      id: 'korean',
      label: '국어',
      subSubjects: '공통국어 · 문학 · 독서와 작문 · 화법과 언어 · 주제 탐구 독서',
      criteria:
        '수업 관점(표현법·함축적 의미) 기준 해석, 비문학·문학 오답 선지 근거 대조(주체 왜곡·인과 전도·범위 과장 분석), 서술형 핵심 키워드 문장화 채점.',
      badges: ['수업 관점(표현법·함축)', '오답 선지(주체 왜곡·인과 전도·범위 과장)', '서술형 핵심 키워드 문장화'],
      domainTasks: {
        w4: '교과서 문학 작품·비문학 지문 수업 필기(표현법·함축적 의미) 1회독 정독',
        w2: '학교 기출 및 연계 지문 오답 선지 3대 함정(주체 왜곡·인과 전도·범위 과장) 대조',
        w1: '수업 프린트 서술형 핵심 키워드 문장화 연습 & 틀린 선지 지문 원문 회귀',
        d1: '작품별 화자 정서·표현상 특징·문법 예외 조항 최종 1페이지 점검',
      },
    },
    math: {
      id: 'math',
      label: '수학',
      subSubjects: '공통수학 · 대수 · 미적분Ⅰ·Ⅱ · 확률과 통계 · 기하',
      criteria:
        '교과서·학교 프린트 변형 체화 여부 점검, 풀이 단계별 논리 비약 및 계산 실수 진단, 3일·7일 간격 백지 오답 재풀이 루틴 생성.',
      badges: ['교과서·프린트 변형 체화', '단계별 논리 비약·계산 실수 진단', '3일·7일 백지 오답 재풀이'],
      domainTasks: {
        w4: '교과서 중단원·대단원 및 학교 프린트 기본·표준 문항 풀이 과정 손으로 1회독',
        w2: '고난도 변형·기출 문항 시간 재고 풀이 (일반 3분 / 고난도 10분 제한 연습)',
        w1: '3일·7일 간격 백지 오답 재풀이 & 서술형 감점 유발(조건 누락·논리 비약) 점검',
        d1: '자주 실수하는 공식·부호·범위 조건(등호 포함 여부) 및 오답 노트 최종 회독',
      },
    },
    english: {
      id: 'english',
      label: '영어',
      subSubjects: '공통영어 · 영어Ⅰ·Ⅱ · 영어 독해와 작문 · 심화 영어',
      criteria:
        '지문 주제문·글의 순서/삽입 단서·어법 포인트(관계사·분사구문·수일치·도치) 분석, 핵심 어휘 유의어·반의어 확장, 조건부 영작 채점.',
      badges: ['주제문·순서/삽입 단서', '어법(관계사·분사구문·수일치·도치)', '유의어/반의어·조건부 영작'],
      domainTasks: {
        w4: '시험 범위 지문 주제문·논리 흐름(연결사·지칭어) 구조화 및 1회독',
        w2: '어법 4대 핵심(관계사·분사구문·수일치·도치) 변형 및 순서/삽입 단서 훈련',
        w1: '핵심 어휘 유의어·반의어 확장 암기 & 조건부 서술형 영작 문장 완성 점검',
        d1: '오답 지문 핵심 문장·어법 함정 포인트 및 조건 영작 필수 구문 최종 확인',
      },
    },
    science: {
      id: 'science',
      label: '과학탐구',
      subSubjects: '통합과학 · 과학탐구실험 · 물리학 · 화학 · 생명과학 · 지구과학',
      criteria:
        '소단원 제목 기반 백지 인출(Retrieval) 테스트, 교과서 실험 조건·도표·그래프 축 변수 해석 점검, 오답 선지 교과서 원문 회귀 피드백.',
      badges: ['소단원 백지 인출(Retrieval)', '실험 조건·그래프 축 변수 해석', '오답 선지 교과서 원문 회귀'],
      domainTasks: {
        w4: '소단원 제목만 보고 핵심 원리·공식 백지 인출(Retrieval) 및 교과서 1회독',
        w2: '교과서 탐구 실험 조건(독립/통제변인)·도표·그래프 축 변수 해석 문제 집중 풀이',
        w1: '오답 선지 교과서 원문 회귀 점검 & 단위·유효숫자·서술형 인과 서술 완성',
        d1: '핵심 공식·그래프 개형·실험 오차 원인 및 누적 오답 최종 확인',
      },
    },
    social: {
      id: 'social',
      label: '사회탐구',
      subSubjects: '통합사회 · 한국사 · 세계사 · 한국지리 · 사회와 문화 · 경제 · 정치 · 법과 사회',
      criteria:
        '소단원 제목 기반 백지 인출(Retrieval) 테스트, 교과서 사료·도표·그래프 축 변수 및 통계 해석 점검, 오답 선지 교과서 원문 회귀 피드백.',
      badges: ['소단원 백지 인출(Retrieval)', '도표·통계·사료 변수 해석', '오답 선지 교과서 원문 회귀'],
      domainTasks: {
        w4: '소단원 제목 기반 개념 트리 백지 인출 및 교과서 날개·자료 박스 1회독',
        w2: '기출·변형 도표·통계·사료 해석 및 함정 선지(비율 vs 절대값 등) 집중 분석',
        w1: '오답 선지 교과서 원문 회귀 대조 & 서술형 핵심 개념어 포함 답안 연습',
        d1: '헷갈리는 사상가/제도 비교표·연표·핵심 통계 해석 원칙 최종 점검',
      },
    },
    info_etc: {
      id: 'info_etc',
      label: '정보·기타',
      subSubjects: '정보 · 제2외국어/한문 등 직접 입력 지원',
      criteria:
        '핵심 알고리즘·자료구조·컴퓨팅 사고력 또는 해당 선택 과목의 교과 성취기준에 맞춘 개념 이해, 실기/수행 조건 충족, 서술형 핵심 용어 정확성 점검.',
      badges: ['교과 성취기준 핵심 용어', '실습·알고리즘·자료 해석', '수행평가·서술형 조건 충족'],
      domainTasks: {
        w4: '교과서·수업 프린트 핵심 용어 및 기본 원리(알고리즘/문법/개념) 1회독 정리',
        w2: '기출·예제 문제 풀이 및 실습·자료 해석 핵심 유형 점검',
        w1: '서술형 필수 키워드 암기 및 자주 틀리는 예외 조건 오답 회독',
        d1: '핵심 요약표·오답 체크리스트 최종 1페이지 점검',
      },
    },
  };

  const GOAL_SPECS = {
    exam: {
      id: 'exam',
      label: '내신 지필(객관식·서술형)',
      short: '내신 지필(객관식·서술형)',
      desc: '교과서·수업 프린트 디테일 & 서술형 조건 감점 방지',
    },
    perf: {
      id: 'perf',
      label: '수행평가·세특 설계',
      short: '수행평가·세특 설계',
      desc: '루브릭 고배점 공략 & 4단계 탐구 보고서·세특 연계',
    },
    csat: {
      id: 'csat',
      label: '학력평가·수능 연계',
      short: '학력평가·수능 연계',
      desc: 'EBS 연계 변형 & 시간 배분·오답 선지 함정 분석',
    },
    clinic: {
      id: 'clinic',
      label: '4대 오답 원인 클리닉',
      short: '4대 오답 원인 클리닉',
      desc: '개념 부족·선지 함정·조건 누락·시간/계산 실수 정밀 교정',
    },
  };

  let activeToolTab = 'dday'; // 'dday' | 'clinic' | 'rubric'
  let clinicBusy = false;
  let rubricBusy = false;

  function escapeHtml(str) {
    return Markdown.escapeHtml(String(str || ''));
  }

  function getHooks() {
    return (global.StudyApp && global.StudyApp.IAEAHooks) || {};
  }

  function normalizeSelectedDomains(saved) {
    if (Array.isArray(saved.selectedDomains)) {
      const valid = saved.selectedDomains.filter((id) => Boolean(DOMAIN_SPECS[id]));
      if (valid.length > 0) return Array.from(new Set(valid));
    }
    if (saved.domain && DOMAIN_SPECS[saved.domain]) {
      return [saved.domain];
    }
    return ['korean'];
  }

  function getState() {
    const saved = Storage.getGenStrategyData() || {};
    const selectedDomains = normalizeSelectedDomains(saved);
    const autoDetectSubject = typeof saved.autoDetectSubject === 'boolean' ? saved.autoDetectSubject : true;
    return {
      grade: GRADE_SPECS[saved.grade] ? saved.grade : 'g1',
      domain: selectedDomains[0],
      selectedDomains,
      customSubject: String(saved.customSubject || ''),
      autoDetectSubject,
      goal: GOAL_SPECS[saved.goal] ? saved.goal : 'exam',
      ddayDaysLeft:
        Number.isFinite(Number(saved.ddayDaysLeft)) && Number(saved.ddayDaysLeft) > 0
          ? Number(saved.ddayDaysLeft)
          : 28,
      ddayScope: saved.ddayScope || '',
      ddayRoutine: Array.isArray(saved.ddayRoutine) ? saved.ddayRoutine : [],
      clinicQuestion: saved.clinicQuestion || '',
      clinicAnswer: saved.clinicAnswer || '',
      clinicResult: saved.clinicResult || '',
      rubricTopic: saved.rubricTopic || '',
      rubricCriteria: saved.rubricCriteria || '',
      rubricResult: saved.rubricResult || '',
    };
  }

  function formatDomainDisplay(domainId, customSubject) {
    const spec = DOMAIN_SPECS[domainId];
    if (!spec) return '';
    if (domainId === 'info_etc' && customSubject && customSubject.trim()) {
      return `정보·기타(${customSubject.trim()})`;
    }
    return spec.label;
  }

  function getSelectionContext() {
    const st = getState();
    const gradeInfo = GRADE_SPECS[st.grade];
    const goalInfo = GOAL_SPECS[st.goal];
    const selectedDomainInfos = st.selectedDomains.map((id) => {
      const base = DOMAIN_SPECS[id];
      if (id === 'info_etc' && st.customSubject.trim()) {
        return {
          ...base,
          displayLabel: `정보·기타(${st.customSubject.trim()})`,
          subSubjects: `${st.customSubject.trim()} (${base.subSubjects})`,
        };
      }
      return { ...base, displayLabel: base.label };
    });
    const isMulti = selectedDomainInfos.length >= 2;
    const autoDetectMode = isMulti && st.autoDetectSubject;
    const integratedMode = isMulti && !st.autoDetectSubject;
    const domainSummaryLabel = selectedDomainInfos.map((d) => d.displayLabel).join(' · ');

    return {
      state: st,
      gradeInfo,
      goalInfo,
      domainInfo: selectedDomainInfos[0],
      selectedDomainInfos,
      isMulti,
      autoDetectMode,
      integratedMode,
      domainSummaryLabel,
    };
  }

  function toggleDomainSelection(domainId) {
    if (!DOMAIN_SPECS[domainId]) return getState();
    const cur = getState();
    const prevList = cur.selectedDomains.slice();
    const exists = prevList.includes(domainId);
    let nextList;

    if (exists) {
      if (prevList.length <= 1) {
        getHooks().showToast?.('최소 1개 이상의 과목군을 선택해야 합니다.', 'info');
        return cur;
      }
      nextList = prevList.filter((id) => id !== domainId);
    } else {
      nextList = [...prevList, domainId];
    }

    const patch = {
      selectedDomains: nextList,
      domain: nextList[0],
    };

    // 과목 2개 이상 다중 선택 진입 시 '자동 과목 인식 모드' 기본 활성화
    if (prevList.length < 2 && nextList.length >= 2) {
      patch.autoDetectSubject = true;
    }

    Storage.saveGenStrategyData(patch);
    return getState();
  }

  function setAutoDetectMode(enabled) {
    Storage.saveGenStrategyData({ autoDetectSubject: Boolean(enabled) });
    return getState();
  }

  function buildDDayRoutine(daysLeft, scopeText, ctx) {
    const { gradeInfo, goalInfo, selectedDomainInfos, domainSummaryLabel } = ctx;
    const scope = scopeText ? `[범위: ${scopeText}] ` : '';
    const d = Math.max(1, Math.min(90, Math.round(Number(daysLeft) || 28)));
    const items = [];
    const add = (phase, text) => items.push({ id: `rt_${items.length}_${Date.now()}`, phase, text, done: false });
    const isMulti = selectedDomainInfos.length >= 2;

    if (d >= 21) {
      add(
        '4주 전 (D-28~D-15) · 범위 분할 & 1회독',
        `${scope}[${domainSummaryLabel}] 전체 범위를 주차별로 4등분해 ${gradeInfo.short} 기준 1회독 완료`
      );
      selectedDomainInfos.forEach((dom) => {
        add('4주 전 (D-28~D-15) · 범위 분할 & 1회독', isMulti ? `[${dom.displayLabel}] ${dom.domainTasks.w4}` : dom.domainTasks.w4);
      });
      add('4주 전 (D-28~D-15) · 범위 분할 & 1회독', '수업 중 선생님이 강조한 프린트·필기 별표 구역 형광펜 정리');
    }
    if (d >= 10) {
      selectedDomainInfos.forEach((dom) => {
        add('2주 전 (D-14~D-8) · 기출 & 변형 문제', isMulti ? `[${dom.displayLabel}] ${dom.domainTasks.w2}` : dom.domainTasks.w2);
      });
      add('2주 전 (D-14~D-8) · 기출 & 변형 문제', `${goalInfo.label} 맞춤 실전 시간 제한 풀이 및 4대 오답 원인(개념/선지/조건/계산) 태깅`);
    }
    if (d >= 3) {
      selectedDomainInfos.forEach((dom) => {
        add(
          '1주 전 (D-7~D-2) · 프린트 · 서술형 · 오답 회독',
          isMulti ? `[${dom.displayLabel}] ${dom.domainTasks.w1}` : dom.domainTasks.w1
        );
      });
      add('1주 전 (D-7~D-2) · 프린트 · 서술형 · 오답 회독', '누적 오답 노트 3일 간격 백지 재풀이 & 서술형 감점 조건(글자 수·키워드) 최종 점검');
    }
    selectedDomainInfos.forEach((dom) => {
      add('시험 전날 (D-1) · 핵심 공식 · 오답 최종 점검', isMulti ? `[${dom.displayLabel}] ${dom.domainTasks.d1}` : dom.domainTasks.d1);
    });
    add('시험 전날 (D-1) · 핵심 공식 · 오답 최종 점검', '새로운 문제 풀이 중단 — 별표 오답·핵심 공식·실수 방지 체크리스트만 2회독 후 충분한 수면');

    return items;
  }

  function render(container) {
    if (!container) return;
    const ctx = getSelectionContext();
    const { state: st, gradeInfo, goalInfo, selectedDomainInfos, isMulti, autoDetectMode, domainSummaryLabel } = ctx;

    const renderSinglePills = (specsObj, currentId, attrName) =>
      Object.values(specsObj)
        .map(
          (item) => `
          <button type="button" class="gen-filter-pill ${item.id === currentId ? 'active' : ''}" data-${attrName}="${item.id}">
            ${escapeHtml(item.short || item.label)}
          </button>
        `
        )
        .join('');

    const renderMultiDomainChips = () =>
      Object.values(DOMAIN_SPECS)
        .map((dom) => {
          const checked = st.selectedDomains.includes(dom.id);
          return `
            <button type="button" class="gen-filter-pill gen-domain-chip ${checked ? 'active' : ''}" data-gen-domain="${dom.id}" aria-pressed="${checked}" title="${escapeHtml(dom.subSubjects)}">
              <span class="gen-chip-check" aria-hidden="true">${checked ? '✓' : '+'}</span>
              <span>${escapeHtml(dom.label)}</span>
            </button>
          `;
        })
        .join('');

    const hasInfoEtc = st.selectedDomains.includes('info_etc');

    const modeStatusHtml = isMulti
      ? `
        <div class="gen-autodetect-bar ${autoDetectMode ? 'is-auto' : 'is-integrated'}">
          <div class="gen-autodetect-left">
            <span class="gen-autodetect-badge">
              ${autoDetectMode ? '✨ 자동 과목 인식 모드 (기본 적용 중)' : '🔗 다과목 통합 · 융합 평가 모드'}
            </span>
            <span class="gen-autodetect-desc">
              ${
                autoDetectMode
                  ? `선택된 ${selectedDomainInfos.length}개 후보군(${escapeHtml(domainSummaryLabel)}) 중 입력한 지문·문제·주제의 키워드를 AI가 자동 판별해 해당 과목 전략을 실행합니다.`
                  : `선택된 ${selectedDomainInfos.length}개 과목(${escapeHtml(domainSummaryLabel)}) 전체를 통합·융합(융합 세특 / 다과목 루틴) 기준으로 평가합니다.`
              }
            </span>
          </div>
          <label class="gen-autodetect-toggle" title="끄면 선택한 과목 전체를 통합·융합으로 평가합니다">
            <input id="chk-gen-autodetect" type="checkbox" ${autoDetectMode ? 'checked' : ''} />
            <span>자동 과목 인식</span>
          </label>
        </div>
      `
      : `
        <div class="gen-single-mode-hint">
          <span class="gen-mini-tag">📌 단일 과목 고정: <strong>${escapeHtml(domainSummaryLabel)}</strong></span>
          <span class="gen-single-sub">${escapeHtml(selectedDomainInfos[0].subSubjects)}</span>
        </div>
      `;

    const allBadges = [];
    selectedDomainInfos.forEach((d) => {
      d.badges.forEach((b) => {
        if (!allBadges.includes(b)) allBadges.push(b);
      });
    });

    let toolHtml = '';
    if (activeToolTab === 'dday') {
      const routine =
        st.ddayRoutine.length > 0 ? st.ddayRoutine : buildDDayRoutine(st.ddayDaysLeft, st.ddayScope, ctx);
      const doneCnt = routine.filter((r) => r.done).length;
      const pct = routine.length > 0 ? Math.round((doneCnt / routine.length) * 100) : 0;

      const phases = [];
      routine.forEach((item, idx) => {
        let grp = phases.find((p) => p.phase === item.phase);
        if (!grp) {
          grp = { phase: item.phase, items: [] };
          phases.push(grp);
        }
        grp.items.push({ ...item, idx });
      });

      toolHtml = `
        <div class="iaea-card">
          <div class="iaea-card-header">
            <div>
              <h3 class="iaea-card-title">📅 시험 D-Day 역산 학습 루틴 생성기</h3>
              <span style="font-size: 12px; color: var(--text-muted);">남은 기간과 범위를 입력하면 ${escapeHtml(gradeInfo.short)} · ${escapeHtml(domainSummaryLabel)} 맞춤 4단계 체크리스트를 자동 생성합니다.</span>
            </div>
            <span id="gen-dday-progress" class="badge accent">${doneCnt} / ${routine.length} 완료 (${pct}%)</span>
          </div>

          <div class="gen-dday-controls">
            <div class="gen-dday-presets">
              <button type="button" class="btn btn-secondary btn-sm" data-dday-preset="28">4주 전 (D-28)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-dday-preset="14">2주 전 (D-14)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-dday-preset="7">1주 전 (D-7)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-dday-preset="1">시험 전날 (D-1)</button>
            </div>
            <div class="gen-dday-inputs">
              <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700;">
                D - <input id="input-gen-dday" type="number" min="1" max="90" value="${st.ddayDaysLeft}" class="form-input" style="width: 72px; padding: 6px 8px; text-align: center;" /> 일
              </label>
              <input id="input-gen-scope" type="text" class="form-input" placeholder="시험 범위 입력 (예: 1~3단원, 프린트 10장, 수능특강 5강)" value="${escapeHtml(st.ddayScope)}" style="flex: 1; min-width: 200px;" />
              <button id="btn-gen-build-routine" type="button" class="btn btn-primary btn-sm">루틴 새로 생성</button>
            </div>
          </div>

          <div class="storage-progress-track">
            <div id="gen-dday-fill" class="quota-bar-fill ok" style="width: ${pct}%;"></div>
          </div>

          <div id="gen-dday-list" class="gen-dday-phases">
            ${phases
              .map(
                (grp) => `
                <div class="gen-phase-block">
                  <div class="gen-phase-title">${escapeHtml(grp.phase)}</div>
                  <div class="ia-checklist">
                    ${grp.items
                      .map(
                        (it) => `
                        <label class="ia-check-item ${it.done ? 'checked' : ''}">
                          <input type="checkbox" data-dday-check="${it.idx}" ${it.done ? 'checked' : ''} />
                          <span>${escapeHtml(it.text)}</span>
                        </label>
                      `
                      )
                      .join('')}
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (activeToolTab === 'clinic') {
      toolHtml = `
        <div class="ia-studio-grid">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">🩺 서술형 · 오답 원인 AI 클리닉 입력</h3>
              <span class="badge accent">${autoDetectMode ? '✨ 자동 과목 인식 ON' : '4대 오답 원인 진단'}</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="input-clinic-question">틀린 문제 · 서술형 문항 및 조건</label>
              <textarea id="input-clinic-question" class="ia-draft-textarea" style="min-height: 130px;" placeholder="틀린 객관식 문항(선지 포함)이나 내신 서술형 문제와 조건(예: 핵심어 2개 포함, 50자 이내)을 붙여넣으세요...">${escapeHtml(st.clinicQuestion)}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label" for="input-clinic-answer">내가 작성한 답안 / 풀이 과정</label>
              <textarea id="input-clinic-answer" class="ia-draft-textarea" style="min-height: 130px;" placeholder="내가 고른 오답 선지 이유나 작성한 서술형 답안·풀이 과정을 적어주세요...">${escapeHtml(st.clinicAnswer)}</textarea>
            </div>
            <div style="display: flex; justify-content: flex-end;">
              <button id="btn-run-gen-clinic" class="btn btn-primary" type="button" ${clinicBusy ? 'disabled' : ''}>
                ${clinicBusy ? 'AI 오답·서술형 진단 중...' : '✨ 4대 오답 원인 & 서술형 감점 진단'}
              </button>
            </div>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">AI 오답 원인 · 서술형 채점 리포트</h3>
              <div class="chat-export-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-gen-export-pdf="gen-clinic">📑 PDF 저장</button>
                <button class="btn btn-secondary btn-sm" type="button" data-gen-export-gdocs="gen-clinic">📄 Google Docs</button>
              </div>
            </div>
            <div id="gen-clinic-result" class="ia-feedback-box markdown-body">
              ${
                st.clinicResult
                  ? Markdown.render(st.clinicResult)
                  : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">왼쪽에 문항과 내 답안을 입력하고 진단 버튼을 누르면 <strong>[개념 부족 / 선지 함정 / 조건 누락 / 시간·계산 실수]</strong> 정밀 분류, 서술형 감점 포인트, 3일 뒤 재복습 체크리스트를 제공합니다.</p>'
              }
            </div>
          </div>
        </div>
      `;
    } else {
      toolHtml = `
        <div class="ia-studio-grid">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">📋 수행평가 루브릭 &amp; 세특 연계 설계기</h3>
              <span class="badge accent">${autoDetectMode ? '✨ 자동 과목 인식 ON' : isMulti ? '🔗 융합 세특 설계' : '4단계 보고서 · 세특'}</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="input-rubric-topic">수행평가 주제 (또는 수업 연계 개념)</label>
              <input id="input-rubric-topic" class="form-input" type="text" placeholder="예: 미분을 활용한 약물 혈중 농도 최적화 모델 탐구, 현대시 표현법 비교 발표" value="${escapeHtml(st.rubricTopic)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="input-rubric-criteria">수행평가 평가 기준 (루브릭 및 배점)</label>
              <textarea id="input-rubric-criteria" class="ia-draft-textarea" style="min-height: 170px;" placeholder="학교 안내문에 나온 평가 항목과 배점을 입력하세요.&#10;예:&#10;- 교과 개념 정확성 (30점)&#10;- 탐구 과정 및 자료·실험 분석의 타당성 (40점)&#10;- 결과 한계 성찰 및 발표 완성도 (30점)">${escapeHtml(st.rubricCriteria)}</textarea>
            </div>
            <div style="display: flex; justify-content: flex-end;">
              <button id="btn-run-gen-rubric" class="btn btn-primary" type="button" ${rubricBusy ? 'disabled' : ''}>
                ${rubricBusy ? '4단계 보고서·세특 설계 중...' : '✨ 4단계 보고서 개요 & 세특 포인트 생성'}
              </button>
            </div>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">루브릭 공략 · 4단계 보고서 &amp; 세특 설계안</h3>
              <div class="chat-export-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-gen-export-pdf="gen-rubric">📑 PDF 저장</button>
                <button class="btn btn-secondary btn-sm" type="button" data-gen-export-gdocs="gen-rubric">📄 Google Docs</button>
              </div>
            </div>
            <div id="gen-rubric-result" class="ia-feedback-box markdown-body">
              ${
                st.rubricResult
                  ? Markdown.render(st.rubricResult)
                  : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">수행평가 주제와 루브릭을 입력하면 고배점 핵심 항목 분석과 함께 <strong>[① 탐구 동기 → ② 탐구 과정 → ③ 결과 및 한계점 → ④ 후속 탐구 질문]</strong> 4단계 개요 및 세특 반영 문장을 생성합니다.</p>'
              }
            </div>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="iaea-card gen-selector-card">
        <div class="iaea-card-header">
          <div>
            <h3 class="iaea-card-title">🎯 일반과정 AI 평가 전략실 (2022 개정 교육과정)</h3>
            <span style="font-size: 12px; color: var(--text-muted);">학년 · 과목군(복수 선택 가능) · 평가 유형에 맞춰 내신 지필, 수행·세특, 수능 연계, 오답 클리닉 전략을 적용합니다.</span>
          </div>
          <div class="ai-difficulty-pills" role="group" aria-label="AI 평가 전략 난이도">
            <button type="button" class="diff-pill ${Storage.getDifficulty() === 'basic' ? 'active' : ''}" data-difficulty="basic">기본</button>
            <button type="button" class="diff-pill ${Storage.getDifficulty() === 'standard' ? 'active' : ''}" data-difficulty="standard">표준</button>
            <button type="button" class="diff-pill ${Storage.getDifficulty() === 'advanced' ? 'active' : ''}" data-difficulty="advanced">심화</button>
          </div>
        </div>

        <div class="gen-filter-rows">
          <div class="gen-filter-row">
            <span class="gen-filter-label">학년</span>
            <div class="gen-filter-pills">${renderSinglePills(GRADE_SPECS, st.grade, 'gen-grade')}</div>
          </div>
          <div class="gen-filter-row">
            <span class="gen-filter-label">과목군 <small style="font-weight:500;color:var(--text-muted);">(복수선택)</small></span>
            <div class="gen-filter-pills">${renderMultiDomainChips()}</div>
          </div>
          ${
            hasInfoEtc
              ? `
            <div class="gen-filter-row">
              <span class="gen-filter-label">직접 입력</span>
              <div class="gen-filter-pills" style="flex:1;">
                <input id="input-gen-custom-subject" type="text" class="form-input" style="max-width: 340px; padding: 6px 10px; font-size: 13px;" placeholder="정보, 일본어, 중국어, 한문 등 세부 과목명 직접 입력" value="${escapeHtml(st.customSubject)}" />
              </div>
            </div>
          `
              : ''
          }
          <div class="gen-filter-row">
            <span class="gen-filter-label">평가 유형</span>
            <div class="gen-filter-pills">${renderSinglePills(GOAL_SPECS, st.goal, 'gen-goal')}</div>
          </div>
        </div>

        ${modeStatusHtml}

        <div class="gen-strategy-summary">
          <div class="gen-strategy-summary-head">
            <span class="badge accent">${escapeHtml(gradeInfo.label)} · ${escapeHtml(domainSummaryLabel)} · ${escapeHtml(goalInfo.label)}</span>
          </div>
          <div class="gen-strategy-badges">
            ${allBadges.slice(0, 6).map((b) => `<span class="gen-mini-tag">✓ ${escapeHtml(b)}</span>`).join('')}
          </div>
          <ul class="gen-strategy-bullets">
            ${gradeInfo.focusPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="gen-tool-tabs" role="tablist" aria-label="3대 실전 평가 전략 도구">
        <button type="button" class="gen-tool-tab ${activeToolTab === 'dday' ? 'active' : ''}" role="tab" aria-selected="${activeToolTab === 'dday'}" data-gen-tool="dday">
          📅 1. 시험 D-Day 역산 루틴
        </button>
        <button type="button" class="gen-tool-tab ${activeToolTab === 'clinic' ? 'active' : ''}" role="tab" aria-selected="${activeToolTab === 'clinic'}" data-gen-tool="clinic">
          🩺 2. 서술형 · 오답 원인 클리닉
        </button>
        <button type="button" class="gen-tool-tab ${activeToolTab === 'rubric' ? 'active' : ''}" role="tab" aria-selected="${activeToolTab === 'rubric'}" data-gen-tool="rubric">
          📋 3. 수행평가 루브릭 &amp; 세특 설계
        </button>
      </div>

      ${toolHtml}
    `;

    bindEvents(container, ctx);
  }

  function bindEvents(container, ctx) {
    const { state: st } = ctx;

    container.querySelectorAll('[data-gen-grade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage.saveGenStrategyData({ grade: btn.dataset.genGrade });
        render(container);
      });
    });

    container.querySelectorAll('[data-gen-domain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleDomainSelection(btn.dataset.genDomain);
        render(container);
      });
    });

    const customSubjInput = document.getElementById('input-gen-custom-subject');
    if (customSubjInput) {
      customSubjInput.addEventListener('input', () => {
        Storage.saveGenStrategyData({ customSubject: customSubjInput.value });
      });
    }

    const autoDetectChk = document.getElementById('chk-gen-autodetect');
    if (autoDetectChk) {
      autoDetectChk.addEventListener('change', () => {
        setAutoDetectMode(autoDetectChk.checked);
        render(container);
      });
    }

    container.querySelectorAll('[data-gen-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextGoal = btn.dataset.genGoal;
        Storage.saveGenStrategyData({ goal: nextGoal });
        if (nextGoal === 'clinic') activeToolTab = 'clinic';
        else if (nextGoal === 'perf') activeToolTab = 'rubric';
        render(container);
      });
    });

    container.querySelectorAll('[data-gen-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeToolTab = btn.dataset.genTool;
        render(container);
      });
    });

    // Export buttons
    container.querySelectorAll('[data-gen-export-pdf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hooks = getHooks();
        hooks.exportPdf?.(btn.dataset.genExportPdf, btn);
      });
    });
    container.querySelectorAll('[data-gen-export-gdocs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hooks = getHooks();
        hooks.exportGdocs?.(btn.dataset.genExportGdocs);
      });
    });

    // Tool 1: D-Day Routine
    if (activeToolTab === 'dday') {
      const daysInput = document.getElementById('input-gen-dday');
      const scopeInput = document.getElementById('input-gen-scope');
      const buildBtn = document.getElementById('btn-gen-build-routine');

      const regenerate = (daysVal) => {
        const d = Math.max(1, Math.min(90, Number(daysVal) || 28));
        const sc = scopeInput ? scopeInput.value.trim() : st.ddayScope;
        const freshCtx = getSelectionContext();
        const routine = buildDDayRoutine(d, sc, freshCtx);
        Storage.saveGenStrategyData({ ddayDaysLeft: d, ddayScope: sc, ddayRoutine: routine });
        render(container);
        getHooks().showToast?.(`D-${d} 역산 학습 루틴(${routine.length}단계)이 생성되었습니다.`, 'success');
      };

      container.querySelectorAll('[data-dday-preset]').forEach((btn) => {
        btn.addEventListener('click', () => regenerate(btn.dataset.ddayPreset));
      });
      if (buildBtn) {
        buildBtn.addEventListener('click', () => regenerate(daysInput ? daysInput.value : 28));
      }

      const listEl = document.getElementById('gen-dday-list');
      if (listEl) {
        listEl.addEventListener('change', (e) => {
          const cb = e.target.closest('[data-dday-check]');
          if (!cb) return;
          const idx = Number(cb.dataset.ddayCheck);
          const freshCtx = getSelectionContext();
          const cur = freshCtx.state;
          const routine =
            cur.ddayRoutine.length > 0
              ? cur.ddayRoutine.slice()
              : buildDDayRoutine(cur.ddayDaysLeft, cur.ddayScope, freshCtx);
          if (!routine[idx]) return;
          routine[idx] = { ...routine[idx], done: cb.checked };
          Storage.saveGenStrategyData({ ddayRoutine: routine });
          cb.closest('.ia-check-item')?.classList.toggle('checked', cb.checked);
          const done = routine.filter((r) => r.done).length;
          const pct = Math.round((done / routine.length) * 100);
          const progEl = document.getElementById('gen-dday-progress');
          const fillEl = document.getElementById('gen-dday-fill');
          if (progEl) progEl.textContent = `${done} / ${routine.length} 완료 (${pct}%)`;
          if (fillEl) fillEl.style.width = `${pct}%`;
        });
      }
    }

    // Tool 2: Clinic
    if (activeToolTab === 'clinic') {
      const qEl = document.getElementById('input-clinic-question');
      const aEl = document.getElementById('input-clinic-answer');
      if (qEl) qEl.addEventListener('input', () => Storage.saveGenStrategyData({ clinicQuestion: qEl.value }));
      if (aEl) aEl.addEventListener('input', () => Storage.saveGenStrategyData({ clinicAnswer: aEl.value }));

      const runBtn = document.getElementById('btn-run-gen-clinic');
      if (runBtn) {
        runBtn.addEventListener('click', async () => {
          const hooks = getHooks();
          const apiKey = Storage.getApiKey();
          if (!apiKey) {
            hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
            hooks.openSettingsApi?.();
            return;
          }
          const qText = (qEl ? qEl.value : '').trim();
          const aText = (aEl ? aEl.value : '').trim();
          if (!qText || !aText) {
            hooks.showToast?.('틀린 문제(또는 서술형 문항)와 내 답안을 모두 입력해 주세요.', 'error');
            return;
          }
          const freshCtx = getSelectionContext();
          clinicBusy = true;
          runBtn.disabled = true;
          runBtn.textContent = freshCtx.autoDetectMode
            ? 'AI 자동 과목 판별 및 오답 진단 중...'
            : 'AI 오답·서술형 진단 중...';
          try {
            const res = await Gemini.runGenClinic({
              apiKey,
              model: Storage.getModel(),
              gradeInfo: freshCtx.gradeInfo,
              domainInfo: freshCtx.domainInfo,
              selectedDomains: freshCtx.selectedDomainInfos,
              autoDetectMode: freshCtx.autoDetectMode,
              integratedMode: freshCtx.integratedMode,
              goalInfo: freshCtx.goalInfo,
              questionOrTopic: qText,
              studentAnswer: aText,
            });
            Storage.saveGenStrategyData({ clinicResult: res });
            const box = document.getElementById('gen-clinic-result');
            if (box) box.innerHTML = Markdown.render(res);
            hooks.showToast?.('4대 오답 원인 & 서술형 감점 진단이 완료되었습니다.', 'success');
          } catch (err) {
            hooks.showToast?.(err.message || '오답 진단 중 오류가 발생했습니다.', 'error');
          } finally {
            clinicBusy = false;
            runBtn.disabled = false;
            runBtn.textContent = '✨ 4대 오답 원인 & 서술형 감점 진단';
          }
        });
      }
    }

    // Tool 3: Rubric & Seteuk
    if (activeToolTab === 'rubric') {
      const tEl = document.getElementById('input-rubric-topic');
      const rEl = document.getElementById('input-rubric-criteria');
      if (tEl) tEl.addEventListener('input', () => Storage.saveGenStrategyData({ rubricTopic: tEl.value }));
      if (rEl) rEl.addEventListener('input', () => Storage.saveGenStrategyData({ rubricCriteria: rEl.value }));

      const runBtn = document.getElementById('btn-run-gen-rubric');
      if (runBtn) {
        runBtn.addEventListener('click', async () => {
          const hooks = getHooks();
          const apiKey = Storage.getApiKey();
          if (!apiKey) {
            hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
            hooks.openSettingsApi?.();
            return;
          }
          const topic = (tEl ? tEl.value : '').trim();
          const rubricText = (rEl ? rEl.value : '').trim();
          if (!topic) {
            hooks.showToast?.('수행평가 주제 또는 수업 연계 개념을 입력해 주세요.', 'error');
            return;
          }
          const freshCtx = getSelectionContext();
          rubricBusy = true;
          runBtn.disabled = true;
          runBtn.textContent = freshCtx.autoDetectMode
            ? 'AI 자동 과목 판별 및 보고서 설계 중...'
            : '4단계 보고서·세특 설계 중...';
          try {
            const res = await Gemini.runGenRubricDesign({
              apiKey,
              model: Storage.getModel(),
              gradeInfo: freshCtx.gradeInfo,
              domainInfo: freshCtx.domainInfo,
              selectedDomains: freshCtx.selectedDomainInfos,
              autoDetectMode: freshCtx.autoDetectMode,
              integratedMode: freshCtx.integratedMode,
              goalInfo: freshCtx.goalInfo,
              topic,
              rubricText,
            });
            Storage.saveGenStrategyData({ rubricResult: res });
            const box = document.getElementById('gen-rubric-result');
            if (box) box.innerHTML = Markdown.render(res);
            hooks.showToast?.('4단계 수행평가 보고서 개요 및 세특 포인트가 생성되었습니다.', 'success');
          } catch (err) {
            hooks.showToast?.(err.message || '수행평가 설계 중 오류가 발생했습니다.', 'error');
          } finally {
            rubricBusy = false;
            runBtn.disabled = false;
            runBtn.textContent = '✨ 4단계 보고서 개요 & 세특 포인트 생성';
          }
        });
      }
    }
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.GenStrategy = {
    GRADE_SPECS,
    DOMAIN_SPECS,
    GOAL_SPECS,
    render,
    getState,
    getSelectionContext,
    toggleDomainSelection,
    setAutoDetectMode,
    getExportMeta: (kind) => {
      const ctx = getSelectionContext();
      if (kind === 'gen-clinic') {
        return {
          title: `${ctx.gradeInfo.short} ${ctx.domainSummaryLabel} 서술형·오답 원인 AI 클리닉`,
          docTypeLabel: '오답클리닉',
          content: ctx.state.clinicResult || '',
        };
      }
      if (kind === 'gen-rubric') {
        return {
          title: ctx.state.rubricTopic || `${ctx.gradeInfo.short} ${ctx.domainSummaryLabel} 수행평가·세특 설계안`,
          docTypeLabel: '수행평가_세특설계',
          content: ctx.state.rubricResult || '',
        };
      }
      return null;
    },
  };
})(window);
