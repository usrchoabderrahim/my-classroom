/* Reasoning models sometimes write their private thinking inside <think>…</think> in the answer itself.
   The class should only hear the answer, so this filter drops those blocks, even when a tag is split
   across two streamed pieces. */

const OPEN = '<think>';
const CLOSE = '</think>';

export class ThinkFilter {
  private buf = '';
  private inside = false;

  /** Feed one streamed piece, get back the text that is safe to show. */
  push(piece: string): string {
    this.buf += piece;
    let out = '';
    for (;;) {
      if (this.inside) {
        const end = this.buf.indexOf(CLOSE);
        if (end < 0) { this.buf = this.buf.slice(-(CLOSE.length - 1)); return out; }
        this.buf = this.buf.slice(end + CLOSE.length);
        this.inside = false;
        continue;
      }
      const start = this.buf.indexOf(OPEN);
      if (start >= 0) {
        out += this.buf.slice(0, start);
        this.buf = this.buf.slice(start + OPEN.length);
        this.inside = true;
        continue;
      }
      // Hold back a tail that could be the start of "<think>".
      const keep = partialTail(this.buf, OPEN);
      out += this.buf.slice(0, this.buf.length - keep);
      this.buf = this.buf.slice(this.buf.length - keep);
      return out;
    }
  }

  /** Call at the end: returns any held-back text that turned out not to be a tag. */
  flush(): string {
    const rest = this.inside ? '' : this.buf;
    this.buf = '';
    return rest;
  }
}

function partialTail(text: string, tag: string): number {
  for (let n = Math.min(tag.length - 1, text.length); n > 0; n--) {
    if (tag.startsWith(text.slice(-n))) return n;
  }
  return 0;
}

/** Whole-text version, also used to clean a reply that started with an unclosed think block. */
export function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/^\s+/, '');
}
