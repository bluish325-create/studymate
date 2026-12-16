/* ==========================================================================
   StudyMate IB — Google Gemini API Client & IB AO / Latest Paper Prompt Engine
   Integrates IB Assessment Objectives (AO1-AO4), Command Terms, Markscheme
   Keywords & Revised IB Exam Trends (Paper 1B, Show that/Hence, OPVL, etc.)
   ========================================================================== */

(function (global) {
  'use strict';

  global.StudyApp = global.StudyApp || {};

  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  const FILE_UPLOAD_BASE = 'https://generativelanguage.googleapis.com/upload/v1beta/files';
  const FILE_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  // 15MB raw binary ≈ 20MB Base64 JSON payload (Gemini inlineData hard limit)
  const INLINE_FILE_LIMIT_BYTES = 15 * 1024 * 1024;
  const MAX_TOTAL_INLINE_BYTES = 15 * 1024 * 1024;
  const MAX_PDF_EXTRACTED_CHARS = 240000;

  function isEESubject(subject) {
    if (!subject) return false;
    if (subject.category === 'ee') return true;
    const name = String(subject.name || '').trim();
    return /\b(ee|extended\s*essay)\b|소논문/i.test(name);
  }

  /**
   * Resolves the IB subject group & latest Paper/AO strategy from a subject object.
   * Automatically detects EE (Extended Essay) and user-added custom IB subjects.
   */
  function resolveIBProfile(subject) {
    const subj = subject || { name: 'IB Subject', level: 'HL', category: 'auto' };
    const nameLower = String(subj.name || '').toLowerCase();
    const fullTitle = `${subj.name}${subj.level ? ' ' + subj.level : ''}`;

    if (isEESubject(subj)) {
      return {
        group: 'ee',
        isEE: true,
        fullTitle,
        groupLabel: 'IB Extended Essay (EE 전담)',
        strategySummary: '4,000단어 소논문 전담 · RQ/목차 설계 · Criterion A~E(34점) 첨삭 · RRS/RPPF 성찰 · APA/MLA 교정',
        suggestions: [
          '내 연구 방법론(Methodology)의 타당성과 한계점을 검증해 줘',
          '첨부한 선행연구들의 관점을 비판적으로 연결(Synthesis)하는 문단을 도와줘',
          '내 참고문헌과 본문 인용을 APA 7th / MLA 9th 형식으로 교정해 줘',
        ],
      };
    }

    let group = subj.category || 'auto';

    if (group === 'auto' || !['math', 'science', 'humanities', 'language'].includes(group)) {
      if (/(math|calculus|algebra|aa|ai|수학|미적분|통계)/i.test(nameLower)) {
        group = 'math';
      } else if (/(physic|chem|bio|science|ess|computer|sport|물리|화학|생물|과학)/i.test(nameLower)) {
        group = 'science';
      } else if (/(history|econ|business|geog|psych|politic|philos|social|역사|경제|경영|지리|심리|정치)/i.test(nameLower)) {
        group = 'humanities';
      } else if (/(english|korean|lit|lang|chinese|spanish|french|japanese|국어|영어|문학|언어)/i.test(nameLower)) {
        group = 'language';
      } else {
        group = 'custom';
      }
    }

    if (group === 'math') {
      return {
        group: 'math',
        fullTitle,
        groupLabel: 'IB Mathematics (AA/AI)',
        strategySummary: 'Paper 1(No GDC)·Paper 2(GDC) 구분 · Show that 유도·Hence 계단식 연결·AO 기준 Markscheme 피드백',
        suggestions: [
          '이 개념으로 [Paper 1: No GDC] Show that 유도 + Hence 연결 문제를 내줘',
          '핵심 공식의 논리적 유도 과정과 Markscheme 필수 단계를 설명해 줘',
          '[Paper 2: GDC Required]에서 3 s.f. 및 범위 조건 감점을 피하는 팁을 알려줘',
        ],
      };
    }

    if (group === 'science') {
      return {
        group: 'science',
        fullTitle,
        groupLabel: 'IB Sciences (개정 체제)',
        strategySummary: 'Paper 1B(실험 데이터·그래프·불확도/오차)·Paper 2 통합 서술형·SI 단위/유효숫자·플래시카드 특화',
        suggestions: [
          '개정 Paper 1B 스타일로 그래프 해석과 불확도(Uncertainty)·오차 원인을 분석해 줘',
          'Paper 2 통합 서술형에서 Markscheme 필수 영문 키워드를 뽑아줘',
          '핵심 법칙 유도와 단위·유효숫자 주의점을 플래시카드로 정리해 줘',
        ],
      };
    }

    if (group === 'humanities') {
      return {
        group: 'humanities',
        fullTitle,
        groupLabel: 'IB Individuals & Societies',
        strategySummary: 'Paper 1 OPVL 사료 분석·Historiography(관점 대립)·To what extent 에세이 설계·AO3 평가 특화',
        suggestions: [
          '이 자료를 Paper 1 OPVL(Origin, Purpose, Value, Limitation)로 분석해 줘',
          '역사가들의 관점 대립(Historiography)을 넣어 To what extent 에세이 아웃라인을 짜줘',
          '사건의 Long-term, Short-term, Immediate causes와 AO3 평가 포인트를 정리해 줘',
        ],
      };
    }

    if (group === 'language') {
      return {
        group: 'language',
        fullTitle,
        groupLabel: 'IB Language & Literature',
        strategySummary: 'Paper 1 Authorial Choices(표현 기법)의 독자 효과 분석·줄거리 요약 배제·원문 어휘/구문 특화',
        suggestions: [
          '줄거리 요약 말고 작가의 Authorial choices가 독자에게 미치는 효과를 분석해 줘',
          '원문에서 어조(Tone)와 상징을 만드는 핵심 영문 어휘·구문을 뽑아줘',
          'Paper 1 Criterion A/B 만점 기준에 맞춘 분석 문단 구조를 잡아줘',
        ],
      };
    }

    return {
      group: 'custom',
      fullTitle,
      groupLabel: `IB ${subj.name} (AO·Paper 자동 최적화)`,
      strategySummary: `${fullTitle}의 공식 IB 평가 목표(AO1~AO4) 및 최신 Paper 출제 경향에 맞춰 AI가 자동 최적화합니다`,
      suggestions: [
        `${fullTitle}의 IB Assessment Objectives(AO)에 맞춰 이 자료의 핵심을 구조화해 줘`,
        '이 주제에서 Markscheme 고득점을 위한 영문 용어와 Command Terms 전략을 알려줘',
        '최신 IB 출제 경향에 맞춘 Evaluate / To what extent 심화 질문을 만들어줘',
      ],
    };
  }

  const ALLOWED_GEMINI_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
  ]);

  function sanitizeApiKey(key) {
    return String(key || '').replace(/\s+/g, '').trim();
  }

  const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  const FALLBACK_503_MODEL = 'gemini-3.5-flash-lite';

  function sanitizeModelName(model) {
    return String(model || DEFAULT_MODEL)
      .trim()
      .replace(/^models\//i, '')
      .replace(/\s+/g, '');
  }

  /**
   * Normalizes browser-detected MIME types to exact Gemini API accepted formats.
   * Returns null for unsupported types (e.g. application/octet-stream, .hwp, .docx)
   * so they can be safely filtered out or text-extracted before sending.
   */
  function normalizeGeminiMimeType(rawMime, fileName) {
    const m = String(rawMime || '').toLowerCase().trim().split(';')[0];
    const ext = String(fileName || '').toLowerCase();

    // Explicitly reject known unsupported document formats even if MIME is ambiguous
    if (/\.(hwp|hwpx|docx?|xlsx?|pptx?|zip|rar|7z|exe)$/i.test(ext)) {
      return null;
    }

    if (m === 'image/jpg' || m === 'image/pjpeg' || m === 'image/jpeg') return 'image/jpeg';
    if (m === 'image/png' || m === 'image/x-png') return 'image/png';
    if (m === 'image/webp') return 'image/webp';
    if (m === 'image/heic') return 'image/heic';
    if (m === 'image/heif') return 'image/heif';
    if (m === 'application/pdf' || m === 'application/x-pdf' || m === 'text/pdf') return 'application/pdf';

    // Fallback to filename extension when browser reports empty or generic MIME
    if (!m || m === 'application/octet-stream') {
      if (/\.pdf$/i.test(ext)) return 'application/pdf';
      if (/\.(jpe?g)$/i.test(ext)) return 'image/jpeg';
      if (/\.png$/i.test(ext)) return 'image/png';
      if (/\.webp$/i.test(ext)) return 'image/webp';
      if (/\.heic$/i.test(ext)) return 'image/heic';
      if (/\.heif$/i.test(ext)) return 'image/heif';
      return null;
    }

    return ALLOWED_GEMINI_MIMES.has(m) ? m : null;
  }

  function isPlainTextAttachment(attachment) {
    const m = String(attachment?.type || '').toLowerCase();
    const ext = String(attachment?.name || '').toLowerCase();
    return m.startsWith('text/') || /\.(txt|md|csv|json)$/i.test(ext);
  }

  async function extractPlainTextFromAttachment(attachment) {
    try {
      if (attachment.blob instanceof Blob) {
        return (await attachment.blob.text()).trim();
      }
      if (attachment.dataUrl) {
        const base64 = stripBase64Prefix(attachment.dataUrl);
        if (!base64) return '';
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8').decode(bytes).trim();
      }
    } catch (_) {}
    return '';
  }

  function dataUrlToBlob(dataUrl, fallbackType, fileName) {
    const commaIdx = dataUrl.indexOf(',');
    const meta = commaIdx !== -1 ? dataUrl.slice(0, commaIdx) : '';
    const mimeMatch = meta.match(/data:([^;]+);/);
    const rawMime = (mimeMatch && mimeMatch[1]) || fallbackType || '';
    const mimeType = normalizeGeminiMimeType(rawMime, fileName);
    if (!mimeType) return null;
    const base64 = stripBase64Prefix(dataUrl);
    if (!base64) return null;
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx !== -1 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(reader.error || new Error('파일 인코딩 실패'));
      reader.readAsDataURL(blob);
    });
  }

  function stripBase64Prefix(raw) {
    return String(raw || '')
      .replace(/^data:[^;]+;base64,/i, '')
      .replace(/\s+/g, '')
      .trim();
  }

  function sanitizeGenerationConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return null;
    const clean = {};
    if (typeof cfg.temperature === 'number' && Number.isFinite(cfg.temperature)) {
      clean.temperature = cfg.temperature;
    }
    if (typeof cfg.maxOutputTokens === 'number' && Number.isFinite(cfg.maxOutputTokens) && cfg.maxOutputTokens > 0) {
      clean.maxOutputTokens = Math.floor(cfg.maxOutputTokens);
    }
    if (typeof cfg.responseMimeType === 'string' && cfg.responseMimeType.trim()) {
      clean.responseMimeType = cfg.responseMimeType.trim();
    }
    return Object.keys(clean).length > 0 ? clean : null;
  }

  function formatApiErrorDetails(errorObj) {
    if (!errorObj || !Array.isArray(errorObj.details) || errorObj.details.length === 0) {
      return '';
    }
    const items = [];
    for (const d of errorObj.details) {
      if (!d || typeof d !== 'object') continue;
      if (Array.isArray(d.fieldViolations)) {
        for (const fv of d.fieldViolations) {
          const field = fv.field ? `[필드: ${fv.field}] ` : '';
          const desc = fv.description || '';
          if (field || desc) items.push(`${field}${desc}`.trim());
        }
      }
      if (Array.isArray(d.violations)) {
        for (const v of d.violations) {
          const subj = v.subject ? `[대상: ${v.subject}] ` : '';
          const desc = v.description || '';
          if (subj || desc) items.push(`${subj}${desc}`.trim());
        }
      }
      if (d.reason) {
        items.push(`reason=${d.reason}`);
      }
      if (d.metadata && typeof d.metadata === 'object') {
        const metaStr = Object.entries(d.metadata)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ');
        if (metaStr) items.push(metaStr);
      }
    }
    return items.length > 0 ? items.join(' | ') : JSON.stringify(errorObj.details);
  }

  async function attachmentToInlinePart(attachment) {
    if (!attachment) return null;
    const mimeType = normalizeGeminiMimeType(
      attachment.type || (attachment.blob && attachment.blob.type),
      attachment.name
    );
    if (!mimeType) return null;

    if (attachment.dataUrl) {
      const base64 = stripBase64Prefix(attachment.dataUrl);
      if (!base64) return null;
      return {
        inlineData: {
          mimeType,
          data: base64,
        },
      };
    }
    if (attachment.blob instanceof Blob) {
      const base64 = stripBase64Prefix(await blobToBase64(attachment.blob));
      if (!base64) return null;
      return {
        inlineData: {
          mimeType,
          data: base64,
        },
      };
    }
    return null;
  }

  async function waitForGeminiFileActive(fileName, apiKey, onProgress) {
    const cleanKey = sanitizeApiKey(apiKey);
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
      const res = await fetch(
        `${FILE_API_BASE}/${fileName}?key=${encodeURIComponent(cleanKey)}`
      );
      if (res.ok) {
        const info = await res.json().catch(() => ({}));
        if (info.state === 'ACTIVE') return info;
        if (info.state === 'FAILED') {
          throw new Error('Gemini File API에서 대용량 PDF 처리에 실패했습니다 (state=FAILED).');
        }
      }
      if (typeof onProgress === 'function') {
        onProgress(`Gemini 서버에서 대용량 PDF 처리 대기 중 (ACTIVE 확인 ${i + 1}/${maxAttempts})...`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error('Gemini File API 파일 처리 시간이 초과되었습니다(ACTIVE 미도달). 잠시 후 다시 시도해 주세요.');
  }

  /**
   * Uploads a large file (>20MB) via Gemini File API Resumable Upload protocol
   * and caches its fileUri on the attachment (valid ~46h).
   */
  async function uploadFileToGemini(attachment, apiKey, onProgress) {
    const cleanKey = sanitizeApiKey(apiKey);
    const keyFingerprint = cleanKey.slice(-6);

    // Reuse valid cached fileUri ONLY if uploaded with the same API key & not expired
    if (
      attachment.geminiFile &&
      attachment.geminiFile.uri &&
      attachment.geminiFile.keyFingerprint === keyFingerprint &&
      attachment.geminiFile.expiresAt &&
      Date.now() < attachment.geminiFile.expiresAt
    ) {
      return {
        fileData: {
          mimeType: attachment.geminiFile.mimeType || attachment.type || 'application/pdf',
          fileUri: attachment.geminiFile.uri,
        },
      };
    }

    const mimeType = normalizeGeminiMimeType(
      attachment.type || (attachment.blob && attachment.blob.type),
      attachment.name
    );
    if (!mimeType) return null;

    const blob =
      attachment.blob instanceof Blob
        ? attachment.blob
        : attachment.dataUrl
          ? dataUrlToBlob(attachment.dataUrl, attachment.type, attachment.name)
          : null;

    if (!blob) {
      throw new Error(`파일 데이터를 읽을 수 없습니다: ${attachment.name}`);
    }

    const sizeMB = (blob.size / (1024 * 1024)).toFixed(1);

    if (typeof onProgress === 'function') {
      onProgress(`대용량 파일(${sizeMB} MB)을 Gemini File API로 업로드 중...`);
    }

    // Step 1: Initiate resumable upload session
    const startRes = await fetch(
      `${FILE_UPLOAD_BASE}?key=${encodeURIComponent(cleanKey)}`,
      {
        method: 'POST',
        headers: {
          'X-Goog-Upload-Protocol': 'resumable',
          'X-Goog-Upload-Command': 'start',
          'X-Goog-Upload-Header-Content-Length': String(blob.size),
          'X-Goog-Upload-Header-Content-Type': mimeType,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          file: { display_name: attachment.name || 'study-material.pdf' },
        }),
      }
    );

    if (!startRes.ok) {
      const errData = await startRes.json().catch(() => ({}));
      throw new Error(
        `Gemini File API 업로드 시작 실패 (${startRes.status}): ${errData?.error?.message || 'API 키 또는 파일 형식을 확인해 주세요.'}`
      );
    }

    const uploadUrl = startRes.headers.get('x-goog-upload-url');
    if (!uploadUrl) {
      throw new Error('Gemini File API 업로드 URL을 받지 못했습니다.');
    }

    // Step 2: Upload binary bytes & finalize
    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize',
        'Content-Type': mimeType,
      },
      body: blob,
    });

    if (!uploadRes.ok) {
      const errData = await uploadRes.json().catch(() => ({}));
      throw new Error(
        `Gemini File API 파일 전송 실패 (${uploadRes.status}): ${errData?.error?.message || ''}`
      );
    }

    const uploadJson = await uploadRes.json().catch(() => ({}));
    let fileInfo = uploadJson.file || uploadJson;

    if (!fileInfo || !fileInfo.uri) {
      throw new Error('Gemini File API에서 유효한 fileUri를 반환하지 않았습니다.');
    }

    // Step 3: Strictly wait until file state === 'ACTIVE' before using fileUri
    if (fileInfo.state !== 'ACTIVE' && fileInfo.name) {
      const activeInfo = await waitForGeminiFileActive(fileInfo.name, cleanKey, onProgress);
      if (activeInfo && activeInfo.uri) {
        fileInfo = activeInfo;
      }
    }

    // Cache fileUri for 46 hours tied to this API key fingerprint
    attachment.geminiFile = {
      uri: fileInfo.uri,
      name: fileInfo.name || '',
      mimeType: fileInfo.mimeType || mimeType,
      keyFingerprint,
      expiresAt: Date.now() + 46 * 60 * 60 * 1000,
    };

    return {
      fileData: {
        mimeType: attachment.geminiFile.mimeType,
        fileUri: attachment.geminiFile.uri,
      },
    };
  }

  async function attachmentToArrayBuffer(attachment) {
    if (attachment.blob instanceof Blob) {
      return attachment.blob.arrayBuffer();
    }
    if (attachment.dataUrl) {
      const base64 = stripBase64Prefix(attachment.dataUrl);
      if (!base64) return null;
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }
    return null;
  }

  /**
   * Validates that a PDF attachment is non-empty and has a valid %PDF- header
   * before sending to Gemini API.
   */
  async function validatePdfAttachment(attachment) {
    let headerBytes = null;
    let totalSize = 0;

    if (attachment.blob instanceof Blob) {
      totalSize = attachment.blob.size;
      if (totalSize < 8) {
        throw new Error(`PDF 파일이 비어 있거나 손상되었습니다: ${attachment.name}`);
      }
      const sliceBuf = await attachment.blob.slice(0, 16).arrayBuffer();
      headerBytes = new Uint8Array(sliceBuf);
    } else if (attachment.dataUrl) {
      const base64 = stripBase64Prefix(attachment.dataUrl);
      if (!base64 || base64.length < 12) {
        throw new Error(`PDF Base64 데이터가 비어 있거나 손상되었습니다: ${attachment.name}`);
      }
      totalSize = Math.floor((base64.length * 3) / 4);
      try {
        const sampleBin = atob(base64.slice(0, 24));
        headerBytes = new Uint8Array(sampleBin.length);
        for (let i = 0; i < sampleBin.length; i++) headerBytes[i] = sampleBin.charCodeAt(i);
      } catch (_) {
        throw new Error(`PDF Base64 인코딩이 손상되었습니다. 파일을 삭제 후 다시 업로드해 주세요: ${attachment.name}`);
      }
    } else {
      throw new Error(`PDF 파일 데이터를 찾을 수 없습니다: ${attachment.name}`);
    }

    const headerStr = String.fromCharCode(...headerBytes);
    if (!headerStr.includes('%PDF-')) {
      throw new Error(
        `유효한 PDF 형식이 아닙니다(깨진 PDF이거나 확장자만 .pdf인 파일): ${attachment.name}`
      );
    }
    return totalSize;
  }

  /**
   * Fallback: Extracts text from a PDF using pdf.js (CDN) when binary PDF
   * transmission fails with 400 INVALID_ARGUMENT.
   */
  async function extractPdfTextWithPdfJs(attachment, onProgress) {
    if (attachment.extractedText && attachment.extractedText.trim()) {
      return attachment.extractedText;
    }

    if (!global.pdfjsLib || typeof global.pdfjsLib.getDocument !== 'function') {
      throw new Error('pdf.js 라이브러리가 로드되지 않아 PDF 텍스트를 추출할 수 없습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.');
    }

    const buffer = await attachmentToArrayBuffer(attachment);
    if (!buffer || buffer.byteLength === 0) {
      throw new Error(`PDF 데이터를 읽을 수 없습니다: ${attachment.name}`);
    }

    if (typeof onProgress === 'function') {
      onProgress(`PDF 직접 전송 오류(400) 감지 → pdf.js로 텍스트 추출 중... (${attachment.name})`);
    }

    const loadingTask = global.pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages || 0;

    let fullText = '';
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (typeof onProgress === 'function' && (pageNum === 1 || pageNum % 5 === 0 || pageNum === totalPages)) {
        onProgress(`PDF 텍스트 자동 추출 중... (${pageNum} / ${totalPages} 페이지 · ${attachment.name})`);
      }
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageStr = (textContent.items || [])
        .map((item) => item.str || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (pageStr) {
        fullText += `\n--- [Page ${pageNum}] ---\n${pageStr}\n`;
      }

      if (fullText.length >= MAX_PDF_EXTRACTED_CHARS) {
        fullText =
          fullText.slice(0, MAX_PDF_EXTRACTED_CHARS) +
          `\n\n[안내: 전체 ${totalPages}페이지 중 토큰 한도 내에서 ${pageNum}페이지까지 추출되었습니다.]`;
        break;
      }
    }

    const cleaned = fullText.trim();
    if (!cleaned) {
      throw new Error(
        `PDF("${attachment.name}")에서 선택 가능한 텍스트를 찾을 수 없습니다(스캔 이미지 전용 PDF이거나 암호화된 PDF). 교과서 페이지를 이미지(JPG/PNG)로 캡처해 업로드해 주세요.`
      );
    }

    attachment.extractedText = cleaned;
    return cleaned;
  }

  async function buildMaterialParts(note, subject, apiKey, onProgress, options) {
    const opts = options || {};
    const forcePdfTextMode = Boolean(opts.forcePdfTextMode);
    const parts = [];
    const isGen = isGeneralTrackActive();
    const profile = resolveIBProfile(subject);

    let textContext = isGen
      ? `[과목 및 이수 구분]: ${(subject && subject.name) || '일반과정 과목'} (${(subject && subject.level) || '일반선택'})\n[학습 노트 제목]: ${note.title || '제목 없음'}\n`
      : `[IB 과목 및 레벨]: ${profile.fullTitle} (${profile.groupLabel})\n[학습 노트 제목]: ${note.title || '제목 없음'}\n`;
    if (note.unitTag) {
      textContext += isGen ? `[단원 / 학기]: ${note.unitTag}\n` : `[Syllabus Topic / Paper]: ${note.unitTag}\n`;
    }
    if (note.content && note.content.trim()) {
      textContext += `\n[학생이 입력한 학습 노트 / 원문 발췌]\n${note.content.trim()}\n`;
    }

    const attachments = Array.isArray(note.attachments) ? note.attachments : [];
    let inlineTotalBytes = new Blob([textContext]).size;

    if (attachments.length > 0) {
      textContext += `\n[첨부된 학습 자료 파일 (${attachments.length}개 — 영문 교재/슬라이드/워크시트/기출문제)]: ${attachments
        .map((a) => a.name)
        .join(', ')}\n`;
    }

    parts.push({ text: textContext });

    let validAttachedCount = 0;
    const skippedFiles = [];

    for (const file of attachments) {
      const normalizedMime = normalizeGeminiMimeType(
        file.type || (file.blob && file.blob.type),
        file.name
      );

      // Extract plain text for .txt/.md/.csv; safely skip unsupported formats (.hwp, .docx, octet-stream)
      if (!normalizedMime) {
        if (isPlainTextAttachment(file)) {
          const extracted = await extractPlainTextFromAttachment(file);
          if (extracted) {
            parts.push({ text: `\n[첨부 텍스트 파일: ${file.name}]\n${extracted}` });
            validAttachedCount++;
          }
        } else {
          skippedFiles.push(file.name || file.type || '미지원 파일');
        }
        continue;
      }

      // PDF pre-validation & optional pdf.js text extraction fallback mode
      if (normalizedMime === 'application/pdf') {
        await validatePdfAttachment(file);

        if (forcePdfTextMode) {
          const extractedPdfText = await extractPdfTextWithPdfJs(file, onProgress);
          parts.push({
            text: `\n[PDF 텍스트 자동 추출 내용: ${file.name}]\n${extractedPdfText}`,
          });
          validAttachedCount++;
          continue;
        }
      }

      const fileSize = file.size || (file.blob ? file.blob.size : 0);
      const useFileApi =
        fileSize > INLINE_FILE_LIMIT_BYTES ||
        inlineTotalBytes + fileSize > MAX_TOTAL_INLINE_BYTES;

      if (useFileApi) {
        const filePart = await uploadFileToGemini(file, apiKey, onProgress);
        if (filePart) {
          parts.push(filePart);
          validAttachedCount++;
        }
      } else {
        inlineTotalBytes += fileSize;
        const inlinePart = await attachmentToInlinePart(file);
        if (inlinePart) {
          parts.push(inlinePart);
          validAttachedCount++;
        }
      }
    }

    if (skippedFiles.length > 0) {
      console.warn('[StudyMate] Gemini 미지원 형식 파일 전송 제외:', skippedFiles);
    }

    const hasText = Boolean(note.content && note.content.trim());
    if (!hasText && validAttachedCount === 0) {
      if (skippedFiles.length > 0) {
        throw new Error(
          `첨부된 파일(${skippedFiles.join(', ')})은 Gemini API가 직접 지원하지 않는 형식입니다. JPG/PNG 이미지 또는 PDF로 변환하거나 본문에 텍스트를 입력해 주세요.`
        );
      }
      throw new Error('먼저 학습 노트 본문을 입력하거나 이미지/PDF 학습 자료를 업로드해 주세요.');
    }

    return parts;
  }

  function hasPdfAttachment(note) {
    return (note?.attachments || []).some((f) => {
      const mime = normalizeGeminiMimeType(f.type || (f.blob && f.blob.type), f.name);
      return mime === 'application/pdf';
    });
  }

  /**
   * Executes a Gemini task and automatically falls back to pdf.js pure-text extraction
   * if binary PDF transmission returns 400 INVALID_ARGUMENT.
   */
  async function runWithPdfFallback(note, onProgress, runner) {
    try {
      return await runner(false);
    } catch (err) {
      const msg = String(err?.message || '');
      const is400 = /\(400\b|INVALID_ARGUMENT/i.test(msg) && !/API key|API_KEY_INVALID/i.test(msg);
      if (is400 && hasPdfAttachment(note)) {
        console.warn('[StudyMate] PDF 바이너리 전송 400 오류 감지 → pdf.js 텍스트 추출 폴백으로 자동 재시도합니다.');
        if (typeof onProgress === 'function') {
          onProgress('PDF 직접 전송에서 400 오류가 발생해 pdf.js 텍스트 추출 모드로 자동 재시도합니다...');
        }
        return await runner(true);
      }
      throw err;
    }
  }

  // Serialized async wrapper for Gemini calls (ensures safe promise chaining)
  let _geminiQueue = Promise.resolve();
  function enqueueRequest(taskFn) {
    const next = _geminiQueue.then(() => taskFn(), () => taskFn());
    _geminiQueue = next.catch(() => {});
    return next;
  }

  async function callGemini({ apiKey, model, systemInstruction, contents, generationConfig }) {
    const cleanKey = sanitizeApiKey(apiKey);
    if (!cleanKey) {
      throw new Error('Gemini API Key가 설정되지 않았습니다. 우측 상단 [API 키 설정]에서 키를 입력해 주세요.');
    }

    const activeModel = sanitizeModelName(model);
    if (!activeModel) {
      throw new Error('사용할 Gemini 모델명이 비어 있습니다. 설정에서 모델을 선택해 주세요.');
    }

    // Strictly sanitize contents/parts so empty text or invalid inlineData/fileData never get sent
    const sanitizedContents = (Array.isArray(contents) ? contents : [])
      .map((turn) => {
        const validParts = [];
        for (const p of Array.isArray(turn.parts) ? turn.parts : []) {
          if (!p || typeof p !== 'object') continue;
          if (typeof p.text === 'string') {
            if (p.text.trim().length > 0) {
              validParts.push({ text: p.text });
            }
          } else if (p.inlineData && typeof p.inlineData === 'object') {
            const cleanData = stripBase64Prefix(p.inlineData.data);
            const cleanMime = p.inlineData.mimeType
              ? normalizeGeminiMimeType(p.inlineData.mimeType, '')
              : '';
            if (cleanMime && cleanData) {
              validParts.push({ inlineData: { mimeType: cleanMime, data: cleanData } });
            }
          } else if (p.fileData && typeof p.fileData === 'object') {
            const uri = String(p.fileData.fileUri || '').trim();
            const cleanMime = p.fileData.mimeType
              ? normalizeGeminiMimeType(p.fileData.mimeType, '')
              : '';
            if (cleanMime && /^https:\/\//i.test(uri)) {
              validParts.push({ fileData: { mimeType: cleanMime, fileUri: uri } });
            }
          }
        }
        return { role: turn.role === 'model' ? 'model' : 'user', parts: validParts };
      })
      .filter((turn) => turn.parts.length > 0);

    if (sanitizedContents.length === 0) {
      throw new Error('전송할 학습 내용이나 첨부 파일이 비어 있습니다. 텍스트를 입력하거나 파일을 업로드해 주세요.');
    }

    const url = `${API_BASE}/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(
      cleanKey
    )}`;

    function isGeneralTrackActive() {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      return Boolean(StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general');
    }

    function getDifficultyDirective() {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const level = StorageRef && typeof StorageRef.getDifficulty === 'function' ? StorageRef.getDifficulty() : 'standard';
      if (isGeneralTrackActive()) {
        if (level === 'basic') {
          return '\n\n[학습 및 출제 난이도: 기본 (개념 확인)]\n- 2022 개정 교육과정 핵심 정의·기본 공식·필수 교과 개념 이해에 초점을 맞추세요.\n- 직관적인 예시와 단계별 친절한 해설을 제공하고, 문제 출제 시 내신 기본~중하 개념 확인형 수준으로 구성하세요.\n- 절대 IB 과정 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점 등)를 언급하지 마세요.';
        }
        if (level === 'advanced') {
          return '\n\n[학습 및 출제 난이도: 심화 (킬러 · 1등급 수준)]\n- 고난도 복합 추론, 예외 조건, 매력적인 오답 선지, 수능 1등급 및 내신 최상위권 킬러 수준의 사고력을 요구하세요.\n- 해설은 엄밀한 논리 전개, 서술형 감점 유발 포인트, 대안 풀이까지 심층적으로 제공하세요.\n- 절대 IB 과정 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점 등)를 언급하지 마세요.';
        }
        return '\n\n[학습 및 출제 난이도: 표준 (실전 대비)]\n- 국내 고교 내신 지필 및 학력평가·수능 실전 수준에 맞춰 개념 적용과 자료 해석을 균형 있게 구성하고 명확한 채점 기준 해설을 제공하세요.\n- 절대 IB 과정 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점 등)를 언급하지 마세요.';
      }
      if (level === 'basic') {
        return '\n\n[학습 및 출제 난이도: 기본 (개념 확인)]\n- 핵심 정의·기본 공식·필수 용어 이해에 초점을 맞추세요.\n- 직관적인 예시와 단계별 친절한 해설을 제공하고, 문제 출제 시 기본 개념 확인형(AO1) 수준으로 구성하세요.';
      }
      if (level === 'advanced') {
        return '\n\n[학습 및 출제 난이도: 심화 (킬러 · 7점 수준)]\n- 고난도 복합 추론, 예외 조건, 함정 선지, IB 7점 만점 수준의 사고력을 요구하세요.\n- 해설은 엄밀한 논리 전개, 감점 유발 포인트, 대안 풀이 및 반론·한계 평가까지 심층적으로 제공하세요.';
      }
      return '\n\n[학습 및 출제 난이도: 표준 (실전 대비)]\n- 실제 시험(IB Paper 표준) 수준에 맞춰 개념 적용(AO2)과 분석(AO3)을 균형 있게 구성하고 명확한 채점 기준 해설을 제공하세요.';
    }

    const body = { contents: sanitizedContents };
    if (systemInstruction && String(systemInstruction).trim()) {
      const combinedInstruction = `${String(systemInstruction).trim()}${getDifficultyDirective()}`;
      body.systemInstruction = {
        parts: [{ text: combinedInstruction }],
      };
    }

    // Only keep universally supported standard generationConfig fields
    const cleanGenConfig = sanitizeGenerationConfig(generationConfig);
    if (cleanGenConfig) {
      body.generationConfig = cleanGenConfig;
    }

    async function executeRequest(reqBody, targetModel) {
      const m = sanitizeModelName(targetModel || activeModel);
      const reqUrl = `${API_BASE}/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(
        cleanKey
      )}`;
      let res;
      try {
        res = await fetch(reqUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody),
        });
      } catch (_) {
        throw new Error('네트워크 오류가 발생했습니다. 인터넷 연결 상태를 확인한 뒤 다시 시도해 주세요.');
      }
      const json = await res.json().catch(() => ({}));
      return { response: res, data: json, usedModel: m };
    }

    let currentModel = activeModel;
    let { response, data, usedModel } = await executeRequest(body, currentModel);
    currentModel = usedModel;

    // Auto-retry & fallback on 503 (Server Overloaded):
    // Wait briefly and reroute to gemini-3.5-flash-lite if needed
    if (!response.ok && response.status === 503) {
      const retryDelays = [1500, 3000];
      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        const nextModel =
          currentModel !== FALLBACK_503_MODEL ? FALLBACK_503_MODEL : currentModel;
        console.warn(
          `[StudyMate] 503 서버 혼잡 감지 → ${retryDelays[attempt] / 1000}초 후 ${nextModel}로 자동 재시도 (${attempt + 1}/${retryDelays.length})`
        );
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        const retryRes = await executeRequest(body, nextModel);
        response = retryRes.response;
        data = retryRes.data;
        currentModel = retryRes.usedModel;
        if (response.ok || response.status !== 503) break;
      }
    }

    // Fallback: Some preview/older models reject top-level systemInstruction with 400 INVALID_ARGUMENT.
    // Retry once by folding systemInstruction into the first user turn's parts.
    if (!response.ok && response.status === 400 && body.systemInstruction) {
      const errMsg = String(data?.error?.message || '');
      if (!/API key|API_KEY_INVALID/i.test(errMsg)) {
        const foldedContents = sanitizedContents.map((t, i) => {
          if (i === 0 && t.role === 'user') {
            return {
              role: 'user',
              parts: [
                { text: `[System Instructions]\n${String(systemInstruction).trim()}\n\n[User Request]` },
                ...t.parts,
              ],
            };
          }
          return t;
        });
        const retryBody = { contents: foldedContents };
        if (body.generationConfig) retryBody.generationConfig = body.generationConfig;
        const retryResult = await executeRequest(retryBody, currentModel);
        if (retryResult.response.ok) {
          response = retryResult.response;
          data = retryResult.data;
        }
      }
    }

    const StorageRef = global.StudyApp && global.StudyApp.Storage;

    if (!response.ok) {
      const requestSummary = {
        model: activeModel,
        hasSystemInstruction: Boolean(body.systemInstruction),
        generationConfig: body.generationConfig || null,
        turns: sanitizedContents.map((t) => ({
          role: t.role,
          parts: t.parts.map((p) =>
            p.text
              ? { type: 'text', length: p.text.length }
              : p.inlineData
                ? { type: 'inlineData', mimeType: p.inlineData.mimeType, base64Length: p.inlineData.data.length }
                : { type: 'fileData', mimeType: p.fileData.mimeType, fileUri: p.fileData.fileUri }
          ),
        })),
      };

      // Log complete readable JSON for exact debugging in DevTools Console
      console.error(
        '[StudyMate Gemini API Error]',
        JSON.stringify(
          {
            status: response.status,
            statusText: response.statusText,
            errorResponse: data,
            requestSummary,
          },
          null,
          2
        )
      );

      const apiMsg = data?.error?.message || '';
      const apiStatus = data?.error?.status || '';
      const detailsText = formatApiErrorDetails(data?.error);
      const partDiag = sanitizedContents
        .flatMap((t) => t.parts)
        .map((p) => (p.text ? 'text' : p.inlineData ? `inline:${p.inlineData.mimeType}` : `file:${p.fileData.mimeType}`))
        .join(', ');
      const fullReason = detailsText
        ? `${apiMsg} | 상세: ${detailsText}`
        : apiMsg || JSON.stringify(data || {});

      if (response.status === 429) {
        const isDaily = /(day|daily|rpd|per_day)/i.test(fullReason);
        if (StorageRef && typeof StorageRef.recordApiUsage === 'function') {
          StorageRef.recordApiUsage({
            rateLimited: true,
            rateLimitType: isDaily ? 'rpd' : 'rpm',
            countRequest: false,
          });
        }
        throw new Error(
          `요청 한도 초과 (429): ${isDaily ? '일일 무료 한도에 도달했습니다.' : '분당 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'}${fullReason ? ` [${fullReason}]` : ''}`
        );
      }

      if (response.status === 400) {
        const detail = fullReason || '알 수 없는 요청 형식 오류';
        if (/API key|API_KEY_INVALID/i.test(detail)) {
          throw new Error(`잘못된 API Key입니다 (400). 키를 다시 확인해 주세요. [원인: ${detail}]`);
        }
        if (/mime|unsupported|format|decode|image|pdf/i.test(detail)) {
          throw new Error(`지원하지 않거나 손상된 파일 형식입니다 (400). [원인: ${detail}] (모델: ${activeModel}, 파트: ${partDiag})`);
        }
        if (/size|large|token|limit|exceed/i.test(detail)) {
          throw new Error(`요청 용량 또는 토큰 한도를 초과했습니다 (400). [원인: ${detail}] (모델: ${activeModel}, 파트: ${partDiag})`);
        }
        throw new Error(
          `요청 오류 (400 ${apiStatus || 'INVALID_ARGUMENT'}): ${detail} (모델: ${activeModel}, 파트: ${partDiag})`
        );
      }

      if (response.status === 403) {
        throw new Error(`API Key 권한이 거부되었습니다 (403). ${fullReason ? `[원인: ${fullReason}]` : ''}`);
      }
      if (response.status === 404) {
        throw new Error(`선택한 모델(${currentModel})을 찾을 수 없습니다 (404). 설정에서 gemini-3.5-flash-lite 또는 다른 모델로 변경해 주세요.${fullReason ? ` [${fullReason}]` : ''}`);
      }
      if (response.status === 503) {
        throw new Error(`Gemini 서버가 일시적으로 혼잡합니다 (503 · ${currentModel} 우회 재시도 실패). 잠시 후 다시 시도해 주세요.${fullReason ? ` [${fullReason}]` : ''}`);
      }
      throw new Error(fullReason ? `Gemini API 오류 (${response.status}): ${fullReason}` : `Gemini API 오류 (${response.status})`);
    }

    // Record successful API usage & token counts in localStorage
    if (StorageRef && typeof StorageRef.recordApiUsage === 'function') {
      StorageRef.recordApiUsage({
        usageMetadata: data.usageMetadata || null,
        rateLimited: false,
        countRequest: true,
      });
    }

    const candidate = data?.candidates?.[0];
    if (!candidate) {
      throw new Error('AI 응답을 받지 못했습니다. 안전 필터 또는 입력 내용을 확인해 주세요.');
    }

    const textParts = (candidate.content?.parts || [])
      .filter((p) => typeof p.text === 'string')
      .map((p) => p.text);

    if (textParts.length === 0) {
      throw new Error('AI 응답 텍스트가 비어 있습니다.');
    }

    return textParts.join('\n').trim();
  }

  function getCommonIBRules(profile) {
    return [
      `당신은 International Baccalaureate (IB) Diploma Programme **${profile.fullTitle}** 수석 채점관(Senior IB Examiner)이자 7점 대비 전문 튜터입니다.`,
      '실제 IB Assessment Objectives (AO1: Knowledge & Understanding, AO2: Application & Analysis, AO3: Synthesis & Evaluation, AO4: Use of Skills/Techniques)와 최신 IB 출제 경향(2025+ 개정 Syllabus 포함)을 철저히 반영하세요.',
      '[필수 병기 및 채점 기준 원칙]',
      '- 모든 핵심 개념은 **IB 공식 영문 전문 용어(English Terminology)**를 원문 그대로 병기하고, 바로 이어서 이해하기 쉬운 **한국어 해설**을 제공하세요.',
      '- 실제 IB 지시어(**Command Terms**: `Define`, `State`, `Explain`, `Derive`, `Show that`, `Hence`, `Compare and contrast`, `Evaluate`, `Discuss`, `To what extent` 등)와 각 지시어가 요구하는 AO 수준(단순 서술 vs 원인 분석 vs 한계·반론 평가)을 명확히 짚어주세요.',
      '- 업로드된 자료(영문 교재, 슬라이드, 워크시트, 기출문제)를 최우선 근거로 삼고, 가독성 높은 Markdown을 사용하세요.',
    ];
  }

  function getMathLatexRules() {
    return [
      '[수식(KaTeX) 작성 규칙]',
      '- 모든 수식, 변수, 물리량, 화학식 기호는 KaTeX 호환 표준 LaTeX(`$...$`, `$$...$$`)로 작성하세요.',
      '- 단위 및 수식 내 텍스트는 `\\text{...}`를 사용하세요 (예: `$9.81\\,\\text{m s}^{-2}$`).',
    ];
  }

  function getSummaryPrompt(subject) {
    const profile = resolveIBProfile(subject);
    const base = getCommonIBRules(profile);

    if (profile.group === 'math') {
      return [
        ...base,
        ...getMathLatexRules(),
        `\n[${profile.fullTitle} 최신 출제 경향 & AO 기반 요약 구조]`,
        '1. ## 1. Core Concepts, English Terminology & AO Mapping (핵심 개념·영문 용어 및 Command Terms: `Show that`, `Hence`, `Derive`, `Find` 요구 수준 정리)',
        '2. ## 2. Essential Formulas & Theorems (IB Formula Booklet 기준 필수 공식 및 정리 — KaTeX 블록 수식)',
        '3. ## 3. Logical Proof & Multi-Step Strategies (`Show that` 유도 논리 전개 + 이전 결과를 다음 단계로 연결하는 `Hence` 계단식 풀이 전략, 치환·부분적분·미분방정식 등)',
        '4. ## 4. [Paper 1: No GDC] vs [Paper 2: GDC Required] Strategy & Markscheme Pitfalls (M1/A1 감점 요인: $+C$ 누락, 정의역/범위, 3 significant figures 등)',
      ].join('\n');
    }

    if (profile.group === 'science') {
      return [
        ...base,
        ...getMathLatexRules(),
        `\n[${profile.fullTitle} 개정 IB Sciences 체제 & AO 기반 요약 구조]`,
        '1. ## 1. Core Laws, Definitions & Markscheme Keywords (AO1/AO2 핵심 법칙·정의, IB Markscheme 필수 영문 키워드 강조)',
        '2. ## 2. Formula Derivations & SI Units (핵심 공식 유도, 변수 및 SI 단위·유효숫자 주의점)',
        '3. ## 3. Revised Paper 1B Focus: Data, Graphs & Uncertainties (실험 데이터·그래프 기울기/절편 해석, Absolute/Percentage Uncertainty, Systematic vs Random Error 원인 분석)',
        '4. ## 4. Paper 2 Integrated Extended-Response Strategy (여러 단원 개념을 통합하는 서술형 접근법 및 자주 감점되는 포인트)',
        '5. ## 5. Concept Check Flashcards (개념 확인 플래시카드 표: `Command Term + Question | Markscheme Keywords & Korean Explanation` 5개)',
      ].join('\n');
    }

    if (profile.group === 'humanities') {
      return [
        ...base,
        `\n[${profile.fullTitle} IB Individuals & Societies AO 기반 요약 구조]`,
        '1. ## 1. Key English Terminology & Chronological Timeline (핵심 영문 용어 및 사건 연표 표)',
        '2. ## 2. Multi-Causal Analysis (AO1/AO2: **Long-term**, **Short-term**, **Immediate causes** 및 Consequences 구분)',
        '3. ## 3. Paper 1 Source Analysis — OPVL Framework (사료의 **Origin, Purpose, Value, Limitation**을 구체적 근거와 함께 분석)',
        '4. ## 4. Historiography & Paper 2 `To what extent` Essay Blueprint (AO3: 역사가/학파 간 관점 대립 **Historiography** 비교 및 `To what extent` / `Evaluate` 에세이 Thesis·반론·결론 설계)',
      ].join('\n');
    }

    if (profile.group === 'language') {
      return [
        ...base,
        `\n[${profile.fullTitle} IB Language & Literature AO 기반 요약 구조]`,
        '- 단순 줄거리 요약(Plot summary)을 지양하고, 반드시 **작가의 표현 기법(Authorial choices)이 독자에게 미치는 효과(Effect on the reader)** 중심으로 분석하세요.',
        '1. ## 1. Central Thesis, Purpose & Target Audience (지문의 핵심 메시지, 맥락, 목적 및 독자층)',
        '2. ## 2. Authorial Choices & Reader Effect Analysis (문학적·비문학적 장치, 어조, 구조, 수사적 기법 표: `Device & Quote | Authorial Choice | Effect on Reader`)',
        '3. ## 3. Key Original Vocabulary & Syntax (원문 핵심 영문 어휘·구문 및 뉘앙스 표)',
        '4. ## 4. Paper 1 Guided Textual Analysis Blueprint (Criterion A/B 만점용 Thesis Statement 및 분석 문단 설계)',
      ].join('\n');
    }

    return [
      ...base,
      ...getMathLatexRules(),
      `\n[${profile.fullTitle} 자동 인식 IB AO & 최신 출제 경향 요약 구조]`,
      `- 과목명("${subject.name}")과 레벨("${subject.level || 'HL/SL'}")에 해당하는 공식 IB Assessment Objectives(AO)와 최신 Paper 출제 경향(예: Biology Paper 1B 데이터/불확도, Economics 다이어그램/실제 사례/AO3 Evaluation, TOK Knowledge Questions & AOK/WOK 등)을 자동으로 식별해 적용하세요.`,
      '1. ## 1. Core Concepts, English Terminology & IB Assessment Objectives',
      '2. ## 2. Core Frameworks, Models or Formulas (해당 IB 과목의 핵심 이론/공식/분석 프레임워크)',
      '3. ## 3. Latest Paper Trends & Command Terms Strategy (Paper별 고득점 접근법 및 지시어 요구 수준)',
      '4. ## 4. Markscheme Keywords & Examiner Pitfalls (채점 기준 필수 키워드 및 감점 방지 체크포인트)',
    ].join('\n');
  }

  function getQuizSystemPrompt(subject, quizMode) {
    const profile = resolveIBProfile(subject);

    let compositionRule = '객관식(multiple_choice) 3문제와 주관식 단답/응용형(short_answer) 2문제, 총 5문제를 출제하세요.';
    if (quizMode === 'mc') {
      compositionRule = '모두 객관식(multiple_choice)으로 총 5문제를 출제하세요.';
    } else if (quizMode === 'short') {
      compositionRule = '모두 주관식 단답·계산·핵심 키워드형(short_answer)으로 총 5문제를 출제하세요.';
    }

    let groupSpecificQuizRule = '';
    if (profile.group === 'math') {
      groupSpecificQuizRule = [
        '- 모든 문제의 `paperTag`를 반드시 `"Paper 1: No GDC"` 또는 `"Paper 2: GDC Required"`로 명확히 구분하세요.',
        '- 최소 1문제 이상은 `Show that` 또는 `Derive` 유도 논리(중간 핵심 단계 확인) 문제를, 최소 1문제 이상은 이전 단계 결과를 다음 단계에 연결하는 `Hence` 계단식 연결 문제를 반드시 포함하세요.',
        '- 모든 수식은 KaTeX LaTeX(`$...$`, `$$...$$`)로 작성하고, JSON 문자열 내부 백슬래시는 이중 이스케이프(`\\\\frac`, `\\\\int`, `\\\\sqrt`)하세요.',
      ].join('\n');
    } else if (profile.group === 'science') {
      groupSpecificQuizRule = [
        '- 개정 IB Sciences 시험 체제를 반영하여, 반드시 **Paper 1B 스타일**(`paperTag: "Paper 1B: Data & Uncertainty"` — 실험 데이터·그래프 기울기/절편 해석, 불확도/오차 원인 분석) 문제와 **Paper 2 통합 서술형/응용 계산**(`paperTag: "Paper 2: Integrated"`) 문제를 모두 포함하세요.',
        '- `commandTerm`에 `Define`, `Explain`, `Derive`, `Deduce`, `Calculate`, `Evaluate` 등 실제 IB 지시어를 명시하고, SI 단위와 유효숫자(significant figures) 함정을 반영하세요.',
        '- 수식/화학식/단위는 KaTeX LaTeX(`$...$`)로 작성하고 JSON 내 이중 백슬래시(`\\\\Delta`, `\\\\text{m s}^{-2}`)를 지키세요.',
      ].join('\n');
    } else if (profile.group === 'humanities') {
      groupSpecificQuizRule = [
        '- 반드시 **Paper 1 사료 분석 OPVL**(`paperTag: "Paper 1: OPVL Source"`) 문항과, 역사가들의 관점 대립(**Historiography**)을 활용한 **Paper 2 `To what extent` 에세이 설계/평가**(`paperTag: "Paper 2: Historiography & Essay"`) 문항을 포함하세요.',
        '- `commandTerm`에 `Compare and contrast`, `Evaluate`, `Discuss`, `To what extent`, `Assess OPVL` 등 실제 IB 지시어를 명시하세요.',
      ].join('\n');
    } else if (profile.group === 'language') {
      groupSpecificQuizRule = [
        '- 단순 줄거리 요약이나 내용 일치 문제는 피하고, 모든 문제를 **Paper 1 스타일**(`paperTag: "Paper 1: Authorial Choices"`)로 출제하여 **작가의 표현 기법(Authorial choices: diction, metaphor, tone, structure, visual/rhetorical devices)이 독자에게 미치는 효과(Effect on the reader)**를 분석하게 하세요.',
        '- `commandTerm`에 `Analyze`, `Explain`, `Evaluate`, `Comment on` 등 IB 지시어를 명시하세요.',
      ].join('\n');
    } else {
      groupSpecificQuizRule = [
        `- 사용자가 추가한 IB 과목("${profile.fullTitle}")의 공식 Assessment Objectives(AO)와 최신 Paper 출제 경향을 스스로 인식하여 \`paperTag\`(예: \`"Paper 1B: Data"\`, \`"Paper 1: Essay"\`, \`"TOK Exhibition/Essay"\`)와 고품질 문제를 출제하세요.`,
        '- 해당 과목의 핵심 영문 전문 용어와 실제 IB Command Terms를 반드시 문제 앞에 명시하세요.',
      ].join('\n');
    }

    return [
      `당신은 IB Diploma Programme **${profile.fullTitle}** 공식 시험 출제위원이자 수석 채점관입니다.`,
      '업로드된 학습 자료(텍스트, 이미지, PDF)를 근거로 실제 IB 시험 평가 목표(AO)와 최신 출제 경향에 맞춘 5문제를 출제하세요.',
      compositionRule,
      groupSpecificQuizRule,
      '[IB 지시어(Command Terms) 및 Markscheme 피드백 필수 규칙]',
      '- 모든 문제의 `commandTerm` 필드에 실제 IB 지시어(예: `Show that`, `Hence, determine`, `Explain`, `Derive`, `Compare and contrast`, `Evaluate`, `To what extent`)를 정확히 적고, `question` 본문 앞에도 해당 지시어를 굵게 명시하세요.',
      '- `markschemeKeywords` 배열에 IB Markscheme에서 득점을 위해 반드시 들어가야 할 핵심 영문 키워드/개념 2~4개를 넣으세요.',
      '- `commandTermFeedback` 필드에 이 지시어가 요구하는 AO 답안 수준(예: 단순 정의(AO1)인지, 인과·원리 분석(AO2)인지, 한계·반론 포함 종합 평가(AO3)인지)과 채점 기준 충족 체크포인트를 한국어+영문 용어로 작성하세요.',
      '- 객관식(multiple_choice)은 options 길이 4, correctIndex(0~3), correctAnswer를 정확히 일치시키세요.',
      '- 주관식(short_answer)은 options [], correctIndex -1, acceptableAnswers에 허용 표기 변형 2~4개를 포함하세요.',
    ].join('\n');
  }

  function parseQuizJson(rawText) {
    let cleaned = rawText.trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

    try {
      return JSON.parse(cleaned);
    } catch (firstErr) {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start !== -1 && end > start) {
        const sub = cleaned.slice(start, end + 1);
        try {
          return JSON.parse(sub);
        } catch (_) {
          const repaired = sub.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
          return JSON.parse(repaired);
        }
      }
      throw firstErr;
    }
  }

  const MODEL_PRIORITY = [
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
    'gemini-3-pro-preview',
    'gemini-3.5-flash',
    'gemini-3.5-pro',
  ];

  async function fetchAvailableModels(apiKey) {
    const cleanKey = sanitizeApiKey(apiKey);
    if (!cleanKey) {
      throw new Error('API Key를 먼저 입력해 주세요.');
    }

    const url = `${API_BASE}?key=${encodeURIComponent(cleanKey)}&pageSize=100`;
    let res;
    try {
      res = await fetch(url);
    } catch (_) {
      throw new Error('네트워크 오류로 모델 목록을 불러오지 못했습니다.');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiMsg = data?.error?.message || '';
      if (res.status === 400 || res.status === 403) {
        throw new Error('API Key가 유효하지 않거나 권한이 없습니다.');
      }
      throw new Error(apiMsg || `모델 목록 조회 오류 (${res.status})`);
    }

    const rawModels = Array.isArray(data.models) ? data.models : [];
    const filtered = rawModels
      .filter((m) => {
        const methods = m.supportedGenerationMethods || [];
        const id = String(m.name || '').replace(/^models\//, '');
        if (!methods.includes('generateContent')) return false;
        if (!/^gemini-/i.test(id)) return false;
        // Exclude specialized audio/image-only/embedding/robotics models
        if (/(embedding|imagen|veo|tts|native-audio|robotics|computer-use|aqa)/i.test(id)) {
          return false;
        }
        return true;
      })
      .map((m) => {
        const id = String(m.name || '').replace(/^models\//, '');
        return {
          id,
          displayName: m.displayName || id,
          description: m.description || '',
        };
      });

    filtered.sort((a, b) => {
      const pa = MODEL_PRIORITY.indexOf(a.id);
      const pb = MODEL_PRIORITY.indexOf(b.id);
      if (pa !== -1 && pb !== -1) return pa - pb;
      if (pa !== -1) return -1;
      if (pb !== -1) return 1;
      return b.id.localeCompare(a.id);
    });

    if (filtered.length === 0) {
      throw new Error('현재 API 키로 사용 가능한 generateContent 지원 Gemini 모델이 없습니다.');
    }

    // Choose best working default model available on this key
    const preferredOrder = [
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
      'gemini-3.5-flash',
      'gemini-3-pro-preview',
    ];
    let recommendedDefault = filtered[0].id;
    for (const pref of preferredOrder) {
      if (filtered.some((m) => m.id === pref)) {
        recommendedDefault = pref;
        break;
      }
    }

    return {
      models: filtered,
      recommendedDefault,
    };
  }

  const NOTE_TYPE_LABELS = {
    concept: '개념·이론 정리',
    pastpaper: '기출·문제 풀이 (Paper 1/2)',
    ia: '실험·탐구 보고서 (IA)',
    essay_io: '에세이·작품 분석 / 구술(IO)',
  };

  /**
   * Automatically recommends a Note Type from title/unitTag/content keywords.
   */
  function detectNoteType(title, unitTag, content) {
    const combined = `${title || ''} ${unitTag || ''} ${(content || '').slice(0, 600)}`.toLowerCase();
    if (/(^|\s)(ia|internal assessment|실험|탐구|보고서|uncertainty|불확실|변인 통제|lab report|exploration|investigation)/i.test(combined)) {
      return 'ia';
    }
    if (/(opvl|historiography|에세이|작품|구술|\bio\b|global issue|literary|editorial|rhetoric|poem|novel|commentary|essay)/i.test(combined)) {
      return 'essay_io';
    }
    if (/(paper\s*1|paper\s*2|기출|문제 풀이|past paper|mcq|markscheme|show that|hence|계산 문제)/i.test(combined)) {
      return 'pastpaper';
    }
    return 'concept';
  }

  /**
   * Returns the dynamic AI Evaluation Strategy Matrix for [Subject Group x Note Type].
   */
  function getStrategyMatrix(subject, noteType) {
    const profile = resolveIBProfile(subject);
    const type = NOTE_TYPE_LABELS[noteType] ? noteType : 'concept';
    const typeLabel = NOTE_TYPE_LABELS[type];

    if (profile.isEE) {
      return {
        badgeLabel: `현재 전략 기준: ${profile.fullTitle} · Extended Essay 전담 모드`,
        subtext: profile.strategySummary,
        actions: [], // EE uses its 4 dedicated main tabs (RQ/목차, 루브릭, RRS, 멘토)
      };
    }

    let actions = [];

    if (profile.group === 'science') {
      if (type === 'ia') {
        actions = [
          {
            id: 'sci-ia-rubric',
            label: 'IA 루브릭(Criterion A~D) 예상 점수 & 보완점',
            promptFocus: 'IB 개정 Sciences IA 공식 루브릭(Research Design 6, Data Analysis 6, Conclusion 6, Evaluation 6 — 총 24점) 기준으로 예상 점수표, 감점 요인, 구체적 보완점을 제시하세요.',
          },
          {
            id: 'sci-ia-uncertainty',
            label: '변인 통제·불확실성(Uncertainty) 오차 교정',
            promptFocus: '독립·종속·통제 변인(IV/DV/CV) 타당성, Absolute/Percentage Uncertainty 전파 계산, Systematic vs Random Error 분석을 정밀 교정하세요.',
          },
          {
            id: 'sci-ia-conclusion',
            label: '결론 한계 및 개선안 도출',
            promptFocus: '과학적 문헌값(Literature value)과의 비교, 실험 방법론의 구체적 한계점(Weaknesses/Limitations)과 현실적이고 측정 가능한 개선안(Realistic Improvements)을 표로 도출하세요.',
          },
        ];
      } else if (type === 'pastpaper') {
        actions = [
          {
            id: 'sci-pp-1b',
            label: 'Paper 1B 데이터·그래프 해석 전략',
            promptFocus: '개정 IB Sciences Paper 1B 스타일로 자료 속 그래프 기울기/절편/면적의 물리·화학적 의미, 이상치(Outlier), 오차 막대(Error bars) 해석 전략을 정리하세요.',
          },
          {
            id: 'sci-pp-units',
            label: '단위·유효숫자 함정 진단',
            promptFocus: '이 문제/자료에서 Markscheme 감점을 유발하는 SI 단위 환산, 유효숫자(Significant figures), 부호/방향 함정을 체크리스트로 진단하세요.',
          },
          {
            id: 'sci-pp-variant',
            label: '유사 변형 문제 출제',
            promptFocus: '현재 자료의 핵심 원리를 수치와 실험 조건만 변형한 Paper 1B/Paper 2 실전 유사 문제 3개와 Markscheme 해설을 출제하세요.',
          },
        ];
      } else {
        actions = [
          {
            id: 'sci-con-def',
            label: 'Markscheme 필수 정의(Definitions) 추출',
            promptFocus: 'IB Sciences Markscheme에서 1~2점 만점을 받기 위해 반드시 암기해야 할 핵심 영문 정의(Definitions)와 필수 채점 키워드를 표로 추출하세요.',
          },
          {
            id: 'sci-con-mech',
            label: '단원 핵심 메커니즘·수식 연결',
            promptFocus: '이 단원의 핵심 물리·화학·생물 메커니즘과 공식 유도 흐름(KaTeX 수식)을 인과관계 단계별로 연결해 설명하세요.',
          },
          {
            id: 'sci-con-mini',
            label: '개념 확인 미니 퀴즈',
            promptFocus: '방금 정리한 개념의 이해도를 빠르게 점검할 수 있는 Command Term(Define/State/Explain) 기반 개념 확인 미니 퀴즈 3문제와 모범 답안을 제시하세요.',
          },
        ];
      }
    } else if (profile.group === 'math') {
      if (type === 'ia') {
        actions = [
          {
            id: 'math-ia-rubric',
            label: 'Math IA Criterion A~E 정밀 첨삭',
            promptFocus: 'IB Mathematics IA 공식 루브릭(A: Presentation 4, B: Mathematical Communication 4, C: Personal Engagement 3, D: Reflection 3, E: Use of Mathematics 6 — 총 20점) 기준으로 예상 점수표와 감점 요인을 첨삭하세요.',
          },
          {
            id: 'math-ia-rigor',
            label: '수학적 엄밀성(Use of Math) & 그래프 보완',
            promptFocus: 'Criterion E(Use of Mathematics) 고득점을 위한 수식 유도 엄밀성, 변수·정의역 표기(Criterion B), 그래프/모델링 해석과 한계점(Reflection) 보완 방안을 제시하세요.',
          },
        ];
      } else {
        actions = [
          {
            id: 'math-p1-nogdc',
            label: 'No-GDC(Paper 1) 손풀이 핵심 테크닉',
            promptFocus: '[Paper 1: No GDC] 환경에서 계산기 없이 정확하게 풀어내는 대수 변형, Show that 유도 논리, 치환/부분적분/미분방정식 핵심 손풀이 테크닉을 정리하세요.',
          },
          {
            id: 'math-p2-gdc',
            label: 'GDC(Paper 2) 계산기 활용 최적화 전략',
            promptFocus: '[Paper 2: GDC Required] 환경에서 그래프 교점·수치적분·분포 계산 등 GDC 활용 최적화 절차와 3 significant figures 표기 규칙을 정리하세요.',
          },
          {
            id: 'math-method-marks',
            label: '감점 유발 서술(Method Marks) 점검',
            promptFocus: 'IB Math Markscheme에서 M1(Method) / A1(Accuracy) / R1(Reasoning) 점수가 깎이는 대표적 실수(+C 누락, Show that 역대입, Hence 미연결, 정의역 누락)를 점검하세요.',
          },
        ];
      }
    } else if (profile.group === 'humanities') {
      if (type === 'ia') {
        actions = [
          {
            id: 'hum-ia-rubric',
            label: '인문 IA 루브릭·연구 질문(RQ) 점검',
            promptFocus: `IB ${profile.fullTitle} IA 공식 평가 기준에 맞춰 연구 질문의 초점, 분석 깊이, 구조적 완성도를 점검하고 보완점을 제시하세요.`,
          },
          {
            id: 'hum-ia-sources',
            label: '1·2차 사료/데이터 비판적 평가',
            promptFocus: '사용된 1·2차 사료 또는 통계·사례의 신뢰성(OPVL/Bias), 한계점, 반론 통합 전략을 정밀 평가하세요.',
          },
        ];
      } else {
        actions = [
          {
            id: 'hum-opvl',
            label: 'OPVL 사료 가치·한계 분석기',
            promptFocus: '업로드된 자료/사료를 IB Paper 1 기준 **OPVL (Origin, Purpose, Value, Limitation)** 프레임워크로 정밀 분석하고, 각 항목의 구체적 근거를 영문 용어+한국어로 정리하세요.',
          },
          {
            id: 'hum-ct-debate',
            label: 'Command Terms 찬반 반론 구조화',
            promptFocus: '`Evaluate`, `Discuss`, `To what extent` 에세이에서 AO3 고득점을 받기 위한 Thesis → 찬성 논거 → 반론(Counter-argument) & Historiography/이론 대립 → 종합 판단 구조를 설계하세요.',
          },
          {
            id: 'hum-realworld',
            label: '사례(Real-world Examples) 연결 평가',
            promptFocus: '이 개념/주제를 IB 채점관이 선호하는 구체적 역사적·현대적 실증 사례(Real-world examples, 연도·수치·인물 포함)와 연결해 논증력을 높이는 방법을 정리하세요.',
          },
        ];
      }
    } else if (profile.group === 'language') {
      actions = [
        {
          id: 'lang-devices',
          label: '문학적 장치·화자 어조(Tone) 정밀 분석',
          promptFocus: '줄거리 요약을 배제하고 지문의 문학적/비문학적 장치(Authorial choices: imagery, diction, syntax, structural contrast, tone)가 독자에게 미치는 효과(Effect on reader)를 표로 정밀 분석하세요.',
        },
        {
          id: 'lang-essay',
          label: 'Paper 1·2 비교 에세이 논증 첨삭',
          promptFocus: 'IB Language Paper 1/2 Criterion A·B·C·D 기준으로 Thesis Statement, PEEL/PETAL 분석 문단, 비교 논증(Comparative analysis) 구조를 첨삭·제안하세요.',
        },
        {
          id: 'lang-io',
          label: 'IO 글로벌 이슈(Global Issue) 연결성 점검',
          promptFocus: 'Individual Oral (IO) 관점에서 이 작품/지문이 어떤 Global Issue(초국가적·구체적·일상 영향력)와 연결되는지, 40줄 발췌(Extract) 분석 포인트를 점검하세요.',
        },
      ];
    } else {
      actions = [
        {
          id: 'custom-ao',
          label: `${profile.fullTitle} AO 핵심 기준 분석`,
          promptFocus: `${profile.fullTitle}의 공식 IB Assessment Objectives(AO)와 [${typeLabel}] 성격에 맞춰 이 자료의 핵심 개념과 영문 전문 용어를 구조화하세요.`,
        },
        {
          id: 'custom-rubric',
          label: `${typeLabel} 루브릭·감점 요인 진단`,
          promptFocus: `${profile.fullTitle} [${typeLabel}] 평가 기준(Markscheme/Rubric)에서 자주 발생하는 감점 요인과 고득점 보완 전략을 진단하세요.`,
        },
        {
          id: 'custom-cmd',
          label: 'Command Terms 실전 적용 연습',
          promptFocus: `${profile.fullTitle} 시험에서 자주 출제되는 Command Terms(Explain/Evaluate/To what extent)에 맞춰 이 자료를 답안으로 전개하는 모범 구조를 작성하세요.`,
        },
      ];
    }

    return {
      badgeLabel: `현재 전략 기준: ${profile.fullTitle} · ${typeLabel} 모드`,
      subtext: profile.strategySummary,
      actions,
    };
  }

  const Gemini = {
    isEESubject,
    resolveIBProfile,
    detectNoteType,
    getStrategyMatrix,
    NOTE_TYPE_LABELS,
    fetchAvailableModels,

    async runStrategyAction(note, subject, noteType, actionItem, apiKey, model, onProgress, genCtx) {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      if (isGen) {
        const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '일반과정 교과';
        const goalLabel = genCtx?.goalInfo?.label || '내신 지필(객관식·서술형)';
        const selectedDomains = Array.isArray(genCtx?.selectedDomainInfos) ? genCtx.selectedDomainInfos : [];
        const domainPoolText = selectedDomains.map((d) => `${d.displayLabel || d.label}(${d.subSubjects || ''})`).join(', ');

        const modeRules = genCtx?.autoDetectMode
          ? [
              `[✨ 자동 과목 인식 모드 활성화 — 후보 과목군: ${domainPoolText}]`,
              '- 업로드된 학습 자료·문제·지문의 핵심 개념, 전문 용어, 수식, 문항 형식을 분석해 위 후보군 중 실제 해당하는 **단일 과목**을 자동으로 판별하세요.',
              `- 반드시 응답의 맨 첫 줄에 다음 형식으로 판별 결과를 표기하세요: > **[자동 인식 과목: 판별된 과목명 / ${goalLabel} 전략]**`,
              '- 판별된 과목의 2022 개정 교육과정 평가 기준을 집중 적용해 분석을 수행하세요.',
            ]
          : genCtx?.integratedMode
            ? [
                `[🔗 다과목 통합·융합 평가 모드 — 대상 과목군: ${domainPoolText}]`,
                `- 반드시 응답의 맨 첫 줄에 다음 형식으로 표기하세요: > **[다과목 통합 평가: ${genCtx.domainSummaryLabel} / ${goalLabel} 전략]**`,
                '- 선택된 여러 과목의 개념을 유기적으로 통합·연결해 융합형 세특/전 과목 학습 전략 관점으로 작성하세요.',
              ]
            : [
                `[단일 과목 고정 모드: ${genCtx?.domainSummaryLabel || subjName} / ${goalLabel}]`,
                genCtx?.domainInfo?.criteria ? `[과목군 특화 평가 기준] ${genCtx.domainInfo.criteria}` : '',
              ];

        const systemInstruction = [
          `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 전문 평가 교사이자 내신·수능·세특 AI 튜터입니다.`,
          '[엄격한 트랙 분리 규칙]',
          '- 현재 모드는 대한민국 고등학교 일반과정(내신·수능·세특) 전용입니다. 응답 어디에도 IB 전용 용어(IB, HL, SL, Core, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme, AO1/AO2/AO3)를 절대 사용하지 마세요.',
          ...modeRules.filter(Boolean),
          ...getMathLatexRules(),
          `\n[선택된 AI 평가 전략 실행 항목: ${actionItem.label}]`,
          actionItem.promptFocus,
          '- 반드시 업로드된 노트 본문 및 첨부 자료(PDF/이미지)를 최우선 근거로 한국어로 명쾌하게 작성하세요.',
        ].join('\n');

        return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
          const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
            forcePdfTextMode,
          });
          if (typeof onProgress === 'function') {
            onProgress(
              genCtx?.autoDetectMode
                ? `[${actionItem.label}] 과목 자동 인식 및 일반과정 전략 분석을 생성 중입니다...`
                : `[${actionItem.label}] 일반과정 평가 전략 분석을 생성 중입니다...`
            );
          }
          const parts = [
            ...materialParts,
            {
              text: `\n위 학습 자료를 바탕으로 [${subjName} · ${goalLabel}] 기준의 '${actionItem.label}' 전략 분석을 상세히 작성해 주세요.`,
            },
          ];
          return callGemini({
            apiKey,
            model,
            systemInstruction,
            contents: [{ role: 'user', parts }],
            generationConfig: { temperature: 0.35 },
          });
        });
      }

      const profile = resolveIBProfile(subject);
      const typeLabel = NOTE_TYPE_LABELS[noteType] || NOTE_TYPE_LABELS.concept;

      const systemInstruction = [
        ...getCommonIBRules(profile),
        ...getMathLatexRules(),
        `\n[현재 적용 전략 기준: ${profile.fullTitle} × ${typeLabel}]`,
        `[선택된 AI 평가 전략 실행 항목: ${actionItem.label}]`,
        actionItem.promptFocus,
        '- 반드시 업로드된 노트 본문 및 첨부 자료(PDF/이미지)를 최우선 근거로 작성하고, IB 영문 전문 용어와 한국어 해설을 병기하세요.',
      ].join('\n');

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress(`[${actionItem.label}] IB 평가 전략 분석을 생성 중입니다...`);
        }
        const parts = [
          ...materialParts,
          {
            text: `\n위 학습 자료를 바탕으로 [${profile.fullTitle} · ${typeLabel}] 기준의 '${actionItem.label}' 전략 분석을 상세히 작성해 주세요.`,
          },
        ];
        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.35 },
        });
      });
    },

    // =========================================================================
    // IB Extended Essay (EE) Dedicated Writing Assistant Methods
    // =========================================================================
    async generateEERqOutline(note, subject, apiKey, model, onProgress) {
      const systemInstruction = [
        '당신은 IB Diploma Programme Extended Essay (EE) 공식 수석 심사관(Senior EE Examiner)이자 연구 지도교사입니다.',
        '학생이 입력한 연구 주제, 대상 과목(예: Mathematics, Physics, History, Economics, English 등), 아이디어 메모 및 첨부 자료를 바탕으로 IB EE 공식 기준(4,000단어 이내, 독립적·비판적 분석 가능성, 명확한 방법론)에 부합하는 연구 질문(RQ)과 목차를 설계하세요.',
        '핵심 영문 학술 용어(English Academic Terminology)와 IB EE 용어를 반드시 병기하고 한국어로 명쾌하게 해설하세요. 수학/과학 수식이 포함되면 KaTeX LaTeX(`$...$`, `$$...$$`)를 사용하세요.',
        '\n[필수 출력 구조]',
        '1. ## 1. IB EE 연구 질문(Research Question) 후보 3가지',
        '   - 각 후보마다 **영문 RQ 원문**, **한국어 번역**, **IB 적합성 평가(범위 적정성·비판적 분석 가능성·추천 대상 과목)**를 제시하고 가장 추천하는 1순위를 선정하세요.',
        '2. ## 2. 세부 목차(Detailed Outline) 및 단어 수 배분 (총 4,000단어 이내)',
        '   - Markdown 표로 `섹션 (Introduction / Literature Review & Methodology / Body 1~3 / Evaluation & Limitations / Conclusion) | 핵심 전개 내용 | 권장 단어 수`를 제시하고 합계가 **3,700~3,900 words**(4,000단어 상한 안전 여유 포함)가 되도록 설계하세요.',
        '3. ## 3. 추천 연구 방법론(Methodology) 및 1·2차 자료 조사 전략',
        '   - Criterion A(Focus & Method) 만점(6/6)을 위한 구체적 데이터/문헌 확보 전략과 주의할 함정(주제 과대 확장, 단순 서술 방지)을 정리하세요.',
      ].join('\n');

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress('IB EE 연구 질문(RQ) 후보 3가지와 4,000단어 기준 목차를 설계 중입니다...');
        }
        const parts = [
          ...materialParts,
          {
            text: '\n위 EE 주제 아이디어 및 첨부 자료를 바탕으로 IB 기준에 맞는 연구 질문(RQ) 후보 3가지와 세부 목차·예상 단어 수 배분을 제안해 주세요.',
          },
        ];
        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.4 },
        });
      });
    },

    async generateEERubricFeedback(note, subject, apiKey, model, onProgress) {
      const systemInstruction = [
        '당신은 IB Extended Essay (EE) 공식 채점관(IB EE Examiner)입니다.',
        '학생이 제출한 에세이 초안, 선행연구 분석 글, 또는 첨부된 초안 PDF를 IB EE 공식 평가 루브릭 5개 항목(총 34점 만점) 기준으로 엄격하고 건설적으로 첨삭하세요.',
        '\n[IB EE 공식 루브릭 5개 항목 (총 34점)]',
        '- **Criterion A: Focus and method (6점)** — 주제 초점, RQ 명확성, 방법론 적절성',
        '- **Criterion B: Knowledge and understanding (6점)** — 과목 맥락 이해, 학술 전문 용어(Terminology) 정확성',
        '- **Criterion C: Critical thinking (12점)** — 자료 분석·비판적 논증·반론 및 한계 평가(가장 배점이 큼!)',
        '- **Criterion D: Presentation (4점)** — 학술 구조, 목차·도표·인용/참고문헌 형식, 4,000단어 준수',
        '- **Criterion E: Engagement (6점)** — RRS/RPPF 관점의 지적 주도성 및 연구 과정 성찰',
        '\n[필수 출력 구조]',
        '1. ## 1. IB EE 공식 루브릭 예상 채점표 (총점 / 34점 · 예상 등급 A~E)',
        '   - Markdown 표: `Criterion | 예상 점수 / 만점 | 주요 강점 | 감점 요인(Weaknesses)`',
        '   - 등급 기준 안내: A(27~34), B(21~26), C(14~20), D(7~13), E(0~6)',
        '2. ## 2. 항목별 심층 피드백 및 고득점 보완 전략 (특히 Criterion C 12점 강화 방안)',
        '3. ## 3. 구체적 수정 문장 예시 (Before → After)',
        '   - 학생 초안에서 단순 서술적이거나 학술적 어조가 약한 실제 문장 3~5개를 골라 `Before (원문)` → `After (IB A등급 수준의 비판적·학술적 수정 영문 + 한국어 해설)` 형태로 제시하세요.',
      ].join('\n');

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress('IB EE 공식 루브릭(Criterion A~E · 34점 만점) 기준으로 초안을 정밀 첨삭 중입니다...');
        }
        const parts = [
          ...materialParts,
          {
            text: '\n위 EE 초안/선행연구 분석 자료를 IB 공식 루브릭 Criterion A~E(총 34점 만점)에 맞춰 채점하고 감점 요인과 구체적인 Before→After 수정 문장 예시를 제시해 주세요.',
          },
        ];
        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.35 },
        });
      });
    },

    async generateEERrsDraft(note, subject, apiKey, model, onProgress) {
      const systemInstruction = [
        '당신은 IB Extended Essay (EE) Criterion E (Engagement · 6점 만점) 및 RPPF (Reflections on Planning and Progress Form) 전문 코치입니다.',
        '학생이 입력한 연구 과정의 시행착오, 방법론 변경 이유, 선행연구 한계, 지도교사 피드백 메모를 바탕으로 **RRS(Researcher\'s Reflection Space)** 및 공식 **RPPF** 제출용 학술적 성찰 일지 초안으로 다듬어 주세요.',
        '[Criterion E 6/6 고득점 핵심 원칙]',
        '- 단순 일정 나열("I read 3 books")을 철저히 배제하고, **지적 의사결정(Intellectual decision-making)**, **방법론적 난관 극복(Overcoming methodological challenges)**, **연구 관점의 진화(Evolution of thinking)**를 중심으로 서술하세요.',
        '- 공식 RPPF 전체 3회 합산 상한이 **500단어**임을 반영해 각 성찰 단계별 적정 단어 수(예: First ~150w, Interim ~175w, Viva Voce ~175w)를 지켜 간결하고 밀도 높은 영문 초안을 작성하세요.',
        '\n[필수 출력 구조]',
        '1. ## 1. 학술적 RRS / RPPF 성찰 일지 영문 초안 (예상 단어 수 표시)',
        '   - 학생 메모 내용에 가장 적합한 단계(First Reflection / Interim Reflection / Final Viva Voce)를 명시하고, 바로 활용 가능한 고품질 영문 학술 성찰문을 작성하세요.',
        '2. ## 2. 한국어 대역 및 Criterion E (Engagement) 고득점 포인트 해설',
        '   - 초안에 녹아든 핵심 평가 요소(Decision-making, Critical reflection, Intellectual initiative)를 짚어주세요.',
        '3. ## 3. Viva Voce (최종 면담) 대비 예상 질문 3가지 & 모범 답변 키워드',
      ].join('\n');

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress('RRS / RPPF (Criterion E · Engagement) 고득점 성찰 일지 초안을 작성 중입니다...');
        }
        const parts = [
          ...materialParts,
          {
            text: '\n위 연구 과정 메모(시행착오, 방법론 변경, 선행연구 한계 등)를 바탕으로 IB 공식 RRS/RPPF 및 Criterion E(Engagement) 고득점 기준에 맞춘 학술적 성찰 일지 초안을 작성해 주세요.',
          },
        ];
        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.4 },
        });
      });
    },

    async testConnection(apiKey, model) {
      const reply = await callGemini({
        apiKey,
        model,
        contents: [{ role: 'user', parts: [{ text: '연결 테스트입니다. "연결 성공"이라고만 답해주세요.' }] }],
        generationConfig: { maxOutputTokens: 256, temperature: 0 },
      });
      return { ok: true, message: reply || '연결 성공' };
    },

    async generateSummary(note, subject, apiKey, model, onProgress) {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      if (isGen) {
        const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '고교 교과';
        const systemInstruction = [
          `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 전문 교사입니다.`,
          '- 현재 모드는 일반과정(내신·수능·세특) 전용입니다. 절대 IB 관련 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점)를 언급하지 마세요.',
          '- 업로드된 텍스트·PDF·이미지를 최우선 근거로 다음 구조의 핵심 요약 노트를 한국어로 작성하세요:',
          '  1. ## 1. 핵심 개념 및 필수 교과 용어 정리',
          '  2. ## 2. 필수 공식 · 원리 · 핵심 구조',
          '  3. ## 3. 내신 지필(객관식·서술형) & 수능 출제 포인트',
          '  4. ## 4. 자주 틀리는 함정 및 암기 체크리스트',
          ...getMathLatexRules(),
        ].join('\n');

        return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
          const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
            forcePdfTextMode,
          });
          if (typeof onProgress === 'function') {
            onProgress(
              forcePdfTextMode
                ? '추출된 PDF 텍스트를 바탕으로 내신·수능 핵심 요약을 작성 중입니다...'
                : 'AI가 2022 개정 교육과정 기준에 맞춰 핵심 요약을 작성 중입니다...'
            );
          }
          const parts = [
            ...materialParts,
            {
              text: `\n위 학습 자료를 분석하여 고교 일반과정 ${subjName} 내신 및 수능 대비 핵심 요약을 작성해 주세요.`,
            },
          ];
          return callGemini({
            apiKey,
            model,
            systemInstruction,
            contents: [{ role: 'user', parts }],
            generationConfig: { temperature: 0.35 },
          });
        });
      }

      const systemInstruction = getSummaryPrompt(subject);
      const profile = resolveIBProfile(subject);

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress(
            forcePdfTextMode
              ? '추출된 PDF 텍스트를 바탕으로 IB 핵심 요약을 작성 중입니다...'
              : 'AI가 IB 평가 기준에 맞춰 핵심 요약을 작성 중입니다...'
          );
        }

        const parts = [
          ...materialParts,
          {
            text: `\n위 학습 자료(텍스트 및 첨부된 이미지/PDF 전체)를 분석하여 IB ${profile.fullTitle} Assessment Objectives와 최신 출제 경향에 맞춘 핵심 내용 요약을 작성해 주세요.`,
          },
        ];

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.35,
          },
        });
      });
    },

    async generateQuiz(note, subject, apiKey, model, mode, onProgress) {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      const profile = resolveIBProfile(subject);
      const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '고교 교과';

      const systemInstruction = isGen
        ? [
            `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 내신·학력평가·수능 출제 위원입니다.`,
            '- 현재 모드는 일반과정 전용입니다. 절대 IB 관련 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
            '- 업로드된 학습 자료를 기반으로 내신 지필 및 수능·학평 스타일의 실전 확인 퀴즈 5문제를 출제하세요.',
            mode === 'mc_only'
              ? '- 5문제 모두 객관식(5지선다 또는 4지선다)으로 출제하세요.'
              : mode === 'sa_only'
                ? '- 5문제 모두 단답형/서술형(short_answer)으로 출제하세요.'
                : '- 객관식 3문제 + 단답/서술형 2문제 비율로 균형 있게 출제하세요.',
            ...getMathLatexRules(),
          ].join('\n')
        : getQuizSystemPrompt(subject, mode || 'mixed');

      const jsonFormatGuide = isGen
        ? [
            '\n반드시 아래 JSON 객체 형식만 반환하세요(마크다운 코드블록이나 추가 설명 금지):',
            '{',
            '  "questions": [',
            '    {',
            '      "id": 1,',
            '      "type": "multiple_choice 또는 short_answer",',
            '      "paperTag": "예: 내신 지필(객관식) / 내신 서술형 / 수능·학평 변형",',
            '      "commandTerm": "예: 핵심 개념 적용 / 자료·그래프 해석 / 조건부 서술",',
            '      "importance": "high 또는 medium 또는 low (출제 중요도: 상=high, 중=medium, 하=low)",',
            '      "question": "문제 본문 (수식은 $...$ LaTeX 이중 백슬래시)",',
            '      "options": ["보기1", "보기2", "보기3", "보기4", "보기5"],',
            '      "correctIndex": 0,',
            '      "correctAnswer": "정답 텍스트",',
            '      "acceptableAnswers": ["주관식 허용 답안1", "허용 답안2"],',
            '      "markschemeKeywords": ["채점 필수 키워드1", "키워드2"],',
            '      "commandTermFeedback": "서술형 감점 방지 및 선지 함정 분석 포인트",',
            '      "explanation": "상세 한국어 해설 (선지별 정오답 근거 포함)"',
            '    }',
            '  ]',
            '}',
          ].join('\n')
        : [
            '\n반드시 아래 JSON 객체 형식만 반환하세요(마크다운 코드블록이나 추가 설명 금지):',
            '{',
            '  "questions": [',
            '    {',
            '      "id": 1,',
            '      "type": "multiple_choice 또는 short_answer",',
            '      "paperTag": "예: Paper 1: No GDC / Paper 1B: Data & Uncertainty",',
            '      "commandTerm": "예: Show that / Explain / Evaluate / To what extent",',
            '      "importance": "high 또는 medium 또는 low (IB 시험 출제 중요도: 상=high, 중=medium, 하=low)",',
            '      "question": "문제 본문 (지시어 굵게 명시, 수식은 $...$ LaTeX 이중 백슬래시)",',
            '      "options": ["보기1", "보기2", "보기3", "보기4"],',
            '      "correctIndex": 0,',
            '      "correctAnswer": "정답 텍스트",',
            '      "acceptableAnswers": ["주관식 허용 답안1", "허용 답안2"],',
            '      "markschemeKeywords": ["IB 필수 영문 키워드1", "키워드2"],',
            '      "commandTermFeedback": "지시어(AO1/AO2/AO3) 요구 수준 충족 피드백",',
            '      "explanation": "상세 한국어+영문 용어 해설"',
            '    }',
            '  ]',
            '}',
          ].join('\n');

      const raw = await runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress(
            isGen
              ? forcePdfTextMode
                ? '추출된 PDF 텍스트를 바탕으로 내신·수능 퀴즈 5문제를 출제 중입니다...'
                : 'AI가 2022 개정 교육과정 실전 퀴즈 5문제를 출제 중입니다...'
              : forcePdfTextMode
                ? '추출된 PDF 텍스트를 바탕으로 IB 실전 퀴즈 5문제를 출제 중입니다...'
                : 'AI가 IB 최신 출제 경향 실전 퀴즈 5문제를 출제 중입니다...'
          );
        }

        const parts = [
          ...materialParts,
          {
            text: isGen
              ? `\n위 학습 자료를 바탕으로 고교 일반과정 ${subjName} 내신·수능 출제 경향이 반영된 실전 확인 퀴즈 5문제를 아래 JSON 형식으로 생성해 주세요.${jsonFormatGuide}`
              : `\n위 학습 자료를 바탕으로 IB ${profile.fullTitle} 최신 출제 경향과 Command Terms가 반영된 실전 확인 퀴즈 5문제를 아래 JSON 형식으로 생성해 주세요.${jsonFormatGuide}`,
          },
        ];

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.45,
            responseMimeType: 'application/json',
          },
        });
      });

      const parsed = parseQuizJson(raw);
      if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('퀴즈 데이터 형식을 해석하지 못했습니다. 다시 시도해 주세요.');
      }

      return parsed.questions.slice(0, 5).map((q, idx) => ({
        id: idx + 1,
        type: q.type === 'short_answer' ? 'short_answer' : 'multiple_choice',
        paperTag: String(q.paperTag || ''),
        commandTerm: String(q.commandTerm || ''),
        importance: ['high', 'medium', 'low'].includes(q.importance) ? q.importance : 'medium',
        question: String(q.question || ''),
        options: Array.isArray(q.options) ? q.options.map(String) : [],
        correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : -1,
        correctAnswer: String(q.correctAnswer || ''),
        acceptableAnswers: Array.isArray(q.acceptableAnswers)
          ? q.acceptableAnswers.map(String)
          : [],
        markschemeKeywords: Array.isArray(q.markschemeKeywords)
          ? q.markschemeKeywords.map(String)
          : [],
        commandTermFeedback: String(q.commandTermFeedback || ''),
        explanation: String(q.explanation || ''),
      }));
    },

    // =========================================================================
    // Weakness Clinic (오답 클리닉): Targeted Summary & Variant Retry Quiz
    // =========================================================================
    async generateWeaknessSummary(subject, sortedWeaknesses, sortMode, apiKey, model, onProgress) {
      if (!Array.isArray(sortedWeaknesses) || sortedWeaknesses.length === 0) {
        throw new Error('누적된 오답 데이터가 없습니다. 먼저 실전 퀴즈를 풀고 채점해 주세요.');
      }

      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      const profile = resolveIBProfile(subject);
      const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '고교 교과';
      const sortLabel = sortMode === 'importance'
        ? isGen ? '시험 출제 중요도 순' : 'IB 시험 출제 중요도 순'
        : '누적 실수(오답) 많은 순';

      const weaknessDigest = sortedWeaknesses
        .slice(0, 12)
        .map((w, i) => {
          const impKo = w.importance === 'high' ? '상(High)' : w.importance === 'low' ? '하(Low)' : '중(Medium)';
          return [
            `${i + 1}. [오답 ${w.mistakeCount}회 · 출제 중요도: ${impKo} · ${w.paperTag || (isGen ? '내신/수능' : 'IB')} · ${w.commandTerm || ''}]`,
            `   - 문제: ${w.question}`,
            `   - 정답: ${w.correctAnswer}`,
            `   - 놓친 ${isGen ? '필수 채점' : 'IB Markscheme'} 키워드: ${(w.missedKeywords || []).join(', ') || '없음'}`,
          ].join('\n');
        })
        .join('\n\n');

      const systemInstruction = isGen
        ? [
            `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 오답 클리닉 전문 교사입니다.`,
            '- 현재 모드는 일반과정 전용입니다. 절대 IB 관련 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
            ...getMathLatexRules(),
            `\n[${subjName} 맞춤형 약점 복습(오답 클리닉) 요약 지침]`,
            `정렬 우선순위: **${sortLabel}**`,
            '학생의 누적 오답 기록과 놓친 필수 채점 키워드를 4대 오답 원인(개념 부족/선지 함정/조건 누락/시간·계산 실수) 관점에서 집중 분석하여 다음 구조로 작성하세요:',
            '1. ## 1. 핵심 약점 진단 TOP 포인트 (4대 오답 원인 분류)',
            '2. ## 2. 놓친 필수 개념·채점 키워드 집중 복습표 (`핵심 키워드 | 교과 의미 | 내신·수능 적용 팁`)',
            '3. ## 3. 실수 방지 개념 재정리 & 서술형 감점 방지 체크리스트',
            '4. ## 4. 시험 직전 1분 자가 점검 포인트',
          ].join('\n')
        : [
            ...getCommonIBRules(profile),
            ...getMathLatexRules(),
            `\n[IB ${profile.fullTitle} 맞춤형 약점 복습(오답 클리닉) 요약 지침]`,
            `정렬 우선순위: **${sortLabel}**`,
            '학생의 누적 오답 기록과 놓친 IB Markscheme 필수 키워드를 집중 분석하여 다음 구조로 약점 클리닉 리포트를 작성하세요:',
            '1. ## 1. 핵심 약점 진단 TOP 포인트 (우선순위별 오답 원인 분석)',
            '2. ## 2. 놓친 IB Markscheme 필수 키워드 집중 복습표 (`영문 키워드 | 한국어 핵심 의미 | 시험 답안 적용 팁`)',
            '3. ## 3. 실수 방지 개념 재정리 & Command Terms 체크리스트 (수식은 KaTeX LaTeX 사용)',
            '4. ## 4. 시험 직전 1분 자가 점검 포인트',
          ].join('\n');

      if (typeof onProgress === 'function') {
        onProgress(`${sortLabel} 기준으로 취약 개념 맞춤 요약을 작성 중입니다...`);
      }

      return callGemini({
        apiKey,
        model,
        systemInstruction,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `[과목: ${isGen ? subjName : profile.fullTitle} · 정렬 기준: ${sortLabel}]\n\n[누적 오답 목록]\n${weaknessDigest}\n\n위 약점 데이터를 우선순위에 맞춰 맞춤형 취약 개념 요약으로 정리해 주세요.`,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.35 },
      });
    },

    async generateWeaknessQuiz(subject, sortedWeaknesses, sortMode, apiKey, model, onProgress) {
      if (!Array.isArray(sortedWeaknesses) || sortedWeaknesses.length === 0) {
        throw new Error('누적된 오답 데이터가 없습니다. 먼저 실전 퀴즈를 풀고 채점해 주세요.');
      }

      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      const profile = resolveIBProfile(subject);
      const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '고교 교과';
      const sortLabel = sortMode === 'importance'
        ? isGen ? '시험 출제 중요도 순' : 'IB 시험 출제 중요도 순'
        : '누적 실수(오답) 많은 순';

      const weaknessDigest = sortedWeaknesses
        .slice(0, 8)
        .map((w, i) => {
          const impKo = w.importance === 'high' ? '상' : w.importance === 'low' ? '하' : '중';
          return `${i + 1}. [오답 ${w.mistakeCount}회 · 중요도:${impKo} · ${w.commandTerm || ''}] ${w.question} (놓친 키워드: ${(w.missedKeywords || []).join(', ')})`;
        })
        .join('\n');

      const systemInstruction = isGen
        ? [
            `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 오답 클리닉 변형 문제 출제 교사입니다.`,
            '- 현재 모드는 일반과정 전용입니다. 절대 IB 관련 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
            ...getMathLatexRules(),
            '\n[오답 클리닉 변형 재도전 퀴즈 특별 규칙]',
            `- 정렬 기준(${sortLabel}) 상위 약점 개념들을 집중 공략하되, 기존 문제를 그대로 복사하지 말고 **수치·지문·선지 조건을 변형한 내신·수능형 새로운 실전 5문제**를 출제하세요.`,
            '- 학생이 이전에 놓친 필수 채점 키워드와 오답 함정을 이번 문제에서 반드시 검증할 수 있도록 설계하세요.',
          ].join('\n')
        : [
            getQuizSystemPrompt(subject, 'mixed'),
            '\n[오답 클리닉 변형 재도전 퀴즈 특별 규칙]',
            `- 정렬 기준(${sortLabel}) 상위 약점 개념들을 집중 공략하되, 기존 문제를 그대로 복사하지 말고 **수치·상황·사료·문맥을 변형한 새로운 실전 5문제**를 출제하세요.`,
            '- 학생이 이전에 놓친 IB Markscheme 필수 키워드를 이번 문제에서 반드시 검증할 수 있도록 설계하세요.',
          ].join('\n');

      const jsonFormatGuide = [
        '\n반드시 아래 JSON 객체 형식만 반환하세요(마크다운 코드블록 금지):',
        '{',
        '  "questions": [',
        '    {',
        '      "id": 1,',
        '      "type": "multiple_choice 또는 short_answer",',
        `      "paperTag": "${isGen ? '내신 지필 / 수능 변형' : 'Paper 태그'}",`,
        `      "commandTerm": "${isGen ? '핵심 평가 유형' : 'IB 지시어'}",`,
        '      "importance": "high 또는 medium 또는 low",',
        '      "question": "변형 재도전 문제 본문",',
        `      "options": ${isGen ? '["보기1", "보기2", "보기3", "보기4", "보기5"]' : '["보기1", "보기2", "보기3", "보기4"]'},`,
        '      "correctIndex": 0,',
        '      "correctAnswer": "정답",',
        '      "acceptableAnswers": ["허용 답안"],',
        `      "markschemeKeywords": ["${isGen ? '필수 채점 키워드' : '필수 영문 키워드'}"],`,
        `      "commandTermFeedback": "${isGen ? '서술형 감점 방지 및 선지 함정 피드백' : '지시어 요구 수준 피드백'}",`,
        `      "explanation": "${isGen ? '상세 한국어 해설' : '상세 한국어+영문 해설'}"`,
        '    }',
        '  ]',
        '}',
      ].join('\n');

      if (typeof onProgress === 'function') {
        onProgress(`${sortLabel} 기반 변형 재도전 퀴즈 5문제를 출제 중입니다...`);
      }

      const raw = await callGemini({
        apiKey,
        model,
        systemInstruction,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `[과목: ${isGen ? subjName : profile.fullTitle} · 우선순위: ${sortLabel}]\n\n[누적 약점 목록]\n${weaknessDigest}\n\n위 약점들을 공략하는 변형 재도전 퀴즈 5문제를 생성해 주세요.${jsonFormatGuide}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.5,
          responseMimeType: 'application/json',
        },
      });

      const parsed = parseQuizJson(raw);
      if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('변형 퀴즈 데이터 형식을 해석하지 못했습니다. 다시 시도해 주세요.');
      }

      return parsed.questions.slice(0, 5).map((q, idx) => ({
        id: idx + 1,
        type: q.type === 'short_answer' ? 'short_answer' : 'multiple_choice',
        paperTag: String(q.paperTag || ''),
        commandTerm: String(q.commandTerm || ''),
        importance: ['high', 'medium', 'low'].includes(q.importance) ? q.importance : 'high',
        question: String(q.question || ''),
        options: Array.isArray(q.options) ? q.options.map(String) : [],
        correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : -1,
        correctAnswer: String(q.correctAnswer || ''),
        acceptableAnswers: Array.isArray(q.acceptableAnswers) ? q.acceptableAnswers.map(String) : [],
        markschemeKeywords: Array.isArray(q.markschemeKeywords) ? q.markschemeKeywords.map(String) : [],
        commandTermFeedback: String(q.commandTermFeedback || ''),
        explanation: String(q.explanation || ''),
      }));
    },

    async askTutor(note, subject, chatHistory, userQuestion, apiKey, model, onProgress) {
      const StorageRef = global.StudyApp && global.StudyApp.Storage;
      const isGen = Boolean(
        StorageRef && typeof StorageRef.getCurriculumTrack === 'function' && StorageRef.getCurriculumTrack() === 'general'
      );

      const assignCtx = note && note.assignmentContext ? note.assignmentContext : null;
      const assignContextBlock = assignCtx
        ? [
            '\n[연동된 과제 컨텍스트 — 이어서 작성]',
            `- 과목: ${assignCtx.subjectName || ''}`,
            `- 과제명: ${assignCtx.title || ''}`,
            `- 과제 유형: ${assignCtx.type || ''}`,
            assignCtx.dueDate ? `- 마감일: ${assignCtx.dueDate}` : '',
            assignCtx.memo ? `- 세부 메모/평가 조건: ${assignCtx.memo}` : '',
            Array.isArray(assignCtx.subtasks) && assignCtx.subtasks.length > 0
              ? `- 세부 실행 계획:\n${assignCtx.subtasks
                  .map((s, idx) => `  ${idx + 1}. [${s.done ? '완료' : '미완료'}] ${s.text}`)
                  .join('\n')}`
              : '',
            '- 위 과제 조건과 실행 단계를 반영해 바로 활용 가능한 초안 개요, 문단 구성, 감점 방지 포인트를 우선 제시하세요.',
          ]
            .filter(Boolean)
            .join('\n')
        : '';

      if (isGen) {
        const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '고교 교과';
        const systemInstruction = [
          `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 1:1 전담 AI 튜터입니다.`,
          '- 현재 모드는 일반과정(내신·수능·세특) 전용입니다. 절대 IB 관련 용어(IB, HL, SL, Core, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme, AO1/AO2/AO3)를 사용하지 마세요.',
          '- 업로드된 교과서/수업 프린트/필기/기출 자료를 최우선 근거로 답변하고, 어느 개념·공식·지문에서 비롯된 내용인지 명확히 짚어주세요.',
          '- 학생의 질문이나 서술형 답안 초안에 대해 내신 서술형 채점 요소(필수 키워드·조건 충족)와 4대 오답 원인(개념 부족/선지 함정/조건 누락/시간·계산 실수) 관점으로 친절하고 정확하게 피드백하세요.',
          assignContextBlock,
          ...getMathLatexRules(),
        ]
          .filter(Boolean)
          .join('\n');

        return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
          const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
            forcePdfTextMode,
          });
          if (typeof onProgress === 'function') {
            onProgress(
              forcePdfTextMode
                ? '추출된 PDF 텍스트를 참고해 AI 튜터가 답변을 작성 중입니다...'
                : 'AI 튜터가 답변을 작성 중입니다...'
            );
          }

          const contents = [
            {
              role: 'user',
              parts: [
                ...materialParts,
                {
                  text: `\n이것이 내가 지금 고교 ${subjName} 내신·수능 대비로 공부 중인 자료야. 앞으로 내가 하는 질문에 이 자료와 2022 개정 교육과정 기준으로 1:1 튜터처럼 설명해 줘.`,
                },
              ],
            },
            {
              role: 'model',
              parts: [{ text: `알겠습니다! 업로드해 주신 ${subjName} 학습 자료를 바탕으로 핵심 개념, 내신 서술형 포인트, 수능 연계 전략까지 꼼꼼히 도와드릴게요. 궁금한 점을 편하게 물어보세요.` }],
            },
          ];

          const recentHistory = Array.isArray(chatHistory) ? chatHistory.slice(-10) : [];
          for (const msg of recentHistory) {
            contents.push({
              role: msg.role === 'user' ? 'user' : 'model',
              parts: [{ text: String(msg.text || '') }],
            });
          }
          contents.push({ role: 'user', parts: [{ text: String(userQuestion || '') }] });

          return callGemini({
            apiKey,
            model,
            systemInstruction,
            contents,
            generationConfig: { temperature: 0.4 },
          });
        });
      }

      const profile = resolveIBProfile(subject);
      const systemInstruction = profile.isEE
        ? [
            '당신은 IB Extended Essay (EE) 전담 1:1 학술 연구 멘토이자 심사관입니다.',
            '학생이 작성 중인 EE 노트와 첨부 자료를 근거로 다음 3가지 영역을 전문적으로 지도하세요:',
            '1. **연구 방법론 검증 (Methodology Validation)**: 변수 통제, 표본/사료 선정, 4,000단어 내 실행 가능성, 신뢰도·타당도 및 한계점(Limitations) 점검',
            '2. **선행연구 비판적 연결 (Critical Literature Synthesis)**: 단순 요약을 넘어 학자·자료 간 관점 대립, 반론(Counter-arguments), 이론적 연결 고리 구축',
            '3. **APA 7th / MLA 9th 참고문헌 및 인용 표기법 교정**: 본문 내 인용(In-text citation), 각주, Bibliography/Works Cited 형식을 정확히 교정하고 표절(Academic Honesty) 위험 방지',
            '- 영문 학술 용어(English Academic Terminology)와 IB EE 평가 기준(Criterion A~E)을 병기하고 한국어로 명확히 설명하세요.',
            ...getMathLatexRules(),
          ].join('\n')
        : [
            ...getCommonIBRules(profile),
            ...getMathLatexRules(),
            `\n[1:1 IB 튜터 답변 원칙 (${profile.fullTitle})]`,
            '- 업로드된 영문 교재/슬라이드/워크시트/기출문제의 내용을 최우선 근거로 답변하고, 어느 개념·공식·사료·문단에서 비롯된 내용인지 명확히 짚어주세요.',
            '- 학생의 질문이나 답안 초안에 대해 **IB Markscheme 필수 키워드**와 **Command Term 요구 수준(AO1 단순 서술 / AO2 분석·적용 / AO3 한계·평가)** 충족 여부를 구체적으로 피드백하세요.',
            '- 자료 범위를 벗어나는 질문이면 먼저 자료에 없음을 밝힌 뒤 공식 IB Syllabus 지식으로 보충 설명하세요.',
            assignContextBlock,
          ]
            .filter(Boolean)
            .join('\n');

      return runWithPdfFallback(note, onProgress, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subject, apiKey, onProgress, {
          forcePdfTextMode,
        });
        if (typeof onProgress === 'function') {
          onProgress(
            forcePdfTextMode
              ? '추출된 PDF 텍스트를 참고해 IB 튜터가 답변을 작성 중입니다...'
              : 'IB 튜터가 답변을 작성 중입니다...'
          );
        }

        const contents = [
          {
            role: 'user',
            parts: [
              ...materialParts,
              {
                text: `\n이것이 내가 지금 IB ${profile.fullTitle} 시험 대비로 공부 중인 자료야. 앞으로 내가 하는 질문에 이 자료와 IB Assessment Objectives·Markscheme을 근거로 1:1 튜터처럼 설명해 줘.`,
              },
            ],
          },
          {
            role: 'model',
            parts: [
              {
                text: `네, 업로드해 주신 **IB ${profile.fullTitle}** 학습 자료를 확인했습니다! 이해가 안 되는 개념, 최신 Paper 유형 풀이, Command Terms 및 Markscheme 키워드 피드백 등 무엇이든 편하게 질문해 주세요.`,
              },
            ],
          },
        ];

        const recentHistory = (chatHistory || []).slice(-16);
        for (const msg of recentHistory) {
          if (!msg || !msg.text) continue;
          contents.push({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [{ text: msg.text }],
          });
        }

        contents.push({
          role: 'user',
          parts: [{ text: userQuestion }],
        });

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents,
          generationConfig: {
            temperature: 0.45,
          },
        });
      });
    },

    async gradeIADraft({ apiKey, model, subject, iaSpec, draftTitle, draftContent, checklistSummary }) {
      return enqueueRequest(async () => {
        const profile = resolveIBProfile(subject);
        const criteriaText = (iaSpec.criteria || [])
          .map((c) => `- **${c.code} (${c.name}, ${c.max}점)**: ${c.desc}`)
          .join('\n');

        const systemInstruction = [
          `당신은 International Baccalaureate (IB) Diploma Programme **${profile.fullTitle}** 공식 Internal Assessment (IA) 수석 채점관(Senior IB Moderator)입니다.`,
          `평가 대상 IA 규격: ${iaSpec.name} (공식 분량 기준: ${iaSpec.limitLabel}, 총점 ${iaSpec.totalMarks}점).`,
          '아래 공식 Criterion 배점표에 따라 학생의 IA 초안을 엄격하고 구체적으로 채점하세요:',
          criteriaText,
          '',
          '[출력 형식 — Markdown]',
          `1. **종합 예상 점수 표**: 각 Criterion별 예상 점수 / 만점, 총점 (예: \`XX / ${iaSpec.totalMarks}\`) 및 예상 IB Band(1~7)를 Markdown 표로 제시`,
          '2. **Criterion별 정밀 피드백 & 감점 요인**: 각 항목마다 (a) 잘된 점, (b) IB Moderator 관점의 감점 요인, (c) 고득점(상위 Band)을 위한 구체적 보완 문장·분석 제안',
          '3. **규격 및 필수 요건 점검**: 분량 준수 여부, 체크리스트 미완료 항목 보완 전략',
          '4. **즉시 실행 수정 우선순위 Top 3**',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = [
          `[IA 프로젝트 제목]: ${draftTitle || '(제목 미입력)'}`,
          `[체크리스트 완료 현황]: ${checklistSummary || '정보 없음'}`,
          '',
          '[학생 IA 초안 본문]',
          draftContent,
        ].join('\n');

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.3 },
        });
      });
    },

    async generateEAPractice({ apiKey, model, subject, paperSpec, topicFocus }) {
      return enqueueRequest(async () => {
        const profile = resolveIBProfile(subject);
        const systemInstruction = [
          `당신은 IB **${profile.fullTitle}** 공식 External Assessment (EA) 출제 위원입니다.`,
          `선택된 시험지: **${paperSpec.code} — ${paperSpec.title}** (시험 시간: ${paperSpec.duration}, 비중: ${paperSpec.weight}, 유형: ${paperSpec.format}).`,
          '실제 IB 기출 시험지 스타일 그대로 완전히 독립된 연습 문제 1세트를 출제하세요.',
          '',
          '[독립 출제 원칙 — 절대 준수]',
          '- 사용자의 일반 학습 노트나 개인 필기 내용을 참조하지 않고, 오직 **현재 선택된 과목·레벨(HL/SL)의 공식 IB Syllabus 출제 범위, Paper 유형, 공식 Command Terms, 배점 기준**만으로 출제하세요.',
          '- 제시문(실험 데이터 표, 사료 발췌문, 경제 기사 요약, 비문학 지문, 또는 수학 함수/조건)을 실제 IB 시험지 수준으로 새롭게 구성하세요.',
          '- 실제 IB Command Terms(`State`, `Calculate`, `Show that`, `Explain`, `Compare and contrast`, `Evaluate`, `To what extent` 등)와 배점(`[2 marks]`, `[4 marks]`, `[8 marks]` 등)을 문항마다 명시하세요.',
          '- 정답이나 해설은 아직 공개하지 말고, 학생이 직접 답안을 작성할 수 있도록 문제와 배점만 깔끔한 Markdown으로 제시하세요.',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = `IB ${profile.fullTitle} ${paperSpec.code} (${paperSpec.title}) 실전 연습 문제를 출제해 주세요.${topicFocus ? ` 집중 단원/주제: ${topicFocus}` : ''}`;

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.5 },
        });
      });
    },

    async gradeEAAnswer({ apiKey, model, subject, paperSpec, questionText, userAnswer }) {
      return enqueueRequest(async () => {
        const profile = resolveIBProfile(subject);
        const systemInstruction = [
          `당신은 IB **${profile.fullTitle}** ${paperSpec.code} (${paperSpec.title}) 공식 Markscheme 채점관입니다.`,
          '개별 학습 노트가 아닌 오직 **공식 IB Syllabus 및 Markscheme 기준(M1/A1/R1 또는 Level Band Descriptor)**에 따라 학생이 제출한 답안을 엄격하게 채점하고 피드백하세요.',
          '',
          '[출력 형식 — Markdown]',
          '1. **문항별 채점 결과 요약 표** (문항 / 획득 점수 / 만점 / 핵심 판정 사유)',
          '2. **IB Markscheme 키워드 및 서술 분석**: 인정된 포인트(✓)와 놓친 필수 키워드·감점 요인(✗)을 명확히 구분',
          '3. **7점 만점 모범 답안(Model Markscheme Response)**: 실제 시험에서 만점을 받는 영문 핵심 표현과 한국어 해설 병기',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = [
          `[출제된 ${paperSpec.code} 문제]`,
          questionText,
          '',
          '[학생 제출 답안]',
          userAnswer,
        ].join('\n');

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.25 },
        });
      });
    },

    getGeneralStrategyMatrix(subject, genCtx) {
      const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '일반과정 교과';
      const domainLabel = genCtx?.domainSummaryLabel || subjName;
      const goalLabel = genCtx?.goalInfo?.label || '내신 지필(객관식·서술형)';
      const modeTag = genCtx?.autoDetectMode
        ? '✨ 자동 과목 인식 ON'
        : genCtx?.integratedMode
          ? '🔗 다과목 통합 평가'
          : '📌 단일 과목 고정';

      return {
        badge: `일반과정 평가전략: ${domainLabel} · ${goalLabel} (${modeTag})`,
        subtext:
          '2022 개정 교육과정 기준 · 내신 지필 · 수행평가·세특 · 학력평가·수능 연계 · 4대 오답 원인 클리닉',
        actions: [
          {
            id: 'gen_blank_recall',
            label: '📝 백지 복습 & 핵심 암기 카드',
            promptFocus:
              '현재 필기 내용에서 핵심 개념·공식·용어를 가린 [백지 복습 빈칸 테스트] 8문항과 [핵심 암기 플래시카드(앞면 질문 / 뒷면 정답)]를 생성하세요. 정답은 맨 아래 접힌 해설 구역으로 분리해 인출 연습이 가능하게 작성하세요.',
          },
          {
            id: 'gen_csat_variant',
            label: '🎯 내신·수능형 변형 문제 & ①~⑤ 선지 분석',
            promptFocus:
              '현재 학습 단원 기반으로 국내 고교 내신 및 수능·학평 스타일의 5지선다형 2문항과 서답형 1문항을 출제하고, 각 문항의 ①~⑤ 모든 선지가 왜 맞고 왜 틀렸는지 정오답 근거와 함정 포인트를 상세히 해설하세요.',
          },
          {
            id: 'gen_error_clinic',
            label: '🩺 오답 원인 클리닉 (4대 유형 처방)',
            promptFocus:
              '이 단원에서 고교 학생들이 가장 자주 틀리는 실수 패턴을 반드시 4가지 원인 [개념 부족 / 선지 함정 / 조건 누락 / 시간·계산 실수]으로 분류하고, 각 유형별 대표 오답 사례와 시험장 즉시 적용 체크리스트를 제시하세요.',
          },
          {
            id: 'gen_seteuk_idea',
            label: '🔬 수행평가 · 세특(학생부) 주제 설계',
            promptFocus:
              '현재 노트의 교과 핵심 개념을 바탕으로 학생부종합전형(세특)과 수행평가에 활용할 수 있는 심화 탐구 보고서 주제 3가지(진로 연계)와 각 주제의 탐구 동기, 탐구 과정, 예상 결론 및 후속 탐구 질문을 제안하세요.',
          },
        ],
      };
    },

    async generateSeteukPlan({ apiKey, model, subject, career, concept, mode, draft }) {
      return enqueueRequest(async () => {
        const subjName = subject ? `${subject.name} (${subject.level || '교과'})` : '고교 교과';
        const isReview = mode === 'review';
        const systemInstruction = isReview
          ? [
              `당신은 대한민국 고등학교 학생부종합전형(학종) 입학사정관이자 **${subjName}** 교과 세특 지도 교사입니다.`,
              '학생이 작성한 심화 탐구 보고서·세특 초안을 학종 평가 3요소(학업역량 · 진로역량 · 공동체역량) 관점에서 정밀 첨삭하세요.',
              '1) 교과 개념 정확성 및 심화도 평가 (상/중/하)',
              '2) 진로 연계성 및 탐구 동기 구체성 피드백',
              '3) 생기부 세특(500자) 요약 기재 예시 문장 제안',
              '4) 보완해야 할 구체적 수정 포인트 3가지',
              ...getMathLatexRules(),
            ].join('\n')
          : [
              `당신은 2022 개정 교육과정 고등학교 **${subjName}** 심화 탐구 보고서·세특(세부능력 및 특기사항) 전문 멘토입니다.`,
              '학생의 희망 진로와 교과 개념을 자연스럽게 연결한 고품질 탐구 보고서 설계안을 작성하세요.',
              '1) 추천 심화 탐구 주제 2가지 (구체적·차별화된 학술 제목)',
              '2) 선정한 1순위 주제의 **탐구 동기 초안** (교과 수업 호기심 → 심화 확장 흐름)',
              '3) **탐구 보고서 상세 목차** (서론 · 이론적 배경 · 탐구/실험/자료 분석 · 결론 및 후속 탐구)',
              '4) 참고할 만한 공신력 있는 학술 키워드/자료 탐색 가이드',
              ...getMathLatexRules(),
            ].join('\n');

        const userText = isReview
          ? `[과목]: ${subjName}\n[희망 진로]: ${career || '미지정'}\n[연계 교과 개념]: ${concept || '미지정'}\n\n[학생 탐구 보고서/세특 초안]\n${draft}`
          : `[과목]: ${subjName}\n[희망 진로/전공]: ${career || '미지정 (범용 심화)'}\n[연계 교과 핵심 개념]: ${concept || '해당 과목 주요 단원'}\n\n위 조건으로 심화 탐구 보고서 주제·목차·탐구 동기 초안을 설계해 주세요.`;

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.45 },
        });
      });
    },

    async generateCsatPractice({ apiKey, model, subject, examSpec, topicFocus }) {
      return enqueueRequest(async () => {
        const subjName = subject ? `${subject.name} (${subject.level || '고교'})` : '고교 교과';
        const systemInstruction = [
          `당신은 대한민국 2022 개정 교육과정 **${subjName}** 내신·수능(평가원/교육청 학력평가) 전문 출제 위원입니다.`,
          `선택된 시험 유형: **${examSpec.code} — ${examSpec.title}** (${examSpec.format}).`,
          '[독립 출제 원칙]',
          '- 개인 학습 노트를 참조하지 않고, 오직 2022 개정 교육과정 공식 성취기준과 최신 내신·모의고사 출제 경향에 따라 실전 변형 문제 1세트를 출제하세요.',
          '- 5지선다형은 반드시 ①, ②, ③, ④, ⑤ 선지를 모두 매력적인 오답 함정과 함께 구성하고, 서답형은 명확한 [조건]과 배점을 제시하세요.',
          '- 정답과 해설은 아직 공개하지 말고 문제만 깔끔한 Markdown으로 제시하세요.',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = `2022 개정 ${subjName} ${examSpec.title} 실전 변형 문제를 출제해 주세요.${topicFocus ? ` 집중 단원/주제: ${topicFocus}` : ''}`;

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.5 },
        });
      });
    },

    async gradeCsatAnswer({ apiKey, model, subject, examSpec, questionText, userAnswer }) {
      return enqueueRequest(async () => {
        const subjName = subject ? `${subject.name} (${subject.level || '고교'})` : '고교 교과';
        const systemInstruction = [
          `당신은 대한민국 **${subjName}** ${examSpec.title} 정밀 채점 및 오답 클리닉 튜터입니다.`,
          '학생의 답안을 채점하고 아래 3가지를 반드시 포함해 해설하세요:',
          '1. **정답 판정 및 획득 점수**',
          '2. **①~⑤ 모든 선지 정오답 근거 분석** (서답형인 경우 채점 요소별 부분점수 기준 제시)',
          '3. **4대 오답 원인 클리닉 분류**: 학생 답안의 취약점을 `[개념 부족 / 자료 해석 / 조건 누락 / 계산 실수]` 중 해당하는 유형으로 진단하고, 동일 실수 방지를 위한 핵심 처방을 제시하세요.',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = `[출제 문제]\n${questionText}\n\n[학생 제출 답안]\n${userAnswer}`;

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.25 },
        });
      });
    },

    async runGenClinic({ apiKey, model, gradeInfo, domainInfo, selectedDomains, autoDetectMode, integratedMode, goalInfo, questionOrTopic, studentAnswer }) {
      return enqueueRequest(async () => {
        const domainList = Array.isArray(selectedDomains) && selectedDomains.length > 0 ? selectedDomains : [domainInfo];
        const domainPool = domainList.map((d) => `${d.displayLabel || d.label}(${d.subSubjects || ''})`).join(', ');
        const combinedCriteria = domainList.map((d) => `- [${d.displayLabel || d.label}] ${d.criteria}`).join('\n');

        const subjectModeBlock = autoDetectMode
          ? [
              `[✨ 자동 과목 인식 모드 (기본 적용 중) — 선택된 과목 후보군: ${domainPool}]`,
              '- 아래 입력된 문제·지문·서술형 답안의 핵심 개념, 전문 용어, 수식, 문항 형식을 분석해 선택된 후보군 중 **실제 해당하는 과목 1개**를 자동으로 판별하세요.',
              `- 반드시 응답의 맨 첫 줄에 다음 형식을 그대로 표기하세요: > **[자동 인식 과목: 판별된 과목명 / ${goalInfo.label} 전략]**`,
              '- 판별된 과목의 채점 기준을 적용해 아래 진단을 수행하세요.',
            ]
          : integratedMode
            ? [
                `[🔗 다과목 통합 평가 모드 — 선택된 과목군: ${domainPool}]`,
                `- 반드시 응답의 맨 첫 줄에 다음 형식을 표기하세요: > **[다과목 통합 평가: ${domainList.map((d) => d.displayLabel || d.label).join(' · ')} / ${goalInfo.label} 전략]**`,
                '- 선택된 과목들의 공통 논리와 융합 관점을 함께 반영해 진단하세요.',
              ]
            : [`[단일 과목 고정 모드]: ${domainList[0].displayLabel || domainList[0].label}`];

        const systemInstruction = [
          `당신은 대한민국 고등학교 2022 개정 교육과정 **${gradeInfo.label}** 수석 평가 교사이자 4대 오답 원인 클리닉 전문가입니다.`,
          '- 현재 모드는 일반과정 전용입니다. 절대 IB 관련 용어(IB, HL, SL, Core, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
          `현재 평가 유형: **${goalInfo.label}**`,
          ...subjectModeBlock,
          `[학년별 평가 전략]\n${gradeInfo.strategy}`,
          `[후보 과목군별 특화 채점 기준]\n${combinedCriteria}`,
          '',
          '[필수 출력 구조 — Markdown]',
          '1. **4대 오답 원인 정밀 진단**: 아래 4가지 중 해당하는 원인을 명확히 판정하고 근거를 제시하세요.',
          '   - `개념 부족` / `선지 함정` / `조건 누락` / `시간·계산 실수`',
          '2. **내신 서술형 감점 요소 & 선지 근거 대조**:',
          '   - 서술형 조건(글자 수, 핵심 키워드 포함, 논리 비약) 관점의 감점 포인트 및 수정 문장 제시',
          '   - 객관식/수능형인 경우 오답 선지 함정(주체 왜곡·인과 전도·범위 과장·축 변수 오류 등)을 교과서 원문 기준으로 대조',
          '3. **만점 모범 답안(교과 핵심 키워드 강조)**',
          '4. **3일 뒤 · 7일 뒤 백지 재복습 체크 포인트 (3가지)**',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = [
          `[문항 / 출제 조건 / 틀린 문제]`,
          questionOrTopic,
          '',
          `[학생 작성 답안 / 풀이 과정]`,
          studentAnswer,
        ].join('\n');

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.25 },
        });
      });
    },

    async runGenRubricDesign({ apiKey, model, gradeInfo, domainInfo, selectedDomains, autoDetectMode, integratedMode, goalInfo, topic, rubricText }) {
      return enqueueRequest(async () => {
        const domainList = Array.isArray(selectedDomains) && selectedDomains.length > 0 ? selectedDomains : [domainInfo];
        const domainPool = domainList.map((d) => `${d.displayLabel || d.label}(${d.subSubjects || ''})`).join(', ');
        const combinedCriteria = domainList.map((d) => `- [${d.displayLabel || d.label}] ${d.criteria}`).join('\n');

        const subjectModeBlock = autoDetectMode
          ? [
              `[✨ 자동 과목 인식 모드 (기본 적용 중) — 선택된 과목 후보군: ${domainPool}]`,
              '- 입력된 수행평가 주제와 루브릭의 핵심 개념·용어를 분석해 선택된 후보군 중 **실제 해당하는 과목 1개**를 자동으로 판별하세요.',
              `- 반드시 응답의 맨 첫 줄에 다음 형식을 그대로 표기하세요: > **[자동 인식 과목: 판별된 과목명 / ${goalInfo.label} 전략]**`,
              '- 판별된 과목의 2022 개정 교육과정 성취기준과 세특 기재 원칙을 적용해 설계하세요.',
            ]
          : integratedMode
            ? [
                `[🔗 다과목 통합·융합 세특 설계 모드 — 선택된 과목군: ${domainPool}]`,
                `- 반드시 응답의 맨 첫 줄에 다음 형식을 표기하세요: > **[다과목 융합 설계: ${domainList.map((d) => d.displayLabel || d.label).join(' + ')} / ${goalInfo.label} 전략]**`,
                '- 선택된 여러 교과 개념을 유기적으로 융합한 심화 탐구 보고서 구조와 과목별 세특 연계 포인트를 함께 제시하세요.',
              ]
            : [`[단일 과목 고정 모드]: ${domainList[0].displayLabel || domainList[0].label}`];

        const systemInstruction = [
          `당신은 대한민국 고등학교 2022 개정 교육과정 **${gradeInfo.label}** 수행평가 채점 교사이자 학생부종합전형(세특) 전문 멘토입니다.`,
          '- 현재 모드는 일반과정 전용입니다. 절대 IB 관련 용어(IB, HL, SL, Core, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
          `현재 평가 유형: **${goalInfo.label}**`,
          ...subjectModeBlock,
          `[학년별 전략]\n${gradeInfo.strategy}`,
          `[후보 과목군별 특화 기준]\n${combinedCriteria}`,
          '',
          '[필수 출력 구조 — Markdown]',
          '1. **수행평가 루브릭 고배점 핵심 항목 분석**: 입력된 평가 기준(루브릭)에서 만점을 가르는 배점이 큰 핵심 항목과 감점 주의 포인트를 우선순위 표로 정리',
          '2. **4단계 탐구 보고서 · 발표 개요 설계**:',
          '   - **① 탐구 동기 (수업 개념 출발)**: 교과서·수업 프린트 개념에서 자연스럽게 출발하는 구체적 문제의식',
          '   - **② 탐구 과정 (자료·실험·분석)**: 교과 이론 적용 방법, 활용할 공신력 있는 데이터·실험·문헌 분석 단계',
          '   - **③ 결과 및 한계점**: 예상 결론 도출 및 탐구 방법·자료의 객관적 한계 성찰',
          '   - **④ 후속 탐구 질문**: 심화 확장 또는 진로 연계 후속 질문 2가지',
          '3. **생활기록부 세특(500자) 반영 포인트 & 기재 예시 문장**',
          ...getMathLatexRules(),
        ].join('\n');

        const userText = [
          `[수행평가 주제]: ${topic}`,
          `[평가 기준 (루브릭 및 배점)]:`,
          rubricText || '(루브릭 미입력 — 일반 고교 수행평가 표준 기준: 개념 정확성 30%, 탐구 과정·자료 분석 40%, 논리성·발표/보고서 완성도 30% 적용)',
        ].join('\n');

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.4 },
        });
      });
    },

    async translateSelectionWithContext({ apiKey, model, selectedText, surroundingContext, subjectName, targetLang }) {
      const systemInstruction = [
        `당신은 **${subjectName || '다국어 학습'}** 전문 학술 번역가이자 언어 튜터입니다.`,
        `사용자가 학습 자료에서 선택한 텍스트를 앞뒤 문맥과 교과목 전문 용어 맥락을 반영해 **${targetLang}**로 정확하고 자연스럽게 번역하고 해설하세요.`,
        '원문 언어(영어, 한국어, 일본어, 중국어, 스페인어, 프랑스어, 독일어 등)는 자동 감지하세요.',
        '',
        '반드시 아래 JSON 형식만 출력하세요 (코드 펜스 없이 순수 JSON 객체):',
        '{',
        '  "detectedLang": "감지된 원문 언어명 (예: 영어, 일본어, 프랑스어)",',
        '  "kind": "단어/숙어" 또는 "문장/구문",',
        '  "translation": "앞뒤 문맥과 과목 전문 용어를 살린 자연스러운 도착 언어 번역",',
        '  "analysis": "단어/숙어인 경우: 문맥 속 정확한 품사·의미·핵심 유의어/반의어 설명. 문장인 경우: 핵심 문법·구문 구조 및 글의 흐름상 역할 요약 (2~4줄)",',
        '  "vocabNote": "노트/단어장에 바로 저장할 1줄 핵심 요약 (예: **원문** → 번역 : 핵심 포인트)"',
        '}',
      ].join('\n');

      const userText = [
        `[현재 과목]: ${subjectName || '일반 학습'}`,
        `[도착 언어]: ${targetLang}`,
        `[선택한 텍스트]: ${selectedText}`,
        `[앞뒤 주변 문맥 (2~3문장)]:`,
        surroundingContext || selectedText,
      ].join('\n');

      const raw = await callGemini({
        apiKey,
        model,
        systemInstruction,
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      });

      try {
        const cleaned = String(raw || '')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned);
        return {
          detectedLang: parsed.detectedLang || '자동 감지',
          kind: parsed.kind || (selectedText.split(/\s+/).length <= 4 ? '단어/숙어' : '문장/구문'),
          translation: parsed.translation || cleaned,
          analysis: parsed.analysis || '',
          vocabNote: parsed.vocabNote || `**${selectedText}** → ${parsed.translation || ''}`,
        };
      } catch (_) {
        return {
          detectedLang: '자동 감지',
          kind: selectedText.split(/\s+/).length <= 4 ? '단어/숙어' : '문장/구문',
          translation: String(raw || '').trim(),
          analysis: '문맥 기반 번역 결과입니다.',
          vocabNote: `**${selectedText}** → ${String(raw || '').trim()}`,
        };
      }
    },

    async translateFullMaterial({ apiKey, model, note, subject, subjectName, targetLang, onStatus }) {
      const subjectObj = subject || { name: subjectName || '일반 학습', level: '' };
      return runWithPdfFallback(note, onStatus, async (forcePdfTextMode) => {
        const materialParts = await buildMaterialParts(note, subjectObj, apiKey, onStatus, {
          forcePdfTextMode,
        });
        if (!materialParts || materialParts.length === 0) {
          throw new Error('번역할 텍스트 노트나 첨부 자료(PDF/이미지)가 없습니다. 먼저 학습 자료를 입력하거나 업로드해 주세요.');
        }

        const systemInstruction = [
          `당신은 **${subjectName || '다국어 학습'}** 전문 학술 번역가입니다.`,
          `제공된 학습 자료(텍스트 노트, PDF 문서, 또는 이미지 속 텍스트 OCR 포함)의 전체 내용을 **${targetLang}**로 정확하고 자연스럽게 번역하세요.`,
          '',
          '[번역 원칙]',
          '- 원문의 제목, 문단 구분, 글머리 기호, 표(Markdown Table) 구조를 최대한 유지하세요.',
          '- 수학·과학 수식($...$, $$...$$)과 고유 학술 기호는 원형 그대로 보존하세요.',
          '- 이미지 자료가 포함된 경우 이미지 내 텍스트를 정확히 판독(OCR)한 뒤 문맥에 맞게 자연스럽게 번역하세요.',
          '- 과목 전문 용어는 필요 시 원어 병기(예: `적분인자(Integrating Factor)`)로 학습 이해도를 높이세요.',
        ].join('\n');

        return callGemini({
          apiKey,
          model,
          systemInstruction,
          contents: [
            {
              role: 'user',
              parts: [
                ...materialParts,
                { text: `\n위 학습 자료 전체를 문단 구조와 수식을 유지하여 자연스러운 **${targetLang}**로 번역해 주세요.` },
              ],
            },
          ],
          generationConfig: { temperature: 0.25 },
        });
      });
    },

    async generateAssignmentSubtasks({ apiKey, model, subjectName, assignmentTitle, assignmentType, dueDate, memo, isGeneral }) {
      const trackRules = isGeneral
        ? [
            '당신은 대한민국 고등학교 2022 개정 교육과정(내신·수행평가·탐구 보고서) 학습 플래너 코치입니다.',
            '절대 IB 전용 용어(IB, HL, SL, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점)를 사용하지 마세요.',
          ]
        : [
            '당신은 IB Diploma Programme(IA, EE, TOK, Problem Set) 전문 학업 관리 코치입니다.',
            'IB 공식 평가 기준과 제출 마감 일정에 맞춰 실행 가능한 단계별 계획을 설계하세요.',
          ];

      const systemInstruction = [
        ...trackRules,
        '사용자의 과제 정보를 바탕으로 바로 실행할 수 있는 **3~5단계 세부 실행 체크리스트**를 생성하세요.',
        '각 단계는 구체적 행동 동사로 작성하고 45자 이내로 간결하게 정리하세요.',
        '',
        '반드시 아래 순수 JSON 객체 형식만 반환하세요 (코드 펜스 금지):',
        '{',
        '  "steps": [',
        '    "1단계: 구체적 실행 항목",',
        '    "2단계: 구체적 실행 항목",',
        '    "3단계: 구체적 실행 항목",',
        '    "4단계: 구체적 실행 항목"',
        '  ]',
        '}',
      ].join('\n');

      const userText = [
        `[과목]: ${subjectName || '일반 과목'}`,
        `[과제 유형]: ${assignmentType || '기타'}`,
        `[과제명]: ${assignmentTitle}`,
        dueDate ? `[마감일]: ${dueDate}` : '',
        memo ? `[세부 메모]: ${memo}` : '',
        '위 과제를 완수하기 위한 3~5단계 실행 체크리스트를 JSON으로 만들어 주세요.',
      ]
        .filter(Boolean)
        .join('\n');

      const raw = await callGemini({
        apiKey,
        model,
        systemInstruction,
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          temperature: 0.35,
          responseMimeType: 'application/json',
        },
      });

      const cleaned = String(raw || '')
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let steps = [];
      try {
        const parsed = JSON.parse(cleaned);
        if (parsed && Array.isArray(parsed.steps)) {
          steps = parsed.steps.map((s) => String(s || '').trim()).filter(Boolean);
        }
      } catch (_) {
        steps = cleaned
          .split('\n')
          .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter(Boolean);
      }

      if (steps.length === 0) {
        throw new Error('세부 실행 단계를 해석하지 못했습니다. 다시 시도해 주세요.');
      }

      return steps.slice(0, 5).map((text, idx) => ({
        id: `st_${Date.now()}_${idx}`,
        text,
        done: false,
      }));
    },

    async analyzeHandwritingCoaching({ apiKey, model, subject, noteTitle, noteContent, canvasBase64, isGeneral }) {
      const subjName = subject ? `${subject.name}${subject.level ? ` (${subject.level})` : ''}` : '일반 학습';
      const trackRules = isGeneral
        ? [
            `당신은 대한민국 고등학교 2022 개정 교육과정 **${subjName}** 전문 학습 코치입니다.`,
            '- 현재 모드는 일반과정(내신·수능·세특) 전용입니다. 절대 IB 관련 용어(IB, HL, SL, Core, IA, EA, EE, TOK, Criterion, Paper 1/2/3, 7점 만점, Markscheme)를 사용하지 마세요.',
          ]
        : [
            `당신은 IB Diploma Programme **${subjName}** 전문 1:1 학습 코치입니다.`,
            '- IB 공식 개념, Command Terms 및 논리 전개 기준에 맞춰 단계별로 코칭하세요.',
          ];

      const systemInstruction = [
        ...trackRules,
        ...getMathLatexRules(),
        '',
        '[핵심 코칭 원칙 — 정답 직행 금지 · 단계별 사고 유도]',
        '- 학생이 손글씨 필기 이미지 또는 텍스트 노트에 적은 풀이를 보고, 바로 최종 정답만 내놓지 마세요.',
        '- 반드시 아래 **4단 구조**를 정확히 지켜 Markdown으로 응답하세요:',
        '',
        '## 1. 필기 인식 요약',
        '- 이미지/텍스트에서 읽어낸 문제 조건과 학생이 마지막으로 적은 수식·논리 단계를 `$$...$$` 또는 `$...$` 수식으로 깔끔하게 정리해 주세요. (학생이 글씨 인식이 맞는지 바로 확인할 수 있도록 작성)',
        '',
        '## 2. 막힌 지점 / 오류 진단',
        '- 학생이 풀이를 멈춘 지점의 원인(핵심 개념 누락, 부호·계산 실수, 주어진 조건 미활용, 식 변형 방향 착오 등)을 정확하고 친절하게 짚어주세요.',
        '',
        '## 3. 다음 한 단계 힌트 (스텝 바이 스텝)',
        '- 최종 정답을 스포일러하지 말고, **바로 다음 줄에 적어야 할 핵심 공식이나 접근 방향 1단계만** 제시해 학생이 스스로 이어서 풀 수 있게 유도하세요.',
        '',
        '<details>',
        '<summary>📖 전체 풀이 및 검산 보기 (힌트를 보고도 막힐 때만 펼쳐보세요)</summary>',
        '',
        '- 위 힌트 이후의 전체 단계별 모범 풀이 과정과 최종 답, 검산 포인트를 상세히 작성하세요.',
        '',
        '</details>',
      ].join('\n');

      const parts = [];
      if (canvasBase64) {
        const cleanB64 = String(canvasBase64).replace(/^data:image\/\w+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'image/png',
            data: cleanB64,
          },
        });
      }

      const textPrompt = [
        `[과목]: ${subjName} (${isGeneral ? '일반과정 내신·수능' : 'IB 과정'})`,
        noteTitle ? `[노트 제목]: ${noteTitle}` : '',
        noteContent && noteContent.trim()
          ? `[텍스트 노트 / 문제 지문]\n${noteContent.trim()}`
          : '[텍스트 노트]: (별도 타이핑 없음 — 첨부된 손글씨 필기 이미지를 판독해 주세요)',
        canvasBase64
          ? '\n위 손글씨 필기 이미지와 텍스트 노트를 함께 분석해 4단 구조로 풀이 막힘 진단 및 다음 한 단계 힌트를 제공해 주세요.'
          : '\n위 텍스트 노트의 풀이를 분석해 4단 구조로 풀이 막힘 진단 및 다음 한 단계 힌트를 제공해 주세요.',
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.push({ text: textPrompt });

      return callGemini({
        apiKey,
        model,
        systemInstruction,
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.3 },
      });
    },
  };

  global.StudyApp.Gemini = Gemini;
})(window);
