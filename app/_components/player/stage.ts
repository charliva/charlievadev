import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import build from "@/app/_content/player-build.json";

import { BEATS, type BeatName, isBeat, mix, type Pose } from "./beats";
import { Display } from "./display";
import { FINISHES, type Finish } from "./finishes";
import { MODEL_URL } from "./model-url";
import { type KeyName, player } from "./playback";
import { apart, FOLLOW, moment, type Span } from "./timeline";

const VIEW = 100; // Window height in scene units at the device's depth.
/** Scene units per millimetre. The device never moves or grows: the view of it does. */
const SCALE = 0.89;
/** Distance from the device back to the wall its shadow falls on, and the shadow's soft edge. */
const WALL = 28;
const SOFT = 4;
const LIGHT = new Vector3(-46, 78, 130);
/** Degrees the device turns while its scene stands still, so that scrolling is never dead. */
const DRIFT = 8;
/** Opacity of the clear back. */
const CLEAR = 0.13;

type Axes = number[][];
const quaternionFrom = (axes: Axes) =>
  new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(...axes[0]), new Vector3(...axes[1]), new Vector3(...axes[2])),
  );

/** The breadboard lies flat in its own space; this stands it up to face the visitor. */
const BOARD_AXES: Axes = [
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
];
const BOARD_TURN = quaternionFrom(BOARD_AXES);

/** How far each layer travels when the device comes apart, front to back. */
const SPREAD: Record<string, number> = {
  keys: 74,
  lens: 58,
  shell: 34,
  screen: 12,
  switch: 8,
  chassis: -6,
  boards: -26,
  plate: -48,
  screws: -62,
};

type HardwarePart = {
  node: Object3D;
  caseAt: Vector3;
  caseTurn: Quaternion;
  boardAt: Vector3;
  spread: number;
  /** Small stagger so the parts don't all leave at once. */
  delay: number;
};

type LabelTarget = { object: Object3D; offset: Vector3 };

const ease = (t: number) => t * t * (3 - 2 * t);
type Box = { left: number; right: number; top: number; bottom: number };
/** Outline of a pose in scene units, up being positive: the device alone, and with its shadow. */
type Outline = { body: Box; all: Box };
/** Window pixels per scene unit, and where the middle of the device lands. */
type View = { zoom: number; x: number; y: number };
type SceneBox = Span & {
  name: BeatName;
  frame: HTMLElement;
  /** Document position of the section, and the heights that decide when its frame stands still. */
  top: number;
  height: number;
  tall: number;
  /** The slot inside the frame: its whole box, and the part left for the device itself. */
  slot: Box;
  room: Box;
  words: number;
};

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export type StageOptions = {
  canvas: HTMLCanvasElement;
  /** Section elements carrying `data-beat`, in page order. */
  root: HTMLElement;
  labels: HTMLElement;
  onReady: () => void;
};

