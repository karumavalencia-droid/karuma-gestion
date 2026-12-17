"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function Grill() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (motion.matches) video.pause();
      else void video.play().catch(() => setPlaying(false));
    };
    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, []);

  return <>
    <video ref={ref} muted loop playsInline preload="metadata" aria-hidden="true"
      src="/videos/home-hero.mp4" poster="/images/karuma/restosuite/046-crazy-salmon.jpg"
      onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} />
    <button type="button" aria-label={playing ? "Pausar vídeo" : "Reproducir vídeo"}
      onClick={() => {
        const video = ref.current!;
        if (video.paused) void video.play().catch(() => setPlaying(false));
        else video.pause();
      }}>
      {playing ? <Pause size={17}/> : <Play size={17}/>}
    </button>
  </>;
}
