import React, { useEffect, useRef } from "react";

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Persistent Unified Iridescent Fluid Shader (Cover <-> Main Ambient)
// Click/tap perturbation is intentionally organic and understated:
// instead of loud circular sonar rings, each touch creates a soft feathered
// local thermal/flow pocket that subtly accelerates local fluid motion,
// curls the silk currents gently, and shifts local gradient hues before dissolving.
const FRAG_SRC = `
precision mediump float;

varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_drag;
uniform float u_ambient;
uniform vec3 u_pointer;     // (uvX, uvY, energy 0..1)
uniform vec4 u_ripples[6];  // (uvX, uvY, startTime, hueSeed)

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

mat2 rot(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

vec2 warp(vec2 p, float t) {
  vec2 q = p;
  q += 0.36 * vec2(
    sin(q.y * 1.65 + t * 0.58) + 0.45 * cos(q.x * 1.25 - t * 0.42),
    cos(q.x * 1.55 - t * 0.52) + 0.45 * sin(q.y * 1.35 + t * 0.38)
  );
  q += 0.22 * vec2(
    cos((q.x + q.y) * 1.45 - t * 0.46),
    sin((q.x - q.y) * 1.35 + t * 0.44)
  );
  return q;
}

vec3 prismTint(float seed) {
  vec3 c0 = vec3(0.969, 0.340, 0.490); // soft rose coral
  vec3 c1 = vec3(0.620, 0.430, 0.965); // soft orchid violet
  vec3 c2 = vec3(0.240, 0.520, 0.965); // soft sky cobalt
  vec3 c3 = vec3(0.140, 0.780, 0.865); // soft aqua mint
  float s = fract(seed) * 4.0;
  if (s < 1.0) return mix(c0, c1, s);
  if (s < 2.0) return mix(c1, c2, s - 1.0);
  if (s < 3.0) return mix(c2, c3, s - 2.0);
  return mix(c3, c0, s - 3.0);
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  float normAspect = mix(1.0, aspect, 0.34);
  vec2 p = (v_uv - 0.5) * vec2(normAspect * 2.0, 2.0);

  // Organic local perturbation accumulator (zero hard circular rings):
  //  - localSwirl: gentle vortex curl & drift in the silk coordinates
  //  - localFlowBoost: accelerates the fluid phase smoothly inside the touched pocket
  //  - localColorWash: soft, feathered pastel hue shift that blooms & melts away
  vec2 localSwirl = vec2(0.0);
  float localFlowBoost = 0.0;
  vec3 localColorWash = vec3(0.0);
  float localColorWeight = 0.0;

  for (int i = 0; i < 6; i++) {
    vec4 rp = u_ripples[i];
    float age = u_time - rp.z;
    if (rp.z > 0.0 && age >= 0.0 && age < 3.6) {
      // Smooth slow bloom-in & long silk dissolve (no sudden flash)
      float life = smoothstep(0.0, 0.42, age) * exp(-age * 0.88);
      vec2 delta = (v_uv - rp.xy) * vec2(aspect, 1.0);

      // Gently drifting, slowly broadening organic cloud pocket
      vec2 drift = vec2(sin(rp.w * 6.283 + age * 0.6), cos(rp.w * 6.283 - age * 0.5)) * age * 0.032;
      vec2 d = delta - drift;
      float spread = 0.24 + age * 0.075;
      float cloud = exp(-dot(d, d) / (2.0 * spread * spread)) * life;

      // Subtle tangent curl + outward thermal drift (feels like brushing liquid silk)
      float spinDir = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
      vec2 tangent = vec2(-d.y, d.x) * spinDir;
      localSwirl += (tangent * 0.55 + d * 0.22) * cloud;
      localFlowBoost += cloud * 0.95;

      // Soft local gradient hue bloom
      vec3 tint = prismTint(rp.w + 0.15 * sin(u_time * 0.4));
      localColorWash += tint * cloud;
      localColorWeight += cloud;
    }
  }

  // Feather-light desktop pointer wake: tiny local speed-up & curl only
  if (u_pointer.z > 0.005) {
    vec2 pd = (v_uv - u_pointer.xy) * vec2(aspect, 1.0);
    float pCloud = exp(-dot(pd, pd) / (2.0 * 0.22 * 0.22)) * u_pointer.z;
    localSwirl += vec2(-pd.y, pd.x) * pCloud * 0.16;
    localFlowBoost += pCloud * 0.35;
    localColorWash += prismTint(u_time * 0.06 + 0.2) * pCloud * 0.32;
    localColorWeight += pCloud * 0.32;
  }

  // Apply cover drag + organic local swirl into liquid coordinates
  p = p * rot(u_drag * 0.14);
  p.x -= u_drag * 0.36;
  p += localSwirl;

  // Local flow velocity acceleration (touched region flows subtly quicker & silkier)
  float t = u_time * mix(1.0, 0.82, u_ambient) + localFlowBoost;
  vec2 w1 = warp(p * 0.88, t * 0.78);
  vec2 w2 = warp(p * 1.12 + vec2(1.4, -0.9), t * 0.68 + 1.8);

  vec2 cRosePos   = vec2(-0.52 + 0.44 * sin(t * 0.46),  0.46 + 0.38 * cos(t * 0.39));
  vec2 cCobaltPos = vec2( 0.56 + 0.42 * cos(t * 0.41), -0.10 + 0.44 * sin(t * 0.35));
  vec2 cVioletPos = vec2(-0.34 + 0.48 * cos(t * 0.34 + 1.2), -0.44 + 0.36 * sin(t * 0.43));
  vec2 cAquaPos   = vec2( 0.42 + 0.42 * sin(t * 0.37 + 2.1), -0.58 + 0.38 * cos(t * 0.33));
  vec2 cPeachPos  = vec2( 0.10 + 0.46 * sin(t * 0.29 + 0.7),  0.54 + 0.32 * sin(t * 0.41));

  float mRose   = exp(-dot(w1 - cRosePos,   w1 - cRosePos)   * 1.05);
  float mCobalt = exp(-dot(w1 - cCobaltPos, w1 - cCobaltPos) * 0.98);
  float mViolet = exp(-dot(w2 - cVioletPos, w2 - cVioletPos) * 1.08);
  float mAqua   = exp(-dot(w2 - cAquaPos,   w2 - cAquaPos)   * 1.02);
  float mPeach  = exp(-dot(w1 - cPeachPos,  w1 - cPeachPos)  * 1.25);

  vec2 diag = w1 * rot(-0.55);
  float ribbon = 0.5 + 0.5 * sin(diag.y * 2.4 + diag.x * 0.9 - t * 0.65);
  ribbon = smoothstep(0.18, 0.95, ribbon);

  vec3 basePearl = mix(vec3(0.945, 0.957, 0.996), vec3(0.949, 0.957, 0.976), u_ambient);
  vec3 cRose     = vec3(0.969, 0.294, 0.447);
  vec3 cPeach    = vec3(0.996, 0.671, 0.451);
  vec3 cCobalt   = vec3(0.184, 0.435, 0.961);
  vec3 cViolet   = vec3(0.580, 0.365, 0.965);
  vec3 cAqua     = vec3(0.094, 0.761, 0.859);

  float strength = mix(1.0, 0.40, u_ambient);

  vec3 col = basePearl;
  col = mix(col, cRose,   clamp(mRose   * 0.76 * strength, 0.0, 0.82));
  col = mix(col, cPeach,  clamp(mPeach  * 0.56 * strength, 0.0, 0.66));
  col = mix(col, cCobalt, clamp(mCobalt * 0.74 * strength, 0.0, 0.80));
  col = mix(col, cViolet, clamp(mViolet * 0.68 * strength, 0.0, 0.76));
  col = mix(col, cAqua,   clamp(mAqua   * 0.70 * strength, 0.0, 0.78));

  // Whisper-soft local chromatic hue shift (capped delicately at <=18% blend so it feels completely natural)
  if (localColorWeight > 0.001) {
    vec3 avgTint = localColorWash / localColorWeight;
    float tintStrength = clamp(localColorWeight * mix(0.14, 0.19, u_ambient), 0.0, 0.20);
    col = mix(col, avgTint, tintStrength);
  }

  col = mix(col, vec3(1.0, 0.995, 1.0), ribbon * mix(0.22, 0.14, u_ambient));

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, mix(1.12, 1.15, u_ambient));

  float dither = (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;
  col += dither;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const MAX_RIPPLES = 6;
const FALLBACK_HUES = [
  "247, 87, 125",
  "158, 110, 246",
  "61, 133, 246",
  "36, 199, 221",
];

export function FluidBackdrop({
  mode = "cover",
  dragOffsetRef,
  className = "fixed inset-0 z-0",
}: {
  mode?: "cover" | "ambient";
  dragOffsetRef?: React.MutableRefObject<number>;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetAmbientRef = useRef(mode === "ambient" ? 1 : 0);

  useEffect(() => {
    targetAmbientRef.current = mode === "ambient" ? 1 : 0;
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    const rippleData = new Float32Array(MAX_RIPPLES * 4);
    let rippleCursor = 0;
    let hueCounter = 0.12;
    let currentTime = 0;

    const pointerTarget = { x: 0.5, y: 0.5, energy: 0 };
    const pointerSmooth = { x: 0.5, y: 0.5, energy: 0 };

    const pushRipple = (clientX: number, clientY: number) => {
      if (reducedMotion) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const uvX = Math.max(0, Math.min(1, clientX / w));
      const uvY = Math.max(0, Math.min(1, 1 - clientY / h));

      const base = rippleCursor * 4;
      rippleData[base] = uvX;
      rippleData[base + 1] = uvY;
      rippleData[base + 2] = Math.max(0.01, currentTime);
      hueCounter = (hueCounter + 0.29) % 1;
      rippleData[base + 3] = hueCounter;
      rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    };

    const onPointerDown = (e: PointerEvent) => {
      pushRipple(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || reducedMotion) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      pointerTarget.x = Math.max(0, Math.min(1, e.clientX / w));
      pointerTarget.y = Math.max(0, Math.min(1, 1 - e.clientY / h));
      pointerTarget.energy = 1;
    };

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });

    const computeSize = () => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const maxDim = 380;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      return {
        cw: Math.max(64, Math.round(w * scale)),
        ch: Math.max(64, Math.round(h * scale)),
      };
    };

    let rafId: number | null = null;
    let disposed = false;
    let smoothDrag = 0;
    let smoothAmbient = targetAmbientRef.current;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = vs && fs ? gl.createProgram() : null;

      if (prog && vs && fs) {
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);

        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          gl.useProgram(prog);

          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW
          );

          const locPos = gl.getAttribLocation(prog, "a_pos");
          gl.enableVertexAttribArray(locPos);
          gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

          const locTime = gl.getUniformLocation(prog, "u_time");
          const locRes = gl.getUniformLocation(prog, "u_res");
          const locDrag = gl.getUniformLocation(prog, "u_drag");
          const locAmbient = gl.getUniformLocation(prog, "u_ambient");
          const locPointer = gl.getUniformLocation(prog, "u_pointer");
          const locRipples = gl.getUniformLocation(prog, "u_ripples[0]");

          let needsResize = true;
          const syncCanvasSize = () => {
            if (!needsResize) return;
            needsResize = false;
            const { cw, ch } = computeSize();
            if (canvas.width !== cw || canvas.height !== ch) {
              canvas.width = cw;
              canvas.height = ch;
              gl.viewport(0, 0, cw, ch);
            }
          };
          const onResize = () => {
            needsResize = true;
            if (reducedMotion && rafId === null && !disposed) {
              rafId = requestAnimationFrame(render);
            }
          };
          syncCanvasSize();

          const start = performance.now();
          let elapsedPaused = 0;
          let lastVisChange = performance.now();

          const render = (now: number) => {
            if (disposed) return;
            if (document.hidden) {
              rafId = null;
              return;
            }
            // Resize atomically right before drawArrays -> WebGL buffer is NEVER blank for 1 frame on mobile scroll/bar resize!
            syncCanvasSize();
            currentTime = reducedMotion ? 2.4 : (now - start - elapsedPaused) * 0.001 + 0.5;
            const targetDrag = dragOffsetRef ? dragOffsetRef.current : 0;
            smoothDrag += (targetDrag - smoothDrag) * 0.14;
            smoothAmbient += (targetAmbientRef.current - smoothAmbient) * 0.085;

            pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * 0.08;
            pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * 0.08;
            pointerSmooth.energy += (pointerTarget.energy - pointerSmooth.energy) * 0.06;
            pointerTarget.energy *= 0.94;

            gl.uniform1f(locTime, currentTime);
            gl.uniform2f(locRes, canvas.width, canvas.height);
            gl.uniform1f(locDrag, smoothDrag);
            gl.uniform1f(locAmbient, smoothAmbient);
            gl.uniform3f(locPointer, pointerSmooth.x, pointerSmooth.y, pointerSmooth.energy);
            gl.uniform4fv(locRipples, rippleData);
            gl.drawArrays(gl.TRIANGLES, 0, 6);

            if (!reducedMotion) {
              rafId = requestAnimationFrame(render);
            } else {
              rafId = null;
            }
          };

          const onVis = () => {
            if (document.hidden) {
              lastVisChange = performance.now();
              if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
              }
            } else {
              elapsedPaused += performance.now() - lastVisChange;
              if (rafId === null && !disposed) {
                rafId = requestAnimationFrame(render);
              }
            }
          };

          const onContextLost = (e: Event) => {
            e.preventDefault();
            if (rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
          };

          window.addEventListener("resize", onResize);
          document.addEventListener("visibilitychange", onVis);
          canvas.addEventListener("webglcontextlost", onContextLost);
          rafId = requestAnimationFrame(render);

          return () => {
            disposed = true;
            if (rafId !== null) cancelAnimationFrame(rafId);
            window.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("resize", onResize);
            document.removeEventListener("visibilitychange", onVis);
            canvas.removeEventListener("webglcontextlost", onContextLost);
            gl.deleteBuffer(buf);
            gl.deleteProgram(prog);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
          };
        }
      }
    }

    // Lightweight Canvas 2D colorful fluid + soft Gaussian local color-bloom fallback
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      return () => {
        window.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
      };
    }

    let needsResize2d = true;
    const syncSize2d = () => {
      if (!needsResize2d) return;
      needsResize2d = false;
      const { cw, ch } = computeSize();
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    };
    const onResize2d = () => {
      needsResize2d = true;
      if (reducedMotion && rafId === null && !disposed) {
        rafId = requestAnimationFrame(draw2d);
      }
    };
    syncSize2d();
    const start2d = performance.now();

    const draw2d = (now: number) => {
      if (disposed || document.hidden) return;
      syncSize2d();
      currentTime = reducedMotion ? 2.4 : (now - start2d) * 0.001 + 0.5;
      const targetDrag = dragOffsetRef ? dragOffsetRef.current : 0;
      smoothDrag += (targetDrag - smoothDrag) * 0.14;
      smoothAmbient += (targetAmbientRef.current - smoothAmbient) * 0.085;

      const w = canvas.width;
      const h = canvas.height;
      const diag = Math.hypot(w, h);
      const alphaScale = 1 - smoothAmbient * 0.58;

      ctx.fillStyle = "#F2F4F8";
      ctx.fillRect(0, 0, w, h);

      const t = currentTime * (1 - smoothAmbient * 0.18);
      const blobs = [
        {
          x: w * (0.24 + 0.18 * Math.sin(t * 0.46) - smoothDrag * 0.18),
          y: h * (0.26 + 0.16 * Math.cos(t * 0.39)),
          r: diag * 0.62,
          c0: `rgba(247, 75, 114, ${(0.56 * alphaScale).toFixed(3)})`,
          c1: `rgba(254, 171, 115, ${(0.20 * alphaScale).toFixed(3)})`,
        },
        {
          x: w * (0.78 + 0.16 * Math.cos(t * 0.41) - smoothDrag * 0.16),
          y: h * (0.46 + 0.18 * Math.sin(t * 0.35)),
          r: diag * 0.6,
          c0: `rgba(47, 111, 245, ${(0.52 * alphaScale).toFixed(3)})`,
          c1: `rgba(56, 189, 248, ${(0.18 * alphaScale).toFixed(3)})`,
        },
        {
          x: w * (0.34 + 0.18 * Math.cos(t * 0.34 + 1.2)),
          y: h * (0.76 + 0.14 * Math.sin(t * 0.43)),
          r: diag * 0.56,
          c0: `rgba(148, 93, 246, ${(0.48 * alphaScale).toFixed(3)})`,
          c1: `rgba(232, 121, 249, ${(0.16 * alphaScale).toFixed(3)})`,
        },
        {
          x: w * (0.72 + 0.16 * Math.sin(t * 0.37 + 2.1)),
          y: h * (0.82 + 0.14 * Math.cos(t * 0.33)),
          r: diag * 0.54,
          c0: `rgba(24, 194, 219, ${(0.50 * alphaScale).toFixed(3)})`,
          c1: `rgba(45, 212, 191, ${(0.16 * alphaScale).toFixed(3)})`,
        },
      ];

      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        g.addColorStop(0, b.c0);
        g.addColorStop(0.5, b.c1);
        g.addColorStop(1, "rgba(242, 244, 248, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      // Soft feathered local color-bloom cloud on click (zero harsh rings)
      for (let i = 0; i < MAX_RIPPLES; i++) {
        const base = i * 4;
        const st = rippleData[base + 2];
        const age = currentTime - st;
        if (st > 0 && age >= 0 && age < 3.4) {
          const rx = rippleData[base] * w;
          const ry = (1 - rippleData[base + 1]) * h;
          const rad = diag * (0.22 + age * 0.06);
          const fadeIn = Math.min(1, age / 0.42);
          const a = Math.max(0, fadeIn * Math.exp(-age * 0.88) * 0.18);
          const rgb = FALLBACK_HUES[i % FALLBACK_HUES.length];
          const g = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
          g.addColorStop(0, `rgba(${rgb}, ${a.toFixed(3)})`);
          g.addColorStop(0.55, `rgba(${rgb}, ${(a * 0.35).toFixed(3)})`);
          g.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw2d);
      } else {
        rafId = null;
      }
    };

    window.addEventListener("resize", onResize2d);
    rafId = requestAnimationFrame(draw2d);
    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize2d);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [dragOffsetRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none h-full w-full ${className}`}
      style={{ display: "block", backgroundColor: "#F2F4F8" }}
    />
  );
}
