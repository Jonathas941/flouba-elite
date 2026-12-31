import React from "react";
import { AlertTriangle } from "lucide-react";

export default function StatusBanners({ banners }) {
  if (!banners.length) return null;
  return (
    <div className="flex flex-col gap-2 mt-3" role="status">
      {banners.map((b) => {
        const red = b.tone === "red";
        return (
          <div key={b.key} className="rounded-xl flex items-start gap-2.5 px-3 py-2.5"
            style={{ background: red ? "rgba(179,18,31,0.28)" : "rgba(245,197,66,0.14)", border: `1px solid ${red ? "rgba(244,96,111,0.65)" : "rgba(245,197,66,0.5)"}` }}>
            <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${red ? "text-[#FF7A86]" : "text-[#F5C542]"}`} />
            <p className="text-[13px] leading-snug text-white/90"><strong className="font-bold text-white">{b.title}</strong> {b.text}</p>
          </div>
        );
      })}
    </div>
  );
}
