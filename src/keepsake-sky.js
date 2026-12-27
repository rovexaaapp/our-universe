import * as T from 'three';
import {starFragment,starVertex} from './space-shaders';
import {galaxyCenterX,memoryStarPosition} from './memory-stars';

const tau=Math.PI*2;
const rose=new T.Color('#ffc8b5');
const ivory=new T.Color('#fff3dd');
const violet=new T.Color('#a695ff');
const gold=new T.Color('#ffd38b');
const dark=new T.Color('#000000');

function pointField(positions,colors,magnitudes,pixelRatio) {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('magnitude',new T.Float32BufferAttribute(magnitudes,1));
  return new T.Points(geometry,new T.ShaderMaterial({
    vertexShader:starVertex,fragmentShader:starFragment,uniforms:{pixelRatio},
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  }));
}

function remove(object) {
  object?.removeFromParent();
  object?.geometry.dispose();
  object?.material.dispose();
}

export class KeepsakeSky {
  constructor(scene,pixelRatio) {
    this.scene=scene;
    this.pixelRatio=pixelRatio;
    this.galaxy=new T.Group();
    this.galaxy.visible=false;
    scene.add(this.galaxy);
    this.recipientName='';
    this.name=this.makeName('');
    scene.add(this.name);
    this.dust=this.makeDust();
    scene.add(this.dust);
    this.meteors=this.makeMeteors();
    scene.add(this.meteors);
    this.pointerParticles=[];
    this.cursor=null;
  }

  makeName(label) {
    const canvas=document.createElement('canvas');
    canvas.width=480;
    canvas.height=132;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.font='italic 112px Georgia';
    ctx.fillStyle='white';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText(label,240,74,452);
    const pixels=ctx.getImageData(0,0,480,132).data;
    const positions=[];
    const colors=[];
    const magnitudes=[];
    for(let y=5;y<128;y+=5){
      for(let x=5;x<477;x+=6){
        if(pixels[(y*480+x)*4+3]<105)continue;
        const seeded=Math.sin(x*12.91+y*5.23);
        positions.push((x-240)*.008,(66-y)*.009,seeded*.07);
        colors.push(...(seeded>.35?rose:ivory).toArray());
        magnitudes.push(.68+seeded*.27);
      }
    }
    const name=pointField(positions,colors,magnitudes,this.pixelRatio);
    name.visible=false;
    return name;
  }

  setRecipientName(label){
    const recipient=String(label??'').trim().slice(0,40);
    if(this.recipientName===recipient)return false;
    this.recipientName=recipient;
    const next=this.makeName(recipient);
    next.position.copy(this.name.position);
    next.scale.copy(this.name.scale);
    next.visible=this.name.visible;
    remove(this.name);
    this.name=next;
    this.scene.add(next);
    return true;
  }

  setMemories(count,center,compact) {
    if(this.count===count&&this.compact===compact)return;
    this.count=count;
    this.compact=compact;
    remove(this.memoryStars);
    remove(this.galaxyDust);
    const positions=[];
    const colors=[];
    const magnitudes=[];
    const dustPositions=[];
    const dustColors=[];
    const dustMagnitudes=[];
    const arms=3;
    const width=compact ? .64 : 1;
    for(let i=0;i<count;i++){
      positions.push(...memoryStarPosition(i,count,compact));
      colors.push(...(i%6===0?ivory:rose).toArray());
      magnitudes.push(i%9===0?1.94:1.27);
    }
    for(let i=0;i<(compact?1750:2700);i++){
      const radius=(Math.sin(i*81.73)*.5+.5)**1.45;
      const angle=(i%arms)*tau/arms+radius*tau*.88+Math.sin(i*17.8)*(.44+radius*.49);
      const x=Math.cos(angle)*radius*7.6;
      const y=Math.sin(angle)*radius*3.85;
      const core=1-Math.min(1,radius*4.4);
      const hue=radius<.13?ivory:i%5===0?rose:violet;
      dustPositions.push(galaxyCenterX+x*width,y+x*.22,2.63+Math.sin(i*37.57)*.96);
      dustColors.push(...hue.clone().multiplyScalar(.30+core*.39).toArray());
      dustMagnitudes.push(.09+core*.22+(i%17===0 ? .27 : 0));
    }
    this.memoryStars=pointField(positions,colors,magnitudes,this.pixelRatio);
    this.galaxyDust=pointField(dustPositions,dustColors,dustMagnitudes,this.pixelRatio);
    this.galaxy.position.set(...center);
    this.galaxy.add(this.galaxyDust,this.memoryStars);
  }

  show(dial,center,mobile) {
    this.galaxy.visible=dial==='memories';
    this.name.visible=dial==='opening'||dial==='distance';
    if(this.name.visible){
      const opening=dial==='opening';
      this.name.scale.setScalar(mobile ? (opening ? .51 : .77) : 1);
      this.name.position.set(center[0]+(opening&&mobile?-2.45:.35),
        center[1]+(opening?(mobile?1.66:2.89):1.77),center[2]+(opening ? .94 : .56));
    }
    this.meteors.visible=['opening','overview','memories','midnight'].includes(dial);
  }

