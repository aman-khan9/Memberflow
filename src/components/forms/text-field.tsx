import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type Props = React.ComponentProps<typeof Input> & {
  label: string;
  name: string;
  error?: string;
  description?: string;
};

/** Labelled input wired for accessibility (aria-invalid / aria-describedby). */
export function TextField({ label, name, error, description, id, ...props }: Props) {
  const inputId = id ?? name;
  const describedBy = [description && `${inputId}-desc`, error && `${inputId}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Input id={inputId} name={name} aria-invalid={!!error || undefined} aria-describedby={describedBy} {...props} />
      {description && <FieldDescription id={`${inputId}-desc`}>{description}</FieldDescription>}
      {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
    </Field>
  );
}
