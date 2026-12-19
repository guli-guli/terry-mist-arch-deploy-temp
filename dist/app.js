import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const canvas=document.querySelector('#viewport');
const loading=document.querySelector('#loading');
const bar=document.querySelector('#progressBar');
const progressText=document.querySelector('#progressText');
const locationName=document.querySelector('#locationName');
const select=document.querySelector('#cameraSelect');
const toast=document.querySelector('#toast');

const device={
  mobile:matchMedia('(pointer:coarse)').matches || innerWidth<=720,
  cores:navigator.hardwareConcurrency||4,
  memory:navigator.deviceMemory||4,
  dpr:devicePixelRatio||1,
  saveData:Boolean(navigator.connection?.saveData)
};
let tier=device.saveData||device.memory<=2||device.cores<=2?'low':device.mobile&&device.memory<6?'medium':device.memory>=8&&device.cores>=8?'high':'medium';
const quality={low:{pixel:1,antialias:false,env:false,exposure:1.0},medium:{pixel:Math.min(device.dpr,1.25),antialias:false,env:true,exposure:1.03},high:{pixel:Math.min(device.dpr,1.8),antialias:true,env:true,exposure:1.06}}[tier];

const scene=new THREE.Scene();
scene.background=new THREE.Color('#101514');
const renderer=new THREE.WebGLRenderer({canvas,antialias:quality.antialias,powerPreference:'high-performance',stencil:false,depth:true});
const maxTexture=renderer.capabilities.maxTextureSize||4096;
if(maxTexture<4096&&tier==='high')tier='medium';
renderer.setPixelRatio(quality.pixel); renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=quality.exposure;

const camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,.05,300);
const hemi=new THREE.HemisphereLight('#f4eadb','#2a3837',tier==='low'?.95:1.5); scene.add(hemi);
const key=new THREE.DirectionalLight('#fff3df',tier==='low'?1.25:2.0); key.position.set(12,18,8); scene.add(key);
if(tier!=='low'){const fill=new THREE.DirectionalLight('#c7e0ed',.75);fill.position.set(-14,9,-12);scene.add(fill)}
if(quality.env){const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;pmrem.dispose()}
const draco=new DRACOLoader(); draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'); draco.preload();
const loader=new GLTFLoader(); loader.setDRACOLoader(draco);
let model,cameras=[],cameraIndex=0,yaw=0,pitch=-.02,loaded=false,running=false;
const keys=new Set(),clock=new THREE.Clock(),joy={x:0,y:0};
const bounds={minX:1.2,maxX:29.4,minZ:.8,maxZ:18.6,eyeY:1.62};

function b2t(p){return new THREE.Vector3(p[0],p[2],-p[1])}
function f2yaw(f){const v=new THREE.Vector3(f[0],f[2],-f[1]);return Math.atan2(-v.x,-v.z)}
function setProgress(v,t){bar.style.width=`${Math.round(v*100)}%`;progressText.textContent=t}
function showToast(t){toast.textContent=t;toast.classList.add('show');clearTimeout(showToast.t);showToast.t=setTimeout(()=>toast.classList.remove('show'),1900)}
function applyView(i){if(!cameras.length)return;cameraIndex=(i+cameras.length)%cameras.length;const c=cameras[cameraIndex];camera.position.copy(b2t(c.position));camera.position.y=bounds.eyeY;yaw=f2yaw(c.forward);pitch=-.04;locationName.textContent=c.name;select.value=String(cameraIndex);showToast(c.name)}
function forward(){return new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw))}
function right(){return new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw))}
function move(dt){if(!loaded)return;let x=0,z=0;if(keys.has('KeyW')||keys.has('ArrowUp'))z+=1;if(keys.has('KeyS')||keys.has('ArrowDown'))z-=1;if(keys.has('KeyA')||keys.has('ArrowLeft'))x-=1;if(keys.has('KeyD')||keys.has('ArrowRight'))x+=1;x+=joy.x;z+=joy.y;if(!x&&!z)return;const v=new THREE.Vector3();v.addScaledVector(right(),x);v.addScaledVector(forward(),z);if(v.lengthSq()>1)v.normalize();const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')||running?3.6:2.0)*dt;camera.position.x=THREE.MathUtils.clamp(camera.position.x+v.x*speed,bounds.minX,bounds.maxX);camera.position.z=THREE.MathUtils.clamp(camera.position.z+v.z*speed,bounds.minZ,bounds.maxZ);camera.position.y=bounds.eyeY}
function aim(){camera.rotation.order='YXZ';camera.rotation.y=yaw;camera.rotation.x=pitch}
function onResize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
addEventListener('resize',onResize);
addEventListener('keydown',e=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault()});addEventListener('keyup',e=>keys.delete(e.code));
canvas.addEventListener('click',()=>{if(innerWidth>720&&canvas.requestPointerLock)canvas.requestPointerLock()});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){yaw-=e.movementX*.0024;pitch=THREE.MathUtils.clamp(pitch-e.movementY*.0024,-1.25,1.25)}});

