// The 3D world renderer (three.js r128, WebGL2): chunked highway scenery, sky, distance, water, weather,
// sun shadows, planar reflections and the pixel-art post process. Everything is painted at a fine, fixed
// pixel size and scaled up with hard edges, so cars, trees and mountains share one pixel grid.
(function () {
  const P = JLD.px, R = JLD.road, T = P.TILE, W = JLD.world = {};
  const SEG = R.SEG, CH = 40; // segments per chunk (200 m)
  let rn, scene, root, U, mats = {}, plantIdx, quadG;
  const PRESET = [
    { px: 360, dens: 0.35, view: 700, shadow: 0, refl: 0, aa: 0, bloom: 0, rays: 0, part: 0.35 },
    { px: 480, dens: 0.6, view: 1000, shadow: 1024, refl: 0, aa: 0, bloom: 1, rays: 0, part: 0.6 },
    { px: 560, dens: 1, view: 1300, shadow: 2048, refl: 0.5, aa: 4, bloom: 1, rays: 1, part: 1 },
    { px: 760, dens: 1.35, view: 1700, shadow: 4096, refl: 0.75, aa: 4, bloom: 1, rays: 1, part: 1.4 }
  ];
  let Q = PRESET[2]; W.PRESET = PRESET;
  const lin = c => { const f = v => Math.pow(Math.max(0, v) / 255, 2.2); return [f(c[0]), f(c[1]), f(c[2])]; };
  W.lin = lin;

  // ===================== shared GLSL =====================
  const COMMON = `
  uniform vec3 uSun,uSunC,uAmbS,uAmbG,uFogC,uFogS,uSkyZ,uSkyM,uSkyH,uHeadP,uHeadD,uHeadC; uniform vec3 uLampP[6]; uniform vec3 uLampC[6];
  uniform float uFog,uMist,uMistY,uTime,uNight,uWet,uGlow,uClip,uRain,uFlash;
  vec3 toLin(vec3 c){return c*(c*(c*.305306011+.682171111)+.012522878);}
  float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
  vec3 skyCol(vec3 d){float e=max(d.y,0.);vec3 c=mix(uSkyH,uSkyM,smoothstep(0.,.24,e));return mix(c,uSkyZ,smoothstep(.16,.8,e));}
  vec3 localLight(vec3 wp,vec3 n){vec3 s=vec3(0.);
    vec3 l=wp-uHeadP;float d=length(l);l/=max(d,.01);float c=dot(l,uHeadD);
    s+=uHeadC*(smoothstep(.82,.985,c)*.95+smoothstep(.55,.9,c)*.14)*(.4+.6*max(dot(n,-l),0.))*46./(26.+d*d*.55)*smoothstep(120.,60.,d);
    for(int i=0;i<6;i++){vec3 q=uLampP[i]-wp;float e=dot(q,q);s+=uLampC[i]*(.3+.7*max(dot(n,q)/sqrt(e+.01),0.))*34./(20.+e*.62)*smoothstep(1600.,600.,e);}
    return s;}
  vec3 fogIt(vec3 c,vec3 wp){vec3 v=wp-cameraPosition;float d=length(v);v/=max(d,.01);
    float f=1.-exp(-pow(d*uFog,1.35));float hz=exp(-max(wp.y-uMistY,0.)*.075);f=max(f,uMist*hz*(1.-exp(-d*.006))*(.7+.3*vn(wp.xz*.02+uTime*.12)));
    float s=pow(max(dot(v,uSun),0.),5.);return mix(c,mix(uFogC,uFogS,s*.8),clamp(f,0.,1.));}
  `;
  const VSH = `#include <common>
  #include <shadowmap_pars_vertex>`;
  const FSH = `#include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>`;
  const WPOS = `vec4 worldPosition=modelMatrix*vec4(position,1.);vW=worldPosition.xyz;vN=normalize(mat3(modelMatrix)*normal);vec3 transformedNormal=normalMatrix*normal;gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
`;

  function mat(vs, fs, o) {
    o = o || {}; const u = o.lights ? THREE.UniformsUtils.merge([THREE.UniformsLib.lights]) : {}; Object.assign(u, U, o.u || {});
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, lights: !!o.lights, transparent: !!o.trans, depthWrite: o.dw !== false, depthTest: o.dt !== false, side: o.side || THREE.FrontSide, blending: o.blend || THREE.NormalBlending });
    m.toneMapped = false; return m;
  }

  W.mat = mat; W.glsl = { COMMON, VSH, FSH, WPOS };
  function arrTex(a) {
    const t = new THREE.DataTexture2DArray(a.data, a.size, a.size, a.layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  }
  function flatTex(a, rep) {
    const t = new THREE.DataTexture(a.data, a.w, a.h, THREE.RGBAFormat); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapS = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
  }

  // ===================== init =====================
  W.init = function (renderer, scn) {
    const gl = renderer.getContext(); halfFloat = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    if (!renderer.capabilities.isWebGL2) return false;
    rn = renderer; scene = scn; root = new THREE.Group(); scene.add(root); W.root = root; W.origin = { x: 0, z: 0 };
    const v3 = () => ({ value: new THREE.Vector3() }), f = v => ({ value: v || 0 });
    U = W.U = { uSun: v3(), uSunC: v3(), uAmbS: v3(), uAmbG: v3(), uFogC: v3(), uFogS: v3(), uSkyZ: v3(), uSkyM: v3(), uSkyH: v3(), uHeadP: v3(), uHeadD: v3(), uHeadC: v3(),
      uLampP: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, -999, 0)) }, uLampC: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
      uFog: f(0.001), uMist: f(), uMistY: f(), uTime: f(), uNight: f(), uWet: f(), uGlow: f(), uClip: f(-1e4), uRain: f(), uFlash: f(), uWind: f(1), uCity: f(), uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: f(), uTiles: { value: null }, uPlants: { value: null }, uAurora: f() };
    U.uTiles.value = arrTex(P.buildTiles()); const pl = P.buildPlants(); plantIdx = pl.idx; U.uPlants.value = arrTex(pl);
    const sun = W.sun = new THREE.DirectionalLight(0xffffff, 1), sc = sun.shadow.camera; sc.left = sc.bottom = -62; sc.right = sc.top = 62; sc.near = 10; sc.far = 420; sun.shadow.bias = -0.0009; sun.shadow.normalBias = 0.09; sun.shadow.radius = 1.6; rn.shadowMap.type = THREE.PCFShadowMap; scene.add(sun, sun.target);
    buildMaterials(); buildSky(); buildParticles(); buildPost();
    W.setQuality(R.quality); return true;
  };

  function buildMaterials() {
    mats.solid = mat(`${VSH}
      attribute vec3 aL,aC;varying vec3 vW,vN,vL,vC;varying vec2 vUv;void main(){vUv=uv;vL=aL;vC=aC;${WPOS}}`, `${COMMON}${FSH}
      precision highp sampler2DArray;uniform sampler2DArray uTiles;varying vec3 vW,vN,vL,vC;varying vec2 vUv;
      void main(){ if(vW.y<uClip)discard;
        vec4 t=texture(uTiles,vec3(vUv,floor(vL.x+.5)));vec3 tint=toLin(vC),al=toLin(t.rgb)*tint,n=normalize(vN),c;
        if(vL.y<-.5){float k=.55+.45*abs(n.y);c=al*vec3(1.05,.66,.34)*k*.8+al*localLight(vW,n)*.5;}
        else{float sh=getShadowMask(),nl=max(dot(n,uSun),0.);vec3 amb=mix(uAmbG,uAmbS,n.y*.5+.5);
          c=al*(amb+uSunC*nl*sh+localLight(vW,n));
          float on=1.;vec3 wc=vec3(1.);if(vL.z>0.){vec2 cell=floor(vUv);float h=h12(cell+floor(vC.rg*91.)+floor(abs(n.xz)*3.)*7.);on=step(h,vL.z);wc=mix(vec3(1.,.72,.42),vec3(.8,.92,1.1),step(.86,fract(h*17.)))*(0.55+.7*fract(h*7.));}
          float fl=1.;if(vL.y>1.65&&vL.z==0.)fl=.86+.14*step(.08,fract(sin(floor(uTime*11.)+floor(vW.x+vW.z)*.37)*43.7));
          c+=toLin(t.rgb)*vC*wc*t.a*vL.y*on*fl*uGlow*1.25;}
        gl_FragColor=vec4(fogIt(c,vW),1.);}`, { lights: true });

    mats.ground = mat(`${VSH}
      attribute vec4 aG;varying vec4 vG;varying vec3 vW,vN;varying vec2 vUv;void main(){vUv=uv;vG=aG;${WPOS}}`, `${COMMON}${FSH}
      precision highp sampler2DArray;uniform sampler2DArray uTiles;varying vec4 vG;varying vec3 vW,vN;varying vec2 vUv;
      void main(){ if(vW.y<uClip)discard;vec3 n=normalize(vN);float d=distance(vW,cameraPosition);
        float t=texture(uTiles,vec3(vUv,floor(vG.w+.5))).r,m=texture(uTiles,vec3(vUv*.11,${T.grassG}.)).r;
        vec3 al=toLin(vG.rgb)*mix(t*t*1.55,.9,smoothstep(30.,260.,d))*(.55+m*.68);
        float ro=smoothstep(.80,.66,n.y+(m-.72)*.35);vec3 rk=mix(texture(uTiles,vec3(vUv*.5,${T.rockG}.)).rgb,vec3(.72),smoothstep(40.,220.,d))*(.8+m*.3);al=mix(al,toLin(rk)*mix(vec3(.36,.35,.36),toLin(vG.rgb),.28)*1.2,ro);
        float sh=getShadowMask(),nl=max(dot(n,uSun),0.);vec3 amb=mix(uAmbG,uAmbS,n.y*.5+.5);vec3 c=al*(amb*(1.-.25*uWet)+uSunC*nl*sh+localLight(vW,n));
        gl_FragColor=vec4(fogIt(c,vW),1.);}`, { lights: true });

    mats.road = mat(`${VSH}
      attribute vec4 aR;attribute vec3 aC;varying vec4 vR;varying vec3 vW,vN,vC;void main(){vR=aR;vC=aC;${WPOS}}`, `${COMMON}${FSH}
      precision highp sampler2DArray;uniform sampler2DArray uTiles;uniform sampler2D uRefl;uniform mat4 uReflM;uniform float uReflOn;varying vec4 vR;varying vec3 vW,vN,vC;
      float band(float x,float c,float w){float f=fwidth(x)*.75+.004;return 1.-smoothstep(w-f,w+f,abs(x-c));}
      void main(){ float lat=vR.x,s=vR.y,a=abs(lat),snow=vR.w;vec3 n=normalize(vN);vec2 q=vec2(lat,s);
        float t=texture(uTiles,vec3(q*.42,${T.asphalt}.)).r,big=vn(q*vec2(.35,.06)),m=texture(uTiles,vec3(q*.05,${T.grassG}.)).r;
        vec3 al=vec3(.082,.085,.098)*(t*1.25+.12)*(.82+.36*big);
        float ln=fract((lat+1.8)/3.6);al*=1.-.2*(smoothstep(.12,0.,abs(ln-.27))+smoothstep(.12,0.,abs(ln-.73)));          // tyre tracks
        al*=1.-.18*step(.78,vn(floor(q*vec2(.28,.05))+.5));                                                               // resurfaced patches
        float shd=smoothstep(6.15,6.3,a);al=mix(al,vec3(.2,.198,.19)*(t*1.1+.1),shd*.8);
        float wear=.72+.28*smoothstep(.25,.6,t*big*1.6);
        float line=band(a,5.62,.095)+band(a,1.8,.075)*step(fract(s/20.),.42);al=mix(al,vec3(.74,.73,.68),clamp(line,0.,1.)*wear*(1.-snow*.55));
        float cat=band(a,1.8,.07)*step(abs(fract(s/20.)-.7),.006);al+=cat*vec3(.5,.35,.05);
        al=mix(al,vec3(.36,.37,.38)*t,band(a,7.05,.16)*.8);
        float ed=smoothstep(7.25,7.55,a+(m-.7)*.7);al=mix(al,toLin(vC)*t*t*1.3,ed);
        float pet=fract(vR.z*.5)*2.*step(.05,fract(vR.z*.5));float pc=step(.985-.13*smoothstep(4.6,7.3,a)-.02*smoothstep(.2,.5,abs(ln-.5)),h12(floor(q*vec2(13.,12.))))*pet;al=mix(al,vec3(.86,.42,.52),pc*.8);
        float sn=snow*smoothstep(.34,.62,vn(q*vec2(.5,.12))*.55+smoothstep(3.4,7.2,a)*.8+.12*t-.12*(1.-abs(ln-.5)*2.));al=mix(al,vec3(.78,.84,.95),clamp(sn,0.,1.));
        vec3 c;float ind=step(1.5,vR.z);
        float wet=uWet*(1.-ind)*(1.-ed)*(1.-clamp(sn,0.,1.));al*=1.-.42*wet;
        if(ind>.5)c=al*(vec3(1.6,.98,.48)*(.75+.35*sin(s*.6283))+localLight(vW,n)*.8);
        else{float sh=getShadowMask();c=al*(uAmbS+uSunC*max(dot(n,uSun),0.)*sh+localLight(vW,n));}
        if(wet>.01){vec3 V=normalize(vW-cameraPosition);float fr=pow(1.-max(-V.y,0.),4.),pu=smoothstep(.5,.62,vn(q*vec2(.42,.17)+4.)+.1*smoothstep(.0,.2,abs(ln-.5)));
          float rip=0.;vec2 cc=q*1.7;vec2 ci=floor(cc);float hh=h12(ci),tt=fract(uTime*1.4+hh);float dd=length(fract(cc)-.5);rip=uRain*smoothstep(.06,0.,abs(dd-tt*.45))*(1.-tt);
          vec3 r;if(uReflOn>.5&&uReflOn<1.5){vec4 rp=uReflM*vec4(vW,1.);vec2 ruv=rp.xy/rp.w;float j=(t-.7)*.02*(1.-pu*.8)+rip*.02;r=vec3(0.);float bl=mix(.034,.004,pu);for(int i=0;i<7;i++){float k=float(i)-1.5;r+=min(texture2D(uRefl,ruv+vec2(j+(h12(vW.xz*9.+k)-.5)*.004,k*bl*(.6+.8*h12(floor(vW.xz*30.)+k)))).rgb,vec3(5.));}r/=7.;}
          else r=skyCol(reflect(V,n))*.8;
          c=mix(c,r,wet*clamp(mix(.16+.55*fr,.42+.55*fr,pu),0.,1.))+rip*.12*(uSkyH+.05)*wet;}
        gl_FragColor=vec4(fogIt(c,vW),1.);}`, { lights: true });

    mats.water = mat(`varying vec3 vW;varying float vD;attribute float aD;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vD=aD;gl_Position=projectionMatrix*viewMatrix*w;}`, `${COMMON}
      uniform sampler2D uRefl;uniform mat4 uReflM;uniform float uReflOn;uniform vec2 uOrg;varying vec3 vW;varying float vD;
      void main(){ vec2 p=vW.xz+uOrg;float d=distance(vW,cameraPosition),t=uTime;vec3 V=normalize(vW-cameraPosition);float calm=vD>90.?.25:1.;
        float w1=vn(p*.09+vec2(t*.22,t*.15)),w2=vn(p*vec2(.34,.2)-vec2(t*.4,t*.12)),w3=vn(p*vec2(1.3,.7)+vec2(t*.7,-t*.5));
        float far=smoothstep(500.,40.,d);vec3 n=normalize(vec3((w1-.5)*.34+(w2-.5)*.3*far+(w3-.5)*.16*far,1.,(w2-.5)*.34*far+(w1-.5)*.2)*vec3(calm,1.,calm));
        float fr=.03+.97*pow(1.-max(dot(-V,n),0.),4.5);vec3 r=skyCol(reflect(V,n));
        if(uReflOn>1.5){vec4 rp=uReflM*vec4(vW,1.);vec2 ruv=rp.xy/rp.w+n.xz*vec2(.05,.11)*far;r=texture2D(uRefl,clamp(ruv,.002,.998)).rgb;}
        vec3 deep=mix(vec3(.006,.035,.075),vec3(.012,.16,.2),exp(-min(vD,60.)*.1))*(dot(uAmbS,vec3(.5))+dot(uSunC,vec3(.3))*max(uSun.y,.1)+.03)*2.1;
        vec3 c=mix(deep,r,clamp(fr*1.05+.05,0.,1.));
        vec3 H=reflect(V,n);float sp=pow(max(dot(H,uSun),0.),90.);float cell=h12(floor(p*mix(.9,3.,far))+floor(t*5.));c+=uSunC*(sp*1.6+step(.86,cell)*pow(max(dot(H,uSun),0.),14.)*1.5);
        float crest=step(.735,w1*.42+w2*.36+w3*.24)*calm;c=mix(c,uAmbS*.9+uSunC*.4+.02,crest*.5*far);
        float sh=vD+sin(t*.8+p.y*.12)*.5+w2*1.5;float fo=smoothstep(2.4,.5,sh)*step(.38,w3+.2*sin(sh*7.-t*2.));if(vD<60.)c=mix(c,(uAmbS+uSunC*.6)*.9,fo*.85*calm);
        c+=localLight(vW,vec3(0.,1.,0.))*.04;gl_FragColor=vec4(fogIt(c,vW),1.);}`, { u: { uOrg: { value: new THREE.Vector2() } } });

    const BB = `attribute vec3 iP;attribute vec4 iS,iT;uniform float uTime,uWind;varying vec2 vUv;varying vec3 vT,vW;varying float vL;
      void place(vec3 eye,out vec3 wp){vec3 b=(modelMatrix*vec4(iP,1.)).xyz;vec2 d=normalize(eye.xz-b.xz+vec2(.0001));vec3 r=vec3(d.y,0.,-d.x);float f=iT.w<0.?-1.:1.,ph=abs(iT.w)*6.28;
        float y=position.y,g=sin(uTime*.9+b.x*.045+b.z*.03)*.5+.5;float sw=iS.w*uWind*y*y*(sin(uTime*1.7+ph+b.x*.2)*.5+g*.7)*.42*min(iS.y*.14,1.3);
        wp=b+r*(position.x*iS.x*f+sw)+vec3(0.,y*iS.y-.04*iS.y,0.);vUv=vec2(position.x+.5,y);vL=iS.z;vT=iT.rgb;}`;
    mats.plant = mat(`${BB}void main(){vec3 w;place(cameraPosition,w);vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, `${COMMON}
      precision highp sampler2DArray;uniform sampler2DArray uPlants;varying vec2 vUv;varying vec3 vT,vW;varying float vL;
      void main(){ if(vW.y<uClip)discard;vec4 t=texture(uPlants,vec3(vUv,floor(vL+.5)));vec2 dx=dFdx(vUv)*256.,dy=dFdy(vUv)*256.;float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));if(t.a*(1.+lod*.32)<.5)discard;
        vec3 al=toLin(t.rgb)*vT,V=normalize(vW-cameraPosition);float lum=dot(t.rgb,vec3(.3,.6,.1));
        float back=max(dot(V,uSun),0.);float side=.5+.5*dot(normalize(-V.xz),uSun.xz/max(length(uSun.xz),.01));
        vec3 c=al*(mix(uAmbG*.8+uAmbS*.25,uAmbS*1.05,smoothstep(0.,.8,vUv.y))+uSunC*(.3+.5*side*smoothstep(.1,.9,lum+.25)+.12)*smoothstep(-.1,.5,vUv.y+.25)+localLight(vW,vec3(0.,.4,0.)-V*.6)*.9);
        c+=al*uSunC*pow(back,4.)*(.4+lum*.4)*.7;c+=al*al*uSunC*pow(back,2.)*.2;
        gl_FragColor=vec4(fogIt(c,vW),1.);}`, { side: THREE.DoubleSide });
    mats.plantDepth = mat(`${BB}uniform vec3 uSun;varying float vZ;void main(){vec3 w;place(modelMatrix[3].xyz+iP+uSun*1000.,w);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, `#include <packing>
      precision highp sampler2DArray;uniform sampler2DArray uPlants;varying vec2 vUv;varying float vL;void main(){if(textureLod(uPlants,vec3(vUv,floor(vL+.5)),2.6).a<.42)discard;gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}`, { side: THREE.DoubleSide });

    mats.glow = mat(`attribute vec4 iG;attribute vec4 iC;varying vec2 vQ;varying vec3 vC;varying float vF;uniform float uTime,uFog;void main(){vQ=position.xy;vec4 w=modelMatrix*vec4(iG.xyz,1.);float s=iG.w;vF=iC.w;vC=iC.rgb;if(iC.w>1.5)vC*=step(.5,fract(uTime*.5+iG.x*.13));
      vec4 m;if(iC.w>.5&&iC.w<1.5){w.xz+=position.xy*s;m=viewMatrix*w;m.z+=.02;}else{m=viewMatrix*w;m.xy+=position.xy*s;m.z+=.4;}vC*=exp(-length(m.xyz)*uFog*.8);gl_Position=projectionMatrix*m;}`,
      `varying vec2 vQ;varying vec3 vC;varying float vF;uniform float uGlow,uWet;void main(){float d=length(vQ)*2.;float a=max(0.,1.-d);a=vF>.5&&vF<1.5?a*a*.32:a*a*a*(.34+.2*uWet);gl_FragColor=vec4(vC*a*max(0.,uGlow-.1),1.);}`, { trans: true, dw: false, blend: THREE.AdditiveBlending, side: THREE.DoubleSide });
    mats.sign = new THREE.MeshBasicMaterial({ color: 0xffffff }); // cloned per sign with its own picture
  }

  // ===================== sky, clouds, mountains =====================
  const sky = {};
  function buildSky() {
    const bg = (geo, m, ord) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = ord; scene.add(o); return o; };
    const VS = `varying vec3 vD;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vD=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;}`;
    sky.dome = bg(new THREE.SphereGeometry(5200, 32, 20), mat(VS, `${COMMON}uniform float uAurora,uOver,uMoon;varying vec3 vD;
      void main(){ vec3 d=normalize(vD);vec3 c=skyCol(d);float s=max(dot(d,uSun),0.);
        c+=uSunC*(pow(s,6.)*.05+pow(s,40.)*.13+pow(s,300.)*.35)*(1.-uOver*.8);
        if(uMoon<.5){float disc=smoothstep(.99935,.99955,s);c=mix(c,uSunC*3.2+.6,disc*(1.-uOver*.9));}
        else{float disc=smoothstep(.99945,.9996,s);vec3 mv=d-uSun;float cr=vn(mv.xy*160.+3.);c=mix(c,vec3(1.35,1.3,1.12)*(.72+.35*step(.45,cr)),disc*(1.-uOver));}
        if(uNight>.05){vec2 q=vec2(atan(d.x,-d.z)*180.,d.y*190.);vec2 i=floor(q);float h=h12(i);float tw=.55+.45*sin(uTime*(1.+h*3.)+h*40.);vec2 f=fract(q)-.5;
          float st=step(.985,h)*step(max(abs(f.x),abs(f.y)),h>.997?.34:.2)*tw;float mw=smoothstep(.35,0.,abs(d.x*.5+d.y*.55-d.z*.12-.42))*vn(q*.06)*vn(q*.2+9.);st+=step(.965-.05*mw,h12(i+77.))*mw*step(max(abs(f.x),abs(f.y)),.2);
          c+=(vec3(.8,.87,1.)*st*1.1+vec3(.05,.045,.1)*mw)*uNight*(1.-uOver)*smoothstep(.02,.25,d.y);}
        if(uAurora>.01){float x=atan(d.x,-d.z)*2.6;float b=vn(vec2(x*1.6+uTime*.05,uTime*.07));float yy=(d.y-.2-b*.2);float cu=smoothstep(0.,.03,yy)*exp(-yy*6.)*(.45+.55*vn(vec2(x*16.+uTime*.3,uTime*.2)));c+=mix(vec3(.06,.9,.42),vec3(.5,.2,.85),clamp(yy*3.2,0.,1.))*cu*uAurora*.55;}
        gl_FragColor=vec4(c,1.);}`, { side: THREE.BackSide, dw: false, dt: false, u: { uOver: { value: 0 }, uMoon: { value: 0 } } }), -20);

    // painted clouds: two rings that drift at different speeds
    const cloudT = flatTex(P.buildClouds()); sky.cloudU = { uMap: { value: cloudT }, uAmt: { value: 0.6 }, uOver: { value: 0 } };
    const cm = mat(VS.replace('void main(){', 'attribute float aF;varying float vF;void main(){vF=aF;'), `${COMMON}uniform sampler2D uMap;uniform float uAmt,uOver;varying vec3 vD;varying vec2 vUv;varying float vF;
      void main(){vec4 t=texture2D(uMap,vUv);if(t.a<.5||vF>uAmt)discard;vec3 d=normalize(vD);float s=max(dot(d,uSun),0.);
        vec3 lo=mix(uSkyM,uSkyZ,.35)*.72+uAmbS*.16,hi=uSunC*.42+uAmbS*.62+uSkyH*.22;lo=mix(lo,vec3(dot(lo,vec3(.33))),uOver*.6);
        vec3 c=mix(lo,hi,t.r);c+=uSunC*pow(s,7.)*(.22+.5*t.r)*(1.-uOver);c=mix(c,skyCol(d),smoothstep(.22,.0,d.y)*.55);gl_FragColor=vec4(c,1.);}`, { side: THREE.DoubleSide, dw: false, dt: false, u: sky.cloudU });
    const ring = (n, rad, y0, y1, w, seed, kinds) => { const r = P.rng(seed), p = [], u = [], f = []; for (let i = 0; i < n; i++) { const a = (i + r() * 0.8) / n * 6.283, k = kinds[(r() * kinds.length) | 0], ww = w * (0.6 + r() * 0.9), h = ww * 0.5, y = P.lerp(y0, y1, r()), c = [Math.sin(a) * rad, y, -Math.cos(a) * rad], t = [Math.cos(a) * ww / 2, 0, Math.sin(a) * ww / 2], fl = r() < 0.5, u0 = (k % 2) * 0.5 + 0.002, u1 = u0 + 0.496, v1 = 1 - (k >> 1) * 0.25 - 0.002, v0 = v1 - 0.246, U0 = fl ? u1 : u0, U1 = fl ? u0 : u1, q = r();
      const A = [c[0] - t[0], y, c[2] - t[2]], B = [c[0] + t[0], y, c[2] + t[2]], C = [B[0], y + h, B[2]], D = [A[0], y + h, A[2]]; for (const [v, uu, vv] of [[A, U0, v0], [B, U1, v0], [C, U1, v1], [A, U0, v0], [C, U1, v1], [D, U0, v1]]) { p.push(...v); u.push(uu, vv); f.push(q); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('aF', new THREE.Float32BufferAttribute(f, 1)); return g; };
    sky.c0 = bg(ring(26, 4600, 60, 420, 1700, 5, [0, 1, 2, 3, 4]), cm, -19); sky.c1 = bg(ring(22, 4200, 700, 2300, 2300, 11, [5, 6, 7, 5]), cm, -18.5); sky.c2 = bg(ring(9, 3900, 120, 900, 2100, 23, [0, 2, 4]), cm, -18);

    // mountain ranges on tall cylinders around the camera
    const RF = `${COMMON}uniform sampler2D uMap;uniform vec3 uCol,uSnowC;uniform float uK,uRep,uTop;varying vec3 vD;varying vec2 vUv;
      void main(){vec2 u=vec2(vUv.x*uRep,vUv.y/uTop);if(u.y>.995)discard;vec4 t=texture2D(uMap,u);if(t.a<.5)discard;vec3 d=normalize(vD);
        vec3 al=mix(uCol,uSnowC,t.g);vec3 c=al*(uAmbS*(.5+.5*t.r)+uSunC*pow(t.r,1.6)*.95);float s=max(dot(d,uSun),0.);
        float k=clamp(uK+(1.-smoothstep(.0,.62,vUv.y/uTop))*.34,0.,1.);c=mix(c,mix(skyCol(vec3(d.x,.05,d.z)),uFogS,pow(s,5.)*.5),k);
        c+=mix(vec3(1.,.66,.34),vec3(.7,.85,1.),step(.8,t.b))*t.b*uGlow*.9*(1.-k*.7);gl_FragColor=vec4(c,1.);}`;
    const cylV = VS;
    const range = (tex, rad, h, rep, k, ord) => { const u = { uMap: { value: tex }, uCol: { value: new THREE.Vector3() }, uSnowC: { value: new THREE.Vector3(0.8, 0.86, 0.96) }, uK: { value: k }, uRep: { value: rep }, uTop: { value: 1 } }; const o = bg(new THREE.CylinderGeometry(rad, rad, h, 72, 1, true), mat(cylV, RF, { side: THREE.BackSide, dw: false, dt: false, u }), ord); o.userData = { rad, h, u }; return o; };
    sky.r2 = range(flatTex(P.buildRange(1024, 200, { base: 0.12, amp: 0.86, freq: 5, oct: 6, sharp: true, snow: 0.72, seed: 12 }), true), 4400, 900, 3, 0.5, -17);
    sky.r1 = range(flatTex(P.buildRange(1024, 160, { base: 0.18, amp: 0.8, freq: 6, oct: 6, sharp: false, trees: true, seed: 31 }), true), 3300, 520, 3, 0.36, -15);
    sky.r0 = range(flatTex(P.buildRange(1024, 128, { base: 0.16, amp: 0.78, freq: 7, oct: 6, sharp: false, trees: true, seed: 57 }), true), 2400, 300, 4, 0.16, -14);
    sky.r3 = range(flatTex(P.buildCity(1024, 150, 9), true), 2300, 430, 3, 0.2, -13);
    // Mount Fuji
    sky.fu = { uMap: { value: flatTex(P.buildFuji()) }, uCol: { value: new THREE.Vector3(0.1, 0.14, 0.26) }, uSnowC: { value: new THREE.Vector3(0.86, 0.9, 1) }, uK: { value: 0.3 }, uRep: { value: 1 }, uTop: { value: 1 } };
    const fg = new THREE.PlaneGeometry(1, 0.375); fg.translate(0, 0.1875, 0); sky.fuji = bg(fg, mat(VS, RF, { side: THREE.DoubleSide, dw: false, dt: false, u: sky.fu }), -16);
    // endless sea and ground under everything
    const sg = new THREE.PlaneGeometry(12000, 12000, 24, 24); sg.rotateX(-Math.PI / 2); sg.setAttribute('aD', new THREE.Float32BufferAttribute(new Float32Array(sg.attributes.position.count).fill(80), 1)); sky.sea = bg(sg, mats.water, -12); sky.sea.layers.set(2);
  }

  // ===================== weather particles =====================
  const part = {};
  function buildParticles() {
    const mk = (n, type) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
      const u = { uAmt: { value: 0 }, uVel: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uOrgP: { value: new THREE.Vector2() } };
      const box = type === 'rain' ? '46.,24.,46.' : type === 'snow' ? '52.,28.,52.' : '60.,24.,60.';
      const move = { rain: 'vec3(2.5,-24.-8.*iR.w,1.)', snow: 'vec3(1.6+sin(iR.w*40.)*1.,-1.9-1.6*iR.w,.8)', petal: 'vec3(2.6+iR.w,-.95-.7*iR.w,1.5*sin(iR.w*30.))', leaf: 'vec3(1.8,-1.2-.6*iR.w,1.*sin(iR.w*30.))' }[type];
      const body = type === 'rain'
        ? 'vec3 v=normalize(vec3(2.5,-26.,1.)-uVel*.85);vec3 e=normalize(cameraPosition-c);vec3 sd=normalize(cross(v,e));vec3 w=c+v*position.y*(.55+.5*iR.w)+sd*position.x*.022*(1.+length(cameraPosition-c)*.06);'
        : type === 'snow' ? 'vec3 e=(viewMatrix*vec4(c,1.)).xyz;float sz=.05+.07*iR.w*iR.w;vec3 w=c;vec2 o=position.xy*sz;'
          : 'float an=uTime*(1.5+3.*iR.w)+iR.x*40.;vec3 a1=vec3(cos(an),sin(an*.7)*.6,sin(an)),a2=normalize(vec3(-sin(an)*.4,1.,cos(an*1.3)));vec3 w=c+(a1*position.x+a2*position.y*.75)*(.1+.07*iR.w);';
      const m = mat(`attribute vec4 iR;uniform float uTime,uAmt;uniform vec3 uVel,uCam;uniform vec2 uOrgP;varying float vR;varying vec3 vW;varying vec2 vQ;void main(){vR=iR.w;vQ=position.xy;vec3 B=vec3(${box});vec3 p=iR.xyz*B+${move}*uTime;p+=vec3(sin(uTime*.7+iR.w*20.),0.,cos(uTime*.6+iR.x*20.))*${type === 'rain' ? '0.' : '.8'};vec3 cw=vec3(uCam.x,uCam.y,uCam.z);vec3 c=mod(p-cw,B)-B*.5+cameraPosition;${body}vW=w;vec4 mv=viewMatrix*vec4(w,1.);${type === 'snow' ? 'mv.xy+=o;' : ''}gl_Position=iR.y*.999>uAmt?vec4(2.,2.,2.,1.):projectionMatrix*mv;}`,
        `${COMMON}varying float vR;varying vec3 vW;varying vec2 vQ;void main(){vec3 L=uAmbS+uSunC*.45+localLight(vW,vec3(0.,1.,0.))*.6;float d=distance(vW,cameraPosition);if(d<.6)discard;${type === 'rain' ? 'gl_FragColor=vec4((L*.8+.05)*vec3(.75,.88,1.),.3*(1.-abs(vQ.x)*1.6)*smoothstep(.6,3.,d));' : type === 'snow' ? 'if(length(vQ)>.5)discard;gl_FragColor=vec4(L*.95+.02,.95);' : `if(length(vQ*vec2(1.,1.25))>.5)discard;vec3 V=normalize(vW-cameraPosition);gl_FragColor=vec4(${type === 'petal' ? 'mix(vec3(.95,.42,.56),vec3(1.,.74,.82),vR)' : 'mix(vec3(.7,.12,.04),vec3(.95,.5,.08),vR)'}*(L*.95+uSunC*pow(max(dot(V,uSun),0.),5.)*.6),1.);`}}`, { trans: true, dw: false, side: THREE.DoubleSide, u });
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 20; o.visible = false; o.userData = { u, n }; scene.add(o); return o;
    };
    part.rain = mk(5200, 'rain'); part.snow = mk(4200, 'snow'); part.petals = mk(2600, 'petal'); part.leaves = mk(900, 'leaf');
  }

  // ===================== post processing =====================
  const post = {};
  function buildPost() {
    post.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); post.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); post.q.frustumCulled = false; post.sc = new THREE.Scene(); post.sc.add(post.q);
    const V = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    const pm = (fs, u) => { const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: V, fragmentShader: 'varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false }); m.toneMapped = false; return m; };
    post.bright = pm('uniform sampler2D tA;uniform float uTh;void main(){vec3 c=min(texture2D(tA,vUv).rgb,vec3(14.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(uTh,uTh*2.6,l),1.);}', { tA: { value: null }, uTh: { value: 1 } });
    post.blur = pm('uniform sampler2D tA;uniform vec2 uD;void main(){vec3 c=texture2D(tA,vUv).rgb*.227;c+=(texture2D(tA,vUv+uD*1.385).rgb+texture2D(tA,vUv-uD*1.385).rgb)*.316;c+=(texture2D(tA,vUv+uD*3.23).rgb+texture2D(tA,vUv-uD*3.23).rgb)*.0703;gl_FragColor=vec4(c,1.);}', { tA: { value: null }, uD: { value: new THREE.Vector2() } });
    post.rays = pm('uniform sampler2D tA;uniform vec2 uC;void main(){vec2 d=(uC-vUv)*.028;vec2 p=vUv;vec3 c=vec3(0.);float w=1.;for(int i=0;i<26;i++){c+=texture2D(tA,p).rgb*w;w*=.935;p+=d;}gl_FragColor=vec4(c/13.,1.);}', { tA: { value: null }, uC: { value: new THREE.Vector2() } });
    post.fin = pm(`uniform sampler2D tA,tB,tC,tR;uniform float uB,uRay,uExp,uSat,uVig,uFade,uDrop,uT,uFlashP,uGr;uniform vec3 uHi,uSh;uniform vec2 uRes;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float bay(vec2 p){ivec2 i=ivec2(mod(p,4.));int k=i.x+i.y*4;float v=0.;if(k==1)v=8.;else if(k==2)v=2.;else if(k==3)v=10.;else if(k==4)v=12.;else if(k==5)v=4.;else if(k==6)v=14.;else if(k==7)v=6.;else if(k==8)v=3.;else if(k==9)v=11.;else if(k==10)v=1.;else if(k==11)v=9.;else if(k==12)v=15.;else if(k==13)v=7.;else if(k==14)v=13.;else if(k==15)v=5.;return (v+.5)/16.-.5;}
      void main(){vec2 u=vUv;float dr=0.;
        if(uDrop>.01){for(int k=0;k<2;k++){float s=k==0?13.:24.;vec2 g=u*vec2(s*uRes.x/uRes.y,s*.62);float col=h(vec2(floor(g.x),float(k)));g.y+=uT*(.12+col*.4)*(k==0?1.:.3);vec2 id=floor(g),f=fract(g)-.5;float r=h(id+float(k)*31.);if(r>1.-uDrop*.55){vec2 o=(vec2(h(id+3.),h(id+7.))-.5)*.5;float d=length((f-o)*vec2(1.,k==0?.72:1.));float m=smoothstep(.2,.12,d);u-=(f-o)*m*.12;dr+=m*.3*smoothstep(.02,.2,(f-o).y+.1);float tr=smoothstep(.05,.0,abs(f.x-o.x))*step(o.y,f.y)*.12*(k==0?1.:0.);dr+=tr*.4;}}float wm=smoothstep(.41,.46,vUv.y)*smoothstep(.93,.86,vUv.y);u=mix(vUv,u,wm);dr*=wm;}
        vec3 c=texture2D(tA,u).rgb+(texture2D(tB,u).rgb*.55+texture2D(tC,u).rgb*.75)*uB+texture2D(tR,u).rgb*uRay;c+=dr*.12*texture2D(tC,vec2(.5,.7)).rgb;
        c*=uExp;c=(c*(2.35*c+.06))/(c*(2.2*c+.62)+.13);c=clamp(c,0.,1.);c=pow(c,vec3(1./2.2));
        float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,uSat);c*=mix(vec3(1.),uHi*1.06,smoothstep(.35,1.,l)*uGr);c=mix(c,c*c*(3.-2.*c),.38);c+=(uSh-.33)*.07*(1.-smoothstep(0.,.55,l))*uGr;
        vec2 q=vUv-.5;c*=1.-uVig*smoothstep(.25,.95,dot(q,q)*2.3);
        c=floor(clamp(c,0.,1.)*40.+.5+bay(gl_FragCoord.xy)*.9)/40.;c=mix(c,vec3(1.),uFlashP);gl_FragColor=vec4(c*uFade,1.);}`,
    { tA: { value: null }, tB: { value: null }, tC: { value: null }, tR: { value: null }, uB: { value: 0.6 }, uRay: { value: 0 }, uExp: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0.17 }, uFade: { value: 1 }, uDrop: { value: 0 }, uT: { value: 0 }, uFlashP: { value: 0 }, uGr: { value: 1 }, uHi: { value: new THREE.Vector3(1, 1, 1) }, uSh: { value: new THREE.Vector3(0.3, 0.3, 0.4) }, uRes: { value: new THREE.Vector2(1, 1) } });
    W.fin = post.fin.uniforms; post.vcam = new THREE.PerspectiveCamera();
  }
  let halfFloat = true; // some phones cannot draw into bright-range buffers; those get ordinary ones
  const rt = (w, h, aa, depth) => { const o = { type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!depth, stencilBuffer: !!depth, generateMipmaps: false }; const t = aa ? new THREE.WebGLMultisampleRenderTarget(w, h, o) : new THREE.WebGLRenderTarget(w, h, o); if (aa) t.samples = aa; return t; };
  W.resize = function (w, h, px) { // CSS size in, integer pixel scale out
    if (!rn) return; const target = px || Q.px, dpr = Math.min(2, window.devicePixelRatio || 1), n = Math.max(1, Math.round(h * dpr / target));
    const iw = Math.max(64, Math.ceil(w * dpr / n)), ih = Math.max(64, Math.ceil(h * dpr / n)); W.w = iw; W.h = ih; W.scale = n;
    rn.setPixelRatio(1); rn.setSize(iw, ih, false);
    for (const k of ['main', 'a', 'b', 'c', 'd', 'ref']) if (post[k]) { post[k].dispose(); post[k] = null; }
    post.main = rt(iw, ih, Q.aa, true); if (Q.bloom) { post.a = rt(iw >> 1, ih >> 1); post.b = rt(iw >> 1, ih >> 1); post.c = rt(iw >> 3, ih >> 3); post.d = rt(iw >> 3, ih >> 3); } if (Q.rays) { if (post.e) post.e.dispose(); post.e = rt(iw >> 2, ih >> 2); }
    if (Q.refl) post.ref = rt(iw * Q.refl | 0, ih * Q.refl | 0, 0, true); W.fin.uRes.value.set(iw, ih);
    if (!post.black) { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; post.black = t; }
  };
  W.setQuality = function (q) { Q = PRESET[P.clamp(q, 0, 3)]; W.q = Q; if (W.sun) { const on = Q.shadow > 0; rn.shadowMap.enabled = on; W.sun.castShadow = on; if (on) { W.sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (W.sun.shadow.map) { W.sun.shadow.map.dispose(); W.sun.shadow.map = null; } } scene.traverse(o => { if (o.material && o.material.lights !== false && o.material.needsUpdate !== undefined) o.material.needsUpdate = true; }); } if (track) { const t = track; W.setTrack(null); W.setTrack(t); } };
  function pass(m, target) { post.q.material = m; rn.setRenderTarget(target); rn.render(post.sc, post.cam); }

  // ===================== mesh makers =====================
  const fa = (g, n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), s));
  const K = W.make = {};
  K.solid = function (b) { if (!b.p.length) return null; const g = new THREE.BufferGeometry(); fa(g, 'position', b.p, 3); fa(g, 'normal', b.n, 3); fa(g, 'uv', b.u, 2); fa(g, 'aL', b.l, 3); fa(g, 'aC', b.c, 3); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mats.solid); m.castShadow = m.receiveShadow = true; return m; };
  K.quadGeo = function () { if (!quadG) { quadG = new THREE.BufferGeometry(); quadG.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); quadG.setIndex([0, 1, 2, 0, 2, 3]); } return quadG; };
  K.plants = function (list, sphere) { // list: flat [x,y,z, w,h,layer,sway, r,g,b,phase]
    const n = list.length / 11; if (!n) return null; const g = new THREE.InstancedBufferGeometry(), q = K.quadGeo(); g.setAttribute('position', q.attributes.position); g.setIndex(q.index);
    const a = new Float32Array(n * 3), b = new Float32Array(n * 4), c = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const o = i * 11; for (let k = 0; k < 3; k++) a[i * 3 + k] = list[o + k]; for (let k = 0; k < 4; k++) { b[i * 4 + k] = list[o + 3 + k]; c[i * 4 + k] = list[o + 7 + k]; } }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 3)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('iT', new THREE.InstancedBufferAttribute(c, 4)); g.instanceCount = n; g.boundingSphere = sphere;
    const m = new THREE.Mesh(g, mats.plant); m.customDepthMaterial = mats.plantDepth; m.castShadow = true; return m;
  };
  K.glows = function (l, sphere) { const n = l.length / 8; if (!n) return null; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { a[i * 4 + k] = l[i * 8 + k]; b[i * 4 + k] = l[i * 8 + 4 + k]; } g.setAttribute('iG', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n; g.boundingSphere = sphere; const m = new THREE.Mesh(g, mats.glow); m.renderOrder = 10; return m; };
  const idxMesh = (pos, idx, m, extra, layer) => { const g = new THREE.BufferGeometry(); fa(g, 'position', pos, 3); for (const k in extra) fa(g, k, extra[k][0], extra[k][1]); g.setIndex(idx); if (!extra.normal && m !== mats.water) g.computeVertexNormals(); g.computeBoundingSphere(); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.layers.set(layer); return o; };

  // ===================== scenery =====================
  const TINT0 = [1, 1, 1], TINTG = [0.66, 0.82, 0.66], TINTD = [0.6, 0.56, 0.52];
  class Ctx { // one chunk while it is being composed
    constructor(tr, ox, oy, oz) { this.tr = tr; this.o = [ox, oy, oz]; this.B = new JLD.Build(); this.pl = []; this.signs = []; }
    // point on the ground: segment i, metres along, lateral offset; relative to the chunk origin
    g(i, along, lat) { const S = this.tr.segs, s = S[i], n = S[Math.min(S.length - 1, i + 1)], t = along / SEG, h = s.h, y = P.lerp(R.ground(s, lat), R.ground(n, lat), t); return [P.lerp(s.x, n.x, t) + Math.cos(h) * lat - this.o[0], y - this.o[1], P.lerp(s.z, n.z, t) + Math.sin(h) * lat - this.o[2]]; }
    r(i, along, lat, up) { const S = this.tr.segs, s = S[i], n = S[Math.min(S.length - 1, i + 1)], t = along / SEG; return [P.lerp(s.x, n.x, t) + Math.cos(s.h) * lat - this.o[0], P.lerp(s.y1, n.y1, t) + (up || 0) - this.o[1], P.lerp(s.z, n.z, t) + Math.sin(s.h) * lat - this.o[2]]; }
    plant(kind, p, k, tint, v) { const d = P.PLANTS[kind], ix = plantIdx[kind], q = this.rnd(); k = k || 1; tint = tint || (kind === 'grass' ? TINTG : kind === 'deer' ? TINTD : TINT0); const t = 0.86 + this.rnd() * 0.26; this.pl.push(p[0], p[1], p[2], d.w * k, d.h * k, ix[0] + (v === undefined ? (this.rnd() * ix[1]) | 0 : v % ix[1]), d.sway, tint[0] * t, tint[1] * t, tint[2] * t, (q < 0.5 ? -1 : 1) * (0.01 + this.rnd())); }
    // scatter n plants per segment on a side
    scatter(i, side, kind, n, a, b, k0, k1, pow) { n *= W.q.dens; let c = n | 0; if (this.rnd() < n - c) c++; for (; c > 0; c--) { const lat = side * P.lerp(a, b, Math.pow(this.rnd(), pow || 1)); this.plant(kind, this.g(i, this.rnd() * SEG, lat), P.lerp(k0 || 0.85, k1 || 1.15, this.rnd())); } }
    // place a building facing the road
    build(i, along, lat, fn, turn, up) { const p = this.g(i, along, lat), h = this.tr.segs[i].h; this.B.at(p[0], p[1] + (up || 0), p[2], (lat > 0 ? Math.atan2(-Math.cos(h), -Math.sin(h)) : Math.atan2(Math.cos(h), Math.sin(h))) + (turn || 0)); fn(this.B, this.rnd); }
    // object aligned with the road (local -z = forward, +x = right)
    along(i, along, lat, fn, up) { const p = this.r(i, along, lat, up), h = this.tr.segs[i].h; this.B.at(p[0], p[1], p[2], -h); fn(this.B, this.rnd); }
    // continuous strip between this node and the next one: a wall at `lat`, from y0 to y1
    strip(i, lat, y0, y1, th, t, col, em, uv) { const B = this.B.at(0, 0, 0, 0), L = lat < 0 ? -1 : 1, a = lat - L * th / 2, b = lat + L * th / 2, f = (l, y, k) => this.r(i + k, 0, l, y), u = uv || 2; if (L > 0) { B.quad(f(a, y0, 0), f(a, y0, 1), f(a, y1, 1), f(a, y1, 0), u, 1, t, col, em); B.quad(f(b, y0, 1), f(b, y0, 0), f(b, y1, 0), f(b, y1, 1), u, 1, t, col, em); B.quad(f(a, y1, 0), f(a, y1, 1), f(b, y1, 1), f(b, y1, 0), u, 1, 0, col); } else { B.quad(f(a, y0, 1), f(a, y0, 0), f(a, y1, 0), f(a, y1, 1), u, 1, t, col, em); B.quad(f(b, y0, 0), f(b, y0, 1), f(b, y1, 1), f(b, y1, 0), u, 1, t, col, em); B.quad(f(b, y1, 0), f(b, y1, 1), f(a, y1, 1), f(a, y1, 0), u, 1, 0, col); } }
  }
  W.Ctx = Ctx;

  function wires(c, i, lat, step) { // three sagging lines from this pole to the next
    const S = c.tr.segs, a = S[i], b = S[Math.min(S.length - 1, i + step)]; void a; void b; const B = c.B.at(0, 0, 0, 0);
    for (const [dx, y] of [[-1.1, 10.5], [0, 10.6], [1.1, 10.5], [0, 7.6]]) { const p = c.g(i, 0, lat + dx), q = c.g(Math.min(S.length - 2, i + step), 0, lat + dx); let o = null; for (let k = 0; k <= 5; k++) { const t = k / 5, v = [P.lerp(p[0], q[0], t), P.lerp(p[1], q[1], t) + y - Math.sin(t * Math.PI) * 0.95, P.lerp(p[2], q[2], t)]; if (o) B.beam(o, v, 0.055, '#26262c'); o = v; } }
  }
  const every = (s, n, o) => (s.i + (o || 0)) % n === 0;

  // each section is a composed scene; called for every segment and side
  const SCENE = {
    avenue(c, s, i, e) {
      if (every(s, 2, e > 0 ? 0 : 1)) c.plant('sakura', c.g(i, 0, e * 11.4), 1.2 + c.rnd() * 0.25); if (every(s, 3, e > 0 ? 1 : 0)) c.plant('sakura', c.g(i, 2, e * (20 + c.rnd() * 5)), 1.05 + c.rnd() * 0.3); if (every(s, 4)) c.plant('sakura', c.g(i, 2, e * (33 + c.rnd() * 14)), 1.1);
      c.scatter(i, e, 'broad', 0.35, 46, 120, 0.9, 1.3); c.scatter(i, e, 'grass', 5, 9.4, 26); if (every(s, 2)) c.plant('bush', c.g(i, 1, e * 9.5), 0.8, null, 1); if (every(s, 9, e > 0 ? 0 : 4)) c.build(i, 0, e * 9.9, B => B.toro());
      if (e < 0 && every(s, 22, 7)) c.build(i, 0, -46, (B, r) => B.house(r));
    },
    village(c, s, i, e) {
      const k = (s.si + (e > 0 ? 2 : 0)) % 5; if (k === 0) { const f = c.rnd(); if (f < 0.24) c.build(i, 0, e * 17.5, (B, r) => B.shop(r)); else c.build(i, 0, e * (20 + c.rnd() * 3), (B, r) => B.house(r), (c.rnd() - 0.5) * 0.16); } if (k === 2) { c.plant('sakura', c.g(i, 1, e * 13.5), 0.95); if (c.rnd() < 0.3) c.build(i, 3, e * 10.6, B => B.vending(c.rnd() < 0.5)); }
      if (k === 3) c.build(i, 0, e * (40 + c.rnd() * 14), (B, r) => B.house(r), (c.rnd() - 0.5) * 0.7); if (k === 4) c.plant('pine', c.g(i, 0, e * 14.5), 0.72); if (e > 0 ? every(s, 2) : 0) c.scatter(i, e, 'bush', 1, 11.5, 14, 0.7, 1);
      c.scatter(i, e, 'grass', 3, 9.4, 16); c.scatter(i, e, 'broad', 0.5, 58, 140); poles(c, s, i, e);
    },
    orchard(c, s, i, e) { if (e < 0) { c.scatter(i, e, 'sakura', 1.5, 11, 105, 0.95, 1.35); c.scatter(i, e, 'grass', 6, 9.4, 30); if (every(s, 26, 9)) c.build(i, 0, -58, B => B.pagoda(3, 0.8)); } else { if (every(s, 5)) c.plant('sakura', c.g(i, 0, 11.5), 1.15); c.scatter(i, e, 'grass', 7, 9.4, 34); c.scatter(i, e, 'sakura', 0.35, 34, 130, 0.9, 1.2); if (every(s, 30, 11)) c.build(i, 0, 78, (B, r) => B.house(r)); } },
    paddies(c, s, i, e) {
      if (every(s, 8)) { const B = c.B.at(0, 0, 0, 0); for (let q = 0; q < 6; q++) { const a = c.g(i, 0, e * (13 + q * 24)), b = c.g(i, 0, e * (37 + q * 24)); a[1] += 0.12; b[1] += 0.12; B.beam(a, b, 0.75, '#7f9a4c', T.hedge); } } for (const l of [14, 48, 92]) c.strip(i, e * l, -1.2, -0.42, 0.9, T.hedge, '#8aa552');
      const row = W.q.dens; for (let q = 0; q < 11 * row; q++) { const l = 15.5 + q * 2.9 / row; if (s.i % 8 && Math.abs(l - 48) > 1.6) for (const a of [0.6, 3.1]) { const p = c.g(i, a, e * l); p[1] += 0.12; c.plant('rice', p, 1.05); } }
      c.scatter(i, e, 'grass', 3, 9.4, 13.4); if (every(s, 34, e > 0 ? 6 : 22)) c.build(i, 0, e * 74, (B, r) => B.house(r)); if (every(s, 11, 3)) c.plant('sakura', c.g(i, 0, e * 60), 1.1); if (e < 0) poles(c, s, i, -1); c.scatter(i, e, 'broad', 0.5, 150, 260, 1.2, 1.7);
    },
    shrine(c, s, i, e) {
      if (s.si === (s.sn >> 1) && e > 0) c.along(i, 0, 0, B => B.torii(23));
      if (e < 0) { c.scatter(i, e, 'cedar', 1.1, 26, 95, 0.9, 1.25); if (s.si === (s.sn >> 1) + 3) { c.build(i, 0, -15, B => B.torii(7)); c.build(i, 0, -48, B => B.temple(15, 10, 0.8)); for (let q = 0; q < 7; q++) for (const k of [-1, 1]) c.build(i, k * 3.4 + 2.5, -(17 + q * 3.4), B => B.toro()); } } else { if (every(s, 3)) c.plant('sakura', c.g(i, 0, 12.5), 1.15); c.scatter(i, e, 'maple', 0.3, 22, 60); }
      if (every(s, 3)) c.build(i, 0, e * 9.7, B => B.toro()); c.scatter(i, e, 'fern', 2, 10, 24); c.scatter(i, e, 'grass', 2, 9.4, 16);
    },
    deep(c, s, i, e) { c.scatter(i, e, 'cedar', 3.4, 11.5, 78, 0.8, 1.35, 1.3); c.scatter(i, e, 'broad', 0.5, 12, 40, 0.7, 1); c.scatter(i, e, 'fern', 6, 9.3, 26, 0.8, 1.5); c.scatter(i, e, 'bush', 0.7, 10.5, 22); c.scatter(i, e, 'rock', 0.22, 10.5, 26, 0.6, 1.3); if (every(s, 13, e > 0 ? 0 : 6)) c.build(i, 0, e * 9.8, B => B.toro()); },
    shrinewood(c, s, i, e) { SCENE.deep(c, s, i, e); if (e < 0 && s.si === (s.sn >> 1)) for (let q = 0; q < 14; q++) c.build(i, 2.5 + q * 0.16, -(12 + q * 1.9), B => B.torii(4.6)); if (e > 0 && s.si === (s.sn >> 1) + 4) c.build(i, 0, 21, B => B.temple(9, 7, 0.62)); },
    clearing(c, s, i, e) { c.scatter(i, e, 'susuki', 7, 9.6, 46, 0.7, 1.15); c.scatter(i, e, 'cedar', 1.6, 52, 130, 0.9, 1.3); if (every(s, 6)) c.plant('maple', c.g(i, 0, e * (16 + c.rnd() * 8)), 0.95); if (e < 0 && s.si === (s.sn >> 1)) { c.build(i, 0, -24, (B, r) => B.house(r)); c.build(i, 3, -12, B => B.bench()); } c.scatter(i, e, 'rock', 0.15, 10, 30); },
    grove(c, s, i, e) { c.scatter(i, e, 'bamboo', 5.4, 13.6, 56, 0.85, 1.3, 1.5); c.scatter(i, e, 'fern', 3, 9.2, 17, 0.7, 1.2); c.scatter(i, e, 'grass', 2, 9.2, 14); if (every(s, 7, e > 0 ? 0 : 3)) c.build(i, 0, e * 9.6, B => B.toro()); c.strip(i, e * 8.75, 0.12, 0.95, 0.1, T.wood, '#b9a56a', 0, 4); },
    teahouse(c, s, i, e) { SCENE.grove(c, s, i, e > 0 ? 1 : -1); if (e < 0 && s.si === (s.sn >> 1)) { c.build(i, 0, -19, (B, r) => B.house(r)); c.build(i, 3, -11, B => { B.bench(); B.box(1.5, 0, 0.1, 0.06, 2.4, 0.06, { t: T.wood }, '#8a6248'); B.cyl(1.5, 2.2, 0.1, 1.5, 0.08, 0.5, 10, { t: 0 }, '#d8332a'); }); } if (every(s, 5)) c.plant('maple', c.g(i, 0, e * 11.4), 0.85); },
    slope(c, s, i, e) { if (e < 0) { c.strip(i, -10.2, -0.2, 3.1, 0.5, T.concrete, '#d9d6cc'); c.scatter(i, e, 'fir', 2.4, 13, 100, 0.8, 1.35); c.scatter(i, e, 'rock', 0.5, 12, 40, 0.8, 1.9); c.scatter(i, e, 'bush', 1.5, 11, 24); } else { c.scatter(i, e, 'fir', 1.5, 13, 120, 0.7, 1.2); c.scatter(i, e, 'grass', 3, 9.4, 18); c.scatter(i, e, 'maple', 0.35, 13, 40, 0.8, 1); } },
    vista(c, s, i, e) { if (e < 0) { c.scatter(i, e, 'fir', 1.8, 16, 120, 0.8, 1.4); c.scatter(i, e, 'rock', 0.7, 11, 30, 0.8, 2); } else { if (every(s, 9)) c.plant('pine', c.g(i, 0, 11.5), 0.95); c.scatter(i, e, 'grass', 5, 9.4, 26); c.scatter(i, e, 'fir', 1.6, 60, 260, 0.9, 1.3); c.scatter(i, e, 'susuki', 1.4, 9.8, 18, 0.6, 0.9); if (every(s, 14, 5)) c.plant('sakura', c.g(i, 0, 12), 1); } },
    seawall(c, s, i, e) { if (e > 0) { c.strip(i, 9.7, -0.6, 0.95, 0.45, T.concrete, '#e2e0d8'); c.scatter(i, 1, 'rock', 1.5, 14, 27, 0.7, 1.5); if (every(s, 6)) c.plant('pine', c.g(i, 0, 11.8), 0.85); boats(c, s, i); } else { c.scatter(i, e, 'pine', 0.7, 12, 60, 0.8, 1.25); c.scatter(i, e, 'broad', 0.8, 30, 120); c.scatter(i, e, 'grass', 4, 9.4, 24); if (every(s, 7)) c.build(i, 0, -(24 + c.rnd() * 14), (B, r) => B.house(r), (c.rnd() - 0.5) * 0.4); poles(c, s, i, -1); } },
    harbour(c, s, i, e) { if (e > 0) { c.strip(i, 9.7, -0.6, 0.8, 0.4, T.concrete, '#dcdad2'); const B = c.B; if (every(s, 8)) c.along(i, 0, 30, b => { b.box(0, -6, 0, 26, 5.4, 4, { t: T.concrete, w: 4, h: 4 }, '#cfccc2', { topT: T.wood, top: '#b5977c' }); for (const q of [-9, 0, 9]) b.cyl(q, -0.6, 1.6, 0.2, 0.2, 0.8, 6, { t: 0 }, '#4a4a50'); }, -8.6); if (every(s, 8, 4)) { const p = c.r(i, 0, 34 + c.rnd() * 8, 0); B.at(p[0], -0.15 - c.o[1], p[2], c.rnd() * 6); B.boat(c.rnd, 1.5); } if (s.si === s.sn - 9) { const p = c.r(i, 0, 66, 0); B.at(p[0], 1.6 - c.o[1], p[2], 0); B.lighthouse(); } } else SCENE.village(c, s, i, -1); },
    cliff(c, s, i, e) { if (e > 0) { c.scatter(i, 1, 'rock', 1.7, 11, 30, 0.9, 2.2); if (every(s, 5)) c.plant('pine', c.g(i, 0, 11), 0.95); boats(c, s, i); } else { c.scatter(i, e, 'rock', 0.9, 11, 34, 1, 2.6); c.scatter(i, e, 'pine', 1.3, 15, 80, 0.8, 1.3); c.scatter(i, e, 'grass', 4, 9.6, 30); } },
    headland(c, s, i, e) { SCENE.cliff(c, s, i, e); if (e > 0 && s.si === (s.sn >> 1)) { const p = c.r(i, 0, 40, 0); c.B.at(p[0], 2.6 - c.o[1], p[2], 0); c.B.lighthouse(); for (let q = 0; q < 9; q++) { const a = q * 0.7; c.plant('rock', [p[0] + Math.sin(a) * 5.5, -1.2 - c.o[1], p[2] + Math.cos(a) * 5.5], 2.3); } } },
    downtown(c, s, i, e) {
      const k = (s.si + (e > 0 ? 2 : 0)) % 5; if (k === 0) c.build(i, 0, e * (31 + c.rnd() * 5), (B, r) => B.tower(r, 5 + (r() * r() * 17 | 0))); if ((s.si + (e > 0 ? 1 : 0)) % 2 === 0 && c.rnd() < 0.62) c.build(i, 0, e * 17.2, (B, r) => B.shop(r)); if (k === 3) c.build(i, 0, e * (66 + c.rnd() * 12), (B, r) => B.tower(r, 15 + (r() * 18 | 0), true)); if (k === 1 && c.rnd() < 0.5) c.build(i, 0, e * 105, (B, r) => B.tower(r, 22 + (r() * 20 | 0), true));
      if (every(s, 6, e > 0 ? 0 : 3)) c.plant('broad', c.g(i, 0, e * 10.4), 0.62); if (c.rnd() < 0.34 * W.q.dens) c.build(i, c.rnd() * 5, e * (9.8 + c.rnd() * 1.8), (B, r) => B.person(r), c.rnd() * 6); if (c.rnd() < 0.12) c.build(i, 1, e * 11.8, B => B.vending(c.rnd() < 0.5)); if (e < 0) poles(c, s, i, -1);
    },
    crossing(c, s, i, e) { SCENE.downtown(c, s, i, e); if (e > 0 && s.si === (s.sn >> 1)) c.along(i, 0, 0, B => { B.box(0, 6.3, 0, 26, 0.6, 3.2, { t: T.concrete, w: 5, h: 1 }, '#c9ccd4', { bottom: '#8c8f98' }); for (const z of [-1.5, 1.5]) B.box(0, 6.9, z, 26, 1.1, 0.08, { t: T.barrier, w: 3, h: 1 }, '#b6d4e4'); for (const x of [-12, 12]) B.box(x, 0, 0, 1, 6.4, 1.4, { t: T.concrete, w: 2, h: 3 }, '#c9ccd4'); B.box(0, 7.1, 1.75, 9, 1.9, 0.14, { t: T.signH5, w: 2.2, em: 1.3 }, '#ffffff'); }); },
    towers(c, s, i, e) { const k = (s.si + (e > 0 ? 3 : 0)) % 6; if (k === 0) c.build(i, 0, e * (34 + c.rnd() * 6), (B, r) => B.tower(r, 18 + (r() * 22 | 0), r() < 0.4)); if (k === 3) c.build(i, 0, e * (72 + c.rnd() * 20), (B, r) => B.tower(r, 26 + (r() * 24 | 0), true)); if (every(s, 3, e > 0 ? 0 : 1)) c.plant('broad', c.g(i, 0, e * 12), 0.72); if (every(s, 5)) c.build(i, 0, e * 17, (B, r) => r() < 0.5 ? B.shop(r) : B.apartment(r, 3)); if (c.rnd() < 0.2 * W.q.dens) c.build(i, 1, e * 10, (B, r) => B.person(r), c.rnd() * 6); },
    snowwood(c, s, i, e) { c.scatter(i, e, 'snowFir', 2.9, 11.5, 92, 0.75, 1.35, 1.2); c.scatter(i, e, 'birch', 0.55, 11, 34, 0.8, 1.15); c.scatter(i, e, 'snowBush', 1.5, 9.8, 22, 0.6, 1.1); if (every(s, 12)) poleMark(c, i, e); },
    farm(c, s, i, e) { if (e < 0 && s.si % 26 === 13) { c.build(i, 0, -34, (B, r) => B.farm(r, true)); c.build(i, 4, -70, (B, r) => B.house(r, true)); } if (e > 0 && s.si % 26 === 4) c.build(i, 0, 40, (B, r) => B.house(r, true)); c.scatter(i, e, 'snowFir', 0.75, 50, 150, 0.9, 1.4); if (every(s, 4)) c.plant('snowFir', c.g(i, 0, e * 26), 0.9); c.along(i, 2.5, e * 13, B => { B.at2(0, R.ground(s, e * 13) - s.y1, 0, () => { B.co = Math.cos(-s.h + Math.PI / 2); B.si = Math.sin(-s.h + Math.PI / 2); B.fence(5, 1.1, '#7a6052'); }); }); c.scatter(i, e, 'snowBush', 0.8, 9.8, 34, 0.5, 1); if (e < 0) poles(c, s, i, -1); },
    snowfield(c, s, i, e) { c.scatter(i, e, 'birch', 0.4, 13, 80, 0.9, 1.3); c.scatter(i, e, 'snowFir', 1, 70, 200, 1, 1.5); c.scatter(i, e, 'snowBush', 1.1, 9.8, 50, 0.5, 1.1); if (every(s, 8)) poleMark(c, i, e); },
    town(c, s, i, e) { const k = (s.si + (e > 0 ? 2 : 0)) % 4; if (k === 0) { const f = c.rnd(); if (f < 0.5) c.build(i, 0, e * 16.5, (B, r) => B.shop(r)); else if (f < 0.8) c.build(i, 0, e * 20, (B, r) => B.house(r)); else c.build(i, 0, e * 24, (B, r) => B.apartment(r, 4 + (r() * 4 | 0))); } if (k === 2 && c.rnd() < 0.5) c.build(i, 0, e * 40, (B, r) => B.apartment(r, 5 + (r() * 5 | 0))); if (s.si === 30 && e > 0) c.build(i, 0, 24, B => B.store()); if (c.rnd() < 0.09) c.build(i, 0, e * 10.8, B => B.vending(true)); if (c.rnd() < 0.12) c.build(i, 1, e * 10, (B, r) => B.person(r), c.rnd() * 6); if (every(s, 5, 2)) c.plant('maple', c.g(i, 0, e * 11.6), 0.62); c.scatter(i, e, 'broad', 0.5, 50, 130); c.scatter(i, e, 'bush', 0.6, 10, 13, 0.6, 0.9); poles(c, s, i, e); },
    wetwood(c, s, i, e) { c.scatter(i, e, 'cedar', 2.4, 12, 90, 0.8, 1.3); c.scatter(i, e, 'maple', 0.8, 11, 36, 0.8, 1.1); c.scatter(i, e, 'fern', 5, 9.3, 24, 0.8, 1.4); c.scatter(i, e, 'rock', 0.2, 10.5, 24); }
  };
  W.SCENE = SCENE;
  function poles(c, s, i, e) { if (s.i % 7 === 0) { c.build(i, 0, e * 9.2, (B, r) => B.pole(r), Math.PI / 2); wires(c, i, e * 9.2, 7); } }
  function poleMark(c, i, e) { c.along(i, 0, e * 8.4, B => { B.cyl(0, 0, 0, 0.05, 0.05, 3.4, 5, { t: 0 }, '#e8e8ea'); B.cyl(0, 2.6, 0, 0.07, 0.07, 0.5, 5, { t: 0 }, '#e2452f'); B.box(0, 3.4, 0, 0.34, 0.5, 0.05, { t: 0 }, '#e2452f'); }); }
  function boats(c, s, i) { if (s.i % 17 === 5) { const p = c.r(i, 0, 70 + c.rnd() * 170, 0); c.B.at(p[0], -0.2 - c.o[1], p[2], c.rnd() * 6); c.B.boat(c.rnd, 1.3 + c.rnd()); } }

  function bridge(c, s, i) {
    const deck = s.sec === 'gorge' || s.sec === 'creek' ? '#c8402e' : s.sec === 'bay' ? '#e6ebef' : '#c9ccce';
    for (const e of [-1, 1]) { c.strip(i, e * 8.7, -1.7, 0.18, 0.7, T.concrete, deck); if (s.i % 4 === 0) for (const y of [0.4]) c.along(i, 0, e * 8.7, B => B.box(0, y - 0.3, 0, 0.12, 1.3, 0.12, { t: 0 }, deck)); c.strip(i, e * 8.7, 0.62, 0.7, 0.08, 0, deck); c.strip(i, e * 8.7, 1.12, 1.24, 0.12, 0, deck); }
    { const B = c.B.at(0, 0, 0, 0), f = (l, k) => c.r(i + k, 0, l, -1.7); B.quad(f(-8.8, 1), f(8.8, 1), f(8.8, 0), f(-8.8, 0), 4, 2, T.concrete, '#a9acb0'); }
    if (s.si % 9 === 4) c.along(i, 0, 0, B => { for (const x of [-5, 5]) B.box(x, -s.y1 - 7, 0, 2.2, s.y1 + 5.4, 2.6, { t: T.concrete, w: 4, h: 4 }, '#d2d0c8'); B.box(0, -3.1, 0, 15, 1.5, 2.8, { t: T.concrete, w: 4, h: 2 }, '#d2d0c8'); });
    const m = s.sn, t = s.si / (m - 1);
    if (s.sec === 'bay') { const at = [Math.round(m * 0.26), Math.round(m * 0.74)]; for (const a of at) { if (s.si === a) c.along(i, 0, 0, B => { for (const e of [-1, 1]) { B.box(e * 9.4, -s.y1 - 7, 0, 1.7, s.y1 + 42, 2.4, { t: T.concrete, w: 3, h: 6 }, '#f3f5f7'); B.glow(e * 9.4, 36, 0, 5, [1, 0.12, 0.1], 2); } for (const y of [13, 31]) B.box(0, y, 0, 18, 1.6, 1.8, { t: T.concrete, w: 4, h: 2 }, '#f3f5f7'); }); const d = Math.abs(s.si - a); if (d > 1 && d < 13 && d % 2 === 0) { const S = c.tr.segs, ai = s.i - s.si + a; if (S[ai]) for (const e of [-1, 1]) c.B.at(0, 0, 0, 0).beam(c.r(i, 0, e * 8.9, 1), c.r(ai, 0, e * 9.4, 10 + d * 1.9), 0.13, '#ffffff', T.glow, 0.25); } } }
    else if (s.sec === 'gorge' || s.sec === 'river') { const y = u => Math.sin(u * Math.PI) * 11.5, u1 = Math.min(1, (s.si + 1) / (m - 1)); if (s.si < m - 1) for (const e of [-1, 1]) { const B = c.B.at(0, 0, 0, 0); B.beam(c.r(i, 0, e * 9.3, y(t) - 0.6), c.r(i + 1, 0, e * 9.3, y(u1) - 0.6), 0.85, deck === '#c9ccce' ? '#7fb2c4' : deck); if (s.si % 2 === 0) B.beam(c.r(i, 0, e * 9.3, 0), c.r(i, 0, e * 9.3, y(t) - 0.6), 0.16, deck === '#c9ccce' ? '#7fb2c4' : deck); if (e > 0 && s.si % 4 === 0 && y(t) > 7.4) B.beam(c.r(i, 0, -9.3, y(t) - 0.4), c.r(i, 0, 9.3, y(t) - 0.4), 0.42, deck === '#c9ccce' ? '#7fb2c4' : deck); } }
  }
  function tunnel(c, s, i) {
    const B = c.B.at(0, 0, 0, 0), S = c.tr.segs, arc = []; arc.push([-8.7, 0], [-8.7, 2.6]); for (let k = 1; k < 10; k++) { const a = Math.PI - k / 10 * Math.PI; arc.push([Math.cos(a) * 8.7, 2.6 + Math.sin(a) * 5]); } arc.push([8.7, 2.6], [8.7, 0]);
    if (S[i + 1].tunnel) for (let k = 0; k < arc.length - 1; k++) { const a = arc[k], b = arc[k + 1], q = [c.r(i, 0, a[0], a[1]), c.r(i + 1, 0, a[0], a[1]), c.r(i + 1, 0, b[0], b[1]), c.r(i, 0, b[0], b[1])], o = k > 5 ? 2 : 0; B.quad(q[o], q[(o + 1) % 4], q[(o + 2) % 4], q[(o + 3) % 4], 2, 1, k === 0 || k === arc.length - 2 ? T.tunnel : T.concrete, k === 0 || k === arc.length - 2 ? '#fff4e0' : '#c9beb0', -1); }
    if (s.i % 2 === 0) c.along(i, 0, 0, b => { for (const e of [-1, 1]) { b.box(e * 5.1, 6.45, 0, 0.42, 0.14, 2.3, { t: T.glow, em: 5 }, '#ffc27a', { bottom: '#ffc27a', bem: 5 }); b.quad([e * 5.1 - 0.2, 6.44, -1.1], [e * 5.1 + 0.2, 6.44, -1.1], [e * 5.1 + 0.2, 6.44, 1.1], [e * 5.1 - 0.2, 6.44, 1.1], 1, 1, T.glow, '#ffc27a', 5); } b.lamp(0, 6.2, 0, [1.1, 0.7, 0.34]); });
    for (const [end, q] of [[!S[i - 1] || !S[i - 1].tunnel, 1], [!S[i + 1].tunnel, -1]]) if (end) c.along(i, 0, 0, b => { // stone portal with a name plate
      const z = q * 0.3, out = arc.map(a => { const k = Math.max(Math.abs(a[0]) / 13, (a[1]) / 12, 0.001); return [a[0] / k, a[1] / k]; });
      for (let k = 0; k < arc.length - 1; k++) { const a = arc[k], d = arc[k + 1], e = out[k], f = out[k + 1], v = [[a[0], a[1], z], [d[0], d[1], z], [f[0], f[1], z], [e[0], e[1], z]]; if (q > 0) b.quad(v[0], v[1], v[2], v[3], 2, 2, T.ishigaki, '#e9e2d6'); else b.quad(v[3], v[2], v[1], v[0], 2, 2, T.ishigaki, '#e9e2d6'); }
      b.box(0, 12, 0, 27.4, 0.8, 1.6, { t: T.concrete, w: 4, h: 1 }, '#dcd6ca'); b.box(0, 8.9, q * 0.45, 5.4, 1.5, 0.2, { t: 0 }, '#3a3d3f'); b.box(0, 9.05, q * 0.52, 5, 1.2, 0.16, { t: 0 }, '#c8a65a'); for (const e of [-1, 1]) b.glow(e * 5, 5.6, q * 1.5, 7, [0.9, 0.5, 0.18]);
    });
  }

  function chunk(tr, ci) {
    const S = tr.segs, i0 = ci * CH, i1 = Math.min(S.length - 2, i0 + CH), mid = S[Math.min(S.length - 1, i0 + CH / 2)], ox = mid.x, oy = mid.y1, oz = mid.z, c = new Ctx(tr, ox, oy, oz); c.rnd = P.rng(tr.seed * 31 + ci * 977 + 5);
    const grp = new THREE.Group(); grp.position.set(ox, oy, oz);
    // --- ground, road and water strips ---
    const LT = [9, 11, 13.5, 17, 22, 29, 38, 50, 68, 92, 130, 185, 270, 400], n = i1 - i0 + 1, gp = [], gc = [], gu = [], gi = [], rp = [], rr = [], rc = [], ri = [], wp = [], wd = [], wi = [], RL = [-9, -7.7, -3.7, 0, 3.7, 7.7, 9];
    let water = false; const lats = LT.slice().reverse().map(v => -v).concat(LT), M = lats.length;
    for (let i = i0; i <= i1; i++) {
      const s = S[i], lk = R.look(s.a, s.b, s.t), cs = Math.cos(s.h), sn = Math.sin(s.h), city = lk.city > 0.5, sand = lk.a === 'coast' || lk.b === 'coast';
      const pd = s.sec === 'paddies'; if (s.seaK > 0.02 || s.lowK > 0.02 || pd) water = true;
      for (const lat of lats) {
        const a = Math.abs(lat), y = R.ground(s, lat), x = s.x + cs * lat, z = s.z + sn * lat; gp.push(x - ox, y - oy, z - oz); gu.push(((x % 512) / 3.4), ((z % 512) / 3.4));
        const nz = P.fbm(x * 0.02 + 40, z * 0.02 + 40, 3); let col = P.mix(lk.gr, lk.gr2, P.ss(0.3, 0.7, nz)), t = lk.snow > 0.5 ? T.snowroof : T.grassG;
        if (city && a < 60) { col = [150, 150, 160]; t = T.paveG; } if (sand && lat > 0 && s.seaK > 0.3 && y < 5) { col = P.mix(col, [222, 204, 158], P.ss(5, 2, y)); if (y < 3.4) t = T.sandG; } if (pd && a > 14 && a < 150) col = [92, 84, 58];
        gc.push(col[0] / 255, col[1] / 255, col[2] / 255, t);
        const wy = pd && s.seaK < 0.3 ? s.y1 - 0.62 : 0; const on = s.seaK > 0.02 && lat > 0 || s.lowK > 0.02 || (pd && a > 13 && a < 135); wp.push(x - ox, (on ? wy : -40) - oy, z - oz); wd.push(on ? (pd ? 95 : Math.max(0, wy - y)) : 99);
      }
      const ind = s.tunnel ? 2 : 0, pet = lk.petal * 0.9, gcol = s.tunnel || s.bridge ? [104, 100, 100] : city ? [120, 120, 128] : lk.gr;
      for (const lat of RL) { rp.push(s.x + cs * lat - ox, s.y1 + 0.02 - oy, s.z + sn * lat - oz); rr.push(lat, (i - i0) * SEG + (ci % 5) * 0, ind + pet, lk.snow); rc.push(gcol[0] / 255, gcol[1] / 255, gcol[2] / 255); }
    }
    const H = M / 2; for (let k = 0; k < n - 1; k++) { const s = S[i0 + k], q = S[i0 + k + 1];
      for (let j = 0; j < M - 1; j++) { const a = k * M + j, b = a + 1, d = a + M, e = d + 1; if (j === H - 1 && !(s.tunnel && q.tunnel)) { if (s.lowK > 0.02) wi.push(a, b, d, b, e, d); continue; } gi.push(a, b, d, b, e, d); if (water) wi.push(a, b, d, b, e, d); }
      const L = RL.length; for (let j = 0; j < L - 1; j++) { const a = k * L + j; ri.push(a, a + 1, a + L, a + 1, a + L + 1, a + L); } }
    grp.add(idxMesh(gp, gi, mats.ground, { aG: [gc, 4], uv: [gu, 2] }, 1)); grp.add(idxMesh(rp, ri, mats.road, { aR: [rr, 4], aC: [rc, 3] }, 2));
    if (water) { const w = idxMesh(wp, wi, mats.water, { aD: [wd, 1] }, 2); w.renderOrder = 1; grp.add(w); }
    // --- furniture and scenery ---
    for (let i = i0; i < i1; i++) {
      const s = S[i]; if (s.tunnel) { tunnel(c, s, i); continue; } const stage = tr.stage;
      if (s.bridge) bridge(c, s, i); else for (const e of [-1, 1]) {
        if (!(stage && stage.gap && e > 0 && i >= stage.gap[0] && i < stage.gap[1])) { if (s.key === 'neon') { c.strip(i, e * 7.95, 0, 0.92, 0.34, T.barrier, '#dfe3ea'); if (s.i % 3 === 0) c.along(i, 0, e * 7.76, B => B.box(0, 0.72, 0, 0.05, 0.1, 0.3, { t: T.glow, em: 1.6 }, e > 0 ? '#ff6a4a' : '#ffd27a')); } else { c.strip(i, e * 7.75, 0.47, 0.82, 0.09, T.beam, '#f2f4f6', 0, 2); c.along(i, 0, e * 7.86, B => { B.box(0, -0.2, 0, 0.13, 1.02, 0.13, { t: 0 }, '#b8bec4'); if (s.i % 4 === 0) { B.box(0, 0.82, 0, 0.1, 0.2, 0.05, { t: T.glow, em: 0.8 }, e > 0 ? '#ff9a3c' : '#ffffff'); } }); } }
        const sc = stage ? stage.scene : SCENE[s.sec]; if (sc) sc(c, s, i, e);
      }
      if (s.lamp && s.i % 8 === 0) c.along(i, 0, s.i % 16 ? -8.2 : 8.2, B => B.lampPost(s.i % 16 ? 1 : -1, 9, s.key === 'neon' ? [0.95, 0.82, 0.68] : [1, 0.72, 0.4]));
    }
    // --- overhead signs ---
    for (const g of tr.signs || []) if (g.seg >= i0 && g.seg < i1) { const left = !!g.brown; c.along(g.seg, 0, 0, B => { if (left) { for (const x of [-10.6, -13.4]) B.cyl(x, -1, 0, 0.1, 0.1, 4, 6, { t: 0 }, '#a9b0b6'); } else { for (const x of [-8.6, 8.6]) B.cyl(x, -0.4, 0, 0.24, 0.2, 8.3, 8, { t: 0 }, '#a9b2ba'); for (const y of [6.3, 7.7]) B.box(0, y, 0, 17.4, 0.22, 0.22, { t: 0 }, '#a9b2ba'); } });
      const t = new THREE.CanvasTexture(P.sign(g.top, g.bottom, g.brown)); t.magFilter = THREE.NearestFilter; const m = mats.sign.clone(); m.map = t; m.map.encoding = THREE.sRGBEncoding; m.toneMapped = false; const w = left ? 4.4 : 8, o = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.4375), m), p = c.r(g.seg, 0, left ? -12 : -1.6, left ? 2.9 : 7); o.position.set(p[0], p[1], p[2]); o.rotation.y = -S[g.seg].h; o.translateZ(0.2); o.userData.sign = true; grp.add(o); c.signs.push(o); }
    if (tr.stage && tr.stage.extra && ci === tr.stage.chunk) tr.stage.extra(c, grp);
    const sph = new THREE.Sphere(new THREE.Vector3(0, 10, 0), tr.stage ? 900 : 330), so = K.solid(c.B); if (so) grp.add(so);
    const pl = K.plants(c.pl, sph); if (pl) grp.add(pl); const gl = K.glows(c.B.glows, sph); if (gl) grp.add(gl);
    return { grp, ci, lamps: c.B.lamps.map(l => ({ x: l.p[0] + ox, y: l.p[1] + oy, z: l.p[2] + oz, c: l.c })), signs: c.signs };
  }

  // ===================== streaming =====================
  let track = null; const chunks = new Map(), queue = [];
  const drop = c => { root.remove(c.grp); c.grp.traverse(o => { if (o.geometry && o.geometry !== quadG) { if (o.geometry.isInstancedBufferGeometry) { o.geometry.setIndex(null); o.geometry.deleteAttribute('position'); } o.geometry.dispose(); } if (o.userData.sign) { o.material.map.dispose(); o.material.dispose(); } }); };
  W.setTrack = function (t) { for (const c of chunks.values()) drop(c); chunks.clear(); queue.length = 0; track = t; };
  W.track = () => track;
  W.stream = function (z, all) {
    if (!track) return; const a = Math.max(0, Math.floor((z - (W.back || 60)) / (CH * SEG))), b = Math.min(Math.floor((track.segs.length - 3) / CH), Math.floor((z + Q.view) / (CH * SEG)));
    for (const [k, c] of chunks) if (k < a || k > b + 1) { drop(c); chunks.delete(k); }
    let n = 0; for (let k = a; k <= b; k++) if (!chunks.has(k)) { const c = chunk(track, k); chunks.set(k, c); root.add(c.grp); if (++n >= (all ? 99 : 1)) break; }
    return n;
  };

  // ===================== per-frame look =====================
  const set3 = (u, c, k) => u.value.set(c[0] * (k || 1), c[1] * (k || 1), c[2] * (k || 1));
  // st: {z, pos (camera, track space), hour, w (weather), look, tunnel 0..1, head:{p,d,on,c}, fuji:{az,size,dist}}
  let last = {};
  W.look = function (st, dt) {
    const lk = st.look, L = st.L || R.light(st.hour, lk, st.w), w = st.w; last = { L, lk, st }; const day = 1 - L.night;
    U.uTime.value += dt; U.uSun.value.set(L.dir[0], L.dir[1], L.dir[2]); const sc = lin(L.sunC); set3(U.uSunC, sc, L.sun * 1.02);
    const am = lin(L.amb); set3(U.uAmbS, am, 0.9 + L.night * 0.9); const gb = lin(lk.gr); U.uAmbG.value.set(gb[0] * (am[0] * 0.55 + sc[0] * L.sun * 0.2) + am[0] * 0.24, gb[1] * (am[1] * 0.55 + sc[1] * L.sun * 0.2) + am[1] * 0.24, gb[2] * (am[2] * 0.55 + sc[2] * L.sun * 0.2) + am[2] * 0.24);
    const Z = lin(L.zen), M = lin(L.mid), H = lin(L.hor), nb = 1 + L.night * 0.35; set3(U.uSkyZ, Z, nb); set3(U.uSkyM, M, nb); set3(U.uSkyH, H, nb);
    const fog = P.mix(H, M, 0.35); set3(U.uFogC, fog, nb * 0.94); set3(U.uFogS, P.mix(fog, sc, L.moon ? 0.1 : 0.45), nb * (1 + L.warm * 0.35));
    U.uFog.value = lk.fog * (1 + (w.fog || 0) * 1.9 + (w.rain || 0) * 0.7 + (w.snow || 0) * 1.1) + 0.00006; U.uMist.value = P.clamp(lk.mist * (0.5 + L.warm * 0.35 + (w.fog || 0) * 0.55 + (w.rain || 0) * 0.2), 0, 0.92); U.uMistY.value = st.mistY === undefined ? st.pos.y - 5 : st.mistY;
    U.uNight.value = L.night; U.uGlow.value = P.clamp(0.1 + L.night * 1.05 + (L.over || 0) * 0.3 + L.warm * 0.12, 0, 1.25); W.wet = (W.wet || 0) + (P.clamp((w.rain || 0) * 1.1 + (lk.b === 'rain' && lk.t > 0.5 || lk.a === 'rain' && lk.t < 0.5 ? 0.35 : 0) + lk.city * 0.62, 0, 1) - (W.wet || 0)) * Math.min(1, dt * 0.5 + (st.snap ? 1 : 0)); U.uWet.value = W.wet; U.uRain.value = w.rain || 0; U.uWind.value = lk.wind * (1 + (w.rain || 0) * 0.6); U.uAurora.value = st.aurora || 0; U.uCity.value = lk.city;
    // head lights
    if (st.head && st.head.on > 0.02) { U.uHeadP.value.set(st.head.p[0] - W.origin.x, st.head.p[1], st.head.p[2] - W.origin.z); U.uHeadD.value.set(...st.head.d); set3(U.uHeadC, st.head.c, st.head.on * 1.5); } else U.uHeadC.value.set(0, 0, 0);
    // the six nearest street lamps really light the road, trees and cars
    const all = []; for (const c of chunks.values()) for (const l of c.lamps) { const d = (l.x - st.focus.x) ** 2 + (l.z - st.focus.z) ** 2; if (d < 9000) all.push([d, l]); } all.sort((a, b) => a[0] - b[0]); const lampK = Math.max(U.uGlow.value - 0.15, st.tunnel || 0);
    for (let i = 0; i < 6; i++) { const l = all[i]; if (l) { const f = P.ss(9000, 5200, l[0]) * lampK; U.uLampP.value[i].set(l[1].x - W.origin.x, l[1].y, l[1].z - W.origin.z); U.uLampC.value[i].set(l[1].c[0] * f, l[1].c[1] * f, l[1].c[2] * f); } else U.uLampC.value[i].set(0, 0, 0); } W.lamps = all;
    // the shadow-casting sun follows the focus point in texel-sized steps
    { const f = st.focus, g = 2, fx = Math.round((f.x - W.origin.x) / g) * g, fz = Math.round((f.z - W.origin.z) / g) * g, fy = Math.round(f.y / g) * g, d = L.dir, e = Math.max(0.16, d[1]); W.sun.target.position.set(fx, fy, fz); W.sun.position.set(fx + d[0] * 200, fy + e * 200, fz + d[2] * 200); W.sun.color.setRGB(sc[0], sc[1], sc[2]); W.sun.intensity = L.sun * 1.02 * (1 - (st.tunnel || 0)); }
    // sky pieces
    const cx = st.pos.x - W.origin.x, cy = st.pos.y, cz = st.pos.z - W.origin.z, su = sky.dome.material.uniforms; su.uOver.value = L.over || 0; su.uMoon.value = L.moon ? 1 : 0;
    for (const o of [sky.dome, sky.c0, sky.c1, sky.c2]) o.position.set(cx, cy - 20, cz); sky.c0.rotation.y = U.uTime.value * 0.0011; sky.c1.rotation.y = U.uTime.value * 0.0019 + 1; sky.c2.rotation.y = U.uTime.value * 0.0015 + 2;
    sky.cloudU.uAmt.value = P.clamp(0.42 + (w.cloud || 0) * 0.5 - (lk.city * 0.12), 0, 1); sky.cloudU.uOver.value = L.over || 0;
    const hill = lin(lk.hill), snowy = lk.snow; for (const [o, k, base] of [[sky.r2, lk.r2, 0.45], [sky.r1, lk.r1, 0.34], [sky.r0, lk.r0, 0.14], [sky.r3, lk.r3, 0.22]]) {
      const u = o.userData.u, h = o.userData.h; o.visible = k > 0.03; u.uTop.value = Math.max(0.05, Math.min(1.6, k)) / 1.6; o.scale.y = 1.6; o.position.set(cx, cy - 20 + h * 0.8 - h * 0.06, cz); o.rotation.y = st.pos.x / o.userData.rad * 0.7 + (o === sky.r1 ? 1 : o === sky.r3 ? 2.2 : 0);
      u.uK.value = P.clamp(base + Math.min(0.3, U.uFog.value * (o === sky.r2 ? 60 : 95)) + (L.over || 0) * 0.12, 0, 0.93); if (o === sky.r3) u.uCol.value.set(0.09, 0.1, 0.17); else if (o === sky.r2) u.uCol.value.set(0.1, 0.14, 0.25); else set3(u.uCol, hill, o === sky.r0 ? 0.92 : 0.8); if (snowy > 0.5 && o !== sky.r2) u.uCol.value.set(0.42, 0.52, 0.68); }
    const fj = st.fuji || { az: 0.34, size: lk.fuji, dist: 3700 }; sky.fuji.visible = fj.size > 0.03; if (sky.fuji.visible) { const az = fj.az - (st.fuji ? 0 : st.pos.x / 9000), s = 2500 * fj.size; sky.fuji.scale.set(s, s * (fj.tall || 1.1), 1); sky.fuji.position.set(cx + Math.sin(az) * fj.dist, cy - 60 * fj.size - (fj.drop || 0), cz - Math.cos(az) * fj.dist); sky.fuji.rotation.y = -az; sky.fu.uK.value = P.clamp((fj.k === undefined ? 0.3 : fj.k) + (L.over || 0) * 0.35 + (lk.fog > 0.001 ? 0.2 : 0), 0, 0.95); }
    sky.sea.visible = !!st.sea; if (st.sea) { sky.sea.position.set(cx, (st.seaY || 0) - 0.45, cz); } mats.water.uniforms.uOrg.value.set(W.origin.x % 4096, W.origin.z % 4096);
    // signs are not lit by shaders: follow the ambient light
    const sl = P.clamp(0.22 + day * 0.78, 0, 1); for (const c of chunks.values()) for (const s of c.signs) s.material.color.setScalar(sl);
    // particles
    for (const [k, o] of Object.entries(part)) { const a = (k === 'leaves' ? st.leaves || 0 : k === 'petals' ? Math.max(w.petals || 0, lk.petal * 0.34) : w[k] || 0) * (1 - (st.tunnel || 0)); o.visible = a > 0.02; if (o.visible) { const u = o.userData.u; u.uAmt.value = Math.min(1, a) * Math.min(1, Q.part); o.geometry.instanceCount = o.userData.n * Math.min(1, Q.part) | 0; u.uVel.value.set(...(st.vel || [0, 0, 0])); u.uCam.value.set(st.pos.x % 15600, st.pos.y, st.pos.z % 15600); } }
    // grade
    const F = W.fin; F.uExp.value = P.lerp(0.9, 1.55, L.night) * (1 + (L.over || 0) * 0.14) * (st.expo || 1); F.uSat.value = lk.sat + 0.1 + L.warm * 0.04; set3(F.uHi, P.mix(lk.hi, L.hor, L.warm * 0.35), 1 / 255); set3(F.uSh, lk.sh, 1 / 255); F.uB.value = 0.36 + L.night * 0.5 + L.warm * 0.14; F.uT.value = U.uTime.value % 1000; F.uRay.value = 0; post.sunV = null;
    return L;
  };

  // ===================== draw =====================
  const v4 = new THREE.Vector4(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  W.render = function (cam, o) { // o: {plane: y or null, mode: 1 road | 2 water}
    o = o || {}; rn.shadowMap.autoUpdate = false; rn.shadowMap.needsUpdate = Q.shadow > 0 && !o.noShadow;
    cam.layers.enable(1); cam.layers.enable(2); cam.updateMatrixWorld();
    U.uReflOn.value = 0; const want = Q.refl && post.ref && o.plane !== null && o.plane !== undefined && (o.mode === 2 || W.wet > 0.06);
    if (want) { const y = o.plane, vc = post.vcam; vc.copy(cam, false); tmp.setFromMatrixPosition(cam.matrixWorld); const px = tmp.x, py = tmp.y, pz = tmp.z; cam.getWorldDirection(tmp2); vc.position.set(px, 2 * y - py, pz); vc.up.set(0, 1, 0); vc.lookAt(px + tmp2.x, 2 * y - py - tmp2.y, pz + tmp2.z); vc.layers.set(0); if (o.mode === 2) vc.layers.enable(1); vc.updateMatrixWorld(); vc.projectionMatrix.copy(cam.projectionMatrix); vc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); vc.matrixWorldInverse.copy(vc.matrixWorld).invert();
      U.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse); U.uClip.value = y - (o.mode === 2 ? 0.05 : 0.4); U.uRefl.value = null; rn.setRenderTarget(post.ref); rn.clear(); rn.render(scene, vc); U.uRefl.value = post.ref.texture; U.uClip.value = -1e4; U.uReflOn.value = o.mode; }
    rn.setRenderTarget(post.main); rn.clear(); rn.render(scene, cam); U.uReflOn.value = 0; U.uRefl.value = null; const calls = rn.info.render.calls, tris = rn.info.render.triangles;
    const F = W.fin; F.tA.value = post.main.texture; F.tB.value = F.tC.value = F.tR.value = post.black;
    if (Q.bloom) {
      post.bright.uniforms.tA.value = post.main.texture; post.bright.uniforms.uTh.value = last.L ? P.lerp(1.25, 0.42, last.L.night) : 1; pass(post.bright, post.a);
      if (Q.rays && last.L && !last.L.moon && last.L.over < 0.7 && !o.noRays) { tmp.copy(U.uSun.value).multiplyScalar(1000).add(tmp2.setFromMatrixPosition(cam.matrixWorld)).project(cam); if (tmp.z < 1 && Math.abs(tmp.x) < 1.5 && Math.abs(tmp.y) < 1.6) { post.rays.uniforms.tA.value = post.a.texture; post.rays.uniforms.uC.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5); pass(post.rays, post.e); F.tR.value = post.e.texture; F.uRay.value = 0.26 * P.ss(1.5, 0.8, Math.max(Math.abs(tmp.x), Math.abs(tmp.y))) * (1 - last.L.over) * (1 - (last.st.tunnel || 0)); } }
      const bl = (a, b, r) => { post.blur.uniforms.tA.value = a.texture; post.blur.uniforms.uD.value.set(r / a.width, 0); pass(post.blur, b); post.blur.uniforms.tA.value = b.texture; post.blur.uniforms.uD.value.set(0, r / a.height); pass(post.blur, a); };
      bl(post.a, post.b, 1); post.blur.uniforms.tA.value = post.a.texture; post.blur.uniforms.uD.value.set(1 / post.a.width, 1 / post.a.height); pass(post.blur, post.c); bl(post.c, post.d, 1); bl(post.c, post.d, 2); F.tB.value = post.a.texture; F.tC.value = post.c.texture; }
    pass(post.fin, null); W.stats = { calls, tris, chunks: chunks.size, w: W.w, h: W.h, geos: rn.info.memory.geometries, tex: rn.info.memory.textures };
  };
  // keep coordinates small: the whole world shifts in steps that match the particle boxes
  W.recenter = function (x, z) { const s = 780, nx = Math.round(x / s) * s, nz = Math.round(z / s) * s; if (nx !== W.origin.x || nz !== W.origin.z) { W.origin.x = nx; W.origin.z = nz; root.position.set(-nx, 0, -nz); root.updateMatrixWorld(true); } };
  W.mats = mats; W.sky = sky;
})();
