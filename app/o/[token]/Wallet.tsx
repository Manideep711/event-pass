"use client";
import { useRef, useState } from "react";
import { Pass, PassStub, type PassData, type PassEvent } from "@/components/Pass";

/**
 * Wallet stack: one pass open, the rest stacked as stubs beneath it.
 * Tap a stub to bring it up; swipe the open pass left/right to move through them.
 */
export default function Wallet({ event, passes }: { event: PassEvent; passes: PassData[] }) {
  const [open, setOpen] = useState(0);
  const [anim, setAnim] = useState(0);
  const touch = useRef<number | null>(null);
  const go = (i: number) => {
    if (i < 0 || i >= passes.length || i === open) return;
    setOpen(i);
    setAnim((a) => a + 1);
    window.scrollTo({ top: Math.max(0, (document.getElementById("wallet")?.offsetTop ?? 0) - 16), behavior: "smooth" });
  };
  const rest = passes.map((p, i) => ({ p, i })).filter((x) => x.i !== open);
  return (
    <>
    <div className="hidden lg:grid gap-6 justify-center" style={{ gridTemplateColumns: `repeat(${Math.min(passes.length, 3)}, minmax(0, 380px))` }}>
      {passes.map((p, i) => <Pass key={p.code} event={event} pass={p} index={i + 1} total={passes.length} />)}
    </div>
    <div id="wallet" className="lg:hidden">
      <div
        key={anim}
        className="pop"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 50) go(open + (dx < 0 ? 1 : -1));
        }}
      >
        <Pass event={event} pass={passes[open]} index={open + 1} total={passes.length} />
      </div>
      {passes.length > 1 && (
        <>
          <div className="flex justify-center gap-1.5 mt-4" aria-hidden>
            {passes.map((_, i) => (
              <span key={i} className="h-1.5 rounded-full transition-all" style={{ width: i === open ? 18 : 6, background: i === open ? "#d4b47c" : "#3a342d" }} />
            ))}
          </div>
          <div className="eyebrow mt-7 mb-3">Other passes in this booking</div>
          <div className="flex flex-col">
            {rest.map(({ p, i }, k) => (
              <button
                key={p.code}
                onClick={() => go(i)}
                className="text-left block w-full transition-transform active:scale-[0.99]"
                style={{ marginTop: k === 0 ? 0 : -22, zIndex: k + 1, position: "relative" }}
                aria-label={`Open pass for ${p.holder}`}
                data-testid="pass-stub"
              >
                <PassStub pass={p} index={i + 1} total={passes.length} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
    </>
  );
}