export class Stage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(20, 1, 10, 2000);
  private device = new Group();
  private wall: Mesh;
  private shadowMaterial = new ShadowMaterial({ color: "#10151c", opacity: 0.24, transparent: true });
  private light = new DirectionalLight("#ffffff", 1.75);
  private display = new Display();
  private screenTexture = new CanvasTexture(this.display.canvas);
  private lensScreen = new Mesh(
    new PlaneGeometry(21.74, 10.87),
    // Added to the glass rather than laid over it, so only the lit pixels show.
    new MeshBasicMaterial({ map: this.screenTexture, toneMapped: false, transparent: true, blending: AdditiveBlending }),
  );

  private hardware: Record<string, HardwarePart> = {};
  private keys = {} as Record<KeyName, { cap: Mesh; plunger: Object3D; travel: number; down: number }>;
  private layers: Record<"shell" | "lens" | "chassis" | "plate", Mesh> = {} as never;
  private screws: Mesh[] = [];
  private breadboard = new Group();
  private card = new Group();
  /** Solid case materials, which fade out when the parts move to the breadboard. */
  private solidMaterials: MeshStandardMaterial[] = [];
  private clearMaterial = new MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.03,
    transparent: true,
    opacity: CLEAR,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    // A sheet of acrylic carries a little light of its own, most of it at the edges.
    emissive: "#b9cbd8",
    emissiveIntensity: 0.55,
    depthWrite: false,
  });
  private lens = new MeshPhysicalMaterial({ color: "#060709", roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.28 });
  private clearEdges = new LineBasicMaterial({ color: "#eaf4fb", transparent: true, opacity: 0 });
  private bodyMaterial = new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  private keyMaterial = new MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  private playMaterial = new MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  private keyMark = new MeshStandardMaterial({ roughness: 0.6 });
  private playMark = new MeshStandardMaterial({ roughness: 0.6 });
  private targets: Record<string, LabelTarget> = {};
  private labelElements: { element: HTMLElement; scenes: string[]; target: string; half: number }[] = [];

  private pose: Pose = BEATS.hero.wide;
  private drag = { yaw: 0, pitch: 0, active: false, x: 0, y: 0, id: -1 };
  private pointer = new Vector2(0, 0);
  private lean = new Vector2(0, 0);
  private raycaster = new Raycaster();
  private hovered: KeyName | null = null;
  private pressed: KeyName | null = null;
  private touched = false;
  /** Whether the last press came from a finger or pen. */
  private finger = false;
  private tints = { body: new Color(), keys: new Color(), play: new Color() };

  private frame = 0;
  private last = 0;
  private dirty = true;
  private ready = false;
  private shown = false;
  private disposed = false;
  private trackShownAt = 0;
  private trackId = "";
  private volumeShownUntil = 0;
  private volumeSeen = 0;
  private stopListening: (() => void)[] = [];
  private still = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** The same condition as the stacked layout in player.module.css. */
  private stacked = window.matchMedia("(max-width: 559px), (max-aspect-ratio: 9/10)");
  private width = 1;
  private height = 1;
  private scenes: SceneBox[] = [];
  /** Which scene the device is in; a fraction means on its way to the next. */
  private at = 0;
  private view: View = { zoom: 1, x: 0, y: 0 };
  private outlines = new Map<Pose, Outline>();

  constructor(private options: StageOptions) {
    this.renderer = new WebGLRenderer({ canvas: options.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = VSMShadowMap;
    // The soft shadow costs more than the rest of the frame, so it's redrawn only when something moves.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor(0x000000, 0);

    this.camera.position.z = VIEW / 2 / Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.device.scale.setScalar(SCALE);
    this.scene.add(this.device);
    this.lightScene();

    this.wall = new Mesh(new PlaneGeometry(150, 150), this.shadowMaterial);
    this.wall.position.z = -WALL;
    this.wall.receiveShadow = true;
    this.scene.add(this.wall);

    this.screenTexture.colorSpace = SRGBColorSpace;
    this.screenTexture.anisotropy = 8;
    this.setFinish(FINISHES[0], true);
    this.listen();
    this.resize();
    void this.load();
  }

  /* ---------- light ---------- */

  /** A photographer's set: one wide softbox above, two strips at the sides, a dim fill. */
  private surroundings() {
    const set = new Scene();
    set.background = new Color("#4a4e53");
    const panel = (color: string, strength: number, w: number, h: number, at: [number, number, number]) => {
      const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength) }));
      mesh.position.set(...at);
      mesh.lookAt(0, 0, 0);
      set.add(mesh);
    };
    panel("#ffffff", 7, 9, 5, [-2, 8, 4]);
    panel("#ffffff", 4.5, 2.2, 9, [-9, 1, 2]);
    panel("#eaf1ff", 3.2, 1.6, 9, [9, 0, 3]);
    panel("#ffffff", 1.35, 9, 6, [1, 0, 11]);
    panel("#ffffff", 3, 8, 3, [2, 5, -9]);
    panel("#20242a", 1, 16, 8, [0, -9, 0]);
    const generator = new PMREMGenerator(this.renderer);
    this.scene.environment?.dispose();
    this.scene.environment = generator.fromScene(set, 0.03).texture;
    this.scene.environmentIntensity = 0.8;
    // Its own link to the surroundings: three ignores envMapIntensity on the scene's shared one.
    this.lens.envMap = this.scene.environment;
    generator.dispose();
  }

  private lightScene() {
    this.surroundings();

    this.light.position.copy(LIGHT);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(768, 768);
    this.light.shadow.radius = 22;
    this.light.shadow.blurSamples = 25;
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.12;
    const frustum = this.light.shadow.camera;
    frustum.left = frustum.bottom = -110;
    frustum.right = frustum.top = 110;
    frustum.near = 10;
    frustum.far = 320;
    this.scene.add(this.light, this.light.target);
  }

  /* ---------- model ---------- */

  private async load() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const { scene: model } = await loader.loadAsync(MODEL_URL);
    if (this.disposed) return;

    // The loader tidies names such as "key:play", so go by the original ones.
    const nodes = new Map<string, Object3D>();
    model.traverse((object) => {
      const name = object.userData.name ?? object.name;
      if (!nodes.has(name)) nodes.set(name, object);
      if ((object as Mesh).isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    const node = (name: string) => {
      const found = nodes.get(name) ?? nodes.get(name.replace(/[:.]/g, ""));
      if (!found) throw new Error(`The player model has no part called ${name}`);
      return found;
    };

    this.assembleCase(node);
    this.assembleHardware(node);
    this.addCard();
    this.addPrint();
    this.collectLabels();

    // The case fades out later on. Preparing that now avoids a stutter in the middle of a scroll.
    const fading = (on: boolean) =>
      this.solidMaterials.forEach((material) => {
        material.transparent = on;
        material.needsUpdate = true;
      });
    fading(true);
    this.renderer.compile(this.scene, this.camera);
    fading(false);

    this.ready = true;
    this.measure();
    for (const scene of this.scenes) this.outline(this.poseOf(scene));
    this.at = Math.round(moment(this.scenes, window.scrollY, this.height).at);
    this.dirty = true;
  }

  private assembleCase(node: (name: string) => Object3D) {
    const frame = new MeshStandardMaterial({ color: "#d9dcdf", roughness: 0.7 });
    const metal = new MeshStandardMaterial({ color: "#dfe3e7", roughness: 0.42, metalness: 0.75 });
    const { keyMark, playMark, lens } = this;
    this.solidMaterials = [this.bodyMaterial, this.keyMaterial, this.playMaterial, keyMark, playMark, lens, frame, metal];

    const place = (name: string, material: MeshStandardMaterial) => {
      const mesh = node(name) as Mesh;
      mesh.material = material;
      const holder = new Group();
      this.device.add(holder);
      holder.add(mesh);
      // Quantised meshes carry their own scale, so movement goes on the holder.
      return holder as unknown as Mesh;
    };
    this.layers.shell = place("shell", this.bodyMaterial);
    this.layers.lens = place("lens", lens);
    this.layers.chassis = place("chassis", frame);
    this.layers.plate = place("plate", this.clearMaterial);
    const sheet = this.layers.plate.children[0] as Mesh;
    const edges = new LineSegments(new EdgesGeometry(sheet.geometry, 40), this.clearEdges);
    edges.raycast = () => {};
    sheet.add(edges);
    this.layers.plate.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 4;
    });

    this.lensScreen.position.set(0, 27, build.size.depth / 2 - 0.02);
    this.lensScreen.renderOrder = 2;
    this.layers.lens.add(this.lensScreen);

    for (const key of ["back", "play", "next", "volumeDown", "volumeUp"] as KeyName[]) {
      const cap = place(`key:${key}`, key === "play" ? this.playMaterial : this.keyMaterial);
      const mark = node(`mark:${key}`) as Mesh;
      mark.material = key === "play" ? playMark : keyMark;
      cap.add(mark);
      cap.traverse((o) => (o.userData.key = key));
      this.keys[key] = { cap, plunger: cap, travel: 0, down: 0 };
    }

    const screw = node("screw") as Mesh;
    screw.material = metal;
    for (const [x, y] of build.screws) {
      const holder = new Group();
      holder.position.set(x, y, 0);
      holder.add(screw.clone());
      this.device.add(holder);
      this.screws.push(holder as unknown as Mesh);
    }
  }

  private assembleHardware(node: (name: string) => Object3D) {
    const boardPoint = ([x, y, z]: number[]) => new Vector3(x, y - 10, z).applyQuaternion(BOARD_TURN);

    Object.entries(build.layout).forEach(([name, spot], index) => {
      const holder = new Group();
      holder.add(node(name));
      this.device.add(holder);
      const group = name.startsWith("switch") ? "switch" : name === "screen" ? "screen" : "boards";
      this.hardware[name] = {
        node: holder,
        caseAt: new Vector3(...(spot.at as [number, number, number])),
        caseTurn: quaternionFrom(spot.axes),
        boardAt: boardPoint(spot.pivot),
        spread: SPREAD[group],
        delay: (index % 5) * 0.05,
      };
      if (name.startsWith("switch:")) {
        const key = name.slice(7) as KeyName;
        holder.traverse((o) => (o.userData.key = key));
        this.keys[key].plunger = holder;
      }
    });

    const glass = new Mesh(new PlaneGeometry(23, 12.6), new MeshStandardMaterial({ color: "#050608", roughness: 0.15 }));
    glass.rotation.x = -Math.PI / 2;
    glass.position.y = 2.64;
    const lit = new Mesh(new PlaneGeometry(21.74, 10.87), new MeshBasicMaterial({ map: this.screenTexture, toneMapped: false }));
    lit.rotation.x = -Math.PI / 2;
    lit.position.y = 2.68;
    this.hardware.screen.node.add(glass, lit);

    for (const name of ["breadboard", "headers"]) this.breadboard.add(node(name));
    this.breadboard.quaternion.copy(BOARD_TURN);
    this.device.add(this.breadboard);
  }

  /** A whole microSD card. The prototype model only has the edge that shows. */
  private addCard() {
    const outline = new Shape();
    const points: [number, number][] = [[-7.5, -5.5], [7.1, -5.5], [7.5, -5.1], [7.5, 5.1], [7.1, 5.5], [2.2, 5.5], [1.4, 4.7], [0.4, 4.7], [-0.4, 5.5], [-1, 5.5], [-2.4, 4.2], [-7.5, 4.2]];
    points.forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)));
    const geometry = new ExtrudeGeometry(outline, { depth: 0.7, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 });
    geometry.translate(0, 0, -0.35);
    const body = new Mesh(geometry, new MeshStandardMaterial({ color: "#dc4229", roughness: 0.42 }));
    body.castShadow = true;
    this.card.add(body);

    const print = this.printed(420, 300, (context) => {
      context.fillStyle = "#fff";
      context.font = "600 74px Inter, system-ui, sans-serif";
      context.fillText("My music", 28, 110);
      context.font = "500 40px Inter, system-ui, sans-serif";
      context.fillText("Just files", 30, 172);
    });
    for (const side of [1, -1]) {
      const label = new Mesh(new PlaneGeometry(11.2, 8), print);
      label.position.set(1.2, side * -1, side * 0.49);
      if (side < 0) label.rotation.x = Math.PI;
      this.card.add(label);
    }
    // Lying in the module's slot, with the module's own axes.
    this.card.rotation.x = -Math.PI / 2;
    this.hardware.player.node.add(this.card);
  }

  private printed(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d")!);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  }

  /** The words on the frame, which the clear back leaves readable. */
  private addPrint() {
    const signature = new Mesh(
      new PlaneGeometry(20, 10),
      this.printed(1000, 500, (context) => {
        context.fillStyle = "#3b4046";
        context.font = "600 92px Inter, system-ui, sans-serif";
        ["Designed in Aarhus.", "Finished by you."].forEach((line, i) => context.fillText(line, 10, 130 + i * 118));
      }),
    );
    signature.position.set(-8.6, 28, -2.03);
    signature.rotation.y = Math.PI;
    const { width, height, depth } = build.bay;
    const bay = new Mesh(
      new PlaneGeometry(18, 28),
      this.printed(720, 1120, (context) => {
        context.fillStyle = "#6a7077";
        context.font = "600 88px Inter, system-ui, sans-serif";
        ["Room for", "a battery"].forEach((line, i) => context.fillText(line, 60, 150 + i * 106));
        context.font = "500 60px Inter, system-ui, sans-serif";
        context.fillText(`${width} × ${height} × ${depth} mm`, 60, 1040);
      }),
    );
    bay.position.set(13, -20.5, -2.03);
    bay.rotation.y = Math.PI;
    this.layers.chassis.add(signature, bay);
  }

  private collectLabels() {
    const at = (object: Object3D, x = 0, y = 0, z = 0): LabelTarget => ({ object, offset: new Vector3(x, y, z) });
    // On the breadboard, names sit along the board's edge, clear of its pale surface.
    const farEdge = (x: number) => at(this.breadboard, x, 8.6, -27.5);
    this.targets = {
      keys: at(this.keys.volumeDown.cap, 0, -34, 8),
      lens: at(this.layers.lens, 0, 38, 7),
      shell: at(this.layers.shell, 0, -45, 0),
      frame: at(this.layers.chassis, 0, 42, -1),
      boards: at(this.hardware.pico.node, -24, 0, 0),
      plate: at(this.layers.plate, 0, 43, -7),
      screws: at(this.screws[3], 0, 0, -8),
      pico: farEdge(-55),
      decoder: farEdge(-14),
      screen: farEdge(26.7),
      switches: farEdge(61),
      resistor: at(this.breadboard, -30.5, 0, 27.5),
      jack: at(this.hardware.jack.node, 0, 0, 13),
    };
    this.labelElements = [...this.options.labels.querySelectorAll<HTMLElement>("[data-label]")].map((element) => ({
      element,
      target: element.dataset.label!,
      scenes: element.dataset.scene!.split(" "),
      half: 0,
    }));
  }

  setFinish(finish: Finish, instant = false) {
    this.tints.body.set(finish.body);
    this.tints.keys.set(finish.keys);
    this.tints.play.set(finish.play);
    this.keyMark.color.set(finish.mark);
    this.playMark.color.set(finish.playMark);
    if (instant) {
      this.bodyMaterial.color.copy(this.tints.body);
      this.keyMaterial.color.copy(this.tints.keys);
      this.playMaterial.color.copy(this.tints.play);
    }
    this.dirty = true;
  }

  /* ---------- input ---------- */

  private listen() {
    const on = <K extends keyof WindowEventMap>(type: K, handler: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => {
      window.addEventListener(type, handler, options);
      this.stopListening.push(() => window.removeEventListener(type, handler, options));
    };
    on("resize", () => this.resize());
    on("pointermove", (event) => this.pointerMove(event), { passive: true });
    on("pointerdown", (event) => this.pointerDown(event));
    on("pointerup", () => this.release());
    on("pointercancel", () => this.release());
    on("blur", () => this.release());

    // On a touchscreen a key counts on the tap, not on the first contact: that may be a scroll,
    // and browsers don't let it start sound.
    const tap = (event: MouseEvent) => this.tap(event);
    // The browser can drop the graphics context, and the baked surroundings go with it.
    const restored = () => {
      this.surroundings();
      this.dirty = true;
    };
    this.options.root.addEventListener("click", tap);
    this.options.canvas.addEventListener("webglcontextrestored", restored);
    this.stopListening.push(() => {
      this.options.root.removeEventListener("click", tap);
      this.options.canvas.removeEventListener("webglcontextrestored", restored);
    });

    const observer = new ResizeObserver(() => this.measure());
    observer.observe(this.options.root);
    this.options.root.querySelectorAll("[data-slot]").forEach((slot) => observer.observe(slot));
    // Tabbing to a control can stop halfway between two scenes, where its words aren't showing.
    const focused = (event: FocusEvent) => {
      const scene = this.scenes.find(({ frame }) => frame.contains(event.target as Node));
      if (scene && (event.target as Element).matches(":focus-visible") && (window.scrollY < scene.enter - 1 || window.scrollY > scene.leave + 1)) {
        window.scrollTo({ top: scene.enter, behavior: "instant" });
      }
    };
    this.options.root.addEventListener("focusin", focused);
    this.stopListening.push(() => this.options.root.removeEventListener("focusin", focused));
    this.stopListening.push(() => observer.disconnect());
    this.stopListening.push(player.subscribe(() => (this.dirty = true)));

    const tick = (time: number) => {
      this.frame = requestAnimationFrame(tick);
      this.update(time);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Links, buttons and text keep their normal behaviour; the device gets what is left. */
  private isDevice(event: MouseEvent) {
    const target = event.target as Element | null;
    return !target?.closest?.("a, button, input, label, summary, table, [data-solid], p, h1, h2, h3, li");
  }

  private pointerMove(event: PointerEvent) {
    this.aim(event);
    if (this.drag.active && event.pointerId === this.drag.id) {
      const [yaw, pitch] = this.reach(this.pose);
      this.drag.yaw = MathUtils.clamp(this.drag.yaw + (event.clientX - this.drag.x) * 0.45, -yaw, yaw);
      if (event.pointerType === "mouse") this.drag.pitch = MathUtils.clamp(this.drag.pitch + (event.clientY - this.drag.y) * 0.3, -pitch, pitch);
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      return;
    }
    if (event.pointerType !== "mouse") return;
    const hit = this.isDevice(event) ? this.hitTest() : null;
    this.hovered = hit?.key ?? null;
    document.documentElement.style.cursor = hit ? (hit.key ? "pointer" : "grab") : "";
  }

  private pointerDown(event: PointerEvent) {
    this.finger = event.pointerType !== "mouse";
    if (event.button !== 0 || !this.isDevice(event)) return;
    this.aim(event);
    const hit = this.hitTest();
    if (!hit) return;
    if (hit.key) {
      this.pressed = hit.key;
      if (!this.finger) this.press(hit.key);
      return;
    }
    if (event.pointerType === "mouse") event.preventDefault();
    this.drag.active = true;
    this.drag.id = event.pointerId;
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
    document.documentElement.style.cursor = "grabbing";
  }

  private tap(event: MouseEvent) {
    if (!this.finger || !this.isDevice(event)) return;
    this.aim(event);
    const key = this.hitTest()?.key;
    if (key) this.press(key);
  }

  private press(key: KeyName) {
    this.touched = true;
    player.press(key);
  }

  private aim(event: MouseEvent) {
    this.pointer.set((event.clientX / this.width) * 2 - 1, -(event.clientY / this.height) * 2 + 1);
  }

  private release() {
    if (this.drag.active) document.documentElement.style.cursor = "";
    this.drag.active = false;
    this.pressed = null;
  }

  private hitTest(): { key: KeyName | null } | null {
    if (!this.ready || !this.device.visible) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const [first] = this.raycaster.intersectObject(this.device, true).filter(({ object }) => {
      for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
      return true;
    });
    return first ? { key: (first.object.userData.key as KeyName) ?? null } : null;
  }

  /* ---------- layout ---------- */

  private resize() {
    this.width = document.documentElement.clientWidth;
    this.height = window.innerHeight;
    const phone = this.width < 768;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.75 : 2));
    this.renderer.setSize(this.width, this.height, false);
    // Phones show and hide their toolbar; the picture has to keep the size it was drawn for.
    this.options.canvas.style.height = `${this.height}px`;
    this.camera.aspect = this.width / this.height;
    this.measure();
  }

  private measure() {
    const box = ({ left, right, top, bottom }: Box, from: Box): Box => ({ left, right, top: top - from.top, bottom: bottom - from.top });
    this.scenes = [...this.options.root.querySelectorAll<HTMLElement>("[data-beat]")].flatMap((section, i) => {
      const { beat } = section.dataset;
      const frame = section.querySelector<HTMLElement>("[data-frame]");
      const slot = section.querySelector<HTMLElement>("[data-slot]");
      if (!isBeat(beat) || !frame || !slot) return [];
      const tall = frame.offsetHeight;
      // A frame too tall for the window scrolls to its end before it stands still.
      frame.style.setProperty("--pin", `${Math.min(0, this.height - tall)}px`);
      const outer = section.getBoundingClientRect();
      const edge = frame.getBoundingClientRect();
      const whole = box(slot.getBoundingClientRect(), edge);
      const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(slot);
      const top = outer.top + window.scrollY;
      // A shadow may run off the window, so a slot that reaches its edge doesn't have to hold it.
      const room = {
        left: whole.left + parseFloat(paddingLeft),
        right: whole.right - parseFloat(paddingRight),
        top: whole.top + parseFloat(paddingTop),
        bottom: whole.bottom - parseFloat(paddingBottom),
      };
      // Making room for a shadow below must not push the device against the top.
      whole.top += parseFloat(paddingTop) / 2;
      if (whole.left < 1) whole.left = -Infinity;
      if (whole.right > this.width - 1) whole.right = Infinity;
      if (whole.bottom > tall - 1) whole.bottom = Infinity;
      return [{
        name: beat,
        frame,
        top,
        height: outer.height,
        tall,
        enter: top,
        leave: top + outer.height - tall,
        slot: whole,
        room,
        words: this.scenes[i]?.words ?? 1,
      }];
    });
    this.at = Math.min(this.at, Math.max(0, this.scenes.length - 1));
    this.dirty = true;
  }

  private poseOf(scene: SceneBox): Pose {
    return BEATS[scene.name][this.stacked.matches ? "tall" : "wide"];
  }

  /** How far a visitor may turn the device. Opened up it is wide, so it gets less room to swing. */
  private reach(pose: Pose): [yaw: number, pitch: number] {
    return pose.open > 0.01 || pose.card > 0.01 ? [8, 6] : [Infinity, 50];
  }

  /** The space a pose takes up, however far the device leans, drifts or gets dragged while in it. */
  private outline(pose: Pose): Outline {
    const known = this.outlines.get(pose);
    if (known) return known;

    const shown = this.device.visible;
    this.device.visible = true;
    this.applyParts(pose);
    this.device.updateMatrixWorld(true);
    const toDevice = this.device.matrixWorld.clone().invert();
    const points: Vector3[] = [];
    this.device.traverseVisible((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const { position } = mesh.geometry.attributes;
      const step = Math.max(1, Math.floor(position.count / 250));
      for (let i = 0; i < position.count; i += step) {
        points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(toDevice));
      }
    });

    this.device.visible = shown;

    const empty = (): Box => ({ left: Infinity, right: -Infinity, top: -Infinity, bottom: Infinity });
    const body = empty();
    const all = empty();
    const far = this.camera.position.z;
    const grow = (box: Box, { x, y, z }: Vector3, by = 0) => {
      const near = far / (far - z);
      box.left = Math.min(box.left, x * near - by);
      box.right = Math.max(box.right, x * near + by);
      box.top = Math.max(box.top, y * near + by);
      box.bottom = Math.min(box.bottom, y * near - by);
    };
    const [yaw, pitch] = this.reach(pose);
    const swing = 5 + DRIFT / 2 + Math.min(yaw, 90);
    const tip = 3.5 + Math.min(pitch, 10);
    const spot = new Vector3();
    for (const [dy, dp] of [[0, 0], [swing, 0], [-swing, 0], [swing / 2, 0], [-swing / 2, 0], [0, tip], [0, -tip]]) {
      const turn = this.turned(pose, dy, dp);
      for (const point of points) {
        spot.copy(point).multiplyScalar(SCALE).applyQuaternion(turn);
        grow(body, spot);
        grow(all, spot);
        if (pose.shadow) grow(all, spot.addScaledVector(LIGHT, -(spot.z + WALL) / LIGHT.z), SOFT);
      }
    }
    const outline = { body, all };
    this.outlines.set(pose, outline);
    return outline;
  }

  private turned(pose: Pose, yaw: number, pitch: number) {
    return new Quaternion().setFromEuler(
      new Euler(MathUtils.degToRad(pose.pitch + pitch), MathUtils.degToRad(pose.yaw + yaw), MathUtils.degToRad(pose.roll), "ZXY"),
    );
  }

  /** Fits the device into a scene's slot, wherever that scene has scrolled to. */
  private viewOf(index: number, scroll: number): View {
    const { scenes, height } = this;
    const scene = scenes[index];
    const pose = this.poseOf(scene);
    const { body, all } = this.outline(pose);
    const { slot, room } = scene;
    const cropped = pose.crop > 1;
    const zoom = Math.min(
      (room.right - room.left) / (body.right - body.left),
      (pose.crop * (room.bottom - room.top)) / (body.top - body.bottom),
      (slot.right - slot.left) / (all.right - all.left),
      cropped ? Infinity : (slot.bottom - slot.top) / (all.top - all.bottom),
    );
    let x = (room.left + room.right - zoom * (body.left + body.right)) / 2;
    let y = (room.top + room.bottom + zoom * (body.top + body.bottom)) / 2;
    // Centred on the device, then moved over if its shadow would leave the slot.
    x += Math.max(0, slot.left - (x + zoom * all.left)) - Math.max(0, x + zoom * all.right - slot.right);
    if (!cropped) y += Math.max(0, slot.top - (y - zoom * all.top)) - Math.max(0, y - zoom * all.bottom - slot.bottom);

    const pin = Math.min(0, height - scene.tall);
    let top = Math.min(Math.max(scene.top - scroll, pin), scene.leave - scroll);
    // Between neighbouring scenes the device sets off by itself instead of scrolling away.
    if (!apart(scene, scenes[index + 1], height)) top = Math.max(top, pin - FOLLOW * height);
    if (!apart(scenes[index - 1], scene, height)) top = Math.min(top, FOLLOW * height);
    return { zoom, x, y: y + top };
  }

  /** Aims the camera: the scene itself stays put, so the shadow never has to be redrawn for a scroll. */
  private aimView({ zoom, x, y }: View) {
    const { camera, width, height } = this;
    camera.updateProjectionMatrix();
    const scale = (zoom * VIEW) / height;
    camera.projectionMatrix.premultiply(
      new Matrix4().set(scale, 0, 0, (2 * x) / width - 1, 0, scale, 0, 1 - (2 * y) / height, 0, 0, 1, 0, 0, 0, 0, 1),
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /* ---------- every frame ---------- */

  private update(time: number) {
    const delta = Math.min((time - this.last) / 1000, 0.05);
    this.last = time;
    if (!this.ready) return;

    const { scenes } = this;
    if (!scenes.length) return;
    const scroll = window.scrollY;
    const still = this.still.matches;
    const now = moment(scenes, scroll, this.height);
    const goal = still ? Math.round(now.at) : now.at;
    let moving = false;

    // A jump can skip the stretch of ordinary page between two scenes, and there is nothing to travel through there.
    const jumped = scenes.some((scene, i) => i > 0 && Math.min(this.at, goal) <= i - 1 && Math.max(this.at, goal) >= i && apart(scenes[i - 1], scene, this.height));
    if (now.cut || jumped) {
      if (this.at !== goal) moving = true;
      this.at = goal;
    }

    // Words show only around a device that has arrived, and it only leaves once they are gone.
    let showing = 0;
    scenes.forEach((scene, i) => {
      const wanted = now.cut || Math.abs(this.at - i) < 0.001 ? now.words[i] : 0;
      const step = still ? 1 : 1 - Math.exp(-delta * (wanted < scene.words ? 30 : 12));
      // Past the fade the device has let go of the frame, so there is no time left to ease out.
      const next = !now.words[i] || Math.abs(wanted - scene.words) < 0.01 ? wanted : scene.words + (wanted - scene.words) * step;
      if (next !== scene.words) moving = true;
      scene.words = next;
      scene.frame.style.opacity = next === 1 ? "" : String(next);
      scene.frame.style.pointerEvents = next < 0.5 ? "none" : "";
      if (i !== goal) showing = Math.max(showing, next);
    });
    if (this.at !== goal && showing < 0.02) {
      const step = still ? 1 : 1 - Math.exp(-delta * 9);
      this.at = Math.abs(goal - this.at) < 0.0015 ? goal : this.at + (goal - this.at) * step;
      moving = true;
    } else if (this.at !== goal) moving = true;

    const from = Math.min(Math.floor(this.at), scenes.length - 1);
    const to = Math.min(from + 1, scenes.length - 1);
    const part = this.at - from;
    const drift = (i: number) => {
      const { enter, leave } = scenes[i];
      return still || leave - enter < 1 ? 0 : (clamp01((scroll - enter) / (leave - enter)) - 0.5) * DRIFT;
    };
    const pose = mix(this.poseOf(scenes[from]), this.poseOf(scenes[to]), part);
    pose.yaw += MathUtils.lerp(drift(from), drift(to), part);
    const posed = (Object.keys(pose) as (keyof Pose)[]).some((key) => Math.abs(pose[key] - this.pose[key]) > 0.0005);

    if (!this.drag.active) {
      const back = Math.exp(-delta * 4.5);
      this.drag.yaw *= back;
      this.drag.pitch *= back;
    }
    const leanGoal = this.still.matches || !window.matchMedia("(hover: hover)").matches ? [0, 0] : [this.pointer.x * 5, -this.pointer.y * 3.5];
    const leanStep = 1 - Math.exp(-delta * 4);
    const lx = (leanGoal[0] - this.lean.x) * leanStep;
    const ly = (leanGoal[1] - this.lean.y) * leanStep;
    this.lean.x += lx;
    this.lean.y += ly;

    // Until somebody presses something, the middle key dips now and then to say that it can be.
    const nudge = this.touched || this.still.matches ? 0 : Math.max(0, Math.sin(time / 420) * (Math.sin(time / 2640) > 0.72 ? 1 : 0));

    moving ||= posed || nudge > 0 || this.drag.active || Math.abs(this.drag.yaw) + Math.abs(this.drag.pitch) > 0.02 || Math.abs(lx) + Math.abs(ly) > 0.002;

    for (const [name, key] of Object.entries(this.keys) as [KeyName, (typeof this.keys)[KeyName]][]) {
      const goalDown = this.pressed === name ? 1 : this.hovered === name ? 0.12 : name === "play" ? nudge : 0;
      const next = key.down + (goalDown - key.down) * (1 - Math.exp(-delta * 28));
      if (Math.abs(next - key.down) > 0.001) moving = true;
      key.down = next;
    }

    const tint = 1 - Math.exp(-delta * 7);
    for (const [material, goalColor] of [[this.bodyMaterial, this.tints.body], [this.keyMaterial, this.tints.keys], [this.playMaterial, this.tints.play]] as const) {
      const { r, g, b } = material.color;
      if (Math.abs(r - goalColor.r) + Math.abs(g - goalColor.g) + Math.abs(b - goalColor.b) > 0.002) {
        material.color.lerp(goalColor, tint);
        moving = true;
      }
    }

    const screenChanged = this.drawScreen(time / 1000);
    // Outlines pose the parts to measure them, so they come before anything is posed for drawing.
    const a = this.viewOf(from, scroll);
    const b = part ? this.viewOf(to, scroll) : a;
    const view = {
      zoom: a.zoom * (b.zoom / a.zoom) ** part,
      x: MathUtils.lerp(a.x, b.x, part),
      y: MathUtils.lerp(a.y, b.y, part),
    };
    const scrolled = view.x !== this.view.x || view.y !== this.view.y || view.zoom !== this.view.zoom;
    this.view = view;
    this.pose = pose;
    if (!moving && !screenChanged && !scrolled && !this.dirty) return;
    if (moving || this.dirty) this.renderer.shadowMap.needsUpdate = true;
    this.dirty = false;

    // Generous, because an exploded device reaches well past its middle.
    const reach = view.zoom * VIEW * 0.8;
    const visible = view.y > -reach && view.y < this.height + reach;
    this.options.canvas.style.visibility = visible ? "visible" : "hidden";
    this.device.visible = visible;
    if (visible) {
      this.aimView(view);
      this.apply();
      this.renderer.render(this.scene, this.camera);
    }
    this.placeLabels(visible);
    // Only now is there something to see in place of the still pictures: a phone can take a while over the first frame.
    if (!this.shown) {
      this.shown = true;
      this.options.onReady();
    }
  }

  private drawScreen(now: number) {
    const state = player.get();
    const track = state.tracks[state.index];
    if (track.id !== this.trackId) {
      this.trackId = track.id;
      this.trackShownAt = now;
    }
    if (state.volumeTouched !== this.volumeSeen) {
      this.volumeSeen = state.volumeTouched;
      this.volumeShownUntil = now + 1.4;
    }
    const changed = this.display.draw({
      title: track.title,
      artist: track.artist,
      playing: state.playing,
      progress: player.progress,
      volume: state.volume,
      showVolume: now < this.volumeShownUntil,
      clock: state.playing && !this.still.matches ? now - this.trackShownAt : 0,
    });
    if (changed) this.screenTexture.needsUpdate = true;
    return changed;
  }

  private apply() {
    const { pose, device } = this;
    device.quaternion.copy(this.turned(pose, this.drag.yaw + this.lean.x, this.drag.pitch + this.lean.y));
    this.shadowMaterial.opacity = 0.26 * pose.shadow;
    this.wall.visible = this.shadowMaterial.opacity > 0.01;
    this.applyParts(pose);
  }

  private applyParts({ open, explode, board, card }: Pose) {
    const e = ease(clamp01(explode));
    const gone = clamp01(board * 1.9);
    const spread = (name: string) => SPREAD[name] * e;
    // On the way to the breadboard the case parts carry on outwards and fade.
    const leave = (name: string) => Math.sign(SPREAD[name]) * ease(gone) * 70;

    const caseVisible = gone < 0.995;
    const fade = 1 - gone;
    this.clearMaterial.opacity = CLEAR * fade;
    this.clearEdges.opacity = 0.6 * fade * clamp01(open);
    for (const material of this.solidMaterials) {
      const transparent = gone > 0.001;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = fade;
    }

    const { shell, lens, chassis, plate } = this.layers;
    shell.position.z = spread("shell") + leave("shell");
    lens.position.z = spread("lens") + leave("lens");
    chassis.position.z = spread("chassis") + leave("chassis");
    const lift = ease(clamp01((open - 0.45) / 0.55));
    plate.position.z = -lift * 15 * (1 - e) + spread("plate") + leave("plate");
    for (const layer of [shell, lens, chassis, plate]) layer.visible = caseVisible;
    (this.lensScreen.material as MeshBasicMaterial).opacity = 1 - clamp01(explode * 12);
    this.lensScreen.visible = explode < 0.08;

    this.screws.forEach((screw, i) => {
      const out = ease(clamp01(open * 1.7 - i * 0.12));
      screw.position.z = -out * 30 * (1 - e) + spread("screws") + leave("screws");
      screw.rotation.z = out * Math.PI * 7;
      screw.visible = caseVisible;
    });

    for (const key of Object.values(this.keys)) {
      key.cap.position.z = spread("keys") + leave("keys") - key.down * 0.7 * (1 - clamp01(explode * 4));
      key.cap.visible = caseVisible;
    }

    for (const [name, part] of Object.entries(this.hardware)) {
      const t = ease(clamp01((board - part.delay) / (1 - 0.2)));
      part.node.position.set(part.caseAt.x, part.caseAt.y, part.caseAt.z + part.spread * e);
      part.node.position.lerp(part.boardAt, t);
      // Swing out towards the visitor on the way over, so parts don't cross through each other.
      part.node.position.z += Math.sin(t * Math.PI) * (22 + part.delay * 160);
      part.node.quaternion.copy(part.caseTurn).slerp(BOARD_TURN, t);
      if (name.startsWith("switch:") && board > 0.5) {
        part.node.position.z -= this.keys[name.slice(7) as KeyName].down * 0.5;
      }
    }

    const arrive = ease(clamp01((board - 0.1) / 0.75));
    this.breadboard.visible = board > 0.1;
    this.breadboard.position.set(0, -10, 0).applyQuaternion(BOARD_TURN);
    this.breadboard.position.z -= (1 - arrive) * 120;
    this.breadboard.scale.setScalar(0.4 + 0.6 * arrive);

    this.card.position.set(4.8 + ease(clamp01(card)) * 15, 1.9, 0);
  }

  private placeLabels(visible: boolean) {
    const point = new Vector3();
    for (const label of this.labelElements) {
      const { element, target, scenes } = label;
      const opacity = visible ? Math.max(0, ...this.scenes.filter(({ name }) => scenes.includes(name)).map(({ words }) => words)) : 0;
      element.style.opacity = String(opacity);
      element.style.visibility = opacity > 0.01 ? "visible" : "hidden";
      if (opacity <= 0.01) continue;
      const { object, offset } = this.targets[target];
      object.updateWorldMatrix(true, false);
      point.copy(offset).applyMatrix4(object.matrixWorld).project(this.camera);
      const x = ((point.x + 1) / 2) * this.width;
      element.style.transform = `translate(${x}px, ${((1 - point.y) / 2) * this.height}px)`;
      // On a phone the outer names would run off the screen, so they slide along their line.
      label.half ||= (element.firstElementChild as HTMLElement).offsetWidth / 2;
      const room = label.half + 12;
      element.style.setProperty("--nudge", `${Math.max(room, Math.min(this.width - room, x)) - x}px`);
    }
  }

  /** Draws a scene's pose, centred on the device with `margin` times its outline around it, for still pictures. */
  snapshot(name: BeatName, height: number, margin: number): string {
    const pose = BEATS[name].wide;
    const { body } = this.outline(pose);
    const kept = { pose: this.pose, width: this.width, height: this.height, lean: this.lean.clone() };
    this.height = height;
    this.width = Math.round((height * (body.right - body.left)) / (body.top - body.bottom));
    const zoom = height / margin / (body.top - body.bottom);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, height, false);
    this.camera.aspect = this.width / height;
    this.aimView({
      zoom,
      x: (this.width - zoom * (body.left + body.right)) / 2,
      y: (height + zoom * (body.top + body.bottom)) / 2,
    });
    this.lean.set(0, 0);
    this.pose = pose;
    this.device.visible = true;
    this.apply();
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    const image = this.renderer.domElement.toDataURL("image/png");
    this.pose = kept.pose;
    this.lean.copy(kept.lean);
    this.resize();
    return image;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.stopListening.forEach((stop) => stop());
    document.documentElement.style.cursor = "";
    this.scene.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      for (const material of [mesh.material].flat()) {
        (material as MeshBasicMaterial | undefined)?.map?.dispose();
        material?.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
