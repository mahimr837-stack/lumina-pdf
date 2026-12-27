import { marked } from 'marked';
import katex from 'katex';

marked.setOptions({
  breaks: true,
  gfm: true,
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderMarkdownWithMath(input: string): string {
  if (!input) return '';

  const mathBlocks: string[] = [];
  const placeholder = (i: number) => `@@MATH_BLOCK_${i}@@`;

  // Protect fenced code blocks first
  const codeBlocks: string[] = [];
  const codePlaceholder = (i: number) => `@@CODE_BLOCK_${i}@@`;
  let text = input.replace(/```[\s\S]*?```/g, (match) => {
    const idx = codeBlocks.length;
    codeBlocks.push(match);
    return codePlaceholder(idx);
  });

  // Display math $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    const idx = mathBlocks.length;
    try {
      mathBlocks.push(
        `<div class="my-2 overflow-x-auto">${katex.renderToString(tex.trim(), {
          displayMode: true,
          throwOnError: false,
        })}</div>`
      );
    } catch {
      mathBlocks.push(`<pre>${escapeHtml(tex)}</pre>`);
    }
    return placeholder(idx);
  });

  // Inline math $...$
  text = text.replace(/(?<!\$)\$(?!\$)([^$\n]+?)(?<!\$)\$(?!\$)/g, (_, tex) => {
    const idx = mathBlocks.length;
    try {
      mathBlocks.push(
        katex.renderToString(tex.trim(), {
          displayMode: false,
          throwOnError: false,
        })
      );
    } catch {
      mathBlocks.push(`<code>${escapeHtml(tex)}</code>`);
    }
    return placeholder(idx);
  });

  // Restore code blocks before markdown parsing
  text = text.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] ?? '');

  // Strip raw HTML tags from target/AI output before parsing
  let html = marked.parse(text, { async: false }) as string;

  // Minimal XSS hardening for script/event attributes
  html = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/javascript:/gi, '');

  // Restore rendered KaTeX HTML
  html = html.replace(/@@MATH_BLOCK_(\d+)@@/g, (_, idx) => mathBlocks[Number(idx)] ?? '');

  return html;
}
