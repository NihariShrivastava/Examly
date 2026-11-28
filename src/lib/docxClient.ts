import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { parseDocxHtmlToQuestions, type DocxParseResult } from '@shared/docxParser.ts';
import { uploadFileToR2 } from './api.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function parseDocxFileInBrowser(
  file: Blob,
  defaults: { positiveMarks?: number; negativeMarks?: number } = {},
): Promise<DocxParseResult> {
  const arrayBuffer = await file.arrayBuffer();

  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        const base64 = await image.read('base64');
        const mime = image.contentType || 'image/png';
        try {
          const byteChars = atob(base64);
          const bytes = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            bytes[i] = byteChars.charCodeAt(i);
          }
          const ext = mime.split('/')[1]?.split('+')[0] || 'png';
          const imgFile = new File([bytes], `docx-img-${Date.now()}.${ext}`, { type: mime });
          const uploaded = await uploadFileToR2(imgFile, 'questions');
          return { src: uploaded.url };
        } catch {
          return { src: `data:${mime};base64,${base64}` };
        }
      }),
    },
  );

  return parseDocxHtmlToQuestions(result.value, defaults);
}

export async function parsePdfFileInBrowser(
  file: Blob,
  defaults: { positiveMarks?: number; negativeMarks?: number } = {},
): Promise<DocxParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const htmlLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group text items by vertical Y position (within 3pt tolerance) to preserve lines
    const linesByY: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];
    for (const raw of content.items as any[]) {
      if (!raw || typeof raw.str !== 'string') continue;
      const str = raw.str;
      if (!str.trim()) continue;
      const x = raw.transform?.[4] ?? 0;
      const y = raw.transform?.[5] ?? 0;

      let line = linesByY.find((l) => Math.abs(l.y - y) <= 3.5);
      if (!line) {
        line = { y, items: [] };
        linesByY.push(line);
      }
      line.items.push({ x, str });
    }

    linesByY.sort((a, b) => b.y - a.y);
    const pageLines = linesByY
      .map((line) => {
        line.items.sort((a, b) => a.x - b.x);
        return line.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean);

    for (let li = 0; li < pageLines.length; li++) {
      const text = pageLines[li];
      // Skip running PDF page headers/footers (e.g., "Title | Subtitle Page 1" or "Page 2 of 6")
      const isEdgeLine = li === 0 || li === pageLines.length - 1;
      if (
        isEdgeLine &&
        (/\bPage\s+\d+(?:\s*(?:of|\/)\s*\d+)?\s*$/i.test(text) || /^\d+\s*$/.test(text))
      ) {
        continue;
      }
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      htmlLines.push(`<p>${escaped}</p>`);
    }
  }

  return parseDocxHtmlToQuestions(htmlLines.join('\n'), defaults);
}

export async function parseTestFileInBrowser(
  file: Blob,
  fileName: string,
  defaults: { positiveMarks?: number; negativeMarks?: number } = {},
): Promise<DocxParseResult> {
  if (fileName.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
    return parsePdfFileInBrowser(file, defaults);
  }
  return parseDocxFileInBrowser(file, defaults);
}
