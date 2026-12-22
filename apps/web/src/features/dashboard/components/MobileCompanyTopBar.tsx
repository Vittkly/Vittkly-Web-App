"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRightLeft, Check, ChevronsUpDown } from "lucide-react";
import { CompanyAvatar } from "@/components/brand/CompanyAvatar";
import { selectOrganizationAction } from "@/features/tenants/actions/tenants.actions";
import { CompanySwitchOverlay } from "@/features/tenants/components/CompanySwitchOverlay";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";

export interface MobileCompanyTopBarProps {
  companyName: string;
  roleName: string;
  organizations?: UserOrganization[];
  activeOrganizationId?: string;
  pendingInvitationsCount?: number;
  logoUrl?: string | null;
  menuIconUrl?: string | null;
  brandColor?: string | null;
}

export function MobileCompanyTopBar({
  companyName,
  roleName,
  organizations = [],
  activeOrganizationId,
  pendingInvitationsCount = 0,
  logoUrl = null,
  menuIconUrl = null,
  brandColor = null,
}: MobileCompanyTopBarProps) {
  const [open, setOpen] = useState(false);
  const [isSwitchingOrg, startOrgSwitch] = useTransition();
  const [isNavigatingToAccesos, setIsNavigatingToAccesos] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const handleSelectOrganization = (orgId: string) => {
    setOpen(false);
    if (orgId === activeOrganizationId || isSwitchingOrg) return;
    const formData = new FormData();
    formData.set("organizationId", orgId);
    startOrgSwitch(async () => {
      await selectOrganizationAction(formData);
    });
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const activeOrg =
    organizations.find((o) => o.id === activeOrganizationId) ||
    organizations[0];

  return (
    <div
      ref={containerRef}
      className="border-line bg-surface-raised/95 sticky top-0 z-30 border-b px-4 py-2 backdrop-blur-md transition-colors min-[900px]:hidden"
    >
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Cambiar de empresa: ${companyName}`}
          className="hover:bg-surface-sunken flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-1.5 py-1 text-left transition-colors"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <CompanyAvatar
              name={companyName}
              menuIconUrl={menuIconUrl || activeOrg?.menuIconUrl}
              logoUrl={logoUrl || activeOrg?.logoUrl}
              brandColor={brandColor || activeOrg?.brandColor}
              size="md"
              shape="circle"
            />
            <div className="min-w-0 flex-1 leading-tight">
              <b className="text-ink block truncate text-sm font-bold">
                {companyName}
              </b>
              <span className="text-ink-muted block truncate text-xs font-medium">
                Perfil: {roleName}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {pendingInvitationsCount > 0 && (
              <span
                aria-hidden="true"
                className="bg-primary h-2 w-2 rounded-full"
              />
            )}
            <ChevronsUpDown className="text-ink-muted h-4 w-4 shrink-0" />
          </div>
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Tus empresas"
            className="border-line bg-surface-raised shadow-2 animate-sc-in absolute top-full left-0 z-50 mt-2 w-full max-w-sm rounded-2xl border p-2"
          >
            <p className="text-ink-muted px-2.5 pt-1 pb-1.5 text-[11px] font-bold tracking-wider uppercase">
              TUS EMPRESAS
            </p>

            {organizations.length > 0 && (
              <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                {organizations.map((org) => {
                  const isCurrentOrg = org.id === activeOrganizationId;
                  return (
                    <button
                      key={org.id}
                      type="button"
                      disabled={isSwitchingOrg}
                      onClick={() => handleSelectOrganization(org.id)}
                      className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors disabled:opacity-60 ${
                        isCurrentOrg
                          ? "bg-primary-soft/60 text-ink font-semibold"
                          : "text-ink hover:bg-surface-sunken"
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <CompanyAvatar
                          name={org.name}
                          menuIconUrl={org.menuIconUrl}
                          logoUrl={org.logoUrl}
                          brandColor={org.brandColor}
                          size="sm"
                          shape="circle"
                        />
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block truncate text-xs font-bold">
                            {org.name}
                          </span>
                          {org.roleName && (
                            <span className="text-ink-muted block truncate text-[11px] font-medium">
                              {org.roleName}
                            </span>
                          )}
                        </span>
                      </span>
                      {isCurrentOrg && (
                        <Check className="text-primary h-4 w-4 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-line my-1.5 border-t" />

            <Link
              href="/accesos?stay=1"
              prefetch={false}
              onClick={() => {
                setOpen(false);
                setIsNavigatingToAccesos(true);
              }}
              className="text-ink hover:bg-surface-sunken flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 transition-colors"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ArrowRightLeft className="text-ink-muted h-4 w-4 shrink-0" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-xs font-semibold">
                    Accesos a empresa
                  </span>
                  <span className="text-ink-muted block truncate text-[11px]">
                    Invitaciones, salir de una empresa, crear o...
                  </span>
                </span>
              </span>
              {pendingInvitationsCount > 0 && (
                <span className="bg-primary text-on-primary shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                  {pendingInvitationsCount}
                </span>
              )}
            </Link>
          </div>
        )}
      </div>
      <CompanySwitchOverlay visible={isSwitchingOrg || isNavigatingToAccesos} />
    </div>
  );
}

export default MobileCompanyTopBar;
