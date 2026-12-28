import React from "react";

const TONES = {
  haem: "bg-haem-soft text-haem-deep",
  dab: "bg-dab-soft text-dab",
  stop: "bg-stop-soft text-stop",
  hold: "bg-hold-soft text-hold",
  eosin: "bg-eosin-soft text-eosin",
  plain: "bg-ink/5 text-ink",
  missing: "missing",
} as const;
export type Tone = keyof typeof TONES;

export function Tag({ tone = "plain", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function PageHead({ title, lead, children }: { title: string; lead: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="h-page">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-quiet">{lead}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export const Loading = () => <p className="wrap py-24 text-sm text-quiet">Loading case data…</p>;

export function Notice({ tone = "hold", children }: { tone?: "hold" | "stop" | "haem"; children: React.ReactNode }) {
  const c = { hold: "border-hold/30 bg-hold-soft text-hold", stop: "border-stop/30 bg-stop-soft text-stop", haem: "border-haem/20 bg-haem-soft text-haem-deep" }[tone];
  return <div role="status" className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${c}`}>{children}</div>;
}
