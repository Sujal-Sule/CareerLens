import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

gsap.registerPlugin(ScrollTrigger);

// @ts-expect-error -- temporary debug handle
window.__gsap = gsap;
// @ts-expect-error -- temporary debug handle
window.__ST = ScrollTrigger;

/**
 * Every scroll animation on this page runs both ways.
 *
 * Two configurations, chosen per element and never blanket-applied:
 *
 *   arrive / cascade / curtain — a discrete arrival. Plays in on the way down,
 *   plays back out when the reader scrolls above it, replays on every re-entry.
 *   Used wherever the content has to stay legible while the reader is stopped:
 *   headings, body copy, list rows, panels.
 *
 *   scrubbed — the animation genuinely is a function of scroll position, so the
 *   playhead is welded to it. Used for parallax, progress, counters, draw-ons,
 *   the pinned chapter, and the footer reveal.
 *
 * `once: true` appears nowhere in this file. It kills its trigger after a
 * single fire, which is what previously made the page need a reload before any
 * animation would run a second time.
 */
const EASE = "expo.out";

/** onEnter, onLeave, onEnterBack, onLeaveBack. */
const BOTH_WAYS = "play none none reverse";

export function useLandingMotion(
  root: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  ready: boolean,
  locked = false,
) {
  const lenisRef = useRef<Lenis | null>(null);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element || !ready) return;
    const media = gsap.matchMedia();
    const lenis = enabled
      ? new Lenis({
        lerp: 0.085,
        wheelMultiplier: 1,
        smoothWheel: true,
        syncTouch: false,
        anchors: { offset: -88 },
      })
      : null;
    lenisRef.current = lenis;
    const tick = (time: number) => lenis?.raf(time * 1000);
    lenis?.on("scroll", ScrollTrigger.update);
    if (lenis) gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    let velocityTick: ((time: number) => void) | null = null;

    const context = gsap.context(() => {
      gsap.to(".scroll-progress", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: element,
          start: "top top",
          end: "bottom bottom",
          scrub: true,
        },
      });

      if (!enabled) return;

      /* ------------------------------------------------- primitives --- */

      /** A discrete arrival. In on the way down, out on the way back up. */
      const arrive = (
        targets: gsap.TweenTarget,
        trigger: gsap.DOMTarget,
        vars: gsap.TweenVars = {},
        start = "top 88%",
      ) =>
        gsap.from(targets, {
          y: 44,
          opacity: 0,
          duration: 1.1,
          ease: EASE,
          ...vars,
          scrollTrigger: { trigger, start, toggleActions: BOTH_WAYS },
        });

      /**
       * A list filling in top to bottom. Scrolling back up empties it again in
       * the same order, which is what makes the page feel scrubbed rather than
       * merely animated.
       */
      const cascade = (
        selector: string,
        triggerSelector: string,
        vars: gsap.TweenVars = {},
        start = "top 86%",
      ) => {
        const rows = gsap.utils.toArray<HTMLElement>(selector);
        const trigger = element.querySelector(triggerSelector);
        if (!rows.length || !trigger) return;
        return arrive(
          rows,
          trigger,
          { y: 34, duration: 1, stagger: 0.07, ...vars },
          start,
        );
      };

      /** A curtain lifts off the bottom edge; the panel settles out of scale. */
      const curtain = (
        targets: gsap.TweenTarget,
        trigger: Element,
        stagger = 0,
      ) =>
        gsap.fromTo(
          targets,
          { clipPath: "inset(0% 0% 100% 0%)", scale: 1.03, opacity: 0 },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            scale: 1,
            opacity: 1,
            duration: 1.35,
            stagger,
            ease: EASE,
            scrollTrigger: {
              trigger,
              start: "top 86%",
              toggleActions: BOTH_WAYS,
            },
          },
        );

      /** Scroll position drives the number, so it counts back down on reverse. */
      const odometer = (node: HTMLElement) => {
        const target = Number(node.dataset.count ?? 0);
        const pad = Number(node.dataset.pad ?? 0);
        const proxy = { value: 0 };
        const write = () =>
        (node.textContent = String(Math.round(proxy.value)).padStart(
          pad,
          "0",
        ));
        write();
        gsap.to(proxy, {
          value: target,
          ease: "none",
          onUpdate: write,
          scrollTrigger: {
            trigger: node,
            start: "top 94%",
            end: "top 56%",
            scrub: 0.7,
            invalidateOnRefresh: true,
          },
        });
      };

      /* ------------------------------------------ hero (on load) --- */

      // The opening composition is a load animation, not a scroll one: type
      // rises into place, then the instrument resolves behind it.
      gsap
        .timeline({ defaults: { ease: EASE } })
        .from(
          ".hero-title .line-inner",
          { yPercent: 115, duration: 1.5, stagger: 0.09 },
          0.1,
        )
        .from(
          ".hero-eyebrow, .hero-description, .hero-actions, .hero-note",
          { y: 28, opacity: 0, duration: 1.1, stagger: 0.09 },
          0.45,
        )
        .from(
          ".lens-controls > *",
          { y: 22, opacity: 0, duration: 1, stagger: 0.08 },
          0.72,
        )

        .from(
          ".hero-bottom > *",
          { opacity: 0, y: 18, duration: 0.9, stagger: 0.1 },
          0.9,
        );

      /* ---------------------------------------------- page-wide --- */

      // Headlines are masked line by line, and un-mask on the way back up.
      gsap.utils
        .toArray<HTMLElement>(".split-heading")
        .filter((heading) => !heading.closest(".taxonomy"))
        .forEach((heading) => {
          gsap.from(heading.querySelectorAll(".line-inner"), {
            yPercent: 118,
            duration: 1.25,
            stagger: 0.08,
            ease: EASE,
            scrollTrigger: {
              trigger: heading,
              start: "top 88%",
              toggleActions: BOTH_WAYS,
            },
          });
        });

      // A section label's hairline is a progress reading, so scroll draws it.
      gsap.utils.toArray<HTMLElement>(".section-label").forEach((label) => {
        gsap.fromTo(
          label,
          { "--label": 0 },
          {
            "--label": 1,
            ease: "none",
            scrollTrigger: {
              trigger: label,
              start: "top 96%",
              end: "top 72%",
              scrub: 0.8,
            },
          },
        );
      });

      gsap.utils
        .toArray<HTMLElement>("[data-reveal]")
        .forEach((item) => arrive(item, item, {}, "top 90%"));

      gsap.utils
        .toArray<HTMLElement>("[data-stagger]")
        .forEach((group) =>
          arrive(
            group.children,
            group,
            { y: 52, duration: 1.15, stagger: 0.09 },
            "top 88%",
          ),
        );

      gsap.utils
        .toArray<HTMLElement>("[data-curtain]")
        .forEach((panel) => curtain(panel, panel));

      gsap.utils
        .toArray<HTMLElement>("[data-curtain-group]")
        .forEach((group) => curtain(group.children, group, 0.16));

      gsap.utils.toArray<HTMLElement>("[data-count]").forEach(odometer);

      /* --------------------------------- 01 — where resumes run out --- */

      // The statement is read word by word, which genuinely is scroll-linked.
      gsap.fromTo(
        ".statement-word",
        { opacity: 0.16 },
        {
          opacity: 1,
          stagger: 0.15,
          ease: "none",
          scrollTrigger: {
            trigger: ".idea-statement",
            start: "top 85%",
            end: "bottom 45%",
            scrub: 0.6,
            invalidateOnRefresh: true,
          },
        },
      );

      /* ------------------------------------ 03 — the evidence graph --- */

      cascade(".evidence-head > span", ".evidence-shell", { y: 18 });
      cascade(".graph-skill-filters button", ".graph-toolbar", {
        y: 0,
        scale: 0.86,
        stagger: 0.05,
      });
      cascade(".evidence-row-item", ".evidence-rows-list", { y: 26 });

      /* ------------------------------------------- 04 — the score --- */

      // The posting and the requirements pulled out of it assemble together.
      gsap
        .timeline({
          defaults: { ease: EASE },
          scrollTrigger: {
            trigger: ".requirements-layout",
            start: "top 84%",
            toggleActions: BOTH_WAYS,
          },
        })
        .from(
          ".job-quote",
          {
            y: 72,
            rotateX: 16,
            opacity: 0,
            transformOrigin: "50% 0%",
            duration: 1.4,
          },
          0,
        )
        .from(
          ".requirements .filter-group",
          { y: 26, opacity: 0, duration: 0.9 },
          0.18,
        )
        .from(
          ".requirements .requirement-row",
          { y: 52, opacity: 0, stagger: 0.08, duration: 1.1 },
          0.26,
        );

      // The panel tips up into place, then reports its own arithmetic.
      const scorePanel = element.querySelector(".score-panel");
      if (scorePanel) {
        gsap
          .timeline({
            defaults: { ease: EASE },
            scrollTrigger: {
              trigger: scorePanel,
              start: "top 86%",
              toggleActions: BOTH_WAYS,
            },
          })
          .from(scorePanel, {
            y: 64,
            rotateX: 10,
            opacity: 0,
            transformOrigin: "50% 0%",
            duration: 1.4,
          })
          .from(
            ".score-topline > span",
            { y: 16, opacity: 0, stagger: 0.08, duration: 0.8 },
            0.2,
          )
          .from(
            ".score-display, .score-factor",
            { y: 28, opacity: 0, stagger: 0.09, duration: 0.95 },
            0.3,
          )
          .from(
            ".score-insight, .score-formula",
            { y: 20, opacity: 0, stagger: 0.1, duration: 0.9 },
            0.6,
          );
      }

      // The weighted bars are a quantity, so scroll fills and empties them.
      gsap.from(".score-bar-fill", {
        scaleX: 0,
        transformOrigin: "left",
        ease: "none",
        stagger: 0.12,
        scrollTrigger: {
          trigger: ".score-bars",
          start: "top 88%",
          end: "top 54%",
          scrub: 0.8,
          invalidateOnRefresh: true,
        },
      });

      /* -------------------------------- 05 — what to build next --- */

      cascade(".inbox-toolbar > *", ".inbox-shell", { y: 24 });
      cascade(".inbox-table-head > span", ".inbox-table-head", {
        y: 14,
        stagger: 0.05,
      });
      cascade(".job-row", ".inbox-results", { y: 40, stagger: 0.085 });
      cascade(".inbox-bottom", ".inbox-bottom", { y: 16 });

      // Each saved role's alignment bar draws to width as the list passes.
      if (element.querySelector(".tiny-score-track i")) {
        gsap.from(".tiny-score-track i", {
          scaleX: 0,
          transformOrigin: "left",
          ease: "none",
          stagger: 0.1,
          scrollTrigger: {
            trigger: ".inbox-results",
            start: "top 84%",
            end: "center 60%",
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        });
      }

      /* --------------------------------------- 07 — the questions --- */

      cascade(".faq-list > details", ".faq-list", { y: 30, stagger: 0.08 });

      /* ------------------------------------- closing and footer --- */

      cascade(".closing-bottom > *", ".closing-bottom", { y: 22 });

      // The last target grows as you close the distance to it.
      gsap.from(".closing-button", {
        scale: 0.72,
        ease: "none",
        scrollTrigger: {
          trigger: ".closing",
          start: "top bottom",
          end: "center center",
          scrub: 0.8,
        },
      });

      // The page slides up off the footer, which is parked underneath it. Both
      // tweens are driven from the closing section, because a sticky element
      // cannot be measured reliably as a ScrollTrigger trigger.
      const footer = element.querySelector<HTMLElement>(".site-footer");
      const wordmark = element.querySelector<HTMLElement>(".footer-wordmark");
      if (footer && wordmark) {
        const reveal = {
          trigger: ".closing",
          start: "bottom bottom",
          end: () => `+=${footer.offsetHeight}`,
          scrub: true,
          invalidateOnRefresh: true,
        } as const;
        gsap.fromTo(
          wordmark,
          { "--scan": "8px" },
          { "--scan": "1.6px", ease: "none", scrollTrigger: reveal },
        );
        gsap.from(wordmark, {
          yPercent: 20,
          ease: "none",
          scrollTrigger: { ...reveal },
        });
        cascade(".footer-top, .footer-grid > div, .footer-bottom", ".closing", {
          y: 40,
          stagger: 0.07,
        });
      }

      /* ----------------------------------------------- marquee --- */

      const marquee = gsap.to(".ticker-track", {
        xPercent: -50,
        duration: 34,
        repeat: -1,
        ease: "none",
        scrollTrigger: {
          trigger: ".ticker",
          start: "top bottom",
          end: "bottom top",
          toggleActions: "play pause resume pause",
        },
      });
      if (lenis) {
        let scale = 1;
        let skew = 0;
        // Tall list panels lean a little into the direction of travel, which is
        // what makes fast scrolling feel like it has weight behind it.
        const skewSetters = gsap.utils
          .toArray<HTMLElement>("[data-skew]")
          .map((node) => gsap.quickSetter(node, "skewY", "deg"));
        velocityTick = () => {
          const velocity = lenis.velocity ?? 0;
          const target = 1 + Math.min(Math.abs(velocity) * 0.055, 3.2);
          scale += (target - scale) * 0.12;
          marquee.timeScale(scale);
          if (!skewSetters.length) return;
          const lean = gsap.utils.clamp(-1.6, 1.6, velocity * 0.022);
          skew += (lean - skew) * 0.1;
          if (Math.abs(skew) < 0.002) skew = 0;
          skewSetters.forEach((set) => set(skew));
        };
        gsap.ticker.add(velocityTick);
      }

      /* ------------------------------------------------ desktop --- */

      media.add("(min-width: 1000px)", () => {
        // One scroll step per screen of the normalization chapter. The cover
        // arrives over the held sources chapter, then each record follows it.
        const step = () => window.innerHeight * 0.42;
        const panels = gsap.utils.toArray<HTMLElement>(".stack-panel");
        if (panels.length > 1) {
          const [intro, ...cards] = panels;
          const timeline = gsap.timeline({
            scrollTrigger: {
              trigger: ".taxonomy",
              start: "top top",
              end: () => `+=${step() * panels.length}`,
              pin: true,
              scrub: 0.3,
              snap: {
                snapTo: 1 / panels.length,
                duration: { min: 0.25, max: 0.45 },
                delay: 0.05,
                ease: "power2.out",
              },
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });
          timeline
            .fromTo(
              intro,
              { xPercent: 100 },
              { xPercent: 0, ease: "none", duration: 1 },
              0,
            )
            .to(".handoff .ingestion", { autoAlpha: 0, duration: 0.1 }, 0.9)
            .from(
              ".stack-intro .section-label, .stack-intro .stack-lede, .stack-intro .stack-foot",
              { y: 40, opacity: 0, stagger: 0.05, duration: 0.34, ease: "none" },
              0.45,
            )
            .from(
              ".stack-intro .line-inner",
              { yPercent: 118, stagger: 0.05, duration: 0.34, ease: "none" },
              0.5,
            );
          cards.forEach((card, index) => {
            timeline.fromTo(
              card,
              { xPercent: 100 },
              { xPercent: 0, ease: "none", duration: 1 },
              index + 1,
            );
          });
        }

         gsap.to(".hero-copy", {
          y: -70,
          opacity: 0.2,
          ease: "none",
          scrollTrigger: {
            trigger: ".hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.8,
          },
        });

        gsap.from(".source-panel", {
          y: 70,
          rotateX: 9,
          ease: "none",
          scrollTrigger: {
            trigger: ".ingestion",
            start: "top bottom",
            end: "center center",
            scrub: 1,
          },
        });

        // Cinematic Scroll Reveal: Pin .evidence so #score scrolls over it
        ScrollTrigger.create({
          trigger: ".evidence",
          start: "bottom bottom",
          endTrigger: "#score",
          end: "bottom bottom",
          pin: true,
          pinSpacing: false,
        });

        // Slice Reveal / Horizontal Split-Screen Transition
        gsap.fromTo(
          "#score",
          { clipPath: "inset(0% 50% 0% 50%)" },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            ease: "none",
            scrollTrigger: {
              trigger: "#score",
              start: "top bottom",
              end: "top top",
              scrub: true,
            },
          }
        );

        // SECTION 05: PIN-AND-REVEAL PANEL SPLIT
        // Phase 1: Entrance (Not scrubbed, happens on scroll into view)
        // Phase 1: Entrance (Scrubbed tightly into view so it immediately reacts to scroll direction)
        gsap.fromTo(".gaps-left > *", 
          { opacity: 0, y: 30 },
          { opacity: 1, y: 0, stagger: 0.2, ease: "none", 
            scrollTrigger: { 
              trigger: ".gaps-container", 
              start: "top 80%",
              end: "top 20%",
              scrub: 1
            }
          }
        );
        gsap.fromTo(".roadmap-item", 
          { opacity: 0, x: 50 },
          { opacity: 1, x: 0, stagger: 0.2, ease: "none",
            scrollTrigger: { 
              trigger: ".gaps-container", 
              start: "top 80%",
              end: "top 20%",
              scrub: 1
            }
          }
        );

        // Phase 2 & 3: Scrubbed Split Reveal
        gsap.set(".gaps-screen-2", { opacity: 0, scale: 0.95 });
        gsap.set(".job-row", { y: 50, opacity: 0 });

        const gapsTl = gsap.timeline({
          scrollTrigger: {
            trigger: ".gaps-container",
            start: "top top",
            end: "+=160%",
            scrub: 0.5,
            pin: true,
          },
        });

        // Phase 2: Multi-Axis Split Reveal
        gapsTl
          .to(".gaps-left", { scale: 0.85, y: -80, opacity: 0, duration: 1 })
          .to(".gaps-right", { y: -100, opacity: 0, duration: 1 }, "<")
          .to(".gaps-screen-2", { opacity: 1, scale: 1, duration: 1 }, "-=0.4");

        // Phase 3: Staggered Data Row Unpacking
        gapsTl.to(".job-row", { y: 0, opacity: 1, stagger: 0.06, duration: 1.2, ease: "power2.out" }, "-=0.3");

        // 1. Pin #stack at the bottom so the user can see the entire previous section before the animation starts
        ScrollTrigger.create({
          trigger: "#stack",
          start: "bottom bottom",
          end: "+=400%", 
          pin: true,
          pinSpacing: true,
        });

        // Instantly hide the text and reset slices so they can grow from 0
        gsap.set(".trust-copy, .trust-list > article", { opacity: 0, y: 60 });
        gsap.set(".horizontal-slices .slice", { scaleY: 0 });

        // 3. Timeline for slice reveal and text appearance
        const trustTl = gsap.timeline({
          scrollTrigger: {
            trigger: "#stack",
            start: "bottom bottom", // Must match the pin start
            end: "+=400%", 
            scrub: true,
          }
        });

        // Add a massive delay (approx 2 full scrolls) before the slicing begins
        trustTl.to({}, { duration: 2 });

        // 3a. Slices GROW from bottom to top (revealing the white background)
        trustTl.to(".horizontal-slices .slice", {
          scaleY: 1, // Grow to 1
          ease: "none",
          stagger: { amount: 0.8, from: "end" },
          duration: 1.5
        });

        // 3b. Text reveals ONLY AFTER the white background is almost fully formed
        trustTl.to(".trust-copy", {
          opacity: 1,
          y: 0,
          duration: 0.8,
          ease: "none"
        }, 3.4);

        trustTl.to(".trust-list > article", {
          opacity: 1,
          y: 0,
          stagger: 0.2,
          duration: 0.8,
          ease: "none"
        }, 3.7);

        // Two-column chapters drift against each other, so the eye is handed
        // from the document to the thing extracted from it.
        const differential = (selector: string, trigger: string) => {
          if (!element.querySelector(selector)) return;
          gsap.fromTo(
            selector,
            { y: 48 },
            {
              y: -48,
              ease: "none",
              scrollTrigger: {
                trigger,
                start: "top bottom",
                end: "bottom top",
                scrub: 1.1,
                invalidateOnRefresh: true,
              },
            },
          );
        };
        differential(".extracted-requirements", ".requirements-layout");
        differential(".trust-promises", ".trust-section");
        differential(".faq-list", ".faq-layout");


      });

      // Large targets lean toward the pointer. Pointer-fine devices only.
      media.add("(hover: hover) and (pointer: fine)", () => {
        const cleanups = gsap.utils
          .toArray<HTMLElement>("[data-magnetic]")
          .map((node) => {
            const xTo = gsap.quickTo(node, "x", {
              duration: 0.7,
              ease: "power3.out",
            });
            const yTo = gsap.quickTo(node, "y", {
              duration: 0.7,
              ease: "power3.out",
            });
            const move = (event: PointerEvent) => {
              const box = node.getBoundingClientRect();
              xTo((event.clientX - (box.left + box.width / 2)) * 0.3);
              yTo((event.clientY - (box.top + box.height / 2)) * 0.3);
            };
            const reset = () => {
              xTo(0);
              yTo(0);
            };
            node.addEventListener("pointermove", move);
            node.addEventListener("pointerleave", reset);
            return () => {
              node.removeEventListener("pointermove", move);
              node.removeEventListener("pointerleave", reset);
            };
          });
        return () => cleanups.forEach((off) => off());
      });
    }, element);

    let disposed = false;
    void document.fonts.ready.then(() => {
      if (!disposed) ScrollTrigger.refresh();
    });
    const refresh = () => ScrollTrigger.refresh();
    element.addEventListener("toggle", refresh, true);
    // Filters and disclosures change the distance to every later chapter.
    let previousHeight = element.offsetHeight;
    let resizeFrame = 0;
    const resizeObserver = new ResizeObserver(() => {
      const height = element.offsetHeight;
      if (height === previousHeight) return;
      previousHeight = height;
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(refresh);
    });
    resizeObserver.observe(element);
    return () => {
      disposed = true;
      resizeObserver.disconnect();
      cancelAnimationFrame(resizeFrame);
      element.removeEventListener("toggle", refresh, true);
      if (velocityTick) gsap.ticker.remove(velocityTick);
      gsap.ticker.remove(tick);
      lenis?.off("scroll", ScrollTrigger.update);
      lenis?.destroy();
      lenisRef.current = null;
      media.revert();
      context.revert();
    };
  }, [root, enabled, ready]);

  // The chapter index covers the page, so the page underneath holds still.
  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (locked) lenis.stop();
    else lenis.start();
  }, [locked]);
}
