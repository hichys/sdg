"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function AppMenu() {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-11 w-11 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-card"
      >
        <span className="block h-0.5 w-4 rounded-full bg-ink" />
        <span className="block h-0.5 w-4 rounded-full bg-ink" />
        <span className="block h-0.5 w-4 rounded-full bg-ink" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 min-w-48 overflow-hidden rounded-2xl border border-line bg-card py-1 shadow-sm"
        >
          <Link
            href="/alerts"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center px-4 py-2.5 text-left text-sm font-semibold"
          >
            Notifications
          </Link>
          <Link
            href="/"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center px-4 py-2.5 text-left text-sm font-semibold"
          >
            Rates & calculate
          </Link>
        </div>
      ) : null}
    </div>
  );
}
