// Turns the world description into meshes. Pieces are built a few rows per frame and their memory is reused.
import * as THREE from 'three';
import { G, TEX, wire } from './gfx.js';
import { BIOMES, CHUNK, clamp, lerp, smooth } from './world.js';

const V3 = THREE.Vector3;
export const own = m => { m.userData.own = true; return m; };

// ---------------------------------------------------------------- materials
const NOISE = 'uniform sampler2D uNoise; uniform float uTime,uWet,uRain,uSnow,uTun; uniform vec2 uOff;\n';
const LAMP = `float lamps(float s){ float q=mod(s,12.)-6.; return exp(-q*q*.075); }\n`;

export function makeMaterials() {
  const M = {};
  M.land = wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), {
    key: 'land', uniforms: { tA: { value: TEX.grass }, nA: { value: TEX.grassN }, tS: { value: TEX.sand }, nS: { value: TEX.sandN }, tB: { value: TEX.dirt }, tR: { value: TEX.rock }, nR: { value: TEX.rockN } },
    vertexPars: 'attribute vec4 bio; attribute float paved; varying float vP; varying vec4 vB; varying vec3 vNW;', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n vNW=normal; vB=bio; vP=paved;' },
    fragmentPars: 'varying float vP; varying vec4 vB; varying vec3 vNW; uniform sampler2D tA,nA,tS,nS,tB,tR,nR;\n' + NOISE,
    fragment: {
      '#include <color_fragment>': `vec2 P=vWP.xz+uOff; vec3 NW=normalize(vNW); vec3 aw=pow(abs(NW),vec3(4.)); aw/=aw.x+aw.y+aw.z; float dist=length(vWP-cameraPosition);
        vec4 nz=texture2D(uNoise,P/512.), nf=texture2D(uNoise,P/64.); float sandy=smoothstep(.3,.7,vB.x+(nf.g-.5)*.5), snowK=vB.y;
        float kr=smoothstep(.3,.7,vColor.r+(nf.g-.5)*.55), kb=smoothstep(.25,.75,vColor.g+(nf.r-.5)*.7)*(1.-kr);
        // Each texture is only read where it shows. Its weight is almost nothing at the edge of each branch, so no seams appear.
        vec3 a=vec3(.1),b=vec3(.1),r=vec3(.2); float need=1.-min(1.,kr+kb);
        if(need>.004){ if(sandy<.996){ a=texture2D(tA,P/4.).rgb*.55+texture2D(tA,P/32.).rgb*.45; a*=.72+.6*nz.g; a=mix(a,dot(a,vec3(.35,.5,.15))*vec3(2.05,1.5,.66),clamp(vB.z*(.55+.9*nz.r),0.,1.)); }
          if(sandy>.004) a=mix(a,(texture2D(tS,P/4.).rgb*.5+texture2D(tS,P/32.).rgb*.5)*(.8+.4*nz.g)*mix(vec3(1.),vec3(1.05,.72,.55),vB.w),sandy); }
        if(kb>.004) b=texture2D(tB,P/4.).rgb*(.8+.4*nz.r)*mix(vec3(1.),vec3(1.7,.95,.62),max(vB.w,sandy*.5));
        if(kr>.004){ r=vec3(0.); if(aw.y>.02) r+=(texture2D(tR,P/16.).rgb*.6+texture2D(tR,P/128.).rgb*.4)*aw.y; if(aw.x>.02){ vec2 q=vec2(P.y,vWP.y); r+=(texture2D(tR,q/16.).rgb*.6+texture2D(tR,q/128.).rgb*.4)*aw.x; } if(aw.z>.02){ vec2 q=vec2(P.x,vWP.y); r+=(texture2D(tR,q/16.).rgb*.6+texture2D(tR,q/128.).rgb*.4)*aw.z; }
          if(vB.w>.004){ float layer=texture2D(uNoise,vec2(.17,(vWP.y+nf.r*5.)/46.)).r; r*=mix(vec3(1.),mix(vec3(1.35,.62,.38),vec3(2.,1.22,.82),smoothstep(.35,.65,layer)),vB.w); } r*=.75+.5*nz.b; }
        vec3 g=a*need+b*kb+r*kr; if(vP>.01) { vec2 sl=abs(fract(P/4.)-.5); float jt=smoothstep(.485,.497,max(sl.x,sl.y))*(1.-smoothstep(30.,110.,dist)); vec3 pv=vec3(.2,.2,.195)*(.7+.5*nz.g+.25*nf.r)*(1.-.4*jt); g=mix(g,pv,smoothstep(.35,.6,vP+(nf.g-.5)*.15)); }
        float line=smoothstep(250.,420.,vWP.y+(nz.g-.5)*220.)*(1.-smoothstep(.0,.4,vB.x)); float sn=clamp(max(line*smoothstep(.45,.75,NW.y+(nf.g-.5)*.3),smoothstep(.15,.6,snowK+(nf.r-.5)*.3)*smoothstep(.52,.8,NW.y+(nf.r-.5)*.4)),0.,1.); g=mix(g,vec3(.78,.82,.88)*(.92+.16*nf.b),sn);
        g*=mix(1.,.55,vColor.b); float wetK=max(uWet*.8,smoothstep(1.6,.1,vWP.y))*(1.-sn); g*=1.-.5*wetK; diffuseColor.rgb=g;`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=mix(.95,.55,wetK*(.5+.5*kr))-.25*sn;',
      '#include <normal_fragment_maps>': `{ float nk=1.-smoothstep(120.,900.,dist)*.6; float n1=(1.-smoothstep(20.,90.,dist))*(1.-kr),n2=(1.-kr)*(1.-.7*sandy); vec2 q=vec2(0.);
        if(sandy<.5){ if(n1>.004) q+=(texture2D(nA,P/4.).xy-.5)*2.*n1; if(n2>.004) q+=(texture2D(nA,P/32.).xy-.5)*n2; } else { if(n1>.004) q+=(texture2D(nS,P/4.).xy-.5)*2.*n1; if(n2>.004) q+=(texture2D(nS,P/32.).xy-.5)*n2; } q*=1.-.0*sandy;
        vec3 t=vec3(q.x,0.,q.y); if(kr*nk>.01){ vec2 y=vec2(0.),x=y,z=y; if(aw.y>.02) y=texture2D(nR,P/16.).xy+texture2D(nR,P/128.).xy-1.; if(aw.x>.02){ vec2 q3=vec2(P.y,vWP.y); x=texture2D(nR,q3/16.).xy+texture2D(nR,q3/128.).xy-1.; } if(aw.z>.02){ vec2 q3=vec2(P.x,vWP.y); z=texture2D(nR,q3/16.).xy+texture2D(nR,q3/128.).xy-1.; }
        t+=kr*nk*2.2*(vec3(y.x,0.,y.y)*aw.y+vec3(0.,x.y,x.x)*aw.x+vec3(z.x,z.y,0.)*aw.z); } normal=normalize((viewMatrix*vec4(normalize(NW+t*(1.-.7*sn)),0.)).xyz); }`,
      // Light soaking into snow and grass softens the edge between lit and shaded sides.
      '#include <lights_fragment_end>': `#include <lights_fragment_end>\n { float sd=dot(NW,uSunDir); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*(sn*vec3(.05,.075,.115)*smoothstep(-.45,.35,sd)+(1.-sn)*(1.-kr)*(1.-sandy)*vec3(.035,.05,.012)*pow(max(dot(normalize(vWP-cameraPosition),uSunDir),0.),3.)); }`,
    } });

  M.road = wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), {
    key: 'road', uniforms: { tA: { value: TEX.asphalt }, nA: { value: TEX.asphaltN }, tD: { value: TEX.dirt } },
    vertexPars: 'attribute vec2 uv2x; attribute vec4 bio; varying vec4 vB; varying vec2 vR; varying vec3 vT;', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n vR=uv2x; vB=bio; vT=normalize((viewMatrix*modelMatrix*vec4(-normal.y,0.,0.,0.)).xyz);' },
    fragmentPars: 'varying vec2 vR; varying vec3 vT; varying vec4 vB; uniform float uNight; uniform sampler2D tA,nA,tD;\n' + NOISE + LAMP + `
      float band(float d,float c,float w){ float a=fwidth(d)*.75+.004; return smoothstep(w+a,w-a,abs(d-c)); }
      vec2 ripple(vec2 p){ vec2 n=vec2(0.); for(int k=0;k<2;k++){ p+=float(k)*vec2(.37,.71); vec2 i=floor(p),f=fract(p)-.5; float h=fract(sin(dot(i,vec2(12.99,78.23)))*43758.55); float t=fract(uTime*1.3+h); vec2 o=(vec2(h,fract(h*57.))-.5)*.5; float l=length(f-o); n+=(f-o)/max(l,.01)*sin((l-t*.42)*46.)*smoothstep(.07,0.,abs(l-t*.42))*(1.-t); } return n; }`,
    fragment: {
      '#include <color_fragment>': `float d=vR.x,s=vR.y,ad=abs(d),urb=step(500.,vB.w),w1=vB.w-1000.*urb,lit=step(50.,w1),ex=w1-100.*lit,ae=ad-ex,la=ex>2.?(ad<4.4?ad-.6:ad-4.3):ad; vec2 q=vec2(d,s); float dist=length(vWP-cameraPosition);
        vec3 a=texture2D(tA,q/2.).rgb; vec4 n1x=texture2D(uNoise,q/96.*vec2(3.,1.)),n2x=texture2D(uNoise,q/12.),n3x=texture2D(uNoise,q/3.);
        a*=.78+.42*n1x.r; float track=band(la,1.05,.38)+band(la,2.75,.38); a*=1.-.14*track*(.5+n1x.g);
        float patchy=smoothstep(.62,.66,texture2D(uNoise,floor(q/vec2(4.,7.)+.5)*.137).a)*step(.35,fract(d*.25+.5)); a*=1.-.22*patchy;
        float skid=0.; float cr=abs(n2x.r-.5)+abs(n3x.g-.5)*.12; float crack=smoothstep(.018,.004,cr)*smoothstep(.46,.6,n1x.b)*(1.-smoothstep(30.,80.,dist)); a*=1.-.75*crack; float seal=smoothstep(.03,.014,abs(texture2D(uNoise,q/48.+.31).g-.5))*smoothstep(.5,.6,n1x.g); a*=1.-.45*seal;
        if(vColor.g>.004) skid=vColor.g*(band(d+.6*sin(s*.021),vColor.b>.5?1.35:-1.35,.11)+band(d+.6*sin(s*.021),vColor.b>.5?2.75:-2.75,.11))*smoothstep(.35,.62,texture2D(uNoise,vec2(.3,s/96.)).r); a*=1.-.6*skid;
        float wear=smoothstep(.22,.5,n3x.b*.55+n2x.g*.55)*(.75+.25*n1x.g);
        float dash=step(fract(s/12.),.36); float noPass=vColor.r; float mid=mix(band(d,0.,.06)*dash,max(band(d,.11,.05),band(d,-.11,.05)),step(.5,noPass)); if(ex>2.) mid=band(ad,4.38,.06)*dash+band(ad,.72,.06); float edge=band(ae,3.72,.065);
        float paint=clamp(mid+edge,0.,1.)*wear; vec3 pc=mix(vec3(.62,.62,.59),vec3(.62,.62,.59),0.); a=mix(a,pc,paint*.92);
        float verge=smoothstep(3.95,4.4,ae+(n2x.g-.5)*.7)*(1.-urb); float dusty=vB.x,icy=vB.y; vec3 gr=vec3(.1); if(verge>.002||dusty>.002) gr=texture2D(tD,q/4.).rgb*(.75+.5*n1x.g)*mix(vec3(1.),vec3(1.7,.95,.62),max(vB.z,dusty*.5)); a=mix(a,gr,verge*(1.-vT0())); a=mix(a,gr*1.15,dusty*smoothstep(2.6,4.,ae+(n2x.r-.4)*1.6)*.75);
        float ice=icy*smoothstep(.3,.74,n1x.r+smoothstep(2.9,4.1,ae)*.5-track*.1)*(1.-inTun); a=mix(a,vec3(.72,.76,.82),ice*.88);
        float w=uWet*(1.-inTun); float puddle=smoothstep(.0,.16,w*1.15-.42+(.62-n1x.b*1.05)*.8-texture2D(nA,q/4.).a*.12+track*.07-ad*.018)*w*(1.-ice); a*=1.-w*.52; diffuseColor.rgb=a;`,
      '#include <roughnessmap_fragment>': 'float nd=1.-smoothstep(25.,110.,dist); float roughnessFactor=mix(texture2D(nA,q/2.).b,.6,paint*.6); roughnessFactor=mix(roughnessFactor,.38,w*.85); roughnessFactor=mix(roughnessFactor,.045,puddle); roughnessFactor=mix(roughnessFactor,.55,ice*.6);',
      '#include <normal_fragment_maps>': `{ vec2 m=(texture2D(nA,q/2.).xy-.5)*2.*nd*(1.-puddle)*(1.-.55*w)*(1.-ice*.6); if(puddle*uRain*nd>.01) m+=ripple(q*2.6)*.11*puddle*uRain*nd; vec3 T=normalize(vT-normal*dot(vT,normal)),Bt=cross(normal,T); normal=normalize(normal+T*m.x*.6+Bt*m.y*.6); }`,
      '#include <lights_fragment_end>': `#include <lights_fragment_end>
        { reflectedLight.indirectDiffuse*=1.-.96*inTun; reflectedLight.indirectSpecular*=(1.-.93*inTun)*.62; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.8,.52)*inTun*(.12+.5*lamps(s))*.9; float q32=(mod(s,32.)-16.)/6.5; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.78,.5)*lit*uNight*(1.-inTun)*(exp(-q32*q32)*.26+.03)*(1.15-.05*ad); }`,
    } });
  // The road stores "inside a tunnel" in vertex alpha.
  { const f = M.road.onBeforeCompile; M.road.onBeforeCompile = sh => { f(sh); sh.fragmentShader = sh.fragmentShader.replace('float d=vR.x,s=vR.y', 'float inTun=vColor.a; float d=vR.x,s=vR.y').replace('*(1.-vT0())', '*(1.-inTun*.7)'); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a=1.;\n#include <opaque_fragment>\n gl_FragColor.a=1.+w*(.3+.7*puddle)*(1.-smoothstep(3.95,4.6,ae))*(1.-smoothstep(90.,220.,dist));'); }; }

  const strip = (key, tex, tint, code, rough, extra = {}) => wire(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, ...extra }), {
    key, uniforms: { tA: { value: TEX[tex] }, nA: { value: TEX[tex + 'N'] } }, vertexPars: 'attribute vec2 uv2x; varying vec2 vR;', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n vR=uv2x;' },
    fragmentPars: 'varying vec2 vR; uniform sampler2D tA,nA;\n' + NOISE + LAMP,
    fragment: { '#include <color_fragment>': `vec3 a=texture2D(tA,vR/4.).rgb*vec3(${tint}); vec4 nq=texture2D(uNoise,vR/vec2(6.,48.)); float rg=${rough}; float mt=0.; vec3 glow=vec3(0.);\n${code}\n diffuseColor.rgb=a;`, '#include <roughnessmap_fragment>': 'float roughnessFactor=rg;', '#include <metalnessmap_fragment>': 'float metalnessFactor=mt;', '#include <emissivemap_fragment>': 'totalEmissiveRadiance+=glow;' } });
  M.concrete = strip('conc', 'concrete', '1.', 'a*=.75+.5*nq.r; a*=1.-.3*smoothstep(.03,.0,abs(fract(vR.y/4.)-.5)*4.-.0); a*=1.-.35*uWet;', 'mix(.85,.5,uWet)');
  M.rail = strip('rail', 'concrete', '1.', `float rust=smoothstep(.6,.76,texture2D(uNoise,vR/vec2(2.,24.)).g+.10*smoothstep(.12,.0,min(fract(vR.y/4.),1.-fract(vR.y/4.))));
     float joint=smoothstep(.035,.02,abs(fract(vR.y/4.+.5)-.5)*4.); a=mix(vec3(.5,.52,.54)*(.75+.4*nq.g),vec3(.2,.105,.055),rust*.75); a*=1.-.5*joint; mt=.85*(1.-rust);`, 'mix(.36+.3*texture2D(uNoise,vR/vec2(2.,24.)).g,.24,uWet)');
  M.lining = strip('lining', 'concrete', '1.05,1.03,.98', `float hgt=min(vR.x,${ARCH_LEN.toFixed(3)}-vR.x); float tile=step(hgt,3.1)*step(.55,hgt); vec2 tq=fract(vec2(hgt/.5,vR.y/1.)); float gro=smoothstep(.035,.0,min(min(tq.x,1.-tq.x)*.5,min(tq.y,1.-tq.y))); a=mix(a*.62*(.6+.7*nq.r),vec3(.5,.49,.45)*(.72+.45*nq.g)*(1.-.45*gro),tile); a*=mix(.55,1.,smoothstep(.0,1.3,hgt)); rg=mix(.9,.34+.3*nq.g,tile);
     float seg=smoothstep(.05,.02,abs(fract(vR.y/8.)-.5)*8.)*(1.-tile); a*=1.-.5*seg; float red=step(abs(hgt-3.2),.05); a=mix(a,vec3(.32,.05,.03),red*.8);`, '.9');
  { const f = M.lining.onBeforeCompile; M.lining.onBeforeCompile = sh => { f(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float up=smoothstep(8.6,2.,min(vR.x,${ARCH_LEN.toFixed(3)}-vR.x)); reflectedLight.indirectDiffuse*=.03; reflectedLight.indirectSpecular*=.05; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.78,.48)*(.1+.62*lamps(vR.y)*(.35+.65*up))*.95; }`); }; }
  M.lamp = wire(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.7, 3.6) }), { key: 'lamp' });
  M.stone = wire(new THREE.MeshStandardMaterial({ map: TEX.concrete, normalMap: TEX.concreteN, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.92, color: 0x9a958c }), { key: 'std' });
  M.metal = wire(new THREE.MeshStandardMaterial({ color: 0x7f8488, metalness: 0.7, roughness: 0.55 }), { key: 'std' });
  M.white = wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { key: 'std' });

  const fade = (near, far) => `{ float fd=length((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz-cameraPosition); transformed*=1.-smoothstep(${near}.,${far}.,fd); }`;
  const sway = k => `{ vec4 ip=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float ph=ip.x*.35+ip.z*.27+uTime*1.7; float am=${k}*uWind*position.y; transformed.x+=am*(sin(ph)+.45*sin(ph*2.7+position.x*2.)); transformed.z+=am*.6*cos(ph*.83+position.y*.6); }`;
  const leaf = (key, extra, k, sp, thin = 0.5, snow = 0) => wire(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.42, ...extra }), {
    key, vertexPars: 'uniform float uTime,uWind; varying vec3 vNo;', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n' + sp + sway(k), '#include <defaultnormal_vertex>': '#include <defaultnormal_vertex>\n vNo=objectNormal;' },
    fragmentPars: 'varying vec3 vNo;\n' + NOISE + 'uniform vec3 uSunDirX;',
    fragment: { '#include <normal_fragment_begin>': 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;', '#include <alphatest_fragment>': 'diffuseColor.a*=1.+min(length(vWP-cameraPosition)*.012,1.2); if(diffuseColor.a<.42) discard; diffuseColor.a=1.;',
      '#include <color_fragment>': `#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88),${snow.toFixed(1)}*clamp(smoothstep(.42,.95,vNo.y+(texture2D(uNoise,vWP.xz*.21+vWP.y*.13).g-.5)*1.5),0.,1.)*.92); diffuseColor.rgb*=1.-.3*uWet;`,
      '#include <lights_fragment_end>': `#include <lights_fragment_end>\n { vec3 vv=normalize(vWP-cameraPosition); reflectedLight.directDiffuse+=reflectedLight.directDiffuse*pow(max(dot(vv,uSunDir),0.),4.)*${thin.toFixed(2)}*3.; }` } });
  M.leaf = leaf; M.fade = fade;
  M.pebble = wire(new THREE.MeshStandardMaterial({ map: TEX.rock, roughness: 0.9 }), { key: 'peb', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n' + fade(35, 70) } });
  const rockMat = (tint, snow) => wire(new THREE.MeshStandardMaterial({ map: TEX.rock, normalMap: TEX.rockN, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.9, color: new THREE.Color(...tint) }), { key: 'rk' + snow, fragmentPars: NOISE,
    fragment: { '#include <color_fragment>': `#include <color_fragment>\n { vec3 wn=inverseTransformDirection(normalize(vNormal),viewMatrix); float k=${snow}.*smoothstep(.45,.75,wn.y+(texture2D(uNoise,vWP.xz*.09).g-.5)*.5); diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.45*uWet),vec3(.78,.82,.88),k); }` } });
  M.rockGrey = rockMat([1, 1, 1], 0); M.rockRed = rockMat([1.7, 0.86, 0.55], 0); M.rockSnow = rockMat([0.95, 1, 1.08], 1);
  M.water = wire(new THREE.MeshStandardMaterial({ color: 0x0a2229, roughness: 0.06, metalness: 0 }), {
    key: 'water', uniforms: M.mirror = { tRef: { value: null }, mRef: { value: new THREE.Matrix4() }, uRef: { value: 0 } }, fragmentPars: 'uniform sampler2D tRef; uniform mat4 mRef; uniform float uRef; vec3 wN;\n' + NOISE, fragment: {
      '#include <lights_fragment_end>': `#include <lights_fragment_end>\n if(uRef>0.){ vec3 V=normalize(cameraPosition-vWP); float dw=length(vWP-cameraPosition); vec4 q=mRef*vec4(vWP,1.); vec2 u=q.xy/q.w+wN.xz*vec2(.55,.9)/(1.+dw*.012); vec3 c=vec3(0.); float sp=.0025+.010*smoothstep(20.,500.,dw); for(int i=-2;i<=2;i++) c+=min(textureLod(tRef,clamp(u+vec2(0.,float(i)*sp),.002,.998),0.).rgb,vec3(20.)); float F=.02+.98*pow(1.-max(dot(wN,V),0.),5.); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,c*.2*F,uRef); }`,
      '#include <normal_fragment_maps>': `{ vec2 p=vWP.xz+uOff; float dw=length(vWP-cameraPosition); vec2 n=vec2(0.); n+=texture2D(uNoise,p/16.+uTime*vec2(.021,.013)).rg-.5; n+=(texture2D(uNoise,p/64.-uTime*vec2(.009,.012)).gr-.5)*1.4; n+=(texture2D(uNoise,p/256.+uTime*.004).rb-.5)*1.2; n+=(texture2D(uNoise,p/4.+uTime*vec2(-.05,.04)).rg-.5)*.5*(1.-smoothstep(20.,120.,dw)); n*=.11+.09*uRain; wN=normalize(vec3(n.x,1.,n.y)); normal=normalize((viewMatrix*vec4(wN,0.)).xyz); }`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=.05+.12*smoothstep(100.,2500.,length(vWP-cameraPosition));' } });
  return M;
}

// ---------------------------------------------------------------- prop shapes
export function merge(list) {
  let n = 0, m = 0; for (const g of list) { n += g.attributes.position.count; m += (g.index ? g.index.count : g.attributes.position.count); }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), hasC = list.some(g => g.attributes.color), C = hasC ? new Float32Array(n * 3).fill(1) : null, I = new Uint32Array(m); let o = 0, k = 0;
  for (const g of list) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); if (!g.attributes.normal) g.computeVertexNormals(); N.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2); if (g.attributes.color) C.set(g.attributes.color.array, o * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.array[i] + o; else for (let i = 0; i < c; i++) I[k++] = i + o; o += c; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 3)); r.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (C) r.setAttribute('color', new THREE.BufferAttribute(C, 3)); r.setIndex(new THREE.BufferAttribute(I, 1)); return r;
}
export const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const rng = s => () => { s = Math.imul(s ^ (s >>> 15), s | 1); s ^= s + Math.imul(s ^ (s >>> 7), s | 61); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; };
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
export const texOf = (c, aniso = 8) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; return t; };
/** Texture with colour kept under fully transparent pixels. A canvas would lose it and give the edges odd colours. */
function rawTex(px, w, h, r, g, b, aniso) {
  const out = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = px[i + 3], k = a / 255; out[o] = lerp(r, px[i], k); out[o + 1] = lerp(g, px[i + 1], k); out[o + 2] = lerp(b, px[i + 2], k); out[o + 3] = a; }
  const t = new THREE.DataTexture(out, w, h); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
