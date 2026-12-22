import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  ChartColumn,
  Compass,
  FileText,
  Inbox,
  LayoutDashboard,
  Megaphone,
  Settings,
  UserRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Milestone in which the section's full functionality ships. */
  milestone: number;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard, milestone: 1 },
  { href: "/discover", label: "Discover", icon: Compass, milestone: 3 },
  { href: "/saved", label: "Saved", icon: Bookmark, milestone: 4 },
  { href: "/applications", label: "My Applications", icon: BriefcaseBusiness, milestone: 4 },
  { href: "/freelance", label: "Freelance Projects", icon: Wrench, milestone: 4 },
  { href: "/documents", label: "Documents", icon: FileText, milestone: 5 },
  { href: "/emails", label: "Job emails", icon: Inbox, milestone: 7 },
  { href: "/hiring", label: "Hiring", icon: Megaphone, milestone: 8 },
  { href: "/reminders", label: "Reminders", icon: Bell, milestone: 6 },
  { href: "/insights", label: "Insights", icon: ChartColumn, milestone: 6 },
  { href: "/profile", label: "My Profile", icon: UserRound, milestone: 2 },
  { href: "/settings", label: "Settings", icon: Settings, milestone: 1 },
];

export const PROTECTED_PREFIXES = [...NAV_ITEMS.map((i) => i.href), "/assistant", "/notifications", "/alerts", "/onboarding", "/admin"];
