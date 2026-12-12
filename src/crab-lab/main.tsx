import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import * as THREE from 'three';
import {BoidSimulation4D} from '../simulation/boids4D';
import {MicroFaunaSimulation,getSandBedHeight} from '../simulation/microFauna';
import {MicroFaunaRenderer} from '../rendering/microFaunaRender';
import type {MicroFaunaEntity} from '../types';
import type {CrabSolverChainTelemetry} from '../articulation/CrabDlsIKSolver';
import './style.css';

type LabLeg={side:number;pairIndex:number;chainName:string;target:THREE.Object3D;footTipGroup:THREE.Object3D;coxaGroup:THREE.Object3D};
type LabRig={legs:LabLeg[];solver:{lastFrameTelemetry:CrabSolverChainTelemetry[]}};
type LabNode={group:THREE.Group;crabArticulation?:LabRig};
type LabRuntime={scene:THREE.Scene;camera:THREE.PerspectiveCamera;webgl:THREE.WebGLRenderer;micro:MicroFaunaRenderer;sim:MicroFaunaSimulation;entity:MicroFaunaEntity;rig:LabRig;nodes:Map<string,LabNode>;targetMark:THREE.Mesh;tipMark:THREE.Mesh;errorLine:THREE.Line;restoreRandom:()=>void;};

function createRuntime(canvas:HTMLCanvasElement):LabRuntime{
 const originalRandom=Math.random;let seed=41027;
 Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 const boid=new BoidSimulation4D(41027);boid.obstacles=[];boid.extraObstacles=[];boid.boids.length=0;boid.foodPellets.length=0;
 const flora={width:512,height:256,cleanRadius:()=>undefined} as never;
 const sim=new MicroFaunaSimulation(boid,flora);
 sim.setPopulationCounts({crabs:2,snails:0,shrimp:0,medusae:0});
 const entity=sim.entities.find(item=>item.species==='shore_crab')!;
 // The specimen is the first shore crab from the deterministic two-crab
 // fixture used by crab_locomotion_spec.test.ts. Keep the second crab in the
 // simulation so interactions match the harness, but hide its render node.
 entity.state='foraging';entity.stateTimer=30;entity.vx=0.35;entity.vz=-0.16;
 const scene=new THREE.Scene();scene.background=new THREE.Color('#07131d');
 scene.add(new THREE.HemisphereLight(0xb9e8ff,0x15232b,2.1));
 const key=new THREE.DirectionalLight(0xffe0b2,3.2);key.position.set(3,-0.46,5);key.target.position.set(0,-6.46,0);scene.add(key,key.target);
 const fill=new THREE.DirectionalLight(0x3c9fc1,1.4);fill.position.set(-5,-4.46,-4);fill.target.position.set(0,-6.46,0);scene.add(fill,fill.target);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.MeshStandardMaterial({color:0x172b32,roughness:0.92}));floor.rotation.x=-Math.PI/2;floor.position.y=-6.58;scene.add(floor);
 const grid=new THREE.GridHelper(12,24,0x41606a,0x263d45);grid.position.y=-6.575;scene.add(grid);
 const micro=new MicroFaunaRenderer(scene,sim);micro.update(1/60);
 const nodes=(micro as unknown as {nodes:Map<string,LabNode>}).nodes;
 for(const other of sim.entities){if(other.id!==entity.id){const otherNode=nodes.get(other.id);if(otherNode)otherNode.group.visible=false;}}
 const node=nodes.get(entity.id);if(!node?.crabArticulation)throw new Error('Production crab renderer did not create a walking-leg rig.');
 // Keep the renderer in the simulation's authoritative world frame. The
 // terrain sampler returns simulation-space metres; translating this parent
 // without translating terrain queries displaced every requested foothold by
 // exactly 6.46 m while the articulated legs followed the translated body.
 const rig=node.crabArticulation;
 const camera=new THREE.PerspectiveCamera(38,1,0.1,100);camera.position.set(3.6,-3.76,5.8);camera.lookAt(0,-6.26,0);
 const webgl=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});webgl.setPixelRatio(Math.min(devicePixelRatio,2));webgl.shadowMap.enabled=true;webgl.outputColorSpace=THREE.SRGBColorSpace;
 const markerGeo=new THREE.SphereGeometry(0.045,16,12);
 const targetMark=new THREE.Mesh(markerGeo,new THREE.MeshBasicMaterial({color:0x56e6b0}));scene.add(targetMark);
 const tipMark=new THREE.Mesh(markerGeo,new THREE.MeshBasicMaterial({color:0xffb45d}));scene.add(tipMark);
 const errorLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffb45d}));scene.add(errorLine);
 return {scene,camera,webgl,micro,sim,entity,rig,nodes,targetMark,tipMark,errorLine,restoreRandom:()=>{Math.random=originalRandom;}};
}

