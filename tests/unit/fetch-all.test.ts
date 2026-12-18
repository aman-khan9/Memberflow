import { describe, expect, it, vi } from "vitest";
import { fetchAll } from "@/lib/supabase/fetch-all";

/** Simulates PostgREST: inclusive range, capped at maxRows per response. */
function source(total: number, maxRows = 1000) {
  const all = Array.from({ length: total }, (_, i) => i);
  return vi.fn(async (from: number, to: number) => ({ data: all.slice(from, Math.min(to + 1, from + maxRows)), error: null }));
}

describe("fetchAll", () => {
  it("returns everything below one page in a single request", async () => {
    const page = source(10);
    expect(await fetchAll(page, { max: 2000 })).toEqual({ rows: [...Array(10).keys()], truncated: false, error: null });
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("pages past the server's max_rows cap", async () => {
    const page = source(2500);
    const result = await fetchAll(page, { max: 10_000 });
    expect(result.rows).toHaveLength(2500);
    expect(result.rows.at(-1)).toBe(2499);
    expect(result.truncated).toBe(false);
  });

  it("handles a total that is an exact multiple of the page size", async () => {
    const result = await fetchAll(source(2000), { max: 10_000 });
    expect(result.rows).toHaveLength(2000);
    expect(result.truncated).toBe(false);
  });

  it("stops at max and reports truncation only when more rows exist", async () => {
    expect(await fetchAll(source(3000), { max: 2000 })).toMatchObject({ truncated: true });
    expect((await fetchAll(source(3000), { max: 2000 })).rows).toHaveLength(2000);
    expect(await fetchAll(source(2000), { max: 2000 })).toMatchObject({ truncated: false });
  });

  it("surfaces errors", async () => {
    const page = vi.fn(async () => ({ data: null, error: { message: "boom" } }));
    expect(await fetchAll(page, { max: 10 })).toMatchObject({ error: { message: "boom" } });
  });
});
