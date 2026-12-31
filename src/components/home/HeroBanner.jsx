import React from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";

export default function HeroBanner({ image, unreadCount }) {
  return (
    <header className="relative overflow-hidden rounded-2xl h-[124px] sm:h-[150px] lg:h-[180px]"
      style={{ border: "1.5px solid rgba(245,197,66,0.45)", boxShadow: "0 0 30px rgba(245,197,66,0.15)", background: "linear-gradient(180deg,#1a0508,#070304)" }}>
      <img src={image} alt="" className="absolute right-0 top-0 h-full w-[62%] sm:w-1/2 object-cover"
        style={{ objectPosition: "50% 14%", WebkitMaskImage: "linear-gradient(90deg,transparent 0%,#000 45%)", maskImage: "linear-gradient(90deg,transparent 0%,#000 45%)" }} />
      <div className="relative z-10 h-full flex flex-col justify-center px-4 sm:px-6">
        <h1 className="font-heading leading-none">
          <span className="gold-text block font-black text-[28px] sm:text-4xl lg:text-5xl">FLOUBA</span>
          <span className="block text-[#F5C542] tracking-[0.45em] text-sm sm:text-base lg:text-lg mt-1.5">ELITE</span>
        </h1>
        <p className="text-[11px] sm:text-xs text-white/90 font-semibold mt-2.5">Yelahiah • Angel No. 44</p>
      </div>
      <Link to="/notifications"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className="absolute z-10 top-2.5 right-2.5 w-11 h-11 rounded-full flex items-center justify-center"
        style={{ border: "1px solid rgba(245,197,66,0.6)", background: "rgba(10,3,4,0.78)" }}>
        <Bell className="w-5 h-5 text-[#F5C542]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#B3121F] text-white text-[11px] font-bold flex items-center justify-center" aria-hidden>
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Link>
    </header>
  );
}
