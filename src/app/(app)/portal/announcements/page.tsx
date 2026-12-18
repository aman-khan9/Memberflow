import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrg } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Announcements" };

export default async function PortalAnnouncementsPage() {
  const ctx = await requireOrg();
  const supabase = await createClient();
  const { data } = await supabase
    .from("announcements")
    .select("id, title, body, published_at")
    .eq("organization_id", ctx.org.id)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(100);

  return (
    <>
      <PageHeader title="Announcements" description={`News from ${ctx.org.name}.`} />
      {!data?.length ? (
        <EmptyState icon={Megaphone} title="Nothing yet" description="Published announcements will appear here." />
      ) : (
        <div className="flex flex-col gap-4">
          {data.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <CardTitle>{a.title}</CardTitle>
                <time className="text-xs text-muted-foreground" dateTime={a.published_at ?? undefined}>{formatDate(a.published_at)}</time>
              </CardHeader>
              <CardContent className="text-sm whitespace-pre-line">{a.body}</CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
