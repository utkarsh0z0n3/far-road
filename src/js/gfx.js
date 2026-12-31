// Shared look: global uniforms, sky, fog, surface textures and the camera/film post-processing chain.
import * as THREE from 'three';

// Every material in the game reads these, so one change (rain, dusk...) reaches everything at once.
export const G = {
  uFrame: { value: 0 },                      // changes the sampling pattern every frame, so frames can be averaged
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uTun: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogK: { value: new THREE.Vector4(0.0002, 0.004, 0, 1) },       // density, height falloff, base height, sun glow
  uSky: { value: null }, uNoise: { value: null }, uOff: { value: new THREE.Vector2() }, uWind: { value: 1 }, uGlowC: { value: new THREE.Color(0, 0, 0) }, uNight: { value: 0 }, uTunC: { value: 0 }, uLampC: { value: 0 }, uCube: { value: null }, uCubeOn: { value: 0 },
};

export const SKY_LIB = /* glsl */`
uniform sampler2D uSky; uniform vec3 uSunDir, uSunCol, uGlowC; uniform vec4 uFogK;
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.))/1.5707963; return vec2(atan(d.z,d.x)*.15915494+.5,.5+.5*sign(e)*sqrt(abs(e))); }
vec3 skyAt(vec3 d){ return textureLod(uSky,skyUV(d),0.).rgb; }
vec3 airColor(vec3 d){
  vec3 h=normalize(vec3(d.x,max(d.y,0.)*.6+.035,d.z)); float s=max(dot(d,uSunDir),0.);
  return skyAt(h)+uSunCol*(pow(s,10.)*.055+pow(s,60.)*.12)*uFogK.w+uGlowC*(1.-.75*clamp(d.y*2.2,0.,1.));
}
float airAmount(vec3 cam,vec3 d,float L){
  float b=uFogK.y, k=d.y*b*L, base=exp(-clamp(cam.y-uFogK.z,-60.,900.)*b);
  float integ=abs(k)>1e-3?(1.-exp(-clamp(k,-6.,40.)))/k:1.;
  return 1.-exp(-uFogK.x*base*L*integ);
}`;

THREE.ShaderChunk.fog_pars_vertex = `varying vec3 vWP;`;
THREE.ShaderChunk.fog_vertex = `{ vec4 wp4=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wp4=instanceMatrix*wp4;
#endif
 vWP=(modelMatrix*wp4).xyz; }`;
THREE.ShaderChunk.fog_pars_fragment = `varying vec3 vWP;\n${SKY_LIB}`;
THREE.ShaderChunk.fog_fragment = `{ vec3 vd=vWP-cameraPosition; float L=length(vd); vd/=max(L,1e-3);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,airColor(vd),airAmount(cameraPosition,vd,L)); }`;

