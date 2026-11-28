import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Braces, Database, Code2, Fingerprint } from "lucide-react";
import { GithubMark, ReactMark } from "./Brand";

gsap.registerPlugin(ScrollTrigger);

const skills = [
  {
    name: "React",
    icon: ReactMark,
    title: "Interfaces. With evidence.",
    detail: "Components, hooks & state · 2 project sources",
    label: "01 / FRONTEND",
  },
  {
    name: "TypeScript",
    icon: Braces,
    title: "Your thinking, made visible.",
    detail: "Typed interfaces · commit e9f4a12",
    label: "02 / LANGUAGE",
  },
  {
    name: "GitHub",
    icon: GithubMark,
    title: "Every contribution connects.",
    detail: "Repository history · 142 example commits",
    label: "03 / ACTIVITY",
  },
  {
    name: "Node.js",
    icon: Code2,
    title: "Beyond the interface.",
    detail: "API implementation · commit 88c1b94",
    label: "04 / BACKEND",
  },
  {
    name: "SQL",
    icon: Database,
    title: "See your next opportunity.",
    detail: "Queries observed · migration evidence missing",
    label: "05 / GROWTH",
  },
  {
    name: "Python",
    icon: Code2,
    title: "Data processing verified.",
    detail: "FastAPI endpoints · 14 PRs reviewed",
    label: "06 / BACKEND",
  },
  {
    name: "AWS",
    icon: Database,
    title: "Cloud infrastructure.",
    detail: "S3 & EC2 deployments · verified via config",
    label: "07 / DEVOPS",
  },
  {
    name: "Docker",
    icon: Braces,
    title: "Containerization.",
    detail: "Dockerfile changes · commit 22a9b31",
    label: "08 / DEVOPS",
  },
];

/** Concentric rings stand in for the lens until WebGL takes over. */
export function OrbitFallback() {
  return (
    <div className="lens-fallback" aria-hidden="true">
      <div />
      <div />
      <div />
      <span>
        <Fingerprint size={54} strokeWidth={0.9} />
      </span>
    </div>
  );
}

/** A studio light rig drawn as an equirectangular map: hard key, lime edge, cool back. */
function makeEnvironmentTexture() {
  const width = 1024;
  const height = 512;
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext("2d");
  if (!ctx) return null;
  const base = ctx.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, "#b8c6e8");
  base.addColorStop(0.36, "#CCD6F0");
  base.addColorStop(0.48, "#dce4f7");
  base.addColorStop(0.56, "#CCD6F0");
  base.addColorStop(1, "#b8c6e8");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  const flare = (x: number, y: number, radius: number, color: string) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  flare(width * 0.16, height * 0.24, 230, "rgba(255,255,255,1)");
  flare(width * 0.6, height * 0.32, 190, "rgba(255,255,255,0.9)");
  flare(width * 0.88, height * 0.58, 200, "rgba(204,214,240,0.85)");
  flare(width * 0.38, height * 0.7, 150, "rgba(251,241,214,0.6)");
  const texture = new THREE.CanvasTexture(surface);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A soft additive halo, standing in for a bloom pass without the frame cost. */
