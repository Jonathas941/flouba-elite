import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const getHashId = (hash) => {
  const rawId = hash.slice(1);

  try {
    return decodeURIComponent(rawId);
  } catch {
    return rawId;
  }
};

export default function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  // Safety net: a dialog/select/drawer that unmounts while open (e.g. when the
  // page changes) can leave the body scroll-locked. Clear stale locks on every
  // route change when no dialog is actually open.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const openDialog = document.querySelector('[role="dialog"][data-state="open"], [data-vaul-drawer][data-state="open"]');
      if (openDialog) return;
      const b = document.body;
      b.style.removeProperty("overflow");
      b.style.removeProperty("pointer-events");
      b.style.removeProperty("padding-right");
      b.removeAttribute("data-scroll-locked");
      document.documentElement.style.removeProperty("overflow");
    }, 350);
    return () => window.clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    if (navigationType === "POP") return;

    if (hash) {
      const id = getHashId(hash);
      const timer = window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      }, 50);
      return () => window.clearTimeout(timer);
    }

    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash, navigationType]);

  return null;
}
