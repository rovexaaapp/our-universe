import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { worlds } from './story';
import { KeepsakeSky } from './keepsake-sky';
import { hiddenMemoryPositions } from './memory-stars';
import { atmosphereHeight, buildOpticalDepth } from './atmosphere';
import { worldVertex, surfaceFragment, airFragment, ringFragment, skyFragment, starFragment, starVertex } from './space-shaders';

const vector = (...axes) => new T.Vector3(...axes);
const uniform = value => ({ value });
const light = vector(-.78, .47, .34).normalize();
const dawn = vector(-.17, .615, -.772).normalize();
const nightLight = vector(-.78,.44,-.46).normalize();
const airProfiles = {
  earth: {rayleigh:[13.3,31,66.5], mie:[34,32,30], brightness:6.7},
  mars: {rayleigh:[14,8,5], mie:[64,37,24], brightness:7.2},
  saturn: {rayleigh:[11.2,15,20], mie:[26,22,18], brightness:3.5},
  jupiter: {rayleigh:[10,13,19], mie:[28,24,21], brightness:2.7},
  venus: {rayleigh:[16,11,6], mie:[38,32,24], brightness:5.2},
  neptune: {rayleigh:[9,21,47], mie:[23,25,31], brightness:5.2},
};
const terrainStrength = {moon:1.0,mars:1.42};
const ringAxis = vector(-.29, .908, .318).normalize();
const colors = [0xe6cba0, 0x99b4e0, 0xe0e4f0].map(value => new T.Color(value));
const sparksPalette = [0xffb854, 0xffe3ad, 0xff9a99, 0xd7afff].map(value => new T.Color(value));

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export class Space {
  constructor(canvas, {onSelect, onStar, onMemory, onReady, onError}) {
    this.canvas = canvas;
    this.onSelect = onSelect;
    this.onStar = onStar;
    this.onMemory = onMemory;
    this.onReady = onReady;
    this.onError = onError;
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.compact = innerWidth < 760 || navigator.hardwareConcurrency < 5;
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#100a1d');
    this.camera = new T.PerspectiveCamera(38, 1, .07, 1300);
    this.renderer = new T.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.textures = new Map();
    this.loader = new T.TextureLoader();
    this.empty = new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    this.empty.needsUpdate = true;
    this.opticalDepth = buildOpticalDepth();
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.rotateSpeed = .5;
    this.controls.zoomSpeed = .7;
    this.controls.maxDistance = 60;
    this.controls.addEventListener('start', () => this.finishLightingTransition());
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.createPipeline();
    this.dial = 'opening';
    this.meshes = new Map();
    this.targets = [];
    this.stars = [];
    this.ray = new T.Raycaster();
    this.handlePointerDown = event => { this.pointer = [event.clientX,event.clientY]; this.trackDust(event); };
    this.handlePointerMove = event => this.trackDust(event);
    // Opening a dialog on pointerup lets the following touch click hit its backdrop.
    this.handleClick = event => this.pick(event);
    this.handleLost = event => { event.preventDefault(); this.onError(); this.dispose(); };
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('click', this.handleClick);
    canvas.addEventListener('pointermove',this.handlePointerMove);
    canvas.addEventListener('webglcontextlost', this.handleLost);
    this.handleResize = () => { this.resize(); };
    window.addEventListener('resize', this.handleResize);
    this.sky();
    this.createStars();
    this.keepsakeSky=new KeepsakeSky(this.scene,this.pixelRatio);
    this.createDiscoveries();
    this.createSunDisc();
    this.resize();
    this.go('opening', true);
    this.frame = requestAnimationFrame(time => this.draw(time));
  }

  createPipeline() {
    if (this.compact) return;
    this.composer = new EffectComposer(this.renderer, new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:2}));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new T.Vector2(1,1), .19, .56, .94);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  texture(name) {
    if (!this.textures.has(name)) {
      const compact = this.compact && ['saturn','milky-way','earth','clouds','night','lunar-color','lunar-relief','mars-relief'].includes(name);
      const path = name === 'rings' ? '/space/rings.png' : `/space/${name}${compact ? '-compact' : ''}.webp`;
      const url = path.startsWith('/') ? `${import.meta.env.BASE_URL}${path.slice(1)}` : path;
      const promise = this.loader.loadAsync(url).then(texture => {
        if (this.disposed) texture.dispose();
        texture.colorSpace = name.endsWith('-relief') ? T.NoColorSpace : T.SRGBColorSpace;
        texture.anisotropy = Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
        if (name === 'clouds' || name === 'milky-way' || name.endsWith('-relief')) texture.wrapS = T.RepeatWrapping;
        return texture;
      });
      this.textures.set(name, promise);
    }
    return this.textures.get(name);
  }

  sky() {
    const uniforms = { skyMap: uniform(this.empty), gain: uniform(.91) };
    const dome = new T.Mesh(new T.SphereGeometry(650,64,36), new T.ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: skyFragment, uniforms, side: T.BackSide, depthWrite: false,
    }));
    dome.rotation.set(.23,1.44,-.44);
    dome.renderOrder = -10;
    this.scene.add(dome);
    this.texture('milky-way').then(texture => {
      uniforms.skyMap.value = texture;
      this.dirty = true;
    }).catch(() => {});
  }

  createStars() {
    const random = randomGenerator(42);
    const positions = [];
    const magnitudes = [];
    const tints = [];
    for (let i = 0; i < (this.compact ? 1850 : 4000); i++) {
      const y = random()*2-1;
      const phi = random()*Math.PI*2;
      const r = 90 + random()*445;
      positions.push(r*Math.cos(phi)*Math.sqrt(1-y*y),r*y,r*Math.sin(phi)*Math.sqrt(1-y*y));
      magnitudes.push(random() ** 6);
      tints.push(...colors[i%3].toArray());
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('magnitude', new T.Float32BufferAttribute(magnitudes,1));
    geometry.setAttribute('tint', new T.Float32BufferAttribute(tints,3));
    this.pixelRatio = uniform(1);
    this.scene.add(new T.Points(geometry,new T.ShaderMaterial({
      vertexShader: starVertex, fragmentShader: starFragment, uniforms: {pixelRatio:this.pixelRatio},
      transparent:true, blending:T.AdditiveBlending, depthWrite:false,
    })));
  }

  createDiscoveries() {
    const graphic = document.createElement('canvas');
    graphic.width = graphic.height = 128;
    const ctx = graphic.getContext('2d');
    const glow = ctx.createRadialGradient(64,64,0,64,64,58);
    glow.addColorStop(0,'#fff4ca');
    glow.addColorStop(.065,'#e3b46e');
    glow.addColorStop(.21,'#64421d');
    glow.addColorStop(1,'#000');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,128,128);
    ctx.fillStyle = '#f5d9a4';
    ctx.beginPath();
    ctx.moveTo(64,14); ctx.lineTo(67,58); ctx.lineTo(104,64);
    ctx.lineTo(67,68); ctx.lineTo(64,109); ctx.lineTo(61,68);
    ctx.lineTo(24,64); ctx.lineTo(61,59);
    ctx.closePath(); ctx.fill();
    const texture = new T.CanvasTexture(graphic);
    texture.colorSpace = T.SRGBColorSpace;
    [[5,2.65,-2],[-4,3.8,-5],[5.4,-2.7,-4]].forEach((position,i) => {
      const sprite = new T.Sprite(new T.SpriteMaterial({
        map:texture, transparent:true, opacity:.78, blending:T.AdditiveBlending, depthWrite:false,
      }));
      sprite.position.set(...position);
      sprite.scale.setScalar(.41);
      sprite.userData.star = i;
      sprite.userData.original=sprite.position.clone();
      sprite.visible = false;
      this.stars.push(sprite);
      this.targets.push(sprite);
      this.scene.add(sprite);
    });
  }

  createSunDisc() {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 256;
    const ctx = surface.getContext('2d');
    const gradient = ctx.createRadialGradient(128,128,0,128,128,126);
    gradient.addColorStop(0, '#fffdf5');
    gradient.addColorStop(.028, '#fff8db');
    gradient.addColorStop(.048, '#ffe5a5');
    gradient.addColorStop(.077, 'rgba(255,181,97,.54)');
    gradient.addColorStop(.19, 'rgba(252,144,74,.16)');
    gradient.addColorStop(.46, 'rgba(177,90,68,.045)');
    gradient.addColorStop(1, 'rgba(177,90,68,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,256,256);
    const horizontal = ctx.createLinearGradient(8,128,248,128);
    horizontal.addColorStop(0,'#ffc07800');
    horizontal.addColorStop(.45,'#ffc07840');
    horizontal.addColorStop(.5,'#fff3cbdc');
    horizontal.addColorStop(.55,'#ffc07840');
    horizontal.addColorStop(1,'#ffc07800');
    ctx.fillStyle = horizontal;
    ctx.fillRect(8,127.4,240,1.2);
    const texture = new T.CanvasTexture(surface);
    texture.colorSpace = T.SRGBColorSpace;
    this.sunDisc = new T.Sprite(new T.SpriteMaterial({
      map:texture,depthWrite:false,transparent:true,blending:T.AdditiveBlending,toneMapped:false,
    }));
    this.sunDisc.scale.set(12,12,1);
    this.sunDisc.visible = false;
    this.scene.add(this.sunDisc);
  }

  body(world) {
    if (this.meshes.has(world.id)) return this.meshes.get(world.id);
    const group = new T.Group();
    group.position.set(...world.position);
    group.visible = false;
    const center = group.position;
    const nearEarth = Boolean(world.planet === 'earth');
    const lighting = world.night ? nightLight : light;
    const profile = airProfiles[world.planet];
    const solar = world.planet === 'sun';
    const flattening = world.rings ? .902 : world.planet === 'jupiter' ? .94 : 1;
    const terrain = terrainStrength[world.planet] ?? 0;
    const visual = new T.Group();
    const axis = world.rings ? ringAxis : vector(-.13,.99,.04).normalize();
    visual.quaternion.setFromUnitVectors(vector(0,1,0),axis);
    group.add(visual);
    const physical = {
      opticalMap:uniform(this.opticalDepth), sunDirection:uniform(lighting), center:uniform(center),
      radius:uniform(world.radius), bodyAxis:uniform(axis), flattening:uniform(flattening),
      rayleigh:uniform(vector(...(profile?.rayleigh ?? [0,0,0]))),
      mie:uniform(vector(...(profile?.mie ?? [0,0,0]))),
    };
    const uniforms = {
      ...physical, surfaceMap:uniform(this.empty), terrainMap:uniform(this.empty),
      cloudMap:uniform(this.empty), nightMap:uniform(this.empty), ringMap:uniform(this.empty),
      earth:uniform(Number(nearEarth)), nightView:uniform(Number(Boolean(world.night))),
      rings:uniform(Number(Boolean(world.rings))), sun:uniform(Number(solar)), relief:uniform(0),
      hasAir:uniform(Number(Boolean(profile))), gas:uniform({saturn:.82,jupiter:.43,venus:.30,neptune:.22}[world.planet] ?? 0),
      ready:uniform(0), cloudPhase:uniform(0),
    };
    const globe = new T.Mesh(
      new T.SphereGeometry(world.radius,this.compact ? 96 : 152,this.compact ? 64 : 100),
      new T.ShaderMaterial({vertexShader:worldVertex,fragmentShader:surfaceFragment,uniforms,
        defines:{...(nearEarth?{EARTH:1}:{}),...(terrain?{TERRAIN:1}:{}),...(world.planet==='mars'?{MARS:1}:{})},
      }),
    );
    globe.rotation.y = nearEarth ? (world.night ? -2.08 : -1.74) : world.planet === 'mars' ? .33 : world.planet === 'moon' ? -1.79 : -.18;
    globe.scale.y = flattening;
    globe.userData.world = world.id;
    visual.add(globe);
    this.targets.push(globe);

    let atmosphereMaterial;
    if (profile || solar) {
      const thickness = solar ? .24 : atmosphereHeight;
      const air = new T.Mesh(new T.SphereGeometry(world.radius*(1+thickness),112,80), new T.ShaderMaterial({
        vertexShader:worldVertex,fragmentShader:airFragment,transparent:true,depthWrite:false,
        depthTest:false,side:T.BackSide,blending:T.AdditiveBlending,
        defines:{AIR_STEPS:this.compact ? 9 : 14},
        uniforms:{
          ...physical, brightness:uniform(profile?.brightness ?? 0),corona:uniform(Number(solar)),
          coronaColor:uniform(new T.Color(world.air || '#ffffff')),
        },
      }));
      atmosphereMaterial = air.material;
      air.scale.y = flattening;
      air.renderOrder = 1;
      visual.add(air);
    }
    if (world.rings) {
      const geometry = new T.RingGeometry(world.radius*1.15,world.radius*2.32,240,4);
      const material = new T.ShaderMaterial({vertexShader:worldVertex,fragmentShader:ringFragment,
        side:T.DoubleSide, transparent:true, depthWrite:false,
        uniforms:{...physical,ringMap:uniform(this.empty)},
      });
      const ring = new T.Mesh(geometry,material);
      ring.quaternion.setFromUnitVectors(vector(0,0,1),ringAxis);
      group.add(ring);
      this.texture('rings').then(texture => {
        material.uniforms.ringMap.value = texture;
        uniforms.ringMap.value = texture;
        this.dirty = true;
      }).catch(() => {});
    }

    if (nearEarth) {
      this.texture('night').then(texture => { uniforms.nightMap.value = texture; this.dirty = true; }).catch(() => {});
      this.texture('clouds').then(texture => { uniforms.cloudMap.value = texture; this.dirty = true; }).catch(() => {});
    }
    if (terrain) {
      this.texture(world.planet === 'moon' ? 'lunar-relief' : 'mars-relief').then(texture=>{
        uniforms.terrainMap.value = texture;
        uniforms.relief.value = terrain;
        this.dirty = true;
      }).catch(()=>{});
    }
    const item = {group,globe,world,uniforms,lighting,atmosphereMaterial,profile,loaded:false};
    this.texture(world.planet === 'moon' ? 'lunar-color' : world.planet).then(texture => {
      uniforms.surfaceMap.value = texture;
      item.loaded = true;
      group.visible = true;
      this.dirty = true;
      if (this.targetId === world.id) this.onReady();
    }).catch(() => {
      if (this.targetId === world.id) this.onError();
    });
    this.scene.add(group);
    this.meshes.set(world.id,item);
    return item;
  }

  resize() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    this.mobile = width < 760;
    if(this.keepsakeSky.count!==undefined)this.setMemoryCount(this.keepsakeSky.count);
    const ratio = Math.min(devicePixelRatio, this.compact ? 1.22 : 1.6);
    this.pixelRatio.value = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width,height,false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(width,height);
    this.frameOffset(width,height);
  }

  setMemoryCount(count) {
    const {position}=worlds.find(world=>world.id==='memories');
    this.keepsakeSky.setMemories(count,position,this.mobile);
    this.dirty=true;
  }

  trackDust(event) {
    if(this.motion.matches || this.covered)return;
    const rect=this.canvas.getBoundingClientRect();
    this.keepsakeSky.track(event.clientX-rect.left,event.clientY-rect.top,rect.width,rect.height,performance.now());
    this.dirty=true;
  }

  frameOffset(width=this.canvas.clientWidth,height=this.canvas.clientHeight) {
    const overview = this.dial === 'overview';
    const opening = this.dial === 'opening';
    const tabletPortrait = !this.mobile && width < 1024 && height > width;
    this.camera.fov = this.mobile ? 50 : tabletPortrait ? 45 : 38;
    const x = this.mobile ? 0 : -(overview || this.horizon ? .14 : tabletPortrait ? .267 : .225);
    const y = this.mobile ? (this.horizon ? .16 : .229) : (opening ? -.006 : .004);
    const shift = this.flight?.previousView;
    const ease = this.flight?.ease ?? 1;
    this.camera.setViewOffset(width,height,
      (shift ? T.MathUtils.lerp(shift.x,x,ease) : x)*width,
      (shift ? T.MathUtils.lerp(shift.y,y,ease) : y)*height, width,height);
    this.dirty = true;
  }

  go(id, immediate=false, horizon=false) {
    const previousView = this.camera.view && {
      x:this.camera.view.offsetX/this.camera.view.fullWidth,
      y:this.camera.view.offsetY/this.camera.view.fullHeight,
    };
    this.dial = id;
    if(id!=='midnight')this.clearCelebration();
    this.horizon = horizon;
    const overview = id === 'overview';
    const opening = id === 'opening';
    const world = worlds.find(item => item.id === id) ?? worlds[4];
    this.targetId = world.id;
    this.controls.enabled=this.interactive!==false&&!horizon&&!(id==='midnight'&&this.midnightLocked);
    const body = this.body(world);
    const previousLight = body.uniforms.sunDirection.value.clone();
    const previousBrightness = body.atmosphereMaterial?.uniforms.brightness.value;
    for (const item of this.meshes.values()) {
      item.uniforms.sunDirection.value = item.lighting;
      if(item.profile)item.atmosphereMaterial.uniforms.brightness.value = item.profile.brightness;
    }
    if (body.loaded) this.onReady();
    if (overview) {
      for (const item of [worlds[0],worlds[1],worlds[2],worlds[3]]) this.body(item);
    }
    this.controls.minDistance = world.radius*(horizon ? .90 : world.rings ? 2.5 : 1.25);
    this.controls.maxDistance = overview ? 71 : 43;
    const memories=id==='memories';
    if(memories){
      const scale=horizon?1:.68;
      body.group.position.set(...world.position);
      if(!horizon)body.group.position.add(vector(1.68,-.78,-2.4));
      body.group.scale.setScalar(scale);
      body.uniforms.radius.value=world.radius*scale;
    }
    this.keepsakeSky.show(memories&&horizon?'horizon':id,world.position,this.mobile);
    const hiddenPositions=hiddenMemoryPositions(this.mobile);
    this.stars.forEach((star,index)=>{
      star.visible=overview||(memories&&!horizon);
      if(memories)star.position.set(...world.position).add(vector(...hiddenPositions[index]));
      else star.position.copy(star.userData.original);
    });
    const target = memories&&!horizon?vector(...world.position):body.group.position.clone();
    const position=target.clone();
    if (horizon) {
      const earth = world.planet === 'earth';
      const r = world.radius;
      const localSun = earth ? dawn : light;
      body.uniforms.sunDirection.value = localSun;
      this.sunDisc.visible = earth;
      if(earth)body.atmosphereMaterial.uniforms.brightness.value = 10.5;
      if(world.rings){
        position.add(vector(.30*r,-.69*r,1.48*r));
        target.add(vector(0,1.83*r,0));
      } else {
        position.add(vector(0,.14*r,(earth?1.415:1.58)*r));
        target.add(vector(0,(earth?1.35:1.28)*r,0));
      }
    } else {
      this.sunDisc.visible = false;
      const distance = overview ? 22.3 : opening ? 12.2 :
        memories ? (this.mobile?21.8:17.5) : world.radius*(world.rings ? 4.18 : 3.91);
      position.add(vector(opening ? .14 : overview ? .5 : -.06, opening ? .13 : overview ? .36 : .29,distance*(this.mobile && world.rings ? 1.39 : 1)));
    }
    if (immediate || this.motion.matches) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.flight = null;
      this.sunDisc.material.opacity=1;
      this.controls.update();
    } else {
      this.flight = {start:performance.now(),duration:overview?1550:1780,
        from:this.camera.position.clone(),fromTarget:this.controls.target.clone(),to:position,target,
        previousView,ease:0,
        body,previousLight,targetLight:body.uniforms.sunDirection.value.clone(),
        previousBrightness,targetBrightness:body.atmosphereMaterial?.uniforms.brightness.value,
      };
      if(this.sunDisc.visible)this.sunDisc.material.opacity=0;
    }
    this.frameOffset();
  }

  finishLightingTransition() {
    if(!this.flight)return;
    const {body,targetLight,targetBrightness}=this.flight;
    body.uniforms.sunDirection.value=targetLight;
    if(targetBrightness!==undefined)body.atmosphereMaterial.uniforms.brightness.value=targetBrightness;
    this.sunDisc.material.opacity=1;
    this.flight=null;
    this.frameOffset();
  }

  setRecipientName(name) {
    if(this.keepsakeSky.setRecipientName(name))this.dirty=true;
  }

  setMidnightLock(locked) {
    this.midnightLocked=locked;
    this.setInteractive(this.interactive);
  }

  setInteractive(interactive) {
    this.interactive=interactive;
    this.controls.enabled=interactive!==false&&!this.horizon&&!(this.dial==='midnight'&&this.midnightLocked);
  }

  setCovered(covered) {
    if (this.covered!==covered) this.dirty=true;
    this.covered=covered;
  }

  zoom(direction) {
    if(this.horizon || (this.dial==='midnight'&&this.midnightLocked)) return;
    this.finishLightingTransition();
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(T.MathUtils.clamp(offset.length() * direction,this.controls.minDistance,this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.dirty = true;
  }

  pick(event) {
    if (this.horizon || !this.pointer || Math.hypot(event.clientX-this.pointer[0],event.clientY-this.pointer[1]) > 7) return;
    const rect = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new T.Vector2(
      ((event.clientX-rect.left)/rect.width)*2-1, -((event.clientY-rect.top)/rect.height)*2+1,
    ),this.camera);
    const hits = this.ray.intersectObjects(this.targets.filter(object => object.visible && object.parent?.visible && object.parent?.parent?.visible !== false),false);
    const selection = hits[0]?.object.userData;
    const x=event.clientX-rect.left;
    const y=event.clientY-rect.top;
    const blocker=hits.find(hit=>hit.object.userData.world);
    for(const star of this.stars){
      if(!star.visible || (blocker&&star.position.distanceTo(this.camera.position)>blocker.distance+.35))continue;
      const point=star.position.clone().project(this.camera);
      if(point.z < -1 || point.z > 1)continue;
      const distance=Math.hypot((point.x+1)*rect.width/2-x,(1-point.y)*rect.height/2-y);
      if(distance<(this.mobile?21:15)){this.onStar(star.userData.star);return;}
    }
    const memory=this.keepsakeSky.selectMemory(x,y,rect,this.camera,blocker);
    if(memory!==undefined){this.onMemory?.(memory);return;}
    if(this.interactive!==false&&selection?.world&&this.dial!==selection.world)this.onSelect(selection.world);
  }

  celebrate() {
    if (this.motion.matches) return;
    this.clearCelebration();
    const target = this.controls.target.clone();
    const random = randomGenerator(777);
    const waves=this.compact?8:12;
    this.sparks = Array.from({length:this.compact?560:1050},(_,i) => {
      const phase = random()*Math.PI*2;
      const v = .46 + random() * 1.78;
      const burst = i%waves;
      const x=Math.sin(burst*2.42)*(this.mobile?3.6:6.5);
      const y=1.1+Math.sin(burst*1.8)*2.13;
      return {delay:burst*.46,start:target.clone().add(vector(x,y,3.35+(burst%3)*.78)),
        direction:vector(Math.cos(phase)*v,Math.sin(phase)*v,(random()-.5)*1.85)};

    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(this.sparks.length*3),3));
    geometry.setAttribute('magnitude',new T.Float32BufferAttribute(new Float32Array(this.sparks.length).fill(.85),1));
    geometry.setAttribute('tint',new T.Float32BufferAttribute(this.sparks.flatMap((_,i) => sparksPalette[i%3].toArray()),3));
    this.burst = new T.Points(geometry,new T.ShaderMaterial({vertexShader:starVertex,fragmentShader:starFragment,
      uniforms:{pixelRatio:this.pixelRatio},transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
    this.burst.frustumCulled = false;
    const trailGeometry = new T.BufferGeometry();
    trailGeometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(this.sparks.length*6),3));
    trailGeometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(this.sparks.length*6),3));
    this.trails = new T.LineSegments(trailGeometry,new T.LineBasicMaterial({
      vertexColors:true,transparent:true,opacity:.82,blending:T.AdditiveBlending,depthWrite:false,
    }));
    this.trails.frustumCulled = false;
    this.scene.add(this.trails,this.burst);
    this.burstStart = performance.now();
  }

  clearCelebration() {
    for (const object of [this.burst,this.trails]) {
      object?.removeFromParent();
      object?.geometry.dispose();
      object?.material.dispose();
    }
    this.burst = this.trails = null;
  }

  draw(time) {
    this.frame = requestAnimationFrame(next => this.draw(next));
    if (document.hidden || (this.covered && !this.dirty && !this.flight)) return;
    const gap = time - (this.lastTime ?? 0);
    if (gap < (this.compact ? 29 : 15)) return;
    this.lastTime = time;
    const step = Math.min(gap / 1000,.07);
    const animate = !this.motion.matches && !this.covered;
    if (this.flight) {
      const flight = this.flight;
      const t = Math.min(1,(time-flight.start)/flight.duration);
      const ease = t*t*(3-2*t);
      flight.ease = ease;
      this.frameOffset();
      const lightValue = flight.body.uniforms.sunDirection;
      lightValue.value = lightValue.value===flight.body.lighting || lightValue.value===dawn ?
        vector().lerpVectors(flight.previousLight,flight.targetLight,ease).normalize() :
        lightValue.value.lerpVectors(flight.previousLight,flight.targetLight,ease).normalize();
      if(flight.targetBrightness!==undefined) {
        flight.body.atmosphereMaterial.uniforms.brightness.value =
          T.MathUtils.lerp(flight.previousBrightness,flight.targetBrightness,ease);
      }
      if(this.sunDisc.visible)this.sunDisc.material.opacity=ease;
      this.controls.target.lerpVectors(flight.fromTarget,flight.target,ease);
      this.camera.position.lerpVectors(flight.from,flight.to,ease);
      this.camera.position.y += Math.sin(Math.PI*t)*Math.min(3.0,flight.fromTarget.distanceTo(flight.target)*.14);
      this.camera.position.z += Math.sin(Math.PI*t)*Math.min(7.4,flight.fromTarget.distanceTo(flight.target)*.33);
      if (t === 1) this.flight = null;
      this.dirty = true;
    }
    this.controls.update(step);
    if(this.sunDisc.visible) this.sunDisc.position.copy(this.camera.position).addScaledVector(dawn,120);
    for (const item of this.meshes.values()) {
      if (!item.loaded) continue;
      if (animate) {
        item.globe.rotation.y += step*(item.world.planet === 'saturn' ? .045 : .035);
        item.uniforms.cloudPhase.value += step*.00021;
      }
      item.uniforms.ready.value = animate ? Math.min(1,item.uniforms.ready.value+step*2.6) : 1;
    }
    if (this.burst) {
      const age = (time-this.burstStart)/1000;
      const coords = this.burst.geometry.attributes.position;
      const magnitudes = this.burst.geometry.attributes.magnitude;
      const tips = this.trails.geometry.attributes.position;
      const tint = this.trails.geometry.attributes.color;
      this.sparks.forEach(({delay,start,direction},i) => {
        const t = age-delay;
        const tail = Math.max(0,t-.34);
        const color = sparksPalette[i%3];
        const intensity = t < 0 || t > 2.35 ? 0 : Math.max(0,1-t*.43);
        const position = seconds => [
          start.x+direction.x*seconds,
          start.y+direction.y*seconds-.31*seconds*seconds,
          start.z+direction.z*seconds,
        ];
        if(!intensity) {
          coords.setXYZ(i,0,-200,0);
          tips.setXYZ(i*2,0,-200,0);
          tips.setXYZ(i*2+1,0,-200,0);
          return;
        }
        coords.setXYZ(i,...position(t));
        tips.setXYZ(i*2,...position(t));
        tips.setXYZ(i*2+1,...position(tail));
        const brightness=intensity*1.32;
        tint.setXYZ(i*2,color.r*brightness,color.g*brightness,color.b*brightness);
        tint.setXYZ(i*2+1,color.r*intensity*.05,color.g*intensity*.05,color.b*intensity*.05);
        magnitudes.setX(i,intensity*1.44);
      });
      coords.needsUpdate = magnitudes.needsUpdate = tips.needsUpdate = tint.needsUpdate = true;
      if(age > 8) this.clearCelebration();
      this.dirty = true;
    }
    this.keepsakeSky.drawDust(time,animate);
    this.camera.updateMatrixWorld();
    this.keepsakeSky.drawMeteors(this.camera,time,animate,Boolean(this.burst));
    if (!this.dirty && !animate) return;
    this.dirty = false;
    if(this.composer && (this.dial==='overview' || this.targetId==='home' || this.burst)) this.composer.render();
    else this.renderer.render(this.scene,this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize',this.handleResize);
    this.canvas.removeEventListener('pointerdown',this.handlePointerDown);
    this.canvas.removeEventListener('click',this.handleClick);
    this.canvas.removeEventListener('webglcontextlost',this.handleLost);
    this.controls.dispose();
    this.scene.traverse(object => {
      object.geometry?.dispose();
      object.material?.map?.dispose();
      object.material?.dispose();
    });
    for (const promise of this.textures.values()) promise.then(texture => texture.dispose()).catch(() => {});
    this.empty.dispose();
    this.opticalDepth.dispose();
    this.composer?.passes.forEach(pass => pass.dispose?.());
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