function Lab(){
 const canvasRef=useRef<HTMLCanvasElement>(null);const runtimeRef=useRef<LabRuntime|null>(null);const [running,setRunning]=useState(true);const [speed,setSpeed]=useState(0.34);const [selected,setSelected]=useState('');const [frame,setFrame]=useState(0);const [snapshot,setSnapshot]=useState<CrabSolverChainTelemetry|null>(null);const [legs,setLegs]=useState<LabLeg[]>([]);const [replayMode,setReplayMode]=useState(false);const [testFrame,setTestFrame]=useState(0);const [legMetrics,setLegMetrics]=useState<Array<{name:string;residual:number;solverResidual:number|null}>>([]);const [calibration,setCalibration]=useState<{bodyY:number;substrateY:number;socketY:number;targetY:number;tipY:number}|null>(null);const runningRef=useRef(running);const speedRef=useRef(speed);const selectedRef=useRef(selected);const replayRef=useRef(replayMode);const replayFrameRef=useRef(0);
 useEffect(()=>{runningRef.current=running;speedRef.current=speed;selectedRef.current=selected;replayRef.current=replayMode;},[running,speed,selected,replayMode]);
 useEffect(()=>{const canvas=canvasRef.current;if(!canvas)return;let raf=0;let last=performance.now();let elapsed=0;
  const rt=createRuntime(canvas);runtimeRef.current=rt;setLegs(rt.rig.legs);setSelected(rt.rig.legs[0]?.chainName??'');
  const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;rt.webgl.setSize(w,h,false);rt.camera.aspect=w/Math.max(1,h);rt.camera.updateProjectionMatrix();};resize();const observer=new ResizeObserver(resize);observer.observe(canvas);
  const draw=(now:number)=>{const dt=Math.min(0.033,(now-last)/1000);last=now;if(runningRef.current){elapsed+=dt;if(replayRef.current){rt.sim.update(1/60);rt.entity.vx=0.35;rt.entity.vz=-0.16;const replayFrame=replayFrameRef.current;rt.entity.crabGaitPhase=replayFrame*Math.PI*2/120;rt.micro.update(1/60);if(replayFrame>=120){setReplayMode(false);replayRef.current=false;}else{replayFrameRef.current=replayFrame+1;}}else{rt.entity.vx=speedRef.current;rt.entity.vz=0;rt.entity.crabGaitPhase=(rt.entity.crabGaitPhase??0)+speedRef.current*dt*17.5;rt.entity.animCycle+=dt*3.5;rt.micro.update(dt);}}
   rt.scene.updateMatrixWorld(true);const leg=rt.rig.legs.find(x=>x.chainName===selectedRef.current)??rt.rig.legs[0];if(leg){const target=leg.target.getWorldPosition(new THREE.Vector3());const tip=leg.footTipGroup.getWorldPosition(new THREE.Vector3());const socket=rt.rig.legs.find(item=>item.chainName===leg.chainName)!.coxaGroup.getWorldPosition(new THREE.Vector3());const body=rt.nodes.get(rt.entity.id)!.group.getWorldPosition(new THREE.Vector3());rt.targetMark.position.copy(target);rt.tipMark.position.copy(tip);rt.errorLine.geometry.dispose();rt.errorLine.geometry=new THREE.BufferGeometry().setFromPoints([target,tip]);const record=rt.rig.solver.lastFrameTelemetry.find(x=>x.name===leg.chainName);if(record&&Math.floor(now/60)%3===0){setSnapshot(record);setCalibration({bodyY:body.y,substrateY:getSandBedHeight(rt.entity.x,rt.entity.z),socketY:socket.y,targetY:target.y,tipY:tip.y});setFrame(v=>v+1);setTestFrame(replayFrameRef.current);setLegMetrics(rt.rig.legs.map(item=>{const actual=item.footTipGroup.getWorldPosition(new THREE.Vector3());const requested=item.target.getWorldPosition(new THREE.Vector3());const trace=rt.rig.solver.lastFrameTelemetry.find(x=>x.name===item.chainName);return{name:item.chainName,residual:actual.distanceTo(requested),solverResidual:trace?.finalResidual??null};}));}}
   rt.webgl.render(rt.scene,rt.camera);raf=requestAnimationFrame(draw);
  };raf=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(raf);observer.disconnect();rt.webgl.dispose();rt.micro.destroy();rt.restoreRandom();runtimeRef.current=null;};
 },[]);
 const currentLeg=legs.find(x=>x.chainName===selected);const current= snapshot;
 const fmt=(n:number)=>Number.isFinite(n)?n.toFixed(4):'—';
 return <main className="lab-shell">
  <header className="topbar"><div className="brand-mark">C<span>·</span>L</div><div><div className="eyebrow">CHRONOS AQUARIUM / MECHANICS DIVISION</div><h1>Crab locomotion laboratory</h1></div><div className="live-state"><i/> LIVE SOLVER TELEMETRY</div></header>
  <section className="intro"><div><div className="eyebrow">SPECIMEN 001 / BRACHYURAN WALKING APPENDAGE</div><h2>Observe the mechanism.<br/><em>Not merely its verdict.</em></h2><p>This page runs the production crab renderer, gait adapter and bounded DLS/QP solver. The target marker, terminal foot and numerical trace below are read from the same live rig on every frame.</p></div><div className="specimen-card"><span>SPECIMEN</span><strong>Pacific sand shore crab</strong><small>Deterministic seed · 41027 · 8 walking legs</small><small>Production chain · 7 frames / 7 DOF</small></div></section>
  <section className="workbench">
   <div className="viewport-panel"><div className="panel-head"><span>01 / LIVE SPECIMEN</span><span>GREEN · TARGET &nbsp; AMBER · ACTUAL TIP</span></div><canvas ref={canvasRef}/><div className="viewport-foot"><span>WORLD SPACE / METRES</span><span>Selected chain: {selected||'initialising'}</span></div></div>
   <aside className="controls-panel"><div className="panel-head">02 / EXPERIMENT CONTROLS</div><label>Walking leg chain<select value={selected} onChange={e=>setSelected(e.target.value)}>{legs.map(l=><option key={l.chainName} value={l.chainName}>{l.side<0?'LEFT':'RIGHT'} · PAIR {l.pairIndex+1} · {l.chainName}</option>)}</select></label><label>Body speed <output>{speed.toFixed(2)} m/s</output><input type="range" min="0" max="0.9" step="0.01" value={speed} onChange={e=>setSpeed(Number(e.target.value))}/></label><button className="run-button" onClick={()=>setRunning(v=>!v)}>{running?'Ⅱ  PAUSE SPECIMEN':'▶  RESUME SPECIMEN'}</button><button className="replay-button" onClick={()=>{replayFrameRef.current=0;setTestFrame(0);setReplayMode(true);setRunning(true);}}>↻  REPLAY 120-FRAME ACCEPTANCE SCENARIO</button><div className="control-note">Acceptance replay follows the deterministic gait loop used by the full-cycle specification: 121 frames, fixed seed 41027, vx 0.35 and vz −0.16.</div><div className="control-note">Pausing freezes gait advancement. The last pose and solver trace remain visible.</div><div className="joint-key"><span><i className="target-dot"/>Target position</span><span><i className="tip-dot"/>Solved foot tip</span><span><i className="error-dot"/>Residual vector</span></div></aside>
  </section>
  <section className="telemetry-grid">
   <article className="telemetry-panel"><div className="panel-head">03 / FOOT-PLACEMENT ERROR <span>LIVE</span></div><div className="metric-big">{current?fmt(current.finalResidual):'—'} <small>m</small></div><div className="metric-sub">Euclidean distance from target to actual terminal dactyl tip</div><div className="metric-pair"><div><span>INITIAL</span><strong>{current?fmt(current.initialResidual):'—'} m</strong></div><div><span>FINAL</span><strong>{current?fmt(current.finalResidual):'—'} m</strong></div></div></article>
   <article className="telemetry-panel"><div className="panel-head">04 / SOLVER CONVERGENCE</div><div className="trace-list">{(current?.iterationResiduals??[]).map((v,i)=><div className="trace-row" key={i}><span>ITER {String(i).padStart(2,'0')}</span><div><i style={{width:`${Math.max(1,Math.min(100,(v/Math.max(0.0001,current?.initialResidual??1))*100))}%`}}/></div><b>{fmt(v)}</b></div>)}</div><div className="metric-sub">Recorded residual after each accepted or rejected DLS iteration</div></article>
   <article className="telemetry-panel"><div className="panel-head">05 / JOINT COORDINATES <span>RADIANS</span></div><div className="joint-table"><div className="joint-row joint-header"><span>DOF</span><span>VALUE</span><span>LOWER</span><span>UPPER</span></div>{(current?.coordinates??[]).map((v,i)=><div className="joint-row" key={i}><span>{['PD','CP','MC','BM','CB','TC polar','TC azimuth'][i]}</span><span>{fmt(v)}</span><span>{fmt(current?.lowerBounds[i]??0)}</span><span>{fmt(current?.upperBounds[i]??0)}</span></div>)}</div><div className="metric-sub">Bounds are solver step bounds for the most recent iteration, not anatomical angle limits.</div></article>
  </section>
  <section className="coordinates-panel"><div className="panel-head">06 / WORLD-SPACE MEASUREMENTS</div><div className="coord-grid">{[['TARGET',current?.target],['INITIAL TIP',current?.initialTip],['FINAL TIP',current?.finalTip]].map(([label,p])=><div key={String(label)}><span>{label}</span><code>{p?(p as number[]).map(fmt).join(' / '):'—'}</code></div>)}</div></section>
  <section className="coordinates-panel"><div className="panel-head">07 / VERTICAL CALIBRATION <span>WORLD Y / METRES</span></div><div className="coord-grid">{[['BODY ROOT',calibration?.bodyY],['SUBSTRATE',calibration?.substrateY],['COXA SOCKET',calibration?.socketY],['TARGET',calibration?.targetY],['FOOT TIP',calibration?.tipY],['TARGET ABOVE SUBSTRATE',calibration?calibration.targetY-calibration.substrateY:undefined]].map(([label,value])=><div key={String(label)}><span>{label}</span><code>{typeof value==='number'?fmt(value)+' m':'—'}</code></div>)}</div><div className="metric-sub">All measurements share the simulation world frame. A target near the substrate should differ from its sampled surface by approximately 0.025 m during stance; swing lift is additional.</div></section>
  <section className="coordinates-panel all-legs"><div className="panel-head">08 / ALL EIGHT FOOT CONTACTS <span>{replayMode?'ACCEPTANCE REPLAY':'LIVE'}</span></div><div className="leg-metrics"><div className="leg-metric header"><span>CHAIN</span><span>TIP → TARGET ERROR</span><span>DLS FINAL RESIDUAL</span></div>{legMetrics.map(item=><div className="leg-metric" key={item.name}><span>{item.name}</span><strong className={item.residual>0.08?'bad':''}>{fmt(item.residual)} m</strong><span>{item.solverResidual===null?'—':fmt(item.solverResidual)+' m'}</span></div>)}</div><div className="metric-sub">Frame {testFrame}/120 during acceptance replay. Tip-to-target error is measured directly from the rendered terminal bone and target Object3D—not inferred from solver success.</div></section><footer><span>LIVE PRODUCTION PATH · CrabArticulationRig → CrabDlsIKSolver → BoundedJacobianQP</span><span>UI samples: {frame}</span></footer>
 </main>;
}
createRoot(document.getElementById('root')!).render(<Lab/>);
