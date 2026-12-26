import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import {triangles} from './fish-geometry.mjs';

export async function loadCatalog() {
  const response = await fetch(new URL('./fish-models.json?v=9', import.meta.url));
  if (!response.ok) throw Error('Fish catalog unavailable');
  return response.json();
}

export function lightScene(scene) {
  scene.add(new THREE.HemisphereLight(0xf8fbff, 0xb2c5de, 1.75));
  const sun = new THREE.DirectionalLight(0xffffff, 1.65);
  sun.position.set(12, 18, 14);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xceeaff, 0.65);
  rim.position.set(-14, -6, -12);
  scene.add(rim);
}

const cache = new WeakMap();
export function fishModel(parts) {
  if (!cache.has(parts) && parts.some(p=>p.joint) && parts.length>1) cache.set(parts,jointedFish(parts));
  if (!cache.has(parts)) {
    const {positions, colors} = triangles(parts);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const rgb = new Float32Array(positions.length);
    const color = new THREE.Color();
    colors.forEach((hex,i) => {
      color.setHex(parseInt(hex,16));
      for (let k=0;k<3;k++) color.toArray(rgb,9*i+3*k);
    });
    geometry.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    geometry.computeVertexNormals();
    geometry.center();
    geometry.computeBoundingSphere();
    cache.set(parts,new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
      vertexColors:true, roughness:0.85, side:THREE.DoubleSide
    })));
  }
  return cache.get(parts);
}

// A single depth buffer shared by all Zones cards, including mobile.
let preview;
function createPreview() {
  const renderer = new THREE.WebGLRenderer({alpha:true,antialias:true});
  const scene = new THREE.Scene();
  lightScene(scene);
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0.01,10);
  camera.position.z = 3;
  return (canvas,parts,yaw,pitch,zoom) => {
    const model = fishModel(parts);
    const aspect = canvas.width/canvas.height;
    model.rotation.set(pitch,yaw,0,'YXZ');
    model.scale.setScalar(0.94*zoom/(model.userData.radius ?? model.geometry.boundingSphere.radius));
    swim(model,performance.now()/1000);
    scene.add(model);
    camera.left = -aspect;
    camera.right = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(canvas.width,canvas.height,false);
    renderer.render(scene,camera);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(renderer.domElement,0,0);
    scene.remove(model);
  };
}

export function attach(canvas,parts) {
  preview ??= createPreview();
  canvas.width = 204;
  canvas.height = 150;
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  canvas.title = 'Drag to rotate · Scroll or pinch to zoom · Double-click to reset';
  let yaw=0.25,pitch=-0.08,zoom=1;
  const draw=()=>preview(canvas,parts,yaw,pitch,zoom);
  const scale=factor=>{ zoom=Math.min(4,Math.max(0.6,zoom*factor)); draw(); };
  const points=new Map();
  const distance=()=>{
    const [a,b]=points.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  };
  canvas.onmousedown=e=>e.preventDefault(); // Avoid dragging the parent pool card.
  canvas.onpointerdown=e=>{
    e.stopPropagation();
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,e);
  };
  canvas.onlostpointercapture=e=>points.delete(e.pointerId);
  canvas.onpointermove=e=>{
    const prev=points.get(e.pointerId);
    if (!prev) return;
    const before=points.size===2 && distance();
    points.set(e.pointerId,e);
    if (before) return scale(distance()/before);
    yaw+=(e.clientX-prev.clientX)*0.03;
    pitch=Math.max(-1.5,Math.min(1.5,pitch+(e.clientY-prev.clientY)*0.025));
    draw();
  };
  canvas.onwheel=e=>{e.preventDefault();scale(Math.exp(-e.deltaY*0.002));};
  canvas.ondblclick=()=>{yaw=0.25;pitch=-0.08;zoom=1;draw();};
  canvas.onkeydown=e=>{if(e.key==='+'||e.key==='-') scale(e.key==='+'?1.2:1/1.2);};
  draw();
}

// The dome needs its own transparent draw pass. Each moving component
// rotates about its Blender joint, in the same coordinate system as Studio.
function jointedFish(parts) {
  const group = new THREE.Group();
  for (const part of parts) {
    const mesh = fishModel([part]);
    const center = new THREE.Vector3(...part.frame.slice(0,3));
    mesh.name = part.name;
    if (part.opacity < 1) {
      Object.assign(mesh.material, {transparent:true, opacity:part.opacity,
        depthWrite:false, side:THREE.FrontSide});
      mesh.renderOrder = 1;
    }
    if (part.joint) {
      const joint = new THREE.Group();
      joint.position.fromArray(part.joint);
      joint.name = part.name;
      mesh.position.copy(center).sub(joint.position);
      joint.add(mesh);
      group.add(joint);
    } else {
      mesh.position.copy(center);
      group.add(mesh);
    }
  }
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  for (const child of group.children) child.position.sub(center);
  group.userData.radius = box.getBoundingSphere(new THREE.Sphere()).radius;
  return group;
}

export function swim(model, seconds) {
  if (!model?.userData.radius) return;
  const t = seconds*Math.PI/2;
  for (const joint of model.children) {
    if (!joint.isGroup) continue;
    const side = joint.name.endsWith('_L') ? -1 : 1;
    if (joint.name.startsWith('Tail')) joint.rotation.y = .29*Math.sin(3*t-.92);
    else if (joint.name.startsWith('Pectoral')) {
      joint.rotation.set(side*.14*Math.sin(4*t),side*.13*Math.sin(4*t),-.08*Math.cos(4*t));
    } else if (joint.name.startsWith('Pelvic')) joint.rotation.x = side*.10*Math.sin(4*t-.5);
    else joint.rotation.z = -.095*Math.sin(t)-.025*Math.sin(2*t);
  }
}
