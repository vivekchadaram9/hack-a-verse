"use client";

import { useEffect, useRef, useState } from "react";

type WelhireMascotProps = {
  thinking?: boolean;
  message?: string;
  messageMode?: "pointing" | "wave";
};

export default function WelhireMascot({ thinking = false, message, messageMode = "pointing" }: WelhireMascotProps) {
  const [greeting, setGreeting] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const [manualGreeting, setManualGreeting] = useState(false);
  const greetingTimer = useRef<number | undefined>(undefined);
  const messageTimer = useRef<number | undefined>(undefined);
  const messageHideTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(greetingTimer.current);
    window.clearTimeout(messageTimer.current);
    window.clearTimeout(messageHideTimer.current);
  }, []);

  useEffect(() => {
    window.clearTimeout(messageTimer.current);
    window.clearTimeout(messageHideTimer.current);
    setShowMessage(false);
    setManualGreeting(false);
    if (!message) return;

    messageTimer.current = window.setTimeout(() => {
      setShowMessage(true);
      messageHideTimer.current = window.setTimeout(() => setShowMessage(false), 5000);
    }, 1000);

    return () => {
      window.clearTimeout(messageTimer.current);
      window.clearTimeout(messageHideTimer.current);
    };
  }, [message]);

  const sayHello = () => {
    window.clearTimeout(greetingTimer.current);
    window.clearTimeout(messageTimer.current);
    window.clearTimeout(messageHideTimer.current);
    setShowMessage(false);
    setManualGreeting(true);
    setGreeting(true);
    greetingTimer.current = window.setTimeout(() => setGreeting(false), 2200);
  };

  return (
    <div
      className={`welhire-mascot ${greeting ? "is-greeting" : thinking && !manualGreeting ? "is-thinking" : "is-idle"} ${showMessage || greeting ? "has-message" : ""} ${showMessage && messageMode === "wave" ? "is-auto-wave" : ""}`}
    >
      <div className="mascot-thoughts"><i /><i /><i /></div>
      <span className="mascot-hi-bubble" role="status">{greeting ? "Hi there!" : message}</span>
      <img className="mascot-pose mascot-idle-pose" src="/mascot/welhire-boy.png" alt="" draggable="false" />
      <img className="mascot-pose mascot-thinking-pose" src="/mascot/welhire-boy-thinking.png" alt="" draggable="false" />
      <img className="mascot-pose mascot-wave-pose" src="/mascot/welhire-boy-wave.png" alt="" draggable="false" />
      <img className="mascot-pose mascot-pointing-pose" src="/mascot/welhire-boy-pointing.png" alt="" draggable="false" />
      <button
        type="button"
        className="mascot-hit-target"
        onClick={sayHello}
        aria-label="Say hello to the Welhire assistant"
      />
    </div>
  );
}
