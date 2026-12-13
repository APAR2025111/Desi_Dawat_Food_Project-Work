import React, { useLayoutEffect, useRef } from "react";

const openDialogs = [];
const controls = 'a[href],button,input:not([type="hidden"]),select,textarea,[tabindex],[contenteditable="true"]';
const focusable = node => [...node.querySelectorAll(controls)].filter(element =>
  element.tabIndex >= 0 && !element.matches(":disabled") && !element.closest("[hidden],[inert]") &&
  element.getClientRects().length && getComputedStyle(element).visibility !== "hidden"
);

// One shared focus lifecycle for public and admin dialogs, including nested dialogs.
export default function ModalDialog({ as: Element = "section", onClose, initialFocus, children, ...props }) {
  const dialogRef = useRef(null);
  const opener = useRef(document.activeElement);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    openDialogs.push(dialog);
    const isTop = () => openDialogs[openDialogs.length - 1] === dialog;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const background = [];
    for (let node = dialog; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || ["SCRIPT", "STYLE", "LINK"].includes(sibling.tagName)) continue;
        background.push([sibling, sibling.inert]);
        sibling.inert = true;
      }
    }
    const first = () => focusable(dialog)[0] || dialog;
    const preferred = initialFocus ? dialog.querySelector(initialFocus) : null;
    (preferred || first()).focus({ preventScroll: true });
    const keydown = event => {
      if (!isTop()) return;
      if (event.key === "Escape" && !event.isComposing && closeRef.current) {
        event.preventDefault(); event.stopImmediatePropagation(); closeRef.current();
      } else if (event.key === "Tab") {
        const elements = focusable(dialog);
        const head = elements[0] || dialog;
        const tail = elements[elements.length - 1] || dialog;
        if (!dialog.contains(document.activeElement) || document.activeElement === dialog ||
            (event.shiftKey ? document.activeElement === head : document.activeElement === tail)) {
          event.preventDefault(); (event.shiftKey ? tail : head).focus();
        }
      }
    };
    const keepFocus = event => {
      if (isTop() && !dialog.contains(event.target)) first().focus({ preventScroll: true });
    };
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("focusin", keepFocus, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      document.removeEventListener("focusin", keepFocus, true);
      const index = openDialogs.indexOf(dialog);
      if (index >= 0) openDialogs.splice(index, 1);
      for (const [element, inert] of background) element.inert = inert;
      document.body.style.overflow = previousOverflow;
      if (opener.current?.isConnected && !opener.current.closest("[inert]")) opener.current.focus({ preventScroll: true });
    };
  }, [initialFocus]);
  return <Element {...props} ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1}>{children}</Element>;
}
