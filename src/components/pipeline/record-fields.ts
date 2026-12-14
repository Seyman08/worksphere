import type { FieldDef } from "@/components/forms/field-config";
import { CURRENCIES } from "@/app/(app)/profile/profile-fields";
import { STATUSES, type PipelineKind } from "@/lib/pipeline";

export function recordFields(kind: PipelineKind): FieldDef[] {
  const status: FieldDef = { name: "status", label: "Status", type: "select", options: STATUSES[kind].map((s) => ({ value: s.value, label: s.label })) };
  const contact: FieldDef[] = [
    { name: "contact_name", label: kind === "employment" ? "Contact person" : "Client contact", type: "text" },
    { name: "contact_email", label: "Contact email", type: "email" },
  ];
  const tail: FieldDef[] = [
    { name: "notes", label: "Notes", type: "textarea", rows: 4 },
    { name: "outcome", label: "Outcome", type: "text", wide: true, placeholder: kind === "employment" ? "e.g. Offer accepted, start date 3 March" : "e.g. Won at £2,400; delivered on time" },
  ];
  if (kind === "employment") {
    return [
      { name: "title", label: "Job title", type: "text" },
      { name: "organisation_name", label: "Employer", type: "text" },
      status,
      { name: "custom_stage", label: "Stage label (optional)", type: "text", placeholder: "e.g. Second round" },
      { name: "application_url", label: "Application link", type: "url", wide: true, placeholder: "https://" },
      { name: "applied_at", label: "Date applied", type: "datetime" },
      { name: "follow_up_at", label: "Follow up on", type: "datetime" },
      ...contact,
      { name: "salary_expectation", label: "Your salary expectation", type: "number" },
      { name: "salary_currency", label: "Currency", type: "select", options: CURRENCIES },
      { name: "cover_letter", label: "Cover letter", type: "textarea", rows: 8, hint: "Paste the letter you sent, so it's kept with the application." },
      ...tail,
    ];
  }
  return [
    { name: "title", label: "Project title", type: "text" },
    { name: "organisation_name", label: "Client", type: "text" },
    status,
    { name: "custom_stage", label: "Stage label (optional)", type: "text", placeholder: "e.g. Waiting on brief" },
    { name: "application_url", label: "Project link", type: "url", wide: true, placeholder: "https://" },
    { name: "original_budget", label: "Client's budget", type: "number" },
    { name: "proposed_budget", label: "Your quote", type: "number" },
    { name: "budget_currency", label: "Currency", type: "select", options: CURRENCIES },
    { name: "payment_model", label: "Payment", type: "select", options: [{ value: "fixed", label: "Fixed price" }, { value: "hourly", label: "Hourly" }] },
    { name: "estimated_duration", label: "Estimated duration", type: "text", placeholder: "e.g. 3 weeks" },
    { name: "follow_up_at", label: "Follow up on", type: "datetime" },
    { name: "proposal_submitted_at", label: "Proposal sent on", type: "datetime" },
    { name: "proposal_url", label: "Proposal link", type: "url", placeholder: "https://" },
    ...contact,
    { name: "description", label: "Project description", type: "textarea", rows: 5 },
    { name: "deliverables", label: "Deliverables", type: "lines", rows: 4 },
    { name: "proposal_content", label: "Your proposal", type: "textarea", rows: 8, hint: "Paste or write your proposal here so it's kept with the project." },
    { name: "actual_revenue", label: "Actual revenue (once paid)", type: "number" },
    ...tail,
  ];
}

