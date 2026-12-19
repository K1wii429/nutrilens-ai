import { useEffect, useRef, useState } from "react";

const VERTEX_SHADER = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

/**
 * 晨光果园棱镜 WebGL 流体着色器（改编自 DawnUI Set 12 Fluid Glass UI · Apache-2.0）。
 * 以青柠植绿、阳光蜜橘与晨露水青在明亮暖光玻璃底上轻柔流动，并响应指针折射扰动。
 */
const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 v_uv;
  uniform vec2 u_resolution;
  uniform vec2 u_mouse;
  uniform vec2 u_mouseVel;
  uniform float u_mouseMix;
  uniform float u_time;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.02 + vec2(13.7, 7.3);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = v_uv;
    float aspect = u_resolution.x / max(1.0, u_resolution.y);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);

    vec2 delta = p - m;
    float dist = length(delta);
    float mouseField = exp(-dist * dist * 5.2) * u_mouseMix;
    vec2 normal = delta / max(dist, 0.04);
    vec2 tangent = vec2(-normal.y, normal.x);
    p += normal * mouseField * 0.14 + tangent * mouseField * (u_mouseVel.x - u_mouseVel.y) * 0.06;

    float t = u_time * 0.22;
    float w1 = fbm(p * 1.15 + vec2(t * 0.45, -t * 0.32));
    float w2 = fbm(p * 1.45 + vec2(-t * 0.35, t * 0.41) + w1 * 0.75);
    vec2 q = p + (vec2(w1, w2) - 0.5) * 0.62;

    float broad = fbm(q * 1.05 + vec2(t * 0.25, -t * 0.22));
    float detail = fbm(q * 2.05 + vec2(-t * 0.42, t * 0.34) + broad * 0.85);
    float prismBand = 0.5 + 0.5 * sin(q.x * 3.2 + q.y * 1.4 + detail * 4.6 + t * 0.9);

    // 晨光果园棱镜色板（明亮、通透、有生命力，无病态惨白与暗紫霓虹）
    vec3 warmCanvas = vec3(0.968, 0.980, 0.956); // 晨曦暖光底
    vec3 limeMint   = vec3(0.56, 0.90, 0.55);    // 鲜嫩青柠绿
    vec3 sunlitOrg  = vec3(1.00, 0.72, 0.42);    // 阳光蜜橘光晕
    vec3 dewAqua    = vec3(0.42, 0.88, 0.82);    // 晨露水青折射

    vec3 fluid = mix(limeMint, sunlitOrg, smoothstep(0.22, 0.82, broad * 0.6 + prismBand * 0.4));
    fluid = mix(fluid, dewAqua, smoothstep(0.45, 0.88, detail) * 0.52);

    // 玻璃棱镜焦散高光丝带
    float caustic = pow(clamp(0.5 + 0.5 * sin((q.x - q.y) * 5.4 + detail * 6.2 - t * 0.8), 0.0, 1.0), 6.0);
    float blobA = 1.0 - smoothstep(0.15, 0.92, length(p - vec2(-0.42 * aspect + 0.12 * sin(t), 0.26 + 0.08 * cos(t))));
    float blobB = 1.0 - smoothstep(0.12, 0.88, length(p - vec2(0.38 * aspect + 0.1 * cos(t * 0.8), -0.22 + 0.1 * sin(t))));
    float blobC = 1.0 - smoothstep(0.15, 0.95, length(p - vec2(0.05 * aspect, 0.35 * sin(t * 0.6))));

    float mask = clamp(blobA * 0.55 + blobB * 0.58 + blobC * 0.35 + mouseField * 0.26, 0.0, 0.82);
    vec3 col = mix(warmCanvas, fluid, mask * 0.46);
    col += vec3(1.0, 0.97, 0.88) * caustic * 0.11;
    col = mix(col, mix(sunlitOrg, dewAqua, 0.5), mouseField * 0.14);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || "Shader compile error";
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

