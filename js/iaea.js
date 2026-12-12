/* ==========================================================================
   IB StudyMate — Dedicated IA · EA Preparation Workspace
   (Sub-tab 1: IA Project Studio | Sub-tab 2: EA Paper-by-Paper Trainer)
   ========================================================================== */

(function (global) {
  'use strict';

  const Storage = global.StudyApp.Storage;
  const Gemini = global.StudyApp.Gemini;
  const Markdown = global.StudyApp.Markdown;

  let activeMode = 'study'; // 'study' | 'iaea'
  let activeSubTab = 'ia';  // 'ia' | 'ea'
  let selectedPaperCode = null;
  let eaTimerSec = 0;
  let eaTimerRunning = false;
  let eaTimerInterval = null;
  let iaGradingBusy = false;
  let eaGenerateBusy = false;
  let eaGradeBusy = false;
  let draftSaveTimer = null;

  function getHooks() {
    return (global.StudyApp && global.StudyApp.IAEAHooks) || {};
  }

  function escapeHtml(str) {
    return Markdown.escapeHtml(String(str || ''));
  }

  function countWords(text) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  function detectSubjectDomain(subject) {
    if (!subject) return 'science';
    const name = String(subject.name || '');
    const cat = String(subject.category || 'auto');
    if (cat === 'ee' || /\bEE\b|Extended Essay|소논문/i.test(name)) return 'ee';
    if (cat === 'math' || /math|수학|calculus/i.test(name)) return 'math';
    if (/econ|경제/i.test(name)) return 'economics';
    if (/history|역사/i.test(name)) return 'history';
    if (cat === 'science' || /physics|chem|bio|물리|화학|생물|생명|science|ess/i.test(name)) return 'science';
    if (cat === 'language' || /english|korean|lang|lit|영어|국어|문학|연극|theatre|drama/i.test(name)) return 'language';
    if (cat === 'humanities') return 'history';
    return 'science';
  }

  function getIASpec(subject) {
    const domain = detectSubjectDomain(subject);
    if (domain === 'science') {
      return {
        domain,
        groupLabel: 'IB Sciences',
        name: 'Scientific Investigation (IA)',
        limitLabel: '최대 3,000단어 (공식 상한)',
        unit: 'words',
        minWords: 2000,
        maxWords: 3000,
        totalMarks: 24,
        criteria: [
          { code: 'A', name: 'Research Design', max: 6, desc: '연구 질문의 명확성, 배경 이론, 독립·종속·통제 변인 및 실험 방법론의 재현성' },
          { code: 'B', name: 'Data Analysis', max: 6, desc: '원자료 기록, 유효숫자, 불확실성 전파(Propagation), 오차 막대(Error Bars) 및 그래프 분석' },
          { code: 'C', name: 'Conclusion', max: 6, desc: '데이터 기반 결론 도출 및 기존 과학적 문헌/이론값과의 정량적 비교' },
          { code: 'D', name: 'Evaluation', max: 6, desc: '체계적·우연 오차의 구체적 영향 평가 및 현실적이고 측정 가능한 실험 개선안' },
        ],
        checklist: [
          '독립변인(IV), 종속변인(DV), 통제변인(CV) 및 통제 방법을 명확히 표기함',
          '측정 기구의 절대 불확실성(±)과 최종 결과의 상대 불확실성(%) 전파 계산 포함',
          '그래프에 오차 막대(Error Bars), 추세선(Best-fit line), R² 또는 최대/최소 기울기 반영',
          '체계적 오차(Systematic)와 우연 오차(Random)를 구분해 결론에 미친 영향 분석',
          '안전(Safety), 윤리(Ethics), 환경(Environmental) 고려사항 명시',
        ],
      };
    }
    if (domain === 'history') {
      return {
        domain,
        groupLabel: 'IB History',
        name: 'Historical Investigation (IA)',
        limitLabel: '최대 2,200단어 (3개 섹션 합산)',
        unit: 'words',
        minWords: 1700,
        maxWords: 2200,
        totalMarks: 25,
        criteria: [
          { code: 'Sec 1', name: 'Identification & Evaluation of Sources', max: 6, desc: '핵심 사료 2개의 OPCVL(Origin, Purpose, Content, Value, Limitation) 심층 평가' },
          { code: 'Sec 2', name: 'Investigation', max: 15, desc: '연구 질문에 대한 다각적 논증, 1차·2차 사료 근거 활용 및 사학자 관점(Historiography) 비교' },
          { code: 'Sec 3', name: 'Reflection', max: 4, desc: '역사학자가 직면하는 방법론적 한계(사료 편향, 선택, 해석)에 대한 성찰' },
        ],
        checklist: [
          'Section 1에서 핵심 사료 2개의 Origin·Purpose·Content·Value·Limitation(OPCVL) 균형 평가',
          'Section 2 본론에 상반된 사학자 관점(Orthodox vs Revisionist 등 Historiography) 통합',
          '단순 연대기 서술을 피하고 연구 질문(RQ)에 직결되는 분석적 논지 유지',
          'Section 3에서 개인 감상이 아닌 역사학자의 방법론적 과제(Challenges of a Historian) 성찰',
          '전체 본문 단어 수가 공식 상한 2,200단어를 초과하지 않음',
        ],
      };
    }
    if (domain === 'math') {
      return {
        domain,
        groupLabel: 'IB Mathematics',
        name: 'Mathematical Exploration (IA)',
        limitLabel: '12~20페이지 (약 2,500~4,800단어 환산)',
        unit: 'words',
        minWords: 2200,
        maxWords: 4800,
        totalMarks: 20,
        criteria: [
          { code: 'A', name: 'Presentation', max: 4, desc: '목적·도입·전개·결론의 일관된 구조, 가독성, 12~20페이지 분량 준수' },
          { code: 'B', name: 'Mathematical Communication', max: 4, desc: '정확한 수학 기호(LaTeX), 변수 정의, 그래프·표의 명료한 라벨링' },
          { code: 'C', name: 'Personal Engagement', max: 3, desc: '주제 선정의 진정성 있는 개인적 동기, 독창적 모델링 또는 자체 데이터 수집' },
          { code: 'D', name: 'Reflection', max: 3, desc: '중간 과정 및 최종 결과의 타당성, 가정의 한계, 대안 모델 검토' },
          { code: 'E', name: 'Use of Mathematics', max: 6, desc: '수강 레벨(HL/SL)에 상응하는 수학적 엄밀성과 정확한 계산·증명' },
        ],
        checklist: [
          '12~20페이지(이중 줄간격) 분량 안에 불필요한 반복 계산 없이 간결하게 구성',
          '모든 변수·매개변수 정의와 LaTeX 표준 수식 표기(컴퓨터 코드 `*`, `^` 혼용 금지)',
          '단순 교과서 예제가 아닌 개인적 관심사·실제 데이터 기반의 Personal Engagement 반영',
          '결론뿐만 아니라 모델링 중간 단계마다 가정의 한계와 오차 원인을 성찰(Reflection)',
          'HL/SL 수준에 맞는 수학 기법(미분방정식, 회귀분석, 확률분포 등)의 정확성 검증',
        ],
      };
    }
    if (domain === 'economics') {
      return {
        domain,
        groupLabel: 'IB Economics',
        name: 'Economics IA Portfolio (3 Commentaries)',
        limitLabel: '800단어 × 3편 (총 2,400단어 상한)',
        unit: 'words',
        minWords: 1800,
        maxWords: 2400,
        totalMarks: 45,
        criteria: [
          { code: 'A', name: 'Diagrams', max: 9, desc: '각 편당(3점×3) 정확한 축·곡선 이동·균형점 라벨링 및 본문 연동 설명' },
          { code: 'B', name: 'Terminology', max: 6, desc: '각 편당(2점×3) 정확한 IB 경제학 전문 용어의 일관된 사용' },
          { code: 'C', name: 'Application & Analysis', max: 9, desc: '각 편당(3점×3) 기사 인용 근거와 경제 이론의 논리적 적용' },
          { code: 'D', name: 'Key Concept', max: 9, desc: '각 편당(3점×3) 서로 다른 Key Concept 1개 선정 및 본론 전체 관통 연결' },
          { code: 'E', name: 'Evaluation', max: 9, desc: '각 편당(3점×3) 단기/장기, 이해관계자(소비자·생산자·정부), 가정의 한계 평가' },
          { code: 'F', name: 'Rubric Requirements', max: 3, desc: '서로 다른 3개 단원(Micro/Macro/Global), 발행 1년 이내 기사, 800단어 준수' },
        ],
        checklist: [
          '서로 다른 3개 단원(Microeconomics / Macroeconomics / Global Economy) 기사 선정',
          '각 기사가 작성 시점 기준 1년 이내 발행되었으며 출처·날짜 명시',
          '3편 모두 서로 다른 Key Concept(Scarcity, Choice, Efficiency, Equity, Intervention 등) 매칭',
          '다이어그램의 축(P, Q / PL, Real GDP), 균형 이동(E1→E2), 면적(DWL 등) 정확히 표기',
          '각 Commentary가 800단어(다이어그램 라벨·인용 제외) 상한을 초과하지 않음',
        ],
      };
    }
    if (domain === 'language') {
      return {
        domain,
        groupLabel: 'IB Language & Literature',
        name: 'Individual Oral (IO · 10분 발표 대본)',
        limitLabel: '10분 발표 대본 (약 1,300~1,500단어)',
        unit: 'words',
        minWords: 1000,
        maxWords: 1500,
        totalMarks: 40,
        criteria: [
          { code: 'A', name: 'Knowledge, Understanding & Interpretation', max: 10, desc: '발췌문과 작품 전체(Body of Work)가 Global Issue를 드러내는 방식 해석' },
          { code: 'B', name: 'Analysis & Evaluation', max: 10, desc: '작가의 문체·시각·구조적 선택(Authorial Choices)이 독자에게 미치는 효과 분석' },
          { code: 'C', name: 'Focus & Organization', max: 10, desc: '문학/비문학 5분씩 균형 배분, 매끄러운 전환과 명확한 논지 유지' },
          { code: 'D', name: 'Language', max: 10, desc: '명료하고 학술적인 구어 표현 및 문학/비문학 분석 용어 구사' },
        ],
        checklist: [
          '범세계적 의의·구체성·초국가성을 갖춘 명확한 Global Issue 문장 설정',
          '문학 작품 1개(5분)와 비문학 텍스트 1개(5분)의 균형 잡힌 시간·분량 배분',
          '40줄 이하 발췌문(Extract) 정밀 분석과 작품 전체(Whole Work / BoW) 확장 연결',
          '줄거리 요약 대신 Authorial Choices(은유, 구도, 어조, 대비 등) 효과 집중 분석',
          '발표 10분 이후 이어지는 5분 질의응답(Q&A) 대비 예상 질문 3개 준비',
        ],
      };
    }
    return {
      domain: 'ee',
      groupLabel: 'IB Core (Extended Essay)',
      name: 'Extended Essay (소논문)',
      limitLabel: '최대 4,000단어 (공식 상한)',
      unit: 'words',
      minWords: 3200,
      maxWords: 4000,
      totalMarks: 34,
      criteria: [
        { code: 'A', name: 'Focus and Method', max: 6, desc: '주제 맥락, 구체적 연구 질문(RQ), 적절한 학술 방법론' },
        { code: 'B', name: 'Knowledge and Understanding', max: 6, desc: '전공 지식의 깊이와 학술 용어의 정확한 활용' },
        { code: 'C', name: 'Critical Thinking', max: 12, desc: '근거 기반 논증, 반론 검토, 심층적 분석과 평가' },
        { code: 'D', name: 'Presentation', max: 4, desc: '학술 논문 구조, 일관된 인용(APA/MLA), 목차·참고문헌 형식' },
        { code: 'E', name: 'Engagement', max: 6, desc: 'RPPF(3회 성찰)에 드러난 지적 주도성과 연구 과정 성찰' },
      ],
      checklist: [
        '연구 질문(RQ)이 과목 범위에 부합하고 논쟁 가능하며 4,000단어 내 탐구 가능함',
        '1차·2차 학술 출처(Peer-reviewed)를 균형 있게 인용하고 참고문헌 통일',
        '단순 서술을 넘어 반론(Counter-arguments)과 방법론적 한계를 비판적으로 평가',
        '본문 단어 수가 공식 상한 4,000단어 이하(권장 3,600~3,950단어)임',
        'RPPF 3단계 성찰 초안(500단어 이내) 준비 완료',
      ],
    };
  }

  function getEASpec(subject) {
    const domain = detectSubjectDomain(subject);
    const isHL = String(subject?.level || 'HL').toUpperCase() === 'HL';

    if (domain === 'science') {
      const papers = [
        {
          code: 'Paper 1A',
          title: '객관식 핵심 개념 (MCQ)',
          duration: isHL ? '2시간 (1A+1B 합산)' : '1시간 30분 (1A+1B 합산)',
          durationMin: isHL ? 60 : 45,
          weight: '20%',
          format: '전 단원 개념·계산 객관식 문항 (Data Booklet 제공)',
          sampleQuestion: `### ${subject?.name || 'Physics'} Paper 1A 실전 연습 (MCQ)\n\n**Q1.** A particle undergoes Simple Harmonic Motion (SHM) with amplitude $x_0$ and angular frequency $\\omega$. At what displacement $x$ is the kinetic energy equal to **three times** the potential energy? **[1 mark]**\n- A. $\\frac{x_0}{4}$\n- B. $\\frac{x_0}{2}$\n- C. $\\frac{x_0}{\\sqrt{2}}$\n- D. $\\frac{\\sqrt{3}}{2}x_0$\n\n**Q2.** State **two** conditions required for a mass-spring system to execute Simple Harmonic Motion and explain why real oscillating systems experience damping. **[3 marks]**`,
        },
        {
          code: 'Paper 1B',
          title: '데이터 해석 및 실험 설계 (Data-based)',
          duration: isHL ? '2시간 (1A+1B 합산)' : '1시간 30분 (1A+1B 합산)',
          durationMin: isHL ? 60 : 45,
          weight: '16%',
          format: '미지 실험 데이터 표·그래프 해석, 불확실성 계산, 오차 평가',
          sampleQuestion: `### ${subject?.name || 'Science'} Paper 1B 데이터 해석 연습\n\nA student investigates how the period $T$ of a pendulum varies with length $L$:\n\n| Length $L \\pm 0.01\\,\\text{m}$ | $T \\pm 0.04\\,\\text{s}$ | $T^2\\,(\\text{s}^2)$ |\n|---|---|---|\n| 0.40 | 1.27 | 1.61 |\n| 0.80 | 1.80 | 3.24 |\n| 1.20 | 2.20 | 4.84 |\n\n**(a)** Calculate the percentage uncertainty in $T^2$ when $L = 0.80\\,\\text{m}$. **[2 marks]**\n**(b)** Explain how the student can determine the acceleration due to gravity $g$ from a graph of $T^2$ against $L$, and identify **one** systematic error that would shift the y-intercept. **[4 marks]**`,
        },
        {
          code: 'Paper 2',
          title: '서술형 · 심화 문제 풀이 (Extended Response)',
          duration: isHL ? '2시간 30분' : '1시간 30분',
          durationMin: isHL ? 150 : 90,
          weight: '44%',
          format: '단답형 및 다단계 유도·계산·개념 논술형 (계산기 허용)',
          sampleQuestion: `### ${subject?.name || 'Science'} Paper 2 서술형 연습\n\n**(a)** **Define** *specific heat capacity* and state its SI unit. **[2 marks]**\n**(b)** A $0.25\\,\\text{kg}$ metal block at $95^\\circ\\text{C}$ is placed into $0.40\\,\\text{kg}$ of water at $20^\\circ\\text{C}$ ($c_{\\text{water}} = 4200\\,\\text{J kg}^{-1}\\text{K}^{-1}$). The final equilibrium temperature is $26^\\circ\\text{C}$. **Calculate** the specific heat capacity of the metal. **[3 marks]**\n**(c)** **Explain** how heat loss to the surroundings affects the calculated value of $c_{\\text{metal}}$. **[2 marks]**`,
        },
      ];
      return { level: isHL ? 'HL' : 'SL', totalEAWeight: '80% (IA 20%)', papers };
    }

    if (domain === 'math') {
      const papers = [
        {
          code: 'Paper 1',
          title: 'No-GDC 손풀이 (계산기 금지)',
          duration: isHL ? '2시간' : '1시간 30분',
          durationMin: isHL ? 120 : 90,
          weight: isHL ? '30%' : '40%',
          format: '대수·미적분·증명 손풀이 (Show that, Hence 계단식 문항 집중)',
          sampleQuestion: `### IB Mathematics Paper 1 (No-GDC) 연습\n\nConsider the differential equation $\\frac{dy}{dx} + 2y = 4e^{-2x}$ with initial condition $y(0) = 3$.\n\n**(a)** **Show that** the integrating factor is $I(x) = e^{2x}$. **[2 marks]**\n**(b)** **Hence**, find the particular solution $y = f(x)$. **[5 marks]**`,
        },
        {
          code: 'Paper 2',
          title: 'GDC 계산기 활용 실전 문제',
          duration: isHL ? '2시간' : '1시간 30분',
          durationMin: isHL ? 120 : 90,
          weight: isHL ? '30%' : '40%',
          format: '확률분포, 수치적분, 교점 탐색, 모델링 해석 (유효숫자 3자리 필수)',
          sampleQuestion: `### IB Mathematics Paper 2 (GDC) 연습\n\nThe heights of students in a school are normally distributed with mean $\\mu = 170\\,\\text{cm}$ and standard deviation $\\sigma = 6.5\\,\\text{cm}$.\n\n**(a)** **Find** the probability that a randomly chosen student is taller than $180\\,\\text{cm}$ (give your answer to 3 s.f.). **[2 marks]**\n**(b)** Given that $15\\%$ of students are shorter than $h\\,\\text{cm}$, **find** the value of $h$. **[3 marks]**`,
        },
      ];
      if (isHL) {
        papers.push({
          code: 'Paper 3',
          title: 'HL 전용 심화 탐구 문제 (Problem Solving)',
          duration: '1시간 15분',
          durationMin: 75,
          weight: '20%',
          format: '2개의 장문 확장형 문제 — 새로운 수학 패턴 추론 및 일반화 증명',
          sampleQuestion: `### IB Mathematics HL Paper 3 탐구 연습\n\nLet $I_n = \\int_0^1 x^n e^x\\,dx$ for $n \\in \\mathbb{Z}^+$.\n\n**(a)** **Find** the exact value of $I_0$ and $I_1$. **[3 marks]**\n**(b)** Using integration by parts, **show that** $I_n = e - nI_{n-1}$ for $n \\ge 1$. **[4 marks]**\n**(c)** **Hence**, evaluate $I_3$ in exact form in terms of $e$. **[3 marks]**`,
        });
      }
      return { level: isHL ? 'HL' : 'SL', totalEAWeight: '80% (IA 20%)', papers };
    }

    if (domain === 'history') {
      const papers = [
        {
          code: 'Paper 1',
          title: 'OPVL 사료 분석 (Source-based)',
          duration: '1시간',
          durationMin: 60,
          weight: isHL ? '20%' : '30%',
          format: '4개 사료 기반 4문항 (이해 5점 · OPCVL 4점 · 비교/대조 6점 · 미니 에세이 9점)',
          sampleQuestion: `### IB History Paper 1 (OPVL) 연습\n\n**Source A** *(Excerpt from a 1938 British Foreign Office memorandum by Neville Chamberlain)*:\n> "Our military readiness is insufficient for a European war over Czechoslovakia; securing time through diplomatic concession remains our only viable course."\n\n**(a)** With reference to its **Origin, Purpose, and Content**, assess the **Value and Limitations** of Source A for a historian studying British appeasement policy in 1938. **[4 marks]**`,
        },
        {
          code: 'Paper 2',
          title: '세계사 비교 논술 에세이 (2편)',
          duration: '1시간 30분',
          durationMin: 90,
          weight: isHL ? '25%' : '45%',
          format: '서로 다른 2개 지역(Two different regions) 비교 논술 에세이 2편 작성',
          sampleQuestion: `### IB History Paper 2 에세이 연습\n\n**"Economic factors were the most significant cause of the rise of authoritarian states."** **Discuss** with reference to **two** authoritarian states, each chosen from a **different region**. **[15 marks]**\n\n*(답안에는 명확한 Thesis Statement, 두 지역 사례 비교, 사학자 관점(Historiography)을 포함하세요.)*`,
        },
      ];
      if (isHL) {
        papers.push({
          code: 'Paper 3',
          title: 'HL 지역사 심층 에세이 (3편)',
          duration: '2시간 30분',
          durationMin: 150,
          weight: '35%',
          format: '선택 지역(Europe/Asia/Americas 등) 심층 사학 논술 3편',
          sampleQuestion: `### IB History HL Paper 3 심층 에세이 연습\n\n**Evaluate** the impact of the Treaty of Versailles on the political and economic stability of the Weimar Republic between 1919 and 1929. **[15 marks]**`,
        });
      }
      return { level: isHL ? 'HL' : 'SL', totalEAWeight: isHL ? '80% (IA 20%)' : '75% (IA 25%)', papers };
    }

    if (domain === 'economics') {
      const papers = [
        {
          code: 'Paper 1',
          title: '경제학 논술 에세이 (Extended Response)',
          duration: '1시간 15분',
          durationMin: 75,
          weight: isHL ? '20%' : '30%',
          format: 'Part (a) 10점 이론·다이어그램 설명 + Part (b) 15점 실제 사례(Real-World Example) 기반 평가',
          sampleQuestion: `### IB Economics Paper 1 연습\n\n**(a)** **Explain** how an indirect tax can be used to correct a negative externality of consumption. **[10 marks]**\n**(b)** Using real-world examples, **evaluate** the effectiveness of carbon taxes compared to subsidies for renewable energy in reducing market failure. **[15 marks]**`,
        },
        {
          code: 'Paper 2',
          title: '데이터 응답 (Data Response)',
          duration: '1시간 45분',
          durationMin: 105,
          weight: isHL ? '30%' : '40%',
          format: '실제 국가 경제 기사·통계 표 분석 + 정량 계산 + 15점 정책 평가',
          sampleQuestion: `### IB Economics Paper 2 연습\n\nCountry X experiences an increase in inflation from $2.1\\%$ to $6.4\\%$ while real GDP growth slows to $0.8\\%$.\n\n**(a)** **Define** *stagflation*. **[2 marks]**\n**(b)** Using an AD/AS diagram, **explain** how rising imported energy prices can lead to cost-push inflation. **[4 marks]**\n**(c)** **Discuss** the trade-offs faced by Country X's central bank if it raises interest rates. **[8 marks]**`,
        },
      ];
      if (isHL) {
        papers.push({
          code: 'Paper 3',
          title: 'HL 전용 정책 · 정량 분석 (Policy Paper)',
          duration: '1시간 45분',
          durationMin: 105,
          weight: '30%',
          format: '탄력성·승수·비교우위·관세 후생손실 계산 + 10점 종합 정책 권고(Policy Recommendation)',
          sampleQuestion: `### IB Economics HL Paper 3 정량·정책 연습\n\nA market has demand $Q_d = 200 - 4P$ and supply $Q_s = 20 + 2P$.\n\n**(a)** **Calculate** the equilibrium price and quantity. **[2 marks]**\n**(b)** If the government imposes a price ceiling of $P = 20$, **calculate** the resulting shortage and deadweight loss. **[4 marks]**`,
        });
      }
      return { level: isHL ? 'HL' : 'SL', totalEAWeight: '80% (IA 20%)', papers };
    }

    // Language or EE fallback
    const papers = [
      {
        code: 'Paper 1',
        title: '비문학 텍스트 정밀 분석 (Guided Textual Analysis)',
        duration: isHL ? '2시간 15분 (2편)' : '1시간 15분 (1편)',
        durationMin: isHL ? 135 : 75,
        weight: '35%',
        format: '미공개 비문학 지문(광고, 사설, 인포그래픽 등)의 독자·목적·언어적 기법 분석',
        sampleQuestion: `### IB Language Paper 1 비문학 지문 분석 연습\n\n**Guiding Question:** *How do the writer's structural and lexical choices persuade the target audience to rethink urban sustainability?*\n\n> **Extract (Editorial Headline & Lead):** "Concrete is not a synonym for progress. Every tree felled for a wider lane steals twenty years of shade from our children—and calls it convenience."\n\nAnalyze **two** rhetorical or stylistic devices in the extract above and explain their effect on the reader. **[10 marks]**`,
      },
      {
        code: 'Paper 2',
        title: '문학 작품 비교 에세이 (Comparative Essay)',
        duration: '1시간 45분',
        durationMin: 105,
        weight: isHL ? '25%' : '35%',
        format: '수업에서 배운 문학 작품 2편을 비교·대조하여 주제 및 작가 기법 논증',
        sampleQuestion: `### IB Language Paper 2 비교 에세이 연습\n\n**Prompt:** *In what ways and for what reasons do two works you have studied portray individuals struggling against societal expectations?* **[30 marks]**\n\n*(서론 Thesis + 두 작품의 공통점·차이점 비교 문단 개요 및 핵심 인용 분석을 작성해 보세요.)*`,
      },
    ];
    if (isHL) {
      papers.push({
        code: 'HL Essay',
        title: 'HL 전용 학술 에세이 (1,200~1,500단어)',
        duration: '사전 제출 (Coursework)',
        durationMin: 60,
        weight: '20%',
        format: '문학/비문학 1개 작품에 대한 독자적 탐구 라인(Line of Inquiry) 학술 에세이',
        sampleQuestion: `### IB Language HL Essay 탐구 연습\n\n선택한 작품(또는 Body of Work)에 대해 명확한 **Line of Inquiry**를 작성하고, 작가의 기법(Authorial Choices)이 해당 주제를 어떻게 구축하는지 핵심 논지 2가지를 서술하세요. **[20 marks]**`,
      });
    }
    return { level: isHL ? 'HL' : 'SL', totalEAWeight: isHL ? '80% (IO 20%)' : '70% (IO 30%)', papers };
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function stopEATimer() {
    eaTimerRunning = false;
    if (eaTimerInterval) {
      clearInterval(eaTimerInterval);
      eaTimerInterval = null;
    }
  }

  function updateEATimerUI() {
    const readout = document.getElementById('ea-timer-readout');
    const toggleBtn = document.getElementById('btn-ea-timer-toggle');
    if (readout) readout.textContent = formatMMSS(eaTimerSec);
    if (toggleBtn) toggleBtn.textContent = eaTimerRunning ? '⏸ 일시정지' : '▶ 시작';
  }

  function isGeneralTrack() {
    return Storage.getCurriculumTrack() === 'general';
  }

  function renderHeaderControls(subject) {
    const hooks = getHooks();
    const gen = isGeneralTrack();
    const subjects = hooks.getSubjects ? hooks.getSubjects() : [];
    const selectEl = document.getElementById('iaea-subject-select');
    const dotEl = document.getElementById('iaea-subject-dot');
    const groupPill = document.getElementById('iaea-subject-group-pill');
    const spaceBadge = document.querySelector('.iaea-space-badge');
    const tabIaBtn = document.getElementById('btn-iaea-tab-ia');
    const tabEaBtn = document.getElementById('btn-iaea-tab-ea');
    const tabStrategyBtn = document.getElementById('btn-iaea-tab-strategy');

    if (spaceBadge) {
      spaceBadge.textContent = gen ? '🏫 내신·수능 대비실' : '🎯 IA · EA 대비실';
    }
    if (tabIaBtn) {
      tabIaBtn.textContent = gen ? '① 탐구 보고서 · 세특 설계실' : '① IA 프로젝트 작업실';
    }
    if (tabEaBtn) {
      tabEaBtn.textContent = gen ? '② 내신·수능 변형 문제실' : '② EA 실전 시험실 (Paper 트레이너)';
    }
    if (tabStrategyBtn) {
      tabStrategyBtn.classList.toggle('hidden', !gen);
    }

    if (selectEl) {
      selectEl.innerHTML = subjects
        .map((s) => `<option value="${escapeHtml(s.id)}" ${subject && s.id === subject.id ? 'selected' : ''}>${escapeHtml(hooks.formatSubject ? hooks.formatSubject(s) : s.name)}</option>`)
        .join('');
    }
    if (dotEl && subject && hooks.getSubjectBgHex) {
      dotEl.style.backgroundColor = hooks.getSubjectBgHex(subject);
    }
    if (groupPill && subject) {
      if (gen) {
        groupPill.textContent = `2022 개정 일반과정 · ${subject.level || '교과'}`;
      } else {
        const spec = getIASpec(subject);
        groupPill.textContent = `${spec.groupLabel} · ${subject.level || 'HL'}`;
      }
    }

    document.querySelectorAll('[data-iaea-tab]').forEach((btn) => {
      const isAct = btn.dataset.iaeaTab === activeSubTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
  }

  function renderIATab(subject) {
    const body = document.getElementById('iaea-body');
    if (!body) return;
    const spec = getIASpec(subject);
    const saved = Storage.getIAData(subject.id) || {};
    const draftTitle = saved.title || '';
    const draftContent = saved.content || '';
    const checkedMap = saved.checklist || {};
    const feedback = saved.feedback || '';

    const words = countWords(draftContent);
    const pct = Math.min(100, Math.round((words / spec.maxWords) * 100));
    let statusClass = 'low';
    let statusText = '분량 부족';
    let barColor = '#3b82f6';
    if (words > spec.maxWords) {
      statusClass = 'over';
      statusText = '초과 경고';
      barColor = '#ef4444';
    } else if (words >= spec.minWords) {
      statusClass = 'ok';
      statusText = '적정 분량';
      barColor = '#10b981';
    }

    const checkedCount = spec.checklist.filter((_, idx) => !!checkedMap[idx]).length;

    const checklistHtml = spec.checklist
      .map((item, idx) => {
        const isChecked = !!checkedMap[idx];
        return `
          <label class="ia-check-item ${isChecked ? 'checked' : ''}">
            <input type="checkbox" data-ia-check="${idx}" ${isChecked ? 'checked' : ''} />
            <span>${escapeHtml(item)}</span>
          </label>
        `;
      })
      .join('');

    const rubricHtml = spec.criteria
      .map(
        (c) => `
        <div class="ia-rubric-row">
          <div class="ia-rubric-top">
            <span>Criterion ${escapeHtml(c.code)} · ${escapeHtml(c.name)}</span>
            <span class="badge accent">${c.max}점</span>
          </div>
          <div class="ia-rubric-desc">${escapeHtml(c.desc)}</div>
        </div>
      `
      )
      .join('');

    body.innerHTML = `
      <div class="iaea-card">
        <div class="ia-gauge-top">
          <div>
            <h3 class="iaea-card-title">${escapeHtml(spec.name)} — 공식 분량 체크 바</h3>
            <span style="font-size: 12px; color: var(--text-muted);">공식 규격: ${escapeHtml(spec.limitLabel)} · 총점 ${spec.totalMarks}점 만점</span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span id="ia-status-pill" class="ia-status-pill ${statusClass}">${statusText}</span>
            <span id="ia-word-numbers" class="ia-gauge-numbers">${words.toLocaleString()} / ${spec.maxWords.toLocaleString()} words (${pct}%)</span>
          </div>
        </div>
        <div class="storage-progress-track">
          <div id="ia-progress-fill" class="quota-bar-fill" style="width: ${pct}%; background: ${barColor};"></div>
        </div>
      </div>

      <div class="ia-studio-grid">
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">과목별 필수 체크리스트</h3>
              <span id="ia-check-progress" class="badge accent">${checkedCount} / ${spec.checklist.length} 완료</span>
            </div>
            <div id="ia-checklist-box" class="ia-checklist">${checklistHtml}</div>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">공식 Criterion 루브릭 배점표</h3>
              <span class="badge">총 ${spec.totalMarks}점</span>
            </div>
            <div class="ia-rubric-list">${rubricHtml}</div>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px;">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">IA 전용 초안 에디터 (일반 노트와 독립 저장)</h3>
              <span id="ia-save-status" class="save-indicator">자동 저장됨</span>
            </div>
            <input id="ia-draft-title" class="form-input" type="text" placeholder="IA 연구 질문(RQ) 또는 프로젝트 제목을 입력하세요..." value="${escapeHtml(draftTitle)}" />
            <textarea id="ia-draft-content" class="ia-draft-textarea" placeholder="여기에 IA 초안(서론, 방법론, 데이터 분석, 결론/평가 등)을 작성하세요. 단어 수와 상태 게이지가 실시간으로 계산됩니다.">${escapeHtml(draftContent)}</textarea>
            <div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap;">
              <button id="btn-ia-grade-ai" class="btn btn-primary" type="button" ${iaGradingBusy ? 'disabled' : ''}>
                ${iaGradingBusy ? 'AI Criterion 채점 중...' : '✨ AI Criterion 정밀 채점'}
              </button>
            </div>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">AI Criterion 채점 및 감점 요인 분석</h3>
              <span class="badge">${spec.totalMarks}점 기준</span>
            </div>
            <div id="ia-feedback-result" class="ia-feedback-box markdown-body">
              ${
                feedback
                  ? Markdown.render(feedback)
                  : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">IA 초안을 작성한 뒤 <strong>[✨ AI Criterion 정밀 채점]</strong> 버튼을 누르면 공식 Criterion별 예상 점수와 구체적 감점 요인·보완 전략을 분석해 드립니다.</p>'
              }
            </div>
          </div>
        </div>
      </div>
    `;

    bindIAEvents(subject, spec);
  }

  function bindIAEvents(subject, spec) {
    const titleEl = document.getElementById('ia-draft-title');
    const contentEl = document.getElementById('ia-draft-content');
    const saveEl = document.getElementById('ia-save-status');

    const updateGauge = () => {
      const words = countWords(contentEl ? contentEl.value : '');
      const pct = Math.min(100, Math.round((words / spec.maxWords) * 100));
      const pill = document.getElementById('ia-status-pill');
      const nums = document.getElementById('ia-word-numbers');
      const fill = document.getElementById('ia-progress-fill');

      let cls = 'low';
      let label = '분량 부족';
      let color = '#3b82f6';
      if (words > spec.maxWords) {
        cls = 'over';
        label = '초과 경고';
        color = '#ef4444';
      } else if (words >= spec.minWords) {
        cls = 'ok';
        label = '적정 분량';
        color = '#10b981';
      }
      if (pill) {
        pill.className = `ia-status-pill ${cls}`;
        pill.textContent = label;
      }
      if (nums) nums.textContent = `${words.toLocaleString()} / ${spec.maxWords.toLocaleString()} words (${pct}%)`;
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.style.background = color;
      }
    };

    const scheduleSave = () => {
      if (saveEl) saveEl.textContent = '저장 중...';
      if (draftSaveTimer) clearTimeout(draftSaveTimer);
      draftSaveTimer = setTimeout(() => {
        Storage.saveIAData(subject.id, {
          title: titleEl ? titleEl.value : '',
          content: contentEl ? contentEl.value : '',
        });
        if (saveEl) saveEl.textContent = '자동 저장됨';
      }, 300);
    };

    if (titleEl) titleEl.addEventListener('input', scheduleSave);
    if (contentEl) {
      contentEl.addEventListener('input', () => {
        updateGauge();
        scheduleSave();
      });
    }

    const checklistBox = document.getElementById('ia-checklist-box');
    if (checklistBox) {
      checklistBox.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-ia-check]');
        if (!cb) return;
        const idx = cb.dataset.iaCheck;
        const saved = Storage.getIAData(subject.id) || {};
        const map = { ...(saved.checklist || {}) };
        map[idx] = cb.checked;
        Storage.saveIAData(subject.id, { checklist: map });
        cb.closest('.ia-check-item')?.classList.toggle('checked', cb.checked);
        const done = spec.checklist.filter((_, i) => !!map[i]).length;
        const badge = document.getElementById('ia-check-progress');
        if (badge) badge.textContent = `${done} / ${spec.checklist.length} 완료`;
      });
    }

    const gradeBtn = document.getElementById('btn-ia-grade-ai');
    if (gradeBtn) {
      gradeBtn.addEventListener('click', async () => {
        const hooks = getHooks();
        const apiKey = Storage.getApiKey();
        if (!apiKey) {
          hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
          hooks.openSettingsApi?.();
          return;
        }
        const draft = (contentEl ? contentEl.value : '').trim();
        if (draft.length < 30) {
          hooks.showToast?.('채점할 IA 초안을 최소 30자 이상 입력해 주세요.', 'error');
          return;
        }

        const saved = Storage.getIAData(subject.id) || {};
        const map = saved.checklist || {};
        const checklistSummary = spec.checklist
          .map((item, i) => `${map[i] ? '[완료]' : '[미완료]'} ${item}`)
          .join(' | ');

        iaGradingBusy = true;
        gradeBtn.disabled = true;
        gradeBtn.textContent = 'AI Criterion 채점 중...';

        try {
          const result = await Gemini.gradeIADraft({
            apiKey,
            model: Storage.getModel(),
            subject,
            iaSpec: spec,
            draftTitle: titleEl ? titleEl.value.trim() : '',
            draftContent: draft,
            checklistSummary,
          });
          Storage.saveIAData(subject.id, { feedback: result });
          const box = document.getElementById('ia-feedback-result');
          if (box) box.innerHTML = Markdown.render(result);
          hooks.showToast?.('AI Criterion 정밀 채점이 완료되었습니다.', 'success');
        } catch (err) {
          hooks.showToast?.(err.message || 'IA 채점 중 오류가 발생했습니다.', 'error');
        } finally {
          iaGradingBusy = false;
          gradeBtn.disabled = false;
          gradeBtn.textContent = '✨ AI Criterion 정밀 채점';
        }
      });
    }
  }

  function renderEATab(subject) {
    const body = document.getElementById('iaea-body');
    if (!body) return;
    const eaSpec = getEASpec(subject);
    if (!selectedPaperCode || !eaSpec.papers.some((p) => p.code === selectedPaperCode)) {
      selectedPaperCode = eaSpec.papers[0].code;
    }
    const activePaper = eaSpec.papers.find((p) => p.code === selectedPaperCode) || eaSpec.papers[0];

    const saved = Storage.getEAData(subject.id) || {};
    const paperStore = (saved.papers && saved.papers[activePaper.code]) || {};
    const questionText = paperStore.question || activePaper.sampleQuestion;
    const userAnswer = paperStore.answer || '';
    const feedback = paperStore.feedback || '';
    const topicFocus = paperStore.topicFocus || '';

    if (!eaTimerRunning && eaTimerSec === 0) {
      eaTimerSec = (activePaper.durationMin || 60) * 60;
    }

    const paperCardsHtml = eaSpec.papers
      .map((p) => {
        const isAct = p.code === activePaper.code;
        return `
          <button type="button" class="ea-paper-card ${isAct ? 'active' : ''}" data-ea-paper="${escapeHtml(p.code)}">
            <div class="ea-paper-top">
              <span class="ea-paper-code">${escapeHtml(p.code)}</span>
              <span class="ea-paper-meta">${escapeHtml(p.duration)} · 비중 ${escapeHtml(p.weight)}</span>
            </div>
            <div class="ea-paper-title">${escapeHtml(p.title)}</div>
            <div class="ea-paper-format">${escapeHtml(p.format)}</div>
          </button>
        `;
      })
      .join('');

    body.innerHTML = `
      <div class="iaea-card">
        <div class="iaea-card-header">
          <h3 class="iaea-card-title">${escapeHtml(subject.name)} (${eaSpec.level}) 공식 EA 시험 구조 — 훈련할 Paper를 선택하세요</h3>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span class="badge">공식 IB 출제 범위 독립 출제 · 노트 미참조</span>
            <span class="badge accent">EA 합계 비중: ${escapeHtml(eaSpec.totalEAWeight)}</span>
          </div>
        </div>
        <div class="ea-papers-grid">${paperCardsHtml}</div>
      </div>

      <div class="iaea-card">
        <div class="ea-trainer-toolbar">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 240px;">
            <span class="badge accent">${escapeHtml(activePaper.code)}</span>
            <strong style="font-size: 14px;">${escapeHtml(activePaper.title)}</strong>
            <div class="ai-difficulty-pills ea-difficulty-pills" role="group" aria-label="EA 문제 난이도">
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'basic' ? 'active' : ''}" data-difficulty="basic">기본</button>
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'standard' ? 'active' : ''}" data-difficulty="standard">표준</button>
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'advanced' ? 'active' : ''}" data-difficulty="advanced">심화</button>
            </div>
            <input id="ea-topic-focus" class="form-input" type="text" placeholder="집중 단원/주제 (선택, 예: Topic 5 Calculus)" value="${escapeHtml(topicFocus)}" style="max-width: 220px; padding: 6px 10px; font-size: 12.5px;" />
            <button id="btn-ea-generate" class="btn btn-secondary btn-sm" type="button" ${eaGenerateBusy ? 'disabled' : ''}>
              ${eaGenerateBusy ? '문제 출제 중...' : '📝 AI 새 연습 문제 출제'}
            </button>
          </div>

          <div class="ea-timer-group" aria-label="실전 시험 타이머">
            <span style="font-size: 12px; color: var(--text-muted);">⏱ 시험 타이머</span>
            <span id="ea-timer-readout" class="ea-timer-readout">${formatMMSS(eaTimerSec)}</span>
            <button id="btn-ea-timer-toggle" class="btn btn-primary btn-sm" type="button">${eaTimerRunning ? '⏸ 일시정지' : '▶ 시작'}</button>
            <button id="btn-ea-timer-reset" class="btn btn-ghost btn-sm" type="button" title="타이머 초기화">↺</button>
          </div>
        </div>

        <div class="ea-desk-grid">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <div style="font-size: 12.5px; font-weight: 700; color: var(--text-secondary);">실전 연습 문제지 (${escapeHtml(activePaper.code)})</div>
            <div id="ea-question-sheet" class="ea-question-sheet markdown-body">${Markdown.render(questionText)}</div>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px;">
            <div style="font-size: 12.5px; font-weight: 700; color: var(--text-secondary);">내 답안 작성지 (Markscheme 제출용)</div>
            <textarea id="ea-answer-input" class="ia-draft-textarea" style="min-height: 220px;" placeholder="문항 번호 (a), (b)에 맞춰 영문 핵심 용어와 풀이 과정을 작성해 보세요...">${escapeHtml(userAnswer)}</textarea>
            <div style="display: flex; justify-content: flex-end;">
              <button id="btn-ea-grade" class="btn btn-primary" type="button" ${eaGradeBusy ? 'disabled' : ''}>
                ${eaGradeBusy ? 'Markscheme 채점 중...' : '✅ IB Markscheme 채점 받기'}
              </button>
            </div>
          </div>
        </div>

        <div style="margin-top: 6px;">
          <div style="font-size: 13px; font-weight: 800; margin-bottom: 8px;">IB 공식 Markscheme 스타일 채점 피드백</div>
          <div id="ea-feedback-result" class="ia-feedback-box markdown-body">
            ${
              feedback
                ? Markdown.render(feedback)
                : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">오른쪽 답안지에 풀이를 작성하고 <strong>[✅ IB Markscheme 채점 받기]</strong>를 누르면 M1/A1 또는 Band 기준 채점 결과와 모범 답안을 제공합니다.</p>'
            }
          </div>
        </div>
      </div>
    `;

    bindEAEvents(subject, activePaper, questionText);
  }

  function savePaperState(subjectId, paperCode, patch) {
    const saved = Storage.getEAData(subjectId) || {};
    const papers = { ...(saved.papers || {}) };
    papers[paperCode] = { ...(papers[paperCode] || {}), ...patch };
    Storage.saveEAData(subjectId, { papers });
  }

  function bindEAEvents(subject, activePaper, currentQuestionText) {
    document.querySelectorAll('[data-ea-paper]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopEATimer();
        selectedPaperCode = btn.dataset.eaPaper;
        const eaSpec = getEASpec(subject);
        const target = eaSpec.papers.find((p) => p.code === selectedPaperCode);
        eaTimerSec = (target?.durationMin || 60) * 60;
        renderEATab(subject);
      });
    });

    const toggleBtn = document.getElementById('btn-ea-timer-toggle');
    const resetBtn = document.getElementById('btn-ea-timer-reset');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (eaTimerRunning) {
          stopEATimer();
          updateEATimerUI();
        } else {
          eaTimerRunning = true;
          updateEATimerUI();
          eaTimerInterval = setInterval(() => {
            if (eaTimerSec > 0) {
              eaTimerSec -= 1;
              updateEATimerUI();
            } else {
              stopEATimer();
              updateEATimerUI();
              getHooks().showToast?.(`${activePaper.code} 시험 타이머가 종료되었습니다! 답안을 제출해 채점 받아보세요.`);
            }
          }, 1000);
        }
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        stopEATimer();
        eaTimerSec = (activePaper.durationMin || 60) * 60;
        updateEATimerUI();
      });
    }

    const topicInput = document.getElementById('ea-topic-focus');
    const answerInput = document.getElementById('ea-answer-input');
    if (answerInput) {
      answerInput.addEventListener('input', () => {
        savePaperState(subject.id, activePaper.code, { answer: answerInput.value });
      });
    }

    const genBtn = document.getElementById('btn-ea-generate');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        const hooks = getHooks();
        const apiKey = Storage.getApiKey();
        if (!apiKey) {
          hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
          hooks.openSettingsApi?.();
          return;
        }
        const focus = topicInput ? topicInput.value.trim() : '';
        eaGenerateBusy = true;
        genBtn.disabled = true;
        genBtn.textContent = '문제 출제 중...';
        try {
          const q = await Gemini.generateEAPractice({
            apiKey,
            model: Storage.getModel(),
            subject,
            paperSpec: activePaper,
            topicFocus: focus,
          });
          savePaperState(subject.id, activePaper.code, { question: q, topicFocus: focus, feedback: '' });
          renderEATab(subject);
          hooks.showToast?.(`${activePaper.code} 새 실전 연습 문제가 출제되었습니다!`, 'success');
        } catch (err) {
          hooks.showToast?.(err.message || '문제 출제 중 오류가 발생했습니다.', 'error');
        } finally {
          eaGenerateBusy = false;
        }
      });
    }

    const gradeBtn = document.getElementById('btn-ea-grade');
    if (gradeBtn) {
      gradeBtn.addEventListener('click', async () => {
        const hooks = getHooks();
        const apiKey = Storage.getApiKey();
        if (!apiKey) {
          hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
          hooks.openSettingsApi?.();
          return;
        }
        const ans = (answerInput ? answerInput.value : '').trim();
        if (ans.length < 5) {
          hooks.showToast?.('채점할 답안을 먼저 작성해 주세요.', 'error');
          return;
        }
        eaGradeBusy = true;
        gradeBtn.disabled = true;
        gradeBtn.textContent = 'Markscheme 채점 중...';
        try {
          const fb = await Gemini.gradeEAAnswer({
            apiKey,
            model: Storage.getModel(),
            subject,
            paperSpec: activePaper,
            questionText: currentQuestionText,
            userAnswer: ans,
          });
          savePaperState(subject.id, activePaper.code, { answer: ans, feedback: fb });
          const fbBox = document.getElementById('ea-feedback-result');
          if (fbBox) fbBox.innerHTML = Markdown.render(fb);
          hooks.showToast?.('IB Markscheme 채점이 완료되었습니다.', 'success');
        } catch (err) {
          hooks.showToast?.(err.message || 'Markscheme 채점 중 오류가 발생했습니다.', 'error');
        } finally {
          eaGradeBusy = false;
          gradeBtn.disabled = false;
          gradeBtn.textContent = '✅ IB Markscheme 채점 받기';
        }
      });
    }
  }

  const SETEUK_CHECKLIST = [
    '수업에서 배운 2022 개정 교과 핵심 개념을 정확하게 정의하고 출발점으로 삼음',
    '단순 정보 요약이 아닌 구체적 탐구 동기(왜 이 질문을 던졌는가)가 드러남',
    '논문·통계·실험 데이터 등 공신력 있는 출처와 정량/정성 근거를 제시함',
    '희망 진로/전공과 자연스럽게 연결되는 심화 확장 논점을 포함함',
    '결론에서 탐구 한계와 후속 탐구 계획을 자기주도적으로 성찰함',
  ];

  function getCsatExamSpecs(subject) {
    const sName = subject?.name || '공통과목';
    return [
      {
        code: '내신 5지선다',
        title: '내신 5지선다 킬러 변형',
        duration: '50분',
        durationMin: 50,
        weight: '객관식 60~70%',
        format: '학교 기출 변형 5지선다 · ①~⑤ 모든 선지 정오답 함정 분석',
        sampleQuestion: `### ${sName} 내신 5지선다 실전 변형 연습\n\n다음 중 **${sName}** 핵심 개념 적용에 대한 설명으로 **옳지 않은** 것은? **[4점]**\n\n- ① 교과서 기본 정의와 조건의 적용 범위를 먼저 확인해야 한다.\n- ② 주어진 자료(표·그래프)의 축 단위와 변인 관계를 반드시 점검한다.\n- ③ 극단적 예외 조건이나 경계값은 결론에 영향을 주지 않으므로 생략해도 된다.\n- ④ 선지 간 대조를 통해 핵심 조건 누락 여부를 검증할 수 있다.\n- ⑤ 풀이 후 오답 원인을 개념 부족·자료 해석·조건 누락·계산 실수로 분류한다.`,
      },
      {
        code: '내신 서답형',
        title: '내신 서답형 · 서술형 대비',
        duration: '50분',
        durationMin: 50,
        weight: '서답형 30~40%',
        format: '조건부 서술형 · 단계별 부분점수 채점 기준 완벽 대응',
        sampleQuestion: `### ${sName} 내신 서답형(서술형) 연습\n\n**[조건]** 교과 핵심 용어를 반드시 2개 이상 포함하고, 논리적 근거와 결론을 3문장 이내로 서술하시오. **[6점]**\n\n**문항:** ${sName} 수업에서 학습한 핵심 원리가 실제 현상이나 자료 해석에 적용되는 과정을 단계별로 설명하시오.`,
      },
      {
        code: '수능·학평',
        title: '수능 · 전국연합학력평가 스타일',
        duration: '70분',
        durationMin: 70,
        weight: '모의고사 100%',
        format: '평가원·교육청 고난도 자료 해석 및 복합 개념 추론 문항',
        sampleQuestion: `### ${sName} 수능·학평 기출 스타일 연습\n\n다음 제시된 조건과 자료를 바탕으로 <보기>에서 옳은 것만을 있는 대로 고르시오. **[3점]**\n\n> **<보기>**\n> ㄱ. 핵심 개념의 성립 조건을 만족할 때 일관된 경향성이 나타난다.\n> ㄴ. 단편적 암기보다 자료 간 상관관계와 인과관계를 구분해 해석해야 한다.\n> ㄷ. 조건을 변경해도 결과값은 항상 일정하게 유지된다.\n\n- ① ㄱ  ② ㄴ  ③ ㄱ, ㄴ  ④ ㄴ, ㄷ  ⑤ ㄱ, ㄴ, ㄷ`,
      },
    ];
  }

  function renderSeteukTab(subject) {
    const body = document.getElementById('iaea-body');
    if (!body) return;
    const saved = Storage.getSeteukData(subject.id) || {};
    const career = saved.career || '';
    const concept = saved.concept || '';
    const draft = saved.draft || '';
    const checkedMap = saved.checklist || {};
    const feedback = saved.feedback || '';

    const chars = draft.length;
    const minChars = 1500;
    const maxChars = 2500;
    const pct = Math.min(100, Math.round((chars / maxChars) * 100));
    let cls = 'low';
    let statusText = '분량 부족';
    let barColor = '#3b82f6';
    if (chars > maxChars) {
      cls = 'over';
      statusText = '초과 권장 주의';
      barColor = '#ef4444';
    } else if (chars >= minChars) {
      cls = 'ok';
      statusText = '적정 분량';
      barColor = '#10b981';
    }

    const doneCount = SETEUK_CHECKLIST.filter((_, i) => !!checkedMap[i]).length;

    body.innerHTML = `
      <div class="iaea-card">
        <div class="ia-gauge-top">
          <div>
            <h3 class="iaea-card-title">${escapeHtml(subject.name)} 탐구 보고서 · 세특(학생부) 분량 체크 바</h3>
            <span style="font-size: 12px; color: var(--text-muted);">권장 보고서 초안 분량: 1,500 ~ 2,500자 (공백 포함 · 세특 최종 요약 500자)</span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span id="seteuk-status-pill" class="ia-status-pill ${cls}">${statusText}</span>
            <span id="seteuk-char-numbers" class="ia-gauge-numbers">${chars.toLocaleString()} / ${maxChars.toLocaleString()}자 (${pct}%)</span>
          </div>
        </div>
        <div class="storage-progress-track">
          <div id="seteuk-progress-fill" class="quota-bar-fill" style="width: ${pct}%; background: ${barColor};"></div>
        </div>
      </div>

      <div class="ia-studio-grid">
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">진로 · 교과 개념 연결 설계</h3>
              <span class="badge accent">학생부종합전형</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="seteuk-career-input">희망 진로 / 전공</label>
              <input id="seteuk-career-input" class="form-input" type="text" placeholder="예: 의예과, 컴퓨터공학, 경영학과, 신소재공학" value="${escapeHtml(career)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="seteuk-concept-input">연계할 교과 핵심 개념 / 단원</label>
              <input id="seteuk-concept-input" class="form-input" type="text" placeholder="예: 미분과 최적화, 확률분포, 화학 평형, 헌법 기본권" value="${escapeHtml(concept)}" />
            </div>
            <button id="btn-seteuk-generate" class="btn btn-primary" type="button" ${iaGradingBusy ? 'disabled' : ''}>
              ${iaGradingBusy ? 'AI 세특 설계 생성 중...' : '✨ AI 주제 · 목차 · 탐구 동기 생성'}
            </button>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">학생부 세특 필수 체크리스트</h3>
              <span id="seteuk-check-progress" class="badge accent">${doneCount} / ${SETEUK_CHECKLIST.length} 완료</span>
            </div>
            <div id="seteuk-checklist-box" class="ia-checklist">
              ${SETEUK_CHECKLIST.map(
                (item, i) => `
                  <label class="ia-check-item ${checkedMap[i] ? 'checked' : ''}">
                    <input type="checkbox" data-seteuk-check="${i}" ${checkedMap[i] ? 'checked' : ''} />
                    <span>${escapeHtml(item)}</span>
                  </label>
                `
              ).join('')}
            </div>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px;">
          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">심화 탐구 보고서 · 세특 초안 에디터</h3>
              <span id="seteuk-save-status" class="save-indicator">자동 저장됨</span>
            </div>
            <textarea id="seteuk-draft-input" class="ia-draft-textarea" placeholder="탐구 동기, 교과 이론 분석, 자료/실험 결과, 진로 연계 결론을 작성해 보세요. 글자 수 게이지가 실시간으로 반영됩니다.">${escapeHtml(draft)}</textarea>
            <div style="display: flex; justify-content: flex-end;">
              <button id="btn-seteuk-review" class="btn btn-primary" type="button" ${iaGradingBusy ? 'disabled' : ''}>
                ${iaGradingBusy ? '세특 첨삭 분석 중...' : '📋 학생부 세특 관점 정밀 첨삭'}
              </button>
            </div>
          </div>

          <div class="iaea-card">
            <div class="iaea-card-header">
              <h3 class="iaea-card-title">AI 세특 주제 설계 및 첨삭 결과</h3>
              <span class="badge">학종 평가 기준</span>
            </div>
            <div id="seteuk-feedback-result" class="ia-feedback-box markdown-body">
              ${
                feedback
                  ? Markdown.render(feedback)
                  : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">왼쪽에서 진로와 교과 개념을 입력해 <strong>[✨ AI 주제·목차·탐구 동기 생성]</strong>을 누르거나, 초안을 작성한 뒤 <strong>[📋 학생부 세특 관점 정밀 첨삭]</strong>을 실행해 보세요.</p>'
              }
            </div>
          </div>
        </div>
      </div>
    `;

    const careerEl = document.getElementById('seteuk-career-input');
    const conceptEl = document.getElementById('seteuk-concept-input');
    const draftEl = document.getElementById('seteuk-draft-input');
    const saveEl = document.getElementById('seteuk-save-status');

    const scheduleSave = () => {
      if (saveEl) saveEl.textContent = '저장 중...';
      if (draftSaveTimer) clearTimeout(draftSaveTimer);
      draftSaveTimer = setTimeout(() => {
        Storage.saveSeteukData(subject.id, {
          career: careerEl ? careerEl.value : '',
          concept: conceptEl ? conceptEl.value : '',
          draft: draftEl ? draftEl.value : '',
        });
        if (saveEl) saveEl.textContent = '자동 저장됨';
      }, 280);
    };

    if (careerEl) careerEl.addEventListener('input', scheduleSave);
    if (conceptEl) conceptEl.addEventListener('input', scheduleSave);
    if (draftEl) {
      draftEl.addEventListener('input', () => {
        const len = draftEl.value.length;
        const p = Math.min(100, Math.round((len / maxChars) * 100));
        let c = 'low', lbl = '분량 부족', clr = '#3b82f6';
        if (len > maxChars) { c = 'over'; lbl = '초과 권장 주의'; clr = '#ef4444'; }
        else if (len >= minChars) { c = 'ok'; lbl = '적정 분량'; clr = '#10b981'; }
        const pill = document.getElementById('seteuk-status-pill');
        const nums = document.getElementById('seteuk-char-numbers');
        const fill = document.getElementById('seteuk-progress-fill');
        if (pill) { pill.className = `ia-status-pill ${c}`; pill.textContent = lbl; }
        if (nums) nums.textContent = `${len.toLocaleString()} / ${maxChars.toLocaleString()}자 (${p}%)`;
        if (fill) { fill.style.width = `${p}%`; fill.style.background = clr; }
        scheduleSave();
      });
    }

    const clBox = document.getElementById('seteuk-checklist-box');
    if (clBox) {
      clBox.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-seteuk-check]');
        if (!cb) return;
        const cur = Storage.getSeteukData(subject.id) || {};
        const map = { ...(cur.checklist || {}) };
        map[cb.dataset.seteukCheck] = cb.checked;
        Storage.saveSeteukData(subject.id, { checklist: map });
        cb.closest('.ia-check-item')?.classList.toggle('checked', cb.checked);
        const done = SETEUK_CHECKLIST.filter((_, i) => !!map[i]).length;
        const badge = document.getElementById('seteuk-check-progress');
        if (badge) badge.textContent = `${done} / ${SETEUK_CHECKLIST.length} 완료`;
      });
    }

    const runSeteukAI = async (mode, btnEl, busyLabel, defaultLabel) => {
      const hooks = getHooks();
      const apiKey = Storage.getApiKey();
      if (!apiKey) {
        hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error');
        hooks.openSettingsApi?.();
        return;
      }
      if (mode === 'review' && (!draftEl || draftEl.value.trim().length < 30)) {
        hooks.showToast?.('첨삭할 탐구 보고서·세특 초안을 최소 30자 이상 입력해 주세요.', 'error');
        return;
      }
      iaGradingBusy = true;
      btnEl.disabled = true;
      btnEl.textContent = busyLabel;
      try {
        const res = await Gemini.generateSeteukPlan({
          apiKey,
          model: Storage.getModel(),
          subject,
          career: careerEl ? careerEl.value.trim() : '',
          concept: conceptEl ? conceptEl.value.trim() : '',
          mode,
          draft: draftEl ? draftEl.value.trim() : '',
        });
        Storage.saveSeteukData(subject.id, { feedback: res });
        const box = document.getElementById('seteuk-feedback-result');
        if (box) box.innerHTML = Markdown.render(res);
        hooks.showToast?.(mode === 'review' ? '학생부 세특 첨삭이 완료되었습니다.' : '탐구 보고서·세특 설계안이 생성되었습니다.', 'success');
      } catch (err) {
        hooks.showToast?.(err.message || 'AI 요청 중 오류가 발생했습니다.', 'error');
      } finally {
        iaGradingBusy = false;
        btnEl.disabled = false;
        btnEl.textContent = defaultLabel;
      }
    };

    const genBtn = document.getElementById('btn-seteuk-generate');
    if (genBtn) genBtn.addEventListener('click', () => runSeteukAI('plan', genBtn, 'AI 세특 설계 생성 중...', '✨ AI 주제 · 목차 · 탐구 동기 생성'));
    const revBtn = document.getElementById('btn-seteuk-review');
    if (revBtn) revBtn.addEventListener('click', () => runSeteukAI('review', revBtn, '세특 첨삭 분석 중...', '📋 학생부 세특 관점 정밀 첨삭'));
  }

  function renderCsatTab(subject) {
    const body = document.getElementById('iaea-body');
    if (!body) return;
    const exams = getCsatExamSpecs(subject);
    if (!selectedPaperCode || !exams.some((p) => p.code === selectedPaperCode)) {
      selectedPaperCode = exams[0].code;
    }
    const activeExam = exams.find((p) => p.code === selectedPaperCode) || exams[0];
    const saved = Storage.getCsatData(subject.id) || {};
    const store = (saved.exams && saved.exams[activeExam.code]) || {};
    const questionText = store.question || activeExam.sampleQuestion;
    const userAnswer = store.answer || '';
    const feedback = store.feedback || '';
    const topicFocus = store.topicFocus || '';

    if (!eaTimerRunning && eaTimerSec === 0) {
      eaTimerSec = (activeExam.durationMin || 50) * 60;
    }

    body.innerHTML = `
      <div class="iaea-card">
        <div class="iaea-card-header">
          <h3 class="iaea-card-title">${escapeHtml(subject.name)} 내신 · 수능 실전 변형 문제실 — 시험 유형을 선택하세요</h3>
          <span class="badge accent">2022 개정 교육과정 독립 출제 · 4대 오답 원인 분석</span>
        </div>
        <div class="ea-papers-grid">
          ${exams
            .map(
              (p) => `
              <button type="button" class="ea-paper-card ${p.code === activeExam.code ? 'active' : ''}" data-csat-exam="${escapeHtml(p.code)}">
                <div class="ea-paper-top">
                  <span class="ea-paper-code">${escapeHtml(p.code)}</span>
                  <span class="ea-paper-meta">${escapeHtml(p.duration)} · ${escapeHtml(p.weight)}</span>
                </div>
                <div class="ea-paper-title">${escapeHtml(p.title)}</div>
                <div class="ea-paper-format">${escapeHtml(p.format)}</div>
              </button>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="iaea-card">
        <div class="ea-trainer-toolbar">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 240px;">
            <span class="badge accent">${escapeHtml(activeExam.code)}</span>
            <strong style="font-size: 14px;">${escapeHtml(activeExam.title)}</strong>
            <div class="ai-difficulty-pills ea-difficulty-pills" role="group" aria-label="내신·수능 문제 난이도">
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'basic' ? 'active' : ''}" data-difficulty="basic">기본</button>
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'standard' ? 'active' : ''}" data-difficulty="standard">표준</button>
              <button type="button" class="diff-pill ${Storage.getDifficulty() === 'advanced' ? 'active' : ''}" data-difficulty="advanced">심화</button>
            </div>
            <input id="csat-topic-focus" class="form-input" type="text" placeholder="집중 단원 (선택, 예: 수열, 열역학, 현대시)" value="${escapeHtml(topicFocus)}" style="max-width: 220px; padding: 6px 10px; font-size: 12.5px;" />
            <button id="btn-csat-generate" class="btn btn-secondary btn-sm" type="button" ${eaGenerateBusy ? 'disabled' : ''}>
              ${eaGenerateBusy ? '변형 문제 출제 중...' : '📝 AI 새 변형 문제 출제'}
            </button>
          </div>
          <div class="ea-timer-group" aria-label="실전 시험 타이머">
            <span style="font-size: 12px; color: var(--text-muted);">⏱ 시험 타이머</span>
            <span id="ea-timer-readout" class="ea-timer-readout">${formatMMSS(eaTimerSec)}</span>
            <button id="btn-ea-timer-toggle" class="btn btn-primary btn-sm" type="button">${eaTimerRunning ? '⏸ 일시정지' : '▶ 시작'}</button>
            <button id="btn-ea-timer-reset" class="btn btn-ghost btn-sm" type="button" title="타이머 초기화">↺</button>
          </div>
        </div>

        <div class="ea-desk-grid">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <div style="font-size: 12.5px; font-weight: 700; color: var(--text-secondary);">실전 변형 문제지 (${escapeHtml(activeExam.code)})</div>
            <div class="ea-question-sheet markdown-body">${Markdown.render(questionText)}</div>
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <div style="font-size: 12.5px; font-weight: 700; color: var(--text-secondary);">내 답안 및 풀이 작성</div>
            <textarea id="csat-answer-input" class="ia-draft-textarea" style="min-height: 220px;" placeholder="선택한 선지 번호(①~⑤)와 선택한 이유, 또는 서답형 풀이를 작성해 보세요...">${escapeHtml(userAnswer)}</textarea>
            <div style="display: flex; justify-content: flex-end;">
              <button id="btn-csat-grade" class="btn btn-primary" type="button" ${eaGradeBusy ? 'disabled' : ''}>
                ${eaGradeBusy ? '선지·오답 분석 중...' : '✅ ①~⑤ 선지 분석 & 오답 원인 채점'}
              </button>
            </div>
          </div>
        </div>

        <div style="margin-top: 6px;">
          <div style="font-size: 13px; font-weight: 800; margin-bottom: 8px;">선지별 정오답 해설 & 4대 오답 원인 클리닉</div>
          <div id="csat-feedback-result" class="ia-feedback-box markdown-body">
            ${
              feedback
                ? Markdown.render(feedback)
                : '<p style="margin: 0; color: var(--text-muted); font-size: 13px;">답안을 제출하면 ①~⑤ 모든 선지의 정오답 근거와 함께 <strong>[개념 부족 / 자료 해석 / 조건 누락 / 계산 실수]</strong> 중 나의 오답 원인을 진단해 드립니다.</p>'
            }
          </div>
        </div>
      </div>
    `;

    const saveCsat = (patch) => {
      const cur = Storage.getCsatData(subject.id) || {};
      const examsMap = { ...(cur.exams || {}) };
      examsMap[activeExam.code] = { ...(examsMap[activeExam.code] || {}), ...patch };
      Storage.saveCsatData(subject.id, { exams: examsMap });
    };

    document.querySelectorAll('[data-csat-exam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopEATimer();
        selectedPaperCode = btn.dataset.csatExam;
        const t = exams.find((x) => x.code === selectedPaperCode);
        eaTimerSec = (t?.durationMin || 50) * 60;
        renderCsatTab(subject);
      });
    });

    const toggleBtn = document.getElementById('btn-ea-timer-toggle');
    const resetBtn = document.getElementById('btn-ea-timer-reset');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (eaTimerRunning) {
          stopEATimer();
          updateEATimerUI();
        } else {
          eaTimerRunning = true;
          updateEATimerUI();
          eaTimerInterval = setInterval(() => {
            if (eaTimerSec > 0) { eaTimerSec -= 1; updateEATimerUI(); }
            else { stopEATimer(); updateEATimerUI(); getHooks().showToast?.('시험 타이머가 종료되었습니다!'); }
          }, 1000);
        }
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        stopEATimer();
        eaTimerSec = (activeExam.durationMin || 50) * 60;
        updateEATimerUI();
      });
    }

    const ansEl = document.getElementById('csat-answer-input');
    const topicEl = document.getElementById('csat-topic-focus');
    if (ansEl) ansEl.addEventListener('input', () => saveCsat({ answer: ansEl.value }));

    const genBtn = document.getElementById('btn-csat-generate');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        const hooks = getHooks();
        const apiKey = Storage.getApiKey();
        if (!apiKey) { hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error'); hooks.openSettingsApi?.(); return; }
        eaGenerateBusy = true;
        genBtn.disabled = true;
        genBtn.textContent = '변형 문제 출제 중...';
        try {
          const q = await Gemini.generateCsatPractice({ apiKey, model: Storage.getModel(), subject, examSpec: activeExam, topicFocus: topicEl ? topicEl.value.trim() : '' });
          saveCsat({ question: q, topicFocus: topicEl ? topicEl.value.trim() : '', feedback: '' });
          renderCsatTab(subject);
          hooks.showToast?.('새 내신·수능 변형 문제가 출제되었습니다!', 'success');
        } catch (err) {
          hooks.showToast?.(err.message || '문제 출제 중 오류가 발생했습니다.', 'error');
        } finally {
          eaGenerateBusy = false;
        }
      });
    }

    const gradeBtn = document.getElementById('btn-csat-grade');
    if (gradeBtn) {
      gradeBtn.addEventListener('click', async () => {
        const hooks = getHooks();
        const apiKey = Storage.getApiKey();
        if (!apiKey) { hooks.showToast?.('먼저 상단 [⚙ 설정]에서 Gemini API 키를 연결해 주세요.', 'error'); hooks.openSettingsApi?.(); return; }
        const ans = (ansEl ? ansEl.value : '').trim();
        if (ans.length < 1) { hooks.showToast?.('채점할 답안을 먼저 작성해 주세요.', 'error'); return; }
        eaGradeBusy = true;
        gradeBtn.disabled = true;
        gradeBtn.textContent = '선지·오답 분석 중...';
        try {
          const fb = await Gemini.gradeCsatAnswer({ apiKey, model: Storage.getModel(), subject, examSpec: activeExam, questionText, userAnswer: ans });
          saveCsat({ answer: ans, feedback: fb });
          const box = document.getElementById('csat-feedback-result');
          if (box) box.innerHTML = Markdown.render(fb);
          hooks.showToast?.('선지 정오답 해설 및 오답 원인 채점이 완료되었습니다.', 'success');
        } catch (err) {
          hooks.showToast?.(err.message || '채점 중 오류가 발생했습니다.', 'error');
        } finally {
          eaGradeBusy = false;
          gradeBtn.disabled = false;
          gradeBtn.textContent = '✅ ①~⑤ 선지 분석 & 오답 원인 채점';
        }
      });
    }
  }

  function render() {
    if (activeMode !== 'iaea') return;
    const hooks = getHooks();
    const subject = hooks.getActiveSubject ? hooks.getActiveSubject() : null;
    renderHeaderControls(subject);

    if (!subject) {
      const body = document.getElementById('iaea-body');
      if (body) {
        body.innerHTML = '<div class="iaea-card"><p style="margin:0; color:var(--text-muted);">먼저 과목을 추가해 주세요.</p></div>';
      }
      return;
    }

    if (isGeneralTrack()) {
      if (activeSubTab === 'strategy' && global.StudyApp?.GenStrategy) {
        global.StudyApp.GenStrategy.render(document.getElementById('iaea-body'));
      } else if (activeSubTab === 'ia') {
        renderSeteukTab(subject);
      } else {
        renderCsatTab(subject);
      }
    } else {
      if (activeSubTab === 'strategy') activeSubTab = 'ia';
      if (activeSubTab === 'ia') renderIATab(subject);
      else renderEATab(subject);
    }
  }

  function closeTransientOverlays() {
    ['auto-review-popover', 'timer-popover', 'quota-popover', 'subject-switcher-menu'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
  }

  function setMode(mode, subTab) {
    let highlightMode = mode;
    if (mode === 'assignments') {
      activeMode = 'assignments';
      highlightMode = 'assignments';
    } else if (mode === 'auto-review') {
      activeMode = 'auto-review';
      highlightMode = 'auto-review';
    } else if (mode === 'gen-strategy') {
      activeMode = 'iaea';
      activeSubTab = 'strategy';
      highlightMode = 'gen-strategy';
    } else {
      activeMode = mode === 'iaea' ? 'iaea' : 'study';
      if (subTab === 'ia' || subTab === 'ea' || subTab === 'strategy') {
        activeSubTab = subTab;
      } else if (activeMode === 'iaea' && activeSubTab === 'strategy') {
        activeSubTab = 'ia';
      }
      highlightMode = activeMode;
    }

    const regularBody = document.getElementById('regular-app-body');
    const mobilePaneSwitcher = document.getElementById('mobile-pane-switcher');
    const iaeaWorkspace = document.getElementById('iaea-workspace');
    const assignWorkspace = document.getElementById('assignments-workspace');
    const paneAutoReview = document.getElementById('pane-auto-review');
    const paneMaterial = document.getElementById('pane-material');
    const emptyWorkspace = document.getElementById('empty-workspace');
    const paneAi = document.getElementById('pane-ai');
    const workspaceEl = document.getElementById('workspace');

    const showRegularShell = activeMode === 'study' || activeMode === 'auto-review';
    if (regularBody) regularBody.classList.toggle('hidden', !showRegularShell);
    if (mobilePaneSwitcher) mobilePaneSwitcher.classList.toggle('hidden', !showRegularShell);
    if (iaeaWorkspace) iaeaWorkspace.classList.toggle('hidden', activeMode !== 'iaea');
    if (assignWorkspace) assignWorkspace.classList.toggle('hidden', activeMode !== 'assignments');
    if (paneAutoReview) paneAutoReview.classList.toggle('hidden', activeMode !== 'auto-review');

    if (activeMode === 'auto-review') {
      if (paneMaterial) paneMaterial.classList.add('hidden');
      if (emptyWorkspace) emptyWorkspace.classList.add('hidden');
      if (paneAi) paneAi.classList.remove('hidden');
      if (workspaceEl) workspaceEl.setAttribute('data-mobile-pane', 'material');
      document.querySelectorAll('.mobile-pane-tab').forEach((t) => {
        const isMat = t.dataset.mobilePane === 'material';
        t.classList.toggle('active', isMat);
        t.setAttribute('aria-selected', String(isMat));
      });
    }

    document.querySelectorAll('[data-workspace-mode]').forEach((btn) => {
      const isAct = btn.dataset.workspaceMode === highlightMode;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });

    syncTriggerLabel(highlightMode);
    closeModeMenu();
    closeTransientOverlays();

    const hooks = getHooks();
    if (activeMode === 'iaea') {
      render();
    } else if (activeMode === 'assignments') {
      stopEATimer();
      if (hooks.onEnterAssignments) hooks.onEnterAssignments();
    } else if (activeMode === 'auto-review') {
      stopEATimer();
      if (hooks.onEnterAutoReview) hooks.onEnterAutoReview();
      const scrollEl = paneAutoReview ? paneAutoReview.querySelector('.pane-scroll') : null;
      if (scrollEl) scrollEl.scrollTop = 0;
    } else {
      stopEATimer();
      if (hooks.onEnterStudy) hooks.onEnterStudy();
    }

    if (window.innerWidth <= 1150) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function getModeLabelText(btn) {
    if (!btn) return '📚 일반 학습';
    if (btn.dataset.workspaceMode === 'assignments') {
      return '📋 과제 관리';
    }
    return String(btn.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function syncTriggerLabel(overrideMode) {
    const labelEl = document.getElementById('ws-trigger-label');
    if (!labelEl) return;
    const targetMode =
      overrideMode ||
      (activeMode === 'iaea' && activeSubTab === 'strategy' ? 'gen-strategy' : activeMode);
    const activeBtn =
      document.querySelector(`[data-workspace-mode="${targetMode}"]`) ||
      document.querySelector('[data-workspace-mode].active');
    if (activeBtn) {
      labelEl.textContent = getModeLabelText(activeBtn);
    }
  }

  function closeModeMenu() {
    const menu = document.getElementById('workspace-mode-menu');
    const trigger = document.getElementById('btn-workspace-mode-trigger');
    if (menu) menu.classList.add('hidden');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function init() {
    document.querySelectorAll('[data-workspace-mode]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = 'true';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setMode(btn.dataset.workspaceMode);
      });
    });

    const triggerBtn = document.getElementById('btn-workspace-mode-trigger');
    const modeMenu = document.getElementById('workspace-mode-menu');
    const switcherWrap = document.getElementById('workspace-mode-switcher');
    if (triggerBtn && modeMenu && !triggerBtn.dataset.bound) {
      triggerBtn.dataset.bound = 'true';
      triggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = modeMenu.classList.contains('hidden');
        modeMenu.classList.toggle('hidden', !willOpen);
        triggerBtn.setAttribute('aria-expanded', String(willOpen));
      });
      document.addEventListener('click', (e) => {
        if (!modeMenu.classList.contains('hidden') && switcherWrap && !switcherWrap.contains(e.target)) {
          closeModeMenu();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modeMenu.classList.contains('hidden')) {
          closeModeMenu();
          triggerBtn.focus();
        }
      });
    }
    syncTriggerLabel();

    document.querySelectorAll('[data-iaea-tab]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = 'true';
      btn.addEventListener('click', () => {
        stopEATimer();
        activeSubTab = btn.dataset.iaeaTab;
        render();
      });
    });

    const subjSelect = document.getElementById('iaea-subject-select');
    if (subjSelect && !subjSelect.dataset.bound) {
      subjSelect.dataset.bound = 'true';
      subjSelect.addEventListener('change', (e) => {
        stopEATimer();
        eaTimerSec = 0;
        selectedPaperCode = null;
        const hooks = getHooks();
        if (hooks.selectSubject) hooks.selectSubject(e.target.value);
      });
    }
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.IAEA = {
    init,
    setMode,
    render,
    syncTriggerLabel,
    getMode: () => activeMode,
    onSubjectChanged: () => {
      stopEATimer();
      eaTimerSec = 0;
      selectedPaperCode = null;
      if (activeMode === 'iaea') render();
    },
  };
})(window);
