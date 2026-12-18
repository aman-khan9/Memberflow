/**
 * PostgREST caps every response at the project's `max_rows` (Supabase default:
 * 1000) and silently truncates anything above it, `.limit()` included. This
 * helper pages through a query with `.range()` so reports and exports see all
 * rows, up to an explicit `max`. The caller must order by a unique key so pages
 * are stable.
 */
export const PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function fetchAll<T>(
  page: (from: number, to: number) => PageResult<T>,
  { max, pageSize = PAGE_SIZE }: { max: number; pageSize?: number },
): Promise<{ rows: T[]; truncated: boolean; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += pageSize) {
    const to = Math.min(from + pageSize, max) - 1;
    const { data, error } = await page(from, to);
    if (error) return { rows, truncated: false, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < to - from + 1) return { rows, truncated: false, error: null };
  }
  // Reached max: probe for one more row to tell "exactly max" from "more exist".
  const { data } = await page(max, max);
  return { rows, truncated: (data?.length ?? 0) > 0, error: null };
}
