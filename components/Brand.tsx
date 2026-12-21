export function Brand({ small = false }: { small?: boolean }) {
  return (
    <a href="/" className="inline-flex items-baseline gap-[1px] no-underline select-none" aria-label="EventPass home">
      <span className={`font-semibold tracking-tight text-fg ${small ? "text-[17px]" : "text-[20px]"}`}>Event</span>
      <span className={`font-display italic text-gold ${small ? "text-[20px]" : "text-[24px]"}`}>Pass</span>
    </a>
  );
}

/** Small line icons (no emoji) */
export const Icon = {
  calendar: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
  ),
  pin: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
  ),
  clock: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
  ),
  check: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><circle cx="12" cy="12" r="9.5" /><path d="M8 12.3l2.7 2.7L16.2 9.5" /></svg>
  ),
  hourglass: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 2-1.5 3.2-3 4.3" /></svg>
  ),
};
