// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, newInviteToken, rejects, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
let orgA: string;
let orgB: string;
let planA: string;
let planB: string;

async function invite(by: string, org: string, email: string, role: string, ttl = 168) {
  const { token, hash } = newInviteToken();
  await db.user(by, "select public.create_invitation($1, $2, $3, $4, $5)", [org, email, role, hash, ttl]);
  return token;
}

async function join(org: string, userId: string, email: string, role: string, inviter: string) {
  const token = await invite(inviter, org, email, role);
  await db.user(userId, "select public.accept_invitation($1)", [token]);
}

beforeAll(async () => {
  db = await createTestDb();
  for (const name of ["ownerA", "adminA", "memberA", "memberA2", "ownerB", "memberB", "outsider"]) {
    u[name] = await db.createUser(`${name.toLowerCase()}@example.test`);
  }
  [{ create_organization: orgA }] = (await db.user(u.ownerA!, "select public.create_organization('Alpha Gym', 'alpha-gym')")) as [
    { create_organization: string },
  ];
  [{ create_organization: orgB }] = (await db.user(u.ownerB!, "select public.create_organization('Beta Club', 'beta-club')")) as [
    { create_organization: string },
  ];
  await join(orgA, u.adminA!, "admina@example.test", "admin", u.ownerA!);
  await join(orgA, u.memberA!, "membera@example.test", "member", u.adminA!);
  await join(orgA, u.memberA2!, "membera2@example.test", "member", u.ownerA!);
  await join(orgB, u.memberB!, "memberb@example.test", "member", u.ownerB!);

  [{ id: planA }] = (await db.user(
    u.adminA!,
    `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
     values ($1, 'Monthly', 4900, 'usd', 'month') returning id`,
    [orgA],
  )) as [{ id: string }];
  [{ id: planB }] = (await db.user(
    u.ownerB!,
    `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
     values ($1, 'Annual', 50000, 'usd', 'year') returning id`,
    [orgB],
  )) as [{ id: string }];

  await db.user(u.adminA!, "select public.assign_membership($1, $2, $3)", [orgA, u.memberA, planA]);
  await db.user(u.ownerB!, "select public.assign_membership($1, $2, $3)", [orgB, u.memberB, planB]);

  // Billing records are written by the trusted Stripe sync; simulate with superuser.
  await db.admin(
    `insert into public.payments (organization_id, user_id, source, amount_minor, currency, status, paid_at)
     values ($1, $2, 'seed', 4900, 'usd', 'succeeded', now()), ($3, $4, 'seed', 50000, 'usd', 'succeeded', now())`,
    [orgA, u.memberA, orgB, u.memberB],
  );
});

describe("profiles", () => {
  it("are provisioned from auth.users with lowercase email", async () => {
    const id = await db.createUser("Mixed.Case@Example.test", { name: "Mixed" });
    const [p] = await db.admin<{ email: string; display_name: string }>("select email, display_name from public.profiles where id = $1", [id]);
    expect(p).toEqual({ email: "mixed.case@example.test", display_name: "Mixed" });
  });

  it("users can edit their display name but not their email", async () => {
    await db.user(u.memberA!, "update public.profiles set display_name = 'Morgan' where id = $1", [u.memberA]);
    expect(await rejects(db.user(u.memberA!, "update public.profiles set email = 'x@evil.test' where id = $1", [u.memberA]))).toMatch(
      /permission denied/,
    );
  });

  it("members cannot see other members' profiles; staff can see their tenant only", async () => {
    expect(await db.user(u.memberA!, "select id from public.profiles where id = $1", [u.memberA2])).toEqual([]);
    expect(await db.user(u.adminA!, "select id from public.profiles where id = $1", [u.memberA2])).toHaveLength(1);
    expect(await db.user(u.adminA!, "select id from public.profiles where id = $1", [u.memberB])).toEqual([]);
  });

  it("a user cannot update someone else's profile", async () => {
    await db.user(u.memberA!, "update public.profiles set display_name = 'Hacked' where id = $1", [u.memberA2]);
    const [p] = await db.admin<{ display_name: string }>("select display_name from public.profiles where id = $1", [u.memberA2]);
    expect(p!.display_name).not.toBe("Hacked");
  });
});

describe("anonymous access", () => {
  it("cannot read any table or call RPCs", async () => {
    for (const table of ["organizations", "profiles", "memberships", "payments", "announcements"]) {
      expect(await rejects(db.anon(`select * from public.${table}`))).toMatch(/permission denied/);
    }
    expect(await rejects(db.anon("select public.create_organization('X Org', 'x-org')"))).toMatch(/permission denied/);
  });
});

