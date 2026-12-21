"use client";

const round = "w-11 h-11 rounded-full grid place-items-center bg-white text-[#16130f] shadow-lg";

export default function HeroActions({ slug, name }: { slug: string; name: string }) {
  async function share() {
    const url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: name, url }); return; } catch { return; }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${name}\n${url}`)}`, "_blank");
  }
  return (
    <div className="flex gap-2">
      <a className={round} href={`/api/public/e/${slug}/ics`} aria-label="Add to calendar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4" /></svg>
      </a>
      <button className={round} onClick={share} aria-label="Share event">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1" /></svg>
      </button>
    </div>
  );
}
