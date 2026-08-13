import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { submitContactForm } from "@/lib/contact.functions";

export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "number" | "textarea";
  required?: boolean;
  maps?: "name" | "email" | "businessName" | "phone" | "message";
  placeholder?: string;
};

const inputClass =
  "mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-ring/30";

const RATE_LIMIT_MS = 20000;

export function ContactForm({
  formType,
  fields,
  submitLabel,
  note,
}: {
  formType: "enquiry" | "terminal_request" | "merchant_application";
  fields: FieldDef[];
  submitLabel: string;
  note?: string;
}) {
  const submit = useServerFn(submitContactForm);
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const values: Record<string, string> = {};
    for (const field of fields) {
      values[field.name] = String(formData.get(field.name) ?? "").trim();
    }

    const missing = fields.find((field) => field.required !== false && !(values[field.name] ?? ""));
    if (missing) {
      setStatus("error");
      setError(`Please complete the ${missing.label.toLowerCase()} field.`);
      return;
    }

    const mapped: Record<string, string> = {};
    const extra: Record<string, string> = {};
    for (const field of fields) {
      const value = values[field.name] ?? "";
      if (field.maps) mapped[field.maps] = value;
      else extra[field.label] = value;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mapped["email"] ?? "")) {
      setStatus("error");
      setError("Please enter a valid email address.");
      return;
    }

    const last = Number(sessionStorage.getItem("vp-last-submit") ?? "0");
    if (Date.now() - last < RATE_LIMIT_MS) {
      setStatus("error");
      setError("You just submitted a form. Please wait a moment before sending another.");
      return;
    }

    setStatus("pending");
    setError("");

    try {
      await submit({
        data: {
          formType,
          name: mapped["name"] ?? "",
          email: mapped["email"] ?? "",
          businessName: mapped["businessName"] ?? "",
          phone: mapped["phone"] ?? "",
          message: mapped["message"] ?? "",
          extra,
          honeypot: String(formData.get("company_website") ?? ""),
        },
      });
      sessionStorage.setItem("vp-last-submit", String(Date.now()));
      setStatus("success");
      form.reset();
    } catch (err) {
      console.error(err);
      setStatus("error");
      setError(
        "We could not send your message. Please email support@vector-pay.com and we will follow up.",
      );
    }
  }

  if (status === "success") {
    return (
      <div className="rounded-lg border border-gold/40 bg-gold/10 p-6">
        <h3 className="text-lg font-bold text-foreground">Thank you — we have your details.</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          A member of the team will reply to the email address you provided. For anything urgent,
          contact support@vector-pay.com.
        </p>
        <button
          type="button"
          onClick={() => setStatus("idle")}
          className="mt-4 text-sm font-semibold text-accent underline"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div
            key={field.name}
            className={field.type === "textarea" ? "sm:col-span-2" : undefined}
          >
            <label htmlFor={field.name} className="text-sm font-medium text-foreground">
              {field.label}
            </label>
            {field.type === "textarea" ? (
              <textarea
                id={field.name}
                name={field.name}
                rows={5}
                placeholder={field.placeholder}
                className={inputClass}
              />
            ) : (
              <input
                id={field.name}
                name={field.name}
                type={field.type ?? "text"}
                placeholder={field.placeholder}
                className={inputClass}
              />
            )}
          </div>
        ))}
      </div>

      <div className="hidden" aria-hidden="true">
        <label htmlFor="company_website">Company website</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} />
      </div>

      <button
        type="submit"
        disabled={status === "pending"}
        className="bg-gradient-primary inline-flex h-11 items-center justify-center rounded-md px-8 text-sm font-semibold text-primary-foreground shadow-medium transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {status === "pending" ? "Sending…" : submitLabel}
      </button>

      {status === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </form>
  );
}
