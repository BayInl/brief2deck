import { describe, expect, it } from "vitest";
import { firstObject, ObjectScanner } from "./scan";

function scanAll(text: string, chunk = 7) {
  const out: Record<string, unknown>[] = [];
  const bad: string[] = [];
  const sc = new ObjectScanner((o) => out.push(o), (r) => bad.push(r));
  for (let i = 0; i < text.length; i += chunk) sc.push(text.slice(i, i + chunk));
  return { out, bad, pending: sc.pending() };
}

describe("ObjectScanner", () => {
  it("emits one-per-line objects incrementally", () => {
    const { out } = scanAll('{"a":1}\n{"a":2}\n{"a":3}\n', 3);
    expect(out.map((o) => o.a)).toEqual([1, 2, 3]);
  });

  it("handles pretty-printed objects, fences, prose and arrays", () => {
    const text = 'Sure! Here is the deck:\n```json\n[\n  {\n    "t": "a {brace} in string",\n    "n": {"x": 1}\n  },\n  {"t": "say \\"hi\\" }"}\n]\n```\nDone.';
    const { out } = scanAll(text, 5);
    expect(out).toEqual([{ t: "a {brace} in string", n: { x: 1 } }, { t: 'say "hi" }' }]);
  });

  it("repairs slightly broken objects (trailing commas, single quotes)", () => {
    const { out } = scanAll("{'a': 1, 'b': [1,2,],}");
    expect(out).toEqual([{ a: 1, b: [1, 2] }]);
  });

  it("exposes a truncated trailing object", () => {
    const { out, pending } = scanAll('{"a":1}\n{"a":2, "b": "cut');
    expect(out.length).toBe(1);
    expect(pending.startsWith('{"a":2')).toBe(true);
  });
});

describe("firstObject", () => {
  it("finds the object in a fenced reply", () => {
    expect(firstObject('```json\n{"x": [1, 2]}\n```')).toEqual({ x: [1, 2] });
  });
  it("repairs a truncated single object", () => {
    expect(firstObject('{"x": [1, 2')).toEqual({ x: [1, 2] });
  });
});
