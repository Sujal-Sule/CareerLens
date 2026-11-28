import { useEffect, useRef } from "react";
import gsap from "gsap";

export default function LensCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    document.body.classList.add("landing-cursor");

    // We animate the parent container so we don't conflict with CSS transforms on the children
    const xMove = gsap.quickTo(cursorRef.current, "x", { duration: 0.4, ease: "power3.out" });
    const yMove = gsap.quickTo(cursorRef.current, "y", { duration: 0.4, ease: "power3.out" });

    const moveCursor = (e: MouseEvent) => {
      xMove(e.clientX);
      yMove(e.clientY);
    };

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // We look up the tree to see if we hovered over something interactive
      if (target.closest("a, button, summary, [data-magnetic]")) {
        cursorRef.current?.classList.add("is-active");
      }
      
      // Adapt contrast for light sections
      if (target.closest(".light-section, .bg-paper, .bg-surface")) {
        cursorRef.current?.classList.add("on-light");
      } else {
        cursorRef.current?.classList.remove("on-light");
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("a, button, summary, [data-magnetic]")) {
        cursorRef.current?.classList.remove("is-active");
      }
    };

    window.addEventListener("mousemove", moveCursor);
    window.addEventListener("mouseover", handleMouseOver);
    window.addEventListener("mouseout", handleMouseOut);

    // Fade in cursor on load
    gsap.set(cursorRef.current, { autoAlpha: 1 });

    return () => {
      document.body.classList.remove("landing-cursor");
      window.removeEventListener("mousemove", moveCursor);
      window.removeEventListener("mouseover", handleMouseOver);
      window.removeEventListener("mouseout", handleMouseOut);
    };
  }, []);

  return (
    <div className="magnifier-cursor" ref={cursorRef}>
      <div className="magnifier-glass">
        <div className="magnifier-crosshair ch-x" />
        <div className="magnifier-crosshair ch-y" />
      </div>
      <div className="magnifier-handle" />
    </div>
  );
}
