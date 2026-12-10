import type { ResendDomainView } from "@/lib/domains/resend-domain-types";

/** Same shape as the Resend view, so both are shown the same way. */
export type MailgunDomainView = ResendDomainView & { warning?: string };
