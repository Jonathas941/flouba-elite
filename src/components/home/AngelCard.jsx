import React from "react";
import { Flower2, Gem, Infinity as InfinityIcon, Scale, Shield } from "lucide-react";

const VIRTUES = [
  { label: "Spiritual Balance", Icon: Flower2 },
  { label: "Protection", Icon: Shield },
  { label: "Justice", Icon: Scale },
  { label: "Wisdom", Icon: Gem },
  { label: "Abundance", Icon: InfinityIcon },
];

export default function AngelCard({ image }) {
  return (
    <section className="relative overflow-hidden rounded-2xl grid md:grid-cols-2 items-center"
      style={{ border: "1.5px solid rgba(245,197,66,0.45)", background: "linear-gradient(180deg,#120406,#070304)" }}>
      <img src={image} alt="Yelahiah, Angel No. 44, with sword and shield" loading="lazy"
        className="w-full h-[240px] md:h-[340px] object-cover object-top" />
      <div className="px-5 py-5 text-center">
        <h2 className="gold-text font-heading font-black text-3xl leading-tight">YELAHIAH</h2>
        <p className="font-heading text-[#F5C542] text-base">ANGEL No. 44</p>
        <p className="text-[#F5C542] font-semibold text-sm mt-1">Courage • Justice • Protection</p>
        <p className="italic text-white/85 text-sm mt-3 leading-relaxed">“With divine guidance, we trade, we grow, and we win.”</p>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 mt-4">
          {VIRTUES.map(({ label, Icon }) => (
            <li key={label} className="flex items-center gap-1.5 text-[13px] text-white/90">
              <Icon className="w-4 h-4 text-[#F5C542]" /> {label}
            </li>
          ))}
        </ul>
        <p className="font-script gold-text text-2xl leading-tight mt-4">Powered by Faith, Driven by Vision</p>
      </div>
    </section>
  );
}
