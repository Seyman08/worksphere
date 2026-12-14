"use client";

import { Plus } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { searchSkills, type CatalogueSkill, type SkillCategory } from "@/lib/skills-catalogue";

const CATEGORY_LABELS: Record<SkillCategory, string> = {
  technical: "Technical",
  tool: "Tool",
  soft: "Soft skill",
  industry: "Industry",
  language: "Language",
};

type Option = { kind: "skill"; skill: CatalogueSkill } | { kind: "custom"; name: string };

/**
 * Accessible combobox (WAI-ARIA 1.2 pattern): type to search the skill list,
 * use the arrow keys and Enter, or click. Free text is allowed as "Add …".
 */
export function SkillPicker({
  id,
  value,
  onChange,
  onPick,
  skills,
  exclude,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onPick: (name: string, category: SkillCategory | null) => void;
  skills: CatalogueSkill[];
  /** Lower-cased names already on the profile; hidden from results. */
  exclude: Set<string>;
  invalid?: boolean;
  describedBy?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options = useMemo<Option[]>(() => {
    const available = skills.filter((s) => !exclude.has(s.name.toLowerCase()));
    const matches = searchSkills(available, value, 8).map((skill) => ({ kind: "skill" as const, skill }));
    const typed = value.trim();
    const exact = skills.some((s) => s.name.toLowerCase() === typed.toLowerCase());
    if (typed && !exact && !exclude.has(typed.toLowerCase())) return [...matches, { kind: "custom" as const, name: typed }];
    return matches;
  }, [skills, exclude, value]);

  const showList = open && options.length > 0;

  function choose(option: Option) {
    if (option.kind === "skill") onPick(option.skill.name, option.skill.category);
    else onPick(option.name, null);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        autoComplete="off"
        placeholder="Start typing, e.g. Canva, Python, Bartending"
        className={cn(
          "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-faint",
          "focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200 aria-[invalid=true]:border-danger-500",
        )}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        // Delay so a click on an option registers before the list closes.
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && showList && options[active]) {
            e.preventDefault();
            choose(options[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Skill suggestions"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {options.map((option, i) => (
            <li
              key={option.kind === "skill" ? option.skill.name : `custom-${option.name}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm",
                i === active ? "bg-brand-50 text-brand-900" : "text-ink",
              )}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.kind === "skill" ? (
                <>
                  <span>{option.skill.name}</span>
                  <span className="text-xs text-ink-faint">{option.skill.group || CATEGORY_LABELS[option.skill.category]}</span>
                </>
              ) : (
                <span className="flex items-center gap-2">
                  <Plus className="size-3.5" aria-hidden /> Add &ldquo;{option.name}&rdquo;
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