  selectMemory(x,y,rect,camera,worldHit) {
    if(!this.galaxy.visible||!this.memoryStars)return undefined;
    this.galaxy.updateMatrixWorld(true);
    const position=this.memoryStars.geometry.attributes.position;
    const world=new T.Vector3();
    const projected=new T.Vector3();
    let closest=rect.width<760?24:17;
    let selected;
    for(let i=0;i<position.count;i++){
      world.fromBufferAttribute(position,i).applyMatrix4(this.galaxy.matrixWorld);
      if(worldHit&&world.distanceTo(camera.position)>worldHit.distance+.35)continue;
      projected.copy(world).project(camera);
      if(projected.z < -1 || projected.z > 1)continue;
      const px=(projected.x+1)*rect.width/2;
      const py=(1-projected.y)*rect.height/2;
      const distance=Math.hypot(x-px,y-py);
      if(distance<closest){
        closest=distance;
        selected=i;
      }
    }
    return selected;
  }

  makeDust() {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(360),3));
    geometry.setAttribute('life',new T.BufferAttribute(new Float32Array(120),1));
    const color=gold.toArray();
    const material=new T.ShaderMaterial({
      uniforms:{pixelRatio:this.pixelRatio},
      vertexShader:`
        attribute float life;
        uniform float pixelRatio;
        varying float alpha;
        void main(){
          alpha=life;
          gl_Position=vec4(position.xy,0.,1.);
          gl_PointSize=(1.5+2.9*life)*pixelRatio;
        }`,
      fragmentShader:`
        varying float alpha;
        void main(){
          vec2 point=gl_PointCoord-.5;
          gl_FragColor=vec4(vec3(${color.join(',')}),alpha*exp(-dot(point,point)*26.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,
    });
    const points=new T.Points(geometry,material);
    points.frustumCulled=false;
    points.renderOrder=25;
    geometry.setDrawRange(0,0);
    return points;
  }

  track(x,y,width,height,time) {
    const previous=this.cursor;
    if(previous&&Math.hypot(x-previous.x,y-previous.y)<6)return;
    this.cursor={x,y};
    for(let i=0;i<3;i++){
      const angle=Math.random()*tau;
      const speed=8+Math.random()*22;
      this.pointerParticles.push({
        x:2*x/width-1,y:1-2*y/height,
        vx:Math.cos(angle)*speed/width,vy:Math.sin(angle)*speed/height,born:time,
      });
    }
    if(this.pointerParticles.length>120)this.pointerParticles.splice(0,this.pointerParticles.length-120);
  }

  drawDust(time,enabled) {
    const geometry=this.dust.geometry;
    if(!enabled)this.pointerParticles.length=0;
    else this.pointerParticles=this.pointerParticles.filter(item=>time-item.born<690);
    if(!this.pointerParticles.length&&!geometry.drawRange.count)return;
    const position=geometry.attributes.position;
    const life=geometry.attributes.life;
    this.pointerParticles.forEach((item,i)=>{
      const age=(time-item.born)/690;
      position.setXYZ(i,item.x+item.vx*age,item.y+item.vy*age-.036*age*age,0);
      life.setX(i,Math.max(0,1-age));
    });
    position.needsUpdate=life.needsUpdate=true;
    geometry.setDrawRange(0,this.pointerParticles.length);
  }

  makeMeteors() {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(12),3));
    const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({
      vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false,
    }));
    lines.frustumCulled=false;
    return lines;
  }

  drawMeteors(camera,time,enabled,fete) {
    const geometry=this.meteors.geometry;
    if(!enabled||!this.meteors.visible){
      geometry.setDrawRange(0,0);
      return;
    }
    const period=fete?720:6400;
    const elapsed=(time+(fete?0:2300))%period;
    const life=elapsed/760;
    if(life>1.2){
      geometry.setDrawRange(0,0);
      return;
    }
    const seed=Math.floor((time+2300)/period);
    const position=geometry.attributes.position;
    const color=geometry.attributes.color;
    const start=new T.Vector3();
    const finish=new T.Vector3();
    const width=camera.aspect;
    for(let i=0;i<2;i++){
      const x=width*(.43+Math.sin(seed*11+i*17)*.13+life*.55);
      const y=4.1+Math.sin(seed*9+i*3)*1.85-life*6.9;
      start.set(x,y,-24-i*5).applyMatrix4(camera.matrixWorld);
      finish.set(x-.62,y+1.32,-24-i*5).applyMatrix4(camera.matrixWorld);
      position.setXYZ(i*2,start.x,start.y,start.z);
      position.setXYZ(i*2+1,finish.x,finish.y,finish.z);
      const tint=(fete?gold:rose).clone().multiplyScalar(Math.max(0,Math.sin(life*Math.PI))*(i? .63 : 1));
      color.setXYZ(i*2,tint.r,tint.g,tint.b);
      color.setXYZ(i*2+1,dark.r,dark.g,dark.b);
    }
    position.needsUpdate=color.needsUpdate=true;
    geometry.setDrawRange(0,fete?4:2);
  }
}