function makeGlowTexture() {
  const size = 256;
  const surface = document.createElement("canvas");
  surface.width = size;
  surface.height = size;
  const ctx = surface.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, "rgba(255,255,255,0.85)");
  gradient.addColorStop(0.25, "rgba(204,214,240,0.45)");
  gradient.addColorStop(0.6, "rgba(147,197,253,0.15)");
  gradient.addColorStop(1, "rgba(204,214,240,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

type RingDefinition = {
  radius: number;
  tube: number;
  rotation: [number, number, number];
  material: THREE.Material;
  facets: number;
};

export default function CareerOrbit({
  motionEnabled = true,
}: {
  motionEnabled?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef(motionEnabled);
  const selectRef = useRef(0);
  const drawRef = useRef<(() => void) | null>(null);
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    motionRef.current = motionEnabled;
    drawRef.current?.();
  }, [motionEnabled]);
  useEffect(() => {
    selectRef.current = selected;
    drawRef.current?.();
  }, [selected]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }
    let lost = false;
    const small = window.matchMedia("(max-width: 760px)").matches;
    // Software GL (no GPU acceleration) gets the light scene: fewer particles,
    // fewer segments, and a lower internal resolution.
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererName = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
      : "";
    const software = /swiftshader|llvmpipe|software|basic render/i.test(
      rendererName,
    );
    const lite = small || software;
    const pixelCap = software
      ? 0.8
      : Math.min(window.devicePixelRatio, small ? 1.3 : 1.5);
    // Quality is stepped down when the GPU cannot keep up, so the hero never
    // becomes the reason the page stutters.
    let quality = software ? 0.7 : 1;
    renderer.setPixelRatio(pixelCap);
    renderer.setClearColor(0xCCD6F0, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xCCD6F0, 13, 26);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    camera.position.set(0, 0, 9.6);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentSource = makeEnvironmentTexture();
    const environment = environmentSource
      ? pmrem.fromEquirectangular(environmentSource)
      : pmrem.fromScene(new THREE.Scene(), 0.04);
    scene.environment = environment.texture;
    environmentSource?.dispose();
    pmrem.dispose();

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(-4.5, 6.5, 6);
    scene.add(keyLight);
    const edgeLight = new THREE.DirectionalLight(0x93c5fd, 1.8);
    edgeLight.position.set(5.5, -1.6, 3.4);
    scene.add(edgeLight);
    const backLight = new THREE.DirectionalLight(0x64748b, 1.2);
    backLight.position.set(2.4, 4.6, -5.5);
    scene.add(backLight);
    const coreLight = new THREE.PointLight(0x1e3a8a, 1.8, 7, 2);
    scene.add(coreLight);

    const materials: THREE.Material[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const track = <T extends THREE.BufferGeometry>(geometry: T) => {
      geometries.push(geometry);
      return geometry;
    };

    const steel = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.85,
      roughness: 0.2,
      envMapIntensity: 1.5,
    });
    const pale = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.92,
      roughness: 0.15,
      envMapIntensity: 1.7,
    });
    const shadowMetal = new THREE.MeshStandardMaterial({
      color: 0x0a1128,
      metalness: 0.7,
      roughness: 0.3,
      envMapIntensity: 0.8,
    });
    const lime = new THREE.MeshStandardMaterial({
      color: 0x0a1128,
      emissive: 0x1e40af,
      emissiveIntensity: 1.5,
      metalness: 0.4,
      roughness: 0.2,
      envMapIntensity: 1.2,
    });
    materials.push(steel, pale, shadowMetal, lime);

    // Root carries the composition offset, assembly carries rotation.
    const root = new THREE.Group();
    root.position.set(2.05, 0.34, 0);
    scene.add(root);
    const assembly = new THREE.Group();
    root.add(assembly);

    const ringDefinitions: RingDefinition[] = [
      {
        radius: 2.12,
        tube: 0.045, // Much thinner, looks like a data path
        rotation: [1.28, 0.2, 0.34],
        material: steel,
        facets: 4,
      },
      {
        radius: 1.84,
        tube: 0.025,
        rotation: [-0.46, 1.02, -0.22],
        material: pale,
        facets: 4,
      },
      {
        radius: 1.56,
        tube: 0.01,
        rotation: [0.24, -0.72, 0.86],
        material: steel,
        facets: 5,
      },
      {
        radius: 1.22,
        tube: 0.015,
        rotation: [0.92, 0.34, -0.48],
        material: pale,
        facets: 8,
      },
    ];

    const ringFrames = ringDefinitions.map((definition, index) => {
      const frame = new THREE.Group();
      frame.rotation.set(...definition.rotation);
      assembly.add(frame);
      const hoop = new THREE.Mesh(
        track(
          new THREE.TorusGeometry(
            definition.radius,
            definition.tube,
            definition.facets,
            lite ? 96 : 168,
          ),
        ),
        definition.material,
      );
      frame.add(hoop);
      
      // A bright machined edge on the two leading rings catches the key light.
      if (index < 2) {
        const trim = new THREE.Mesh(
          track(
            new THREE.TorusGeometry(
              definition.radius + definition.tube * 0.62,
              definition.tube * 0.16,
              6,
              lite ? 96 : 168,
            ),
          ),
          index === 0 ? lime : pale,
        );
        frame.add(trim);
      }
      return frame;
    });

    // Fine graduations on the outer hoop.
    const ticks: number[] = [];
    const tickCount = lite ? 72 : 120;
    for (let i = 0; i < tickCount; i++) {
      const angle = (i / tickCount) * Math.PI * 2;
      const outer = ringDefinitions[0].radius + 0.09;
      const inner = outer - (i % 10 === 0 ? 0.13 : 0.06);
      ticks.push(
        Math.cos(angle) * inner,
        Math.sin(angle) * inner,
        0,
        Math.cos(angle) * outer,
        Math.sin(angle) * outer,
        0,
      );
    }
    const tickGeometry = track(new THREE.BufferGeometry());
    tickGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(ticks, 3),
    );
    const tickMaterial = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.5,
    });
    materials.push(tickMaterial);
    ringFrames[0].add(new THREE.LineSegments(tickGeometry, tickMaterial));

    // A far halo gives the assembly scale.
    const halo = new THREE.Group();
    halo.rotation.set(1.46, 0.32, 0.16);
    assembly.add(halo);
    halo.add(
      new THREE.Mesh(
        track(new THREE.TorusGeometry(3.05, 0.012, 3, lite ? 120 : 220)),
        shadowMetal,
      ),
    );

    // The glass is the lens itself: a dark, polished dome over the evidence.
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.05,
      roughness: 0.05,
      transparent: true,
      opacity: lite ? 0.28 : 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.7,
      depthWrite: false,
    });
    materials.push(glassMaterial);
    const glass = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.98, lite ? 40 : 72, lite ? 28 : 48)),
      glassMaterial,
    );
    glass.scale.z = 0.9;
    assembly.add(glass);

    const core = new THREE.Mesh(
      track(new THREE.IcosahedronGeometry(0.32, lite ? 0 : 1)),
      lime,
    );
    assembly.add(core);

    const networkSource = track(new THREE.IcosahedronGeometry(0.78, 1));
    const networkGeometry = track(
      new THREE.EdgesGeometry(networkSource, 12),
    );
    const networkMaterial = new THREE.LineBasicMaterial({
      color: 0x0a1128,
      transparent: true,
      opacity: 0.35,
    });
    materials.push(networkMaterial);
    const network = new THREE.LineSegments(networkGeometry, networkMaterial);
    assembly.add(network);

    const glowSource = makeGlowTexture();
    const glowMaterial = new THREE.SpriteMaterial({
      map: glowSource ?? undefined,
      color: 0xb8c6e8,
      transparent: true,
      opacity: 0.22,
      blending: THREE.NormalBlending,
      depthWrite: false,
      fog: false,
    });
    materials.push(glowMaterial);
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.setScalar(3.2);
    assembly.add(glow);

    // One travelling node per skill, riding its own ring.
    const beadGeometry = track(new THREE.OctahedronGeometry(0.058, 0));
    const beads = skills.map((_, index) => {
      const bead = new THREE.Mesh(beadGeometry, index === 0 ? lime : pale);
      ringFrames[index % ringFrames.length].add(bead);
      return bead;
    });

    const linkGeometry = track(new THREE.BufferGeometry());
    const linkPositions = new THREE.Float32BufferAttribute(
      new Float32Array(skills.length * 6),
      3,
    );
    const linkColors = new THREE.Float32BufferAttribute(
      new Float32Array(skills.length * 6),
      3,
    );
    linkGeometry.setAttribute("position", linkPositions);
    linkGeometry.setAttribute("color", linkColors);
    const linkMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    materials.push(linkMaterial);
    assembly.add(new THREE.LineSegments(linkGeometry, linkMaterial));

    const dustPositions: number[] = [];
    const dustCount = lite ? 90 : 260;
    for (let i = 0; i < dustCount; i++) {
      const theta = i * 2.399963;
      const radius = 2.9 + (i % 11) * 0.22;
      dustPositions.push(
        Math.cos(theta) * radius,
        Math.sin(theta) * radius * 0.85,
        Math.sin(i * 1.7) * 0.9,
      );
    }
    const dustGeometry = track(new THREE.BufferGeometry());
    dustGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(dustPositions, 3),
    );
    const dustMaterial = new THREE.PointsMaterial({
      color: 0x475569,
      size: 0.018,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    materials.push(dustMaterial);
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    assembly.add(dust);

    const starPositions = new Float32Array((lite ? 260 : 760) * 3);
    for (let i = 0; i < starPositions.length; i += 3) {
      const radius = 9 + Math.random() * 9;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.7;
      starPositions[i + 2] = radius * Math.cos(phi) * 0.6;
    }
    const starGeometry = track(new THREE.BufferGeometry());
    starGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(starPositions, 3),
    );
    const starMaterial = new THREE.PointsMaterial({
      color: 0x64748b,
      size: 0.05,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    materials.push(starMaterial);
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    let visible = true;
    let phase = 0;
    let spin = 0;
    let spinVelocity = 0;
    let frameTime = 16;
    let sampled = 0;
    let pointerX = 0;
    let pointerY = 0;
    let tiltX = 0;
    let tiltY = 0;
    let drag: number | null = null;
    const scroll = { progress: 0 };
    const scrollTween = gsap.to(scroll, {
      progress: 1,
      ease: "none",
      scrollTrigger: {
        trigger: container.closest(".hero") ?? container,
        start: "top top",
        end: "bottom top",
        scrub: 1,
      },
    });

    const worldPoint = new THREE.Vector3();
    const screenPoint = new THREE.Vector3();
    const view = { width: 0, height: 0 };
    const labels = labelsRef.current
      ? (Array.from(labelsRef.current.children) as HTMLElement[])
      : [];
    const dimLink = new THREE.Color(0x94a3b8);
    const litLink = new THREE.Color(0x0a1128);

    const draw = () => {
      if (lost) return;
      const progress = motionRef.current ? scroll.progress : 0;
      assembly.rotation.set(
        0.15 + tiltY * 0.16 + progress * 0.26,
        -0.22 + tiltX * 0.26 + spin + progress * 1.25,
        -0.11 - tiltX * 0.04,
      );
      ringFrames.forEach((frame, index) => {
        const definition = ringDefinitions[index];
        frame.rotation.set(
          definition.rotation[0] + Math.sin(phase * 0.16 + index * 1.3) * 0.05,
          definition.rotation[1] + Math.sin(phase * 0.13 + index * 2.1) * 0.05,
          definition.rotation[2] + Math.cos(phase * 0.11 + index) * 0.03,
        );
      });
      halo.rotation.z = phase * 0.04;
      core.rotation.set(phase * 0.24, phase * 0.32, 0.3);
      core.scale.setScalar(1 + Math.sin(phase * 1.3) * 0.05);
      network.rotation.set(phase * 0.1, -phase * 0.17, 0);
      dust.rotation.z = -phase * 0.03;
      stars.rotation.y = phase * 0.008;
      glowMaterial.opacity = 0.42 + Math.sin(phase * 1.5) * 0.07;
      coreLight.intensity = 1.9 + Math.sin(phase * 1.5) * 0.35;

      assembly.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      beads.forEach((bead, index) => {
        const ringIndex = index % ringDefinitions.length;
        const radius = ringDefinitions[ringIndex].radius;
        const angle =
          (index / beads.length) * Math.PI * 2 +
          phase * (0.3 + (index % 3) * 0.06);
        bead.position.set(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          0,
        );
        const active = selectRef.current === index;
        bead.material = active ? lime : pale;
        bead.scale.setScalar(active ? 1.75 : 1);

        bead.getWorldPosition(worldPoint);
        // The name rides the ring: project the node into screen space so the
        // label travels with its orbit.
        const label = labels[index];
        if (label) {
          screenPoint.copy(worldPoint).project(camera);
          const screenX = (screenPoint.x * 0.5 + 0.5) * view.width;
          const screenY = (-screenPoint.y * 0.5 + 0.5) * view.height;
          const nearness =
            1 -
            Math.min(
              1,
              Math.max(0, (camera.position.distanceTo(worldPoint) - 6.4) / 5.2),
            );
          label.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -50%)`;
          label.style.opacity = (0.86 + nearness * 0.14).toFixed(2);
        }
        assembly.worldToLocal(worldPoint);
        linkPositions.setXYZ(index * 2, 0, 0, 0);
        linkPositions.setXYZ(
          index * 2 + 1,
          worldPoint.x,
          worldPoint.y,
          worldPoint.z,
        );
        const tint = active ? litLink : dimLink;
        linkColors.setXYZ(index * 2, tint.r, tint.g, tint.b);
        linkColors.setXYZ(index * 2 + 1, tint.r, tint.g, tint.b);
      });
      linkPositions.needsUpdate = true;
      linkColors.needsUpdate = true;

      renderer.render(scene, camera);
    };

    const tick = (_time: number, delta: number) => {
      if (!visible || document.hidden || !motionRef.current || lost) return;
      const step = Math.min(delta / 1000, 0.05);
      phase += step;
      spin += spinVelocity + step * 0.055;
      spinVelocity *= 0.94;
      tiltX += (pointerX - tiltX) * 0.05;
      tiltY += (pointerY - tiltY) * 0.05;
      // Cheap adaptive resolution: hold the frame rate instead of the pixels.
      frameTime += (delta - frameTime) * 0.1;
      sampled += 1;
      if (sampled >= 40) {
        sampled = 0;
        if (frameTime > 34 && quality > 0.6) {
          quality -= 0.2;
          renderer.setPixelRatio(pixelCap * quality);
        } else if (frameTime < 19 && quality < 1) {
          quality = Math.min(1, quality + 0.1);
          renderer.setPixelRatio(pixelCap * quality);
        }
      }
      draw();
    };
    drawRef.current = draw;

    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.position.z = small ? 12.6 : camera.aspect > 1.05 ? 9 : 11.2;
      const offset = Math.min(2.3, Math.max(0, (camera.aspect - 1.02) * 3.1));
      root.position.x = small ? 0 : offset;
      root.position.y = small ? 0 : 0.34;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      view.width = width;
      view.height = height;
      draw();
    };

    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const bounds = container.getBoundingClientRect();
      pointerX = (event.clientX - bounds.left) / bounds.width - 0.5;
      pointerY = (event.clientY - bounds.top) / bounds.height - 0.5;
      if (drag !== null) {
        const delta = (event.clientX - drag) * 0.006;
        spin += delta;
        spinVelocity = delta * 0.5;
        drag = event.clientX;
        draw();
      }
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      drag = event.clientX;
      spinVelocity = 0;
      canvas.setPointerCapture(event.pointerId);
    };
    const up = () => {
      drag = null;
    };
    const leave = () => {
      pointerX = 0;
      pointerY = 0;
    };
    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      setReady(false);
    };
    const onRestore = () => setGeneration((value) => value + 1);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) draw();
    });
    intersectionObserver.observe(container);

    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("lostpointercapture", up);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestore);
    resize();
    gsap.ticker.add(tick);
    setReady(true);

    return () => {
      gsap.ticker.remove(tick);
      scrollTween.scrollTrigger?.kill();
      scrollTween.kill();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      drawRef.current = null;
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("lostpointercapture", up);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestore);
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      glowSource?.dispose();
      environment.dispose();
      renderer.dispose();
    };
  }, [generation]);

  const skill = skills[selected];
  return (
    <div className={`career-lens ${ready ? "lens-ready" : ""}`}>
      <div className="lens-stage" ref={containerRef}>
        {!ready && <OrbitFallback />}
        <canvas
          ref={canvasRef}
          className="lens-canvas"
          aria-label="Interactive 3D lens connecting career evidence. Drag with a mouse to rotate; select a skill below to explore."
        />
        <div
          className="lens-labels"
          ref={labelsRef}
          role="group"
          aria-label="Explore sample skill evidence"
        >
          {skills.map((item, index) => (
            <button
              key={item.name}
              type="button"
              className={`lens-node ${selected === index ? "is-selected" : ""}`}
              onClick={() => setSelected(index)}
              aria-pressed={selected === index}
              title={`${item.title} · ${item.detail}`}
            >
              <span className="node-name">
                <item.icon size={14} />
                <span>{item.name}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="lens-meta" aria-hidden="true">
          <span>
            <span className="status-dot" /> SKILL EXTRACTION ENGINE
          </span>
          <span>LIVE TELEMETRY / DATA VISUALIZATION</span>
        </div>
        <div className="lens-vertical" aria-hidden="true">
          ANALYZING REPOSITORIES & RESUMES
        </div>
      </div>
      <div className="lens-controls">
        <div className="lens-hint" aria-live="polite">
          <span>Illustrative career evidence</span>
          <span className="lens-selected">
            <b>{skill.label}</b> {skill.title} · {skill.detail}
          </span>
          <span>DRAG TO EXPLORE ↔</span>
        </div>
      </div>
    </div>
  );
}
