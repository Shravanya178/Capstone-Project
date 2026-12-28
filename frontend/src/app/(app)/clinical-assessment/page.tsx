"use client";

import Link from "next/link";
import { stageGroup, usePatients } from "../../../lib/clinical";
import CaseHeader from "../../../components/CaseHeader";
import { Membranes, NucleiField } from "../../../components/Stain";
import { Loading, Notice } from "../../../components/ui";

const T = [["cT1", "up to 20 mm"], ["cT2", "20 to 50 mm"], ["cT3", "over 50 mm"], ["cT4", "chest wall or skin"]] as const;
const N = ["cN0", "cN1", "cN2", "cN3"] as const;

export default function Assessment() {
  const { patient: p } = usePatients();
  if (!p) return <Loading />;
  const b = p.biomarkers;
  const s = p.clinicalStaging;
  const pctOf = (status: string, pct?: number) => (status === "unknown" ? undefined : pct ?? (status === "negative" ? 0 : undefined));
  const tRow = /T(\d)/i.exec(s.tCategory)?.[1];
  const nCol = /N(\d)/i.exec(s.nCategory)?.[1];
  const hr = b.erStatus === "unknown" ? "Not known" : b.erStatus !== "negative" || b.prStatus === "positive" ? "Positive" : "Negative";

  const receptor = (name: string, status: string, pct: number | undefined) => (
    <figure className="flex flex-col items-center text-center">
      <NucleiField pct={pctOf(status, pct)} label={name} />
      <figcaption className="mt-3">
        <p className="text-base font-bold">{name} {pct !== undefined ? `${pct}%` : ""}</p>
        <p className={`text-sm ${status === "unknown" ? "text-quiet" : status === "negative" ? "text-haem" : "text-dab"}`}>
          {status === "unknown" ? "Not recorded" : status === "negative" ? "Negative (below 1%)" : status === "er_low_positive" ? "Low positive (1 to 10%)" : pct === undefined ? "Positive, percentage not recorded" : "Positive (1% or more)"}
        </p>
      </figcaption>
    </figure>
  );

  return (
    <>
      <CaseHeader patient={p} />
      <main className="wrap py-10">
        {!p.verified && <div className="mb-6"><Notice>These values have not been verified yet. <Link href="/clinical-records" className="font-bold underline">Check them against the report</Link>.</Notice></div>}

        <h1 className="h-page">What the tumour shows</h1>
        <p className="mt-2 max-w-2xl text-quiet">Brown nuclei and membranes mean the stain took. Drawings are schematic, sized from the recorded values, not images of this patient.</p>

        <div className="mt-8 grid gap-8 border-y border-line py-10 sm:grid-cols-3">
          {receptor("ER", b.erStatus, b.erPercent)}
          {receptor("PR", b.prStatus, b.prPercent)}
          <figure className="flex flex-col items-center text-center">
            <NucleiField pct={b.ki67Percent} label="Ki-67" />
            <figcaption className="mt-3">
              <p className="text-base font-bold">Ki-67 {b.ki67Percent !== undefined ? `${b.ki67Percent}%` : ""}</p>
              <p className="text-sm text-quiet">{b.ki67Percent === undefined ? "Not recorded" : b.ki67Percent < 20 ? "Low proliferation (below 20%)" : "High proliferation (20% or more)"}</p>
            </figcaption>
          </figure>
        </div>
        {b.erStatus === "er_low_positive" && <div className="mt-4"><Notice>ER-low: 1 to 10% staining. It is kept as its own flag because it often behaves like ER-negative disease.</Notice></div>}

        <section className="mt-12">
          <h2 className="h-sec">HER2</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {([["0", "Negative"], ["1+", "Negative"], ["2+", "Equivocal: order ISH"], ["3+", "Positive"]] as const).map(([score, word]) => (
              <div key={score} aria-current={b.her2Ihc === score || undefined}
                className={`flex items-center gap-3 rounded-2xl p-3 ${b.her2Ihc === score ? "border-2 border-ink bg-sheet" : "border border-line opacity-55"}`}>
                <Membranes score={score} />
                <div><p className="font-bold">{score}</p><p className="text-xs text-quiet">{word}</p></div>
              </div>
            ))}
          </div>
          {b.her2Status === "equivocal" && <div className="mt-4"><Notice>Reflex ISH or FISH is required. A ratio of 2.0 or more, or 6 or more copies, is positive. Until then the subtype stays unresolved.</Notice></div>}
          {b.her2Status === "unknown" && <p className="missing mt-4 rounded-xl p-4 text-sm">HER2 is not on record.</p>}
        </section>

        <section className="mt-12 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
          <div className="panel p-6">
            <h2 className="h-sec">Surrogate subtype</h2>
            <ol className="mt-5 space-y-4 border-l-2 border-line pl-5 text-sm">
              <li><span className="text-quiet">Hormone receptors</span><br /><strong>{hr}</strong></li>
              <li><span className="text-quiet">HER2</span><br /><strong>{b.her2Status === "unknown" ? "Not known" : b.her2Status}</strong></li>
              <li><span className="text-quiet">Proliferation (only splits hormone-positive, HER2-negative)</span><br /><strong>{b.ki67Percent !== undefined ? `Ki-67 ${b.ki67Percent}%` : b.histologicGrade}</strong></li>
            </ol>
            <p className="mt-5 text-2xl font-extrabold tracking-tight wide text-haem">{b.surrogateSubtype}</p>
            <p className="mt-2 text-xs text-quiet">An immunohistochemistry surrogate. PAM50 gene testing is not performed.</p>
          </div>

          <div className="panel min-w-0 p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="h-sec">Anatomical stage</h2>
              <p className="font-mono text-xs text-quiet">{s.tCategory} {s.nCategory} {s.mCategory}{s.tumorSizeMm ? `, ${s.tumorSizeMm} mm` : ""}</p>
            </div>
            <p className={`mt-2 text-5xl font-extrabold tracking-tighter wide ${s.isIncomplete ? "text-quiet" : "text-haem"}`}>{s.stageGroup === "Incomplete staging information" ? "Unknown" : s.stageGroup.replace("Stage ", "")}</p>
            {s.isIncomplete && <p className="mt-2 text-sm text-hold">A T, N or M descriptor is missing. No default is assumed.</p>}
            <table className="mt-5 w-full border-separate border-spacing-0.5 text-center text-xs sm:border-spacing-1 sm:text-sm">
              <caption className="sr-only">AJCC 8th edition stage for M0 disease by T and N</caption>
              <thead><tr><th />{N.map((n) => <th key={n} className="font-mono text-xs font-semibold text-quiet">{n}</th>)}</tr></thead>
              <tbody>
                {T.map(([t, note], i) => (
                  <tr key={t}>
                    <th className="pr-2 text-left"><span className="font-mono text-xs">{t}</span><span className="block text-[11px] font-normal text-quiet">{note}</span></th>
                    {N.map((n, j) => {
                      const on = s.mCategory === "cM0" && tRow === String(i + 1) && nCol === String(j);
                      return <td key={n} aria-current={on || undefined} className={`rounded-lg py-2.5 font-semibold ${on ? "bg-haem text-white" : "bg-paper text-quiet"}`}>{stageGroup(t, n, "cM0").replace("Stage ", "")}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-quiet">Any distant metastasis (cM1) is stage IV. Prognostic staging is outside this system's scope.</p>
          </div>
        </section>

        <div className="mt-10"><Link href="/decision-support" className="btn-solid px-6 py-3">Continue to guidelines and safety</Link></div>
      </main>
    </>
  );
}
