"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PatientStore } from "../../../services/patientStore";
import { nextStep, usePatients, optionState, SAFETY_WORDS } from "../../../lib/clinical";
import { Loading, PageHead, Tag } from "../../../components/ui";
import Inbox from "../../../components/Inbox";

const GROUPS = [
  { key: "verify", title: "Check what was read", note: "Extraction is done; a person has not confirmed it." },
  { key: "add", title: "Waiting for a report", note: "Nothing to read yet." },
  { key: "decide", title: "Waiting for a decision", note: "Verified and evaluated." },
  { key: "done", title: "Signed off", note: "Report attested." },
] as const;

export default function Today() {
  const router = useRouter();
  const { patients } = usePatients();
  if (!patients.length) return <Loading />;
  const open = (id: string, href: string) => { PatientStore.setActivePatientId(id); router.push(href); };
  const blocked = patients.filter((p) => p.treatmentOptions.some((o) => optionState(o) === "contraindicated"));
  const todo = patients.filter((p) => nextStep(p).group !== "done").length;

  return (
    <main className="wrap py-10">
      <PageHead title={todo ? `${todo} ${todo === 1 ? "case needs" : "cases need"} you` : "Nothing is waiting"}
        lead="Each case is listed under the one thing it needs next.">
        <Link href="/patients/new" className="btn-solid">Register a patient</Link>
      </PageHead>

      <Inbox patients={patients} />

      {blocked.length > 0 && (
        <div className="mt-8 border-y border-stop/30 bg-stop-soft">
          {blocked.map((p) => (
            <button key={p.id} onClick={() => open(p.id, "/decision-support")} className="flex w-full flex-wrap items-baseline gap-x-4 px-4 py-3 text-left text-sm text-stop hover:underline">
              <strong>{p.name}</strong>
              <span>A safety rule blocks {p.treatmentOptions.filter((o) => optionState(o) === "contraindicated").map((o) => o.title).join("; ")}</span>
            </button>
          ))}
        </div>
      )}

      {GROUPS.map((g) => {
        const list = patients.filter((p) => nextStep(p).group === g.key);
        if (!list.length) return null;
        return (
          <section key={g.key} className="mt-10 grid gap-4 lg:grid-cols-[240px_1fr]">
            <div>
              <h2 className="h-sec">{g.title}</h2>
              <p className="mt-1 text-sm text-quiet">{g.note}</p>
            </div>
            <ul className="panel divide-y divide-line">
              {list.map((p) => {
                const n = nextStep(p);
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
                    <div className="min-w-[190px]">
                      <p className="font-bold">{p.name}</p>
                      <p className="font-mono text-xs text-quiet">{p.id}</p>
                    </div>
                    <div className="min-w-[220px] flex-1">
                      <p className="text-sm">{p.biomarkers.surrogateSubtype}, {p.clinicalStaging.stageGroup === "Unknown" ? "stage unknown" : p.clinicalStaging.stageGroup.toLowerCase().replace("stage", "stage").replace(/i+[abv]*$/i, (s) => s.toUpperCase())}</p>
                      <p className="text-sm text-quiet">{n.why}</p>
                    </div>
                    {p.safetyStatus.overallStatus !== "safe" && (
                      <Tag tone={p.safetyStatus.overallStatus === "absolute_contraindication" ? "stop" : "hold"}>{SAFETY_WORDS[p.safetyStatus.overallStatus]}</Tag>
                    )}
                    <button onClick={() => open(p.id, n.href)} className="btn-line">{n.verb}</button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
