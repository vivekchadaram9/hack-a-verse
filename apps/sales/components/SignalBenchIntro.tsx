"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";

export default function SignalBenchIntro({ onComplete }: { onComplete?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const completionNotified = useRef(false);
  const [visible, setVisible] = useState(true);

  const notifyComplete = () => {
    if (completionNotified.current) return;
    completionNotified.current = true;
    onComplete?.();
  };

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const finish = () => {
      document.body.style.overflow = previousOverflow;
      setVisible(false);
      notifyComplete();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        timeline.current?.kill();
        gsap.to(element, { opacity: 0, duration: 0.25, onComplete: finish });
      }
    };
    window.addEventListener("keydown", onKeyDown);

    const context = gsap.context(() => {
      if (reduceMotion) {
        gsap.set(".sb-intro-lockup", { opacity: 1 });
        gsap.to(element, { opacity: 0, delay: 0.45, duration: 0.25, onComplete: finish });
        return;
      }

      timeline.current = gsap.timeline({ defaults: { ease: "power3.out" }, onComplete: finish })
        .fromTo(".sb-intro-ambient", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.9 })
        .fromTo(".sb-intro-ring", { opacity: 0, scale: 0.45, rotation: -25 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.9, stagger: 0.1, ease: "expo.out" }, 0.08)
        .fromTo(".sb-intro-signal", { scaleX: 0, opacity: 0 }, { scaleX: 1, opacity: 1, duration: 0.65, stagger: 0.08, ease: "power2.inOut" }, 0.28)
        .fromTo(".sb-intro-origin", { opacity: 0, scale: 0.15 }, { opacity: 1, scale: 1, duration: 0.5, ease: "expo.out" }, 0.42)
        .fromTo(".sb-intro-logo-image", { opacity: 0, y: 18, scale: 0.9, filter: "blur(14px)" }, { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", duration: 0.8, ease: "expo.out" }, 0.68)
        .fromTo(".sb-intro-tagline", { opacity: 0, y: 12, letterSpacing: "0.28em" }, { opacity: 1, y: 0, letterSpacing: "0.16em", duration: 0.55 }, 1.12)
        .fromTo(".sb-intro-progress i", { scaleX: 0 }, { scaleX: 1, duration: 0.75, ease: "power2.inOut" }, 1.25)
        .fromTo(".sb-intro-sweep", { xPercent: -160, opacity: 0 }, { xPercent: 170, opacity: 0.72, duration: 0.75, ease: "power2.inOut" }, 1.48)
        .to(".sb-intro-content,.sb-intro-grid,.sb-intro-ambient", { opacity: 0, scale: 1.025, duration: 0.32, ease: "power2.in" }, 2.28)
        .to(".sb-intro-curtain-left", { xPercent: -101, duration: 0.72, ease: "power4.inOut" }, 2.42)
        .to(".sb-intro-curtain-right", { xPercent: 101, duration: 0.72, ease: "power4.inOut" }, 2.42)
        .to(element, { opacity: 0, duration: 0.15 }, 3.08)
        .timeScale(0.46);
    }, element);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      timeline.current?.kill();
      context.revert();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const skip = () => {
    const element = root.current;
    if (!element) return;
    timeline.current?.kill();
    gsap.to(element, {
      opacity: 0,
      duration: 0.25,
      onComplete: () => {
        document.body.style.overflow = "";
        setVisible(false);
        notifyComplete();
      },
    });
  };

  if (!visible) return null;

  return (
    <div className="sb-intro" ref={root} role="dialog" aria-label="Welhire Test Labs brand introduction">
      <div className="sb-intro-curtain sb-intro-curtain-left" aria-hidden="true" />
      <div className="sb-intro-curtain sb-intro-curtain-right" aria-hidden="true" />
      <div className="sb-intro-grid" aria-hidden="true" />
      <div className="sb-intro-ambient" aria-hidden="true" />
      {/* <button className="sb-intro-skip" type="button" onClick={skip}>Skip intro <span>Esc</span></button> */}
      <div className="sb-intro-content">
        <div className="sb-intro-stage" aria-hidden="true">
          <span className="sb-intro-ring sb-intro-ring-one" />
          <span className="sb-intro-ring sb-intro-ring-two" />
          <span className="sb-intro-signal sb-intro-signal-left" />
          <span className="sb-intro-signal sb-intro-signal-right" />
        </div>
        <div className="sb-intro-lockup" aria-label="Welhire Test Labs">
          <span className="sb-intro-origin" aria-hidden="true" />
          <img className="sb-intro-logo-image" src="/brand/welhire-test-labs-logo.png" alt="" aria-hidden="true" />
          <span className="sb-intro-sweep" aria-hidden="true" />
        </div>
        <p className="sb-intro-tagline">Smarter hiring, made simple.</p>
        <span className="sb-intro-progress" aria-hidden="true"><i /></span>
      </div>
    </div>
  );
}
