/**
 * Database types in the format produced by `supabase gen types typescript`.
 *
 * HAND-WRITTEN to mirror supabase/migrations because type generation requires
 * Docker (unavailable in the authoring environment). Regenerate with
 * `npm run db:types` once a local stack is running and diff against this file.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type OrgRole = "owner" | "admin" | "member";
export type OrgMemberStatus = "active" | "suspended" | "removed";
export type MembershipStatus = "pending" | "active" | "inactive" | "expired";
export type BillingInterval = "month" | "year";
export type RecordSource = "manual" | "stripe" | "seed";
export type SubscriptionStatus =
  | "incomplete"
  | "incomplete_expired"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "paused";
export type InvoiceStatus = "draft" | "open" | "paid" | "uncollectible" | "void";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded";
export type WebhookProcessingStatus = "processing" | "processed" | "failed" | "ignored";

type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type ProfileRow = { id: string; email: string; display_name: string | null; avatar_url: string | null } & Timestamps;
type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  currency: string;
  settings: Json;
  is_demo: boolean;
} & Timestamps;
type OrganizationMemberRow = {
  organization_id: string;
  user_id: string;
  role: OrgRole;
  status: OrgMemberStatus;
  joined_at: string;
  updated_at: string;
};
type MemberNoteRow = {
  organization_id: string;
  user_id: string;
  notes: string;
  updated_by: string | null;
  updated_at: string;
};
type MembershipPlanRow = {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  amount_minor: number;
  currency: string;
  billing_interval: BillingInterval;
  stripe_price_id: string | null;
  active: boolean;
} & Timestamps;
type MembershipRow = {
  id: string;
  organization_id: string;
  user_id: string;
  plan_id: string | null;
  status: MembershipStatus;
  source: RecordSource;
  start_at: string | null;
  end_at: string | null;
} & Timestamps;
type BillingCustomerRow = {
  organization_id: string;
  user_id: string;
  stripe_customer_id: string;
  created_at: string;
};
type SubscriptionRow = {
  id: string;
  organization_id: string;
  user_id: string;
  membership_id: string | null;
  plan_id: string | null;
  source: RecordSource;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  stripe_price_id: string;
  status: SubscriptionStatus;
  unit_amount_minor: number;
  currency: string;
  billing_interval: BillingInterval;
  quantity: number;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  canceled_at: string | null;
  stripe_synced_at: string | null;
} & Timestamps;
type InvoiceRow = {
  id: string;
  organization_id: string;
  user_id: string;
  subscription_id: string | null;
  source: RecordSource;
  stripe_invoice_id: string;
  number: string | null;
  amount_due_minor: number;
  amount_paid_minor: number;
  currency: string;
  status: InvoiceStatus;
  hosted_invoice_url: string | null;
  period_start: string | null;
  period_end: string | null;
} & Timestamps;
type PaymentRow = {
  id: string;
  organization_id: string;
  user_id: string;
  subscription_id: string | null;
  invoice_id: string | null;
  source: RecordSource;
  stripe_payment_intent_id: string | null;
  amount_minor: number;
  currency: string;
  status: PaymentStatus;
  paid_at: string | null;
} & Timestamps;
type AnnouncementRow = {
  id: string;
  organization_id: string;
  title: string;
  body: string;
  published_at: string | null;
  author_id: string | null;
} & Timestamps;
type InvitationRow = {
  id: string;
  organization_id: string;
  email: string;
  role: OrgRole;
  token_hash: string;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  invited_by: string | null;
  created_at: string;
};
type AuditLogRow = {
  id: number;
  organization_id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Json;
  created_at: string;
};
type WebhookEventRow = {
  stripe_event_id: string;
  event_type: string;
  processing_status: WebhookProcessingStatus;
  attempts: number;
  error_summary: string | null;
  locked_at: string | null;
  processed_at: string | null;
  created_at: string;
};
type MemberDirectoryRow = {
  organization_id: string;
  user_id: string;
  role: OrgRole;
  member_status: OrgMemberStatus;
  joined_at: string;
  email: string;
  display_name: string | null;
  notes: string | null;
  membership_id: string | null;
  membership_status: MembershipStatus | null;
  membership_source: RecordSource | null;
  membership_start_at: string | null;
  membership_end_at: string | null;
  plan_id: string | null;
  plan_name: string | null;
  plan_amount_minor: number | null;
  plan_currency: string | null;
  plan_interval: BillingInterval | null;
  subscription_status: SubscriptionStatus | null;
  cancel_at_period_end: boolean | null;
  current_period_end: string | null;
};

type Opt<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13.0.5" };
  public: {
    Tables: {
      profiles: Table<ProfileRow, Opt<ProfileRow, "display_name" | "avatar_url" | "created_at" | "updated_at">>;
      organizations: Table<
        OrganizationRow,
        Opt<OrganizationRow, "id" | "currency" | "settings" | "is_demo" | "created_at" | "updated_at">
      >;
      organization_members: Table<
        OrganizationMemberRow,
        Opt<OrganizationMemberRow, "role" | "status" | "joined_at" | "updated_at">
      >;
      member_notes: Table<MemberNoteRow, Opt<MemberNoteRow, "notes" | "updated_by" | "updated_at">>;
      membership_plans: Table<
        MembershipPlanRow,
        Opt<MembershipPlanRow, "id" | "description" | "stripe_price_id" | "active" | "created_at" | "updated_at">
      >;
      memberships: Table<
        MembershipRow,
        Opt<MembershipRow, "id" | "plan_id" | "status" | "source" | "start_at" | "end_at" | "created_at" | "updated_at">
      >;
      billing_customers: Table<BillingCustomerRow, Opt<BillingCustomerRow, "created_at">>;
      subscriptions: Table<
        SubscriptionRow,
        Opt<
          SubscriptionRow,
          | "id"
          | "membership_id"
          | "plan_id"
          | "source"
          | "quantity"
          | "current_period_start"
          | "current_period_end"
          | "cancel_at_period_end"
          | "canceled_at"
          | "stripe_synced_at"
          | "created_at"
          | "updated_at"
        >
      >;
      invoices: Table<
        InvoiceRow,
        Opt<
          InvoiceRow,
          | "id"
          | "subscription_id"
          | "source"
          | "number"
          | "hosted_invoice_url"
          | "period_start"
          | "period_end"
          | "created_at"
          | "updated_at"
        >
      >;
      payments: Table<
        PaymentRow,
        Opt<
          PaymentRow,
          "id" | "subscription_id" | "invoice_id" | "source" | "stripe_payment_intent_id" | "paid_at" | "created_at" | "updated_at"
        >
      >;
      announcements: Table<
        AnnouncementRow,
        Opt<AnnouncementRow, "id" | "published_at" | "author_id" | "created_at" | "updated_at">
      >;
      invitations: Table<
        InvitationRow,
        Opt<InvitationRow, "id" | "role" | "accepted_at" | "accepted_by" | "revoked_at" | "invited_by" | "created_at">
      >;
      audit_logs: Table<AuditLogRow, Opt<Omit<AuditLogRow, "id">, "actor_id" | "entity_id" | "metadata" | "created_at">>;
      webhook_events: Table<
        WebhookEventRow,
        Opt<
          WebhookEventRow,
          "processing_status" | "attempts" | "error_summary" | "locked_at" | "processed_at" | "created_at"
        >
      >;
    };
    Views: {
      member_directory: { Row: MemberDirectoryRow; Relationships: [] };
    };
    Functions: {
      create_organization: { Args: { p_name: string; p_slug: string }; Returns: string };
      create_invitation: {
        Args: { p_org: string; p_email: string; p_role: OrgRole; p_token_hash: string; p_ttl_hours?: number };
        Returns: string;
      };
      revoke_invitation: { Args: { p_invitation: string }; Returns: undefined };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      change_member_role: { Args: { p_org: string; p_user: string; p_role: OrgRole }; Returns: undefined };
      set_member_status: {
        Args: { p_org: string; p_user: string; p_status: OrgMemberStatus };
        Returns: undefined;
      };
      remove_member: { Args: { p_org: string; p_user: string }; Returns: undefined };
      update_member_notes: { Args: { p_org: string; p_user: string; p_notes: string }; Returns: undefined };
      assign_membership: {
        Args: { p_org: string; p_user: string; p_plan: string; p_end_at?: string | null };
        Returns: string;
      };
      set_membership_status: { Args: { p_membership: string; p_status: MembershipStatus }; Returns: undefined };
      claim_webhook_event: {
        Args: { p_event_id: string; p_event_type: string };
        Returns: "process" | "duplicate" | "in_progress";
      };
      fail_webhook_event: { Args: { p_event_id: string; p_error: string }; Returns: undefined };
      ignore_webhook_event: { Args: { p_event_id: string; p_reason: string }; Returns: undefined };
      apply_stripe_sync: { Args: { p_event_id: string; p_payload: Json }; Returns: string };
      reset_demo_organization: { Args: { p_org: string }; Returns: undefined };
    };
    Enums: {
      org_role: OrgRole;
      org_member_status: OrgMemberStatus;
      membership_status: MembershipStatus;
      billing_interval: BillingInterval;
      record_source: RecordSource;
      subscription_status: SubscriptionStatus;
      invoice_status: InvoiceStatus;
      payment_status: PaymentStatus;
      webhook_processing_status: WebhookProcessingStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type Views<T extends keyof PublicSchema["Views"]> = PublicSchema["Views"][T]["Row"];
