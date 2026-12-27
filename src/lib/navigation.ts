import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  ChartColumn,
  Compass,
  FileText,
  Inbox,
  House,
  LayoutDashboard,
  MessageCircle,
  Megaphone,
  Settings,
  UserRound,
  Wrench,
  type LucideIcon, Gift, Handshake, Mic, PackageCheck, Wallet } from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Milestone in which the section's full functionality ships. */
  milestone: number;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/overview", label: "Home", icon: LayoutDashboard, milestone: 1 },
  { href: "/discover", label: "Discover", icon: Compass, milestone: 3 },
  { href: "/apply-pack", label: "Apply Pack", icon: PackageCheck, milestone: 3 },
  { href: "/interview-coach", label: "Interview coach", icon: Mic, milestone: 5 },
  { href: "/referrals", label: "Referrals", icon: Handshake, milestone: 4 },
  { href: "/salaries", label: "Salaries", icon: Wallet, milestone: 4 },
  { href: "/saved", label: "Saved", icon: Bookmark, milestone: 4 },
  { href: "/applications", label: "My Applications", icon: BriefcaseBusiness, milestone: 4 },
  { href: "/freelance", label: "Freelance Projects", icon: Wrench, milestone: 4 },
  { href: "/documents", label: "Documents", icon: FileText, milestone: 5 },
  { href: "/emails", label: "Job emails", icon: Inbox, milestone: 7 },
  { href: "/hiring", label: "Hiring", icon: Megaphone, milestone: 8 },
  { href: "/reminders", label: "Reminders", icon: Bell, milestone: 6 },
  { href: "/insights", label: "Insights", icon: ChartColumn, milestone: 6 },
  { href: "/profile", label: "My Profile", icon: UserRound, milestone: 2 },
  { href: "/invite", label: "Invite friends", icon: Gift, milestone: 8 },
  { href: "/settings", label: "Settings", icon: Settings, milestone: 1 },
];

export const PROTECTED_PREFIXES = [...NAV_ITEMS.map((i) => i.href), "/assistant", "/notifications", "/alerts", "/onboarding", "/admin"];

/**
 * Design B: the main tabs. On desktop they're pills across the top (plus a
 * "More" menu with everything else); on phones they're the bottom bar, with
 * "Me" in place of Hiring, opening a panel with every page.
 */
export type Tab = { href: string; label: string; icon: LucideIcon; match: string[] };
export const TABS: Tab[] = [
  { href: "/overview", label: "Home", icon: House, match: ["/overview"] },
  { href: "/discover", label: "Discover", icon: Compass, match: ["/discover", "/alerts"] },
  { href: "/applications", label: "Tracker", icon: BriefcaseBusiness, match: ["/applications", "/freelance", "/saved"] },
  { href: "/notifications", label: "Inbox", icon: MessageCircle, match: ["/notifications", "/emails"] },
  { href: "/hiring", label: "Hiring", icon: Megaphone, match: ["/hiring"] },
];
/** Pages not in the desktop tabs, for the "More" menu. */
export const MORE_ITEMS = NAV_ITEMS.filter((i) => !["/overview", "/discover", "/applications", "/hiring"].includes(i.href));

export const isActive = (pathname: string, match: string[]) => match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
