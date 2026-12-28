"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import AppBar from "../../components/AppBar";
import { useSession } from "../../lib/session";

// The method page describes the system and holds no patient data.
const PUBLIC = ["/evidence"];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const session = useSession();
  const open = PUBLIC.includes(path) || session?.user.role === "oncologist";

  useEffect(() => {
    if (session === undefined || open) return;
    router.replace(session ? "/upload" : "/login");
  }, [session, open, router]);

  return (
    <>
      <AppBar />
      {open ? children : <p className="wrap py-24 text-sm text-quiet">Checking access…</p>}
      <footer className="no-print wrap py-10 text-xs leading-relaxed text-quiet">
        Research prototype. It supports review by clinicians and does not diagnose or prescribe.
      </footer>
    </>
  );
}