const bleed = (c, r, g, b) => rawTex(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height, r, g, b, 8);

function needleTex(R) {
  return bleed(canvas(256, 512, (x, w, h) => { x.lineCap = 'round';
    const twig = (x0, y0, a, len, n) => { x.strokeStyle = '#3a2a1c'; x.lineWidth = n ? 2 : 4; const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
      for (let t = 0.04; t < 1; t += 2.1 / len) for (const s of [-1, 1]) { const px = lerp(x0, x1, t), py = lerp(y0, y1, t), q = a + s * (0.62 + R() * 0.5), l = (n ? 17 : 21) * (1.05 - t * 0.5) * (0.75 + R() * 0.5), v = 38 + R() * 46; x.strokeStyle = `rgb(${v * 0.62 | 0},${v * 1.08 | 0},${v * 0.52 | 0})`; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(q) * l, py + Math.sin(q) * l); x.stroke(); } };
    twig(w / 2, h - 4, -Math.PI / 2, h * 0.93, 0);
    for (let i = 0; i < 11; i++) { const t = 0.08 + i * 0.078, y = h - 4 - h * 0.93 * t, l = (1 - t) * w * 0.56 + 16; for (const s of [-1, 1]) twig(w / 2, y, -Math.PI / 2 + s * (0.95 - t * 0.25 + R() * 0.12), l * (0.85 + R() * 0.25), 1); }
  }), 34, 56, 28);
}
function leafTex(R) {
  return bleed(canvas(256, 256, (x, w, h) => { for (let i = 0; i < 210; i++) { const a = R() * 6.28, r = Math.pow(R(), 0.6) * w * 0.46, px = w / 2 + Math.cos(a) * r, py = h / 2 + Math.sin(a) * r, v = 95 + R() * 75; x.save(); x.translate(px, py); x.rotate(R() * 6.28); x.scale(1, 0.5 + R() * 0.35); x.fillStyle = `rgb(${v * 0.92 | 0},${v | 0},${v * 0.55 | 0})`; x.beginPath(); x.ellipse(0, 0, 6 + R() * 5, 5, 0, 0, 7); x.fill(); x.restore(); } }), 90, 98, 50);
}
function grassTex(R, tones) {
  return bleed(canvas(256, 128, (x, w, h) => { x.lineCap = 'round'; for (let i = 0; i < 190; i++) { const px = 8 + R() * (w - 16), l = h * (0.35 + R() * 0.6), b = (R() - 0.5) * 50, t = tones[R() * tones.length | 0], v = 0.65 + R() * 0.5; const g = x.createLinearGradient(0, h, 0, h - l); g.addColorStop(0, `rgb(${t.map(c => c * v * 0.8 | 0)})`); g.addColorStop(1, `rgb(${t.map(c => Math.min(255, c * v) | 0)})`); x.strokeStyle = g; x.lineWidth = 1.1 + R() * 1.3; x.beginPath(); x.moveTo(px, h); x.quadraticCurveTo(px + b * 0.2, h - l * 0.6, px + b, h - l); x.stroke(); } }), ...tones[0]);
}
function card(w, h, at, yaw, pitch, curl, up) {        // a drooping branch card growing outward from `at`
  const g = new THREE.PlaneGeometry(w, h, 2, 2); g.translate(0, h / 2, 0); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h, xx = p.getX(i) / w; p.setZ(i, -curl * h * y * y - Math.abs(xx) * w * 0.32); }
  g.rotateX(Math.PI / 2 - pitch); g.rotateY(yaw); g.translate(at[0], at[1], at[2]);
  const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new V3(p.getX(i), 0, p.getZ(i)); v.normalize().multiplyScalar(0.85); v.y = up; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g;
}
function pine(R, H, W) {
  const leaves = []; const rows = 17; for (let i = 0; i < rows; i++) { const t = i / (rows - 1), y = H * (0.1 + 0.86 * Math.pow(t, 0.92)), len = W * Math.pow(1 - t, 0.82) * (0.85 + R() * 0.3) + 0.35, n = Math.round(lerp(8, 4, t)), a0 = R() * 6.28;
    for (let k = 0; k < n; k++) leaves.push(card(len * 0.72, len * 1.08, [0, y, 0], a0 + k / n * 6.283 + (R() - 0.5) * 0.4, lerp(-0.12, 0.75, t * t) + (R() - 0.5) * 0.16, 0.2, 0.55 + 0.35 * t)); }
  const trunk = new THREE.CylinderGeometry(0.03, H * 0.018, H * 0.98, 7, 3, true); trunk.translate(0, H * 0.49, 0); return [merge(leaves), trunk];
}
function broad(R, H, W) {
  const leaves = [], blobs = []; for (let i = 0; i < 17; i++) { const a = i * 2.4 + R(), y = R(), r = W * (0.35 + 0.45 * Math.sin(Math.PI * (0.18 + 0.7 * y))) * (0.45 + 0.55 * R()); blobs.push([Math.cos(a) * r, H * (0.34 + 0.55 * y), Math.sin(a) * r, W * (0.24 + 0.2 * R())]); } blobs.push([0, H * 0.86, 0, W * 0.34]);
  for (const [bx, by, bz, br] of blobs) for (let k = 0; k < 10; k++) { const v = new V3(R() - 0.5, R() - 0.4, R() - 0.5).normalize(), s = br * 1.35, g = new THREE.PlaneGeometry(s, s); g.rotateZ(R() * 6.28); g.lookAt(new V3(v.x + (R() - 0.5), v.y + (R() - 0.5), v.z + (R() - 0.5))); g.translate(bx + v.x * br * 0.72, by + v.y * br * 0.6, bz + v.z * br * 0.72);
    const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < 4; i++) { const q = new V3(p.getX(i), (p.getY(i) - H * 0.55) * 0.9 + 0.4, p.getZ(i)).normalize(); n.setXYZ(i, q.x, q.y, q.z); } leaves.push(g); }
  const wood = [new THREE.CylinderGeometry(Math.min(H * 0.012, W * 0.03), Math.min(H * 0.024, W * 0.06), H * 0.72, 7, 1, true).translate(0, H * 0.36, 0)]; for (let i = 0; i < 5; i++) { const b = blobs[i], l = Math.hypot(b[0], b[1] - H * 0.38, b[2]), g = new THREE.CylinderGeometry(0.03, 0.09, l, 5, 1, true).translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(b[0], b[1] - H * 0.38, b[2]).normalize())); g.translate(0, H * 0.38, 0); wood.push(g); }
  return [merge(leaves), merge(wood)];
}
function palm(R, H) {
  const lean = 0.9 + R() * 0.8, fr = [], n = 15, top = [lean, H, 0]; for (let i = 0; i < n; i++) { const g = card(1.05, H * 0.38, [0, 0, 0], i / n * 6.283 + R() * 0.3, 0.75 - (i % 3) * 0.42, 0.62, 0.7); g.translate(...top); fr.push(g); }
  const path = new THREE.CatmullRomCurve3([new V3(0, -0.3, 0), new V3(lean * 0.18, H * 0.4, 0), new V3(lean * 0.6, H * 0.75, 0), new V3(...top)]); return [merge(fr), new THREE.TubeGeometry(path, 10, H * 0.018, 7)];
}
function rockGeo(R, squash) {
  let g = new THREE.IcosahedronGeometry(1, 3); const p = g.attributes.position, planes = []; for (let i = 0; i < 13; i++) planes.push([new V3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), 0.62 + R() * 0.3]);
  const v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of planes) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e * 0.93); } v.y *= squash; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); const u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + p.getZ(i) * 0.6) * 0.45, (p.getY(i) + p.getZ(i) * 0.5) * 0.45); return g;
}
function cactus(R) { const parts = [new THREE.CapsuleGeometry(0.24, 3, 4, 12).translate(0, 1.6, 0)]; for (const s of [-1, 1]) { const y = 1.2 + R() * 0.8; parts.push(new THREE.CapsuleGeometry(0.16, 0.6, 3, 9).rotateZ(Math.PI / 2).translate(s * 0.45, y, 0), new THREE.CapsuleGeometry(0.16, 1 + R(), 3, 9).translate(s * 0.82, y + 0.7, 0)); } return merge(parts); }

