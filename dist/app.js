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
const quality={low:{pixel:1,antialias:false,env:false,exposure:.88},medium:{pixel:Math.min(device.dpr,1.25),antialias:false,env:true,exposure:.94},high:{pixel:Math.min(device.dpr,1.8),antialias:true,env:true,exposure:.98}}[tier];

const scene=new THREE.Scene();
scene.background=new THREE.Color('#101514');
const renderer=new THREE.WebGLRenderer({canvas,antialias:quality.antialias,powerPreference:'high-performance',stencil:false,depth:true,preserveDrawingBuffer:false});
const maxTexture=renderer.capabilities.maxTextureSize||4096;
if(maxTexture<4096&&tier==='high')tier='medium';
renderer.setPixelRatio(quality.pixel); renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=quality.exposure;
if(tier!=='low'){renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap}

const camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,.05,300);
const hemi=new THREE.HemisphereLight('#f2e7d7','#273331',tier==='low'?.42:tier==='medium'?.62:.78); scene.add(hemi);
const key=new THREE.DirectionalLight('#ffe8cc',tier==='low'?.58:tier==='medium'?.82:1.05); key.position.set(12,18,8); key.castShadow=tier==='high'; scene.add(key);
if(tier!=='low'){const fill=new THREE.DirectionalLight('#b8d2df',.28);fill.position.set(-14,9,-12);scene.add(fill)}
if(quality.env){const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;pmrem.dispose()}
const draco=new DRACOLoader(); draco.setDecoderPath('./vendor/three/examples/jsm/libs/draco/'); draco.preload();
const loader=new GLTFLoader(); loader.setDRACOLoader(draco);
let model,cameras=[],cameraIndex=0,yaw=0,pitch=-.02,loaded=false,running=false;
const keys=new Set(),clock=new THREE.Clock(),joy={x:0,y:0};
const bounds={minX:1.2,maxX:29.4,minZ:.8,maxZ:18.6,eyeY:1.62};
const colliders=[];
const doorNodes=[];
const doorStates=new Map();
const raycaster=new THREE.Raycaster();
const pointer=new THREE.Vector2();

function b2t(p){return new THREE.Vector3(p[0],p[2],-p[1])}
function f2yaw(f){const v=new THREE.Vector3(f[0],f[2],-f[1]);return Math.atan2(-v.x,-v.z)}
function setProgress(v,t){bar.style.width=`${Math.round(v*100)}%`;progressText.textContent=t}
function showToast(t){toast.textContent=t;toast.classList.add('show');clearTimeout(showToast.t);showToast.t=setTimeout(()=>toast.classList.remove('show'),1900)}
function applyView(i){if(!cameras.length)return;cameraIndex=(i+cameras.length)%cameras.length;const c=cameras[cameraIndex];camera.position.copy(b2t(c.position));camera.position.y=bounds.eyeY;yaw=f2yaw(c.forward);pitch=-.04;locationName.textContent=c.name;select.value=String(cameraIndex);showToast(c.name)}
function forward(){return new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw))}
function right(){return new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw))}

