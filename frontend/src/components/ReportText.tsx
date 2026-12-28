import React from "react";

export interface Mark { id: string; start: number; end: number; label: string }

/** Matches the backend's text cleaning, so its character offsets line up. */
export const cleanText = (t: string) => t.replace(/[\r\t\f\v]/g, " ").replace(/ +/g, " ").trim();

/** The source report with every read value marked where it stands. */
export default function ReportText({ text, marks, selected, onSelect }: {
  text: string; marks: Mark[]; selected?: string; onSelect?: (id: string) => void;
}) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  [...marks].sort((a, b) => a.start - b.start).forEach((m) => {
    if (m.start < at) return;
    parts.push(text.slice(at, m.start));
    parts.push(
      <mark key={m.id} title={m.label} role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined}
        onClick={() => onSelect?.(m.id)} onKeyDown={(e) => e.key === "Enter" && onSelect?.(m.id)}
        className={`text-inherit ${selected === m.id ? "mark-on" : "mark-read bg-transparent"}`}>
        {text.slice(m.start, m.end)}
      </mark>
    );
    at = m.end;
  });
  parts.push(text.slice(at));
  return <div className="whitespace-pre-wrap break-words font-mono text-[13px] leading-7">{parts}</div>;
}