describe("tenant isolation", () => {
  it("users only see organizations they belong to", async () => {
    const rows = await db.user<{ id: string }>(u.ownerA!, "select id from public.organizations");
    expect(rows.map((r) => r.id)).toEqual([orgA]);
    expect(await db.user(u.outsider!, "select id from public.organizations")).toEqual([]);
  });

  it("staff cannot read another tenant's members, plans or payments", async () => {
    expect(await db.user(u.ownerA!, "select * from public.organization_members where organization_id = $1", [orgB])).toEqual([]);
    expect(await db.user(u.ownerA!, "select * from public.membership_plans where organization_id = $1", [orgB])).toEqual([]);
    expect(await db.user(u.ownerA!, "select * from public.payments where organization_id = $1", [orgB])).toEqual([]);
    expect(await db.user(u.ownerA!, "select * from public.member_directory where organization_id = $1", [orgB])).toEqual([]);
  });

  it("staff cannot write into another tenant", async () => {
    expect(
      await rejects(
        db.user(
          u.ownerA!,
          `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
           values ($1, 'Injected', 1, 'usd', 'month')`,
          [orgB],
        ),
      ),
    ).toMatch(/row-level security/);
    expect(await rejects(db.user(u.ownerA!, "select public.assign_membership($1, $2, $3)", [orgB, u.memberB, planB]))).toMatch(/not allowed/);
    expect(await rejects(db.user(u.ownerA!, "select public.remove_member($1, $2)", [orgB, u.memberB]))).toMatch(/not allowed/);
  });

  it("composite foreign keys reject cross-tenant references even for trusted code", async () => {
    // Plan from org B on a membership in org A.
    expect(
      await rejects(
        db.service(
          "insert into public.memberships (organization_id, user_id, plan_id, status) values ($1, $2, $3, 'inactive')",
          [orgA, u.memberA2, planB],
        ),
      ),
    ).toMatch(/foreign key/);
    // User from org B attached to org A.
    expect(
      await rejects(
        db.service(
          "insert into public.payments (organization_id, user_id, source, amount_minor, currency, status) values ($1, $2, 'seed', 1, 'usd', 'succeeded')",
          [orgA, u.memberB],
        ),
      ),
    ).toMatch(/foreign key/);
  });

  it("plan currency must match the organization currency", async () => {
    expect(
      await rejects(
        db.user(
          u.ownerA!,
          `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
           values ($1, 'Euro plan', 100, 'eur', 'month')`,
          [orgA],
        ),
      ),
    ).toMatch(/foreign key/);
  });
});

describe("member privacy", () => {
  it("members see only their own memberships and payments", async () => {
    const memberships = await db.user<{ user_id: string }>(u.memberA2!, "select user_id from public.memberships");
    expect(memberships.every((m) => m.user_id === u.memberA2)).toBe(true);
    expect(await db.user(u.memberA2!, "select * from public.payments")).toEqual([]);
    expect(await db.user(u.memberA!, "select * from public.payments")).toHaveLength(1);
  });

  it("members see only their own row in organization_members and member_directory", async () => {
    const rows = await db.user<{ user_id: string }>(u.memberA!, "select user_id from public.member_directory");
    expect(rows.map((r) => r.user_id)).toEqual([u.memberA]);
  });

  it("member notes are hidden from the member", async () => {
    await db.user(u.adminA!, "select public.update_member_notes($1, $2, 'Prefers morning classes')", [orgA, u.memberA]);
    const [mine] = await db.user<{ notes: string | null }>(u.memberA!, "select notes from public.member_directory");
    expect(mine!.notes).toBeNull();
    expect(await db.user(u.memberA!, "select * from public.member_notes")).toEqual([]);
    const [staffView] = await db.user<{ notes: string }>(
      u.adminA!,
      "select notes from public.member_directory where user_id = $1",
      [u.memberA],
    );
    expect(staffView!.notes).toBe("Prefers morning classes");
  });

  it("members cannot read invitations or audit logs", async () => {
    expect(await db.user(u.memberA!, "select * from public.invitations")).toEqual([]);
    expect(await db.user(u.memberA!, "select * from public.audit_logs")).toEqual([]);
  });
});

