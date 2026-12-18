"use client";

import Link from "next/link";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useTransition } from "react";
import { switchOrganization } from "@/server/org";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { OrgSummary } from "@/lib/auth";

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;

export function OrgSwitcher({ orgs, current }: { orgs: OrgSummary[]; current: OrgSummary }) {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" className="max-w-64 justify-between gap-2" aria-label="Switch organization" disabled={pending} />}
      >
        <span className="truncate">{current.name}</span>
        <ChevronsUpDown className="size-4 opacity-60" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Organizations</DropdownMenuLabel>
          {orgs.map((org) => (
            <DropdownMenuItem
              key={org.id}
              onClick={() => {
                if (org.id !== current.id) startTransition(() => switchOrganization(org.id));
              }}
            >
              <span className="flex-1 truncate">{org.name}</span>
              <span className="text-xs text-muted-foreground">{ROLE_LABEL[org.role]}</span>
              {org.id === current.id && <Check className="size-4" aria-label="Current" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/onboarding" />}>
          <Plus aria-hidden /> Create organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
