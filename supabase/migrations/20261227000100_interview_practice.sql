-- Mock interview practice: questions and feedback are AI uses like any other.
alter table public.ai_generations drop constraint if exists ai_generations_kind_check;
alter table public.ai_generations add constraint ai_generations_kind_check
  check (kind in ('cv_analysis', 'cv_tailoring', 'cover_letter', 'proposal', 'interview_prep', 'email_classification', 'interview_practice'));
