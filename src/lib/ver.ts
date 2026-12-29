import { useEffect, useRef, useState } from "react";

export const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** true desde la primera vez que el elemento se ve lo suficiente. */
export function useVisto<T extends Element>(parte = 0.45) {
  const ref = useRef<T>(null);
  const [visto, setVisto] = useState(false);
  useEffect(() => {
    if (sinMovimiento()) return setVisto(true);
    const ver = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setVisto(true);
        ver.disconnect();
      },
      { threshold: parte },
    );
    ver.observe(ref.current!);
    return () => ver.disconnect();
  }, [parte]);
  return [ref, visto] as const;
}
