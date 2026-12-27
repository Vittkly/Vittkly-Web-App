const ERROR_INVALID_RING =
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/25";

export const CLIENT_CONTROL_CLASS = `w-full min-w-0 min-h-11 rounded-lg border border-line-strong bg-surface-sunken px-3.5 text-base min-[900px]:text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${ERROR_INVALID_RING}`;

export const CLIENT_CONTROL_RAISED_CLASS = `w-full min-w-0 min-h-11 rounded-lg border border-line-strong bg-surface-raised px-3.5 text-base min-[900px]:text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${ERROR_INVALID_RING}`;

export const CLIENT_SELECT_CLASS = `${CLIENT_CONTROL_CLASS} appearance-none pr-10 cursor-pointer`;

export const CLIENT_SELECT_COMPACT_CLASS = `w-full min-w-0 min-h-11 rounded-lg border border-line-strong bg-surface-sunken px-2.5 pr-8 text-base min-[900px]:text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 appearance-none cursor-pointer ${ERROR_INVALID_RING}`;

export const CLIENT_TEXTAREA_CLASS = `w-full min-w-0 min-h-24 resize-y rounded-lg border border-line-strong bg-surface-sunken px-3.5 py-2.5 text-base min-[900px]:text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${ERROR_INVALID_RING}`;

export const CLIENT_LABEL_CLASS =
  "mb-1.5 block text-xs font-semibold text-ink-muted";

export const CLIENT_SECTION_HEADING_CLASS =
  "mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted";

export const CLIENT_LINK_CLASS =
  "font-bold text-primary-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export const CLIENT_ERROR_TEXT_CLASS =
  "mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-danger-ink";
