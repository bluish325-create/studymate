/* ==========================================================================
   study mate — Safe Recursive-Descent Scientific Calculator
   - Zero eval() / zero new Function()
   - Supports DEG/RAD, 2nd (inverse trig), Ans, Memory (MC/MR/M+/M-),
     History recall, keyboard input, and floating-point normalization.
   ========================================================================== */

(function (global) {
  'use strict';

  const MAX_HISTORY = 20;

  let angleMode = 'DEG'; // 'DEG' | 'RAD'
  let secondMode = false;
  let ansValue = 0;
  let memoryValue = 0;
  let historyList = [];
  let historyOpen = false;
  let bound = false;

  function normalizeNumber(n) {
    if (!Number.isFinite(n)) return n;
    if (Math.abs(n) < 1e-13) return 0;
    return Number(n.toPrecision(12));
  }

  function formatDisplayNumber(n) {
    if (!Number.isFinite(n)) return '오류';
    const norm = normalizeNumber(n);
    if (norm === 0) return '0';
    const abs = Math.abs(norm);
    if (abs >= 1e12 || (abs > 0 && abs < 1e-7)) {
      return norm.toExponential(8).replace(/\.?0+e/, 'e');
    }
    return String(norm);
  }

  function factorialInt(n) {
    if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) {
      throw new Error('팩토리얼(n!)은 0 이상의 정수만 가능합니다.');
    }
    if (n > 170) {
      throw new Error('계산 가능한 범위를 초과했습니다 (n <= 170).');
    }
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }

  function tokenize(rawExpr) {
    const expr = String(rawExpr || '')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/π/g, 'pi')
      .replace(/√/g, 'sqrt')
      .trim();

    if (!expr) return [];

    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // Number (including decimals & scientific notation like 1.5e-3 or 2E4)
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        let hasDot = false;
        while (i < expr.length && (/[0-9]/.test(expr[i]) || (expr[i] === '.' && !hasDot))) {
          if (expr[i] === '.') hasDot = true;
          numStr += expr[i++];
        }
        if (i < expr.length && (expr[i] === 'e' || expr[i] === 'E')) {
          const nextCh = expr[i + 1];
          const nextNext = expr[i + 2];
          if (/[0-9]/.test(nextCh) || ((nextCh === '+' || nextCh === '-') && /[0-9]/.test(nextNext))) {
            numStr += expr[i++]; // e/E
            if (expr[i] === '+' || expr[i] === '-') numStr += expr[i++];
            while (i < expr.length && /[0-9]/.test(expr[i])) {
              numStr += expr[i++];
            }
          }
        }
        const val = Number(numStr);
        if (!Number.isFinite(val)) {
          throw new Error('올바르지 않은 숫자 형식입니다.');
        }
        tokens.push({ type: 'num', value: val });
        continue;
      }

      // Identifiers (functions & constants)
      if (/[a-zA-Z]/.test(ch)) {
        let id = '';
        while (i < expr.length && /[a-zA-Z0-9]/.test(expr[i])) {
          id += expr[i++];
        }
        tokens.push({ type: 'id', value: id.toLowerCase() });
        continue;
      }

      // Operators & parens
      if ('+-*/^%!()'.includes(ch)) {
        tokens.push({ type: ch === '(' || ch === ')' ? 'paren' : 'op', value: ch });
        i++;
        continue;
      }

      throw new Error(`지원하지 않는 문자입니다: "${ch}"`);
    }

    // Insert implicit multiplication where mathematically standard
    const out = [];
    for (let k = 0; k < tokens.length; k++) {
      const cur = tokens[k];
      if (out.length > 0) {
        const prev = out[out.length - 1];
        const prevEndsValue =
          prev.type === 'num' ||
          (prev.type === 'id' && (prev.value === 'pi' || prev.value === 'e' || prev.value === 'ans')) ||
          (prev.type === 'paren' && prev.value === ')') ||
          (prev.type === 'op' && (prev.value === '!' || prev.value === '%'));
        const curStartsValue =
          cur.type === 'num' ||
          cur.type === 'id' ||
          (cur.type === 'paren' && cur.value === '(');
        if (prevEndsValue && curStartsValue) {
          out.push({ type: 'op', value: '*' });
        }
      }
      out.push(cur);
    }
    return out;
  }

  function evaluateExpression(rawExpr) {
    const tokens = tokenize(rawExpr);
    if (tokens.length === 0) return null;

    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parsePower();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = consume().value;
        const right = parsePower();
        if (op === '/') {
          if (right === 0) throw new Error('0으로 나눌 수 없습니다.');
          left = left / right;
        } else {
          left = left * right;
        }
      }
      return left;
    }

    function parsePower() {
      let base = parseUnary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parsePower(); // right-associative
        const res = Math.pow(base, exp);
        if (!Number.isFinite(res)) throw new Error('지수 계산 범위 오류입니다.');
        return res;
      }
      return base;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePostfix();
    }

    function parsePostfix() {
      let val = parsePrimary();
      while (peek() && peek().type === 'op' && (peek().value === '!' || peek().value === '%')) {
        const op = consume().value;
        if (op === '!') {
          val = factorialInt(val);
        } else if (op === '%') {
          val = val / 100;
        }
      }
      return val;
    }

    function applyTrig(fnName, arg) {
      const toRad = (x) => (angleMode === 'DEG' ? (x * Math.PI) / 180 : x);
      const fromRad = (x) => (angleMode === 'DEG' ? (x * 180) / Math.PI : x);

      switch (fnName) {
        case 'sin':
          return Math.sin(toRad(arg));
        case 'cos':
          return Math.cos(toRad(arg));
        case 'tan': {
          const rad = toRad(arg);
          if (Math.abs(Math.cos(rad)) < 1e-12) throw new Error('tan 값이 정의되지 않는 각도입니다.');
          return Math.tan(rad);
        }
        case 'asin':
          if (arg < -1 || arg > 1) throw new Error('sin⁻¹ 입력은 -1 ~ 1 범위여야 합니다.');
          return fromRad(Math.asin(arg));
        case 'acos':
          if (arg < -1 || arg > 1) throw new Error('cos⁻¹ 입력은 -1 ~ 1 범위여야 합니다.');
          return fromRad(Math.acos(arg));
        case 'atan':
          return fromRad(Math.atan(arg));
        case 'log':
          if (arg <= 0) throw new Error('log(x)는 양수(x > 0)만 가능합니다.');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('ln(x)는 양수(x > 0)만 가능합니다.');
          return Math.log(arg);
        case 'sqrt':
          if (arg < 0) throw new Error('음수의 제곱근은 실수 범위에서 계산할 수 없습니다.');
          return Math.sqrt(arg);
        case 'exp':
          return Math.exp(arg);
        case 'abs':
          return Math.abs(arg);
        default:
          throw new Error(`알 수 없는 함수: ${fnName}`);
      }
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error('수식이 완성되지 않았습니다.');

      if (tok.type === 'num') {
        consume();
        return tok.value;
      }

      if (tok.type === 'paren' && tok.value === '(') {
        consume();
        const val = parseExpr();
        const closeTok = peek();
        if (!closeTok || closeTok.type !== 'paren' || closeTok.value !== ')') {
          throw new Error('닫는 괄호 ")"가 필요합니다.');
        }
        consume();
        return val;
      }

      if (tok.type === 'id') {
        consume();
        if (tok.value === 'pi') return Math.PI;
        if (tok.value === 'e') return Math.E;
        if (tok.value === 'ans') return ansValue;

        const nextTok = peek();
        if (nextTok && nextTok.type === 'paren' && nextTok.value === '(') {
          consume();
          const arg = parseExpr();
          const closeTok = peek();
          if (!closeTok || closeTok.type !== 'paren' || closeTok.value !== ')') {
            throw new Error(`"${tok.value}("의 닫는 괄호가 필요합니다.`);
          }
          consume();
          return applyTrig(tok.value, arg);
        }
        const arg = parseUnary();
        return applyTrig(tok.value, arg);
      }

      throw new Error('수식 구문을 확인해 주세요.');
    }

    const result = parseExpr();
    if (pos < tokens.length) {
      throw new Error('수식 끝부분을 해석할 수 없습니다.');
    }
    return normalizeNumber(result);
  }

  function updatePreview() {
    const input = document.getElementById('sci-calc-expr');
    const preview = document.getElementById('sci-calc-preview');
    if (!input || !preview) return;
    const raw = input.value.trim();
    if (!raw) {
      preview.textContent = '0';
      preview.classList.remove('is-error');
      return;
    }
    try {
      const val = evaluateExpression(raw);
      preview.textContent = val === null ? '0' : `= ${formatDisplayNumber(val)}`;
      preview.classList.remove('is-error');
    } catch (err) {
      preview.textContent = err.message || '수식 오류';
      preview.classList.add('is-error');
    }
  }

  function insertText(snippet) {
    const input = document.getElementById('sci-calc-expr');
    if (!input) return;
    const start = input.selectionStart != null ? input.selectionStart : input.value.length;
    const end = input.selectionEnd != null ? input.selectionEnd : input.value.length;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    input.value = before + snippet + after;
    const nextPos = start + snippet.length;
    input.setSelectionRange(nextPos, nextPos);
    input.focus();
    updatePreview();
  }

  function handleBackspace() {
    const input = document.getElementById('sci-calc-expr');
    if (!input) return;
    const start = input.selectionStart != null ? input.selectionStart : input.value.length;
    const end = input.selectionEnd != null ? input.selectionEnd : input.value.length;
    if (start !== end) {
      input.value = input.value.slice(0, start) + input.value.slice(end);
      input.setSelectionRange(start, start);
    } else if (start > 0) {
      input.value = input.value.slice(0, start - 1) + input.value.slice(start);
      input.setSelectionRange(start - 1, start - 1);
    }
    input.focus();
    updatePreview();
  }

  function handleEquals() {
    const input = document.getElementById('sci-calc-expr');
    const preview = document.getElementById('sci-calc-preview');
    const ansEl = document.getElementById('sci-calc-ans-badge');
    if (!input || !preview) return;
    const raw = input.value.trim();
    if (!raw) return;
    try {
      const val = evaluateExpression(raw);
      if (val === null) return;
      const formatted = formatDisplayNumber(val);
      ansValue = val;
      if (ansEl) ansEl.textContent = `Ans ${formatted}`;
      historyList.unshift({ expr: raw, result: formatted });
      if (historyList.length > MAX_HISTORY) historyList.pop();
      renderHistory();
      input.value = formatted;
      input.setSelectionRange(formatted.length, formatted.length);
      preview.textContent = `= ${formatted}`;
      preview.classList.remove('is-error');
    } catch (err) {
      preview.textContent = err.message || '계산 오류';
      preview.classList.add('is-error');
    }
  }

  function toggleSign() {
    const input = document.getElementById('sci-calc-expr');
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) {
      insertText('-');
      return;
    }
    if (raw.startsWith('-(') && raw.endsWith(')')) {
      input.value = raw.slice(2, -1);
    } else if (raw.startsWith('-')) {
      input.value = raw.slice(1);
    } else {
      input.value = `-(${raw})`;
    }
    updatePreview();
  }

  function updateMemoryUI() {
    const memBadge = document.getElementById('sci-calc-mem-badge');
    if (!memBadge) return;
    memBadge.textContent = `M ${formatDisplayNumber(memoryValue)}`;
    memBadge.classList.toggle('hidden', memoryValue === 0);
  }

  function renderHistory() {
    const listEl = document.getElementById('sci-calc-history-list');
    if (!listEl) return;
    if (historyList.length === 0) {
      listEl.innerHTML = '<div class="sci-history-empty">아직 계산 기록이 없습니다.</div>';
      return;
    }
    const esc = global.StudyApp?.Markdown?.escapeHtml || ((s) => String(s || ''));
    listEl.innerHTML = historyList
      .map(
        (h, idx) => `
        <div class="sci-history-item">
          <button type="button" class="sci-history-expr" data-sci-hist-expr="${idx}" title="수식 불러오기">${esc(h.expr)}</button>
          <button type="button" class="sci-history-res" data-sci-hist-res="${idx}" title="결과값 불러오기">= ${esc(h.result)}</button>
        </div>
      `
      )
      .join('');

    listEl.querySelectorAll('[data-sci-hist-expr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = historyList[Number(btn.dataset.sciHistExpr)];
        const input = document.getElementById('sci-calc-expr');
        if (item && input) {
          input.value = item.expr;
          input.focus();
          updatePreview();
        }
      });
    });

    listEl.querySelectorAll('[data-sci-hist-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = historyList[Number(btn.dataset.sciHistRes)];
        if (item) insertText(item.result);
      });
    });
  }

  function updateModeButtons() {
    const degBtn = document.getElementById('btn-sci-angle-mode');
    const secBtn = document.getElementById('btn-sci-second');
    if (degBtn) degBtn.textContent = angleMode;
    if (secBtn) secBtn.classList.toggle('active', secondMode);
    document.querySelectorAll('#sci-calc-modal [data-sci-primary]').forEach((btn) => {
      btn.innerHTML = secondMode ? btn.dataset.sciSecondary : btn.dataset.sciPrimary;
    });
  }

  function bindEvents() {
    if (bound) return;
    const modal = document.getElementById('sci-calc-modal');
    if (!modal) return;
    bound = true;

    const input = document.getElementById('sci-calc-expr');
    if (input) {
      input.addEventListener('input', updatePreview);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleEquals();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (input.value) {
            input.value = '';
            updatePreview();
          } else {
            modal.classList.remove('open');
          }
        }
      });
    }

    document.getElementById('btn-sci-angle-mode')?.addEventListener('click', () => {
      angleMode = angleMode === 'DEG' ? 'RAD' : 'DEG';
      updateModeButtons();
      updatePreview();
    });

    document.getElementById('btn-sci-second')?.addEventListener('click', () => {
      secondMode = !secondMode;
      updateModeButtons();
    });

    document.getElementById('sci-calc-ans-badge')?.addEventListener('click', () => {
      insertText('Ans');
    });

    document.getElementById('btn-sci-history-toggle')?.addEventListener('click', () => {
      historyOpen = !historyOpen;
      const drawer = document.getElementById('sci-calc-history-drawer');
      if (drawer) drawer.classList.toggle('hidden', !historyOpen);
      renderHistory();
    });

    document.getElementById('btn-sci-clear-history')?.addEventListener('click', () => {
      historyList = [];
      renderHistory();
    });

    modal.querySelectorAll('[data-sci-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const txt = secondMode && btn.dataset.sciInsert2nd ? btn.dataset.sciInsert2nd : btn.dataset.sciInsert;
        insertText(txt);
      });
    });

    modal.querySelectorAll('[data-sci-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.sciAction;
        if (act === 'ac') {
          if (input) input.value = '';
          updatePreview();
        } else if (act === 'bs') {
          handleBackspace();
        } else if (act === 'eq') {
          handleEquals();
        } else if (act === 'sign') {
          toggleSign();
        } else if (act === 'recip') {
          if (input && input.value.trim()) {
            input.value = `1/(${input.value.trim()})`;
            updatePreview();
          } else {
            insertText('1/(');
          }
        } else if (act === 'mc') {
          memoryValue = 0;
          updateMemoryUI();
        } else if (act === 'mr') {
          insertText(formatDisplayNumber(memoryValue));
        } else if (act === 'mplus' || act === 'mminus') {
          try {
            const val = input && input.value.trim() ? evaluateExpression(input.value) : ansValue;
            if (Number.isFinite(val)) {
              memoryValue = normalizeNumber(memoryValue + (act === 'mplus' ? val : -val));
              updateMemoryUI();
            }
          } catch (_) {}
        }
      });
    });

    updateModeButtons();
    updateMemoryUI();
    renderHistory();
  }

  function open() {
    bindEvents();
    const modal = document.getElementById('sci-calc-modal');
    if (!modal) return;
    modal.classList.add('open');
    setTimeout(() => document.getElementById('sci-calc-expr')?.focus(), 50);
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.SciCalc = {
    open,
    evaluateExpression,
    normalizeNumber,
  };
})(window);
