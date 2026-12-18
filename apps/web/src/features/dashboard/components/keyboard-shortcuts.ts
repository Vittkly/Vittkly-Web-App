const NON_KEYBOARD_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "submit",
  "button",
  "hidden",
  "file",
  "reset",
  "image",
]);

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest?.('[contenteditable="true"]')) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type?.toLowerCase() || "text";
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

export function hasOpenModalDialog(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(
      '[role="dialog"][aria-modal="true"], dialog[open], [aria-modal="true"]',
    ),
  );
}
