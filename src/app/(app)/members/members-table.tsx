"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import {
  type ColumnDef,
  type FilterFn,
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_equalsString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { EmptyState } from "@/components/app/empty-state";
import { MemberStatusBadge, MembershipBadge, RoleBadge, SubscriptionBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import type { Views } from "@/lib/supabase/database.types";

type Row = Views<"member_directory">;

// v9: features and row models are registered explicitly (module scope keeps them stable).
const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  filterFns: { equalsString: filterFn_equalsString },
  sortFns: { text: sortFn_text, datetime: sortFn_datetime },
});
type Features = typeof features;
const helper = createColumnHelper<Features, Row>();

const globalSearch: FilterFn<Features, Row> = (row, _columnId, value: string) => {
  const q = value.trim().toLowerCase();
  if (!q) return true;
  const r = row.original;
  return [r.display_name, r.email, r.plan_name].some((v) => v?.toLowerCase().includes(q));
};

const columns: ColumnDef<Features, Row>[] = helper.columns([
  {
    id: "name",
    accessorFn: (r) => r.display_name ?? r.email,
    header: "Member",
    cell: ({ row }) => (
      <Link href={`/members/${row.original.user_id}`} className="flex flex-col rounded outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="font-medium">{row.original.display_name ?? "—"}</span>
        <span className="text-xs text-muted-foreground">{row.original.email}</span>
      </Link>
    ),
  },
  {
    id: "role",
    accessorKey: "role",
    header: "Role",
    filterFn: "equalsString",
    cell: ({ row }) => (
      <div className="flex gap-1">
        <RoleBadge role={row.original.role} />
        <MemberStatusBadge status={row.original.member_status} />
      </div>
    ),
  },
  {
    id: "plan",
    accessorFn: (r) => r.plan_name ?? "",
    header: "Plan",
    cell: ({ row }) => row.original.plan_name ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "membership",
    accessorFn: (r) => r.membership_status ?? "none",
    header: "Membership",
    filterFn: "equalsString",
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        <MembershipBadge status={row.original.membership_status} />
        {row.original.subscription_status && (
          <SubscriptionBadge status={row.original.subscription_status} cancelAtPeriodEnd={row.original.cancel_at_period_end} />
        )}
      </div>
    ),
  },
  {
    id: "joined",
    accessorKey: "joined_at",
    header: "Joined",
    sortFn: "datetime",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatDate(row.original.joined_at)}</span>,
  },
]);

export function MembersTable({ rows }: { rows: Row[] }) {
  const [globalFilter, setGlobalFilter] = useState("");
  const data = useMemo(() => rows, [rows]);

  const table = useTable({
    features,
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: globalSearch,
    getColumnCanGlobalFilter: () => true,
    initialState: { sorting: [{ id: "joined", desc: true }], pagination: { pageIndex: 0, pageSize: 20 } },
  });

  const setFilter = (id: string, value: string) => table.getColumn(id)?.setFilterValue(value === "all" ? undefined : value);

  if (!rows.length) {
    return <EmptyState icon={Users} title="No members yet" description="Invite your first member to get started." />;
  }

  const filtered = table.getFilteredRowModel().rows.length;
  const { pageIndex, pageSize } = table.state.pagination;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Search name, email or plan"
            aria-label="Search members"
            className="pl-8"
            value={globalFilter}
            onChange={(e) => {
              setGlobalFilter(e.target.value);
            }}
          />
        </div>
        <NativeSelect aria-label="Filter by role" onChange={(e) => setFilter("role", e.target.value)} defaultValue="all">
          <NativeSelectOption value="all">All roles</NativeSelectOption>
          <NativeSelectOption value="owner">Owners</NativeSelectOption>
          <NativeSelectOption value="admin">Administrators</NativeSelectOption>
          <NativeSelectOption value="member">Members</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="Filter by membership" onChange={(e) => setFilter("membership", e.target.value)} defaultValue="all">
          <NativeSelectOption value="all">Any membership</NativeSelectOption>
          <NativeSelectOption value="active">Active</NativeSelectOption>
          <NativeSelectOption value="pending">Pending</NativeSelectOption>
          <NativeSelectOption value="none">No membership</NativeSelectOption>
        </NativeSelect>
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
                    >
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <table.FlexRender header={header} />
                        <Icon className="size-3.5 opacity-60" aria-hidden />
                      </button>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getAllCells().map((cell) => (
                    <TableCell key={cell.id}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  No members match these filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span aria-live="polite">
          {filtered === 0 ? "0 results" : `${pageIndex * pageSize + 1}–${Math.min((pageIndex + 1) * pageSize, filtered)} of ${filtered}`}
        </span>
        <div className="flex gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Previous page">
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Next page">
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
