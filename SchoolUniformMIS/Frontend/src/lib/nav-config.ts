import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  CalendarDays,
  FileText,
  LayoutDashboard,
  Layers,
  Ruler,
  Scissors,
  Settings,
  Shirt,
  TrendingUp,
  Truck,
  Undo2,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";

export interface NavLeaf {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  id: string;
  title: string;
  icon: LucideIcon;
  items: NavLeaf[];
  requiresFabric?: boolean;
  requiresTailoring?: boolean;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "overview",
    title: "Overview",
    icon: LayoutDashboard,
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    id: "fabric",
    title: "Fabric",
    icon: Layers,
    requiresFabric: true,
    items: [
      { href: "/fabric-dashboard", label: "Fabric Overview", icon: LayoutDashboard },
      { href: "/fabrics", label: "Fabric Rolls", icon: Ruler },
      { href: "/fabric-stock-in", label: "Fabric In", icon: ArrowDownToLine },
      { href: "/fabric-stock-out", label: "Fabric Out", icon: ArrowUpFromLine },
      { href: "/fabric-estimator", label: "Production Estimator", icon: Scissors },
      { href: "/fabric-reports", label: "Fabric Reports", icon: FileText },
      { href: "/tailors", label: "Tailoring", icon: UserCog },
      { href: "/fabric-settings", label: "Fabric Settings", icon: Settings },
    ],
  },
  {
    id: "uniform",
    title: "Uniform Management",
    icon: Shirt,
    items: [
      { href: "/products", label: "Uniform Purchase", icon: Shirt },
      { href: "/distributions", label: "Uniform Sells", icon: Truck },
      { href: "/profit-loss", label: "Profit & Loss", icon: TrendingUp },
      { href: "/fabric-reports", label: "Fabric General Report", icon: FileText },
    ],
  },
  {
    id: "students",
    title: "Students",
    icon: Users,
    items: [
      { href: "/students", label: "Student Profiles", icon: Users },
      { href: "/returns", label: "Returns", icon: Undo2 },
      { href: "/students/missing", label: "Missing Uniforms", icon: AlertTriangle },
    ],
  },
  {
    id: "reports",
    title: "Reports & Settings",
    icon: BarChart3,
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3 },
      { href: "/payments", label: "Payments", icon: Wallet },
      { href: "/academic-settings", label: "Academic Settings", icon: CalendarDays },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

export function filterNavBySettings(
  settings: {
    enableFabricManagement?: boolean;
    enableTailoring?: boolean;
  } | null,
): NavSection[] {
  return NAV_SECTIONS.filter((section) => {
    if (section.requiresFabric && !settings?.enableFabricManagement)
      return false;
    if (section.requiresTailoring && !settings?.enableTailoring) return false;
    return true;
  }).map((section) => {
    if (section.id !== "fabric") return section;
    // Hide Tailoring leaf when tailoring module is disabled
    if (settings?.enableTailoring) return section;
    return {
      ...section,
      items: section.items.filter((item) => item.href !== "/tailors"),
    };
  });
}

export const FLAT_NAV = NAV_SECTIONS.flatMap((s) =>
  s.items.map((i) => ({ href: i.href, label: i.label })),
);

export function isNavActive(pathname: string, href: string) {
  if (href === "/students")
    return pathname === "/students" || /^\/students\/[^/]+$/.test(pathname);
  if (href === "/fabrics")
    return pathname === "/fabrics" || pathname.startsWith("/fabrics/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function sectionHasActiveItem(pathname: string, items: NavLeaf[]) {
  return items.some((item) => isNavActive(pathname, item.href));
}

export function pageTitleFromPath(pathname: string): string {
  if (pathname.startsWith("/students/") && pathname !== "/students/missing")
    return "Student Profile";
  const item = FLAT_NAV.find(
    (nav) => pathname === nav.href || pathname.startsWith(`${nav.href}/`),
  );
  return item?.label ?? "Uniforms";
}
