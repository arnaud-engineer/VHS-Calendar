export const cameraDepth = { near: 0.65, far: 100 };
export const crtWindow = [-0.34, 0.41, 0.846];
export const crtFill = [0.66, 0.32, 0.68];

// Les passes de rendu partagent la projection et la géométrie de la scène.
export function createScenePrograms(gl, scene) {
  const hatchTransform = `
uniform vec2 hatchRotation,tapeRotation;
vec3 turnTape(vec3 p){
  return vec3(tapeRotation.x*p.x+tapeRotation.y*p.z,p.y,
              tapeRotation.x*p.z-tapeRotation.y*p.x);
}
vec3 turnHatch(vec3 p){
  return vec3(p.x,hatchRotation.x*p.y-hatchRotation.y*p.z,
             hatchRotation.y*p.y+hatchRotation.x*p.z);
}
vec3 turnAroundHinge(vec3 p){
  vec3 pivot=vec3(0.,${scene.tv.hinge.map((n) => n.toFixed(6)).join(',')});
  vec3 slot=vec3(0.,${scene.tv.slot.map((n) => n.toFixed(6)).join(',')});
  return turnTape(turnHatch(p-pivot)+pivot-slot)+slot;
}`;
  const depthScale = cameraDepth.far / (cameraDepth.far - cameraDepth.near);
  const depthOffset = cameraDepth.near * depthScale;
  const vertex = `
attribute vec3 position, normal;
uniform vec3 shift, eye, right, up, forward;
uniform mat3 objectBasis;
uniform vec3 windingPack;
uniform vec2 creditFlex;
uniform vec2 stickerSplit;
uniform vec2 magnification;
${hatchTransform}
varying mediump vec3 vWorld,vNormal,vEye,vLocal;
varying mediump vec2 vRaster;
void main(){
  vLocal=position;
  vRaster=vec2(position.x/${scene.tv.screen[0].toFixed(4)},
               (position.y-${scene.tv.screen[2].toFixed(4)})/${scene.tv.screen[1].toFixed(4)});
  vec3 packedPosition=position;
  packedPosition.xz=windingPack.xy+(position.xz-windingPack.xy)*windingPack.z;
  vec3 packedNormal=windingPack.z==1.?normal:normalize(vec3(normal.x/windingPack.z,normal.y,normal.z/windingPack.z));
  if(creditFlex.x!=0.||creditFlex.y!=0.){
    float yCurve=position.y*abs(position.y);
    float twist=creditFlex.y/.54;
    float flex=creditFlex.x+twist*position.x;
    packedPosition.z+=flex*yCurve;
    packedNormal.xy-=vec2(twist*yCurve,2.*flex*abs(position.y))*normal.z;
  }
  vWorld=objectBasis*(turnAroundHinge(packedPosition)+vec3(stickerSplit.y,0.,0.))+shift;
  vNormal=objectBasis*turnTape(turnHatch(packedNormal));
  vec3 rel=vWorld-eye;
  vEye=-rel;
  float depth=dot(rel,forward);
  gl_Position=vec4(dot(rel,right)*magnification.x,dot(rel,up)*magnification.y,
                   depth*${(2 * depthScale - 1).toFixed(9)}-${(2 * depthOffset).toFixed(9)},depth);
}`;
  const useDerivatives = !!gl.getExtension('OES_standard_derivatives');
  const fragment = `${useDerivatives ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIVATIVES\n' : ''}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec3 vWorld,vNormal,vEye,vLocal;
varying mediump vec2 vRaster;
uniform vec3 color,shadowRight,shadowUp,shadowAxis;
uniform vec2 drawerCenter;
uniform float drawerFinish,hintedDrawer,shadeMode;
uniform vec2 hintedDrawerCenter;
uniform sampler2D shadowMap,groundMap,osdMap,videoMap;
uniform sampler2D deckMap,badgeMap;
uniform vec3 snowSignatureU,snowSignatureV;
uniform float snowSignatureInk,creditPrint;
uniform vec3 badgeOrigin,badgeAxis;
uniform vec2 frontLabelHalf;
uniform float vhsOptics,vhsInspect,stickerPrint,stickerFill;
uniform vec4 stickerClip;
uniform mat3 stickerBendNormals;
uniform float stickerAdhered;
uniform vec4 stickerHoverShadow;
uniform vec2 stickerSplit;
uniform float deckScreen,standbyLED,deckLight;
uniform float tvOn,videoSource,tapeWindow,moulded,broadcastBlack,vhsFinish,needleSurface;
uniform vec2 chromeFinish;
uniform vec4 pictureSettings;
uniform vec3 videoAdjust;
uniform float groundReady;
uniform float lit,roughness,metal,emissive,screen,wood,pictureFrame;
uniform vec3 syncRoll;
uniform vec4 snowSeeds;
uniform float studio,crtPower,floorPass,floorLevel,shadowValid,shadowTapCount;
uniform vec4 hangingStarShade[5];
uniform vec3 crtRaster;
uniform vec3 tubeRadiance,tubeZones[4];
uniform vec4 garlandLight[9];
uniform float garlandStrength[4];
vec3 shadowPosition(vec3 p){
  return vec3(dot(p,shadowRight)/15.,dot(p,shadowUp)/15.,dot(p,shadowAxis)/24.)+.5;
}
float readShadow(vec2 uv){
  vec2 value=texture2D(shadowMap,uv).rg;
  return value.x+value.y/255.;
}
float visibility(vec3 n,vec3 key){
  if(shadowValid<.5)return 1.;
  vec3 at=shadowPosition(vWorld);
  if(any(lessThan(at,vec3(.004)))||any(greaterThan(at,vec3(.996))))return 1.;
  float bias=.00073+.0016*(1.-max(0.,dot(n,key)));
  float receiver=at.z-bias;
  float radius=mix(.0034,.009,floorPass);
  // Les ombres gardent un bord souple pendant les gestes les plus coûteux.
  if(shadowTapCount>4.){
    float blocker=0.,count=0.;
    for(int i=0;i<5;i++){
      float a=6.283185*float(i)/5.;
      vec2 o=vec2(cos(a),sin(a));
      float d=readShadow(at.xy+o*mix(.0033,.010,floorPass));
      float occluding=1.-step(receiver,d);
      blocker+=occluding*d;
      count+=occluding;
    }
    float gap=max(0.,receiver-blocker/max(count,1.))*step(.5,count);
    radius=clamp(.00094+gap*mix(.56,1.21,floorPass),.00094,mix(.025,.049,floorPass));
  }
  float low=receiver-.00026;
  float high=receiver+.00026;
  float coverage=smoothstep(low,high,readShadow(at.xy));
  // Two staggered rings avoid the rectangular pattern of a 3x3 kernel.
  for(int i=0;i<12;i++){
    if(float(i)>=shadowTapCount)break;
    float a=6.283185*(float(i)*.381966+.0625);
    float r=sqrt((float(i)+.65)/shadowTapCount);
    vec2 o=vec2(cos(a),sin(a))*r;
    coverage+=smoothstep(low,high,readShadow(at.xy+o*radius));
  }
  return coverage/(shadowTapCount+1.);
}
vec3 diffuseColor(vec3 v){
  return v*v;
}
vec3 displayColor(vec3 v){
  return sqrt(max(vec3(0.),v));
}
float softbox(vec3 r,vec3 axis,vec2 width){
  vec3 u=normalize(cross(vec3(0.,1.,0.),axis));
  vec3 v=cross(axis,u);
  vec2 uv=vec2(dot(r,u),dot(r,v))/width;
  return max(0.,dot(r,axis))*exp(-dot(uv,uv)*1.5);
}
// Intersect the reflected ray with rectangular studio lights. Keeping the
// lights at finite distance gives nearby bevels and cylindrical walls parallax.
float chromeCard(vec3 point,vec3 ray,vec3 center,vec3 normal,vec2 size,float blur){
  vec3 right=normalize(cross(vec3(0.,1.,0.),normal));
  vec3 up=cross(normal,right);
  float facing=-dot(ray,normal);
  float distance=dot(point-center,normal)/max(.012,facing);
  vec3 hit=point-center+max(0.,distance)*ray;
  vec2 bounds=abs(vec2(dot(hit,right),dot(hit,up)))/size;
  vec2 edges=1.-smoothstep(vec2(1.-blur),vec2(1.+blur),bounds);
  return edges.x*edges.y*smoothstep(.025,.36,facing)*step(.01,distance);
}
vec3 chromeStudio(vec3 point,vec3 ray,float polish,float cardGain){
  float blur=mix(.47,.19,polish);
  float keyCard=chromeCard(point,ray,vec3(-3.45,5.45,4.55),
                          vec3(.59,-.31,-.75),vec2(1.32,1.85),blur);
  float sideCard=chromeCard(point,ray,vec3(3.19,4.03,3.74),
                           vec3(-.64,-.15,-.75),vec2(1.02,1.65),blur);
  float tallLeft=chromeCard(point,ray,vec3(-4.55,4.12,2.53),
                           vec3(.91,-.11,-.40),vec2(1.08,1.95),blur+.11);
  float rearRight=chromeCard(point,ray,vec3(3.86,4.03,-2.34),
                            vec3(-.84,-.14,.52),vec2(1.46,1.71),blur+.07);
  float rearLeft=chromeCard(point,ray,vec3(-3.67,4.73,-2.45),
                           vec3(.82,-.22,.53),vec2(1.10,1.73),blur+.04);
  float ceiling=chromeCard(point,ray,vec3(.34,7.17,-.76),
                          vec3(0.,-.97,.243),vec2(1.65,1.28),blur+.13);
  float front=chromeCard(point,ray,vec3(-.80,2.36,5.71),
                        vec3(0.,0.,-1.),vec2(2.63,1.35),blur+.16);
  float floor=smoothstep(.08,.77,-ray.y);
  vec3 walls=vec3(.035,.041,.050)+vec3(.054,.039,.028)*floor;
  vec3 cards=vec3(.74,.66,.54)*keyCard+vec3(.68,.75,.84)*sideCard
             +vec3(.51,.54,.59)*ceiling+vec3(.36,.38,.40)*front
             +vec3(.57,.56,.54)*tallLeft+vec3(.66,.69,.73)*rearRight
             +vec3(.52,.55,.61)*rearLeft;
  return walls+cards*studio*cardGain;
}
uniform vec3 bulbs[${scene.bulbs.length}];
float noise(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float mottling(vec2 p){
  vec2 i=floor(p);
  vec2 w=fract(p);
  w=w*w*(3.-2.*w);
  return mix(mix(noise(i),noise(i+vec2(1.,0.)),w.x),
             mix(noise(i+vec2(0.,1.)),noise(i+1.),w.x),w.y);
}
// Receiver bandwidth correlates successive samples along a scan line.
float receiverNoise(float x,float row,vec2 seed){
  vec2 p=vec2(floor(x),row)+seed;
  float a=noise(p-vec2(1.,0.));
  float b=noise(p);
  float c=noise(p+vec2(1.,0.));
  float d=noise(p+vec2(2.,0.));
  float t=smoothstep(0.,1.,fract(x));
  return mix(.15*a+.62*b+.23*c,.15*b+.62*c+.23*d,t);
}
float cabinetContact(vec3 p,vec3 n){
  float ao=1.;
  if(drawerFinish>.5){
    vec2 gap=vec2(.435,.357)-abs(vLocal.xy-drawerCenter);
    float chamfer=1.-smoothstep(0.,.032,min(gap.x,gap.y));
    float face=step(.263,vLocal.z);
    float side=1.-abs(n.z);
    ao-=face*chamfer*.105+(1.-face)*side*.18;
    vec2 handle=vLocal.xy-drawerCenter-vec2(0.,${scene.drawerHandleOffset.toFixed(3)});
    ao-=face*.22*exp(-dot(handle,handle)*490.);
  }
  return ao;
}
float tubeLight(vec3 p,vec3 n){
  const vec3 center=vec3(0.,${scene.tv.screen[2].toFixed(4)},${scene.tv.screen[3].toFixed(4)});
  const vec2 halfSize=vec2(${(scene.tv.screen[0] / 2).toFixed(4)},${(scene.tv.screen[1] / 2).toFixed(4)});
  vec3 fromTube=p-center;
  float reach=1.-smoothstep(2.6,5.1,length(fromTube));
  if(reach<.001||fromTube.z<-.27)return 0.;
  float total=0.;
  // Integrate a curved rectangular emitter with nine equal-area samples.
  for(int x=-1;x<=1;x++){
    for(int y=-1;y<=1;y++){
      vec2 uv=vec2(float(x),float(y))*2./3.;
      vec3 lamp=center+vec3(uv*halfSize,-dot(uv*uv,vec2(.092,.073)));
      vec3 ray=lamp-p;
      float d2=max(.0001,dot(ray,ray));
      vec3 l=ray*inversesqrt(d2);
      vec3 sourceNormal=normalize(vec3(uv*vec2(.184,.146)/halfSize,1.));
      total+=max(0.,dot(-l,sourceNormal))*max(0.,dot(n,l))/(.17+d2);
    }
  }
  return total*reach*(4.*halfSize.x*halfSize.y/9.);
}
vec2 tubeNearbyLight(vec3 p,vec3 n){
  vec3 delta=p-vec3(0.,${scene.tv.screen[2].toFixed(4)},${scene.tv.screen[3].toFixed(4)});
  vec2 halfSize=vec2(${(scene.tv.screen[0] / 2).toFixed(4)},${(scene.tv.screen[1] / 2).toFixed(4)});
  vec2 screenUV=abs(delta.xy)/halfSize;
  float contour=pow(pow(screenUV.x,7.4)+pow(screenUV.y,7.4),1./7.4);
  float front=smoothstep(-.31,-.048,delta.z);
  float depth=exp(-3.6*delta.z*delta.z)*front;
  float bezel=0.;
  if(moulded>.5&&moulded<1.5){
    float rim=smoothstep(.94,1.00,contour)*(1.-smoothstep(1.005,1.085,contour));
    vec2 inward=-sign(delta.xy)*pow(screenUV,vec2(6.4));
    vec3 towardGlass=normalize(vec3(inward,.18));
    bezel=rim*exp(-14.*delta.z*delta.z)*smoothstep(-.26,-.08,delta.z)*
          pow(max(dot(n,towardGlass),0.),1.5);
  }
  vec2 outside=max(abs(delta.xy)-halfSize*.93,0.);
  float reflected=.85*exp(-1.45*outside.x*outside.x-2.25*outside.y*outside.y)*depth;
  reflected*=.24+.76*max(n.z,0.);
  if(wood>.5){
    vec2 falloff=outside*vec2(1.8,1.1);
    float woodDepth=exp(-3.5*delta.z*delta.z)*smoothstep(-.53,-.10,delta.z);
    float facing=.48+.34*max(n.y,0.)+.30*max(-n.x*sign(p.x),0.);
    float alcove=(1.-smoothstep(1.65,2.16,abs(p.x)))*step(1.68,p.y)*(1.-smoothstep(5.74,6.28,p.y));
    reflected+=2.35*exp(-dot(falloff,falloff))*woodDepth*facing*alcove;
  }
  return vec2(bezel,reflected*(drawerFinish>.5?.21:1.));
}
vec3 tubeLocalColor(vec2 point){
  vec2 region=smoothstep(vec2(-.80,-.64),vec2(.80,.64),
                        point-vec2(0.,${scene.tv.screen[2].toFixed(4)}));
  return mix(mix(tubeZones[2],tubeZones[3],region.x),
             mix(tubeZones[0],tubeZones[1],region.x),region.y);
}
vec3 treeProjectors(vec3 p,vec3 n,bool snow){
  vec3 glow=vec3(0.);
  ${scene.treeSpots
    .map(([x, z, h, w, color]) => {
      const side = Math.sign(x);
      const tint = ['vec3(1.,.70,.13)', 'vec3(1.,.085,.045)', 'vec3(.13,1.,.12)', 'vec3(.095,.34,1.)'][color];
      const source = [x + side * w * 1.72, 0.44, z];
      const vec = (values) => values.map((value) => value.toFixed(3)).join(',');
      return `{
      vec3 source=vec3(${vec(source)});
      vec3 tint=${tint};
      if(snow){
        vec2 offset=(p.xz-mix(source.xz,vec2(${vec([x, z])}),.35))*vec2(.54,.91);
        float pool=exp(-dot(offset,offset)*1.45);
        vec3 toLight=normalize(source-p+vec3(0.,.0001,0.));
        float faceLight=max(dot(n,toLight),0.);
        glow+=tint*pool*(.17+.14*faceLight);
      }else{
        vec3 delta=p-source;
        vec3 ray=normalize(delta+vec3(0.,.0001,0.));
        vec3 axis=normalize(vec3(${vec([x, h * 0.44, z])})-source);
        float alignment=dot(ray,axis);
        float beam=smoothstep(.66,.91,alignment);
        float facing=max(dot(n,-ray),0.);
        float falloff=1./(.78+.115*dot(delta,delta));
        glow+=tint*beam*falloff*facing*1.33;
      }
    }`;
    })
    .join('')}
  return glow;
}
vec3 snowFrost(vec2 coordinate,vec3 n,vec3 view,vec3 light){
  // Wider footprints at shallow angles keep a few facets legible.
  float overhead=smoothstep(.38,.89,abs(view.y));
  vec2 grid=coordinate*5.8;
  vec2 cell=floor(grid);
  float seed=noise(cell+vec2(19.,57.));
  vec2 center=.24+.52*vec2(noise(cell+vec2(8.,33.)),noise(cell+vec2(41.,7.)));
  float footprint=.16;
#ifdef HAS_DERIVATIVES
  float pitch=max(fwidth(grid.x),fwidth(grid.y));
  footprint=clamp(pitch*mix(.59,1.,overhead),.055,.8);
#endif
  float distanceToFacet=length(fract(grid)-center);
  float grain=1.-smoothstep(.036,mix(.15,.092,overhead)+footprint*.34,distanceToFacet);
  float resolved=1.-smoothstep(.32,.79,footprint);
  float scale=.16/(.16+footprint);
  vec2 tilt=vec2(noise(cell+vec2(11.,72.)),noise(cell+vec2(62.,31.)))-.5;
  vec3 facet=normalize(n+vec3(tilt.x*1.14,0.,tilt.y*1.14));
  vec3 halfVector=normalize(light+view+vec3(0.,.0001,0.));
  float glint=pow(max(dot(facet,halfVector),0.),mix(10.,19.,overhead));
  float sparse=smoothstep(mix(.70,.80,overhead),.96,seed);
  float baseGlint=sparse*grain*resolved*scale*glint*mix(1.20,.63,overhead);
  // A sparser set of larger facets stays readable at the opening camera distance.
  float grazing=1.-smoothstep(.34,.59,abs(view.y));
  vec2 broadGrid=coordinate*2.75;
  vec2 broadCell=floor(broadGrid);
  float broadSeed=noise(broadCell+vec2(73.,16.));
  vec2 broadCenter=.29+.42*vec2(noise(broadCell+vec2(12.,61.)),
                               noise(broadCell+vec2(29.,17.)));
  vec2 facetOffset=(fract(broadGrid)-broadCenter)*vec2(.94,.65);
  float broadDistance=length(facetOffset);
  float broadFootprint=footprint*(2.75/5.8);
  float strength=smoothstep(.83,.98,broadSeed);
  float angle=pow(max(dot(n,halfVector),0.),4.);
  float sparkle=grazing*strength*(.44+.56*angle)*
                (1.-smoothstep(.33,.60,broadFootprint));
  float core=1.-smoothstep(.042,.12+broadFootprint*.40,broadDistance);
  float halo=1.-smoothstep(.105,.22+broadFootprint*.24,broadDistance);
  return vec3(baseGlint,sparkle*core*5.5,sparkle*max(0.,halo-core));
}
void main(){
  if(stickerSplit.x*(vLocal.x+.36*vLocal.z)<0.)discard;
  float stickerEdge=dot(stickerClip.xy,vLocal.xz);
  if(stickerEdge<stickerClip.z||stickerEdge>stickerClip.w)discard;
  vec3 n=normalize(vNormal);
  if(dot(stickerClip.xy,stickerClip.xy)>.5){
    float facing=dot(n,stickerBendNormals[2]);
    float t=clamp((stickerEdge-stickerClip.z)/(stickerClip.w-stickerClip.z),0.,1.);
    vec3 paperNormal=normalize(mix(stickerBendNormals[0],stickerBendNormals[1],t));
    // Keep the ink on a face all the way to its geometric silhouette.
    // The bend normal is for lighting, so it must not clip the artwork.
    if(stickerAdhered>.5&&(facing<.9||!gl_FrontFacing))discard;
    if(abs(facing)>.7)n=paperNormal*sign(facing);
  }
  vec3 v=normalize(vEye);
  vec3 r=reflect(-v,n);
  vec3 key=-shadowAxis;
  float hoverShade=0.;
  if(stickerHoverShadow.w>0.){
    vec3 offset=(vLocal-stickerHoverShadow.xyz)/stickerHoverShadow.w;
    hoverShade=.29*exp(-2.2*dot(offset,offset));
  }
  if(deckScreen>.5){
    vec2 displayUV=vec2(vWorld.x/${scene.tv.display[0].toFixed(4)}+.5,
                         .5-(vWorld.y-${scene.tv.display[2].toFixed(4)})/${scene.tv.display[1].toFixed(4)});
    vec4 glyph=texture2D(deckMap,displayUV);
    vec3 signal=diffuseColor(glyph.rgb)*glyph.a*.69;
    float glare=softbox(r,normalize(vec3(-.35,.49,.80)),vec2(.28,.50))*.043*studio;
    gl_FragColor=vec4(shadeMode>.5?signal*.43:displayColor(vec3(.006,.011,.014)+glare+signal),1.);
    return;
  }
  if(screen>.5){
    vec2 uv=vRaster+.5;
    // Breaks in vertical hold are short excursions, with a faint leading edge
    // and a few horizontally displaced lines following the blanking interval.
    float distanceToRoll=(uv.y-syncRoll.x)*syncRoll.z;
    float rollCenter=distanceToRoll/.025;
    float blanking=syncRoll.y*exp(-rollCenter*rollCenter);
    float tear=syncRoll.y*smoothstep(-.137,-.029,distanceToRoll)
                         *(1.-smoothstep(-.029,.013,distanceToRoll));
    const float activeLines=288.;
    float scanY=uv.y*activeLines;
    float row=floor(scanY);
    float grainPhase=(noise(vec2(row,snowSeeds.y))-.5);
    float x=uv.x*365.+grainPhase*(1.8+18.*tear);
    float current=receiverNoise(x,row,snowSeeds.xy);
    float previousField=receiverNoise(x+.7,row-1.,snowSeeds.zw);
    // Rare elongated impulses ride on top of the mostly achromatic noise.
    float impulse=noise(vec2(floor(x*.29+row*.67),row)+snowSeeds.yx);
    float sparkle=smoothstep(.968,.998,impulse);
    float dropout=smoothstep(.970,.999,noise(vec2(floor(x*.16),row)+snowSeeds.wz));
    float rowGain=.94+.12*noise(vec2(row,snowSeeds.x));
    float fine=.77*current+.23*previousField;
    float rasterGain=1.-.09*pow(abs(2.*fract(scanY)-1.),2.);
    float sampleCoverage=0.;
    #ifdef HAS_DERIVATIVES
    sampleCoverage=smoothstep(.54,2.4,max(fwidth(uv.x)*365.,fwidth(uv.y)*activeLines));
    rasterGain=mix(rasterGain,.97,smoothstep(.16,.79,fwidth(uv.y)*activeLines));
    #endif
    float snow=mix(clamp(.47+(fine-.50)*1.34+.21*sparkle-.18*dropout,0.,1.),.47,.64*sampleCoverage);
    float scan=rasterGain;
    vec2 fromCenter=uv-.5;
    float vignette=exp(-.86*dot(fromCenter,fromCenter));
    float viewing=clamp(dot(n,v),0.,1.);
    float rollEdge=(distanceToRoll-.035)/.012;
    float edgeGlint=.075*syncRoll.y*exp(-rollEdge*rollEdge);
    float glow=((.052+snow*.98)*rowGain*(1.-.37*blanking-.082*tear)+edgeGlint)
                *scan*vignette*crtPower*mix(.76,1.,viewing);
    vec3 windowAxis=normalize(vec3(${crtWindow.join(',')}));
    vec3 paneAxis=normalize(cross(vec3(0.,1.,0.),windowAxis));
    float mullion=1.-.24*exp(-265.*pow(dot(r,paneAxis)-.012,2.));
    float reflection=softbox(r,windowAxis,vec2(.158,.49))*.37*mullion
                   +softbox(r,normalize(vec3(${crtFill.join(',')})),vec2(.11,.57))*.10;
    float fresnel=.043+.77*pow(1.-viewing,5.);
    vec3 room=mix(vec3(.15,.095,.065),vec3(.28,.35,.43),smoothstep(-.35,.56,r.y));
    vec3 signal=vec3(.90,.96,1.)*pow(glow*1.25,2.)*(1.-broadcastBlack);
    vec2 raster=vec2(uv.x,1.-uv.y);
    if(videoSource>.5){
      float tape=step(1.5,videoSource);
      float seeking=step(2.5,videoSource);
      float headSwitch=1.-smoothstep(.0,.036,uv.y);
      float rowDrift=(noise(vec2(row,pictureFrame))-.5)*tape;
      float secam=step(1.5,videoAdjust.x)*(1.-step(2.5,videoAdjust.x));
      vec2 dx=vec2(.0018+.0020*tape+.0011*secam,0.);
      vec2 picture=raster-.5;
      float cutoff=1.-step(mix(.501,.375,videoAdjust.y),abs(picture.y));
      picture.y*=mix(1.,1.333333,videoAdjust.y);
      picture-=picture*vec2(.027,.033)*dot(picture,picture);
      vec2 videoUV=.5+picture+vec2(rowDrift*(.004+.028*headSwitch+.026*seeking)*(1.+videoAdjust.z*.44),0.);
      vec3 a=texture2D(videoMap,videoUV+dx).rgb;
      vec3 b=texture2D(videoMap,videoUV).rgb;
      vec3 c=texture2D(videoMap,videoUV-dx*1.65).rgb;
      vec3 lumaCoefficients=vec3(.299,.587,.114);
      vec3 blurred=.20*a+.56*b+.24*c;
      float luma=mix(dot(b,lumaCoefficients),dot(blurred,lumaCoefficients),
                     (.28+.27*tape)*(1.-.72*pictureSettings.w));
      vec3 delayed=(.18*a+.42*b+.40*c);
      delayed=mix(delayed,.72*delayed+.28*texture2D(videoMap,videoUV+vec2(0.,.0042)).rgb,secam);
      vec3 chroma=(delayed-dot(delayed,lumaCoefficients))*(1.-.19*tape);
      vec3 decoded=vec3(luma)+pictureSettings.y*(1.-step(2.5,videoAdjust.x))*mix(1.,.88,secam)*chroma;
      decoded+=(fine-.49)*(.016+.022*tape+.071*headSwitch*tape+.096*seeking);
      signal=diffuseColor(clamp(decoded,0.,1.))*scan*vignette*crtPower*cutoff;
    }
    vec4 osd=texture2D(osdMap,raster);
    vec3 osdLinear=diffuseColor(osd.rgb)*mix(.89,1.,scan)*vignette*crtPower;
    signal=mix(signal,osdLinear,osd.a);
    signal=pow(max(vec3(0.),signal),vec3(1./pictureSettings.z))*pictureSettings.x*tvOn;
    float aperture=1.-smoothstep(crtRaster.x*.50-.012,crtRaster.x*.50+.004,abs(fromCenter.y));
    signal*=aperture;
    // A very weak afterglow under grid cutoff, rather than a full white flash.
    float collapse=crtRaster.z;
    vec2 residual=fromCenter/vec2(mix(.36,.062,collapse),mix(.29,.010,collapse));
    signal+=vec3(.45,.66,.57)*crtRaster.y*.17*exp(-dot(residual,residual)*1.8);
    vec3 glass=vec3(.007,.011,.015)+signal+vec3(.006,.008,.012)*broadcastBlack*tvOn
              +(room*fresnel+vec3(1.,.94,.84)*reflection)*studio;
    if(shadeMode>.5){
      gl_FragColor=vec4(signal*.88,1.);
      return;
    }
    gl_FragColor=vec4(displayColor(glass),1.);
    return;
  }
  if(tapeWindow>.5){
    float flange=step(1.5,tapeWindow);
    float fresnel=pow(1.-max(0.,dot(n,v)),4.);
    float keyGlint=softbox(r,key,vec2(.22,.42));
    float stripe=softbox(r,normalize(vec3(-.50,.76,.41)),vec2(.14,.50));
    float reflectedLight=.07+.18*smoothstep(-.38,.74,r.y)+keyGlint*.74+stripe*.48;
    vec3 reflected=mix(vec3(.19,.22,.255),vec3(.90,.92,.95),clamp(reflectedLight,0.,1.));
    float alpha=mix(.073,.032,flange)+mix(.58,.18,flange)*fresnel
                +mix(.26,.10,flange)*keyGlint+mix(.11,.035,flange)*stripe;
    gl_FragColor=vec4(reflected*(1.-hoverShade),alpha);
    return;
  }
  if(floorPass>.5){
    float mask=1.-smoothstep(.3,9.,length((vWorld.xz-vec2(0.,floorLevel>.5 ? -1.2:-.7))*vec2(.68,1.)));
    vec2 coord=vWorld.xz;
    vec2 pad=abs(coord-vec2(0.,floorLevel>.5 ? -.44:-.47))
              -vec2(floorLevel>.5 ? 1.32:3.04,floorLevel>.5 ? .58:.72);
    float proximity=exp(-6.*length(max(pad,0.)));
    float floorShadow=groundReady>.5?texture2D(groundMap,coord/22.+.5).r:1.-visibility(n,key);
    float direction=floorShadow*(.10+.11*studio);
    float opacity=mask*(direction+.14*proximity);
    vec3 irradiance=tubeRadiance*tubeLight(vWorld,n);
    float bounce=min(.43,max(irradiance.r,max(irradiance.g,irradiance.b))*(1.12-.70*studio));
    vec3 floorTint=displayColor(irradiance*.72+vec3(.014,.013,.012));
    if(floorLevel<.5){
      float field=1.-smoothstep(4.5,11.,length((coord-vec2(0.,-.8))*vec2(.78,1.1)));
      float drifts=mottling(coord*.84);
      float grains=mottling(coord*54.)-.5;
#ifdef HAS_DERIVATIVES
      grains*=1.-smoothstep(.34,1.3,max(fwidth(coord.x),fwidth(coord.y))*54.);
#endif
      float pathCenter=.23*sin(coord.y*.63);
      float path=(1.-smoothstep(.26,.82,abs(coord.x-pathCenter)))*
                 smoothstep(.25,2.2,coord.y);
      float footprints=0.;
      if(abs(coord.x)<.75&&coord.y>.28&&coord.y<3.74)for(int step=0;step<7;step++){
        float z=.67+float(step)*.43;
        float x=.15*sin(z*.63)+.19*(mod(float(step),2.)*2.-1.);
        vec2 print=(coord-vec2(x,z))*vec2(11.,6.);
        footprints+=exp(-dot(print,print)*1.25);
      }
      vec3 moonlight=normalize(vec3(-.66,.61,.44));
      vec3 snow=diffuseColor(mix(vec3(.72,.78,.88),vec3(.97,.98,1.),.50+.50*studio));
      float slope=dot(n,moonlight)-moonlight.y;
      float treeContact=0.;
      ${scene.treeSpots
        .map(
          ([x, z]) => `{
        vec2 delta=coord-vec2(${x.toFixed(3)},${z.toFixed(3)});
        treeContact=max(treeContact,.58*exp(-dot(delta,delta)*.90)+.42*exp(-dot(delta,delta)*3.2));
      }`
        )
        .join('')}
      float crest=smoothstep(.005,.26,vWorld.y);
      float lee=clamp(-slope*2.65,0.,1.);
      snow+=vec3(.086,.088,.091)*crest;
      snow*=1.+(drifts-.5)*.12+grains*.040+max(slope,0.)*.51;
      snow*=1.-lee*vec3(.38,.31,.22);
      snow*=(1.-path*.075-footprints*.09-opacity*.34-treeContact*.22);
      snow+=irradiance*bounce*.26;
      vec3 coloredLight=abs(coord.x)>2.?treeProjectors(vWorld,n,true):vec3(0.);
      snow+=coloredLight;
      vec3 frost=snowFrost(coord,n,v,moonlight)*(1.-.72*treeContact);
      snow+=(vec3(.72,.87,1.)*2.4+coloredLight*4.2)*frost.x;
      snow+=vec3(.69,.86,1.)*frost.y;
      snow+=vec3(-.13,-.08,.045)*frost.z;
      vec3 snowPosition=vec3(coord,1.);
      vec2 signatureUV=vec2(dot(snowPosition,snowSignatureU),dot(snowPosition,snowSignatureV));
      if(snowSignatureInk>0.&&all(greaterThanEqual(signatureUV,vec2(0.)))&&all(lessThanEqual(signatureUV,vec2(1.)))){
        float engraving=texture2D(badgeMap,signatureUV).a;
        snow*=1.-engraving*snowSignatureInk;
      }
      gl_FragColor=vec4(displayColor(snow),field);
      return;
    }
    gl_FragColor=vec4(mix(vec3(.11,.09,.10),floorTint,bounce/max(.001,bounce+opacity)),
                      opacity+bounce*(1.-opacity));
    return;
  }
  float visible=visibility(n,key);
  float grain=0.;
  vec3 paint=diffuseColor(color);
  if(creditPrint>.5){
    vec4 ink=texture2D(badgeMap,vec2(vLocal.x/1.08+.5,.5-vLocal.y/1.032));
    float crease=exp(-abs(vLocal.y)*155.);
    float fibers=noise(vLocal.xy*485.)-.5;
    paint*=1.-.064*crease+.018*fibers;
    paint=mix(paint,diffuseColor(ink.rgb),ink.a);
  }
  float materialRoughness=roughness;
  if(wood>.5){
    vec2 p=abs(n.z)>.52?vLocal.xy:(abs(n.y)>.56?vLocal.xz:vLocal.zy);
    if(drawerFinish<.5&&abs(n.z)>.53){
      if(abs(vLocal.x)>2.83&&vLocal.y<7.1)p=p.yx;
      if(vLocal.y>7.06&&abs(vLocal.x)<3.54){
        float slope=sign(vLocal.x)*.55;
        p=vec2(p.x-slope*p.y,p.y+slope*p.x);
      }
    }
    vec2 seed=vec2(drawerFinish*.326,drawerFinish*.811);
    float broad=mottling(p*vec2(1.32,2.25)+seed)-.5;
    float flow=p.y+(.012*sin(p.x*4.2)+.012*sin(p.x*9.2+seed.x))
              +.054*(mottling(p*vec2(3.,.93)+seed)-.5);
    float growth=sin(flow*106.+4.*mottling(p*.62));
    float pores=pow(mottling(vec2(p.x*15.,flow*153.)+seed),3.);
    float topcoat=mottling(p*vec2(24.,30.)+seed)-.5;
    float fineDetail=1.;
    #ifdef HAS_DERIVATIVES
    fineDetail=1.-smoothstep(.35,1.4,fwidth(flow)*58.);
    #endif
    grain=broad*.18+(growth*.023-pores*.12+topcoat*.085)*fineDetail;
    if(drawerFinish>.5){
      vec2 side=vec2(.437,.357)-abs(vLocal.xy-drawerCenter);
      float edge=1.-smoothstep(.003,.028,min(side.x,side.y));
      float worn=edge*smoothstep(.64,.89,mottling(p*vec2(33.,27.)+seed))*step(.255,vLocal.z);
      paint=mix(paint,vec3(.50,.35,.20),worn*.37);
      materialRoughness+=worn*.15;
    }
    materialRoughness=clamp(materialRoughness+topcoat*.13,.17,.88);
  }
  if(metal>.5){
    float faintScratch=mottling(vLocal.xy*vec2(96.,14.))-.5;
    materialRoughness=clamp(materialRoughness+.12*faintScratch,.18,.45);
    paint*=1.+faintScratch*.095;
  }
  if(needleSurface>.5){
    vec2 branch=vec2(atan(vWorld.z+.11,vWorld.x+.08)*2.0+vWorld.y*.5,vWorld.y);
    float needles=noise(branch*vec2(117.,48.))-.5;
    float boughs=mottling(branch*vec2(7.5,15.))-.5;
    float coverage=1.;
    #ifdef HAS_DERIVATIVES
    coverage=1.-smoothstep(.45,1.55,max(fwidth(branch.x)*117.,fwidth(branch.y)*48.));
    #endif
    paint*=1.+boughs*.22+needles*.29*coverage;
  }
  if(moulded>.5){
    vec3 weights=pow(abs(n),vec3(6.));
    weights/=max(.001,weights.x+weights.y+weights.z);
    vec3 mould=vLocal*123.;
    float pebble=dot(weights,vec3(noise(mould.zy),noise(mould.xz),noise(mould.xy)))-.5;
    float sheen=dot(weights,vec3(noise(mould.zy*.052),noise(mould.xz*.052),noise(mould.xy*.052)))-.5;
    float attenuation=1.;
    #ifdef HAS_DERIVATIVES
    attenuation=1.-smoothstep(.35,1.8,max(max(fwidth(mould.x),fwidth(mould.y)),fwidth(mould.z)));
    #endif
    paint*=1.+sheen*.028+pebble*mix(.10,.075,step(1.5,moulded))*attenuation;
    materialRoughness=clamp(materialRoughness+sheen*.095+pebble*.16*attenuation,.24,.88);
  }
  if(vhsFinish>.5){
    vec2 p=vLocal.xy-vec2(0.,${scene.tv.slot[0].toFixed(5)});
    vec2 first=(p-vec2(-.27,.032))*vec2(7.,135.);
    vec2 second=(p-vec2(.39,-.047))*vec2(10.,190.);
    float rub=exp(-dot(first,first))+.64*exp(-dot(second,second));
    if(vhsFinish<1.5){
      float fade=.045+.10*mottling(p*vec2(14.,46.))+.19*rub;
      paint=mix(paint,diffuseColor(vec3(.157,.161,.20)),fade);
      materialRoughness=.72;
    }else{
      // Very faint polishing on the molded face, in the same places.
      paint*=1.+.043*rub;
      materialRoughness-=.037*rub;
    }
  }
  if(vhsOptics>.5&&vhsOptics<1.5){
    vec2 paper=vLocal.xy;
    float fibre=.60*noise(paper*vec2(90.,520.))+.40*noise(paper*37.)-.5;
    paint*=1.+.09*fibre;
  }else if(vhsOptics>2.5&&vhsOptics<3.5){
    vec3 offset=vLocal-badgeOrigin;
    vec2 badgeUV=.5+vec2(dot(offset,badgeAxis),-offset.y)*${(0.5 / scene.badge.radius).toFixed(5)};
    paint=diffuseColor(texture2D(badgeMap,badgeUV).rgb);
  }else if(vhsOptics>4.5){
    vec3 offset=vLocal-badgeOrigin;
    vec3 depthAxis=vec3(-badgeAxis.z,0.,badgeAxis.x);
    vec2 labelUV=.5+.5*vec2(dot(offset,badgeAxis),(vhsOptics>5.5?-offset.y:dot(offset,depthAxis)))/frontLabelHalf;
    paint=diffuseColor(texture2D(badgeMap,labelUV).rgb);
  }else if(vhsOptics>3.5&&vhsInspect>.5){
    // The lips of the windows shade the outer edge of the reels.
    vec4 window=vec4(${scene.tapeWindow.map((value) => value.toFixed(6)).join(',')});
    vec2 relative=abs(vec2(abs(vLocal.x),vLocal.z-${scene.tv.slot[1].toFixed(6)})-window.xy)/window.zw;
    paint*=1.-.19*smoothstep(.58,1.04,max(relative.x,relative.y));
  }
  if(stickerPrint>.5){
    vec2 paper=vLocal.xz;
    float inkClouds=noise(paper*79.)-.5;
    float fibres=noise(paper*vec2(260.,410.))-.5;
    float detail=1.;
#ifdef HAS_DERIVATIVES
    detail=1.-smoothstep(.40,1.20,max(fwidth(paper.x),fwidth(paper.y))*410.);
#endif
    if(stickerPrint>2.5){
      float slit=1.-smoothstep(.0006,.0024,abs(paper.x+.38*paper.y-.005));
      paint*=1.+.095*inkClouds+detail*(.17*fibres-.14*slit);
    }else{
      paint*=1.+(stickerPrint>1.5 ? .065 : .032)*inkClouds+.025*detail*fibres;
    }
  }
  float stipple=(noise(floor(vLocal.xy*173.)+floor(vLocal.z*103.))-.5)*.053;
  #ifdef HAS_DERIVATIVES
  vec3 grainPitch=fwidth(vLocal)*vec3(173.,173.,103.);
  stipple*=1.-smoothstep(.55,1.65,max(grainPitch.x,max(grainPitch.y,grainPitch.z)));
  #endif
  vec3 base=paint*(1.+grain+stipple*(1.-metal));
  float nl=max(0.,dot(n,key));
  vec3 fill=normalize(vec3(.75,.37,.73));
  vec3 back=normalize(vec3(.42,.46,-.76));
  float contact=cabinetContact(vWorld,n);
  float ambient=(.10+max(n.y,0.)*.09)*contact;
  float rim=max(0.,dot(n,back))*.29;
  float fillLight=max(0.,dot(n,fill))*.24;
  vec3 indirect=vec3(1.04,.99,.93)*(ambient+studio*(.14+fillLight+rim)*contact);
  vec3 groundBounce=vec3(.10,.075,.051)*studio*max(0.,-n.y);
  // Cool night fill plus a directional highlight from the upper-left moon.
  float moonFacing=max(0.,dot(n,normalize(vec3(-.61,.75,.25))));
  vec3 nightLight=vec3(.39,.53,1.)*(.024+.075*moonFacing);
  vec3 light=indirect+groundBounce+nightLight+studio*visible*nl*vec3(1.00,.94,.86);
  vec3 f0=mix(vec3(.035),base,metal);
  vec3 fresnel=f0+(1.-f0)*pow(1.-max(0.,dot(n,v)),5.);
  float reflection=softbox(r,key,vec2(.12,.23)+materialRoughness*.38)*visible
                 +softbox(r,fill,vec2(.11,.33)+materialRoughness*.20)*.26
                 +softbox(r,back,vec2(.19,.43))*.20;
  vec3 result=base*light*(1.-metal*.80)+fresnel*reflection*studio*(1.5-.80*materialRoughness);
  if(n.z>.7&&abs(vWorld.x)<1.68&&vWorld.y>5.6&&vWorld.y<6.37&&abs(vWorld.z+1.0125)<.012){
    float starShade=0.;
    for(int i=0;i<5;i++){
      vec2 offset=(vWorld.xy-hangingStarShade[i].xy)/hangingStarShade[i].z;
      starShade=max(starShade,hangingStarShade[i].w*exp(-2.2*dot(offset,offset)));
    }
    result*=1.-starShade;
  }
  if(lit>.5&&abs(vWorld.x)>2.0){
    vec3 projector=treeProjectors(vWorld,n,false);
    result+=(base*.68+vec3(.14))*projector;
  }
  if(stickerPrint>.5&&stickerPrint<2.5&&dot(n,v)>0.){
    vec3 coatingLight=normalize(vec3(-.35,.76,.57));
    float glaze=softbox(r,coatingLight,vec2(.30,.13));
    result+=vec3(1.,.97,.91)*glaze*(.065+.12*pow(1.-max(dot(n,v),0.),2.));
  }
  if(stickerFill>.5){
    float paperFacing=max(0.,dot(n,v));
    result+=base*(.12+.12*paperFacing)*vec3(1.,.96,.89);
  }
  if(vhsInspect>.5){
    vec3 softKey=normalize(v+vec3(-.28,.48,.12));
    vec3 softFill=normalize(v+vec3(.61,-.23,0.));
    float surround=.11+.16*max(0.,dot(n,softKey))+.06*max(0.,dot(n,softFill));
    result+=base*surround+fresnel*softbox(r,softKey,vec2(.42,.58))*.18;
  }
  if(vhsOptics>1.5&&vhsOptics<2.5){
    vec3 filmLight=normalize(vec3(-.12,.51,-.85));
    float stripe=softbox(r,filmLight,vec2(.83,.12));
    float height=(vLocal.y-${scene.tv.slot[0].toFixed(5)})/${((1.27 * scene.tv.tapeDimensions[1]) / 2.5).toFixed(5)};
    float bandOffset=(height-.055+.17*dot(n,v))/.25;
    float softBand=exp(-bandOffset*bandOffset);
    result*=.83;
    result+=vec3(.16,.122,.097)*stripe*(.42+.20*vhsInspect);
    result+=vec3(.037,.031,.026)*softBand*vhsInspect;
  }
  if(chromeFinish.x>0.){
    float polish=1.-clamp(materialRoughness,0.,1.);
    vec3 environment=chromeStudio(vWorld,r,polish,chromeFinish.y);
    // Backward rays near the panel see dark plastic rather than a light card.
    float caseDepth=(vWorld.z-.273)/max(.008,-r.z);
    vec2 atPanel=vWorld.xy+max(0.,caseDepth)*r.xy;
    float cabinet=smoothstep(.04,.48,-r.z)*step(0.,caseDepth)
                  *(1.-smoothstep(1.18,1.49,abs(atPanel.x)))
                  *smoothstep(1.88,2.06,atPanel.y)*step(atPanel.y,5.40);
    environment=mix(environment,vec3(.024,.029,.037),cabinet*.64);
    float lightFromTube=chromeCard(vWorld,r,
      vec3(0.,${scene.tv.screen[2].toFixed(4)},.319),
      vec3(0.,0.,1.),vec2(${(scene.tv.screen[0] * 0.43).toFixed(4)},${(scene.tv.screen[1] * 0.43).toFixed(4)}),.36);
    environment+=lightFromTube*tubeRadiance*.37;
    vec3 chromium=mix(vec3(.73,.76,.80),vec3(.98),pow(1.-max(0.,dot(n,v)),5.));
    vec3 chrome=environment*chromium+base*light*.056;
    result=mix(result,chrome,chromeFinish.x);
  }
  if(lit>.5){
    for(int i=0;i<${scene.bulbs.length};i++){
      vec3 d=bulbs[i]-vWorld;
      float falloff=.36/(.20+dot(d,d)*2.1);
      result+=base*vec3(1.,.54,.21)*falloff*(.18+.82*max(dot(n,normalize(d)),0.));
    }
  }
  if(lit>.5&&abs(vWorld.x)<2.85&&vWorld.y<6.95&&vWorld.y>1.10&&vWorld.z>-.65){
    for(int i=0;i<9;i++){
      vec4 lamp=garlandLight[i];
      vec3 delta=lamp.xyz-vWorld;
      vec3 tint=lamp.w<.5?vec3(1.,.54,.17):lamp.w<1.5?vec3(1.,.13,.09):
                lamp.w<2.5?vec3(.31,1.,.18):vec3(.24,.59,1.);
      float strength=lamp.w<.5?garlandStrength[0]:lamp.w<1.5?garlandStrength[1]:
                     lamp.w<2.5?garlandStrength[2]:garlandStrength[3];
      float spill=.115*strength/(.14+dot(delta,delta)*6.8);
      result+=base*tint*spill*(.25+.75*max(dot(n,normalize(delta)),0.));
    }
  }
  ${[
    [scene.ceilingLamps, 3.4, 6.46, 0.78],
    [scene.shelfLamps, 1.15, 1.84, 0.49],
  ]
    .map(
      ([lamps, bottom, top, power]) => `
  if(lit>.5&&abs(vWorld.x)<2.1&&vWorld.y>${bottom}&&vWorld.y<${top}&&vWorld.z>-1.12){
    ${lamps
      .map(
        ([x, y, z, green]) => `{
      vec3 delta=vec3(${[x, y, z].map((value) => value.toFixed(3)).join(',')})-vWorld;
      vec3 toLamp=normalize(delta+vec3(0.,.0001,0.));
      float beam=smoothstep(-.18,.66,toLamp.y);
      float spill=(.26+.74*beam)*${power}/(.40+dot(delta,delta)*2.25);
      vec3 tint=${green ? 'vec3(.26,1.,.21)' : 'vec3(1.,.18,.12)'};
      float diffuse=max(dot(n,toLamp),0.);
      result+=(base*.94+vec3(.04))*tint*spill*(.23+.77*diffuse);
      if(wood>.5){
        float sheen=pow(max(dot(reflect(-toLamp,n),v),0.),5.);
        result+=tint*spill*diffuse*sheen*.11;
      }
      if(metal>.35&&vWorld.y>5.57&&vWorld.y<6.40){
        float reflected=pow(max(dot(reflect(-toLamp,n),v),0.),mix(42.,10.,materialRoughness));
        result+=tint*spill*(fresnel*.82+vec3(.045))*reflected*diffuse;
      }
    }`
      )
      .join('')}
  }`
    )
    .join('')}
  if(max(tubeRadiance.r,max(tubeRadiance.g,tubeRadiance.b))>.001){
    float screenSpill=tubeLight(vWorld,n);
    vec2 nearby=tubeNearbyLight(vWorld,n);
    vec3 nearbyColor=tubeLocalColor(vWorld.xy);
    result+=nearbyColor*((base*1.62+fresnel*.25)*screenSpill+
                         (base*.60+vec3(.037,.040,.047))*nearby.y+
                         (base*.52+fresnel*.08)*nearby.x);
  }
  if(standbyLED>.001){
    vec3 delta=vWorld-vec3(${scene.tv.standbyLamp.map((n) => n.toFixed(5)).join(',')});
    float halo=exp(-320.*dot(delta.xy,delta.xy)-2200.*delta.z*delta.z);
    result+=vec3(.12,.004,.001)*standbyLED*halo*max(n.z,0.);
  }
  if(hintedDrawer>.5&&vWorld.z>-.08&&vWorld.z<.68){
    vec2 delta=vWorld.xy-hintedDrawerCenter;
    vec2 box=abs(delta)-vec2(.433,.354);
    float seam=length(max(box,0.))+min(max(box.x,box.y),0.);
    if(seam>-.12&&seam<.31){
      float lower=(1.-smoothstep(-.30,.04,delta.y));
      float escape=exp(-abs(seam)*31.)*(.6+lower*.55);
      float spill=exp(-abs(seam)*10.)*(1.-smoothstep(.14,.30,abs(seam)));
      float facing=.30+.70*max(n.z,0.);
      float depth=exp(-5.*abs(vWorld.z-.27));
      float light=escape*.87+spill*.63;
      if(drawerFinish==hintedDrawer){
        // The opaque front blocks the light. Only the recessed sides can catch it.
        float side=1.-smoothstep(.08,.32,n.z);
        light=(escape*.49+spill*.19)*side;
      }
      result+=vec3(1.,.61,.20)*light*facing*depth;
    }
  }
  result+=base*deckLight*studio*(.16+.12*max(0.,n.z));
  result+=base*emissive;
  if(shadeMode>.5){
    gl_FragColor=vec4(base*emissive*.43,1.);
    return;
  }
  result*=1.-hoverShade;
  result=result/(1.+result*.36);
  gl_FragColor=vec4(displayColor(result),1.);
}`;
  function program(v, f) {
    const p = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const model = program(vertex, fragment);
  const depthProgram = program(
    `attribute vec3 position;
uniform vec3 shift,shadowRight,shadowUp,shadowAxis;
uniform mat3 objectBasis;
${hatchTransform}
varying mediump float depthValue;
void main(){
  vec3 w=objectBasis*turnAroundHinge(position)+shift;
  depthValue=dot(w,shadowAxis)/24.+.5;
  gl_Position=vec4(dot(w,shadowRight)/7.5,dot(w,shadowUp)/7.5,depthValue*2.-1.,1.);
}`,
    `precision mediump float;
varying mediump float depthValue;
void main(){
  float hi=floor(depthValue*255.)/255.;
  gl_FragColor=vec4(hi,fract(depthValue*255.),0.,1.);
}`
  );
  const fullscreenVertex = `
attribute vec2 xy;
varying mediump vec2 uv;
void main(){uv=xy*.5+.5;gl_Position=vec4(xy,0.,1.);}
`;
  const blurProgram = program(
    fullscreenVertex,
    `
precision mediump float;
varying mediump vec2 uv;
uniform sampler2D image;
uniform vec2 stepUV;
void main(){
  vec4 sum=texture2D(image,uv)*.227027;
  sum+=(texture2D(image,uv+stepUV*1.384615)+texture2D(image,uv-stepUV*1.384615))*.316216;
  sum+=(texture2D(image,uv+stepUV*3.230769)+texture2D(image,uv-stepUV*3.230769))*.070270;
  gl_FragColor=sum;
}
`
  );
  const groundProgram = program(
    fullscreenVertex,
    `
precision mediump float;
varying mediump vec2 uv;
uniform sampler2D keyDepth;
uniform vec3 shadowRight,shadowUp,shadowAxis;
uniform float planeY;
void main(){
  vec2 pos=(uv-.5)*22.;
  vec3 p=vec3(pos.x,planeY,pos.y);
  vec3 at=vec3(dot(p,shadowRight)/15.,dot(p,shadowUp)/15.,dot(p,shadowAxis)/24.)+.5;
  float bounds=step(.007,at.x)*step(at.x,.993)*step(.007,at.y)*step(at.y,.993);
  float blocked=0.;
  for(int i=0;i<8;i++){
    float theta=6.283185*float(i)/8.;
    vec2 encodedDepth=texture2D(keyDepth,at.xy+vec2(cos(theta),sin(theta))*.0021).rg;
    float d=encodedDepth.r+encodedDepth.g/255.;
    blocked+=1.-smoothstep(at.z-.0017,at.z-.0011,d);
  }
  gl_FragColor=vec4(vec3(bounds*blocked*.125),1.);
}
`
  );
  const finishProgram = program(
    fullscreenVertex,
    `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec2 uv;
uniform sampler2D image,emission,depthImage;
uniform vec2 pixel;
uniform float hasDepth,backdrop,bloomGain,contactGain,edgeGain;
float luminance(vec4 s){
  return dot(s.rgb,vec3(.299,.587,.114))+(1.-s.a)*backdrop;
}
vec4 edgeFilter(vec4 center){
  float nw=luminance(texture2D(image,uv+vec2(-1.,1.)*pixel));
  float ne=luminance(texture2D(image,uv+vec2(1.,1.)*pixel));
  float sw=luminance(texture2D(image,uv+vec2(-1.,-1.)*pixel));
  float se=luminance(texture2D(image,uv+vec2(1.,-1.)*pixel));
  float m=luminance(center);
  float low=min(m,min(min(nw,ne),min(sw,se)));
  float high=max(m,max(max(nw,ne),max(sw,se)));
  if(high-low<max(.025,.16*high))return center;
  vec2 d=vec2(-nw-ne+sw+se,nw+sw-ne-se);
  float reduce=max(.01,(nw+ne+sw+se)*.037);
  d=clamp(d/(min(abs(d.x),abs(d.y))+reduce),vec2(-6.),vec2(6.))*pixel;
  vec4 inner=.5*(texture2D(image,uv-d*.167)+texture2D(image,uv+d*.167));
  vec4 outer=.5*inner+.25*(texture2D(image,uv-d*.5)+texture2D(image,uv+d*.5));
  float test=luminance(outer);
  return mix(center,(test<low||test>high)?inner:outer,edgeGain);
}
float distanceAt(vec2 p){
  return ${depthOffset.toFixed(9)}/max(.001,${depthScale.toFixed(9)}-texture2D(depthImage,p).r);
}
float contactPair(vec2 dir,float z,float radius){
  float a=z-distanceAt(uv+dir*radius);
  float b=z-distanceAt(uv-dir*radius);
  float closer=max(a,b);
  float slope=max(0.,-min(a,b));
  float contact=closer-min(slope*.75,.16);
  return smoothstep(.023,.135,contact)*(1.-smoothstep(.21,.52,closer));
}
void main(){
  vec4 center=texture2D(image,uv);
  vec4 base=edgeFilter(center);
  vec3 glow=bloomGain>0.?texture2D(emission,uv).rgb:vec3(0.);
  if(hasDepth>.5&&contactGain>0.&&center.a>.94){
    float z=distanceAt(uv);
    float scale=clamp(.205*1.56/z,.003,.032);
    vec2 aspect=vec2(pixel.x/pixel.y,1.);
    float ao=contactPair(aspect*vec2(1.,0.),z,scale)
            +contactPair(aspect*vec2(0.,1.),z,scale)
            +contactPair(aspect*vec2(.707,.707),z,scale*.73)
            +contactPair(aspect*vec2(.707,-.707),z,scale*.73);
    float protect=smoothstep(.03,.19,max(glow.r,max(glow.g,glow.b)));
    base.rgb*=1.-ao*.25*contactGain*(1.-.85*protect);
  }
  float glowMax=max(glow.r,max(glow.g,glow.b));
  float aura=clamp(glowMax*bloomGain*.78,0.,.4);
  float alpha=base.a+(1.-base.a)*aura;
  vec3 auraColor=sqrt(glow/max(.001,glowMax));
  vec3 inside=sqrt(max(vec3(0.),base.rgb*base.rgb+glow*bloomGain*.28*base.a));
  vec3 rgb=inside+(1.-base.a)*auraColor*aura;
  gl_FragColor=vec4(min(vec3(alpha),rgb),alpha);
}
`
  );
  return { model, depthProgram, blurProgram, groundProgram, finishProgram };
}
