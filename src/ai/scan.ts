// Streaming top-level JSON object scanner.
// Feed text deltas; complete `{...}` objects are emitted as soon as their closing brace arrives.
// Robust to pretty-printed objects, ``` fences, prose between objects and a wrapping `[ ... ]`.
import { jsonrepair } from "jsonrepair";

export class ObjectScanner {
  private buf = "";
  private depth = 0;
  private inStr = false;
  private esc = false;
  private start = -1;
  private pos = 0;

  constructor(private readonly onObject: (obj: Record<string, unknown>, raw: string) => void, private readonly onBad?: (raw: string) => void) {}

  push(delta: string): void {
    this.buf += delta;
    for (; this.pos < this.buf.length; this.pos++) {
      const ch = this.buf[this.pos];
      if (this.inStr) {
        if (this.esc) this.esc = false;
        else if (ch === "\\") this.esc = true;
        else if (ch === '"') this.inStr = false;
        continue;
      }
      if (ch === '"') {
        if (this.depth > 0) this.inStr = true;
        continue;
      }
      if (ch === "{") {
        if (this.depth === 0) this.start = this.pos;
        this.depth++;
      } else if (ch === "}" && this.depth > 0) {
        this.depth--;
        if (this.depth === 0 && this.start >= 0) {
          this.emit(this.buf.slice(this.start, this.pos + 1));
          this.start = -1;
        }
      }
    }
    // keep memory bounded: drop consumed text when not inside an object
    if (this.depth === 0 && this.pos > 4096) {
      this.buf = this.buf.slice(this.pos);
      this.pos = 0;
    }
  }

  /** Text of an unfinished object at end of stream (e.g. truncated by maxTokens). */
  pending(): string {
    return this.depth > 0 && this.start >= 0 ? this.buf.slice(this.start) : "";
  }

  private emit(raw: string) {
    const obj = parseLoose(raw);
    if (obj) this.onObject(obj, raw);
    else this.onBad?.(raw);
  }
}

/** JSON.parse with jsonrepair fallback; returns null if the text is not an object. */
export function parseLoose(raw: string): Record<string, unknown> | null {
  for (const attempt of [raw, () => jsonrepair(raw)]) {
    try {
      const txt = typeof attempt === "string" ? attempt : attempt();
      const v = JSON.parse(txt);
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* try next */
    }
  }
  return null;
}

/** Extract the first JSON object from a whole response (fenced or with prose around it). */
export function firstObject(text: string): Record<string, unknown> | null {
  let found: Record<string, unknown> | null = null;
  const sc = new ObjectScanner((o) => {
    if (!found) found = o;
  });
  sc.push(text);
  if (!found) {
    const p = sc.pending();
    if (p) found = parseLoose(p);
  }
  return found;
}
