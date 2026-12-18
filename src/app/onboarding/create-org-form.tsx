"use client";

import { useActionState, useState } from "react";
import { createOrganization } from "@/server/org";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/errors";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function CreateOrgForm() {
  const [state, action] = useActionState(createOrganization, initialActionState);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField
        label="Organization name"
        name="name"
        placeholder="Riverside Climbing Club"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (!slugTouched) setSlug(slugify(e.target.value));
        }}
        required
        error={fieldError(state, "name")}
      />
      <TextField
        label="URL slug"
        name="slug"
        value={slug}
        onChange={(e) => {
          setSlugTouched(true);
          setSlug(e.target.value);
        }}
        description="Lowercase letters, numbers and hyphens. Must be unique."
        required
        error={fieldError(state, "slug")}
      />
      <SubmitButton className="self-start">Create organization</SubmitButton>
    </form>
  );
}