function signTex() {
  return texOf(canvas(1024, 256, x => { const cell = i => { x.setTransform(1, 0, 0, 1, i * 256, 0); };
    for (const [i, s] of [[0, 1], [1, -1]]) { cell(i); x.fillStyle = '#c9cac6'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#17181a'; x.fillRect(10, 10, 236, 236); x.fillStyle = '#eceae2'; x.save(); x.translate(128, 128); x.scale(s, 1); for (const o of [-62, 14]) { x.beginPath(); x.moveTo(o - 22, -92); x.lineTo(o + 22, -92); x.lineTo(o + 84, 0); x.lineTo(o + 22, 92); x.lineTo(o - 22, 92); x.lineTo(o + 40, 0); x.fill(); } x.restore(); }
    cell(2); x.fillStyle = '#c21f1f'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.fillStyle = '#eceae2'; x.beginPath(); x.arc(128, 128, 98, 0, 7); x.fill(); x.fillStyle = '#17181a'; x.font = '800 118px Overpass,Arial'; x.textAlign = 'center'; x.fillText('80', 128, 170);
    cell(3); x.fillStyle = '#eceae2'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#14506f'; x.fillRect(9, 9, 238, 238); x.fillStyle = '#eceae2'; x.beginPath(); x.moveTo(24, 190); x.lineTo(92, 82); x.lineTo(126, 132); x.lineTo(160, 62); x.lineTo(232, 190); x.fill(); x.fillStyle = '#14506f'; x.fillRect(24, 200, 210, 30); x.fillStyle = '#eceae2'; x.font = '800 40px Overpass,Arial'; x.textAlign = 'center'; x.fillText('VIEW', 128, 232); }));
}

/** Which plants grow where. Several entries of one kind make it more common. */
const PLANTS = { mountain: ['pineA', 'pineB', 'pineC'], forest: ['pineB', 'broadA', 'broadB', 'broadA'], meadow: ['broadB', 'broadA', 'broadB', 'poplar'], desert: ['cactus'], canyon: ['cactus', 'cactus', 'cactus', 'dryB'], autumn: ['autA', 'autB', 'goldA', 'pineA', 'goldB'], coast: ['pineC', 'pineC', 'broadB'], snow: ['snowA', 'snowB', 'snowA'], city: ['broadB'], village: ['broadB', 'broadA', 'pineC', 'poplar'], plains: ['poplar', 'broadB'], ocean: ['palm', 'palm', 'palm2'], highway: ['pineC', 'broadB', 'poplar', 'pineA'] };
const ROCKS = { desert: 'Red', canyon: 'Red', snow: 'Snow' }, TUFT = { plains: 'gold', ocean: 'dry', meadow: 'gold', autumn: 'gold', desert: 'dry', canyon: 'dry', snow: 'dry' };

export function makeProps(renderer, M) {
  const R = rng(9127), P = {}; TEX.bark.repeat.set(2, 6); const bark = wire(new THREE.MeshStandardMaterial({ map: TEX.bark, normalMap: TEX.barkN, roughness: 0.95 }), { key: 'std' });
  const add = (name, cap, geo, mat, o = {}) => { P[name] = { cap, geo, mat, cast: true, ...o }; };
  const nt = needleTex(R), lt = leafTex(R), shapes = { pineA: pine(R, 17, 3.1), pineB: pine(R, 22, 3.5), pineC: pine(R, 12, 2.9), broadA: broad(R, 14, 4.8), broadB: broad(R, 11, 3.8), poplar: broad(R, 17, 2.7), palm: palm(R, 9), palm2: palm(R, 6.5) }, pic = {};
  const tree = (name, shape, tint, snow = 0) => { const pn = shape.startsWith('p') && shape !== 'poplar', [lv, wood] = shapes[shape], f = pic[shape] || (pic[shape] = impostor(renderer, lv, wood, pn ? nt : lt, pn)); add(name, 150, lv, M.leaf('t' + pn + snow, { map: pn ? nt : lt, color: tint }, pn ? '.0045' : '.006', '', pn ? 0.35 : 0.6, snow)); add(name + 'W', 150, wood, bark, { cast: false }); add(name + 'F', 700, f.geo, M.leaf('imp' + snow, { map: f.tex, alphaTest: 0.35, color: new THREE.Color(tint).multiplyScalar(snow ? 0.95 : 0.7) }, '.0', '', 0.35, snow), { far: true }); };
  for (const n of ['pineA', 'pineB', 'pineC', 'broadA', 'broadB', 'poplar']) tree(n, n, 0xffffff); for (const n of ['palm', 'palm2']) tree(n, n, new THREE.Color(1.75, 1.75, 0.95));
  const C3 = (r, g, b) => new THREE.Color(r, g, b); tree('autA', 'broadA', C3(1.9, 0.62, 0.22)); tree('autB', 'broadB', C3(1.7, 0.4, 0.2)); tree('goldA', 'broadA', C3(1.95, 1.18, 0.3)); tree('goldB', 'poplar', C3(2.0, 1.25, 0.28)); tree('dryB', 'broadB', C3(1.0, 0.85, 0.6)); tree('snowA', 'pineA', 0xffffff, 1); tree('snowB', 'pineB', 0xffffff, 1);
  add('cactus', 60, cactus(R), wire(new THREE.MeshStandardMaterial({ color: 0x56683e, roughness: 0.8, normalMap: TEX.barkN }), { key: 'std' }));
  const ra = rockGeo(R, 0.75), rb = rockGeo(R, 0.55); for (const k of ['Grey', 'Red', 'Snow']) { add('rockA' + k, 60, ra, M['rock' + k]); add('rockB' + k, 60, rb, M['rock' + k]); }
  const peb = []; for (let i = 0; i < 5; i++) { const g = new THREE.IcosahedronGeometry(0.022 + R() * 0.045, 0); g.scale(1, 0.6, 1); g.translate((R() - 0.5) * 0.7, 0.01, (R() - 0.5) * 0.7); peb.push(g); } add('pebble', 400, merge(peb), M.pebble, { cast: false, near: true });
  const tuft = []; for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(0.95, 0.42); g.translate(0, 0.19, (R() - 0.5) * 0.3); g.rotateY(i * 1.05 + R() * 0.4); const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); tuft.push(g); } const tg = merge(tuft);
  for (const [k, tones] of [['green', [[104, 116, 52], [142, 134, 78], [84, 104, 44]]], ['gold', [[168, 142, 74], [146, 128, 66], [122, 122, 58]]], ['dry', [[132, 116, 82], [112, 98, 70]]]]) add('grass' + k, 3400, tg, M.leaf('grass', { map: grassTex(R, tones), alphaTest: 0.3 }, '.11', M.fade(38, 85), 0.5), { cast: false, near: true });
  const post = new THREE.BoxGeometry(0.1, 1.1, 0.14); post.translate(0, 0.2, 0); add('post', 140, post, M.metal, { cast: true });
  const dl = merge([paint(new THREE.BoxGeometry(0.1, 1.05, 0.12).translate(0, 0.45, 0), 0xd9d8d0), paint(new THREE.BoxGeometry(0.104, 0.2, 0.124).translate(0, 0.78, 0), 0x16171a)]); add('delin', 40, dl, M.white, { cast: false });
  const refl = new THREE.BoxGeometry(0.115, 0.09, 0.05).translate(0, 0.79, 0); add('refl', 140, refl, wire(new THREE.MeshStandardMaterial({ color: 0xd8472a, emissive: 0xff5a2a, emissiveIntensity: 0.0, roughness: 0.25 }), { key: 'std' }), { cast: false }); P.reflMat = P.refl.mat;
  const st = signTex(), sm = wire(new THREE.MeshStandardMaterial({ map: st, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide, alphaTest: 0.5, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0 }), { key: 'std' }); P.signMat = sm;
  for (let i = 0; i < 4; i++) { const round = i === 2, g = round ? new THREE.CircleGeometry(0.42, 28) : new THREE.PlaneGeometry(i === 3 ? 0.9 : 0.75, i === 3 ? 0.9 : 0.75, 1, 1); const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setX(k, (u.getX(k) + i) / 4); g.rotateY(-Math.PI / 2); g.translate(-0.05, i < 2 ? 1.25 : 2.1, 0); add('sign' + i, 16, g, sm); }
  add('pole', 60, new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8).translate(0, 1.1, 0), M.metal);
  add('lampBox', 40, new THREE.BoxGeometry(1.5, 0.1, 0.32), M.lamp, { cast: false });
  add('pier', 12, new THREE.BoxGeometry(1.5, 60, 6.5, 1, 6, 1).translate(0, -31, 0), M.stone);
  addBuildings(add, M, R);
  { const s = new THREE.Shape(); s.moveTo(-15, -3); s.lineTo(15, -3); s.lineTo(15, 7.5); s.lineTo(9, 9.8); s.lineTo(-9, 9.8); s.lineTo(-15, 7.5); const h = new THREE.Path(); archPoints(5.95).forEach(([d, y], i) => (i ? h.lineTo(d, y) : h.moveTo(d, y))); s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 7, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 }); g.rotateY(Math.PI / 2); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 4, u.getY(i) / 4); g.translate(-7, 0, 0); add('portal', 4, g, M.stone); }
  return P;
}
/** Tunnel cross-section from the left floor over the roof to the right floor: [sideways, up]. */
export function archPoints(w) { const a = [[-w, -0.6], [-w, 1], [-w, 2.6], [-w, 3.3]]; for (let i = 1; i < 14; i++) { const t = Math.PI - i / 14 * Math.PI; a.push([Math.cos(t) * w, 3.3 + Math.sin(t) * 3.5]); } a.push([w, 3.3], [w, 2.6], [w, 1], [w, -0.6]); return a; }

