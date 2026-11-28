import React, { useMemo } from 'react';
import katex from 'katex';
import { cn } from '@/lib/utils.ts';

function sanitizeBasicHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

function renderWithKatex(html: string): string {
  const clean = sanitizeBasicHtml(html);

  // Display math $$...$$
  const withDisplay = clean.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return `$$${expr}$$`;
    }
  });

  // Inline math $...$ (avoid matching prices like $100)
  return withDisplay.replace(/(^|[^\\])\$([^\s$][^$\n]*?)\$/g, (full, prefix: string, expr: string) => {
    if (/^\d+(?:\.\d+)?$/.test(expr.trim())) return full;
    try {
      return `${prefix}${katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false })}`;
    } catch {
      return full;
    }
  });
}

export function RichContent({
  html,
  className,
  inline,
}: {
  html: string | null | undefined;
  className?: string;
  inline?: boolean;
}) {
  const rendered = useMemo(() => {
    if (!html) return '';
    return renderWithKatex(html);
  }, [html]);

  const Tag = inline ? 'span' : 'div';
  return (
    <Tag
      className={cn(
        'prose prose-sm dark:prose-invert max-w-none [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[var(--border-subtle)] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-[var(--border-subtle)] [&_th]:bg-[var(--bg-elevated)] [&_th]:px-2.5 [&_th]:py-1.5 [&_img]:rounded-xl [&_img]:max-h-72 [&_img]:my-2',
        inline && 'inline [&>p]:inline',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  );
}