describe("privileged writes", () => {
  it("clients cannot write billing records, memberships or webhook events", async () => {
    const attempts = [
      ["update public.memberships set status = 'active' where user_id = $1", [u.memberA2]],
      ["insert into public.memberships (organization_id, user_id, status) values ($1, $2, 'active')", [orgA, u.memberA2]],
      [
        "insert into public.subscriptions (organization_id, user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, status, unit_amount_minor, currency, billing_interval) values ($1, $2, 'cus_x', 'sub_x', 'price_x', 'active', 1, 'usd', 'month')",
        [orgA, u.memberA],
      ],
      ["update public.payments set status = 'refunded'", []],
      ["insert into public.billing_customers (organization_id, user_id, stripe_customer_id) values ($1, $2, 'cus_evil')", [orgA, u.memberA]],
      ["select * from public.webhook_events", []],
      ["insert into public.audit_logs (organization_id, action, entity_type) values ($1, 'x.y', 'x')", [orgA]],
      ["update public.organization_members set role = 'owner' where user_id = $1", [u.memberA]],
    ] as const;
    for (const user of [u.memberA!, u.adminA!, u.ownerA!]) {
      for (const [sql, params] of attempts) {
        expect(await rejects(db.user(user, sql, [...params])), sql).toMatch(/permission denied/);
      }
    }
  });

  it("staff cannot set a plan's Stripe price directly", async () => {
    expect(
      await rejects(db.user(u.ownerA!, "update public.membership_plans set stripe_price_id = 'price_123' where id = $1", [planA])),
    ).toMatch(/permission denied/);
  });

  it("members cannot create plans or edit the organization", async () => {
    expect(
      await rejects(
        db.user(
          u.memberA!,
          `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
           values ($1, 'Free', 0, 'usd', 'month')`,
          [orgA],
        ),
      ),
    ).toMatch(/row-level security/);
    await db.user(u.memberA!, "update public.organizations set name = 'Pwned' where id = $1", [orgA]);
    await db.user(u.adminA!, "update public.organizations set name = 'Pwned' where id = $1", [orgA]);
    const [org] = await db.admin<{ name: string }>("select name from public.organizations where id = $1", [orgA]);
    expect(org!.name).toBe("Alpha Gym");
  });

  it("owners can rename the organization but not change its currency", async () => {
    await db.user(u.ownerA!, "update public.organizations set name = 'Alpha Fitness' where id = $1", [orgA]);
    expect(await rejects(db.user(u.ownerA!, "update public.organizations set currency = 'eur' where id = $1", [orgA]))).toMatch(
      /permission denied/,
    );
  });

  it("audit logs are append-only even for the service role", async () => {
    expect(await rejects(db.service("update public.audit_logs set action = 'x.y'"))).toMatch(/append-only/);
    expect(await rejects(db.service("delete from public.audit_logs"))).toMatch(/append-only/);
  });

  it("a plan linked to a Stripe price cannot change its price terms", async () => {
    await db.service("update public.membership_plans set stripe_price_id = 'price_linked1' where id = $1", [planA]);
    expect(await rejects(db.user(u.ownerA!, "update public.membership_plans set amount_minor = 1 where id = $1", [planA]))).toMatch(
      /linked to a Stripe price/,
    );
    await db.user(u.ownerA!, "update public.membership_plans set description = 'Renamed ok' where id = $1", [planA]);
    await db.service("update public.membership_plans set stripe_price_id = null where id = $1", [planA]);
  });
});

describe("roles", () => {
  it("administrators cannot change roles (including promoting themselves)", async () => {
    expect(await rejects(db.user(u.adminA!, "select public.change_member_role($1, $2, 'owner')", [orgA, u.adminA]))).toMatch(
      /only owners/,
    );
    expect(await rejects(db.user(u.adminA!, "select public.change_member_role($1, $2, 'admin')", [orgA, u.memberA]))).toMatch(
      /only owners/,
    );
  });

  it("administrators cannot suspend or remove owners or other administrators", async () => {
    expect(await rejects(db.user(u.adminA!, "select public.set_member_status($1, $2, 'suspended')", [orgA, u.ownerA]))).toMatch(
      /only manage members/,
    );
    expect(await rejects(db.user(u.adminA!, "select public.remove_member($1, $2)", [orgA, u.ownerA]))).toMatch(/not allowed/);
  });

  it("the last owner cannot be demoted, suspended or removed", async () => {
    expect(await rejects(db.user(u.ownerA!, "select public.change_member_role($1, $2, 'admin')", [orgA, u.ownerA]))).toMatch(
      /at least one owner/,
    );
    expect(await rejects(db.user(u.ownerA!, "select public.remove_member($1, $2)", [orgA, u.ownerA]))).toMatch(/at least one owner/);
  });

  it("with a second owner, ownership can be handed over", async () => {
    const id = await db.createUser("coowner@example.test");
    await join(orgB, id, "coowner@example.test", "member", u.ownerB!);
    await db.user(u.ownerB!, "select public.change_member_role($1, $2, 'owner')", [orgB, id]);
    await db.user(u.ownerB!, "select public.change_member_role($1, $2, 'admin')", [orgB, u.ownerB]);
    expect(await rejects(db.user(id, "select public.change_member_role($1, $2, 'member')", [orgB, id]))).toMatch(/at least one owner/);
    // Restore for other tests.
    await db.user(id, "select public.change_member_role($1, $2, 'owner')", [orgB, u.ownerB]);
  });

  it("suspended members lose tenant access", async () => {
    const id = await db.createUser("suspend-me@example.test");
    await join(orgA, id, "suspend-me@example.test", "member", u.ownerA!);
    expect(await db.user(id, "select id from public.organizations")).toHaveLength(1);
    await db.user(u.adminA!, "select public.set_member_status($1, $2, 'suspended')", [orgA, id]);
    expect(await db.user(id, "select id from public.organizations")).toEqual([]);
    expect(await db.user(id, "select * from public.membership_plans")).toEqual([]);
  });

  it("writes an audit trail for privileged operations", async () => {
    const rows = await db.user<{ action: string }>(u.ownerA!, "select action from public.audit_logs where organization_id = $1", [orgA]);
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ["organization.created", "invitation.created", "invitation.accepted", "membership.assigned", "plan.created"]) {
      expect(actions).toContain(a);
    }
  });
});

