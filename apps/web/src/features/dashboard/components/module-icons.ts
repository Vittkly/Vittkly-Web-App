import React from "react";
import {
  AlertTriangle,
  Banknote,
  BarChart2,
  Box,
  Briefcase,
  Calculator,
  Calendar,
  CircleDollarSign,
  ClipboardCheck,
  Clock,
  FilePlus2,
  FileSignature,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  IdCard,
  Landmark,
  LayoutGrid,
  Megaphone,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type { ModuleIconKey, ProcessIconKey } from "@vittkly/shared";

export type LucideIconComponent = React.ComponentType<{
  className?: string;
  strokeWidth?: number;
}>;

export const DASHBOARD_ICON_MAP: Record<
  ModuleIconKey | ProcessIconKey,
  LucideIconComponent
> = {
  LayoutGrid,
  Calendar,
  BarChart2,
  Users,
  FilePlus2,
  FileSignature,
  Briefcase,
  Box,
  ClipboardCheck,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Heart,
  Wallet,
  CircleDollarSign,
  Receipt,
  FileText,
  Calculator,
  Landmark,
  TrendingUp,
  IdCard,
  Banknote,
  GraduationCap,
  Megaphone,
  Globe,
};

export function DashboardModuleIcon({
  iconKey,
  className,
  strokeWidth = 1.75,
}: {
  iconKey: ModuleIconKey | ProcessIconKey;
  className?: string;
  strokeWidth?: number;
}) {
  const IconComp = DASHBOARD_ICON_MAP[iconKey] ?? LayoutGrid;
  return React.createElement(IconComp, { className, strokeWidth });
}