const ARCH_LEN = archPoints(5.9).reduce((s, p, i, a) => s + (i ? Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) : 0), 0);

/** Photograph a full tree once, then use the picture for distant ones. */
function impostor(renderer, leaves, wood, map, isPine) {
  leaves.computeBoundingBox(); const b = leaves.boundingBox, w = Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) * 1.03, h = b.max.y * 1.02, s = new THREE.Scene();
  const flat = (m, c) => new THREE.MeshBasicMaterial({ map: m, color: c, side: THREE.DoubleSide, alphaTest: 0.4 });
  s.add(new THREE.Mesh(leaves, flat(map, 0xffffff)), new THREE.Mesh(wood, flat(null, 0x33271d))); const cam = new THREE.OrthographicCamera(-w, w, h, 0, -50, 50);
  const W = 128, H = 256, rt = new THREE.WebGLRenderTarget(W * 4, H * 4, { colorSpace: THREE.SRGBColorSpace }); const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); const px = new Uint8Array(W * H * 64); renderer.readRenderTargetPixels(rt, 0, 0, W * 4, H * 4, px); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); rt.dispose();
  const out = new Uint8ClampedArray(W * H * 4); let mr = 0, mg = 0, mb = 0, mc = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, bb = 0, a = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = ((y * 4 + j) * W * 4 + x * 4 + i) * 4; if (px[k + 3] > 100) { r += px[k]; g += px[k + 1]; bb += px[k + 2]; a++; } } const o = ((H - 1 - y) * W + x) * 4; if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = bb / a; mr += r / a; mg += g / a; mb += bb / a; mc++; } out[o + 3] = a / 16 * 255; }
  const quads = [];
  for (let i = 0; i < 2; i++) { const g = new THREE.PlaneGeometry(w * 2, h, 2, 3); g.translate(0, h / 2, 0); const p = g.attributes.position, n = g.attributes.normal; for (let k = 0; k < p.count; k++) { const v = new V3(p.getX(k) / w * 0.9, isPine ? 0.45 : (p.getY(k) / h - 0.4) * 1.4 + 0.3, 0.5); v.normalize(); n.setXYZ(k, v.x, v.y, v.z); } g.rotateY(i * Math.PI / 2 + 0.4); quads.push(g); }
  return { tex: rawTex(out, W, H, mr / mc, mg / mc, mb / mc, 4), geo: merge(quads) };
}