// Lamps that are off or out of reach, and surfaces facing away from the sun, cost nothing.
{ const k = 'lights_fragment_begin', call = 'RE_Direct( directLight, geometryPosition', s = THREE.ShaderChunk[k]; if (s.includes(call)) THREE.ShaderChunk[k] = s.split(call).join('if ( directLight.visible ) ' + call).replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.visible = dot( geometryNormal, directLight.direction ) > 0.0;'); }
// Soft shadows: crisp where a thing touches the ground, softer the further its shadow falls. shadowRadius carries map size per metre.
{ const k = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[k], a = src.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;\n\t\t\tfloat dx = texelSize.x;'), b = src.indexOf('( 1.0 / 9.0 );', a) + 14;
  if (a > 0) THREE.ShaderChunk[k] = ('uniform float uFrame;\n' + src.slice(0, a) + `if ( shadowRadius > 0.0 && shadowRadius < 0.5 ) {
      float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * uFrame, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853, near = 0.0, hits = 0.0; float tx = 1.0 / shadowMapSize.x, wide = max( 0.9 * shadowRadius, 2.0 * tx );
      for ( int i = 0; i < 5; i ++ ) { float r = sqrt( ( float( i ) + 0.5 ) / 5.0 ), t = turn + float( i ) * 2.39996; float d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + vec2( cos( t ), sin( t ) ) * r * wide ) ); if ( d < shadowCoord.z - 0.00022 ) { near += d; hits += 1.0; } }
      if ( hits > 0.5 ) { float gap = ( shadowCoord.z - near / hits ) * 899.0, pen = clamp( gap * 0.02, 0.0, 0.85 ), rad = max( pen * shadowRadius, 1.1 * tx ), z = shadowCoord.z - pen * 0.00035; shadow = 0.0;
        for ( int i = 0; i < 7; i ++ ) { float r = sqrt( ( float( i ) + 0.5 ) / 7.0 ), t = turn + float( i ) * 2.39996; shadow += texture2DCompare( shadowMap, shadowCoord.xy + vec2( cos( t ), sin( t ) ) * r * rad, z ); } shadow /= 7.0; }
    } else {
      ` + src.slice(a, b) + ` }` + src.slice(b)).replace('return mix( 1.0, shadow, shadowIntensity );', 'vec2 rim = abs( shadowCoord.xy / shadowCoord.w - 0.5 ); shadow = mix( shadow, 1.0, smoothstep( 0.43, 0.495, max( rim.x, rim.y ) ) ); return mix( 1.0, shadow, shadowIntensity );'); }

/** Attach the global uniforms and optional shader edits to a built-in material. */
export function wire(mat, edit = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, G, edit.uniforms || {});
    for (const stage of ['vertex', 'fragment']) {
      const key = stage + 'Shader';
      if (edit[stage + 'Pars']) sh[key] = sh[key].replace('#include <common>', '#include <common>\n' + edit[stage + 'Pars']);
      for (const [at, code] of Object.entries(edit[stage] || {})) sh[key] = sh[key].replace(at, code);
    }
    // Parts of the player's car: marked so motion blur skips them, and lit by passing lamps inside tunnels.
    if (edit.own) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTunC,uLampC;' + (edit.shiny ? ' uniform samplerCube uCube; uniform float uCubeOn;' : ''))
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { float dim=(1.-.95*uTunC)*${(edit.dim || 1).toFixed(3)}; vec3 wn=inverseTransformDirection(normal,viewMatrix); reflectedLight.indirectDiffuse*=dim; reflectedLight.indirectSpecular*=dim;
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.76,.46)*uTunC*uLampC*(.25+.75*max(wn.y,0.))*${(edit.dim || 1).toFixed(3)}*.8; }` + (edit.shiny ? `
          // Polished parts mirror the actual surroundings, filmed from the car as it drives.
          if(uCubeOn>0.){ vec3 cn=normal;
          #ifdef USE_CLEARCOAT
            cn=geometryClearcoatNormal;
          #endif
            float nv=max(dot(cn,geometryViewDir),0.),f5=pow(1.-nv,5.); vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,cn),viewMatrix);
            vec3 F=material.specularColor+(1.-material.specularColor)*f5*(1.-roughnessFactor*.6); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,min(textureLod(uCube,rw,roughnessFactor*7.).rgb,vec3(14.))*F,uCubeOn);
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect=mix(clearcoatSpecularIndirect,min(textureLod(uCube,rw,.4).rgb,vec3(14.))*(.045+.955*f5),uCubeOn);
          #endif
          }` : ''))
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a=min(gl_FragColor.a,.5);');
    }
  };
  mat.customProgramCacheKey = () => (edit.key || '') + (edit.own ? 'o' : '') + (edit.shiny ? 's' : '');
  return mat;
}

// ---- full-screen pass helper ----------------------------------------------
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadGeo = new THREE.BufferGeometry();
quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export class Pass {
  constructor(fragment, uniforms = {}, defines = {}) {
    this.u = uniforms;
    this.mat = new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: 'varying vec2 vUv;\n' + fragment });
    this.mesh = new THREE.Mesh(quadGeo, this.mat); this.mesh.frustumCulled = false;
  }
  run(renderer, target) { renderer.setRenderTarget(target); renderer.render(this.mesh, quadCam); }
}

// ---- tileable surface textures, painted by the graphics card at start-up ----
const TILE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ return vec2(h21(p),h21(p+71.7)); }
float vn(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(mod(i,n)),h21(mod(i+vec2(1,0),n)),f.x),mix(h21(mod(i+vec2(0,1),n)),h21(mod(i+1.,n)),f.x),f.y); }
float fb(vec2 u,float n,int o){ float a=.5,s=0.; for(int i=0;i<o;i++){ s+=a*vn(u*n+float(i)*17.,n); n*=2.; a*=.5; } return s; }
vec2 cell(vec2 u,float n){ vec2 p=u*n,i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
  vec2 g=vec2(x,y),o=h22(mod(i+g,n)); float d=length(g+o-f); if(d<a){b=a;a=d;}else b=min(b,d);} return vec2(a,b); }
`;
const SURF = {
  asphalt: [0.8, `float H(vec2 u){ vec2 c=cell(u,120.),e=cell(u+.31,64.); return smoothstep(.55,.1,c.x)*.55+smoothstep(.5,.12,e.x)*.45+fb(u,8.,4)*.25; }
    vec4 A(vec2 u,float h){ vec2 q=floor(u*120.); float g=h21(q); vec3 c=mix(vec3(.05,.052,.055),vec3(.15,.147,.142),h*.72+g*.12); c*=.82+.36*fb(u,4.,4); return vec4(c,.93-.16*h); }`],
  rock: [5.5, `float H(vec2 u){ vec2 w=u+.05*vec2(fb(u,5.,4),fb(u+.5,5.,4)); vec2 c=cell(w,7.),d=cell(w+.2,19.); float s=fb(vec2(w.x*1.,w.y*4.),4.,5);
      return .42*smoothstep(0.,.35,c.y-c.x)+.2*smoothstep(0.,.3,d.y-d.x)+.5*s+.18*fb(u,40.,3); }
    vec4 A(vec2 u,float h){ vec3 c=mix(vec3(.105,.1,.098),vec3(.36,.345,.325),smoothstep(.25,1.05,h)); float l=smoothstep(.56,.75,fb(u+.3,9.,5)); c=mix(c,vec3(.2,.205,.12),l*.45); return vec4(c*(.8+.4*fb(u,3.,3)),.88); }`],
  grass: [2.6, `float H(vec2 u){ float s=0.; for(int i=0;i<4;i++){ float f=float(i); vec2 q=u*mat2(1.,f-1.5,-(f-1.5),1.); vec2 p=vec2(q.x*70.,q.y*14.); s=max(s,vn(p+f*9.,70.)*(.6+.4*vn(u*30.+f,30.))); } return s*.8+fb(u,12.,4)*.4; }
    vec4 A(vec2 u,float h){ float m=fb(u,6.,5); vec3 g=mix(vec3(.052,.068,.022),vec3(.17,.19,.062),h); vec3 dry=mix(vec3(.12,.095,.045),vec3(.3,.25,.13),h); return vec4(mix(g,dry,smoothstep(.42,.72,m)*.62),.95); }`],
  dirt: [3.2, `float H(vec2 u){ vec2 c=cell(u,26.),e=cell(u+.4,60.); return .5*smoothstep(.42,.1,c.x)*step(.55,h21(floor(u*26.)))+.3*smoothstep(.45,.1,e.x)+fb(u,7.,6)*.7; }
    vec4 A(vec2 u,float h){ vec3 c=mix(vec3(.13,.098,.068),vec3(.33,.27,.2),smoothstep(.25,.95,h)); return vec4(c*(.75+.5*fb(u+.7,4.,4)),.96); }`],
  sand: [0.75, `float H(vec2 u){ float w=fb(u,4.,4); return .5+.32*sin((u.y*16.+w*2.2)*6.2831853)*(.35+.65*vn(u*5.,5.))+.12*fb(u,60.,3); }
    vec4 A(vec2 u,float h){ vec3 c=mix(vec3(.46,.31,.18),vec3(.58,.41,.25),h*.8+.2*fb(u,9.,4)); return vec4(c,.93); }`],
  snow: [1.2, `float H(vec2 u){ return fb(u,5.,6)*.8+.12*vn(u*90.,90.); }
    vec4 A(vec2 u,float h){ return vec4(vec3(.8,.84,.89)*(.93+.1*h),.62-.12*vn(u*150.,150.)); }`],
  bark: [6., `float H(vec2 u){ vec2 w=vec2(u.x+.03*fb(u,6.,4),u.y); vec2 c=cell(vec2(w.x,w.y*.25+.0),12.); float r=vn(vec2(w.x*22.,w.y*4.),22.); return .6*smoothstep(0.,.4,c.y-c.x)+.5*r+.15*fb(u,30.,3); }
    vec4 A(vec2 u,float h){ return vec4(mix(vec3(.045,.032,.025),vec3(.2,.15,.115),h*.85),.95); }`],
  concrete: [1.3, `float H(vec2 u){ return fb(u,14.,5)*.5+.5-.45*smoothstep(.16,.04,cell(u,22.).x)*step(.7,h21(floor(u*22.)+3.)); }
    vec4 A(vec2 u,float h){ float s=fb(vec2(u.x,u.y*.2),10.,5); return vec4(mix(vec3(.2,.195,.185),vec3(.42,.41,.385),fb(u,4.,5)*.9+h*.15)*(.78+.4*s),.85); }`],
};
export const TEX = {}; let targets = [];
export function makeTextures(renderer, size, aniso) {
  targets.forEach(r => r.dispose()); targets = [];
  const noise = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  new Pass(TILE + 'void main(){ gl_FragColor=vec4(fb(vUv,4.,6),fb(vUv+.37,8.,5),fb(vUv+.71,16.,4),vn(vUv*64.,64.)); }').run(renderer, noise);
  G.uNoise.value = noise.texture; targets.push(noise);
  for (const [name, [bump, code]] of Object.entries(SURF)) {
    const opt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, depthBuffer: false };
    const a = new THREE.WebGLRenderTarget(size, size, { ...opt, colorSpace: THREE.SRGBColorSpace }), n = new THREE.WebGLRenderTarget(size, size, opt);
    new Pass(TILE + code + 'void main(){ float h=H(vUv); gl_FragColor=vec4(A(vUv,h).rgb,1.); }').run(renderer, a);
    new Pass(TILE + code + `void main(){ float e=1./${size}.; float h=H(vUv),x=H(vUv+vec2(e,0)),y=H(vUv+vec2(0,e)); vec2 g=vec2(h-x,h-y)*${(bump * size / 512 * 6).toFixed(2)};
      vec3 n=normalize(vec3(g,1.)); gl_FragColor=vec4(n.xy*.5+.5,A(vUv,h).a,clamp(h,0.,1.)); }`).run(renderer, n);
    targets.push(a, n); TEX[name] = a.texture; TEX[name + 'N'] = n.texture;
  }
  renderer.setRenderTarget(null);
}

