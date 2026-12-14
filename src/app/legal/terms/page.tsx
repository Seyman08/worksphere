import type { Metadata } from "next";
import { PRODUCT_NAME } from "@/components/brand";

export const metadata: Metadata = { title: "Terms of use" };

// DRAFT: have this reviewed by a qualified adviser before launch (see README).
export default function TermsPage() {
  return (
    <>
      <h1>Terms of use</h1>
      <p>By creating an account you agree to use {PRODUCT_NAME} lawfully and to keep your sign-in details secure.</p>
      <h2>Opportunities from other sources</h2>
      <p>
        Listings come from third-party sources and are shown with a link to the original. We don&apos;t employ, recruit for, or
        guarantee any employer or client. Always check an opportunity yourself, and never pay a fee to apply for work.
      </p>
      <h2>AI-assisted content</h2>
      <p>
        AI suggestions are drafts based on information you provide. You are responsible for checking anything before you send
        it. We never submit an application or proposal on your behalf without your confirmation.
      </p>
      <h2>Your content</h2>
      <p>You own what you upload. You give us permission to store and process it only to provide the service to you.</p>
      <h2>Ending your account</h2>
      <p>You can delete your account at any time from Settings.</p>
    </>
  );
}
