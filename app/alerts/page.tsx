import Link from "next/link";
import { AppMenu } from "@/components/app-menu";
import { NotifyToggle } from "@/components/notify-toggle";

export default function AlertsPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-6 pb-10 md:max-w-3xl md:pt-10">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-green">
              Alerts
            </p>
            <h1 className="mt-2 font-serif text-[2.05rem] leading-none tracking-tight md:text-5xl">
              Notifications
            </h1>
          </div>
          <AppMenu />
        </div>
        <p className="mt-3 text-sm text-muted">
          Control desktop and browser alerts for 1,000 SDG rate moves.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex text-sm font-semibold text-green underline decoration-line underline-offset-2"
        >
          ← Back to rates
        </Link>
      </header>

      <main className="mt-8">
        <NotifyToggle />
      </main>
    </div>
  );
}