// ---- sky --------------------------------------------------------------------
const lutFrag = /* glsl */`uniform vec3 sun; uniform float cover,night,haze; uniform vec3 moonGlow;
const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6); const float bM=5e-6,R0=6371e3,R1=6451e3;
vec2 ray(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r,q=b*b-c; if(q<0.)return vec2(1e9,-1e9); q=sqrt(q); return vec2(-b-q,-b+q); }
vec3 scatter(vec3 d,vec3 s){ vec3 o=vec3(0,R0+60.,0); float t=ray(o,d,R1).y; float st=t/20.; vec3 r=vec3(0),m=vec3(0); float oR=0.,oM=0.;
  for(int i=0;i<20;i++){ vec3 p=o+d*(float(i)+.5)*st; float h=length(p)-R0; float dR=exp(-h/8000.)*st,dM=exp(-h/1300.)*st; oR+=dR; oM+=dM;
    float lt=ray(p,s,R1).y/6.; float lR=0.,lM=0.; bool dark=false; for(int j=0;j<6;j++){ vec3 q=p+s*(float(j)+.5)*lt; float g=length(q)-R0; if(g<-200.){dark=true;break;} lR+=exp(-g/8000.)*lt; lM+=exp(-g/1300.)*lt; }
    if(!dark){ vec3 a=exp(-(bR*(oR+lR)+bM*haze*1.1*(oM+lM)+vec3(.65e-6,1.88e-6,.085e-6)*(oR+lR)*1.0)); r+=dR*a; m+=dM*a; } }
  float mu=dot(d,s),g=.76; float pR=.0596831*(1.+mu*mu),pM=.1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  return 19.*(r*bR*pR+m*bM*haze*pM); }
void main(){ float y=vUv.y*2.-1.; float e=sign(y)*y*y*1.5707963,a=(vUv.x-.5)*6.2831853; vec3 d=vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)); d.y=max(d.y,.004); d=normalize(d);
  vec3 c=scatter(d,sun); c+=scatter(vec3(d.x,abs(d.y),d.z),vec3(-sun.x,.35,-sun.z))*.0;
  { float q=dot(c,vec3(.3,.45,.25)); c=mix(c,q*vec3(.8,.98,1.22),.6*smoothstep(.02,.3,sun.y)); c*=mix(vec3(1.1,.9,1.02),vec3(1.),smoothstep(.05,.45,sun.y)); }
  float L=dot(c,vec3(.25,.6,.15)); vec3 grey=vec3(.86,.93,1.)*L; float avg=max(sun.y,0.)*.5+.02*smoothstep(-.18,.05,sun.y);
  c=mix(c,(grey*.35+vec3(.82,.9,1.)*avg*.62)*(.78+.3*d.y),cover);
  c+=mix(vec3(.0024,.0041,.009),vec3(.0085,.0098,.0125),cover)*(1.-.45*d.y)*night+moonGlow*night*.004;
  gl_FragColor=vec4(c,1.); }`;

