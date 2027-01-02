import React, { useEffect, useRef, useState } from "react";

const ASSETS = {
  desktop: { src: "/dashboard-demo-desktop.mp4", poster: "/dashboard-demo-desktop-poster.jpg", width: 1920, height: 1080 },
  mobile: { src: "/dashboard-demo-mobile.mp4", poster: "/dashboard-demo-mobile-poster.jpg", width: 1080, height: 2160 }
};

function ShowcaseVideo({ mobile }) {
  const asset = mobile ? ASSETS.mobile : ASSETS.desktop;
  const video = useRef(null);
  const container = useRef(null);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 }
    );
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (visible && !reducedMotion) el.play().catch(() => {});
    else el.pause();
  }, [visible, reducedMotion, mobile]);

  const className = "block w-full h-auto";
  return <div ref={container} className="relative">
    {reducedMotion ? (
      <img className={className} src={asset.poster} width={asset.width} height={asset.height}
        alt="Illustrated Vowed Bond dashboard overview with sample data" />
    ) : (
      <video ref={video} className={className} key={asset.src} muted loop playsInline
        preload="none" width={asset.width} height={asset.height} poster={asset.poster}
        aria-label="Illustrated Vowed Bond dashboard showcase using sample data">
        <source src={asset.src} type="video/mp4" />
      </video>
    )}
    {!mobile && (
      // The illustrated desktop video has a fixed logo slot. Keep its branding
      // sharp at every display size, including the reduced-motion poster.
      <span aria-hidden="true" className="pointer-events-none absolute left-[2.42%] top-[3.75%] w-[14.844%] bg-[#0d1727]">
        <img src="/vowed-bond-wordmark.svg" alt="" width="343" height="72" className="block h-auto w-full" />
      </span>
    )}
  </div>;
}

function PhoneFrame({ children }) {
  return <div className="relative mx-auto mt-12 w-full max-w-[360px] rounded-[2.8rem] border-2 border-[#526071] bg-[#171e29] p-[3px] shadow-[0_22px_55px_rgba(0,0,0,0.45)]">
    <span aria-hidden="true" className="absolute -left-[4px] top-24 h-8 w-[2px] rounded-l-full bg-[#647182]" />
    <span aria-hidden="true" className="absolute -left-[4px] top-36 h-12 w-[2px] rounded-l-full bg-[#647182]" />
    <span aria-hidden="true" className="absolute -right-[4px] top-32 h-14 w-[2px] rounded-r-full bg-[#647182]" />
    <div className="overflow-hidden rounded-[2.45rem] bg-[#080b12]">
      <div aria-hidden="true" className="relative flex h-7 items-center justify-between px-5 text-[11px] font-semibold text-white">
        <span>9:41</span>
        <span className="absolute left-1/2 top-1/2 h-4 w-[62px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black" />
        <svg width="39" height="13" viewBox="0 0 39 13" fill="none">
          <path d="M1 9h2v3H1zm4-3h2v6H5zm4-3h2v9H9z" fill="currentColor" />
          <path d="M15 5c3-3 7-3 10 0m-8 3c2-2 4-2 6 0m-4 3h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="28" y="3" width="9" height="8" rx="2" stroke="currentColor" />
          <rect x="30" y="5" width="5" height="4" rx="1" fill="currentColor" />
        </svg>
      </div>
      {children}
      <div aria-hidden="true" className="flex h-4 items-center justify-center">
        <span className="h-1 w-20 rounded-full bg-white/80" />
      </div>
    </div>
  </div>;
}

export default function DashboardShowcase({ mobile }) {
  return <>
    {mobile ? <PhoneFrame><ShowcaseVideo mobile /></PhoneFrame> : (
      <div className="mt-16 mx-auto max-w-6xl rounded-[2rem] border border-white/10 bg-white/[0.03] p-3 md:p-4 shadow-2xl">
        <div className="overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#050816]">
          <div aria-hidden="true" className="flex items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-3">
            <span className="h-3 w-3 rounded-full bg-red-400/80" />
            <span className="h-3 w-3 rounded-full bg-yellow-400/80" />
            <span className="h-3 w-3 rounded-full bg-green-400/80" />
            <span className="ml-4 h-3 w-40 rounded-full bg-white/10" />
          </div>
          <ShowcaseVideo mobile={false} />
        </div>
      </div>
    )}
    <p className="mt-4 text-center text-xs text-slate-400">Illustrated showcase · sample data</p>
  </>;
}
