"use client";

import { useEffect, useRef, useState } from "react";

const N = 60;
// The study is cropped at the neck and abdomen, so those edges fade out.
const DOWN = "linear-gradient(to bottom, transparent, #000 8%, #000 82%, transparent)";
const ACROSS = "linear-gradient(to right, transparent, #000 9%, #000 91%, transparent)";
const FADE = { maskImage: `${DOWN}, ${ACROSS}`, WebkitMaskImage: `${DOWN}, ${ACROSS}`, maskComposite: "intersect", WebkitMaskComposite: "source-in" } as const;

const src = (i: number) => `/pet/${String(i).padStart(2, "0")}.webp`;

/** A real PET study turning. Drag to rotate; it stays still for reduced-motion users. */
export default function PetTurn({ className = "" }: { className?: string }) {
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);
  const drag = useRef<{ x: number; frame: number } | null>(null);
  const still = useRef(false);

  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let left = N;
    for (let i = 0; i < N; i++) {
      const img = new Image();
      img.onload = img.onerror = () => { if (--left === 0) setReady(true); };
      img.src = src(i);
    }
  }, []);

  useEffect(() => {
    if (!ready || still.current) return;
    const t = setInterval(() => { if (!drag.current) setFrame((f) => (f + 1) % N); }, 110);
    return () => clearInterval(t);
  }, [ready]);

  return (
    <div className={`relative flex touch-pan-y select-none items-center justify-center ${ready ? "cursor-ew-resize" : ""} ${className}`}
      onPointerDown={(e) => { drag.current = { x: e.clientX, frame }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!drag.current || !ready) return;
        const d = Math.round((e.clientX - drag.current.x) / 6);
        setFrame((((drag.current.frame + d) % N) + N) % N);
      }}
      onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src(frame)} draggable={false} className="max-h-full max-w-full mix-blend-multiply" style={FADE}
        alt="Rotating PET scan projection showing spine, ribs, liver and a breast lesion" />
    </div>
  );
}