const domeFrag = /* glsl */`varying vec3 vD; uniform sampler2D uNoise; uniform float uFrame,uTime,cover,night,flash; uniform vec3 moonDir,cloudLit,cloudDark; uniform vec2 cam;
${SKY_LIB}
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float lodB; float dens(vec2 p,float h){ float b=textureLod(uNoise,p*.000045+uTime*.00002,lodB-6.4).r*.62+textureLod(uNoise,p*.00019-uTime*.00003,lodB-4.4).g*.38; b+=(textureLod(uNoise,p*.0011+h*.13,lodB-1.8).b-.48)*.2+(textureLod(uNoise,p*.0043-h*.21,lodB+.1).r-.48)*.07;
  float t=mix(.62,.33,cover); return smoothstep(t,t+mix(.2,.26,cover),b-abs(h-.35)*.2); }
float soft(vec2 p,float h){ float b=textureLod(uNoise,p*.000045+uTime*.00002,lodB-6.4).r*.62+textureLod(uNoise,p*.00019-uTime*.00003,lodB-4.4).g*.38+(textureLod(uNoise,p*.0011+h*.13,lodB-1.8).b-.48)*.2; float t=mix(.62,.33,cover); return smoothstep(t,t+mix(.2,.26,cover),b-abs(h-.35)*.2); }
void main(){ vec3 d=normalize(vD); vec3 c=skyAt(d);
  float sd=dot(d,uSunDir); vec3 sunD=uSunCol*(smoothstep(.99994,.99997,sd)*120.+pow(max(sd,0.),900.)*1.6+pow(max(sd,0.),40.)*.05)*(1.-.97*cover);
  if(d.y>-.01){
    vec3 g=d*190.; vec3 i=floor(g); float r=h31(i); vec3 o=vec3(h31(i+3.),h31(i+7.),h31(i+11.))-.5; float st=step(.988,r)*smoothstep(.38,.0,length(fract(g)-.5-o*.5));
    float band=exp(-pow(dot(d,normalize(vec3(.35,.45,-.82)))*3.2,2.)); float dust=texture2D(uNoise,d.xz/(1.+d.y)*.55).r*texture2D(uNoise,d.zx/(1.+d.y)*1.7).g;
    c+=(vec3(.8,.9,1.)*st*(.6+4.*fract(r*917.))*(.8+.2*sin(uTime*3.+r*900.))*.085+vec3(.5,.6,.85)*band*dust*.02)*night*(1.-cover)*smoothstep(0.,.12,d.y);
    float md=dot(d,moonDir); vec3 mt=cross(moonDir,vec3(0,1,0)); vec2 mu=vec2(dot(d,mt),dot(d,cross(mt,moonDir)))*90.; float disc=smoothstep(.999945,.99996,md);
    c+=(disc*(.6+.5*texture2D(uNoise,mu*.12+.3).r)*vec3(1.,.96,.88)*.75+pow(max(md,0.),500.)*.035)*(night*.95+.05)*(1.-.93*cover);
  }
  c+=sunD;
  if(d.y>.015){ float fade=smoothstep(.015,.11,d.y); float a=0.; vec3 lit=vec3(0); lodB=log2(max(1700./(d.y+.035)*.0011/(d.y+.05),.001)); float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))));
    for(int k=0;k<STEPS;k++){ float h=(float(k)+jit)/float(STEPS); vec2 p=cam+d.xz/(d.y+.035)*(1500.+h*110.); float q=dens(p,h); if(q>.012){
        float l=soft(p+uSunDir.xz*210.,min(h+.25,1.))*.6+soft(p+uSunDir.xz*560.,min(h+.5,1.))*.4; float sh=(exp(-l*2.4)*.85+exp(-l*.6)*.15)*(.42+.58*h); float al=1.-exp(-q*7./float(STEPS)); 
        vec3 cc=mix(cloudDark,cloudLit*(1.+.9*pow(max(sd,0.),8.)),sh); lit+=cc*al*(1.-a); a+=al*(1.-a); if(a>.97) break; } }
    c=mix(c,lit/max(a,1e-3),a*fade); }
  c=mix(c,airColor(normalize(vec3(d.x,.03,d.z))),smoothstep(.03+.12*smoothstep(.0003,.004,uFogK.x),-.005,d.y)*smoothstep(.00003,.0009,uFogK.x));
  c=mix(c,airColor(d),smoothstep(.0015,.008,uFogK.x)*.96);
  c+=vec3(.72,.82,1.)*flash*(.35+.65*texture2D(uNoise,d.xz/(abs(d.y)+.3)*.35).r)*smoothstep(-.05,.3,d.y+.1);
  gl_FragColor=vec4(min(c,vec3(200.)),1.); }`;

