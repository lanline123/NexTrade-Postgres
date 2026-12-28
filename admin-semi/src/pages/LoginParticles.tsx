import { useEffect, useRef } from 'react';

const tau = Math.PI * 2;
const { sin, cos, exp } = Math;

export default function LoginParticles() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = ref.current;
    const host = element?.parentElement;
    const context = element?.getContext('2d');
    if (!element || !context || !host) return;
    const canvas = element;
    const ctx = context;
    const style = getComputedStyle(canvas);

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0, strength: 0, active: false };
    const ripples: { x: number; y: number; start: number }[] = [];
    const trail: { x: number; y: number; angle: number; start: number }[] = [];
    let width = 0, height = 0, time = 0, last = 0, frame = 0;
    let compact = false;
    // 固定相位，调整窗口时星点保持相对位置。
    const stars = Array.from({ length: 210 }, (_, i) => ({
      x: (i * .61803399) % 1, y: (i * .75487767) % 1, phase: i * 2.39996,
    }));

    function draw() {
      ctx.clearRect(0, 0, width, height);
      const radius = compact ? 90 : 155;
      const speed = compact ? 220 : 350;
      const drift = time * .33;
      const rows = compact ? 14 : 25;
      const columns = Math.min(240, Math.ceil(width / (compact ? 6 : 7)));

      function dot(x: number, y: number, size: number, alpha: number) {
        if (alpha < .018 || x < -30 || x > width + 30) return;
        let light = 0;
        if (pointer.strength > .005) {
          const dx = x - pointer.x, dy = y - pointer.y;
          const d = (dx * dx + dy * dy) / (radius * radius);
          if (d < 4) {
            const force = exp(-d * 1.8) * pointer.strength;
            x += (dx * .72 - dy * .52) * force;
            y += (dy * .72 + dx * .52) * force;
            light += force;
          }
        }
        for (const wave of ripples) {
          const age = time - wave.start;
          const dx = x - wave.x, dy = y - wave.y;
          const distance = Math.sqrt(dx * dx + dy * dy) || 1;
          const offset = (distance - age * speed) / 32;
          if (Math.abs(offset) > 3) continue;
          const crest = exp(-offset * offset) * (1 - age / 1.55);
          x += dx / distance * crest * 23;
          y += dy / distance * crest * 23;
          light += crest * 1.8;
        }
        ctx.globalAlpha = Math.min(.95, alpha * (1 + light * 2));
        ctx.beginPath();
        ctx.arc(x, y, size * (1 + light * .65), 0, tau);
        ctx.fill();
      }

      // 两层点阵随相位错开，边沿收束，折叠处自然变亮。
      for (let layer = 0; layer < 2; layer++) {
        ctx.fillStyle = layer ? '#549ddd' : style.color;
        for (let col = 0; col <= columns; col++) {
          const u = col / columns;
          const phase = u * tau + drift * .45 + layer * .83;
          const center = compact
            ? (layer ? .884 : .127) + .033 * sin(phase + layer)
            : .55 + .17 * sin(u * tau * 1.14 - 1.43 + .42 * sin(drift) + layer * .67)
              + .072 * cos(u * tau * 2.1 + drift * .6 + layer);
          const twist = cos(phase * 1.52 - drift * .84);
          const spread = (compact ? .066 : .18) * (.67 + .33 * cos(phase * 2 - drift));
          for (let row = 0; row < rows; row++) {
            const v = row / (rows - 1) * 2 - 1;
            const x = u * (width + 100) - 50 + v * twist * 44 + (row % 2) * 3;
            const y = height * (center + v * spread + v * v * twist * (compact ? .028 : .078))
              + 9 * sin(phase * 2.4 + v * 2 + drift);
            const depth = (1 - v * v) * (.8 + .2 * sin(phase * 3 + v * 4 + drift));
            dot(x, y, .55 + depth * .79, (.08 + depth * .43) * (layer ? .69 : 1));
          }
        }
      }
      ctx.fillStyle = style.color;
      for (const star of stars) {
        const x = width * star.x + 16 * cos(star.phase + drift);
        const y = height * star.y + 21 * sin(star.phase + drift * .7);
        const glow = .5 + .5 * sin(star.phase + time * .85);
        dot(x, y, .55 + glow * 1.22, .09 + glow * .3);
      }
      // 空白处也能看到点击的落点，随后由波面接住涟漪。
      for (const wave of ripples) {
        const age = time - wave.start;
        if (age > .75) continue;
        ctx.globalAlpha = .68 * (1 - age / .75) ** 2;
        ctx.beginPath();
        for (let i = 0; i < 54; i++) {
          const angle = i * tau / 54 + age * .28;
          const r = 5 + age * (speed + 24 * sin(i * 17));
          const x = wave.x + cos(angle) * r, y = wave.y + sin(angle) * r;
          ctx.moveTo(x + 1.2, y);
          ctx.arc(x, y, 1.2, 0, tau);
        }
        ctx.fill();
      }
      // 每个采样点分出两束向外飘散的星尘，停下时自然消隐。
      for (const spark of trail) {
        const age = (time - spark.start) / .78;
        for (const side of [-1, 1]) {
          const angle = spark.angle + side * (1.2 + age * 1.6);
          const distance = 4 + age * (30 + 18 * sin(spark.start * 21));
          const x = spark.x + cos(angle) * distance;
          const y = spark.y + sin(angle) * distance - age * 16;
          ctx.globalAlpha = .72 * (1 - age) ** 2;
          ctx.beginPath();
          ctx.arc(x, y, 1.9 - age, 0, tau);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function animate(now: number) {
      frame = requestAnimationFrame(animate);
      if (now - last < 1000 / 32) return;
      const dt = Math.min((now - last) / 1000, .06);
      last = now;
      time += dt;
      pointer.strength += (Number(pointer.active) - pointer.strength) * (1 - exp(-dt * 6));
      while (trail.length && time - trail[0].start >= .78) trail.shift();
      while (ripples.length && time - ripples[0].start >= 1.55) ripples.shift();
      draw();
    }
    function playback() {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      if (motion.matches) {
        pointer.strength = 0;
        ripples.length = 0;
        trail.length = 0;
        draw();
      } else {
        last = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }
    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      compact = width < 740;
      const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(4200000 / (width * height || 1)));
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }
    function leave() { pointer.active = false; }
    function interact(event: PointerEvent) {
      if (motion.matches || !event.isPrimary || !(event.target instanceof Element) ||
        event.target.closest('.nt-access-form, .nt-locale, button, input, a, select')) return leave();
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const previous = trail[trail.length - 1];
      if (pointer.active && (!previous || Math.hypot(previous.x - x, previous.y - y) > 7)) {
        if (trail.length >= 40) trail.shift();
        trail.push({ x, y, angle: Math.atan2(y - pointer.y, x - pointer.x), start: time });
      }
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      if (event.type === 'pointerdown' && event.button === 0) {
        if (ripples.length >= 3) ripples.shift();
        ripples.push({ x: pointer.x, y: pointer.y, start: time });
      }
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    host.addEventListener('pointermove', interact);
    host.addEventListener('pointerdown', interact);
    host.addEventListener('pointerleave', leave);
    host.addEventListener('pointerup', leave);
    host.addEventListener('pointercancel', leave);
    document.addEventListener('visibilitychange', playback);
    motion.addEventListener('change', playback);
    playback();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener('pointermove', interact);
      host.removeEventListener('pointerdown', interact);
      host.removeEventListener('pointerleave', leave);
      host.removeEventListener('pointerup', leave);
      host.removeEventListener('pointercancel', leave);
      document.removeEventListener('visibilitychange', playback);
      motion.removeEventListener('change', playback);
    };
  }, []);

  return <canvas ref={ref} className="nt-login-particles" aria-hidden="true" />;
}
