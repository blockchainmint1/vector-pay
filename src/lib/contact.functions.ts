import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  formType: z.enum(["enquiry", "terminal_request", "merchant_application"]),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200),
  businessName: z.string().trim().max(200).optional().default(""),
  phone: z.string().trim().max(60).optional().default(""),
  message: z.string().trim().max(5000).optional().default(""),
  extra: z.record(z.string().max(500)).optional().default({}),
  honeypot: z.string().optional().default(""),
});

const subjects = {
  enquiry: "VectorPay enquiry",
  terminal_request: "VectorPay terminal request",
  merchant_application: "VectorPay merchant application",
} as const;

export const submitContactForm = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    if (data.honeypot) {
      return { ok: true as const, emailed: false };
    }

    const subject = subjects[data.formType];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.from("contact_submissions").insert({
      form_type: data.formType,
      name: data.name,
      email: data.email,
      business_name: data.businessName || null,
      phone: data.phone || null,
      message: data.message || null,
      payload: { subject, ...data.extra },
    });

    if (error) {
      console.error("Failed to store submission", error);
      throw new Error("We could not record your submission. Please email support@vector-pay.com.");
    }

    const { sendContactEmail } = await import("./contact.server");
    const result = await sendContactEmail({
      formType: data.formType,
      subject,
      name: data.name,
      email: data.email,
      businessName: data.businessName,
      phone: data.phone,
      message: data.message,
      extra: data.extra,
    });

    return { ok: true as const, emailed: result.sent };
  });
