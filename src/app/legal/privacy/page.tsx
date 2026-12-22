import type { Metadata } from "next";
import { PRODUCT_NAME } from "@/components/brand";

export const metadata: Metadata = { title: "Privacy policy" };

// DRAFT: have this reviewed by a qualified adviser before launch (see README).
export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>This explains what {PRODUCT_NAME} collects, why, and the choices you have.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account details: your name, email address and sign-in information.</li>
        <li>Profile information you choose to add, such as experience, education, skills and preferences.</li>
        <li>Documents you upload, such as CVs and cover letters. These are stored privately and only you can access them.</li>
        <li>Records you create: saved opportunities, applications, proposals, notes and reminders.</li>
        <li>If you connect an email account, only the messages needed to link communications to your applications.</li>
        <li>
          Usage: when you last opened the app, and anonymous page-view counts (Vercel Web Analytics, which uses no cookies). If
          something breaks, an error report without your IP address or cookies (Sentry). We use these to see what works and fix
          what doesn&apos;t.
        </li>
      </ul>
      <h2>Why we collect it</h2>
      <p>
        To run the service you asked for: showing relevant opportunities, helping you prepare applications and tracking your
        progress. We don&apos;t sell your data, and we don&apos;t share your CV or profile with employers, clients or opportunity
        sources unless you explicitly choose to.
      </p>
      <h2>Your choices</h2>
      <ul>
        <li>Download a copy of your data at any time from Settings.</li>
        <li>Delete your account from Settings. This permanently removes your data and documents.</li>
        <li>Disconnect any linked account at any time; we then stop accessing it and delete its stored tokens.</li>
      </ul>
      <h2>Contact</h2>
      <p>Questions about your data can be sent to the contact address listed on this site.</p>
    </>
  );
}
