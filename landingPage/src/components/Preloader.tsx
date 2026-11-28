import { useEffect, useRef } from "react";
import gsap from "gsap";
import { BrandMark } from "./Brand";

/** A short, honest count-in while the type and the WebGL scene settle. */
export default function Preloader({ onDone }: { onDone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const wordsRef = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const counter = { value: 0 };
    // Wall-clock insurance: the count-in must never hold the page hostage.
    const safety = window.setTimeout(() => done.current(), 2600);
    const timeline = gsap.timeline({
      onComplete: () => {
        window.clearTimeout(safety);
        done.current();
      },
    });
    timeline
      .to(
        counter,
        {
          value: 100,
          duration: 1.05,
          ease: "power2.inOut",
          onUpdate: () => {
            if (countRef.current)
              countRef.current.textContent = String(
                Math.round(counter.value),
              ).padStart(3, "0");
          },
        },
        0,
      )
      .fromTo(
        barRef.current,
        { scaleX: 0 },
        { scaleX: 1, duration: 1.05, ease: "power2.inOut" },
        0,
      )
      .from(
        wordsRef.current ? Array.from(wordsRef.current.children) : [],
        { yPercent: 120, opacity: 0, duration: 0.6, stagger: 0.08, ease: "power3.out" },
        0,
      )
      .to(root, { opacity: 0, duration: 0.55, ease: "power2.inOut" }, "+=0.08");
    return () => {
      window.clearTimeout(safety);
      timeline.kill();
    };
  }, []);

  return (
    <div className="boot" ref={rootRef} role="presentation">
      <div className="boot-top">
        <BrandMark />
        <span>CAREERLENS</span>
      </div>
      <div className="boot-words" ref={wordsRef}>
        <span>YOUR WORK.</span>
        <span>YOUR PROOF.</span>
        <span className="serif">Your next move.</span>
      </div>
      <div className="boot-bar">
        <span ref={barRef} />
      </div>
      <div className="boot-count">
        <span ref={countRef}>000</span>
        <span>LOADING THE LENS</span>
      </div>
    </div>
  );
}