// ---------------------------------------------------------------- buildings and street furniture
const litHere = b => b.urban > 0.4 || b.wide > 0.6 || b.house > 0.6;
function addBuildings(add, M, R) {
  // One box, stretched to any size. The shader draws floors and windows in real metres and lights some of them at night.
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const face = wire(new THREE.MeshStandardMaterial({ roughness: 0.5 }), { key: 'facade', vertexPars: 'varying vec3 vM,vFn; flat varying float vId;', vertex: { '#include <begin_vertex>': '#include <begin_vertex>\n { vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vM=position*sc; vFn=normal; vId=fract(sin(dot(sc,vec3(12.98,78.23,37.71)))*4375.85); }' },
    fragmentPars: 'varying vec3 vM,vFn; flat varying float vId; uniform float uNight; float hb(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }\n' + NOISE,
    fragment: { '#include <color_fragment>': `float up=step(.5,abs(vFn.y)); vec2 fu=vec2(abs(vFn.x)>.5?vM.z:vM.x,vM.y); float st=floor(vId*4.); float fl=st<1.?3.9:3.3, bay=st<1.?1.55:st<2.?3.1:st<3.?2.3:4.2; vec2 g=vec2(fu.x/bay+.5,fu.y/fl),c=floor(g),f=fract(g); vec2 aa=fwidth(g)*.8+.002; float far=smoothstep(.35,1.1,max(aa.x,aa.y));
        vec2 mg=st<1.?vec2(.045,.07):st<2.?vec2(.17,.2):st<3.?vec2(.2,.16):vec2(.03,.27); vec2 w2=smoothstep(mg-aa,mg+aa,f)*smoothstep(mg-aa,mg+aa,1.-f); float win=mix(w2.x*w2.y,(1.-2.*mg.x)*(1.-2.*mg.y),far)*(1.-up); float shop=step(fu.y,4.6)*(1.-up);
        vec3 wall=st<1.?vec3(.16,.18,.2):st<2.?mix(vec3(.42,.4,.36),vec3(.3,.3,.31),fract(vId*37.)):st<3.?mix(vec3(.3,.15,.1),vec3(.45,.36,.27),fract(vId*53.)):vec3(.5,.5,.49); vec4 dn=texture2D(uNoise,fu/vec2(23.,41.)+vId*7.); wall*=.72+.5*dn.r; wall*=1.-.3*smoothstep(.55,.8,texture2D(uNoise,vec2(fu.x/3.,fu.y/60.)+vId).g);
        vec3 pane=mix(vec3(.02,.035,.045),vec3(.035,.05,.06),hb(c+vId*91.)); diffuseColor.rgb=mix(wall,pane,win); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.13,.125)*(.7+.6*texture2D(uNoise,vM.xz/19.).g),up); diffuseColor.rgb*=1.-.4*smoothstep(3.,0.,fu.y)*(1.-up);
        float room=hb(c+vId*313.),on=step(room,.3); vec3 lamp=mix(vec3(1.,.72,.42),vec3(.8,.92,1.),step(.72,hb(c*1.7+vId*17.))); vec3 night=lamp*on*win*(.35+.9*hb(c+5.)); night=mix(night,lamp*win*.3,far*.8)+vec3(1.,.8,.55)*shop*win*1.1;`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=mix(.86,st<1.?.06:.12,win*(1.-far*.5));', '#include <metalnessmap_fragment>': 'float metalnessFactor=st<1.?.35*win:0.;', '#include <emissivemap_fragment>': 'totalEmissiveRadiance+=night*uNight*.085;' } });
  add('tower', 260, box, face);
  const glow = wire(new THREE.MeshStandardMaterial({ color: 0x20282c, roughness: 0.15 }), { key: 'glowwin', fragmentPars: 'uniform float uNight;', fragment: { '#include <emissivemap_fragment>': 'totalEmissiveRadiance+=vec3(1.,.68,.36)*uNight*.2;' } });
  const bulb = wire(new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.3 }), { key: 'bulb', fragmentPars: 'uniform float uNight;', fragment: { '#include <emissivemap_fragment>': 'totalEmissiveRadiance+=vec3(1.,.8,.52)*uNight*2.4;' } });
  const plain = M.white, B = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  const roof = (w, d, y, h, c, over = 0.45) => { const s = new THREE.Shape(); s.moveTo(-w / 2 - over, 0); s.lineTo(0, h); s.lineTo(w / 2 + over, 0); s.lineTo(w / 2 + over, 0.18); s.lineTo(0, h + 0.2); s.lineTo(-w / 2 - over, 0.18); return paint(new THREE.ExtrudeGeometry(s, { depth: d + over * 2, bevelEnabled: false }).translate(0, y, -d / 2 - over), c); }, gable = (w, d, y, h, c) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(0, h); s.lineTo(w / 2, 0); return paint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, -d / 2), c); };
  // Houses face -x (towards the road before they are turned)
  const homes = [[9, 11, 2, 0xd9d0bd, 0x7d3a28], [8, 9, 1, 0xc7cdd0, 0x3b4147], [10, 8, 2, 0xb98a62, 0x5a3327], [8, 12, 1, 0xe4dfd2, 0x6b4a36]]; homes.forEach(([w, d, fl, wall, rf], i) => { const h = fl * 2.9 + 0.3, rh = 2.6 + (i & 1) * 0.6, turn = i & 1; const W = turn ? d : w, D = turn ? w : d, parts = [B(w, h + 1.5, d, 0, h / 2 - 0.75, 0, wall), B(w + 0.16, 0.5, d + 0.16, 0, 0.1, 0, 0x77736b), B(0.12, 2.1, 1.05, -w / 2 - 0.02, 1.15, 0.4, 0x4a2f20), B(1.3, 0.14, 2.2, -w / 2 - 0.6, 0.06, 0.4, 0x8a8780), B(1.25, 0.1, 1.9, -w / 2 - 0.55, 2.5, 0.4, rf), B(0.75, 2.0, 0.75, W * 0.18, h + rh * 0.75, D * 0.22, 0x8a5a45)]; const rg = roof(W, D, h, rh, rf), gg = gable(W, D, h, rh, wall); if (turn) { rg.rotateY(Math.PI / 2); gg.rotateY(Math.PI / 2); } parts.push(rg, gg); const wins = []; for (let f = 0; f < fl; f++) for (const z of [-d * 0.32, -d * 0.05, d * 0.32]) { if (f === 0 && Math.abs(z - 0.4) < 1.4) continue; for (const sx of [-1, 1]) { const y = 1.6 + f * 2.9; parts.push(B(0.1, 1.45, 1.35, sx * (w / 2 + 0.02), y, z, 0xefece4)); wins.push(new THREE.BoxGeometry(0.14, 1.2, 1.1).translate(sx * (w / 2 + 0.02), y, z)); } } for (let f = 0; f < fl; f++) for (const x of [-w * 0.25, w * 0.25]) for (const sz of [-1, 1]) wins.push(new THREE.BoxGeometry(1.1, 1.2, 0.14).translate(x, 1.6 + f * 2.9, sz * (d / 2 + 0.02))); add('home' + i, 26, merge(parts), plain); add('homeW' + i, 26, merge(wins), glow, { cast: false }); });
  add('barn', 6, merge([B(11, 6, 18, 0, 2.5, 0, 0x7a2b22), gable(11, 18, 5.5, 4, 0x7a2b22), roof(11, 18, 5.5, 4, 0x4a4d50), B(0.15, 4, 4.4, -5.55, 2, 0, 0xddd8cc), B(0.2, 3.7, 4.1, -5.56, 2, 0, 0x5e2019)]), plain); add('silo', 6, merge([paint(new THREE.CylinderGeometry(2.2, 2.2, 12, 20).translate(0, 5.5, 0), 0xb9bdbd), paint(new THREE.SphereGeometry(2.2, 20, 8, 0, 6.3, 0, 1.57).translate(0, 11.5, 0), 0x8f9496)]), plain);
  add('hay', 40, paint(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 18).rotateX(Math.PI / 2).translate(0, 0.72, 0), 0xb0934e), plain);
  add('fence', 130, merge([B(0.09, 1.1, 0.09, 0, 0.45, 0, 0xcfcabd), B(2.7, 0.1, 0.04, 1.33, 0.85, 0, 0xcfcabd), B(2.7, 0.1, 0.04, 1.33, 0.5, 0, 0xcfcabd)]), plain, { cast: false });
  add('wirepole', 12, merge([paint(new THREE.CylinderGeometry(0.12, 0.17, 9.5, 8).translate(0, 4.5, 0), 0x54402f), B(0.12, 0.14, 2.4, 0, 8.6, 0, 0x54402f), ...[-1, 0, 1].map(z => paint(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 6).translate(0, 8.78, z), 0x9aa5a8))]), plain);
  // Street lamp: the arm reaches towards -z
  const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0, 0, 0), new V3(0, 7, 0), new V3(0, 8.3, -0.5), new V3(0, 8.7, -2.6)]), 14, 0.075, 7); add('lamp', 24, paint(arm, 0x5d6469), M.white, { cast: true }); add('lampOn', 24, merge([new THREE.BoxGeometry(0.34, 0.1, 0.95).translate(0, 8.66, -2.9)]), bulb, { cast: false });
  // Wind turbine; the blades turn in the shader
  add('mill', 4, merge([paint(new THREE.CylinderGeometry(0.9, 1.9, 78, 16).translate(0, 38, 0), 0xe6e8e8), B(6, 2.6, 2.6, 1, 78, 0, 0xe6e8e8)]), plain); const bl = []; for (let i = 0; i < 3; i++) { const g = new THREE.CylinderGeometry(0.25, 1.35, 38, 6).scale(0.35, 1, 1).translate(0, 20, 0); g.rotateX(i * 2.0944); bl.push(paint(g, 0xeef0f0)); } bl.push(paint(new THREE.SphereGeometry(1.5, 12, 8), 0xe6e8e8));
  add('blades', 4, merge(bl), wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), { key: 'blades', vertexPars: 'uniform float uTime;', vertex: { '#include <begin_vertex>': 'float ta=uTime*.9+instanceMatrix[3].x; mat2 tm=mat2(cos(ta),sin(ta),-sin(ta),cos(ta)); vec3 transformed=position; transformed.yz=tm*transformed.yz; transformed+=vec3(-2.6,78.,0.);' } }));
  // Overhead signs and a bridge crossing the highway
  const st = texOf(canvas(1024, 256, x => { const one = (o, a, b) => { x.fillStyle = '#e9ebe6'; x.fillRect(o, 0, 512, 256); x.fillStyle = '#12507a'; x.fillRect(o + 9, 9, 494, 238); x.fillStyle = '#eef0ea'; x.font = '700 78px Overpass,Arial'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(a[0], o + 36, 80); x.fillText(b[0], o + 36, 178); x.textAlign = 'right'; x.fillText(a[1], o + 476, 80); x.fillText(b[1], o + 476, 178); }; one(0, ['Harbour', '12'], ['Old Town', '27']); one(512, ['Airport', '8'], ['Lakes', '45']); }));
  const sm = wire(new THREE.MeshStandardMaterial({ map: st, roughness: 0.45, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0.04 }), { key: 'std' }), panel = (o, z) => { const g = new THREE.PlaneGeometry(3.7, 1.9), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, u.getX(i) / 2 + o); g.rotateY(-Math.PI / 2); return g.translate(-0.22, 6.7, z); }; add('gantrySign', 3, merge([panel(0, 2.6), panel(0.5, 6.6)]), sm); add('gantry', 3, merge([B(0.3, 8, 0.3, 0, 3.7, 10.1, 0x767c80), B(0.3, 8, 0.3, 0, 3.7, 0, 0x767c80), B(0.25, 0.25, 10.2, 0, 7.4, 5.05, 0x767c80), B(0.25, 0.25, 10.2, 0, 6.1, 5.05, 0x767c80)]), plain);
  add('over', 2, merge([B(9, 1.3, 90, 0, 8.6, 0, 0x8d8a83), B(0.3, 1.0, 90, -4.4, 9.7, 0, 0x9b988f), B(0.3, 1.0, 90, 4.4, 9.7, 0, 0x9b988f), ...[-14, 14, -32, 32].map(z => B(1.4, 16, 2.6, 0, 0.2, z, 0x8d8a83))]), plain);
}

// ---------------------------------------------------------------- streaming
const side = [0, 3.2, 5.4, 6.6, 7.7, 9, 11, 13.5, 16.5, 20, 24, 29, 35, 42, 50, 60, 72, 86, 104, 126, 152, 184, 224, 272, 330, 400, 490, 600, 740, 920, 1150, 1450];
const LAT = [...side.slice(1).reverse().map(v => -v), ...side], NL = LAT.length;
const FL = 1024, farSide = [0, 160, 400, 760, 1250, 1500, 1800, 2200, 2700, 3300, 4000, 4800, 5800, 7000, 8400, 10000], FLAT = [...farSide.slice(1).reverse().map(v => -v), ...farSide], NF = FLAT.length;

const gridIndex = (rows, cols, skip) => { const I = []; for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { if (skip && skip(i, j)) continue; const a = i * cols + j; I.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); } return new THREE.BufferAttribute(rows * cols > 65000 ? new Uint32Array(I) : new Uint16Array(I), 1); };

class Strip {   // a profile swept along the road
  constructor(mat, maxV) { this.max = maxV; const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3)); g.setAttribute('uv2x', new THREE.BufferAttribute(new Float32Array(maxV * 2), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(maxV * 6), 1)); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = true; this.reset(); }
  reset() { this.n = 0; this.k = 0; }
  sweep(w, x0, ox, oz, s0, xa, xb, step, prof, onSurface, off = 0, mode = 'add') {
    const rows = Math.max(2, Math.round((xb - xa) / step) + 1), m = prof.length; if (this.n + rows * m * 2 > this.max) return;
    const P = this.g.attributes.position.array, N = this.g.attributes.normal.array, U = this.g.attributes.uv2x.array, I = this.g.index.array;
    for (let i = 0; i < rows; i++) { const x = xa + (xb - xa) * i / (rows - 1), r = w.road(x), sn = Math.sin(r.th), cs = Math.cos(r.th); let run = 0;
      for (let j = 0; j < m - 1; j++) { const [d0, h0] = prof[j], [d1, h1] = prof[j + 1]; const nx = -(h1 - h0), ny = d1 - d0, l = Math.hypot(nx, ny) || 1; const a = [[d0, h0, run], [d1, h1, run + l]]; run += l;
        for (const [dd, hh, u] of a) { const d0 = dd + off, d = mode === 'add' ? d0 + Math.sign(d0) * r.e : mode === 'scale' ? d0 * (1 + r.e / 5.9) : d0, o = this.n + i * (m - 1) * 2 + j * 2 + (dd === d1 && hh === h1 ? 1 : 0), y = onSurface ? w.roadSurface(r, d) : r.h - r.bank * d; P[o * 3] = x - ox - sn * d; P[o * 3 + 1] = y + hh; P[o * 3 + 2] = r.z - oz + cs * d; const q = nx / l; N[o * 3] = -sn * q; N[o * 3 + 1] = ny / l; N[o * 3 + 2] = cs * q; U[o * 2] = u; U[o * 2 + 1] = r.s - s0; } } }
    const per = (m - 1) * 2; for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m - 1; j++) { const a = this.n + i * per + j * 2, b = a + 1, c = a + per, d = c + 1; I[this.k++] = a; I[this.k++] = b; I[this.k++] = c; I[this.k++] = b; I[this.k++] = d; I[this.k++] = c; }
    this.n += rows * per;
  }
  commit() { const g = this.g; g.setDrawRange(0, this.k); this.mesh.visible = this.k > 0; if (this.k) { for (const n of ['position', 'normal', 'uv2x']) { const a = g.attributes[n]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } g.index.clearUpdateRanges(); g.index.addUpdateRange(0, this.k); g.index.needsUpdate = true; g.boundingSphere = new THREE.Sphere(new V3(64, bs(this), 0), 150); } }
}
const bs = s => { const p = s.g.attributes.position.array; s.mesh.userData.z = p[2]; return p[1]; };

