/* ==========================================================================
   StudyMate IB — Starter IB Sample Notes
   Demonstrates IB English Terminology, Command Terms, KaTeX Math & Paper Formats
   ========================================================================== */

(function (global) {
  'use strict';

  global.StudyApp = global.StudyApp || {};

  function createSampleNotes() {
    const now = Date.now();

    return [
      {
        id: 'ib-sample-math-01',
        subject: 'ib-math-aa-hl',
        title: 'Integration by Parts & First-Order Differential Equations',
        unitTag: 'Topic 5: Calculus (Paper 1/2)',
        content: [
          '### 1. Integration by Parts (부분적분법)',
          'Derived from the Product Rule for differentiation:',
          '',
          '$$\\int u \\frac{dv}{dx}\\,dx = uv - \\int v \\frac{du}{dx}\\,dx$$',
          '',
          '- **LIATE Rule** for choosing $u$: **L**ogarithmic, **I**nverse trig, **A**lgebraic, **T**rigonometric, **E**xponential.',
          '- Example (Paper 1, No Calculator): **Show that** $\\int x e^x\\,dx = e^x(x - 1) + C$.',
          '  - Let $u = x \\implies \\frac{du}{dx} = 1$, and $\\frac{dv}{dx} = e^x \\implies v = e^x$.',
          '  - Therefore, $\\int x e^x\\,dx = x e^x - \\int e^x\\,dx = x e^x - e^x + C = e^x(x - 1) + C$.',
          '',
          '### 2. First-Order Linear Differential Equations (1계 선형 미분방정식)',
          'Standard form: $\\frac{dy}{dx} + P(x)y = Q(x)$',
          '- **Integrating Factor (적분인자)**:',
          '$$I(x) = e^{\\int P(x)\\,dx}$$',
          '- Multiply through by $I(x)$ so the LHS becomes $\\frac{d}{dx}[I(x)y]$, then integrate both sides.',
        ].join('\n'),
        attachments: [],
        summary: {
          content: [
            '## 1. Core Concepts & IB Terminology (핵심 개념 및 영문 용어)',
            '- **Integration by Parts (부분적분법)**: 곱의 미분법(Product Rule)에서 유도된 적분 전략으로, 서로 다른 유형의 두 함수가 곱해진 피적분함수(Integrand)를 처리할 때 사용합니다.',
            '- **Integrating Factor (적분인자, $I(x)$)**: 1계 선형 미분방정식 $\\frac{dy}{dx} + P(x)y = Q(x)$의 좌변을 곱의 미분 형태로 만들기 위해 양변에 곱하는 함수입니다.',
            '- **IB Command Terms**: `Show that` (주어진 결과를 유도하되, 답을 역으로 대입하면 0점 처리), `Hence` (직전 소문항의 결과를 반드시 활용), `Find` (풀이 과정 포함 정답 도출).',
            '',
            '## 2. Essential Formulas (IB Formula Booklet 기준)',
            '$$\\int u \\frac{dv}{dx}\\,dx = uv - \\int v \\frac{du}{dx}\\,dx$$',
            '$$I(x) = e^{\\int P(x)\\,dx} \\implies \\frac{d}{dx}\\big(I(x)\\cdot y\\big) = I(x)Q(x)$$',
            '',
            '## 3. Logical Problem-Solving Strategy (풀이 전략)',
            '1. **Step 1 (표준형 정리)**: 미분방정식의 $\\frac{dy}{dx}$ 계수를 반드시 $1$로 만들어 $P(x), Q(x)$를 식별합니다.',
            '2. **Step 2 (적분인자 계산)**: $I(x) = e^{\\int P(x)\\,dx}$를 구할 때 상수 $C$는 생략하고, $e^{\\ln |g(x)|} = g(x)$로 단순화합니다.',
            '3. **Step 3 (적분 및 초기조건 적용)**: 양변을 적분한 뒤 반드시 **Constant of Integration ($+C$)**를 포함하고, **Boundary / Initial Condition**을 대입해 특수해(Particular Solution)를 구합니다.',
            '',
            '## 4. Paper 1 vs Paper 2 Exam Pitfalls (자주 틀리는 함정)',
            '> - **Paper 1 (Non-Calculator)**: 부정적분에서 $+C$ 누락 시 A1(Accuracy mark) 감점! `Show that` 문항에서는 모든 중간 대수 단계를 생략 없이 서술해야 합니다.',
            '> - **Paper 2 (GDC Allowed)**: 최종 수치 답안은 별도 지시가 없으면 반드시 **3 significant figures (유효숫자 3자리)** 또는 정확값(Exact value)으로 표기하세요.',
          ].join('\n'),
          updatedAt: now - 1000 * 60 * 5,
          model: 'IB Math AA HL 샘플',
        },
        quiz: {
          generatedAt: now - 1000 * 60 * 3,
          model: 'IB Math AA HL 샘플',
          questions: [
            {
              id: 1,
              type: 'multiple_choice',
              paperTag: 'Paper 1: No GDC',
              commandTerm: 'Show that / Find',
              importance: 'high',
              question: '**Find** the integrating factor $I(x)$ used to solve the differential equation $\\frac{dy}{dx} + \\frac{2}{x}y = x^3$ ($x > 0$).',
              options: [
                '$x^2$',
                '$2\\ln x$',
                '$e^{2x}$',
                '$\\frac{1}{x^2}$',
              ],
              correctIndex: 0,
              correctAnswer: '$x^2$',
              acceptableAnswers: [],
              markschemeKeywords: ['Integrating factor $I(x)=e^{\\int P(x)dx}$', '$e^{2\\ln x}=x^2$', 'Standard linear form'],
              commandTermFeedback: '`Find` (AO2)는 정답 수치/식뿐만 아니라 표준형에서 $P(x)$를 식별하고 지수-로그 법칙으로 단순화하는 핵심 중간 과정(M1)이 반드시 드러나야 합니다.',
              explanation:
                '표준형 $\\frac{dy}{dx} + P(x)y = Q(x)$에서 $P(x) = \\frac{2}{x}$입니다. 따라서 Integrating Factor는 $I(x) = e^{\\int \\frac{2}{x}\\,dx} = e^{2\\ln x} = e^{\\ln(x^2)} = x^2$입니다.',
            },
            {
              id: 2,
              type: 'multiple_choice',
              paperTag: 'Paper 1: No GDC',
              commandTerm: 'Derive / Explain',
              importance: 'medium',
              question: '**Explain** which choice of $u$ in Integration by Parts (LIATE rule) directly simplifies $\\int x^2 \\ln x\\,dx$ in one step.',
              options: [
                '$u = x^2$',
                '$u = \\ln x$',
                '$u = x \\ln x$',
                '$u = \\frac{1}{x}$',
              ],
              correctIndex: 1,
              correctAnswer: '$u = \\ln x$',
              acceptableAnswers: [],
              markschemeKeywords: ['LIATE priority (Logarithmic > Algebraic)', '$\\frac{du}{dx}=\\frac{1}{x}$', 'Polynomial integrand'],
              commandTermFeedback: '`Explain` (AO2)은 단순히 $u=\\ln x$만 선택하는 것을 넘어, 미분 시 로그가 소거되어 다항식 적분으로 환원되는 인과적 이유를 제시해야 합니다.',
              explanation:
                'LIATE 우선순위에서 Logarithmic($\\ln x$)이 Algebraic($x^2$)보다 앞섭니다. $u = \\ln x$로 두면 $\\frac{du}{dx} = \\frac{1}{x}$가 되어 다항식 적분 $\\int \\frac{x^2}{3}\\,dx$로 깔끔하게 단순화됩니다.',
            },
            {
              id: 3,
              type: 'short_answer',
              paperTag: 'Paper 1: No GDC',
              commandTerm: 'Hence, determine',
              importance: 'high',
              question: 'Given that $\\int x e^x\\,dx = e^x(x - 1) + C$, **hence, determine** the exact value of $\\int_{0}^{1} x e^x\\,dx$. (정수 숫자로 입력)',
              options: [],
              correctIndex: -1,
              correctAnswer: '1',
              acceptableAnswers: ['1', '1.0'],
              markschemeKeywords: ['Use previous result (Hence)', 'Fundamental Theorem of Calculus', 'Exact value = 1'],
              commandTermFeedback: '`Hence` (AO2/AO4)는 앞 단계의 결과 $\\int x e^x dx = e^x(x-1)+C$를 반드시 그대로 연결해 정적분 상·하한을 대입해야 하며, 다른 방식으로 다시 적분하면 감점될 수 있습니다.',
              explanation:
                '앞 단계의 부정적분 결과 $\\big[e^x(x-1)\\big]_0^1$에 상한 $1$과 하한 $0$을 대입하면 $e^1(0) - e^0(-1) = 0 - (-1) = 1$입니다.',
            },
          ],
          userAnswers: {},
          graded: false,
          overrides: {},
        },
        chatHistory: [],
        createdAt: now - 1000 * 60 * 10,
        updatedAt: now - 1000 * 60 * 2,
      },
      {
        id: 'ib-sample-physics-01',
        subject: 'ib-physics-hl',
        title: 'Simple Harmonic Motion (SHM) & Energy Graphs',
        unitTag: 'Theme C: Wave Behaviour (Paper 1/2)',
        content: [
          '### Defining Equation of SHM (단진동 정의식)',
          'Simple Harmonic Motion occurs when the acceleration $a$ of an oscillating object is directly proportional to its displacement $x$ from equilibrium and directed towards the equilibrium position:',
          '',
          '$$a = -\\omega^2 x$$',
          '',
          '- Angular frequency: $\\omega = \\frac{2\\pi}{T} = 2\\pi f$ (unit: $\\text{rad s}^{-1}$)',
          '- Velocity-displacement relation: $v = \\pm \\omega \\sqrt{x_0^2 - x^2}$',
          '- Total mechanical energy (undamped): $E_T = \\frac{1}{2}m\\omega^2 x_0^2$ (constant)',
          '- Kinetic Energy: $E_K = \\frac{1}{2}m\\omega^2 (x_0^2 - x^2)$, Potential Energy: $E_P = \\frac{1}{2}m\\omega^2 x^2$',
        ].join('\n'),
        attachments: [],
        summary: null,
        quiz: null,
        chatHistory: [],
        createdAt: now - 1000 * 60 * 20,
        updatedAt: now - 1000 * 60 * 15,
      },
      {
        id: 'ib-sample-chem-01',
        subject: 'ib-chemistry-sl',
        title: 'Enthalpy Changes, Hess’s Law & Bond Enthalpies',
        unitTag: 'Reactivity 1: Energetics (Paper 1/2)',
        content: [
          '### 1. Standard Enthalpy Change of Reaction ($\\Delta H^\\ominus$)',
          '- **Exothermic reaction (발열 반응)**: $\\Delta H < 0$, heat released to surroundings, products are more energetically stable than reactants.',
          '- **Endothermic reaction (흡열 반응)**: $\\Delta H > 0$, heat absorbed from surroundings.',
          '',
          '### 2. Calorimetry & Hess’s Law',
          '- $q = mc\\Delta T$, $\\Delta H = -\\frac{q}{n}$ (Watch units: $q$ in $\\text{J}$, $\\Delta H$ in $\\text{kJ mol}^{-1}$!)',
          '- **Hess’s Law (헤스의 법칙)**: The total enthalpy change for a chemical reaction is independent of the route taken, provided initial and final conditions remain the same.',
          '- Average Bond Enthalpy: $\\Delta H = \\sum E(\\text{bonds broken}) - \\sum E(\\text{bonds formed})$ (valid in gaseous state only).',
        ].join('\n'),
        attachments: [],
        summary: null,
        quiz: null,
        chatHistory: [],
        createdAt: now - 1000 * 60 * 25,
        updatedAt: now - 1000 * 60 * 20,
      },
      {
        id: 'ib-sample-history-01',
        subject: 'ib-history-hl',
        title: 'Causes of World War I & Historiography',
        unitTag: 'Paper 2: Causes & Effects of 20th-Century Wars',
        content: [
          '### Long-Term Causes (M.A.I.N.)',
          '- **Militarism**: Anglo-German Naval Race (Dreadnoughts), Schlieffen Plan.',
          '- **Alliance System**: Triple Entente (Britain, France, Russia) vs Triple Alliance (Germany, Austria-Hungary, Italy).',
          '- **Imperialism**: Moroccan Crises (1905, 1911) and Balkan instability.',
          '- **Nationalism**: Pan-Slavism in Serbia threatening the multi-ethnic Austro-Hungarian Empire.',
          '',
          '### Immediate Cause (July Crisis, 1914)',
          '- Assassination of Archduke Franz Ferdinand in Sarajevo (28 June 1914) -> Blank Cheque -> Austro-Hungarian Ultimatum -> Chain mobilization.',
          '',
          '### Historiography (사관 논쟁)',
          '- **Fritz Fischer (German War Guilt Thesis)**: Argued Germany deliberately pursued expansionist aims (Weltpolitik).',
          '- **Christopher Clark (The Sleepwalkers)**: Emphasized shared responsibility and miscalculation across all European powers.',
        ].join('\n'),
        attachments: [],
        summary: null,
        quiz: null,
        chatHistory: [],
        createdAt: now - 1000 * 60 * 30,
        updatedAt: now - 1000 * 60 * 25,
      },
      {
        id: 'ib-sample-english-01',
        subject: 'ib-english-sl',
        title: 'Paper 1 Guided Textual Analysis: Editorial & Persuasive Rhetoric',
        unitTag: 'Paper 1: Non-Literary Text Analysis',
        content: [
          '### Excerpt from an Editorial on Algorithmic Curation',
          '"We once believed the internet would be an open agora—a sunlit square where citizens exchanged ideas freely. Instead, we find ourselves herded into velvet-lined echo chambers, where outrage is the currency and attention is the harvest."',
          '',
          '### Key Analytical Notes',
          '- **Extended Metaphor (확장 은유)**: "open agora" (민주적 공론장) contrasted with "velvet-lined echo chambers" (안락하지만 폐쇄된 반향실).',
          '- **Diction & Tone (어휘 선택과 어조)**: "herded" (수동적·가축화된 대중), "currency / harvest" (인간의 주의력을 상품화하는 비판적 어조).',
          '- **Guiding Question Practice**: *How does the writer use figurative language and contrast to critique modern social media algorithms?*',
        ].join('\n'),
        attachments: [],
        summary: null,
        quiz: null,
        chatHistory: [],
        createdAt: now - 1000 * 60 * 35,
        updatedAt: now - 1000 * 60 * 30,
      },
    ];
  }

  const GENERAL_CURRICULUM_GROUPS = [
    { id: 'all', label: '전체' },
    { id: 'korean', label: '국어', category: 'korean', bgColor: '#e11d48' },
    { id: 'math', label: '수학', category: 'math', bgColor: '#059669' },
    { id: 'english', label: '영어', category: 'english', bgColor: '#6366f1' },
    { id: 'social', label: '사회', category: 'social', bgColor: '#d97706' },
    { id: 'science', label: '과학', category: 'science', bgColor: '#2563eb' },
    { id: 'etc', label: '정보·외국어·예체능', category: 'info_etc', bgColor: '#0d9488' },
  ];

  function buildGeneralCurriculumCatalog() {
    const rawGroups = {
      korean: {
        category: 'korean',
        bgColor: '#e11d48',
        items: [
          ['공통국어1', '공통'],
          ['공통국어2', '공통'],
          ['문학', '일반선택'],
          ['화법과 언어', '일반선택'],
          ['주제 탐구 독서', '진로선택'],
          ['독서와 작문', '일반선택'],
          ['문학과 영상', '진로선택'],
          ['독서 토론과 글쓰기', '융합선택'],
        ],
      },
      math: {
        category: 'math',
        bgColor: '#059669',
        items: [
          ['공통수학1', '공통'],
          ['공통수학2', '공통'],
          ['대수', '일반선택'],
          ['미적분Ⅰ', '일반선택'],
          ['확률과 통계', '일반선택'],
          ['경제 수학', '진로선택'],
          ['미적분Ⅱ', '진로선택'],
          ['수학과제 탐구', '융합선택'],
          ['기하', '진로선택'],
          ['융합사고수학', '융합선택'],
        ],
      },
      english: {
        category: 'english',
        bgColor: '#6366f1',
        items: [
          ['공통영어1', '공통'],
          ['공통영어2', '공통'],
          ['영어Ⅰ', '일반선택'],
          ['영어Ⅱ', '일반선택'],
          ['영미 문학 읽기', '진로선택'],
          ['세계 문화와 영어', '융합선택'],
          ['심화 영어 독해와 작문', '진로선택'],
          ['심화 영어', '진로선택'],
        ],
      },
      social: {
        category: 'social',
        bgColor: '#d97706',
        items: [
          ['한국사1', '공통'],
          ['한국사2', '공통'],
          ['통합사회1', '공통'],
          ['통합사회2', '공통'],
          ['세계시민과 지리', '일반선택'],
          ['사회와 문화', '일반선택'],
          ['세계사', '일반선택'],
          ['현대사회와 윤리', '일반선택'],
          ['한국지리 탐구', '진로선택'],
          ['정치', '진로선택'],
          ['경제', '일반선택'],
          ['동아시아 역사 기행', '진로선택'],
          ['윤리와 사상', '진로선택'],
          ['여행지리', '융합선택'],
          ['기후변화와 지속가능한 세계', '융합선택'],
          ['역사로 탐구하는 현대 세계', '진로선택'],
          ['인문학과 윤리', '진로선택'],
          ['법과 사회', '진로선택'],
          ['국제 관계의 이해', '진로선택'],
          ['윤리문제 탐구', '융합선택'],
          ['사회문제 탐구', '융합선택'],
          ['세계 문제와 미래 사회', '융합선택'],
          ['도시의 미래 탐구', '진로선택'],
        ],
      },
      science: {
        category: 'science',
        bgColor: '#2563eb',
        items: [
          ['통합과학1', '공통'],
          ['통합과학2', '공통'],
          ['과학탐구실험1', '공통'],
          ['과학탐구실험2', '공통'],
          ['화학', '일반선택'],
          ['생명과학', '일반선택'],
          ['지구과학', '일반선택'],
          ['물리학', '일반선택'],
          ['역학과 에너지', '진로선택'],
          ['물질과 에너지', '진로선택'],
          ['세포와 물질대사', '진로선택'],
          ['지구시스템과학', '진로선택'],
          ['융합과학 탐구', '융합선택'],
          ['전자기와 양자', '진로선택'],
          ['화학 반응의 세계', '진로선택'],
          ['생물의 유전', '진로선택'],
          ['행성우주과학', '진로선택'],
          ['과학의 역사와 문화', '융합선택'],
          ['기후변화와 환경생태', '융합선택'],
          ['물리 과제연구', '진로선택'],
          ['화학 과제연구', '진로선택'],
          ['생명과학 과제연구', '진로선택'],
          ['지구과학 과제연구', '진로선택'],
          ['창의융합 과제연구', '융합선택'],
          ['과학 토론', '융합선택'],
        ],
      },
      etc: {
        category: 'info_etc',
        bgColor: '#0d9488',
        items: [
          ['정보', '일반선택'],
          ['인공지능 기초', '진로선택'],
          ['프로그래밍', '진로선택'],
          ['데이터 과학', '진로선택'],
          ['중국어', '일반선택'],
          ['중국어 회화', '진로선택'],
          ['일본어', '일반선택'],
          ['일본어 회화', '진로선택'],
          ['체육1', '일반선택'],
          ['체육2', '일반선택'],
          ['스포츠 생활1', '진로선택'],
          ['스포츠 생활2', '진로선택'],
          ['스포츠 문화', '진로선택'],
          ['스포츠 과학', '진로선택'],
          ['음악', '일반선택'],
          ['음악 연주와 창작', '진로선택'],
          ['미술', '일반선택'],
          ['미술 창작', '진로선택'],
          ['논술', '교양'],
        ],
      },
    };

    const list = [];
    const seen = new Set();
    Object.keys(rawGroups).forEach((groupId) => {
      const cfg = rawGroups[groupId];
      cfg.items.forEach(([name, level]) => {
        const key = name.trim();
        if (!key || seen.has(key)) return;
        seen.add(key);
        list.push({
          name: key,
          group: groupId,
          category: cfg.category,
          level,
          bgColor: cfg.bgColor,
        });
      });
    });
    return list;
  }

  function createGeneralSampleNotes() {
    const now = Date.now();
    return [
      {
        id: 'sample-gen-math-1',
        subject: 'gen-common-math1',
        title: '다항식의 연산과 나머지정리 (2022 개정)',
        unitTag: '1학기 중간 · 공통수학1',
        content: [
          '## 1. 항등식과 나머지정리 핵심',
          '- 다항식 $P(x)$를 일차식 $x - \\alpha$로 나눈 나머지는 $R = P(\\alpha)$이다.',
          '- **인수정리**: $P(\\alpha) = 0 \\iff P(x)$는 $x - \\alpha$로 나누어떨어진다.',
          '- **조립제법 주의점**: 일차식 $ax + b$로 나눌 때는 몫을 $a$로 한 번 더 나누어야 한다.',
        ].join('\n'),
        noteType: 'concept',
        attachments: [],
        updatedAt: now - 3600000,
      },
      {
        id: 'sample-gen-physics-1',
        subject: 'gen-physics',
        title: '역학적 에너지 보존과 운동량·충격량',
        unitTag: '1학기 기말 · 물리학',
        content: [
          '## 1. 핵심 개념 정리',
          '- 운동량: $\\vec{p} = m\\vec{v}$, 충격량: $\\vec{I} = \\vec{F}\\Delta t = \\Delta \\vec{p}$',
          '- 마찰이나 공기 저항이 없을 때 역학적 에너지 $E = E_k + E_p$는 항상 보존된다.',
        ].join('\n'),
        noteType: 'concept',
        attachments: [],
        updatedAt: now - 7200000,
      },
    ];
  }

  const GENERAL_CURRICULUM_CATALOG = buildGeneralCurriculumCatalog();

  global.StudyApp.SampleData = {
    createSampleNotes,
    createGeneralSampleNotes,
    GENERAL_CURRICULUM_GROUPS,
    GENERAL_CURRICULUM_CATALOG,
  };
})(window);
