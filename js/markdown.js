/* ==========================================================================
   StudyMate AI — Safe Markdown + KaTeX Math Rendering Pipeline
   Protects LaTeX math blocks before Markdown parsing to prevent broken syntax
   ========================================================================== */

(function (global) {
  'use strict';

  global.StudyApp = global.StudyApp || {};

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMathExpr(tex, displayMode) {
    const cleaned = (tex || '').trim();
    if (!cleaned) return '';

    if (global.katex && typeof global.katex.renderToString === 'function') {
      try {
        const html = global.katex.renderToString(cleaned, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false,
        });
        if (displayMode) {
          return '<div class="math-display-wrap">' + html + '</div>';
        }
        return html;
      } catch (err) {
        return '<code class="math-fallback">' + escapeHtml(cleaned) + '</code>';
      }
    }

    // Fallback when KaTeX CDN is unavailable (offline)
    return displayMode
      ? '<div class="math-display-wrap"><code>' + escapeHtml(cleaned) + '</code></div>'
      : '<code>' + escapeHtml(cleaned) + '</code>';
  }

  /**
   * Protects code spans/fences and LaTeX math expressions before Markdown parsing,
   * then restores and renders math using KaTeX.
   */
  function renderMarkdown(rawText) {
    if (!rawText) return '';
    let text = String(rawText);

    const codeTokens = [];
    const mathTokens = [];

    const storeCode = (match) => {
      const idx = codeTokens.length;
      codeTokens.push(match);
      return '@@CODE_TOKEN_' + idx + '@@';
    };

    const storeMath = (tex, displayMode) => {
      const idx = mathTokens.length;
      mathTokens.push({ tex, displayMode });
      return displayMode ? '@@MATH_BLOCK_' + idx + '@@' : '@@MATH_INLINE_' + idx + '@@';
    };

    // 1. Protect fenced code blocks (``` ... ```)
    text = text.replace(/```[\s\S]*?```/g, storeCode);

    // 2. Protect inline code (`...`)
    text = text.replace(/`[^`\n]+`/g, storeCode);

    // 3. Protect display math: $$...$$ and \[...\]
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => storeMath(tex, true));
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => storeMath(tex, true));

    // 4. Protect inline math: \(...\)
    text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => storeMath(tex, false));

    // 5. Protect inline math: $...$
    // Rejects leading/trailing whitespace inside $...$ so currency like "$100 and $200" stays literal
    text = text.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (full, prefix, tex) => {
      // Avoid accidental match across normal prose between two currency amounts (e.g. "$10 and $20")
      if (/^\d[\d,.]*\s+[a-zA-Z가-힣]/.test(tex)) {
        return full;
      }
      return prefix + storeMath(tex, false);
    });

    // 5.5 Fix CommonMark edge case: Korean particles immediately following **bold(text)**라
    text = text.replace(
      /\*\*([^*\n]+?[)\]}>"”'’」』》.!?])\*\*(?=[가-힣])/g,
      '<strong>$1</strong>'
    );

    // 6. Restore code blocks so marked renders them normally
    text = text.replace(/@@CODE_TOKEN_(\d+)@@/g, (_, i) => codeTokens[Number(i)]);

    // 7. Parse Markdown
    let html;
    if (global.marked && typeof global.marked.parse === 'function') {
      html = global.marked.parse(text, {
        gfm: true,
        breaks: true,
      });
    } else {
      html = '<p>' + escapeHtml(text).replace(/\n/g, '<br>') + '</p>';
    }

    // 8. Sanitize HTML via DOMPurify before injecting trusted KaTeX SVG/HTML
    if (global.DOMPurify && typeof global.DOMPurify.sanitize === 'function') {
      html = global.DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
      });
    }

    // 9. Restore math tokens with KaTeX rendered HTML
    html = html.replace(/<p>\s*@@MATH_BLOCK_(\d+)@@\s*<\/p>/g, (_, i) => {
      const item = mathTokens[Number(i)];
      return item ? renderMathExpr(item.tex, true) : '';
    });

    html = html.replace(/@@MATH_BLOCK_(\d+)@@/g, (_, i) => {
      const item = mathTokens[Number(i)];
      return item ? renderMathExpr(item.tex, true) : '';
    });

    html = html.replace(/@@MATH_INLINE_(\d+)@@/g, (_, i) => {
      const item = mathTokens[Number(i)];
      return item ? renderMathExpr(item.tex, false) : '';
    });

    return html;
  }

  /**
   * Renders Markdown + KaTeX suitable for inline elements (quiz options, headings).
   */
  function renderInline(rawText) {
    const html = renderMarkdown(rawText).trim();
    // Unwrap a single outer <p>...</p> for clean inline alignment
    const singleP = html.match(/^<p>([\s\S]*)<\/p>$/);
    if (singleP && !singleP[1].includes('</p>')) {
      return singleP[1];
    }
    return html;
  }

  global.StudyApp.Markdown = {
    render: renderMarkdown,
    renderInline,
    escapeHtml,
  };
})(window);
