// Browser entry for the offline capture. No part of this module ships in the game bundle.
import * as T from "three";
import { createChaosRenderer } from "../client/src/world";
import { STANDARD_BOARD } from "../shared/board";
import type { BiomeId, WorldViewModel } from "../shared/renderer-contract";

type Region = BiomeId | "overview";
declare global {
  interface Window { bakeClimbMap(id: Region): Promise<{image:string;matrix:number[]}> }
}
let stage: { gl: T.WebGLRenderer; scene: T.Scene; camera: T.Camera } | undefined;
T.Scene.prototype.onAfterRender = function(gl, scene, camera) {
  stage = { gl, scene, camera };
};
const world = createChaosRenderer();
await world.mount(document.getElementById("world")!, { assetBaseUrl:"/assets/world/",
  reducedMotion:true, quality:"HIGH", onEvent(event) { if (event.type === "WORLD_ERROR") throw Error(event.message); } });
world.resize(1600, 900, 1);
const frame = () => new Promise(requestAnimationFrame);
let revision = 0;
window.bakeClimbMap = async (region) => {
  const overview = region === "overview";
  const indexes = STANDARD_BOARD.positions.flatMap((p,i) => overview || p.biome === region ? [i] : []);
  const tileIndex = indexes[Math.floor(indexes.length / 2)];
  const team = {id:"capture", name:"Capture", color:"#7cff4f", mascotId:"lime", tileIndex};
  const model: WorldViewModel = { revision:++revision, phase:overview ? "LOBBY" : "TURN", board:STANDARD_BOARD,
    activeTeamId:overview ? null : team.id, teams:overview ? [] : [team], winnerId:null, landingTier:null };
  world.setViewModel(model);
  await world.dispatch(overview ? {type:"RESET_CAMERA", commandId:"capture-"+revision} :
    {type:"FOCUS_TILE", tileIndex, commandId:"capture-"+revision});
  await frame(); await frame();
  if (!stage) throw Error("Scene unavailable");
  const {gl, scene} = stage;
  // Maps use the same terrain and regional lighting, viewed from a steeper angle so
  // the whole local trail and its numbers fit to the left of the TV instructions.
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 340);
  const regionPoints = indexes.map(i => {
    const p = STANDARD_BOARD.positions[i];
    return new T.Vector3(p.x, p.y, p.z);
  });
  const target = new T.Box3().setFromPoints(regionPoints).getCenter(new T.Vector3());
  camera.position.copy(target).add(overview ? new T.Vector3(14,72,66) : new T.Vector3(6,24,27));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const xy = indexes.map(i => {
    const p = STANDARD_BOARD.positions[i];
    return new T.Vector3(p.x,p.y,p.z).applyMatrix4(camera.matrixWorldInverse);
  });
  const bounds = new T.Box3().setFromPoints(xy);
  const aspect = 16 / 9;
  const spanY = Math.max((bounds.max.x-bounds.min.x+3) / (.47 * aspect), (bounds.max.y-bounds.min.y+2)/.56, 10);
  const spanX = spanY * aspect;
  const center = bounds.getCenter(new T.Vector3());
  camera.zoom = 1;
  camera.left = center.x - spanX * .30; camera.right = camera.left + spanX;
  camera.top = center.y + spanY * .46; camera.bottom = camera.top - spanY;
  camera.updateProjectionMatrix();
  const hidden: T.Object3D[] = [];
  scene.traverse(o => {
    if (["route-pads", "active-halo", "team-pawn"].includes(o.name) && o.visible) {
      hidden.push(o); o.visible = false;
    }
  });
  gl.render(scene, camera);
  const image = gl.domElement.toDataURL("image/webp", .86);
  hidden.forEach(o => { o.visible = true; });
  const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  return { image, matrix:[vp[0],vp[4],vp[8],vp[12],vp[1],vp[5],vp[9],vp[13]].map(v => Number(v.toFixed(8))) };
};