describe("invitations", () => {
  it("admins can only invite members", async () => {
    const { hash } = newInviteToken();
    expect(
      await rejects(db.user(u.adminA!, "select public.create_invitation($1, 'x@example.test', 'admin', $2)", [orgA, hash])),
    ).toMatch(/exceeds your authority/);
    expect(await rejects(db.user(u.memberA!, "select public.create_invitation($1, 'x@example.test', 'member', $2)", [orgA, hash]))).toMatch(
      /not allowed/,
    );
  });

  it("must match the authenticated user's email", async () => {
    const token = await invite(u.ownerA!, orgA, "someone-else@example.test", "member");
    expect(await rejects(db.user(u.outsider!, "select public.accept_invitation($1)", [token]))).toMatch(/different email/);
  });

  it("require a verified email", async () => {
    const id = await db.createUser("unverified@example.test", { confirmed: false });
    const token = await invite(u.ownerA!, orgA, "unverified@example.test", "member");
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [token]))).toMatch(/verify your email/);
  });

  it("are single-use", async () => {
    const id = await db.createUser("once@example.test");
    const token = await invite(u.ownerA!, orgA, "once@example.test", "member");
    await db.user(id, "select public.accept_invitation($1)", [token]);
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [token]))).toMatch(/already used/);
  });

  it("expire", async () => {
    const id = await db.createUser("late@example.test");
    const token = await invite(u.ownerA!, orgA, "late@example.test", "member", 1);
    await db.admin("update public.invitations set expires_at = now() - interval '1 minute' where email = 'late@example.test'");
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [token]))).toMatch(/expired/);
  });

  it("can be revoked, and re-inviting replaces the open invitation", async () => {
    const id = await db.createUser("revoked@example.test");
    const first = await invite(u.ownerA!, orgA, "revoked@example.test", "member");
    const second = await invite(u.ownerA!, orgA, "revoked@example.test", "member");
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [first]))).toMatch(/revoked/);
    const [inv] = await db.admin<{ id: string }>(
      "select id from public.invitations where email = 'revoked@example.test' and revoked_at is null",
    );
    await db.user(u.ownerA!, "select public.revoke_invitation($1)", [inv!.id]);
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [second]))).toMatch(/revoked/);
  });

  it("are invalidated when the inviter loses the authority to grant the role", async () => {
    const id = await db.createUser("future-admin@example.test");
    const otherOwner = await db.createUser("owner2@example.test");
    await join(orgA, otherOwner, "owner2@example.test", "owner", u.ownerA!);
    const token = await invite(otherOwner, orgA, "future-admin@example.test", "admin");
    await db.user(u.ownerA!, "select public.change_member_role($1, $2, 'member')", [orgA, otherOwner]);
    expect(await rejects(db.user(id, "select public.accept_invitation($1)", [token]))).toMatch(/no longer valid/);
  });

  it("reject unknown or malformed tokens", async () => {
    expect(await rejects(db.user(u.outsider!, "select public.accept_invitation('short')"))).toMatch(/invalid invitation/);
    expect(await rejects(db.user(u.outsider!, "select public.accept_invitation($1)", [newInviteToken().token]))).toMatch(
      /invalid invitation/,
    );
  });

  it("cannot invite an existing member", async () => {
    const { hash } = newInviteToken();
    expect(
      await rejects(db.user(u.ownerA!, "select public.create_invitation($1, 'membera@example.test', 'member', $2)", [orgA, hash])),
    ).toMatch(/already a member/);
  });
});