const RAIL = [[0.05, 0.36], [0.0, 0.42], [-0.055, 0.47], [-0.055, 0.51], [0.0, 0.56], [0.0, 0.59], [-0.055, 0.64], [-0.055, 0.68], [0.0, 0.73], [0.05, 0.78], [0.056, 0.77], [0.03, 0.72]];
const CURB = [[0, -0.1], [0, 0.1], [0.03, 0.13], [0.2, 0.13], [0.22, 0.1], [0.22, -0.2]];
const DECK_L = [[-4.95, 0.0], [-4.95, 0.28], [-5.0, 0.32], [-5.55, 0.32], [-5.6, 0.28], [-5.6, -0.7], [-4.2, -1.5], [4.2, -1.5], [5.6, -0.7], [5.6, 0.28], [5.55, 0.32], [5.0, 0.32], [4.95, 0.28], [4.95, 0.0]];

export class Scenery {
  constructor(renderer, scene, world, q) {
    this.scene = scene; this.world = world; this.q = q; this.root = new THREE.Group(); scene.add(this.root);
    if (!Scenery.kit) Scenery.kit = (() => { const M = makeMaterials(); return { M, P: makeProps(renderer, M) }; })(); this.M = Scenery.kit.M; this.P = Scenery.kit.P;
    this.chunks = new Map(); this.far = new Map(); this.free = { near: [], lod: [], far: [] }; this.freeInst = {}; this.jobs = []; this.o = { x: 0, z: 0 };
    this.idx = {}; for (const [k, st] of [['near', q.fine], ['lod', 16]]) this.idx[k] = gridIndex(CHUNK / st + 1, NL); this.idx.farOut = gridIndex(9, NF, (i, j) => Math.abs(FLAT[j] + FLAT[j + 1]) / 2 < 1250); this.idx.farAll = gridIndex(9, NF);
    const wg = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2); this.water = new THREE.Mesh(wg, this.M.water); this.water.scale.set(24000, 1, 24000); this.water.frustumCulled = false; this.water.renderOrder = 4.6; this.root.add(this.water);
    this.dummy = new Float32Array(16); this.solids = new Map(); this.built = 0;
  }
  /** Drop this world's own meshes. Shared shapes and materials are kept for the next one. */
  dispose() { this.scene.remove(this.root); const shared = new Set(Object.values(this.P).map(p => p.geo)); this.root.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); }); for (const l of Object.values(this.freeInst)) l.forEach(m => m.dispose()); }
  static forget() { const k = Scenery.kit; if (!k) return; for (const m of Object.values(k.M)) if (m && m.isMaterial) m.dispose(); for (const p of Object.values(k.P)) if (p && p.mat) { if (p.mat.map) p.mat.map.dispose(); p.mat.dispose(); p.geo.dispose(); } Scenery.kit = null; }

  /** Keep the right pieces loaded around x. budget is in milliseconds. */
  update(x, dir, budget) {
    const q = this.q, c = Math.floor(x / CHUNK), ahead = q.view, behind = Math.max(3, q.view >> 2), want = new Map();
    for (let i = -behind; i <= ahead; i++) want.set(c + i * dir, Math.abs(i) <= q.near ? 'near' : 'lod');
    for (const [i, ch] of this.chunks) if (!want.has(i)) { this.release(ch); this.chunks.delete(i); }
    // Nearest first; a coarse piece stays visible until its detailed replacement is ready.
    let best = null, bd = 1e9; for (const [i, kind] of want) { const ch = this.chunks.get(i); if (ch && (ch.kind === kind || (ch.kind === 'near' && Math.abs(i - c) <= q.near + 1))) continue; const d = Math.abs(i - c) + (ch ? 0.5 : 0) + ((i - c) * dir < 0 ? 2 : 0); if (d < bd) { bd = d; best = [i, kind]; } }
    if (!this.job && best) this.job = { i: best[0], kind: best[1], run: this.build(best[0], best[1]) };
    const fc = Math.floor(x / FL), fw = new Set(); for (let i = -3; i <= q.far; i++) fw.add(fc + i * dir); for (const [i, m] of this.far) if (!fw.has(i)) { m.visible = false; this.free.far.push(m); this.far.delete(i); }
    if (!this.job) for (const i of fw) if (!this.far.has(i)) { this.job = { run: this.buildFar(i) }; break; }
    const t = performance.now(); while (this.job && performance.now() - t < budget) if (this.job.run.next().done) { this.job = null; this.built++; break; }
    for (const [i, m] of this.far) { let full = false; for (let k = 0; k < 8; k++) if (this.chunks.has(i * 8 + k)) full = true; const idx = full ? this.idx.farOut : this.idx.farAll; if (m.geometry.index !== idx) m.geometry.setIndex(idx); }
    return !!this.job || !!best;
  }
  /** Is there open water anywhere near? */
  hasWater() { for (const c of this.chunks.values()) if (c.lo < -0.4) return true; return false; }
  /** Small things that are not worth drawing twice in reflections. */
  small(show) { for (const c of this.chunks.values()) for (const m of c.insts) if (this.P[m.userData.name].near) m.visible = show; }
  shift(ox, oz) { this.o.x = ox; this.o.z = oz; for (const c of this.chunks.values()) c.group.position.set(c.ox - ox, 0, c.oz - oz); for (const m of this.far.values()) m.position.set(m.userData.ox - ox, 0, m.userData.oz - oz); }

  *build(ci, kind) {
    const w = this.world, st = kind === 'near' ? this.q.fine : 16, rows = CHUNK / st + 1, x0 = ci * CHUNK, r0 = w.road(x0), ox = x0, oz = r0.z, s0 = Math.floor(r0.s / 96) * 96;
    let ch = this.free[kind].pop(); if (!ch) ch = this.fresh(kind, rows); Object.assign(ch, { ci, ox, oz, insts: [], solids: null });
    // ---- land, with one spare row at each end so lighting matches across joins
    const P = ch.land.geometry.attributes.position.array, N = ch.land.geometry.attributes.normal.array, C = ch.land.geometry.attributes.color.array, Bi = ch.land.geometry.attributes.bio.array, T = ch.tmp; let lo = 1e9, hi = -1e9; const rowsR = [];
    for (let i = -1; i <= rows; i++) { const x = x0 + i * st, r = w.road(x); w.rowInfo(r); rowsR.push(r); for (let j = 0; j < NL; j++) { const o = ((i + 1) * NL + j) * 3; T[o] = x - ox; T[o + 1] = w.height(x, LAT[j], r); T[o + 2] = r.z + LAT[j] - oz; } if ((i & 1) === 0) yield; }
    for (let i = 0; i < rows; i++) { for (let j = 0; j < NL; j++) { const a = (i + 1) * NL + j, l = a - (j ? 1 : 0), rr = a + (j < NL - 1 ? 1 : 0), u = a - NL, d = a + NL; const ax = T[d * 3] - T[u * 3], ay = T[d * 3 + 1] - T[u * 3 + 1], az = T[d * 3 + 2] - T[u * 3 + 2], bx = T[rr * 3] - T[l * 3], by = T[rr * 3 + 1] - T[l * 3 + 1], bz = T[rr * 3 + 2] - T[l * 3 + 2];
        let nx = bz === undefined ? 0 : by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L; const o = (i * NL + j) * 3, h = T[a * 3 + 1], R = rowsR[i + 1], ad = Math.abs(LAT[j]) * R.cos - R.e; P[o] = T[a * 3]; P[o + 1] = h; P[o + 2] = T[a * 3 + 2]; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; lo = Math.min(lo, h); hi = Math.max(hi, h);
        const xx = P[o] + ox, zz = P[o + 2] + oz; C[o] = clamp((0.86 - ny) * 4.2 + smooth(150, 420, h) * 0.35, 0, 1); C[o + 1] = clamp(smooth(13, 5.5, ad) + w.n2(xx / 60, zz / 60, 200) * 0.4 + smooth(3, 0.4, h), 0, 1); C[o + 2] = this.treeMask(xx, zz, ad, h) * 0.5 * Math.min(1, R.B.trees); const e = (i * NL + j) * 4; Bi[e] = R.B.sand; Bi[e + 1] = R.B.snow; Bi[e + 2] = R.B.dry; Bi[e + 3] = R.B.red; ch.land.geometry.attributes.paved.array[i * NL + j] = R.B.urban * smooth(420, 300, ad); } if ((i & 7) === 7) yield; }
    // Open the hillside where a tunnel mouth is.
    const f = w.featureNear(x0 + 64, CHUNK), cutRows = []; if (f && f.kind === 'tunnel') for (const [m, s] of [[f.x0, -1], [f.x1, 0]]) { const i = Math.round((m - x0) / st) + s; if (i >= 0 && i < rows - 1) cutRows.push(i); }
    ch.land.geometry.setIndex(cutRows.length ? gridIndex(rows, NL, (i, j) => cutRows.includes(i) && Math.abs(LAT[j] + LAT[j + 1]) / 2 < 7.6 + rowsR[1].e) : this.idx[kind]);
    for (const n of ['position', 'normal', 'color', 'bio', 'paved']) ch.land.geometry.attributes[n].needsUpdate = true; ch.lo = lo; ch.land.geometry.boundingSphere.set(new V3(64, (lo + hi) / 2, 0), Math.hypot(1500, (hi - lo) / 2)); yield;
    // ---- road
    const rs = kind === 'near' ? 2 : 8, rr = CHUNK / rs + 1, D = ch.D, nd = D.length, ra = ch.road.geometry.attributes;
    for (let i = 0; i < rr; i++) { const x = x0 + i * rs, r = w.road(x), sn = Math.sin(r.th), cs = Math.cos(r.th), tn = w.isTunnel(x) ? 1 : 0, dec = w.isBridge(x), bb = w.land(x); const k = Math.abs(r.k), sk = smooth(1 / 330, 1 / 170, k), np = k > 1 / 420 || tn ? 1 : 0; const g = (w.roadHeight(x + 1) - w.roadHeight(x - 1)) / 2 * cs;
      for (let j = 0; j < nd; j++) { const o = i * nd + j, b0 = D[j], d = Math.abs(b0) <= 4.2 ? b0 * (1 + r.e / 4.2) : b0 + Math.sign(b0) * r.e, edge = Math.abs(b0) > 4.9 && !tn && !dec; ra.position.setXYZ(o, x - ox - sn * d, w.roadSurface(r, d) - (edge ? 0.3 : 0), r.z - oz + cs * d); const l = Math.hypot(g, 1, r.bank); ra.normal.setXYZ(o, (-g * cs - r.bank * sn) / l, 1 / l, (-g * sn + r.bank * cs) / l); ra.uv2x.setXY(o, d, r.s - s0); ra.color.setXYZW(o, np, sk, r.k > 0 ? 1 : 0, tn); ra.bio.setXYZW(o, bb.sand * (1 - bb.sea * 0.6), bb.snow, bb.red, r.e + (litHere(bb) ? 100 : 0) + (bb.urban > 0.6 ? 1000 : 0)); } if ((i & 7) === 7) yield; }
    for (const n of ['position', 'normal', 'uv2x', 'color', 'bio']) ra[n].needsUpdate = true; ch.road.geometry.boundingSphere.set(new V3(64, r0.h, 0), 200); yield;
    // ---- swept pieces: rails, kerbs, bridge decks, tunnel lining
    const S = ch.strips, sw = kind === 'near' ? 2 : 8; for (const s of Object.values(S)) s.reset(); const inst = (n, x, y, z, yaw, sc = 1, sy = sc, tilt = 0, sz = sc) => (ch.lists[n] || (ch.lists[n] = [])).push(x - ox, y, z - oz, yaw, sc, sy, tilt, sz); ch.lists = {};
    const at = (x, d) => { const r = w.road(x); d += Math.sign(d) * r.e; return [x - Math.sin(r.th) * d, w.roadSurface(r, d), r.z + Math.cos(r.th) * d, r]; };
    for (const sg of [-1, 1]) for (let a = 0; a < 8; a++) { const xa = x0 + a * 16; if (!w.railAt(xa + 8, sg)) { if (a % 3 === 0 && kind === 'near' && !w.isTunnel(xa + 8)) { const [px, py, pz, r] = at(xa + 8, sg * 5.15); inst('delin', px, py - 0.15, pz, -r.th); inst('refl', px, py - 0.15, pz, -r.th + (sg < 0 ? Math.PI : 0)); } continue; }
      const prof = RAIL.map(([d, h]) => [sg > 0 ? d : -d, h + (w.isBridge(xa + 8) ? 0.32 : 0)]); S.rail.sweep(w, x0, ox, oz, s0, xa, xa + 16, sw, prof, true, sg * 5.12);
      if (kind === 'near') for (let p = 0; p < 16; p += 4) { const [px, py, pz, r] = at(xa + p + 2, sg * 5.24); inst('post', px, py + (w.isBridge(xa + 8) ? 0.25 : -0.1), pz, -r.th); if (p === 4) inst('refl', px + Math.sin(r.th) * sg * 0.2, py - 0.18 + (w.isBridge(xa + 8) ? 0.32 : 0), pz - Math.cos(r.th) * sg * 0.2, -r.th); } }
    yield;
    for (let a = 0; a < 8; a++) { const xa = x0 + a * 16, r = w.road(xa + 8), tn = w.isTunnel(xa + 8), br = w.isBridge(xa + 8);
      if (br) { S.concrete.sweep(w, x0, ox, oz, s0, xa, xa + 16, sw, DECK_L, false); if (w.isBridge(xa - 8) && w.isBridge(xa + 24) && a % 2 === 0) { const [px, py, pz, q] = at(xa + 8, 0); inst('pier', px, py - 1.2, pz, -q.th, 1, 1, 0, (6.5 + 2 * q.e) / 6.5); } }
      else if (tn) { S.lining.sweep(w, x0, ox, oz, s0, xa, xa + 16, sw, archPoints(5.9), false, 0, 'scale'); for (const sg of [-1, 1]) S.concrete.sweep(w, x0, ox, oz, s0, xa, xa + 16, sw, CURB.map(([d, h]) => [sg * (d + 0), h]).concat([[sg * 0.9, 0.1]]), true, sg * 4.95); }
      else if (Math.abs(r.k) > 1 / 260 && kind === 'near') { const sg = Math.sign(r.k); if (!w.railAt(xa + 8, sg)) S.concrete.sweep(w, x0, ox, oz, s0, xa, xa + 16, sw, CURB.map(([d, h]) => [sg * d, h - 0.03]), true, sg * 4.12); } }
    if (f && f.kind === 'tunnel') { for (const [m, flip] of [[f.x0, 0], [f.x1, 1]]) if (m >= x0 && m < x0 + CHUNK) { const [px, , pz, r] = at(m, 0); inst('portal', px, r.h, pz, -r.th + (flip ? Math.PI : 0), 1, 1, 0, 1 + r.e / 5.9); }
      for (let l = Math.ceil(x0 / 4) * 4; l < x0 + CHUNK; l += 1) { if (l <= f.x0 + 2 || l >= f.x1 - 2) continue; const a = w.road(l), b = w.road(l + 1); if (Math.floor((a.s - 6) / 12) !== Math.floor((b.s - 6) / 12)) for (const d of [-2.4 - a.e * 0.6, 2.4 + a.e * 0.6]) inst('lampBox', l + 0.5 - Math.sin(a.th) * d, a.h + 6.32, a.z + Math.cos(a.th) * d, -a.th); } }
    for (const s of Object.values(S)) s.commit(); yield;
    // ---- signs before corners
    for (let a = 0; a < 4; a++) { const x = x0 + a * 32 + 9, r = w.road(x), kk = w.road(x + 14).k; if (w.isTunnel(x) || w.isBridge(x)) continue; if (Math.abs(kk) > 1 / 235) { const sg = -Math.sign(kk), [px, py, pz] = at(x + 14, sg * 6.1), [, , , q] = at(x + 14, 0); inst('sign' + (kk > 0 ? 0 : 1), px, py, pz, -q.th - sg * 0.25); inst('pole', px, py - 0.9, pz, 0); } else if (a === 1 && w.hash(ci, 5, 130) < 0.16) { const [px, py, pz] = at(x, 6.2), n = w.hash(ci, 6, 130) < 0.6 ? 2 : 3; inst('sign' + n, px, py, pz, -r.th); inst('pole', px, py, pz, 0); } }
    const solids = []; yield* this.settle(ch, ci, kind, inst, at, solids);
    // ---- trees, rocks, grass
    const dens = this.q.trees, landOf = (x, h) => { const [a, b, k] = w.biomeAt(x); return h < k ? b : a; }; const step = kind === 'near' ? 8 : 9.5, cols = Math.ceil(this.q.treeRange / step);
    for (let i = 0; i < CHUNK / step; i++) { for (let j = -cols; j < cols; j++) { const h1 = w.hash(ci * 64 + i, j, 140); const x = x0 + (i + w.hash(ci * 64 + i, j, 141)) * step; if (x >= x0 + CHUNK) continue; const lat = (j + w.hash(ci * 64 + i, j, 142)) * step, r = rowsR[clamp(Math.round((x - x0) / st) + 1, 0, rowsR.length - 1)], ad = Math.abs(lat) * r.cos - r.e; if (ad < 10.5) continue;
        const z = w.road(x).z + lat, m = this.treeMask(x, z, ad, 20); const lb = landOf(x, w.hash(ci * 64 + i, j, 145)); if (h1 > m * BIOMES[lb].trees * dens) continue; const rd = w.road(x), y = w.height(x, lat, rd); if (y < 1.2 || y > 330) continue; const y2 = w.height(x, lat + 2.5, rd); if (Math.abs(y2 - y) > 2.9) continue;
        const T2 = PLANTS[lb], kindT = T2[Math.floor(w.hash(ci * 64 + i, j, 143) * T2.length)], sc = 0.65 + 0.6 * w.hash(ci * 64 + i, j, 144), yaw = h1 * 700; if (kind === 'near' && ad < 95 || kindT === 'cactus') { inst(kindT, x, y - 0.15, z, yaw, sc); if (kindT !== 'cactus') inst(kindT + 'W', x, y - 0.15, z, yaw, sc); if (ad < 60) solids.push([x, z, 0.3 * sc]); } else inst(kindT + 'F', x, y - 0.2, z, yaw, sc); } yield; }
    if (kind === 'near') { const rk = 38; for (let i = 0; i < rk; i++) { const x = x0 + w.hash(ci, i, 150) * CHUNK, sg = w.hash(ci, i, 151) < 0.5 ? -1 : 1, ad = 8.6 + 60 * Math.pow(w.hash(ci, i, 152), 1.7), rd = w.road(x), lat = sg * (ad + rd.e) / rd.cos, y = w.height(x, lat, rd); if (y < -1 || rd.B.urban > 0.4 || (rd.B.house > 0.5 && ad > 14)) continue; let sc = 0.18 + 1.5 * Math.pow(w.hash(ci, i, 153), 4); if (ad < 13) sc = Math.min(sc, 0.5); if (w.isTunnel(x)) continue; inst((i & 1 ? 'rockA' : 'rockB') + (ROCKS[landOf(x, w.hash(ci, i, 154))] || 'Grey'), x, y - sc * 0.12, rd.z + lat, i * 2.1, sc, sc, 0.2); if (sc > 0.45) solids.push([x, rd.z + lat, sc * 0.8]); }
      yield; const gr = Math.floor(1.3 * this.q.grass); for (let i = 0; i < gr; i++) { const x = x0 + w.hash(ci, i, 160) * CHUNK, sg = w.hash(ci, i, 161) < 0.5 ? -1 : 1, ad = 5.3 + 34 * Math.pow(w.hash(ci, i, 162), 1.6), rd = w.road(x), lat = sg * (ad + rd.e) / rd.cos; w.rowInfo(rd); if (w.hash(ci, i, 165) * 1.3 > rd.B.grass || (rd.B.urban > 0.4 && ad < 40)) continue; if (rd.f && x > rd.f.x0 - 1 && x < rd.f.x1 + 1) continue; if (w.n2(x / 9, (rd.z + lat) / 9, 170) < -0.35 && ad > 7) continue; const y = w.height(x, lat, rd); if (y < 0.5) continue; const y2 = w.height(x, lat + 1, rd); if (Math.abs(y2 - y) > 1.3) continue; inst('grass' + (TUFT[landOf(x, w.hash(ci, i, 166))] || 'green'), x, y - 0.03, rd.z + lat, i * 1.7, 0.7 + 0.8 * w.hash(ci, i, 163), (0.6 + 0.9 * w.hash(ci, i, 164)) * (ad < 6.6 ? 0.55 : 1)); if ((i & 255) === 255) yield; }
      for (let i = 0; i < 260 * Math.min(1, this.q.grass / 1200); i++) { const x = x0 + w.hash(ci, i, 180) * CHUNK, sg = w.hash(ci, i, 181) < 0.5 ? -1 : 1; let d = sg * (4.35 + 2.4 * w.hash(ci, i, 182)); if (w.isTunnel(x) || w.isBridge(x) || w.land(x).urban > 0.4) continue; const rd = w.road(x); d += Math.sign(d) * rd.e; const g = w.ground(x - Math.sin(rd.th) * d, rd.z + Math.cos(rd.th) * d); inst('pebble', x - Math.sin(rd.th) * d, g.h, rd.z + Math.cos(rd.th) * d, i, 0.7 + w.hash(ci, i, 183)); } }
    yield; let n = 0; for (const name in ch.lists) { this.place(ch, name, ch.lists[name]); if ((++n & 1) === 0) yield; } ch.lists = null; ch.solids = solids;
    // ---- swap in
    ch.group.position.set(ox - this.o.x, 0, oz - this.o.z); ch.group.visible = true; const old = this.chunks.get(ci); this.chunks.set(ci, ch); if (old) this.release(old);
  }
  /** Buildings, lamps, fences and other made things, placed by what kind of land this is. */
  *settle(ch, ci, kind, inst, at, solids) {
    const w = this.world, x0 = ci * CHUNK, near = kind === 'near', H = (a, b) => w.hash(ci * 8 + a, b, 300), clear = (x, m) => !w.featureNear(x, m), S = ch.strips, mid = w.land(x0 + 64), sw = near ? 2 : 8, r0 = w.road(x0), oz = r0.z, s0 = Math.floor(r0.s / 96) * 96;
    const put = (n, x, d, dy, yaw, sc = 1, sy = sc, sz = sc) => { const r = w.road(x), lat = (d + Math.sign(d) * r.e) / r.cos, y = w.height(x, lat, r); inst(n, x, y + dy, r.z + lat, -r.th + yaw, sc, sy, 0, sz); return [x, r.z + lat, y]; };
    // Lamps line up with the pools of light painted on the road
    for (let l = x0; l < x0 + CHUNK; l++) { const b = w.land(l); if (!litHere(b)) continue; const p = w.road(l), n = w.road(l + 1); if (Math.floor((p.s - 16) / 32) === Math.floor((n.s - 16) / 32) || w.isTunnel(l)) continue; for (const sg of b.house > 0.5 ? [Math.floor(p.s / 32) & 1 ? 1 : -1] : [-1, 1]) { const [px, py, pz, r] = at(l + 0.5, sg * (w.isBridge(l) ? 5.3 : 5.35)), y = sg > 0 ? -r.th : -r.th + Math.PI; inst('lamp', px, py, pz, y); inst('lampOn', px, py, pz, y); } }
    yield;
    for (let a = 0; a < 8; a++) { const xa = x0 + a * 16, xm = xa + 8, b = w.land(xm); if (b.wide > 0.985) S.concrete.sweep(w, x0, x0, oz, s0, xa, xa + 16, sw, [[-0.3, -0.05], [-0.27, 0.1], [-0.12, 0.34], [-0.08, 0.84], [0.08, 0.84], [0.12, 0.34], [0.27, 0.1], [0.3, -0.05]], true, 0, 'none'); if (b.urban > 0.6 && clear(xm, 9)) for (const sg of [-1, 1]) S.concrete.sweep(w, x0, x0, oz, s0, xa, xa + 16, sw, (sg > 0 ? [[4.62, -0.06], [4.62, 0.12], [4.9, 0.13], [10.6, 0.12], [10.6, -0.4]] : [[-10.6, -0.4], [-10.6, 0.12], [-4.9, 0.13], [-4.62, 0.12], [-4.62, -0.06]]), true); }
    S.concrete.commit(); yield;
    if (mid.urban > 0.15) { const D = [24, 60, 98, 140, 188, 244, 310]; for (let i = 0; i < 4; i++) { const x = x0 + i * 32 + 16, blk = ci * 4 + i, b = w.land(x); if (((blk % 5) + 5) % 5 === 2 || !clear(x, 34)) continue; const core = 0.3 + 0.7 * smooth(-0.35, 0.45, w.n1(x / 1500, 310));
        for (const sg of [-1, 1]) { if (near) for (const o of [-10, 6]) { const [tx, tz] = put('broadB', x + o, sg * 8.4, -0.1, i + o, 0.62); put('broadBW', x + o, sg * 8.4, -0.1, i + o, 0.62); solids.push([tx, tz, 0.25]); }
          for (let k = 0; k < D.length; k++) { const h1 = w.hash(blk, k * 2 + (sg > 0 ? 1 : 0), 320), h2 = w.hash(blk, k * 2 + (sg > 0 ? 1 : 0), 321); if (h1 > b.urban * (k < 1 ? 1 : 0.93)) continue; const W = 23 + 6 * h2, Z = 20 + 9 * w.hash(blk, k, 322), tall = 11 + 15 * h1 + 135 * Math.pow(h2, 2.3) * core * (k > 0 ? 1.1 : 0.75), d = sg * (D[k] + (k ? 6 * (h1 - 0.5) : Z / 2 - 10)); const two = tall > 52, [bx, bz] = put('tower', x, d, -3, 0, W, (two ? tall * 0.42 : tall) + 3, Z); if (two) put('tower', x, d, -3, 0, W * 0.74, tall + 3, Z * 0.74); put('tower', x + (h1 - 0.5) * 4, d, -3, 0, 5 + 4 * h1, tall + 6.2, 5 + 3 * h2); if (k < 2) for (const o of [-W * 0.3, W * 0.3]) solids.push([bx + o, bz, W * 0.38]); } } yield; } }
    if (mid.house > 0.15) for (let i = 0; i < 6; i++) { const x = x0 + i * 21.3 + 10, b = w.land(x), busy = b.house * smooth(-0.55, 0.15, w.n1(x / 650, 330)); if (!clear(x, 30)) continue; for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) { const h = H(i, k * 2 + (sg > 0 ? 1 : 0)); if (h > busy * [0.92, 0.6, 0.4][k]) continue; const h2 = H(i + 20, k * 2 + (sg > 0 ? 1 : 0)), t = Math.floor(h2 * 4), yaw = (sg > 0 ? -Math.PI / 2 : Math.PI / 2) + (h2 - 0.5) * 0.2 * k, d = sg * ([19, 42, 70][k] + 6 * h2); const r = w.road(x), y = w.height(x, d / r.cos, r); if (y < 1.5 || Math.abs(w.height(x, (d + sg * 6) / r.cos, r) - y) > 2.4) continue; const [hx, hz] = put('home' + t, x, d, 0.25, yaw); put('homeW' + t, x, d, 0.25, yaw); solids.push([hx, hz, 5]); }
        if (near && busy > 0.5) for (const sg of [-1, 1]) if (H(i, 40 + sg) < 0.7 && !w.railAt(x, sg)) for (let q = 0; q < 6; q++) put('fence', x - 8 + q * 2.66, sg * 9.6, 0, 0); }
    if (mid.house > 0.5 || (mid.level < 0.17 && mid.sea < 0.5 && mid.urban < 0.5)) for (let x = Math.ceil(x0 / 48) * 48; x < x0 + CHUNK; x += 48) if (clear(x, 20)) put('wirepole', x, -13, 0, 0);
    if (w.biomeAt(x0 + 64)[0] === 'plains') { if (H(1, 60) < 0.42) { const sg = H(2, 60) < 0.5 ? -1 : 1, d = sg * (150 + 420 * H(3, 60)), x = x0 + 20 + 80 * H(4, 60); put('mill', x, d, -1, 0.35); put('blades', x, d, -1, 0.35); } if (H(5, 60) < 0.16) { const sg = H(6, 60) < 0.5 ? -1 : 1, [bx, bz] = put('barn', x0 + 60, sg * 48, 0, sg > 0 ? -Math.PI / 2 : Math.PI / 2); put('silo', x0 + 80, sg * 50, 0, 0); solids.push([bx, bz, 8]); } if (H(7, 60) < 0.5) for (let i = 0; i < 14; i++) { const sg = H(8, 60) < 0.5 ? -1 : 1, [bx, bz] = put('hay', x0 + 8 + 112 * H(i, 61), sg * (18 + 90 * H(i, 62)), 0, 6 * H(i, 63)); solids.push([bx, bz, 0.8]); } }
    if (mid.wide > 0.98 && mid.urban < 0.1 && clear(x0 + 64, 90)) { if (H(1, 70) < 0.24) for (const sg of [-1, 1]) { const [px, py, pz, r] = at(x0 + 64 + sg * 4, 0); inst('gantry', px, py, pz, sg > 0 ? -r.th : -r.th + Math.PI); inst('gantrySign', px, py, pz, sg > 0 ? -r.th : -r.th + Math.PI); } else if (H(1, 70) > 0.86) { const [px, py, pz, r] = at(x0 + 64, 0); inst('over', px, py, pz, -r.th - 0.12); } }
    yield;
  }
  treeMask(x, z, ad, h) { const w = this.world; return clamp(0.42 + 1.5 * w.n2(x / 170, z / 170, 210) + 0.5 * w.n2(x / 47, z / 47, 211), 0, 1) * smooth(8, 24, ad) * smooth(340, 240, h); }
  place(ch, name, L) {
    const spec = this.P[name]; if (!spec) return; const n = Math.min(L.length / 8, spec.cap), pool = this.freeInst[name] || (this.freeInst[name] = []); let m = pool.pop();
    if (!m) { m = new THREE.InstancedMesh(spec.geo, spec.mat, spec.cap); m.receiveShadow = !spec.far; m.userData.name = name; m.frustumCulled = true; }
    m.castShadow = spec.cast && (ch.kind === 'near'); const A = m.instanceMatrix.array; let lo = 1e9, hi = -1e9, zl = 1e9, zh = -1e9;
    for (let i = 0; i < n; i++) { const o = i * 8, k = i * 16, zz = L[o + 7], c = Math.cos(L[o + 3]), s = Math.sin(L[o + 3]), a = L[o + 4], b = L[o + 5], t = L[o + 6]; A[k] = c * a; A[k + 1] = t * a * 0.5; A[k + 2] = -s * a; A[k + 3] = 0; A[k + 4] = 0; A[k + 5] = b; A[k + 6] = t * b; A[k + 7] = 0; A[k + 8] = s * zz; A[k + 9] = 0; A[k + 10] = c * zz; A[k + 11] = 0; A[k + 12] = L[o]; A[k + 13] = L[o + 1]; A[k + 14] = L[o + 2]; A[k + 15] = 1; lo = Math.min(lo, L[o + 1]); hi = Math.max(hi, L[o + 1]); zl = Math.min(zl, L[o + 2]); zh = Math.max(zh, L[o + 2]); }
    m.count = n; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; m.boundingSphere = new THREE.Sphere(new V3(64, (lo + hi) / 2 + 8, (zl + zh) / 2), Math.hypot(64, (hi - lo) / 2 + 16, (zh - zl) / 2) + 6);
    ch.group.add(m); ch.insts.push(m);
  }
  release(ch) { ch.group.visible = false; for (const m of ch.insts) { ch.group.remove(m); this.freeInst[m.userData.name].push(m); } ch.insts = []; this.free[ch.kind].push(ch); }
  fresh(kind, rows) {
    const mk = (n, attrs) => { const g = new THREE.BufferGeometry(); for (const [a, s] of attrs) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * s), s)); g.boundingSphere = new THREE.Sphere(); return g; }, M = this.M, group = new THREE.Group(), land = new THREE.Mesh(mk(rows * NL, [['position', 3], ['normal', 3], ['color', 3], ['bio', 4], ['paved', 1]]), M.land); land.receiveShadow = true; land.castShadow = kind === 'near';
    const D = kind === 'near' ? [-5.45, -4.9, -4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2, 4.9, 5.45] : [-5.45, -4.9, -2, 0, 2, 4.9, 5.45], rr = CHUNK / (kind === 'near' ? 2 : 8) + 1, road = new THREE.Mesh(mk(rr * D.length, [['position', 3], ['normal', 3], ['uv2x', 2], ['color', 4], ['bio', 4]]), M.road); road.geometry.setIndex(gridIndex(rr, D.length)); road.receiveShadow = true;
    const strips = { rail: new Strip(M.rail, 9000), concrete: new Strip(M.concrete, 12000), lining: new Strip(M.lining, 6000) }; land.renderOrder = 4; road.renderOrder = 3; group.add(land, road); for (const s of Object.values(strips)) { s.mesh.receiveShadow = true; s.mesh.castShadow = kind === 'near'; s.mesh.frustumCulled = false; group.add(s.mesh); } this.root.add(group);
    return { kind, group, land, road, D, strips, tmp: new Float32Array((rows + 2) * NL * 3), insts: [], lists: {} };
  }
  *buildFar(i) {
    const w = this.world, x0 = i * FL, r0 = w.road(x0); let m = this.free.far.pop(); if (!m) { const g = new THREE.BufferGeometry(); for (const [a, n] of [['position', 3], ['normal', 3], ['color', 3], ['bio', 4], ['paved', 1]]) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(9 * NF * n), n)); g.boundingSphere = new THREE.Sphere(); m = new THREE.Mesh(g, this.M.land); this.root.add(m); }
    const g = m.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, T = new Float32Array(11 * NF * 3), Bi = g.attributes.bio.array;
    for (let a = -1; a <= 9; a++) { const x = x0 + a * 128, r = w.road(x); for (let j = 0; j < NF; j++) { const o = ((a + 1) * NF + j) * 3, l = Math.abs(FLAT[j]); T[o] = x - x0; T[o + 1] = w.height(x, FLAT[j], r) - (l < 1250 ? 14 : 14 * smooth(1800, 1450, l)); T[o + 2] = r.z + FLAT[j] - r0.z; } yield; }
    for (let a = 0; a < 9; a++) { const LB = w.land(x0 + a * 128); for (let j = 0; j < NF; j++) { const c = (a + 1) * NF + j, l = c - (j ? 1 : 0), rr = c + (j < NF - 1 ? 1 : 0), u = c - NF, d = c + NF, ax = T[d * 3] - T[u * 3], ay = T[d * 3 + 1] - T[u * 3 + 1], az = T[d * 3 + 2] - T[u * 3 + 2], by = T[rr * 3 + 1] - T[l * 3 + 1], bz = T[rr * 3 + 2] - T[l * 3 + 2]; let nx = by * az - bz * ay, ny = bz * ax, nz = -by * ax; const L = Math.hypot(nx, ny, nz) || 1, o = (a * NF + j) * 3; P[o] = T[c * 3]; P[o + 1] = T[c * 3 + 1]; P[o + 2] = T[c * 3 + 2]; N[o] = nx / L; N[o + 1] = ny / L; N[o + 2] = nz / L; C[o] = clamp((0.9 - ny / L) * 4, 0, 1); C[o + 1] = 0.2; C[o + 2] = 0.55 * Math.min(1, LB.trees) * smooth(340, 200, T[c * 3 + 1]); Bi.set([LB.sand * (1 - LB.sea), LB.snow, LB.dry, LB.red], (a * NF + j) * 4); } }
    for (const n of ['position', 'normal', 'color', 'bio']) g.attributes[n].needsUpdate = true; g.boundingSphere.set(new V3(512, 200, 0), 11000); g.setIndex(this.idx.farAll); m.renderOrder = 4.4; m.userData = { ox: x0, oz: r0.z }; m.position.set(x0 - this.o.x, 0, r0.z - this.o.z); m.visible = true; this.far.set(i, m);
  }
  /** Nearest solid thing (tree, boulder) for collisions. */
  solidNear(x, z, reach) { const c = this.chunks.get(Math.floor(x / CHUNK)); if (!c || !c.solids) return null; for (const s of c.solids) if (Math.abs(s[0] - x) < reach + s[2] && Math.abs(s[1] - z) < reach + s[2] && Math.hypot(s[0] - x, s[1] - z) < reach + s[2]) return s; return null; }
}
