import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider, QuotaError } from "../src/provider.js";

const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const err = (status: number) => new Response(JSON.stringify({ error: { code: status, message: "x" } }), { status });

afterEach(() => vi.unstubAllGlobals());

describe("GeminiProvider – מעבר בין מודלים ומפתחות", () => {
  it("מודל עמוס (503) ← המודל הבא; מפתח במכסה (429) ← המפתח הבא", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const model = url.split("/models/")[1]!.split(":")[0]!;
      const key = (init.headers as Record<string, string>)["x-goog-api-key"]!;
      seen.push(`${model}/${key}`);
      if (model === "m1") return err(503);
      if (key === "k1") return err(429);
      return ok("שלום");
    }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const p = new GeminiProvider(["k1", "k2"], ["m1", "m2"]);
    await expect(p.generate("s", [{ role: "user", text: "q" }], [], { json: false })).resolves.toEqual({ text: "שלום" });
    expect(seen).toEqual(["m1/k1", "m2/k1", "m2/k2"]);
    // m1 נח עכשיו – לא נוסה שוב
    seen.length = 0;
    await p.generate("s", [{ role: "user", text: "q" }], [], { json: false });
    expect(seen.some((s) => s.startsWith("m1"))).toBe(false);
  });

  it("כל המודלים נפלו ← QuotaError (היועץ עובר לתבנית)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => err(503)));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const p = new GeminiProvider(["k1"], ["m1", "m2"]);
    await expect(p.generate("s", [{ role: "user", text: "q" }], [], { json: false })).rejects.toBeInstanceOf(QuotaError);
  });

  it("thoughtSignature נשמר ומוחזר בתור הבא", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: "t", args: {} }, thoughtSignature: "SIG" }] } }] }), { status: 200 });
    }));
    const p = new GeminiProvider(["k"], ["m"]);
    const r = await p.generate("s", [{ role: "user", text: "q" }], [], { json: false });
    expect(r.calls?.[0]?.sig).toBe("SIG");
    await p.generate("s", [{ role: "user", text: "q" }, { role: "model", calls: r.calls! }], [], { json: false });
    expect(bodies[1].contents[1].parts[0].thoughtSignature).toBe("SIG");
  });
});
