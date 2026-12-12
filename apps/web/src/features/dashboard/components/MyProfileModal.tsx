"use client";

import React from "react";
import { User } from "lucide-react";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";
import type { DashboardShellUser } from "./DashboardShellContext";

export interface MyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: Pick<DashboardShellUser, "nombre" | "correo" | "documento">;
  userRole: string;
  companyName: string;
  organizations: UserOrganization[];
}

export function MyProfileModal({
  isOpen,
  onClose,
  user,
  userRole,
  companyName,
  organizations,
}: MyProfileModalProps) {
  const companyRows =
    organizations.length > 0
      ? organizations
      : [
          {
            id: "current",
            name: companyName,
            roleName: userRole,
            isOwner: false,
          },
        ];

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="my-profile-modal-title"
      maxWidthClassName="min-[900px]:max-w-md"
      title={
        <span className="flex items-center gap-2">
          <User className="text-primary-ink h-4 w-4 shrink-0" />
          <span>Mi perfil</span>
        </span>
      }
      subtitle="Tus datos los registra el administrador de cada empresa. Si algo no es correcto, pídele que lo actualice."
      footer={
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onClose}
            className="text-primary-ink hover:bg-surface-sunken min-h-[44px] cursor-pointer rounded-xl px-3 py-2 text-xs font-bold transition-colors min-[900px]:min-h-[36px]"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="divide-line border-line divide-y border-b pb-3 text-xs">
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-ink-muted font-medium">Nombre</dt>
            <dd className="text-ink text-right font-semibold">{user.nombre}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-ink-muted font-medium">Correo</dt>
            <dd className="text-ink text-right font-semibold break-all">
              {user.correo || "—"}
            </dd>
          </div>
          {user.documento && (
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-ink-muted font-medium">Documento</dt>
              <dd className="text-ink text-right font-semibold tabular-nums">
                {user.documento}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-ink-muted font-medium">
              Perfil en {companyName}
            </dt>
            <dd className="text-ink text-right font-semibold">{userRole}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2">
          <h3 className="text-ink text-xs font-bold">Tus empresas</h3>
          <ul className="divide-line divide-y text-xs">
            {companyRows.map((org) => (
              <li
                key={org.id}
                className="flex items-center justify-between gap-4 py-2"
              >
                <span className="text-ink truncate font-medium">
                  {org.name}
                </span>
                <span className="text-ink-muted shrink-0 font-semibold">
                  {org.roleName || "Colaborador"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </ResponsiveModal>
  );
}