/**
 * 全屏流动棱光玻璃背景层（支持鼠标扰动折射 + 自动降级 CSS 流体网格）。
 */
export function PrismaticBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = canvasRef.current;
    if (!canvas || reduced) {
      setFallback(true);
      return;
    }

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) {
      setFallback(true);
      return;
    }

    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let rafId = 0;

    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      program = gl.createProgram();
      if (!program) throw new Error("Program creation failed");
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || "Link failed");
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const posLoc = gl.getAttribLocation(program, "a_position");
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(program);

      const uRes = gl.getUniformLocation(program, "u_resolution");
      const uMouse = gl.getUniformLocation(program, "u_mouse");
      const uMouseVel = gl.getUniformLocation(program, "u_mouseVel");
      const uMouseMix = gl.getUniformLocation(program, "u_mouseMix");
      const uTime = gl.getUniformLocation(program, "u_time");

      const mouse = [0.68, 0.42];
      const target = [0.68, 0.42];
      const vel = [0, 0];
      let mouseMix = 0;
      let lastX = 0.68;
      let lastY = 0.42;

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        const w = Math.max(1, Math.floor(window.innerWidth * dpr * 0.65));
        const h = Math.max(1, Math.floor(window.innerHeight * dpr * 0.65));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
      };
      resize();
      window.addEventListener("resize", resize, { passive: true });

      const onMove = (e: PointerEvent) => {
        const nx = Math.max(0, Math.min(1, e.clientX / Math.max(window.innerWidth, 1)));
        const ny = Math.max(0, Math.min(1, 1 - e.clientY / Math.max(window.innerHeight, 1)));
        vel[0] = Math.max(-0.12, Math.min(0.12, nx - lastX));
        vel[1] = Math.max(-0.12, Math.min(0.12, ny - lastY));
        lastX = nx;
        lastY = ny;
        target[0] = nx;
        target[1] = ny;
        mouseMix = 1;
      };
      window.addEventListener("pointermove", onMove, { passive: true });

      let lastFrame = 0;
      const start = performance.now();
      const frameInterval = 1000 / 36; // 轻快节能 36fps，丝滑流畅且零风扇压力

      const render = (now: number) => {
        rafId = requestAnimationFrame(render);
        if (document.hidden || now - lastFrame < frameInterval) return;
        lastFrame = now;

        mouse[0] += (target[0] - mouse[0]) * 0.08;
        mouse[1] += (target[1] - mouse[1]) * 0.08;
        vel[0] *= 0.9;
        vel[1] *= 0.9;
        mouseMix *= 0.975;

        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uMouse, mouse[0], mouse[1]);
        gl.uniform2f(uMouseVel, vel[0], vel[1]);
        gl.uniform1f(uMouseMix, mouseMix);
        gl.uniform1f(uTime, (now - start) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };
      rafId = requestAnimationFrame(render);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onMove);
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      };
    } catch {
      setFallback(true);
    }
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#f4f8f3]"
    >
      {!fallback ? (
        <canvas
          ref={canvasRef}
          className="h-full w-full block opacity-95"
          style={{ filter: "saturate(1.06)" }}
        />
      ) : (
        <div
          className="prism-fallback-layer h-full w-full"
          style={{
            background:
              "radial-gradient(ellipse 65% 58% at 15% 18%, rgba(132, 226, 128, 0.34), transparent 62%), radial-gradient(ellipse 60% 56% at 86% 24%, rgba(255, 174, 92, 0.30), transparent 60%), radial-gradient(ellipse 58% 60% at 72% 86%, rgba(68, 214, 196, 0.28), transparent 62%), linear-gradient(180deg, #f8fbf5 0%, #f1f7f2 100%)",
          }}
        />
      )}
      {/* 极细玻璃颗粒漫反射层，避免纯平滑数码感 */}
      <div
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 25% 25%, rgba(21,60,42,0.85) 0.5px, transparent 1px)",
          backgroundSize: "6px 6px",
        }}
      />
    </div>
  );
}