// 硬装永远保留。软装只包含可移动家具，杂物只包含小件陈设和生活用品。
const clutterPattern=/提包|随身包|黑色包|便鞋|球鞋|鞋|皮带|卷物|瓶|花瓶|花器|花束|盆栽|绿植|红枝|莲纹|果碟|水壶|水罐|玻璃杯|小杯|碗|盘|勺|清洁剂|洗护|洗涤剂|洗衣液|洗漱品|吹风机|纸篮|纸袋|纸箱|垃圾桶|收纳篮|收纳盒|红柄|锅具|煎锅|锅盖|调理盆|备餐碟|香料|小家电|遥控|黑袋|长毛绒|玩具|体重秤|饰品格|座钟|相框|挂画|画框|挂钟|陈设|摆件|雕塑|音箱|雨伞|伞架|抹布|晾挂物|瓶罐|小摆件|粉花瓶|青花瓶|红漆边柜 · 粉花瓶|水点和软管|绕管盘|叠巾|书籍|书本|洗护/;
const furniturePattern=/沙发|白色双人床|深色床架|床头柜|床尾凳|床品|羽被|软枕|床架|床垫|书桌|餐桌|餐椅|书桌椅|椅|躺椅|脚凳|皮墩|圆几|茶几|边几|方几|低几|圆石桌|凳|编织方凳|编织圆凳|低椅|落地帘|窗帘|帘|靠垫|织纹靠垫|衣架|衣帽架|晾衣架|折叠晾衣架|挂衣及叠放|床头浅木护墙/;
const doorPattern=/(门扇|双扇门|入口门|次卧门|服务门|移门|滑门|折门|玻璃门|西门$|东门$|过道口双扇)/;
const doorFramePattern=/(门套|门垛|门框|门樘|门口|门侧|门边|门上|门外|门厅|门廊|门联|门锁|把手|过门石)/;
const floorCeilingPattern=/(地|铺地|楼板|平顶|顶面|吊顶|天花|风口|嵌灯|筒灯|射灯|灯|窗|玻璃|幕墙|整窗|围护|镜|镜面|镜背|顶镜|台面|石材|柜墙|柜背|墙|柱|梁|检修口|门套|门垛|门框|门樘|背板|饰面|固定扇|墙槽|包面)/;
function category(name){if(clutterPattern.test(name))return 'clutter';if(furniturePattern.test(name))return 'furniture';return 'hard'}
function isDoor(name){return doorPattern.test(name)&&!doorFramePattern.test(name)}
function isCollisionWall(name){if(category(name)!=='hard'||isDoor(name))return false;if(floorCeilingPattern.test(name)&&!/(墙|柱|梁|门套|门垛|门框|门樘|柜墙|背板|围护|幕墙|侧墙|端墙|垛)/.test(name))return false;return /(墙|柱|梁|门套|门垛|门框|门樘|柜墙|背板|围护|幕墙|侧墙|端墙|垛|高柜|固定玻璃)/.test(name)}
function addCollider(o){const box=new THREE.Box3().setFromObject(o);if(!Number.isFinite(box.min.x)||box.max.y<.25||box.min.y>2.45)return;if(box.max.y-box.min.y<.25)return;const pad=.16;colliders.push({minX:box.min.x-pad,maxX:box.max.x+pad,minZ:box.min.z-pad,maxZ:box.max.z+pad})}
function blocked(pos){const radius=.28;return colliders.some(c=>pos.x>c.minX-radius&&pos.x<c.maxX+radius&&pos.z>c.minZ-radius&&pos.z<c.maxZ+radius)}
function move(dt){if(!loaded)return;let x=0,z=0;if(keys.has('KeyW')||keys.has('ArrowUp'))z+=1;if(keys.has('KeyS')||keys.has('ArrowDown'))z-=1;if(keys.has('KeyA')||keys.has('ArrowLeft'))x-=1;if(keys.has('KeyD')||keys.has('ArrowRight'))x+=1;x+=joy.x;z+=joy.y;if(!x&&!z)return;const v=new THREE.Vector3();v.addScaledVector(right(),x);v.addScaledVector(forward(),z);if(v.lengthSq()>1)v.normalize();const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')||running?3.6:2.0)*dt;const next=new THREE.Vector3(THREE.MathUtils.clamp(camera.position.x+v.x*speed,bounds.minX,bounds.maxX),bounds.eyeY,THREE.MathUtils.clamp(camera.position.z+v.z*speed,bounds.minZ,bounds.maxZ));const xOnly=new THREE.Vector3(next.x,camera.position.y,camera.position.z);const zOnly=new THREE.Vector3(camera.position.x,camera.position.y,next.z);if(!blocked(next)){camera.position.copy(next)}else{if(!blocked(xOnly))camera.position.x=xOnly.x;if(!blocked(zOnly))camera.position.z=zOnly.z}camera.position.y=bounds.eyeY}
function aim(){camera.rotation.order='YXZ';camera.rotation.y=yaw;camera.rotation.x=pitch}
function onResize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
addEventListener('resize',onResize);
addEventListener('keydown',e=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault()});addEventListener('keyup',e=>keys.delete(e.code));
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){yaw-=e.movementX*.0024;pitch=THREE.MathUtils.clamp(pitch-e.movementY*.0024,-1.25,1.25)}});
document.addEventListener('contextmenu',e=>{if(e.target===canvas){e.preventDefault();document.exitPointerLock?.()}});

function toggleDoorAt(e){const rect=canvas.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(doorNodes,true)[0];if(!hit)return false;let obj=hit.object;while(obj.parent&&!doorNodes.includes(obj))obj=obj.parent;if(!doorNodes.includes(obj))obj=hit.object;const state=doorStates.get(obj)||{open:false,from:obj.rotation.y,to:obj.rotation.y,t:1};state.open=!state.open;state.from=obj.rotation.y;state.to=state.from+(state.open?Math.PI/2:-Math.PI/2);state.t=0;doorStates.set(obj,state);showToast(state.open?'门已打开':'门已关闭');return true}
function animateDoors(dt){for(const [obj,state] of doorStates){if(state.t>=1)continue;state.t=Math.min(1,state.t+dt*3);const e=state.t*state.t*(3-2*state.t);obj.rotation.y=THREE.MathUtils.lerp(state.from,state.to,e)}}
canvas.addEventListener('pointerdown',e=>{if(innerWidth>720&&e.button===0&&document.pointerLockElement!==canvas){if(toggleDoorAt(e))return;if(canvas.requestPointerLock)canvas.requestPointerLock()}});

