"use client";

import React, { createContext, useContext } from "react";
import type { CanonicalModuleCode } from "@vittkly/shared";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";
import type { AvisoItem } from "../services/avisos.service";
import type { PlanLockedModule } from "../services/modules.service";

export interface DashboardShellUser {
  id: string;
  nombre: string;
  correo: string;
  documento?: string | null;
}

export interface DashboardShellContextValue {
  avisos: AvisoItem[];
  user: DashboardShellUser;
  userRole: string;
  activeOrganizationId: string;
  activeOrganizationName: string;
  organizations: UserOrganization[];
  allowedModules: CanonicalModuleCode[];
  planLockedModules: PlanLockedModule[];
  canAccessConfig: boolean;
  canAccessAcademy: boolean;
}

const DashboardShellContext = createContext<DashboardShellContextValue | null>(
  null,
);

export function DashboardShellProvider({
  value,
  children,
}: {
  value: DashboardShellContextValue;
  children: React.ReactNode;
}) {
  return (
    <DashboardShellContext.Provider value={value}>
      {children}
    </DashboardShellContext.Provider>
  );
}

export function useDashboardShell(): DashboardShellContextValue | null {
  return useContext(DashboardShellContext);
}
