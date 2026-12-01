import * as T from "three";
import type { BiomeId } from "../../../shared/renderer-contract";

type Gait = { moving: boolean; stride: number; direction: number; heading?: number };
type Joints = {
  head: T.Group; arms: T.Group[]; feet: T.Group[]; scarf: T.Group; breath: T.Mesh;
};

// Joint references are per mascot. The locomotion parent owns its authoritative tile position.
const joints = new WeakMap<T.Group, Joints>();
const animals: Record<string, string> = {
  "#7cff4f": "frog", "#ff4d4d": "dragon", "#ffc83d": "chick", "#4fc3ff": "penguin",
  "#b57bff": "cat", "#ff7ac8": "axolotl", "#ff9a3d": "tiger", "#5ef2c9": "bunny",
};

export function createMascotRig(color: string) {
  const rig = new T.Group();
  rig.name = "rig";
  const shape = new T.SphereGeometry(1, 14, 10);
  const fur = new T.MeshStandardMaterial({ color });
  const cream = new T.MeshStandardMaterial({ color: "#fff3d8" });
  const ink = new T.MeshStandardMaterial({ color: "#29454b" });
  function joint(parent: T.Object3D, x: number, y: number, z: number) {
    const pivot = new T.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
  }
  function oval(parent: T.Object3D, material: T.Material, x: number, y: number, z: number,
    w: number, h: number, d: number) {
    const mesh = new T.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const animal = animals[color.toLowerCase()];
  const bird = animal === "chick" || animal === "penguin";
  const head = joint(rig, 0, .76, 0);
  oval(rig, fur, 0, .32, 0, .39, .35, .33);
  oval(head, fur, 0, 0, 0, .49, .43, .40);
  if (bird) {
    oval(rig, cream, 0, .35, .24, .28, .30, .12);
    oval(head, new T.MeshStandardMaterial({color: "#ff993c"}), 0, -.06, .40, .16, .09, .13);
    if (animal === "chick") oval(head, fur, -.07, .42, 0, .08, .19, .08).rotation.z = .45;
  } else {
    oval(head, cream, 0, -.10, .34, .23, .16, .095);
    oval(head, ink, 0, -.04, .433, .083, .06, .035);
  }
  const arms: T.Group[] = [], feet: T.Group[] = [];
  for (const side of [-1, 1]) {
    if (animal === "frog") {
      oval(head, fur, side * .29, .29, .08, .2, .2, .17);
      oval(head, cream, side * .29, .32, .20, .135, .14, .08);
      oval(head, ink, side * .29, .32, .27, .066, .08, .034);
    } else {
      oval(head, ink, side * .19, .09, .355, .054, .066, .045);
      if (animal === "axolotl") {
        for (let i = 0; i < 3; i++)
          oval(head, fur, side * (.46 + i * .02), -.08 + i * .15, 0, .22, .07, .1).rotation.z = side * (i - 1) * .5;
      } else if (animal === "cat" || animal === "dragon") {
        const ear = new T.Mesh(new T.ConeGeometry(.17, .39, animal === "dragon" ? 8 : 3), animal === "dragon" ? cream : fur);
        ear.position.set(side * .29, .36, 0);
        ear.rotation.z = -side * .2;
        head.add(ear);
      } else if (!bird) {
        const h = animal === "bunny" ? .40 : .19;
        oval(head, fur, side * .30, .26 + h * .4, 0, .15, h, .12).rotation.z = -side * .19;
        oval(head, cream, side * .30, .28 + h * .4, .095, .07, h * .65, .035).rotation.z = -side * .19;
        if (animal === "tiger") oval(head, ink, side * .36, 0, .26, .1, .027, .047).rotation.z = side * .3;
      }
    }
    const arm = joint(rig, side * .34, .54, .08);
    oval(arm, fur, side * .055, -.15, .025, bird ? .15 : .125, bird ? .25 : .21, .13);
    if (!bird) oval(arm, cream, side * .055, -.27, .065, .103, .105, .085);
    arms.push(arm);
    const foot = joint(rig, side * .22, .15, .04);
    oval(foot, cream, 0, -.042, .14, .18, .11, .19);
    feet.push(foot);
  }
  // A scarf and short exhalation make the cold readable even when the pawn is at rest.
  const scarf = joint(rig, 0, .52, 0);
  const wool = new T.MeshStandardMaterial({ color: "#d84c31" });
  oval(scarf, wool, 0, 0, .005, .39, .082, .34);
  oval(scarf, wool, -.20, -.105, .286, .086, .16, .042).rotation.z = -.34;
  const breath = oval(head, new T.MeshBasicMaterial({color: "#f5fdff", transparent: true, opacity: .6, depthWrite: false}),
    0, -.1, .50, .01, .01, .01);
  breath.visible = scarf.visible = false;
  joints.set(rig, { head, arms, feet, scarf, breath });
  return rig;
}

const TAU = Math.PI * 2;

/** Pose only the mesh under the tile anchor. The game clock and logical position are independent. */
export function applyBiomePose(rig: T.Group, biome: BiomeId, time: number, gait: Gait, reduced: boolean) {
  const j = joints.get(rig);
  if (!j) return;
  const moving = gait.moving && !reduced;
  const clock = reduced ? 0 : time;
  const idle = Math.sin(clock * 2);
  const wave = moving ? Math.sin(gait.stride * TAU) : 0;
  const arc = moving ? Math.sin(gait.stride * Math.PI) : 0;
  let lift = 0, lean = 0, tilt = 0, turn = 0, headTilt = 0, headPitch = 0, gaze = 0;
  let spread = .18, reach = 0, swing = 0, shadeEyes = false, footLift = 0;
  j.scarf.visible = biome === "SNOW";
  j.breath.visible = false;
  switch (biome) {
    case "MEADOWS": // Loose arms, a high skipping arc, then a curious look around.
      lift = moving ? .50 * arc : (idle + 1) * .025;
      tilt = moving ? .18 * wave : .055 * idle;
      gaze = .23 * Math.sin(clock * 1.1);
      headTilt = -.09 * idle;
      spread = .28 + .36 * arc;
      swing = .8 * wave;
      footLift = .17;
      break;
    case "DESERT": // A measured march with one paw shading the eyes.
      lift = .12 * arc;
      lean = .10;
      headPitch = -.11;
      gaze = .34 * Math.sin(clock * .8);
      shadeEyes = true;
      reach = -.22;
      swing = .31 * wave;
      footLift = .08;
      break;
    case "JUNGLE": // Duck, sweep the leaves apart, then peer around them.
      lift = .20 * arc;
      lean = .21 + (moving ? .16 * arc : .035 * idle);
      tilt = moving ? wave * .12 : idle * .055;
      headPitch = -.18;
      gaze = .41 * Math.sin(clock * 1.8);
      spread = moving ? .68 + .48 * wave : .53 + .15 * idle;
      reach = -.65;
      swing = .58 * wave;
      footLift = .15;
      break;
    case "SNOW": { // Hunched into the wind, planting one foot deeply on each step.
      const shiver = moving ? 0 : Math.sin(clock * 13) * Math.max(0, Math.sin(clock * 2.2));
      lift = .12 * arc;
      lean = .29;
      tilt = moving ? .15 * wave : .045 * shiver;
      headPitch = .08;
      headTilt = .055 * shiver;
      spread = .04;
      reach = -.99;
      swing = .18 * wave;
      footLift = .31;
      const exhale = (clock % 2.6) / 1.1;
      if (!reduced && exhale < 1) {
        j.breath.visible = true;
        j.breath.position.set(.055 * exhale, -.1 + .15 * exhale, .49 + .52 * exhale);
        j.breath.scale.setScalar(.035 + .105 * exhale);
        (j.breath.material as T.MeshBasicMaterial).opacity = .67 * Math.sin(Math.PI * exhale);
      }
      break;
    }
    case "VOLCANO": { // Gently shift off the hot foot while idle, then spring clear of the rock.
      const hotStep = moving ? wave : Math.sin(clock * 4.3);
      lift = moving ? .72 * arc : Math.abs(hotStep) * .055;
      tilt = hotStep * .17;
      lean = -.10 * arc;
      headPitch = .11 + .12 * arc;
      spread = .57 + .86 * arc;
      swing = -.47 * hotStep;
      footLift = .25;
      break;
    }
    case "SKY_KINGDOM":
      lift = .17 + (reduced ? 0 : .075 * Math.sin(clock * 2.7)) + .31 * arc;
      tilt = moving ? -.19 * wave : idle * .095;
      lean = -.09;
      headPitch = -.12;
      spread = 1.38 + .10 * idle;
      reach = -.22;
      swing = .19 * wave;
      turn = .11 * idle;
      footLift = .09;
      break;
  }
  if (moving) {
    const travelYaw = gait.heading ?? (gait.direction < 0 ? -1 : 1) * .7;
    turn += Math.sin(travelYaw) * .79 * arc;
  }
  rig.position.y = lift;
  rig.rotation.set(lean, turn, tilt, "YXZ");
  j.head.rotation.set(headPitch, gaze, headTilt);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    const raisedArm = i === 1 && shadeEyes;
    j.arms[i].rotation.set(raisedArm ? -2.32 : reach + side * swing, raisedArm ? -.39 : 0,
      side * (raisedArm ? .38 : spread));
    const step = biome === "VOLCANO" && !moving && !reduced ? Math.sin(clock * 4.3) : wave;
    j.feet[i].position.y = .15 + Math.max(0, side * step) * footLift;
    j.feet[i].rotation.x = -side * step * .36;
  }
}
