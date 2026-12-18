"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateMemberNotes } from "@/server/members";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function NotesForm({ userId, initialNotes }: { userId: string; initialNotes: string }) {
  const [notes, setNotes] = useState(initialNotes);
  const [saved, setSaved] = useState(initialNotes);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await updateMemberNotes(userId, notes);
          if (res.ok) {
            setSaved(notes);
            toast.success(res.message);
          } else toast.error(res.error);
        });
      }}
    >
      <Textarea aria-label="Private notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={4} />
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{notes.length}/2000</span>
        <Button type="submit" size="sm" disabled={pending || notes === saved}>
          Save notes
        </Button>
      </div>
    </form>
  );
}