export class Sky {
  constructor(renderer, steps) {
    this.renderer = renderer;
    this.lut = new THREE.WebGLRenderTarget(256, 192, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, depthBuffer: false });
    G.uSky.value = this.lut.texture;
    this.pass = new Pass(lutFrag, { sun: { value: new THREE.Vector3() }, cover: { value: 0 }, night: { value: 0 }, haze: { value: 1 }, moonGlow: { value: new THREE.Vector3(1, 1, 1) } });
    this.u = { flash: { value: 0 }, cover: { value: 0 }, night: { value: 0 }, moonDir: { value: new THREE.Vector3(0.3, 0.6, 0.2).normalize() }, cloudLit: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() }, cam: { value: new THREE.Vector2() } };
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, defines: { STEPS: steps }, uniforms: { ...G, ...this.u },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }', fragmentShader: domeFrag });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 5;
    // The same sky lights the scene: it is blurred into an environment map whenever the light changes.
    this.envScene = new THREE.Scene();
    const env = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...G, ...this.u, ground: { value: new THREE.Color(0.1, 0.1, 0.08) } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vD; uniform vec3 ground,cloudLit,cloudDark; uniform sampler2D uNoise; uniform float cover; ${SKY_LIB}
        void main(){ vec3 d=normalize(vD); vec3 c=skyAt(vec3(d.x,max(d.y,.02),d.z)); float q=smoothstep(mix(.6,.4,cover),.75,texture2D(uNoise,d.xz/(abs(d.y)+.3)*.4).r)*smoothstep(.02,.3,d.y)*.7; c=mix(c,mix(cloudDark,cloudLit,.6),q);
        vec3 g=ground*(skyAt(vec3(0,1,0))*2.+uSunCol*max(uSunDir.y,0.)*.32); c=mix(g,c,smoothstep(-.12,.03,d.y)); gl_FragColor=vec4(min(c,vec3(12.)),1.); }` });
    this.env = env; this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), env));
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  /** Recompute sky colours; returns the new environment texture. */
  update(sun, cover, night, haze) {
    const p = this.pass.u; p.sun.value.copy(sun); p.cover.value = this.u.cover.value = cover; p.night.value = this.u.night.value = night; p.haze.value = haze;
    this.pass.run(this.renderer, this.lut); this.renderer.setRenderTarget(null);
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 50);
    if (this.rt) this.rt.dispose(); this.rt = rt; return rt.texture;
  }
}
/** Sunlight colour after passing through the air, for a given sun height (sine of elevation). */
export function sunTint(y) {
  const m = 1 / (Math.max(y, 0) + 0.15 * Math.pow(Math.max(0.1, 93.9 - Math.acos(Math.max(Math.min(y, 1), -0.05)) * 57.3), -1.253) + 0.012);
  return [Math.exp(-0.052 * m), Math.exp(-0.118 * m), Math.exp(-0.245 * m)];
}

// ---- film chain ---------------------------------------------------------------
const LUM = 'float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }';
export class Film {
  constructor(renderer) {
    this.r = renderer; this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.first = true;
    this.opt = { bloom: true, rays: true, ao: true, blur: 1, blurTaps: 8 };
    const T = () => ({ value: null }), V = (x = 0) => ({ value: x });
    this.down = new Pass(`${LUM} uniform sampler2D t,ex; uniform vec2 px; uniform float first;
      vec4 s(vec2 o){ return min(texture2D(t,vUv+o*px),vec4(60.)); }
      void main(){ vec4 c=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); c=c*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+s(vec2(0))*.25; 
      gl_FragColor=c; }`, { t: T(), ex: T(), px: { value: new THREE.Vector2() }, first: V() });
    this.up = new Pass(`uniform sampler2D t,b; uniform vec2 px; uniform float k; vec3 s(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ vec3 c=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.); gl_FragColor=vec4(mix(texture2D(b,vUv).rgb,c/16.,k),1.); }`, { t: T(), b: T(), px: { value: new THREE.Vector2() }, k: V(0.6) });
    // Eye adaptation: average brightness, favouring the road ahead, followed slowly and kept inside limits.
    this.meter = new Pass(`${LUM} uniform sampler2D t,prev; uniform float dt,first; void main(){ float s=0.,w=0.; for(int y=0;y<8;y++)for(int x=0;x<10;x++){ vec2 u=(vec2(x,y)+.5)/vec2(10.,8.); float q=exp(-dot((u-vec2(.5,.52))*vec2(1.5,2.2),(u-vec2(.5,.52))*vec2(1.5,2.2))*2.); s+=log(max(min(lum(texture2D(t,u).rgb),6.),1e-4))*q; w+=q; }
      float want=clamp(exp(s/w),.0085,2.6); float p=texture2D(prev,vec2(.5)).r; float v=first>.5?want:mix(p,want,1.-exp(-dt*(want>p?2.6:1.15))); gl_FragColor=vec4(v,0.,0.,1.); }`, { t: T(), prev: T(), dt: V(0.016), first: V(1) });
    this.rays = new Pass(`uniform sampler2D t,depth; uniform vec2 sun; uniform float k; void main(){ vec2 d=(sun-vUv)/28.; vec2 u=vUv+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); vec3 c=vec3(0); float w=1.; 
      for(int i=0;i<28;i++){ if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) c+=min(texture2D(t,u).rgb,vec3(3.))*step(.99999,texture2D(depth,u).r)*w; w*=.955; u+=d; } 
      float f=smoothstep(1.1,.0,length((vUv-sun)*vec2(1.3,1.))); gl_FragColor=vec4(c/28.*k*f,1.); }`, { t: T(), depth: T(), sun: { value: new THREE.Vector2() }, k: V(1) });
    this.ao = new Pass(`uniform sampler2D depth,lit; uniform float uFrame; uniform mat4 iP; uniform vec2 px; uniform float sc; 
      vec3 P(vec2 u){ vec4 q=iP*vec4(vec3(u,texture2D(depth,u).r)*2.-1.,1.); return q.xyz/q.w; }
      void main(){ vec3 p=P(vUv); if(-p.z>140.){ gl_FragColor=vec4(0.,0.,0.,1.); return; } vec3 a=P(vUv+vec2(px.x,0))-p,b=p-P(vUv-vec2(px.x,0)),c=P(vUv+vec2(0,px.y))-p,e=p-P(vUv-vec2(0,px.y)); 
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e)); float R=clamp(-p.z*.09,.18,1.5); vec3 gi=vec3(0.); float s=0.,j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))))*6.283;
      for(int i=0;i<8;i++){ float f=(float(i)+.5)/8.,t=j+float(i)*2.39996; vec2 o=vec2(cos(t),sin(t))*sqrt(f)*R*sc/-p.z; vec3 v=P(vUv+o)-p; float l=length(v); float o1=max(dot(n,v)/max(l,1e-4)-.12,0.); s+=o1*smoothstep(R*1.8,R*.3,l); vec2 o2=o*3.; vec3 v2=P(vUv+o2)-p; float l2=length(v2),w=max(dot(n,v2)/max(l2,1e-4)-.05,0.)*smoothstep(R*7.,R,l2); gi+=min(texture2D(lit,vUv+o2).rgb,vec3(4.))*w; }
      gl_FragColor=vec4(gi/8.,clamp(1.-s/8.*2.1,0.,1.)); }`, { uFrame: G.uFrame, depth: T(), lit: T(), iP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, sc: V(1) });
    // Wet-road reflections. The road marks how mirror-like it is in the alpha channel (above 1); rays are followed across the picture.
    this.ssr = new Pass(`uniform sampler2D t,depth; uniform float uFrame; uniform mat4 iP,P; uniform vec2 px; 
      vec3 at(vec2 u){ vec4 q=iP*vec4(vec3(u,texture2D(depth,u).r)*2.-1.,1.); return q.xyz/q.w; }
      void main(){ gl_FragColor=vec4(0.); float k=texture2D(t,vUv).a-1.; if(k<.02) return; vec3 p=at(vUv); vec2 e=px*2.; vec3 a=at(vUv+vec2(e.x,0))-p,b=p-at(vUv-vec2(e.x,0)),c=at(vUv+vec2(0,e.y))-p,f=p-at(vUv-vec2(0,e.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(f.z)?c:f));
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))); vec3 v=normalize(p); n=normalize(n+vec3(j-.5,0.,fract(j*7.)-.5)*.022*(1.2-min(k,1.))); vec3 r=reflect(v,n); float F=.03+.97*pow(1.-max(dot(-v,n),0.),4.); float s=.25*(1.+j),d=s; vec3 hit=vec3(0.); float w=0.;
        for(int i=0;i<SN;i++){ vec3 q=p+r*d; vec4 h=P*vec4(q,1.); if(h.w<=0.) break; vec2 u=h.xy/h.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) break; float z=at(u).z; if(q.z<z-.02&&q.z>z-s*1.6-.4){ float lo=d-s,hi=d; for(int m=0;m<5;m++){ float o=(lo+hi)*.5; vec3 g=p+r*o; vec4 y=P*vec4(g,1.); vec2 x=y.xy/y.w*.5+.5; if(g.z<at(x).z-.02) hi=o; else lo=o; u=x; } hit=min(texture2D(t,u).rgb,vec3(9.)); vec2 g=smoothstep(vec2(0.),vec2(.09),u)*smoothstep(vec2(1.),vec2(.91),u); w=g.x*g.y; break; } s*=GROW; d+=s; }
        w*=clamp(F*1.7+.05,0.,1.)*min(k,1.); gl_FragColor=vec4(hit*w,w); }`, { uFrame: G.uFrame, t: T(), depth: T(), iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() } }, { SN: 20, GROW: '1.2' });
    // Light shafts: walk along each sight line and ask the shadow map, point by point, whether the sun reaches the air there.
    this.vol = new Pass(`uniform sampler2D depth,sh; uniform float uFrame; uniform mat4 inv,sm; uniform vec3 cam,sunD,sunC; uniform float dens,first;
      float un(vec4 v){ return dot(v,vec4(1.,1./256.,1./65536.,1./16777216.)*255./256.); }
      void main(){ vec4 w=inv*vec4(vec3(vUv,texture2D(depth,vUv).r)*2.-1.,1.); vec3 q=w.xyz/w.w; float L=min(length(q),REACH),j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))),s=0.; vec3 d=normalize(q);
        for(int i=0;i<VN;i++){ vec3 p=cam+d*L*(float(i)+j)/float(VN); vec3 c=(sm*vec4(p,1.)).xyz; float l=1.; if(c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.&&c.z<1.) l=step(c.z-.0006,unpackRGBAToDepth(texture2D(sh,c.xy))); s+=l; }
        float mu=max(dot(d,sunD),0.),ph=.05+.27*pow(mu,7.)+pow(mu,40.)*.4; gl_FragColor=vec4(sunC*ph*dens*L*s/float(VN),1.); }`.replace('float un(vec4 v){ return dot(v,vec4(1.,1./256.,1./65536.,1./16777216.)*255./256.); }', '#include <packing>'), { uFrame: G.uFrame, depth: T(), sh: T(), inv: { value: this.inv }, sm: { value: new THREE.Matrix4() }, cam: { value: new THREE.Vector3() }, sunD: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, dens: V(0) }, { VN: 14, REACH: '95.' });
    // 1. Lighting effects are mixed in at the size the scene was drawn.
    this.mixer = new Pass(`uniform sampler2D t,depth,ssr,vol,ao; uniform vec2 px; uniform float kAo,near,far;
      float lin(float z){ return near*far/(far-z*(far-near)); }
      // Half-size effects are read back with care at edges, so nothing bleeds from the car onto the road behind it.
      vec4 pick(sampler2D s,vec2 u,float d0){ vec4 c=vec4(0.); float w=0.; for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec2 q=u+(vec2(x,y)*2.-1.)*px; float k=1./(.02+abs(lin(texture2D(depth,q).r)-d0)/d0); c+=texture2D(s,q)*k; w+=k; } return c/w; }
      void main(){ vec4 c0=texture2D(t,vUv); vec3 col=min(c0.rgb,vec3(80.)); float d0=lin(texture2D(depth,vUv).r);
        #ifdef SSR
        vec4 r=pick(ssr,vUv,d0); col=col*(1.-r.a)+r.rgb;
        #endif
        #ifdef AO
        vec4 g=pick(ao,vUv,d0); vec3 hue=col/(max(max(col.r,col.g),col.b)+.04); col=col*mix(1.,g.a,kAo)+g.rgb*hue*.8*kAo;
        #endif
        #ifdef VOL
        col+=pick(vol,vUv,d0).rgb;
        #endif
        gl_FragColor=vec4(col,c0.a<.98?.5:1.); }`, { t: T(), depth: T(), ssr: T(), vol: T(), ao: T(), px: { value: new THREE.Vector2() }, kAo: V(0.75), near: V(0.1), far: V(1000) });
    // 2. Temporal upscaling: every frame is drawn a fraction of a pixel to one side. Following each point back to where it was
    //    last frame and averaging builds a full-size, smooth-edged picture out of many smaller ones.
    this.taa = new Pass(`uniform sampler2D cur,depth,hist; uniform vec2 ires,ores,jit; uniform mat4 inv,prevVP; uniform vec3 camD; uniform float first;
      vec3 sq(vec3 c){ return c/(1.+max(max(c.r,c.g),c.b)); } vec3 un(vec3 c){ return c/max(1.-max(max(c.r,c.g),c.b),.012); }
      vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),dot(c,vec3(-.25,.5,-.25))); } vec3 rg(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
      vec4 sharpRead(vec2 u){ vec2 p=u*ores,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,o=w2/w; vec2 a=(c-1.)/ores,b=(c+o)/ores,d=(c+2.)/ores;
        vec4 s=texture2D(hist,vec2(b.x,b.y))*w.x*w.y; float k=w.x*w.y; s+=texture2D(hist,vec2(a.x,b.y))*w0.x*w.y; k+=w0.x*w.y; s+=texture2D(hist,vec2(d.x,b.y))*w3.x*w.y; k+=w3.x*w.y; s+=texture2D(hist,vec2(b.x,a.y))*w.x*w0.y; k+=w.x*w0.y; s+=texture2D(hist,vec2(b.x,d.y))*w.x*w3.y; k+=w.x*w3.y; return s/k; }
      void main(){ vec2 p=vUv*ires+jit,b=floor(p); float ac=0.,zn=2.; ivec2 zi=ivec2(b); vec3 acc=vec3(0.),m1=vec3(0.),m2=vec3(0.),lo=vec3(9.),hi=vec3(-9.); float W=0.,wb=0.; ivec2 lim=ivec2(ires)-1;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=b+.5+vec2(x,y); ivec2 qi=clamp(ivec2(q),ivec2(0),lim); vec4 c4=texelFetch(cur,qi,0); float zz=texelFetch(depth,qi,0).r; if(c4.a<.98) zz*=.001; if(zz<zn){ zn=zz; zi=qi; } vec3 c=yc(sq(c4.rgb)); vec2 d=q-p; float w=exp(-2.4*dot(d,d)); acc+=c*w; ac+=(c4.a<.98?1.:0.)*w; W+=w; wb=max(wb,w); m1+=c; m2+=c*c; lo=min(lo,c); hi=max(hi,c); }
        ivec2 ib=zi; vec3 col=acc/W; ac/=W; float own=step(texelFetch(cur,ib,0).a,.98); vec4 wp=inv*vec4(vec3(p/ires,texelFetch(depth,ib,0).r)*2.-1.,1.); vec4 pp=prevVP*vec4(wp.xyz/wp.w+camD,1.); vec2 pu=mix(pp.xy/pp.w*.5+.5,vUv,own),vel=(vUv-pu)*ores;
        float a=mix(.05,.15,wb)+min(length(vel)*.0016,.07); vec4 h=sharpRead(pu); if(first>.5||pu.x<0.||pu.x>1.||pu.y<0.||pu.y>1.||(own<.5&&(pp.w<=0.||h.a<.97))) a=1.;
        vec3 mu=m1/9.,sg=sqrt(max(m2/9.-mu*mu,0.))*1.3; vec3 old=yc(sq(max(h.rgb,0.))); old=clamp(old,max(mu-sg,lo),min(mu+sg,hi)); gl_FragColor=vec4(max(un(rg(mix(old,col,a))),0.),1.-.5*clamp(mix(clamp((1.-h.a)*2.,0.,1.),ac,a),0.,1.)); }`,
      { cur: T(), depth: T(), hist: T(), ires: { value: new THREE.Vector2() }, ores: { value: new THREE.Vector2() }, jit: { value: new THREE.Vector2() }, inv: { value: this.inv }, prevVP: { value: this.prevVP }, camD: { value: new THREE.Vector3() }, first: V(1) });
    // 3. Motion blur on the finished full-size picture. Longer streaks read a smoother copy, so steps between samples never show.
    this.smear = new Pass(`uniform sampler2D t,half_,depth; uniform vec2 ires,ores,jit; uniform mat4 inv,prevVP; uniform vec3 camD; uniform float mb;
      void main(){ vec4 c0=texture2D(t,vUv); gl_FragColor=c0; float cov=clamp((1.-c0.a)*2.,0.,1.); if(cov>.96) return; vec4 w=inv*vec4(vec3(vUv+jit/ires,texture2D(depth,vUv+jit/ires).r)*2.-1.,1.); vec4 p=prevVP*vec4(w.xyz/w.w+camD,1.); if(p.w<=0.) return; vec2 v=(vUv-(p.xy/p.w*.5+.5))*mb; float l=length(v*vec2(ores.x/ores.y,1.)); v*=min(l,.024)/max(l,1e-6); float px=length(v*ores); if(px<1.5) return;
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5,far=smoothstep(1.2,3.,px/float(NS)); vec3 s=c0.rgb; float n=1.; for(int i=0;i<NS;i++){ vec2 q=vUv+v*((float(i)+.5+j*.6)/float(NS)-.5); vec4 a=texture2D(t,q),b=texture2D(half_,q); float k=smoothstep(.9,1.,a.a); s+=mix(a.rgb,b.rgb,far*smoothstep(.97,1.,b.a))*k; n+=k; } gl_FragColor=vec4(mix(s/n,c0.rgb,max(cov,1.-smoothstep(1.5,4.,px))),1.); }`,
      { t: T(), half_: T(), depth: T(), ires: { value: new THREE.Vector2() }, ores: { value: new THREE.Vector2() }, jit: { value: new THREE.Vector2() }, inv: { value: this.inv }, prevVP: { value: this.calmVP = new THREE.Matrix4() }, camD: { value: new THREE.Vector3() }, mb: V(1) }, { NS: 10 });
    // 4. Lens and film: glow, exposure, colour.
    this.final = new Pass(`${LUM}
      uniform sampler2D t,bloom,ex,rays; uniform vec3 gain,lift; uniform vec2 px,res; uniform float sat,con,time,ca,vig,grain,sharp,kBloom,kRays,exBias,drops;
      vec3 aces(vec3 x){ mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081); return clamp(b*x,0.,1.); }
      vec3 S(vec2 u){ return min(texture2D(t,u).rgb,vec3(80.)); }
      float hd(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      // Drops on the glass: small lenses that appear, some of which run down.
      vec2 glassDrops(vec2 u){ vec2 a=vec2(0.); for(int k=0;k<3;k++){ float s=k==0?11.:k==1?21.:36.; vec2 g=u*vec2(res.x/res.y,1.)*s; float q=hd(vec2(floor(g.x),float(k)*7.)); if(k<2) g.y+=time*(.3+1.1*q)*step(.62,q); vec2 i=floor(g),f=fract(g)-.5; float r=hd(i+float(k)*31.),life=fract(r*7.+time*.23*(.5+r));
        float rad=(.1+.2*fract(r*13.))*step(r,drops*.62)*smoothstep(0.,.1,life)*smoothstep(1.,.7,life); if(rad<.01) continue; vec2 d=f-(vec2(hd(i+3.),hd(i+9.))-.5)*.55; float l=length(d*vec2(1.,.86)); a-=d/rad*smoothstep(rad,rad*.55,l)*(.7/s); } return a; }
      void main(){ vec2 u=vUv,c=vUv-.5; if(drops>.01&&texture2D(t,vUv).a>.98){ vec2 o=glassDrops(vUv); u=clamp(vUv+o*1.7,.002,.998); if(texture2D(t,u).a<.98) u=vUv; }
        float r2=dot(c,c),j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+time)*43758.5453); vec2 sh=c*r2*ca; vec3 mid=S(u),col=vec3(S(u-sh).r,mid.g,S(u+sh).b);
        { vec3 n=S(u+vec2(0,px.y)),s=S(u-vec2(0,px.y)),e=S(u+vec2(px.x,0)),w=S(u-vec2(px.x,0)),bl=(n+s+e+w)*.25; float m=max(lum(mid),.02),span=(max(max(lum(n),lum(s)),max(lum(e),lum(w)))-min(min(lum(n),lum(s)),min(lum(e),lum(w))))/m; col=max(col+clamp((mid-bl)/m,-.3,.3)*m*sharp*(1.-.5*clamp(span,0.,1.)),0.); }
        float e=.205/(texture2D(ex,vec2(.5)).r+.018)*exBias; e=pow(e,.88); vec3 b=texture2D(bloom,u).rgb; col=mix(col,b,kBloom); col+=max(b-1.4/e,0.)*.06+texture2D(rays,u).rgb*kRays;
        col*=e; col*=1.-vig*smoothstep(.08,.62,r2)*.75; col=aces(col*1.25); col=mix(vec3(lum(col)),col,sat); col=pow(max(col,0.),vec3(1./2.2)); col=clamp((col-.46)*con+.46,0.,1.); col=col*gain+lift*(1.-col); col+=(j-.5)*grain*(1.-.6*lum(col)); gl_FragColor=vec4(col,1.); }`,
      { t: T(), bloom: T(), ex: T(), rays: T(), gain: { value: new THREE.Vector3(1, 1, 1) }, lift: { value: new THREE.Vector3() }, sat: V(1.04), con: V(1), px: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, time: V(), ca: V(0.012), vig: V(0.5), grain: V(0.028), sharp: V(0.6), kBloom: V(0.05), kRays: V(0), exBias: V(1), drops: V() });
    const one = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.ex = [one(), one()]; this.flip = 0;
    this.wet = 0; this.shaft = null; this.clear = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.clear.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.white = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.white.needsUpdate = true;
  }
  configure(o) {
    const was = { ...this.opt }; Object.assign(this.opt, o); const set = (p, d) => { Object.assign(p.mat.defines, d); p.mat.needsUpdate = true; };
    if (o.ssr && o.ssr !== this.sn) { this.sn = o.ssr; set(this.ssr, { SN: o.ssr, GROW: o.ssr > 20 ? '1.17' : '1.3' }); } if (o.vol && o.vol !== this.vn) { this.vn = o.vol; set(this.vol, { VN: o.vol }); } if (this.opt.blurTaps !== this.nsn) { this.nsn = this.opt.blurTaps; set(this.smear, { NS: this.nsn }); }
  }
  /** ow x oh: the finished picture. w x h: the size the world is drawn at. */
  resize(ow, oh, w, h) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false }, RT = (a, b, o = half) => new THREE.WebGLRenderTarget(Math.max(2, a), Math.max(2, b), o);
    if (ow !== this.ow || oh !== this.oh) { this.outer && this.outer.forEach(r => r.dispose()); this.ow = ow; this.oh = oh; this.hist = [RT(ow, oh), RT(ow, oh)]; this.moved_ = RT(ow, oh); this.mips = []; let a = ow, b = oh; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push([RT(a, b), RT(a, b)]); } this.rayRT = RT(ow >> 2, oh >> 2); this.outer = [...this.hist, this.moved_, this.rayRT, ...this.mips.flat()]; this.first = true; }
    if (w === this.w && h === this.h) return; if (this.main) { this.main.depthTexture.dispose(); [this.main, ...this.inner].forEach(r => r.dispose()); } this.w = w; this.h = h;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); this.mixRT = RT(w, h, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.aoRT = RT(w >> 1, h >> 1); this.ssrRT = RT(w >> 1, h >> 1); this.volRT = RT(w >> 1, h >> 1); this.inner = [this.mixRT, this.aoRT, this.ssrRT, this.volRT];
  }
  /** Shift the picture by a fraction of a pixel, differently each frame. Call just before drawing the world. */
  nudge(cam) {
    const n = this.count = ((this.count || 0) + 1) % 4096, up = this.ow / this.w, len = Math.min(32, Math.max(8, Math.round(8 * up * up))), i = n % len + 1, hal = (k, b) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; };
    this.plain = this.plain || new THREE.Matrix4(); this.plain.copy(cam.projectionMatrix); const x = hal(i, 2) - 0.5, y = hal(i, 3) - 0.5; this.jx = x; this.jy = y; cam.projectionMatrix.elements[8] -= x * 2 / this.w; cam.projectionMatrix.elements[9] -= y * 2 / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); G.uFrame.value = n % 64;
  }
  finish(cam, dt, time, sunScreen, moved) {
    const r = this.r, f = this.final.u, o = this.opt, main = this.main.texture, depth = this.main.depthTexture;
    // Positions are taken relative to the camera, so this stays exact however far the journey goes.
    const view = this.view = (this.view || new THREE.Matrix4()).copy(cam.matrixWorldInverse).setPosition(0, 0, 0); this.inv.multiplyMatrices(cam.projectionMatrix, view).invert(); this.vp.multiplyMatrices(this.plain, view); if (this.first) { this.prevVP.copy(this.vp); this.oldQ = cam.quaternion.clone(); } { const Q = this.tq || (this.tq = new THREE.Quaternion()), M = this.tm || (this.tm = new THREE.Matrix4()); Q.copy(cam.quaternion).slerp(this.oldQ, 0.3).invert(); this.calmVP.multiplyMatrices(this.plain, M.makeRotationFromQuaternion(Q)); this.oldQ.copy(cam.quaternion); }
    const wet = !!o.ssr && this.wet > 0.05, air = !!o.vol && !!this.shaft && this.shaft.dens > 0, m = this.mixer, key = (wet ? 1 : 0) + (o.ao ? 2 : 0) + (air ? 4 : 0);
    if (wet) { const s = this.ssr.u; s.t.value = main; s.depth.value = depth; s.iP.value.copy(cam.projectionMatrixInverse); s.P.value.copy(cam.projectionMatrix); s.px.value.set(1 / this.w, 1 / this.h); this.ssr.run(r, this.ssrRT); }
    if (o.ao) { const s = this.ao.u; s.depth.value = depth; s.lit.value = main; s.iP.value.copy(cam.projectionMatrixInverse); s.px.value.set(1 / this.w, 1 / this.h); s.sc.value = cam.projectionMatrix.elements[5] * 0.5; this.ao.run(r, this.aoRT); }
    if (air) { const s = this.vol.u, q = this.shaft; s.depth.value = depth; s.sh.value = q.map; s.sm.value.copy(q.matrix); s.cam.value.copy(cam.position); s.sunD.value.copy(q.dir); s.sunC.value.copy(q.color); s.dens.value = q.dens; this.vol.run(r, this.volRT); }
    if (this.mixKey !== key) { this.mixKey = key; m.mat.defines = { ...(wet && { SSR: 1 }), ...(o.ao && { AO: 1 }), ...(air && { VOL: 1 }) }; m.mat.needsUpdate = true; }
    m.u.t.value = main; m.u.depth.value = depth; m.u.ssr.value = this.ssrRT.texture; m.u.ao.value = this.aoRT.texture; m.u.vol.value = this.volRT.texture; m.u.px.value.set(1 / this.w, 1 / this.h); m.u.near.value = cam.near; m.u.far.value = cam.far; m.run(r, this.mixRT);
    const old = this.hist[this.h2 = 1 - (this.h2 || 0)], now = this.hist[1 - this.h2], a = this.taa.u; a.cur.value = this.mixRT.texture; a.depth.value = depth; a.hist.value = old.texture; a.ires.value.set(this.w, this.h); a.ores.value.set(this.ow, this.oh); a.jit.value.set(this.jx, this.jy); a.camD.value.copy(moved); a.first.value = this.first ? 1 : 0; this.taa.run(r, now);
    let src = now; for (const [d] of this.mips) { this.down.u.t.value = src.texture; this.down.u.px.value.set(1 / src.width, 1 / src.height); this.down.run(r, d); src = d; }
    let up = this.mips[5][0]; if (o.bloom) for (let i = 4; i >= 0; i--) { const [d, u] = this.mips[i]; this.up.u.t.value = up.texture; this.up.u.b.value = d.texture; this.up.u.px.value.set(1 / up.width, 1 / up.height); this.up.run(r, u); up = u; }
    const e0 = this.ex[this.flip], e1 = this.ex[1 - this.flip]; this.meter.u.t.value = this.mips[3][0].texture; this.meter.u.prev.value = e0.texture; this.meter.u.dt.value = dt; this.meter.u.first.value = this.first ? 1 : 0; this.meter.run(r, e1); this.flip = 1 - this.flip;
    const rays = o.rays && sunScreen; if (rays) { this.rays.u.t.value = this.mips[1][0].texture; this.rays.u.depth.value = depth; this.rays.u.sun.value.copy(sunScreen); this.rays.run(r, this.rayRT); }
    let done = now; const mb = o.blur * Math.min(1.5, 0.0095 / Math.max(dt, 0.004)); if (mb > 0.01 && !this.first) { const s = this.smear.u; s.t.value = now.texture; s.half_.value = this.mips[0][0].texture; s.depth.value = depth; s.ires.value.copy(a.ires.value); s.ores.value.copy(a.ores.value); s.jit.value.copy(a.jit.value); s.camD.value.copy(moved); s.mb.value = mb; this.smear.run(r, this.moved_); done = this.moved_; }
    f.t.value = done.texture; f.bloom.value = o.bloom ? up.texture : this.black; f.kBloom.value = o.bloom ? 0.05 : 0; f.ex.value = e1.texture; f.rays.value = rays ? this.rayRT.texture : this.black; f.kRays.value = rays ? 1 : 0; f.px.value.set(1 / this.ow, 1 / this.oh); f.res.value.set(this.ow, this.oh); f.time.value = time % 100;
    this.final.run(r, null); this.prevVP.copy(this.vp); this.first = false;
  }
}
