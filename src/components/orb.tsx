"use client";

import { useRef, useEffect } from "react";

interface OrbProps {
  state: "idle" | "listening" | "processing" | "speaking";
}

const PARTICLE_COUNT = 180;
const BASE_RADIUS = 120;

interface Particle {
  angle: number;
  radiusOffset: number;
  speed: number;
  size: number;
  phase: number;
}

function createParticles(): Particle[] {
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    angle: (i / PARTICLE_COUNT) * Math.PI * 2,
    radiusOffset: (Math.random() - 0.5) * 20,
    speed: 0.2 + Math.random() * 0.4,
    size: 1 + Math.random() * 2,
    phase: Math.random() * Math.PI * 2,
  }));
}

export function Orb({ state }: OrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>(createParticles());
  const timeRef = useRef(0);
  const frameRef = useRef(0);
  const stateRef = useRef(state);

  // Keep state ref in sync without causing effect re-runs
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = window.devicePixelRatio || 1;
    let w = 0;
    let h = 0;

    const resize = () => {
      dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      w = rect.width;
      h = rect.height;
    };

    resize();
    window.addEventListener("resize", resize);

    let running = true;

    const animate = () => {
      if (!running) return;
      timeRef.current += 0.016;

      const t = timeRef.current;
      const particles = particlesRef.current;
      const currentState = stateRef.current;
      const cx = w / 2;
      const cy = h / 2;

      // Reset transform each frame to avoid scale accumulation
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // State-driven parameters
      let baseSpeed = 0.6;
      let distortion = 0.8;
      let glowIntensity = 0.25;
      let colorR = 0;
      let colorG = 200;
      let colorB = 190;
      let pulseAmp = 2;

      switch (currentState) {
        case "listening":
          baseSpeed = 1.8;
          distortion = 2.5;
          glowIntensity = 0.6;
          colorR = 60;
          colorG = 180;
          colorB = 255;
          pulseAmp = 8;
          break;
        case "processing":
          baseSpeed = 3;
          distortion = 1.5;
          glowIntensity = 0.5;
          colorR = 160;
          colorG = 120;
          colorB = 255;
          pulseAmp = 4;
          break;
        case "speaking":
          baseSpeed = 2.2;
          distortion = 3.5;
          glowIntensity = 0.7;
          colorR = 0;
          colorG = 245;
          colorB = 200;
          pulseAmp = 12;
          break;
      }

      // Glow layers
      for (let layer = 3; layer >= 1; layer--) {
        const r = BASE_RADIUS + layer * 30;
        const alpha = glowIntensity * (0.03 / layer);
        const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        gradient.addColorStop(
          0,
          `rgba(${colorR}, ${colorG}, ${colorB}, ${alpha * 2})`
        );
        gradient.addColorStop(1, `rgba(${colorR}, ${colorG}, ${colorB}, 0)`);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
      }

      // Draw particles
      for (const p of particles) {
        const noiseAngle =
          Math.sin(t * p.speed * baseSpeed + p.phase) * distortion;
        const pulse = Math.sin(t * 2 + p.angle * 3) * pulseAmp;
        const r = BASE_RADIUS + p.radiusOffset + noiseAngle * 8 + pulse;
        const angle = p.angle + t * 0.15 * baseSpeed;

        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;

        const alpha = 0.4 + Math.sin(t * p.speed + p.phase) * 0.3;
        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${colorR}, ${colorG}, ${colorB}, ${alpha})`;
        ctx.fill();
      }

      // Inner glow core
      const coreGradient = ctx.createRadialGradient(
        cx,
        cy,
        0,
        cx,
        cy,
        BASE_RADIUS * 0.6
      );
      coreGradient.addColorStop(
        0,
        `rgba(${colorR}, ${colorG}, ${colorB}, ${glowIntensity * 0.15})`
      );
      coreGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.beginPath();
      ctx.arc(cx, cy, BASE_RADIUS * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = coreGradient;
      ctx.fill();

      frameRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      running = false;
      cancelAnimationFrame(frameRef.current);
      window.removeEventListener("resize", resize);
    };
  }, []); // Only run once — reads state from ref

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full"
      style={{ display: "block" }}
    />
  );
}
