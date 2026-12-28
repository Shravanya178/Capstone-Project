"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { saveSession, useSession } from "../lib/session";
import { PatientStore } from "../services/patientStore";
import { usePatients } from "../lib/clinical";

export const Mark = ({ compact = false }: { compact?: boolean }) => (
  <span className="flex items-center gap-2 text-[15px] font-bold tracking-tight wide">
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r="10" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <ellipse cx="12.5" cy="9.5" rx="5" ry="4.2" fill="#43339B" />
    </svg>
    <span className={compact ? "hidden sm:inline" : ""}>OncoSupport</span>
  </span>
);

const NAV = [
  ["Today", "/dashboard"],
  ["Cases", "/patients"],
  ["Engine", "/workspace"],
  ["Method", "/evidence"],
  ["Settings", "/settings"],
] as const;

export default function AppBar() {
  const path = usePathname();
  const router = useRouter();
  const { patients, patient } = usePatients();
  const session = useSession();
  // Signed-out visitors (the public method page) must not see case names.
  const full = session?.user.role === "oncologist";
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
      <div className="wrap flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 py-2 sm:gap-x-6">
        <Link href="/" aria-label="OncoSupport home"><Mark compact /></Link>
        {full && <nav className="order-last flex w-full flex-wrap gap-1 lg:order-none lg:w-auto lg:flex-1" aria-label="Main">
          {NAV.map(([name, href]) => {
            const on = path === href || path.startsWith(href + "/");
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-2 py-1.5 text-[13px] sm:px-3.5 sm:text-sm font-semibold transition-colors ${on ? "bg-ink text-white" : "text-quiet hover:text-ink"}`}>
                {name}
              </Link>
            );
          })}
        </nav>}
        <span className={full ? "ml-auto lg:hidden" : "ml-auto"} />
        {session === null && <Link href="/login" className="btn-solid py-1.5">Sign in</Link>}
        {full && (
          <button className="whitespace-nowrap text-sm font-semibold text-quiet hover:text-ink md:order-1" title={`Signed in as ${session.user.name}`}
            onClick={() => { saveSession(null); router.push("/login"); }}>Sign out</button>
        )}
        {full && <label className="hidden items-center gap-2 text-sm md:flex">
          <span className="whitespace-nowrap text-quiet">Open case</span>
          <select className="field max-w-[220px] py-1.5 font-semibold" value={patient?.id || ""} onChange={(e) => PatientStore.setActivePatientId(e.target.value)}>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>}
      </div>
    </header>
  );
}
