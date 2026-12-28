interface PageResult<Row> {
  data: Row[] | null;
  count: number | null;
  error: { code?: string; message: string } | null;
}

interface PageableQuery<Row> {
  range(from: number, to: number): PromiseLike<PageResult<Row>>;
}

/**
 * Runs a query selected with `count: "exact"` for one page of results.
 * PostgREST refuses a page that starts past the last row; it is empty here,
 * with the real total.
 */
export async function fetchPage<Row>(
  query: PageableQuery<Row>,
  offset: number,
  limit: number
): Promise<PageResult<Row>> {
  const page = await query.range(offset, offset + limit - 1);
  if (page.error?.code !== "PGRST103") return page;

  const { count, error } = await query.range(0, 0);
  return { data: [], count, error };
}