describe("memberships", () => {
  it("only one current membership per member; reassigning keeps history", async () => {
    const [{ id: plan2 }] = (await db.user(
      u.ownerA!,
      `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
       values ($1, 'Yearly', 49000, 'usd', 'year') returning id`,
      [orgA],
    )) as [{ id: string }];
    await db.user(u.adminA!, "select public.assign_membership($1, $2, $3)", [orgA, u.memberA, plan2]);
    const rows = await db.admin<{ status: string }>(
      "select status from public.memberships where organization_id = $1 and user_id = $2 order by created_at",
      [orgA, u.memberA],
    );
    expect(rows.map((r) => r.status)).toEqual(["inactive", "active"]);
    expect(
      await rejects(
        db.service("insert into public.memberships (organization_id, user_id, plan_id, status) values ($1, $2, $3, 'active')", [
          orgA,
          u.memberA,
          plan2,
        ]),
      ),
    ).toMatch(/duplicate key/);
  });

  it("manual changes cannot override a paid Stripe subscription", async () => {
    await db.admin(
      `insert into public.subscriptions (organization_id, user_id, source, stripe_customer_id, stripe_subscription_id,
         stripe_price_id, status, unit_amount_minor, currency, billing_interval)
       values ($1, $2, 'stripe', 'cus_paid', 'sub_paid', 'price_paid', 'active', 4900, 'usd', 'month')`,
      [orgA, u.memberA2],
    );
    expect(await rejects(db.user(u.adminA!, "select public.assign_membership($1, $2, $3)", [orgA, u.memberA2, planA]))).toMatch(
      /managed by a paid subscription/,
    );
    expect(await rejects(db.user(u.ownerA!, "select public.remove_member($1, $2)", [orgA, u.memberA2]))).toMatch(
      /active paid subscription/,
    );
  });

  it("staff can deactivate and reactivate manual memberships; members cannot", async () => {
    const [m] = await db.admin<{ id: string }>(
      "select id from public.memberships where organization_id = $1 and user_id = $2 and status = 'active'",
      [orgA, u.memberA],
    );
    expect(await rejects(db.user(u.memberA!, "select public.set_membership_status($1, 'inactive')", [m!.id]))).toMatch(/not found/);
    await db.user(u.adminA!, "select public.set_membership_status($1, 'inactive')", [m!.id]);
    await db.user(u.adminA!, "select public.set_membership_status($1, 'active')", [m!.id]);
    expect(await rejects(db.user(u.ownerB!, "select public.set_membership_status($1, 'inactive')", [m!.id]))).toMatch(/not found/);
  });
});

describe("announcements", () => {
  it("members see only published announcements of their own tenant", async () => {
    await db.user(
      u.adminA!,
      `insert into public.announcements (organization_id, title, body, published_at, author_id)
       values ($1, 'Published', 'Hello', now() - interval '1 hour', $2),
              ($1, 'Draft', 'Secret', null, $2),
              ($1, 'Scheduled', 'Later', now() + interval '1 day', $2)`,
      [orgA, u.adminA],
    );
    const member = await db.user<{ title: string }>(u.memberA!, "select title from public.announcements");
    expect(member.map((r) => r.title)).toEqual(["Published"]);
    expect(await db.user(u.memberB!, "select title from public.announcements")).toEqual([]);
    expect(await db.user(u.adminA!, "select title from public.announcements")).toHaveLength(3);
  });

  it("members cannot create announcements and staff cannot forge the author", async () => {
    expect(
      await rejects(
        db.user(u.memberA!, "insert into public.announcements (organization_id, title, body, author_id) values ($1, 'Hi there', 'x', $2)", [
          orgA,
          u.memberA,
        ]),
      ),
    ).toMatch(/row-level security/);
    expect(
      await rejects(
        db.user(u.adminA!, "insert into public.announcements (organization_id, title, body, author_id) values ($1, 'Forged', 'x', $2)", [
          orgA,
          u.ownerA,
        ]),
      ),
    ).toMatch(/row-level security/);
  });

  it("members cannot delete announcements", async () => {
    await db.user(u.memberA!, "delete from public.announcements");
    expect(await db.admin("select * from public.announcements where organization_id = $1", [orgA])).toHaveLength(3);
  });
});
