"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";

export default function HeroBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animationFrameId;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = canvas.parentElement?.offsetHeight || 720);

    const mouse = { x: -9999, y: -9999 };

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = canvas.parentElement?.offsetHeight || 720;
    };

    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("mousemove", handleMouseMove);

    const particleCount = Math.min(48, Math.floor((width * height) / 22000));
    const particles = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      radius: Math.random() * 2 + 1.2,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height) p.vy *= -1;

        // Draw particle
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(12, 166, 86, 0.35)";
        ctx.fill();

        // Connect nearby particles
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 140) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(12, 166, 86, ${0.14 * (1 - dist / 140)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Connect to mouse cursor
        const mdx = p.x - mouse.x;
        const mdy = p.y - mouse.y;
        const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
        if (mDist < 170) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = `rgba(12, 166, 86, ${0.28 * (1 - mDist / 170)})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }

      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-0"
    >
      {/* Subtle Architectural Grid */}
      <div
        className="absolute inset-0 opacity-[0.4]"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(24, 24, 27, 0.045) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(24, 24, 27, 0.045) 1px, transparent 1px)
          `,
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(ellipse 85% 70% at 50% 40%, #000 45%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 85% 70% at 50% 40%, #000 45%, transparent 100%)",
        }}
      />

      {/* Interactive 60fps Neural / Constellation Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Traveling Light Beams */}
      <motion.div
        initial={{ x: "-20%", opacity: 0 }}
        animate={{
          x: ["-20%", "120%"],
          opacity: [0, 0.85, 0.85, 0],
        }}
        transition={{
          duration: 6,
          repeat: Infinity,
          repeatDelay: 2,
          ease: "linear",
        }}
        className="absolute top-[192px] left-0 h-[1.5px] w-56 bg-gradient-to-r from-transparent via-[#0ca656]/60 to-transparent"
      />

      <motion.div
        initial={{ x: "120%", opacity: 0 }}
        animate={{
          x: ["120%", "-20%"],
          opacity: [0, 0.7, 0.7, 0],
        }}
        transition={{
          duration: 7.5,
          repeat: Infinity,
          repeatDelay: 3,
          ease: "linear",
        }}
        className="absolute top-[384px] left-0 h-[1.5px] w-48 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent"
      />

      {/* Rising Green Light Effect (Continuous, stays visible) */}
      <motion.div
        animate={{
          x: ["-10%", "75%", "45%", "-10%"],
          y: ["20%", "-35%", "10%", "20%"],
          rotate: [-12, 8, -5, -12],
        }}
        transition={{
          duration: 14,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="absolute bottom-0 left-0 w-[480px] h-[240px] rounded-full bg-gradient-to-tr from-[#0ca656]/35 via-emerald-400/25 to-transparent blur-[75px] opacity-80"
      />
    </div>
  );
}
