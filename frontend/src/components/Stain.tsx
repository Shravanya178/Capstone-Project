/** Schematic of a stained slide: the share of brown nuclei equals the recorded percentage. */
export function NucleiField({ pct, label, size = 168 }: { pct?: number; label: string; size?: number }) {
  const n = 100;
  const cells = Array.from({ length: n }, (_, i) => {
    const x = (i % 10) * 10 + 5 + Math.sin(i * 12.9898) * 2.2;
    const y = Math.floor(i / 10) * 10 + 5 + Math.sin(i * 78.233) * 2.2;
    const rank = (i * 37) % n; // spreads positives across the field
    return { x, y, r: 3.1 + Math.sin(i * 3.7) * 0.6, on: pct !== undefined && rank < Math.round(pct), tilt: (i * 47) % 180 };
  });
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img"
      aria-label={pct === undefined ? `${label}: not recorded` : `${label}: ${pct}% of nuclei stained`}
      className={`rounded-full ${pct === undefined ? "missing" : "bg-[#F4F1F8]"}`}>
      {pct !== undefined && cells.map((c, i) => (
        <ellipse key={i} cx={c.x} cy={c.y} rx={c.r} ry={c.r * 0.78} transform={`rotate(${c.tilt} ${c.x} ${c.y})`} fill={c.on ? "#8A4F1D" : "#A79FD4"} />
      ))}
    </svg>
  );
}

/** HER2 is scored on the cell membrane, so it is drawn as rings. */
export function Membranes({ score, size = 72 }: { score: "0" | "1+" | "2+" | "3+"; size?: number }) {
  const w = { "0": 0, "1+": 0.9, "2+": 1.9, "3+": 3.6 }[score];
  const cells = [[22, 24], [52, 18], [80, 30], [30, 52], [62, 46], [86, 62], [18, 80], [46, 76], [72, 82]];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className="rounded-xl bg-[#F4F1F8]">
      {cells.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="13" fill="none" stroke={w ? "#8A4F1D" : "#D5D0EA"} strokeWidth={w || 1}
            strokeDasharray={score === "1+" ? "9 7" : undefined} />
          <circle cx={x + 1} cy={y - 1} r="5" fill="#A79FD4" />
        </g>
      ))}
    </svg>
  );
}