const runButton=document.querySelector('#runBtn');
runButton.addEventListener('pointerdown',e=>{running=true;e.currentTarget.classList.add('active')});
['pointerup','pointercancel','pointerleave'].forEach(n=>runButton.addEventListener(n,e=>{running=false;e.currentTarget.classList.remove('active')}));
const joyEl=document.querySelector('#joystick'),stick=document.querySelector('#stick');let joyPointer=null;
function setJoy(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const d=Math.hypot(dx,dy),m=Math.min(43,d);if(d){dx=dx/d*m;dy=dy/d*m}stick.style.transform=`translate(${dx}px,${dy}px)`;joy.x=dx/43;joy.y=-dy/43}
joyEl.addEventListener('pointerdown',e=>{joyPointer=e.pointerId;joyEl.setPointerCapture(e.pointerId);setJoy(e)});joyEl.addEventListener('pointermove',e=>{if(e.pointerId===joyPointer)setJoy(e)});['pointerup','pointercancel'].forEach(n=>joyEl.addEventListener(n,()=>{joyPointer=null;joy.x=joy.y=0;stick.style.transform='translate(0,0)'}));
let lookPointer=null,lastTouch=null;
canvas.addEventListener('pointerdown',e=>{if(innerWidth<=720&&e.clientX>innerWidth*.38){lookPointer=e.pointerId;lastTouch={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)}});
canvas.addEventListener('pointermove',e=>{if(e.pointerId===lookPointer&&lastTouch){const dx=e.clientX-lastTouch.x,dy=e.clientY-lastTouch.y;lastTouch={x:e.clientX,y:e.clientY};yaw-=dx*.006;pitch=THREE.MathUtils.clamp(pitch-dy*.006,-1.25,1.25)}});
['pointerup','pointercancel'].forEach(n=>canvas.addEventListener(n,()=>{lookPointer=null;lastTouch=null}));

function render(){requestAnimationFrame(render);const dt=Math.min(clock.getDelta(),.05);move(dt);animateDoors(dt);aim();renderer.render(scene,camera)}
function updateVisibility(){
  if(!model)return;
  const hideClutter=document.querySelector('#hideClutter')?.checked;
  const hideFurniture=document.querySelector('#hideFurniture')?.checked;
  model.traverse(o=>{
    if(!o.isMesh)return;
    const c=category(o.name||'');
    o.visible=c==='hard'||(!(hideClutter&&c==='clutter')&&!(hideFurniture&&c==='furniture'));
  });
  showToast(hideClutter||hideFurniture?'已按分类隐藏可选构件':'已显示全部构件');
}
function applyMaterials(){model.traverse(o=>{if(!o.isMesh)return;o.frustumCulled=true;const n=o.name||'';const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{if(!m)return;const mirror=/(镜|茶镜|灰玻|黑镜|反射)/.test(n);const glass=/(玻璃|幕墙|固定扇|长虹)/.test(n);m.envMapIntensity=mirror?(tier==='high'?1.35:1.05):(tier==='high'?0.82:tier==='medium'?.62:.35);if(mirror){if('metalness' in m)m.metalness=Math.max(m.metalness||0,.55);if('roughness' in m)m.roughness=Math.min(m.roughness||.35,.22)}if(glass){if('roughness' in m)m.roughness=Math.min(m.roughness||.18,.12);if('metalness' in m)m.metalness=Math.min(m.metalness||0,.2)}if(tier==='low'){if('roughness' in m)m.roughness=Math.max(m.roughness||.5,.28);if('metalness' in m)m.metalness=Math.min(m.metalness||0,.75)}if(m.transparent)m.depthWrite=true})})}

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
    model=gltf.scene;scene.add(model);model.updateMatrixWorld(true);
    model.traverse(o=>{if(!o.isMesh)return;const n=o.name||'';if(isDoor(n))doorNodes.push(o);if(isCollisionWall(n))addCollider(o)});
    applyMaterials();
    setProgress(1,'完成');applyView(0);loaded=true;setTimeout(()=>loading.remove(),350);showToast(`${tier==='high'?'高画质':tier==='medium'?'均衡画质':'流畅画质'}已启用 · 墙面碰撞已开启`);
  }catch(err){console.error(err);progressText.textContent='模型载入失败，请刷新重试';showToast('载入失败')}
}
document.querySelector('#hideClutter').addEventListener('change',updateVisibility);document.querySelector('#hideFurniture').addEventListener('change',updateVisibility);document.querySelector('#helpBtn').onclick=()=>document.querySelector('#helpPanel').hidden=false;document.querySelector('#closeHelp').onclick=()=>document.querySelector('#helpPanel').hidden=true;document.querySelector('#fullscreenBtn').onclick=()=>{const doc=document;const root=document.documentElement;if(!doc.fullscreenElement&&!doc.webkitFullscreenElement){(root.requestFullscreen||root.webkitRequestFullscreen)?.call(root)}else{(doc.exitFullscreen||doc.webkitExitFullscreen)?.call(doc)}};
start();render();