const runButton=document.querySelector('#runBtn');
runButton.addEventListener('pointerdown',e=>{running=true;e.currentTarget.classList.add('active')});
['pointerup','pointercancel','pointerleave'].forEach(n=>runButton.addEventListener(n,e=>{running=false;e.currentTarget.classList.remove('active')}));
const joyEl=document.querySelector('#joystick'),stick=document.querySelector('#stick');let joyPointer=null;
function setJoy(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const d=Math.hypot(dx,dy),m=Math.min(38,d);if(d){dx=dx/d*m;dy=dy/d*m}stick.style.transform=`translate(${dx}px,${dy}px)`;joy.x=dx/38;joy.y=-dy/38}
joyEl.addEventListener('pointerdown',e=>{joyPointer=e.pointerId;joyEl.setPointerCapture(e.pointerId);setJoy(e)});joyEl.addEventListener('pointermove',e=>{if(e.pointerId===joyPointer)setJoy(e)});['pointerup','pointercancel'].forEach(n=>joyEl.addEventListener(n,()=>{joyPointer=null;joy.x=joy.y=0;stick.style.transform='translate(0,0)'}));
let lookPointer=null,lastTouch=null;
canvas.addEventListener('pointerdown',e=>{if(innerWidth<=720&&e.clientX>innerWidth*.38){lookPointer=e.pointerId;lastTouch={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)}});
canvas.addEventListener('pointermove',e=>{if(e.pointerId===lookPointer&&lastTouch){const dx=e.clientX-lastTouch.x,dy=e.clientY-lastTouch.y;lastTouch={x:e.clientX,y:e.clientY};yaw-=dx*.006;pitch=THREE.MathUtils.clamp(pitch-dy*.006,-1.25,1.25)}});
['pointerup','pointercancel'].forEach(n=>canvas.addEventListener(n,()=>{lookPointer=null;lastTouch=null}));

function render(){requestAnimationFrame(render);const dt=Math.min(clock.getDelta(),.05);move(dt);aim();renderer.render(scene,camera)}
const clutterPattern=/提包|鞋|衣|叠|洗护|瓶|盆栽|绿植|花器|书籍|书本|遥控|黑袋|纸篮|刷具|水景|抱枕|寝具|羽被|衣架|晾衣|折梯|体重秤|饰品格|皮带|卷物|器皿|相框|挂画|红枝|莲纹/;
const furniturePattern=/沙发|床|椅|桌|柜|书架|茶几|餐边柜|躺椅|脚凳|衣帽架|浴缸|马桶|洗衣机|冰箱|灶台|橱柜|边几|圆几|台盆|座便/;
function updateVisibility(){if(!model)return;const a=document.querySelector('#hideClutter')?.checked,b=document.querySelector('#hideFurniture')?.checked;model.traverse(o=>{if(!o.isMesh)return;const n=o.name||'';o.visible=!(a&&clutterPattern.test(n))&&!(b&&furniturePattern.test(n))});showToast(a||b?'已按开关隐藏部分构件':'已显示全部构件')}

async function start(){
  try{
    setProgress(.08,'识别设备性能');
    const badge=document.querySelector('.brand small');
    if(badge)badge.textContent=`R03 可行走模型 · ${tier==='high'?'高画质':tier==='medium'?'均衡画质':'流畅画质'}`;
    setProgress(.15,'载入机位');
    cameras=await fetch('./assets/cameras.json').then(r=>r.json());
    cameras.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
    select.innerHTML=cameras.map((c,i)=>`<option value="${i}">${c.name}</option>`).join('');
    select.addEventListener('change',e=>applyView(+e.target.value));
    document.querySelector('#prevBtn').onclick=()=>applyView(cameraIndex-1);document.querySelector('#nextBtn').onclick=()=>applyView(cameraIndex+1);
    document.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>{const i=cameras.findIndex(c=>c.name.includes(b.dataset.room));if(i>=0)applyView(i)});
    setProgress(.24,'载入三维构件');
    const asset=tier==='low'?'./assets/34A_R03_web_low.glb':'./assets/34A_R03_web.glb';
    const gltf=await new Promise((resolve,reject)=>loader.load(asset,resolve,ev=>{if(ev.total)setProgress(.24+ev.loaded/ev.total*.70,'载入三维构件')},reject));
    model=gltf.scene;scene.add(model);
    model.traverse(o=>{if(!o.isMesh)return;o.frustumCulled=true;const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{if(!m)return;m.envMapIntensity=tier==='high'?1.15:tier==='medium'?.8:.35;if(tier==='low'){if('roughness' in m)m.roughness=Math.max(m.roughness||.5,.28);if('metalness' in m)m.metalness=Math.min(m.metalness||0,.75)}if(m.transparent)m.depthWrite=true})});
    setProgress(1,'完成');applyView(0);loaded=true;setTimeout(()=>loading.remove(),350);showToast(`${tier==='high'?'高画质':tier==='medium'?'均衡画质':'流畅画质'}已启用`);
  }catch(err){console.error(err);progressText.textContent='模型载入失败，请刷新重试';showToast('载入失败')}
}
document.querySelector('#hideClutter').addEventListener('change',updateVisibility);document.querySelector('#hideFurniture').addEventListener('change',updateVisibility);document.querySelector('#helpBtn').onclick=()=>document.querySelector('#helpPanel').hidden=false;document.querySelector('#closeHelp').onclick=()=>document.querySelector('#helpPanel').hidden=true;document.querySelector('#fullscreenBtn').onclick=()=>document.documentElement.requestFullscreen?.();
start();render();
