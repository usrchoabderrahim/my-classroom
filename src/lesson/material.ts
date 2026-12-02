/* Study material: long text is cut into numbered passages, so each part sends only what it needs.
   PDFs are read in the browser with pdf.js; the file never leaves your computer, only its text. */

export const LIMIT = 30_000;
const BLOCK = 1500;

export function toPassages(text: string): string[] {
  const out: string[] = [];
  let buf = '';
  text.replace(/\r/g, '').split(/\n\s*\n/).forEach(para => {
    for (let i = 0; i < para.length; i += BLOCK) {
      const piece = para.slice(i, i + BLOCK).trim();
      if (!piece) continue;
      if (buf && buf.length + piece.length > BLOCK) { out.push(buf); buf = ''; }
      buf += (buf ? '\n\n' : '') + piece;
    }
  });
  if (buf) out.push(buf);
  return out;
}

type PdfDoc = { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }> }> };

export async function openPdf(file: File): Promise<PdfDoc> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // pdf.js 6 no longer evaluates code from fonts, so a crafted PDF cannot run script here.
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise as unknown as Promise<PdfDoc>;
}

/** Reads pages from..to, stopping before the text limit. */
export async function readPages(pdf: PdfDoc, from: number, to: number) {
  const pages: string[] = [];
  let total = 0, empty = 0, n = from;
  for (; n <= to; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    const text = content.items.map(i => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('').trim();
    if (!text) { empty++; continue; }
    if (total + text.length > LIMIT && pages.length) break;
    pages.push(text);
    total += text.length;
  }
  return { text: pages.join('\n\n'), empty, stoppedAt: n <= to ? n : null };
}
