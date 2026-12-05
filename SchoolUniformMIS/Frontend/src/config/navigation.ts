import {
  BarChart3,
  HelpCircle,
  LayoutDashboard,
  Settings,
  Shirt,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";

import type { NavItem } from "@/components/layout/app-sidebar";

/** Legacy design-preview nav (live app uses `lib/nav-config.ts`). */
export const MODULE_NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Uniform Purchase", href: "/products", icon: Shirt },
  { label: "Uniform Sells", href: "/distributions", icon: Truck },
  { label: "Profit & Loss", href: "/profit-loss", icon: TrendingUp },
  { label: "Students", href: "/students", icon: Users },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Settings", href: "/settings", icon: Settings },
  { label: "Help", href: "/help", icon: HelpCircle },
];

export const QUICK_ACTIONS = [
  { label: "New purchase", href: "/products", icon: Shirt },
  { label: "New sell", href: "/distributions", icon: Truck },
  { label: "Students", href: "/students", icon: Users },
  { label: "Reports", href: "/reports", icon: BarChart3 },
] as const;
