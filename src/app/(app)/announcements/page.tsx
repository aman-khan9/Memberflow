import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AnnouncementActions, AnnouncementDialog } from "./announcement-dialog";

export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("id, title, body, published_at, created_at")
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("Failed to load announcements");

  return (
    <>
      <PageHeader title="Announcements" description="Members see published announcements in their portal." actions={<AnnouncementDialog />} />
      {!data.length ? (
        <EmptyState icon={Megaphone} title="No announcements" description="Share news, schedule changes or events with your members." />
      ) : (
        <div className="flex flex-col gap-4">
          {data.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>{a.title}</CardTitle>
                  {a.published_at ? <Badge variant="secondary">Published {formatDateTime(a.published_at)}</Badge> : <Badge variant="outline">Draft</Badge>}
                </div>
              </CardHeader>
              <CardContent className="line-clamp-4 text-sm whitespace-pre-line text-muted-foreground">{a.body}</CardContent>
              <CardFooter className="flex flex-wrap gap-2">
                <AnnouncementDialog announcement={{ id: a.id, title: a.title, body: a.body, publish: a.published_at !== null }} />
                <AnnouncementActions id={a.id} title={a.title} published={a.published_at !== null} />
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
