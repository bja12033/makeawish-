// 설렘이 머무는 곳 · 침실 실험판
// 골목판(source/village-prototype)의 WebGL 렌더러·이동·충돌·할머니 모델을 재사용하고,
// 카메라만 높은 정면 직교 시점으로 바꿨다. 기존 게임 파일은 수정하지 않는다.
const WISH=document.body.classList.contains('wishsite');
const WISH_ENDPOINT=(window.WISH_ENDPOINT||'');
const canvas=document.querySelector('#scene');
const gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true});
const $=selector=>document.querySelector(selector);
if(!gl){
  $('#fallback').hidden=false;$('#veil').hidden=true;
}else{
  try{startBedroom(gl);}catch(error){
    $('#fallback').hidden=false;$('#veil').hidden=true;
    console.error(error);
  }
}

function startBedroom(gl){
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const normalize=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n);};
  const sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const colors=new Map();
  function rgb(hex){
    if(!colors.has(hex))colors.set(hex,[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255));
    return colors.get(hex);
  }

  /* ───────── 셰이더: 직교 투영 ───────── */
  function shader(kind,source){
    const result=gl.createShader(kind);
    gl.shaderSource(result,source);
    gl.compileShader(result);
    if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(result));
    return result;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`
    precision highp float;
    attribute vec3 aPosition,aNormal;
    uniform vec3 uAt,uSize,uEye,uRight,uUp,uForward;
    uniform vec2 uTurn,uLens;
    uniform float uPersp,uThick;
    varying vec3 vNormal,vLocal,vWorld;
    vec3 turn(vec3 v){return vec3(v.x*uTurn.x+v.z*uTurn.y,v.y,-v.x*uTurn.y+v.z*uTurn.x);}
    void main(){
      vLocal=aPosition;
      vWorld=turn(aPosition*uSize)+uAt;
      vNormal=normalize(turn(aNormal/uSize));
      vWorld+=vNormal*uThick;                                                    // 윤곽선: 법선 방향으로 부풀린 껍데기
      vec3 d=vWorld-uEye;
      float z=dot(d,uForward);
      if(uPersp>.5)gl_Position=vec4(dot(d,uRight)/uLens.x,dot(d,uUp)/uLens.y,1.00669*z-.60201,z);   // 원근: 가까움.3 ~ 멀리 90
      else gl_Position=vec4(dot(d,uRight)/uLens.x,dot(d,uUp)/uLens.y,z*.03-1.0,1.0);
    }`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec3 uColor,uEye;
    uniform float uKind,uMat,uThick;
    uniform vec3 uLamp0,uLamp1,uGrade;
    uniform vec4 uFog;
    uniform float uAO;
    varying vec3 vNormal,vLocal,vWorld;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float vnoise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    vec2 side2(vec3 p,vec3 n){return abs(n.y)>.5?p.xz:(abs(n.z)>.5?p.xy:p.zy);}
    void main(){
      if(uThick>0.){gl_FragColor=vec4(uColor,1.);return;}
      if(uKind>0.5&&uKind<1.5){
        float a=.30*(1.0-smoothstep(.45,1.0,max(abs(vLocal.x),abs(vLocal.z))));
        gl_FragColor=vec4(uColor,a);
      }else if(uKind>3.5){
        float a=.30*(1.0-smoothstep(.30,1.0,length(vLocal.xz)));
        gl_FragColor=vec4(uColor,a);
      }else if(uKind>2.5){
        // 창으로 들어온 빛: 비스듬히 기울어진 2×2 창살 모양, 창살 그림자가 사이에 비친다
        vec2 q=vec2(vLocal.x+vLocal.z*.32,vLocal.z);
        vec2 c=abs(fract((q*.5+.5)*2.)*2.-1.);
        float bars=max(smoothstep(.90,.99,c.x),smoothstep(.90,.99,c.y));
        float edge=1.-smoothstep(.86,1.,max(abs(q.x),abs(q.y)));
        float a=.50*edge*(1.-.92*bars)*(1.-.4*(vLocal.z*.5+.5));
        gl_FragColor=vec4(uColor,a);
      }else{
        vec3 n=normalize(vNormal);
        vec3 p=vWorld;
        vec3 albedo=uColor;float gloss=1.;
        // 재질: 1 바닥 널(결이 z축) · 4 가구 나무(결이 x축) · 2 천 · 5 누비 이불 · 3 회벽
        if(uMat>.5&&uMat<1.5||uMat>3.5&&uMat<4.5){
          bool floorGrain=uMat<2.;bool side=abs(n.y)<.5;
          float along=floorGrain?p.z:p.x;
          float across=floorGrain?p.x:(side?p.y:p.z);
          float warp=vnoise(vec2(across*2.2,along*.8))*3.2;
          float rings=sin(across*44.+warp)*.5+.5;
          float fine=vnoise(vec2(across*110.,along*2.5));
          albedo*=.92+.09*rings+.06*fine;
          if(floorGrain)albedo*=.97+.05*vnoise(vec2(p.x*3.,p.z*.6));   // 널마다 은은한 색 차이
        }else if(uMat>1.5&&uMat<2.5||uMat>4.5&&uMat<5.5){
          vec2 w=side2(p,n);
          float weave=sin(w.x*150.)*sin(w.y*150.);
          albedo*=.93+.05*weave+.04*(vnoise(w*70.)-.5);
          gloss=0.;
          if(uMat>4.5){                                              // 누비 이불: 마름모 바느질선과 도톰한 칸
            vec2 q=vec2(w.x+w.y,w.x-w.y)*1.5;
            float d=min(abs(fract(q.x)-.5),abs(fract(q.y)-.5));
            float seam=smoothstep(.0,.05,.5-d*1.0);
            albedo*=.80+.20*smoothstep(.03,.09,d);
            albedo*=1.+.07*(1.-abs(fract(q.x)-.5)*2.)*(1.-abs(fract(q.y)-.5)*2.);
          }
        }else if(uMat>5.5){                                          // 쌓인 눈: 옅은 결과 반짝임
          albedo*=.965+.04*vnoise(p.xz*8.)+.025*vnoise(p.xz*40.);
          albedo+=vec3(.10)*step(.992,hash(floor(p.xz*60.)));
          gloss=.5;
        }else if(uMat>2.5&&uMat<3.5){
          albedo*=.965+.05*vnoise(p.xy*12.)+.03*vnoise(p.xy*70.)-.01*sin(p.x*70.);
          gloss=.2;
        }
        vec3 key=normalize(vec3(-.48,1.0,.56));
        float sun=max(dot(n,key),0.);
        float rim=max(dot(n,normalize(vec3(.68,.40,-.94))),0.);
        float shine=pow(max(dot(n,normalize(key+normalize(uEye-vWorld))),0.),23.)*.07;
        // 그늘은 차갑고 빛이 닿는 면은 따뜻하게
        vec3 tone=albedo*(vec3(.55,.57,.65)+vec3(.52,.45,.32)*sun+.07*rim)+vec3(1.0,.93,.80)*shine*gloss;
        // 창으로 들어오는 아침빛
        vec3 L0=uLamp0-vWorld,L1=uLamp1-vWorld;
        float d0=length(L0),d1=length(L1);
        float f0=max(dot(n,L0/d0),0.)*1.7/(1.+d0*d0*.06),f1=max(dot(n,L1/d1),0.)*1.7/(1.+d1*d1*.06);
        tone+=albedo*vec3(.78,.86,.96)*(f0+f1)*.20;
        // 접촉 음영: 벽·가구 아랫면과 벽 가장자리 바닥
        if(n.y<.7)tone*=mix(.76,1.,smoothstep(0.,.6,vWorld.y));
        else if(vWorld.y<.08&&uAO>.5){
          float wd=min(min(vWorld.z+3.6,3.6-vWorld.z),5.-abs(vWorld.x));
          tone*=mix(.66,1.,smoothstep(0.,1.2,wd));
        }
        tone*=uGrade;
        if(uKind>1.5)tone=uColor;
        if(uMat<8.5)tone=mix(tone,uFog.rgb,1.-exp(-length(uEye-vWorld)*uFog.a));   // 먼 곳은 노을빛 안개 속으로
        gl_FragColor=vec4(tone,1.);
      }
    }`));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const names=['uMat','uLamp0','uLamp1','uAt','uSize','uEye','uRight','uUp','uForward','uTurn','uLens','uColor','uKind','uPersp','uGrade','uFog','uAO','uThick'];
  const u=Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));
  const aPosition=gl.getAttribLocation(program,'aPosition'),aNormal=gl.getAttribLocation(program,'aNormal');
  gl.enableVertexAttribArray(aPosition);
  gl.enableVertexAttribArray(aNormal);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  const buffers={};
  function mesh(name,points){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
    buffers[name]={buffer,count:points.length/6};
  }
  function tessellate(builder,faceCount){
    const data=[];
    for(let face=0;face<faceCount;face++){
      const {cols,rows,sample}=builder(face);
      for(let v=0;v<rows;v++)for(let w=0;w<cols;w++){
        for(const [x,y] of [[w,v],[w+1,v],[w+1,v+1],[w,v],[w+1,v+1],[w,v+1]])data.push(...sample(x,y));
      }
    }
    return data;
  }
  mesh('round',tessellate(face=>{
    const axis=Math.floor(face/2),sign=face%2?1:-1, values=[-1,-.96,-.87,-.7,-.4,.4,.7,.87,.96,1];
    return {cols:9,rows:9,sample(x,y){
      const v=[0,0,0];
      v[axis]=sign;
      v[(axis+1)%3]=values[x];v[(axis+2)%3]=values[y];
      const core=v.map(x=>clamp(x,-.8,.8)),n=normalize(sub(v,core));
      return [...core.map((x,i)=>x+n[i]*.2),...n];
    }};
  },6));
  mesh('orb',tessellate(()=>({cols:36,rows:22,sample(x,y){
    const lon=x*Math.PI*2/36,lat=y*Math.PI/22;
    const v=[Math.cos(lon)*Math.sin(lat),Math.cos(lat),Math.sin(lon)*Math.sin(lat)];
    return [...v,...v];
  }}),1));
  mesh('flat',[-1,0,-1,0,1,0,1,0,-1,0,1,0,1,0,1,0,1,0,-1,0,-1,0,1,0,1,0,1,0,1,0,-1,0,1,0,1,0]);

  /* ───────── 장면 구성 ───────── */
  let terrain=[],props=[],shadows=[],obstacles=[],lights=[],places=[],windows=[];
  let lamps=[0,2,-3.2,0,2,-3.2];
  const DEFAULT_BOUNDS={minX:-4.62,maxX:4.62,minZ:-3.22,maxZ:3.5};
  let curBounds=DEFAULT_BOUNDS,curExtra={};                    // 창빛을 내는 위치 두 곳
  const rooms={};
  const bed={x:3.0,z:-2.1};
  let curMat=0;                                   // 이후 add()로 만드는 물체의 재질
  function add(list,mesh,x,y,z,sx,sy,sz,color,yaw=0,kind=0){
    const item={mesh,at:[x,y,z],size:[sx,sy,sz],color:rgb(color),yaw,kind,mat:curMat};
    list.push(item);return item;
  }
  const block=(x,y,z,a,b,c,color,yaw=0)=>add(props,'round',x,y,z,a,b,c,color,yaw);
  const orb=(x,y,z,a,b,c,color,yaw=0)=>add(props,'orb',x,y,z,a,b,c,color,yaw);
  const glass=(x,y,z,a,b,c,color)=>add(props,'round',x,y,z,a,b,c,color,0,2);
  const shade=(x,z,sx,sz)=>{                       // 창빛은 왼쪽 앞에서 오므로 그림자는 오른쪽 뒤로 길게
    add(shadows,'flat',x+.24,.052,z-.1,sx*1.34,1,sz*1.34,'2a1b16',0,1);
    add(shadows,'flat',x+.04,.054,z+.02,sx*1.07,1,sz*1.07,'2a1b16',0,1);
  };
  const obstruction=(x,z,w,d)=>obstacles.push({x,z,w,d});

  const ROOM={w:5,d:3.6,wallH:3.0};            // 바닥 x∈[-5,5], z∈[-3.6,3.6]
  const wood='8a6648',woodLight='a97f58',wall='d6c3a6';

  const flat=(x,y,z,sx,sz,color)=>add(terrain,'flat',x,y,z,sx,1,sz,color);
  function newRoom(){terrain=[];props=[];shadows=[];obstacles=[];lights=[];places=[];windows=[];curMat=0;curBounds=DEFAULT_BOUNDS;curExtra={};}
  function finishRoom(name){
    for(const place of places){
      const button=document.createElement('button');
      button.type='button';button.className='marker';button.textContent=place.label;button.hidden=true;
      button.setAttribute('aria-label',place.label+' 살펴보기');
      button.addEventListener('click',()=>approach(place));
      $('#labels').append(button);
      place.button=button;
    }
    rooms[name]={terrain,props,shadows,obstacles,lights,places,windows,lamps,bounds:curBounds,...curExtra};
  }
  // 두 방이 같은 껍데기를 쓴다. gaps는 앞벽의 문 위치(x).
  function buildShell(gaps,opts={}){
    const wallC=opts.wall||wall;
  // 바닥: 세로 널마루
  add(terrain,'round',0,-.08,0,ROOM.w+.1,.05,ROOM.d+.1,'6f5039');
  curMat=1;
  const planks=opts.planks||['b88f66','c29c72','b58b61','be9669','b28860'];
  for(let i=0;i<10;i++){
    const cuts=[-ROOM.d,-1.9+((i*7)%5)*.32,.45+((i*3)%5)*.3,ROOM.d];
    for(let s=0;s<3;s++){
      const a=cuts[s],b=cuts[s+1];
      flat(-4.5+i,0,(a+b)/2,.478,(b-a)/2-.014,planks[(i*2+s*3)%5]);
    }
  }
  // 벽
  curMat=4;
  block(0,.55,-3.74,5.3,.55,.14,'a98767');
  curMat=3;
  block(0,2.07,-3.76,5.3,.93,.12,wallC);
  curMat=4;
  block(0,1.13,-3.62,5.3,.045,.05,'8f6c4e');
  block(0,3.02,-3.75,5.35,.06,.17,wood);
  curMat=3;
  for(const side of [-1,1]){
    block(side*5.16,1.3,0,.15,1.3,3.9,'cdb999');
    block(side*5.16,2.64,0,.19,.045,3.95,wood);
    block(side*5.16,.1,0,.19,.1,3.9,'8f6c4e');
  }
  curMat=4;
  for(const side of [-1,1])block(side*5.16,1.1,3.78,.2,1.1,.2,wood);   // 앞 기둥
    // 앞쪽 벽은 낮춰서 발밑과 출입구가 보이게
    const segs=[];let edge=-5;
    for(const g of [...gaps].sort((a,b)=>a-b)){segs.push([edge,g-.9]);edge=g+.9;}
    segs.push([edge,5]);
    curMat=4;
    for(const [a,b] of segs){
      if(b-a<.05)continue;
      const cx=(a+b)/2,hw=(b-a)/2;
      block(cx,.32,3.75,hw,.32,.14,'bda57f');
      block(cx,.66,3.75,hw+.05,.04,.17,wood);
      obstruction(cx,3.75,hw,.14);
    }
    for(const g of gaps){
      for(const side of [-1,1])block(g+side*.97,.72,3.75,.11,.72,.15,wood);   // 문틀
      block(g,.04,3.75,.9,.04,.16,'7a5c44');                                   // 문턱
    }
    add(terrain,'round',0,-.1,4.6,5.1,.04,.8,'7d6a58');                          // 문 바깥
  }

  function buildBedroom(name='bedroom'){
  newRoom();
  buildShell([0]);
  // 러그: 침대 옆, 방 가운데
  curMat=2;
  flat(1.2,.02,-1.75,.75,1.25,'94766b');
  flat(1.2,.03,-1.75,.64,1.14,'b99d8e');
  flat(-.7,.02,.9,1.9,1.25,'8d7a76');
  flat(-.7,.03,.9,1.76,1.11,'a89a93');
  for(let i=0;i<6;i++)flat(-.7-1.3+i*.52,.04,.9,.03,.95,'c9b9ac');
  flat(0,.02,3.18,.72,.32,'6d6a58');

  // 뒷벽 창문 두 개와 눈 내리는 바깥
  windows=[{x:-3.55,h:.86,top:2.44,bottom:1.32},{x:3.0,h:.86,top:2.44,bottom:1.32}];
  lamps=[-3.55,2.0,-3.2,3.0,2.0,-3.2];
  for(const w of windows){
    block(w.x,2.0,-3.62,1.0,.74,.06,wood);
    glass(w.x,2.1,-3.58,.86,.34,.05,'b9cfdd');
    glass(w.x,1.52,-3.58,.86,.2,.05,'e3ecf1');
    block(w.x,2.0,-3.54,.045,.72,.03,wood);
    block(w.x,1.9,-3.54,.9,.04,.03,wood);
    block(w.x,1.28,-3.52,1.08,.05,.14,'a98767');
    orb(w.x-.35,1.36,-3.5,.3,.07,.1,'f3f4f1');orb(w.x+.28,1.35,-3.5,.38,.065,.09,'eef1f0');
    for(const s of [-1,1])block(w.x+s*1.18,1.95,-3.52,.16,.82,.06,'bd8790');
    block(w.x,2.8,-3.5,1.35,.045,.07,wood);
  }
  // 창으로 들어온 빛: 바닥과 이불 위에 따뜻한 자국
  add(lights,'flat',-2.55,.07,-.6,.9,1,1.55,'ffe2a6',0,3);
  add(lights,'flat',3.45,.97,-1.35,.7,1,1.0,'ffe2a6',0,3);
  // 달력(서랍장 위 벽)
  curMat=0;
  const calendar={x:-.4,y:2.04,z:-3.5};
  block(calendar.x,calendar.y,calendar.z,.46,.56,.03,'f3ead6');
  block(calendar.x,calendar.y+.46,calendar.z+.02,.46,.13,.03,'b6554c');
  orb(calendar.x,calendar.y+.58,calendar.z+.05,.04,.04,.03,'6b4a3b');
  for(let r=0;r<5;r++)for(let c=0;c<7;c++){
    const day=r*7+c-2+1;                          // 12월 1일은 화요일 (firstWeekday 2)
    if(day<1||day>31)continue;
    const x=calendar.x-.34+c*.113,y=calendar.y+.22-r*.12;
    const mark=day===8||day===15;
    if(mark)block(x,y,calendar.z+.026,.046,.046,.012,day===8?'e0a3a8':'9ab08e');
    else block(x,y,calendar.z+.022,.022,.022,.008,'a89887');
  }
  block(calendar.x,calendar.y-.5,calendar.z+.02,.4,.02,.02,'c7baa3');

  /* 침대 (오른쪽 뒤) */
  curMat=4;
  shade(bed.x,bed.z,1.15,1.5);
  obstruction(bed.x,bed.z,1.1,1.45);
  block(bed.x,.3,bed.z,1.12,.24,1.48,'7f5a3c');
  curMat=2;
  block(bed.x,.62,bed.z,1.02,.12,1.38,'e9e0d1');
  curMat=4;
  block(bed.x,1.1,-3.45,1.16,.66,.09,'8a6446');
  block(bed.x,1.52,-3.45,1.2,.06,.11,'9a7352');
  for(const s of [-1,1]){orb(bed.x+s*1.1,1.62,-3.45,.14,.14,.14,'9a7352');}
  block(bed.x,.62,-.65,1.16,.38,.08,'8a6446');
  for(const s of [-1,1])block(bed.x+s*1.1,.5,-.65,.1,.5,.1,'7f5a3c');
  curMat=2;
  block(bed.x,.88,-3.0,.62,.13,.3,'f2eadf');
  const slippers=[[1.52,-1.45],[1.58,-1.95]];
  for(const [x,z] of slippers){
    shade(x,z,.2,.28);
    orb(x,.07,z,.15,.07,.27,'a85f5d');orb(x,.11,z+.06,.12,.05,.15,'c98a84');
  }

  /* 낮은 나무 탁자 (왼쪽 뒤) + 다이얼 전화기, 시집 */
  curMat=4;
  const table={x:-3.55,z:-2.7};
  shade(table.x,table.z,1.0,.55);
  obstruction(table.x,table.z,.9,.5);
  block(table.x,.6,table.z,.9,.06,.5,woodLight);
  for(const sx of [-1,1])for(const sz of [-1,1])block(table.x+sx*.78,.3,table.z+sz*.36,.07,.3,.07,wood);
  block(table.x,.32,table.z,.82,.03,.42,'8f6a47');
  // 전화기
  curMat=0;
  const ph={x:-3.95,z:-2.7};
  block(ph.x,.74,ph.z,.34,.09,.26,'d9cdb6');
  block(ph.x,.84,ph.z+.02,.22,.04,.16,'cfc2aa');
  orb(ph.x,.9,ph.z+.07,.13,.02,.11,'8b5a45');
  for(let i=0;i<6;i++){const a=i*Math.PI/3;orb(ph.x+Math.cos(a)*.08,.92,ph.z+.07+Math.sin(a)*.065,.018,.01,.018,'e8dcc2');}
  block(ph.x,.97,ph.z-.1,.32,.04,.06,'7a4a3a');
  for(const s of [-1,1])orb(ph.x+s*.3,.95,ph.z-.1,.08,.07,.07,'7a4a3a');
  // 시집
  curMat=2;
  const poem={x:-3.05,z:-2.7};
  block(poem.x,.69,poem.z,.2,.035,.28,'6f8a78',.15);
  block(poem.x+.01,.72,poem.z,.17,.015,.25,'f1ead9',.15);
  block(poem.x-.1,.7,poem.z-.03,.012,.034,.27,'526d5f',.15);
  orb(poem.x+.19,.69,poem.z+.2,.025,.01,.12,'c9605e',.15);

  /* 서랍장 (뒷벽 가운데) + 라디오 */
  curMat=4;
  const dresser={x:-.4,z:-3.06};
  shade(dresser.x,dresser.z,1.02,.52);
  obstruction(dresser.x,dresser.z,1.0,.5);
  block(dresser.x,.63,dresser.z,1.0,.63,.5,'94704f');
  block(dresser.x,1.29,dresser.z+.02,1.06,.05,.53,'b08560');
  block(dresser.x,.04,dresser.z+.02,.94,.04,.47,'6f5039');
  for(const sx of [-1,1])for(let r=0;r<3;r++){
    const x=dresser.x+sx*.49,y=.28+r*.34;
    block(x,y,dresser.z+.5,.44,.15,.03,'a67f5a');
    block(x,y,dresser.z+.52,.40,.12,.012,'a97f58');
    orb(x,y,dresser.z+.555,.045,.045,.03,'4d3a2d');
  }
  block(dresser.x,.63,dresser.z+.52,.012,.6,.01,'6b4c36');
  // 라디오
  const radio={x:.12,z:-3.12};
  block(radio.x,1.52,radio.z,.36,.18,.14,'7a4d39');
  block(radio.x-.1,1.5,radio.z+.15,.15,.12,.015,'3d302a');
  for(let i=0;i<4;i++)block(radio.x-.1,1.44+i*.055,radio.z+.165,.14,.006,.006,'6f5b4c');
  block(radio.x+.2,1.58,radio.z+.15,.09,.045,.015,'c9b58c');
  orb(radio.x+.2,1.46,radio.z+.16,.05,.05,.02,'e3d3a8');
  block(radio.x+.3,1.9,radio.z-.04,.012,.3,.012,'b9b4aa',-.15);
  // 서랍장 위 작은 액자
  block(-1.0,1.47,-3.2,.15,.15,.02,'8a6446');block(-1.0,1.47,-3.185,.12,.12,.01,'cdd9d6');

  /* 화분 (서랍장 왼쪽 바닥) */
  curMat=0;
  const pot={x:-2.05,z:-2.95};
  shade(pot.x,pot.z,.42,.42);
  obstruction(pot.x,pot.z,.3,.3);
  orb(pot.x,.26,pot.z,.28,.26,.28,'b36e4f');
  block(pot.x,.5,pot.z,.31,.045,.31,'c27f5d');
  orb(pot.x,.54,pot.z,.25,.04,.25,'5e4a39');
  for(const [dx,dy,dz,w] of [[-.18,.82,.05,.18],[.17,.92,-.06,.2],[.02,1.07,.04,.21],[-.07,.95,-.17,.17],[.1,.78,.12,.15]]){
    orb(pot.x+dx*.5,(dy+.54)/2,pot.z+dz*.5,.03,(dy-.52)/2,.03,'6f8466');
    orb(pot.x+dx,dy,pot.z+dz,w,.06,w*.75,'86a07a',dx*2);
  }
  orb(pot.x+.02,1.2,pot.z+.04,.05,.07,.05,'d9a0a0');          // 아직 안 핀 꽃망울

  // 가운데 낮은 바구니, 문 옆 신발
  curMat=2;
  const basket={x:-4.2,z:2.8};
  shade(basket.x,basket.z,.5,.5);obstruction(basket.x,basket.z,.42,.42);
  orb(basket.x,.28,basket.z,.42,.28,.42,'b99562');
  block(basket.x,.52,basket.z,.43,.04,.43,'a07e4e');
  orb(basket.x+.05,.6,basket.z,.3,.12,.26,'b2a89c');

  // 방 곳곳의 눈빛: 창으로 들어온 빛 알갱이는 따로 두지 않는다.

  /* ───────── 상호작용 대상 ───────── */
  curMat=0;
  places=[
    {id:'plant',label:'화분',x:pot.x,y:1.25,z:pot.z,px:pot.x,pz:-2.0,
      pages:['아직 안 피었네.','하루가 다르게 자라는 걸 보니 우리 손주들 어릴 때가 생각나네.',
        '그때도 하루하루 우리 손주들 얼마나 컸나 들여다보는 재미가 있었는데…','내일은 또 얼마나 자라 있으려나.'].map(text=>({title:'나',text}))},
    {id:'calendar',label:'달력',x:calendar.x,y:calendar.y+.75,z:calendar.z,px:calendar.x,pz:-2.0,
      pages:[{title:'나',text:'12월 달력이네. 8일에 「고등학교 친구들 만나는 날」이라고 적어 뒀구나. 오늘이었지.'},
        {title:'나',text:'그리고 다음 주에는 손주들이 온다고 했지? 15일 칸에 「손주들 오는 날」이 적혀 있다.'}]},
    {id:'door',label:'방문',x:0,y:1.0,z:3.7,px:0,pz:3.0,range:1.15,door:true,gx:0,
      go:{room:'living',x:3.0,z:3.0,angle:Math.PI}}
  ];
  if(name==='travel'||name==='morning'||name==='back'){                                  // 늦은 오후의 침실: 아침의 사물은 빼고 바닥에 여행 가방
    const door=places.find(p=>p.id==='door');door.go={room:'home',x:3.0,z:3.0,angle:Math.PI};
    curMat=0;
    const bag={x:-.7,z:.9};
    shade(bag.x,bag.z,.75,.5);obstruction(bag.x,bag.z,1.0,.6);
    block(bag.x,.24,bag.z,.5,.2,.34,'9b6b4f');
    block(bag.x,.46,bag.z,.16,.02,.025,'5e3f2f');
    for(const dx of [-.25,.25])block(bag.x+dx,.24,bag.z,.025,.21,.345,'6a4533');
    for(const dx of [-.25,.25])orb(bag.x+dx,.34,bag.z+.35,.03,.03,.015,'d8c08a');
    places=[door,{id:'bag',label:'여행 가방',x:bag.x,y:.8,z:bag.z,px:bag.x,pz:1.75,range:1.1,action:()=>openPacking()}];
    if(name==='back'){
      places=[door];door.go={room:'kitchen',x:0,z:2.6,angle:Math.PI};
      curExtra={grade:[1.06,1.0,.92],enter:()=>say([
        L('','(전화벨이 울린다.)'),
        L('손주','할머니! 뭐 하고 있어?'),
        L('나','할머니 이제 막 집에 들어와서 쉬고있어~. 우리 강아지 왜 전화했어?'),
        L('손주','우리 오늘 저녁 먹으러 가잖아! 이따 봐!'),
        L('나','어머, 맞다! 오늘이었지?'),
        L('나','그래그래, 조심해서 와.'),
        L('','(손주가 오는 날을 깜빡했다!! 맛있는걸 잔뜩해주려고 재료도 준비해놨다!)'),
        L('나','여행 다녀오느라 깜빡했네.'),
        L('나','얼른 애들이 좋아하는 음식부터 준비해야겠다.'),
        L('','(손주와 가족들을 맞을 준비를 하자. 방문을 클릭하여 밖으로 나가자.)')],
        ()=>{visited.add('familyCall');updateHint();})};
    }
    if(name==='morning'){
      places=[door];door.go={room:'trip',x:3.0,z:3.0,angle:Math.PI};
      add(lights,'flat',-2.55,.07,-.6,1.25,1,1.7,'fff0c8',0,3);
      curExtra={grade:[1.08,1.05,.97]};
    }
  }
  finishRoom(name);
  }

  /* ───────── 거실 ───────── */
  const L=(title,text)=>({title,text});
  const outfitThoughts={
    blouse:'친구들을 만나는 날이니 조금 화사하게 입어볼까?',
    cardigan:'이 옷은 편하기도 하고 색깔도 참 마음에 들어.',
    coat:'오늘은 이 코트를 입으면 멋스럽겠네.'
  };
  const OUTFIT_COLORS={                                    // 고른 옷에 맞춰 할머니의 상의 색이 바뀐다
    blouse:['a4766f','c09589','b88b80','b5857a'],
    cardigan:['5f684a','777d57','6b7150','6f7552'],
    coat:['947d5e','b49a75','a68e6b','a38b69']
  };
  function buildLiving(name='living'){
    newRoom();
    buildShell([-3,3]);
    const sofa={x:0,z:-2.95};
    // 러그와 두 문 앞 발판
    curMat=2;
    flat(0,.02,.5,2.4,1.35,'8a746c');flat(0,.03,.5,2.24,1.2,'b5a08f');
    for(let i=0;i<7;i++)flat(-1.8+i*.6,.04,.5,.03,1.05,'d3c0aa');
    flat(-3,.02,3.18,.72,.32,'6d6a58');flat(3,.02,3.18,.72,.32,'7a6a58');
    // 큰 창(눈 내리는 바깥)
    curMat=4;
    windows=[{x:0,h:1.3,top:2.62,bottom:1.42}];
    lamps=[-1.0,2.0,-3.2,1.0,2.0,-3.2];
    block(0,2.05,-3.62,1.45,.82,.06,wood);
    glass(0,2.2,-3.58,1.3,.4,.05,'b9cfdd');
    glass(0,1.6,-3.58,1.3,.2,.05,'e3ecf1');
    for(const x of [-.43,.43])block(x,2.05,-3.54,.045,.8,.03,wood);
    block(0,1.92,-3.54,1.34,.04,.03,wood);
    block(0,1.28,-3.52,1.56,.05,.14,'a98767');
    orb(-.5,1.36,-3.5,.4,.07,.1,'f3f4f1');orb(.45,1.35,-3.5,.5,.065,.09,'eef1f0');
    for(const sd of [-1,1])block(sd*1.7,1.95,-3.52,.18,.9,.06,'c49a8a');
    block(0,2.92,-3.5,1.7,.045,.07,wood);
    add(lights,'flat',-.4,.07,-.2,1.25,1,1.7,'ffe2a6',0,3);

    // 소파
    curMat=2;
    shade(sofa.x,sofa.z,1.62,.75);obstruction(sofa.x,sofa.z,1.55,.7);
    block(0,.36,-2.9,1.5,.3,.56,'8f5d4f');
    block(-.75,.68,-2.72,.7,.1,.46,'b57c68');block(.75,.68,-2.72,.7,.1,.46,'b57c68');
    block(-.75,1.05,-3.22,.7,.32,.13,'a5705d');block(.75,1.05,-3.22,.7,.32,.13,'a5705d');
    for(const sd of [-1,1])block(sd*1.58,.66,-2.9,.14,.38,.58,'8f5d4f');
    // 남편: 소파 왼쪽 자리에서 신문을 펼쳐 읽는다
    curMat=0;
    const hx=-.75;
    block(hx,.82,-2.95,.36,.34,.28,'7f8fa0');
    orb(hx,1.15,-2.97,.36,.4,.24,'7f8fa0');
    for(const sd of [-1,1]){
      block(hx+sd*.2,.9,-2.5,.15,.12,.42,'5b5e63');
      orb(hx+sd*.2,.5,-2.12,.14,.4,.14,'5b5e63');
      block(hx+sd*.2,.1,-2.0,.15,.06,.22,'4b3f38');
      orb(hx+sd*.4,1.02,-2.65,.1,.1,.3,'7f8fa0');
    }
    orb(hx,1.68,-2.95,.25,.27,.24,'dfae8c');
    orb(hx,1.84,-3.0,.26,.16,.24,'bdb8ae');
    block(hx-.1,1.68,-2.74,.08,.04,.012,'3a3330');block(hx+.1,1.68,-2.74,.08,.04,.012,'3a3330');
    block(hx,1.68,-2.74,.025,.012,.012,'3a3330');
    block(hx,1.1,-2.55,.46,.3,.02,'eee6d2');
    for(let r=0;r<5;r++){block(hx-.2,.97+r*.1,-2.53,.14,.012,.01,'8d8678');block(hx+.2,.97+r*.1,-2.53,.14,.012,.01,'8d8678');}
    block(hx,1.1,-2.53,.008,.3,.01,'bdb6a2');

    // 낮은 TV장과 오래된 컬러 TV
    curMat=4;
    const tv={x:-3.6,z:-3.2};
    shade(tv.x,tv.z,1.05,.44);obstruction(tv.x,tv.z,1.0,.4);
    block(tv.x,.34,tv.z,1.0,.34,.38,'94704f');
    block(tv.x,.7,tv.z,1.05,.04,.42,'b08560');
    for(const sd of [-1,1])block(tv.x+sd*.5,.33,tv.z+.38,.4,.26,.012,'a67f5a');
    block(tv.x,1.19,tv.z-.02,.62,.46,.32,'6f4d37');
    glass(tv.x-.07,1.2,tv.z+.31,.48,.36,.02,'394848');
    block(tv.x-.22,1.34,tv.z+.33,.16,.035,.008,'7d908c');
    block(tv.x+.55,1.2,tv.z+.31,.07,.36,.02,'4f3a2a');
    orb(tv.x+.55,1.33,tv.z+.34,.035,.035,.025,'c9b58c');orb(tv.x+.55,1.2,tv.z+.34,.035,.035,.025,'c9b58c');
    block(tv.x+.2,1.78,tv.z-.1,.01,.3,.01,'b9b4aa',.35);block(tv.x+.5,1.78,tv.z-.1,.01,.3,.01,'b9b4aa',-.35);

    // 전신거울과 옷걸이
    const mirror={x:2.45,z:-3.5};
    block(mirror.x,1.5,-3.56,.52,1.12,.05,'8a6648');
    glass(mirror.x,1.5,-3.52,.44,1.04,.03,'b7ccd2');
    block(mirror.x-.12,1.62,-3.49,.05,.7,.01,'dce8ea');block(mirror.x+.06,1.35,-3.49,.025,.55,.01,'dce8ea');
    block(mirror.x,.2,-3.3,.5,.04,.28,'7a5c44');
    obstruction(mirror.x,-3.35,.5,.25);
    const rack={x:4.05,z:-3.45};
    block(rack.x,2.28,rack.z,.8,.045,.05,wood);
    block(rack.x-.75,2.0,-3.55,.04,.3,.03,wood);block(rack.x+.75,2.0,-3.55,.04,.3,.03,wood);
    obstruction(rack.x,-3.4,.85,.2);
    const garments=[
      {id:'blouse',x:rack.x-.5,top:'c09589',mid:'a4766f',trim:'eed1b4',len:.62},
      {id:'cardigan',x:rack.x,top:'777d57',mid:'5f684a',trim:'b3a477',len:.68},
      {id:'coat',x:rack.x+.5,top:'b49a75',mid:'947d5e',trim:'694f3c',len:.88}
    ];
    for(const g of garments){
      const start=props.length;
      block(g.x,2.2,-3.46,.015,.05,.015,'5c4a3c');
      block(g.x,2.1,-3.46,.2,.025,.03,'8a6648');
      const cy=2.1-g.len/2-.03;
      block(g.x,cy,-3.45,.2,g.len/2,.05,g.top);
      orb(g.x-.26,cy+.1,-3.44,.07,g.len*.4,.05,g.mid);orb(g.x+.26,cy+.1,-3.44,.07,g.len*.4,.05,g.mid);
      if(g.id==='blouse')for(let i=0;i<9;i++)orb(g.x-.14+(i%3)*.14,cy+.2-Math.floor(i/3)*.2,-3.4,.028,.028,.012,g.trim);
      if(g.id==='cardigan'){block(g.x,cy,-3.4,.006,g.len/2,.01,g.mid);for(let i=0;i<4;i++)orb(g.x+.06,cy+.18-i*.12,-3.4,.02,.02,.012,g.trim);}
      if(g.id==='coat'){block(g.x-.1,2.0,-3.41,.06,.1,.012,g.mid,.4);block(g.x+.1,2.0,-3.41,.06,.1,.012,g.mid,-.4);block(g.x,cy,-3.4,.006,g.len/2,.01,g.mid);for(let i=0;i<3;i++)orb(g.x+.07,cy+.25-i*.22,-3.4,.022,.022,.012,g.trim);}
      for(let i=start;i<props.length;i++)props[i].tag=g.id;
    }

    // 현관 쪽: 가방과 신발
    curMat=2;
    shade(-4.35,2.5,.4,.4);
    orb(-4.35,.28,2.5,.28,.26,.2,'b49a75');block(-4.35,.62,2.5,.2,.025,.015,'8a6648');
    curMat=0;
    for(const dz of [0,.22]){shade(-4.35,3.15+dz,.2,.18);orb(-4.35,.1,3.15+dz,.15,.09,.26,'5f5a52');orb(-4.35,.14,3.1+dz,.11,.05,.14,'756f65');}
    // 소파 옆 스탠드
    const lamp={x:-2.1,z:-3.1};
    shade(lamp.x,lamp.z,.3,.3);obstruction(lamp.x,lamp.z,.22,.22);
    block(lamp.x,.04,lamp.z,.2,.04,.2,'6f5039');block(lamp.x,.9,lamp.z,.03,.9,.03,'8a6648');
    add(props,'orb',lamp.x,1.95,lamp.z,.32,.24,.32,'f5e0b0',0,2);

    places=[
      {id:'husband',label:'남편',x:hx,y:2.4,z:-2.9,px:hx,pz:-1.7,
        pages:[L('남편','잘 잤어? 오늘 친구들 만나러 간다고 했지?'),L('나','응. 오랜만에 만나는 거라 조금 일찍 나가려고.'),
          L('남편','재미있게 놀다 와. 사랑해.'),L('나','갑자기 무슨 사랑한다는 소리야...'),
          L('','(젊었을 때처럼 가슴이 뛰지는 않지만 여전히 사랑한다는 말을 들으면 기분이 좋다.)'),L('','(기분좋네 ㅎㅎ....)')]},
      {id:'tv',label:'TV',x:tv.x,y:2.0,z:tv.z,px:tv.x,pz:-2.15,
        pages:[L('나','이 티비 설치할 때도 참 설렜었는데… 그 당시엔 너무너무 신기했던 컬러 테레비…'),
          L('','(마찬가지로 더 이상 감흥이 없는 물건이다. 오래된 만큼 먼지도 많이 쌓였다.)')]},
      {id:'mirror',label:'전신거울',x:mirror.x,y:2.7,z:mirror.z,px:mirror.x,pz:-2.35,
        pages:[L('나','오늘은 오랜만에 친구들을 만나는 날이니까...'),L('나','평소보다 조금 꾸며볼까?')]},
      {id:'outfit',label:'옷걸이',x:rack.x,y:2.5,z:rack.z,px:rack.x,pz:-2.35,action:()=>openOutfit()},
      {id:'bedroomDoor',label:'침실 문',x:3,y:1.0,z:3.7,px:3,pz:3.0,range:1.15,door:true,gx:3,
        go:{room:'bedroom',x:0,z:3.0,angle:Math.PI}},
      {id:'entrance',label:'현관문',x:-3,y:1.0,z:3.7,px:-3,pz:3.0,range:1.15,door:true,gx:-3,
        go:()=>outfit?{room:'street',x:5.3,z:-1.45,angle:0}:null,
        pages:[L('','(나가기 전에 외출복을 골라야겠다. 옷걸이를 살펴볼까?)')]}
    ];
    if(name==='home'){                                   // 귀가 후: 아침의 사물·대사는 반복하지 않는다
      places=places.filter(p=>p.id==='husband'||p.id==='bedroomDoor');
      places.find(p=>p.id==='husband').pages=[L('남편','따뜻하게 잘 챙겨서 다녀와.')];
      places.find(p=>p.id==='bedroomDoor').go={room:'travel',x:0,z:3.0,angle:Math.PI};
      curExtra={enter:()=>say([L('남편','친구들은 잘 만나고 왔어?'),L('나','응, 재미있었어.'),L('나','그런데 나 이번에 혼자 여행 좀 다녀올까 해.'),
        L('남편','그래? 어디로 가려고?'),L('나','차박 한번 해보려고. 바람도 쐬고 기분 전환도 할 겸.'),L('남편','좋지. 따뜻하게 잘 챙겨서 다녀와.')],
        ()=>{visited.add('tripTalk');updateHint();})};
    }
    if(name==='return'){                                 // 여행에서 돌아온 직후
      places=places.filter(p=>p.id==='husband'||p.id==='bedroomDoor');
      places.find(p=>p.id==='husband').pages=[L('남편','고생했어. 좀 쉬어.')];
      places.find(p=>p.id==='bedroomDoor').go={room:'back',x:-.7,z:1.9,angle:0};
      curExtra={grade:[1.06,1.0,.92],enter:()=>say([L('나','다녀왔어요.'),L('남편','어서 와. 바닷바람 쐬니까 좋았어?'),L('나','응, 아주 좋았어.')],()=>{visited.add('returnTalk');updateHint();})};
    }
    if(name==='quiet'){                                  // 가족이 떠난 뒤
      places=places.filter(p=>p.id==='husband');
      places[0].pages=[L('남편','다음에 애들 오면 같이 여행이라도 가자.')];
      curExtra={grade:[.96,.94,.92],enter:()=>{
        tones(Array.from({length:14},(_,i)=>[i%2===0?1420:1190,i*.245+.3,.045,.029]));
        say([L('나','집이 또 조용해졌네.'),L('나','그래도 오늘 참 좋았다.'),L('나','다음에는 또 언제 오려나.'),
          L('남편','다음에 애들 오면 같이 여행이라도 가자.'),L('나','그래, 그러자.'),
          {title:'실험판 안내',text:'여기까지가 이번 실험판이에요. 감정도감 수집과 인터뷰 장면은 아직 들어가지 않았어요.',restart:true}]);
      }};
    }
    if(name==='wait'){                                   // 저녁: 가족을 기다린다
      places=places.filter(p=>p.id==='husband');
      places[0].pages=[L('남편','아까 출발했다고 연락 왔어. 곧 오겠지.')];
      places.push({id:'welcome',label:'현관문 열기',x:-3,y:1.0,z:3.7,px:-3,pz:3.0,range:1.15,gone:()=>!visited.has('bell')||visited.has('welcomed'),action:()=>welcomeFamily()});
      curExtra={grade:[1.0,.96,.9],enter:()=>say([L('나','여보, 애들 아직 안 왔어?'),L('남편','아까 출발했다고 연락 왔어. 곧 오겠지.'),L('나','빨리 보고 싶네. 얼마나 컸으려나.')],()=>waitForBell())};
    }
    if(name==='trip'){                                   // 다음 날 아침: 출발 인사
      places=places.filter(p=>p.id==='husband'||p.id==='entrance'||p.id==='bedroomDoor');
      places.find(p=>p.id==='husband').pages=[L('남편','운전 조심하고, 도착하면 연락해.')];
      places.find(p=>p.id==='bedroomDoor').go={room:'morning',x:0,z:3.0,angle:Math.PI};
      const ex=places.find(p=>p.id==='entrance');ex.go={room:'driveway',x:4.6,z:-1.45,angle:0};ex.label='현관문';
      curExtra={grade:[1.08,1.05,.97],enter:()=>say([L('남편','준비는 다 했어?'),L('나','응. 이제 출발하려고.'),
        L('남편','운전 조심하고, 도착하면 연락해.'),L('나','알겠어. 다녀올게!')],()=>{visited.add('tripBye');updateHint();})};
    }
    finishRoom(name);
  }

  /* ───────── 골목(첫눈) ───────── */
  function house(x,o){
    const w=1.7,z0=-3.3;
    shade(x,z0+.2,w+.15,1.15);obstruction(x,z0,w+.1,.9);
    curMat=3;
    block(x,.2,z0,w+.1,.2,.95,'8d7f70');
    block(x,1.25,z0,w,1.05,.9,o.wall);
    block(x,2.32,-2.42,w+.05,.05,.04,o.trim);
    // 현관문
    const dx=o.doorX;
    curMat=4;
    block(x+dx,.84,-2.4,.4,.66,.05,o.frame);
    block(x+dx,.82,-2.36,.32,.6,.04,o.door);
    orb(x+dx+.2,.8,-2.32,.03,.03,.03,'e2c27a');
    block(x+dx,.08,-2.16,.55,.08,.2,'b7aea0');
    // 불 켜진 창
    for(const wx of o.windows){
      block(x+wx,1.55,-2.4,.46,.4,.05,o.frame);
      glass(x+wx,1.55,-2.36,.38,.32,.03,'f6d595');
      block(x+wx,1.55,-2.33,.02,.32,.02,o.frame);block(x+wx,1.55,-2.33,.38,.02,.02,o.frame);
      block(x+wx,1.15,-2.3,.5,.04,.1,'e9e3d6');
    }
    if(o.awning){for(let i=0;i<8;i++)block(x+dx-.8+i*.2,1.55,-2.18,.1,.05,.34,i%2?'f1e5cd':'b6554c');}
    // 지붕: 앞쪽·뒤쪽 경사를 층층이 쌓는다
    curMat=0;
    for(const side of [1,-1])for(let r=0;r<5;r++){
      const zz=-3.3+side*(.95-r*.2),yy=2.4+r*.2;
      block(x,yy,zz,w+.45,.1,.22,r%2?o.roof:o.roofLight);
      block(x,yy+.09,zz,w+.4,.05,.18,'eef0ec');
    }
    block(x,3.42,-3.3,w+.4,.07,.14,'f2f3ef');
    if(o.chimney){block(x+1.0,3.5,-3.7,.2,.55,.2,'8d5a46');block(x+1.0,4.0,-3.7,.24,.05,.24,'eef0ec');}
  }
  function pine(x,z,k=1){
    shade(x,z,.6*k,.6*k);obstruction(x,z,.35*k,.35*k);
    curMat=0;
    block(x,.5*k,z,.16*k,.5*k,.16*k,'6f5039');
    for(const [y,r] of [[.9,.9],[1.5,.72],[2.05,.5],[2.45,.3]]){
      orb(x,y*k,z,r*k,.42*k,r*.9*k,'5f7a66');
      orb(x,(y+.2)*k,z-.05*k,r*.8*k,.17*k,r*.7*k,'eef0ec');
    }
  }
  function lantern(x,z){
    shade(x,z,.25,.25);obstruction(x,z,.15,.15);
    curMat=4;
    block(x,.55,z,.07,.55,.07,'6a5a4c');
    add(props,'round',x,1.3,z,.17,.17,.17,'f6d595',0,2);
    block(x,1.52,z,.24,.06,.24,'5f564b');
    orb(x,1.6,z,.17,.08,.17,'eef0ec');
  }
  function buildStreet(){
    newRoom();
    curBounds={minX:-7.0,maxX:7.0,minZ:-3.2,maxZ:3.5};
    lamps=[0,60,0,0,60,0];
    curExtra={outdoor:true,
      enter:()=>{if(!visited.has('firstSnow'))say([L('나','어머, 눈이 오네?'),L('나','올해 첫눈인가?'),L('나','친구들 만나러 가는 날에 첫눈이라니... 괜히 기분이 좋아지네.')],()=>visited.add('firstSnow'));}};
    curMat=0;
    add(terrain,'round',0,-.12,0,12,.08,8,'8c98a0');
    curMat=6;
    flat(0,0,0,12,8,'e8edf0');
    // 골목길: 다진 눈길과 두 집으로 이어지는 길
    curMat=6;
    flat(0,.012,.55,8.5,.85,'d6d2ca');
    flat(5.3,.012,-1.0,.55,1.2,'d6d2ca');flat(-5.3,.012,-1.0,.55,1.2,'d6d2ca');
    for(let i=0;i<14;i++)flat(-6.4+i*.98,.02,.55+(i%2?.2:-.2),.28,.22,i%2?'c4beb4':'cdc8be');
    house(5.3,{wall:'b9684f',roof:'515f67',roofLight:'5f6e75',frame:'e9e3d6',door:'5b7a63',doorX:0,windows:[-1.0,1.0],trim:'8d5a46',chimney:true});
    house(-5.3,{wall:'d9c4a0',roof:'7a4f3f',roofLight:'8a5b49',frame:'8a6648',door:'a97f58',doorX:0,windows:[-1.05,1.05],trim:'b6554c',awning:true});
    pine(-.6,-3.5,1.15);pine(1.5,-3.9,.85);pine(7.7,-1.2,1.1);pine(-7.6,-1.0,1.0);pine(-7.6,2.7,.9);pine(7.7,2.9,1.0);pine(-.9,3.3,.8);
    lantern(-2.7,-.55);lantern(2.7,-.55);lantern(0.3,1.75);
    // 낮은 눈 담장과 벤치(눈 덮임)
    curMat=0;
    block(-2.6,.3,2.8,1.3,.3,.18,'a49885');block(-2.6,.62,2.8,1.35,.06,.2,'eef0ec');obstruction(-2.6,2.8,1.35,.18);
    block(3.0,.3,2.8,1.3,.3,.18,'a49885');block(3.0,.62,2.8,1.35,.06,.2,'eef0ec');obstruction(3.0,2.8,1.35,.18);
    places=[
      {id:'homeDoor',label:'우리 집 현관',x:5.3,y:1.5,z:-2.4,px:5.3,pz:-1.95,range:1.3,touch:true,
        go:{room:'living',x:-3,z:3.0,angle:Math.PI}},
      {id:'cafeDoor',label:'골목 끝 카페',x:-5.3,y:1.5,z:-2.4,px:-5.3,pz:-1.95,range:1.3,touch:true,
        go:{room:'cafe',x:0,z:3.0,angle:Math.PI}}
    ];
    finishRoom('street');
  }

  /* ───────── 카페 ───────── */
  const chair=(x,z,yaw,col='8a6648')=>{
    const fx=Math.sin(yaw),fz=Math.cos(yaw);
    shade(x,z,.34,.34);
    curMat=4;
    block(x,.55,z,.27,.06,.27,col,yaw);
    for(const sx of [-1,1])for(const sz of [-1,1])block(x+(sx*.2)*Math.cos(yaw)+(sz*.2)*fx,.26,z-(sx*.2)*Math.sin(yaw)+(sz*.2)*fz,.03,.26,.03,'6f5039');
    block(x-fx*.26,.88,z-fz*.26,.27,.28,.03,col,yaw);
  };
  const cup=(x,z)=>{orb(x,.86,z,.1,.06,.1,'f4efe4');orb(x,.9,z,.07,.015,.07,'5a3a2a');};
  const people=[];
  function cafeTable(x,z,withCups){
    shade(x,z,.85,.85);obstruction(x,z,.62,.62);
    curMat=4;
    block(x,.4,z,.07,.4,.07,'6f5039');block(x,.04,z,.3,.04,.3,'6f5039');
    orb(x,.78,z,.62,.05,.62,'b08560');
    if(withCups)for(const [cx,cz] of withCups)cup(cx,cz);
  }
  let skyItems=[];
  function buildCafe(){
    newRoom();
    buildShell([0],{wall:'cdb48f',planks:['8f6a49','997350','88643f','9a7552','8a6342']});
    lamps=[-3,2.0,-3.2,3,2.0,-3.2];
    // 창가 (눈 내리는 바깥 → 노을)
    curMat=4;
    windows=[{x:-3,h:1.3,top:2.62,bottom:1.42}];
    block(-3,2.05,-3.62,1.45,.82,.06,wood);
    const sky0=props.length;
    glass(-3,2.2,-3.58,1.3,.4,.05,'b9cfdd');glass(-3,1.6,-3.58,1.3,.2,.05,'e3ecf1');
    props[sky0].sky=['b9cfdd','e9a56b'];props[sky0+1].sky=['e3ecf1','c98f70'];
    skyItems=[props[sky0],props[sky0+1]];
    for(const x of [-3.43,-2.57])block(x,2.05,-3.54,.045,.8,.03,wood);
    block(-3,1.92,-3.54,1.34,.04,.03,wood);
    block(-3,1.28,-3.52,1.56,.05,.14,'a98767');
    for(const sd of [-1,1])block(-3+sd*1.7,1.95,-3.52,.18,.9,.06,'a6665e');
    add(lights,'flat',-2.6,.07,-.9,1.25,1,1.7,'ffe2a6',0,3);
    lights[0].dusk=['ffe2a6','ffa860'];
    // 카운터와 메뉴판
    curMat=4;
    const counter={x:2.7,z:-3.05};
    shade(counter.x,counter.z,2.0,.5);obstruction(counter.x,counter.z,1.95,.45);
    block(counter.x,.55,counter.z,1.9,.55,.42,'7a5a3e');
    block(counter.x,1.12,counter.z,1.97,.05,.47,'c9a77c');
    for(let i=0;i<6;i++)block(counter.x-1.5+i*.6,.55,counter.z+.43,.26,.4,.012,'8a6648');
    block(3.5,1.42,counter.z-.05,.45,.28,.24,'b8b2a6');block(3.5,1.72,counter.z-.05,.4,.04,.2,'8d8a82');
    orb(3.5,1.36,counter.z+.2,.05,.05,.03,'c9605e');
    for(const [cx,cz] of [[2.3,counter.z+.05],[2.0,counter.z],[1.7,counter.z+.1]])orb(cx,1.22,cz,.1,.06,.1,'f4efe4');
    block(1.5,1.4,counter.z,.05,.22,.05,'e8e2d0');orb(1.5,1.7,counter.z,.12,.12,.12,'e8c27a',0);
    curMat=0;
    block(2.7,2.2,-3.55,1.2,.55,.04,'2f3a35');block(2.7,2.2,-3.53,1.24,.59,.02,wood);
    for(let i=0;i<5;i++)block(2.7-.7+(i%2)*.1,2.5-i*.2,-3.51,.55-(i%3)*.1,.012,.01,'e8e2d0');
    for(const x of [1.3,4.1]){block(x,2.75,-3.5,.22,.04,.1,wood);orb(x,2.9,-3.5,.1,.12,.1,'6f8466');}
    // 친구들 자리 (창가 둥근 탁자)
    const T={x:-3,z:-1.6};
    cafeTable(T.x,T.z,[[-3.5,-1.6],[-2.5,-1.6],[-3,-1.1]]);
    chair(-4.4,-1.6,Math.PI/2);chair(-1.6,-1.6,-Math.PI/2);chair(-3,-.3,Math.PI);
    obstruction(-4.4,-1.6,.3,.3);obstruction(-1.6,-1.6,.3,.3);
    people.length=0;
    people.push({x:-4.4,z:-1.6,angle:Math.PI/2,pace:0,stride:0,colors:['5a7a8a','6f93a3','668596','6a8c9c']});
    people.push({x:-1.6,z:-1.6,angle:-Math.PI/2,pace:0,stride:0,colors:['7e5f86','9a7aa2','8c6d94','917198']});
    // 다른 손님 없는 자리
    cafeTable(.4,.4,[[.1,.4],[.7,.4]]);chair(-.45,.4,Math.PI/2);chair(1.25,.4,-Math.PI/2);obstruction(-.45,.4,.3,.3);obstruction(1.25,.4,.3,.3);
    cafeTable(3.0,.6,[[2.7,.6]]);chair(2.0,.6,Math.PI/2);chair(4.0,.6,-Math.PI/2);obstruction(2.0,.6,.3,.3);obstruction(4.0,.6,.3,.3);
    // 화분과 출입구 발판
    curMat=0;
    shade(-4.4,2.7,.4,.4);obstruction(-4.4,2.7,.3,.3);
    orb(-4.4,.26,2.7,.26,.26,.26,'b36e4f');orb(-4.4,.6,2.7,.3,.22,.3,'6f8466');orb(-4.4,.78,2.7,.2,.16,.2,'86a07a');
    curMat=2;
    flat(0,.02,3.18,.8,.32,'6d6a58');
    places=[
      {id:'friends',label:'친구들이 앉은 테이블',x:T.x,y:1.9,z:T.z,px:T.x,pz:.45,range:1.25,action:()=>sitWithFriends()},
      {id:'cafeExit',label:'카페 문',x:0,y:1.0,z:3.7,px:0,pz:3.0,range:1.15,door:true,gx:0,
        go:{room:'street',x:-5.3,z:-1.45,angle:0}}
    ];
    curExtra={enter:()=>{if(!visited.has('cafeEnter')){visited.add('cafeEnter');say([L('나','어머, 벌써 와 있었네!')]);}},people};
    finishRoom('cafe');
  }

  /* ───────── 귀갓길: 노을 속 골목, 원근 시점 ───────── */
  function reshape(start,counts,cx,cz,dz,k){            // 이미 만든 집을 크기 k로 키워 골목 끝으로 옮긴다
    const mv=(list,from)=>{for(let i=from;i<list.length;i++){const it=list[i];
      it.at=[cx+(it.at[0]-cx)*k,it.at[1]*k,cz+dz+(it.at[2]-cz)*k];it.size=it.size.map(v=>v*k);}};
    mv(props,start[0]);mv(shadows,start[1]);
    for(let i=start[2];i<obstacles.length;i++){const o=obstacles[i];o.x=cx+(o.x-cx)*k;o.z=cz+dz+(o.z-cz)*k;o.w*=k;o.d*=k;}
  }
  function sideHouse(cx,zc,dir,o){
    const face=cx-dir*1.0;
    shade(cx,zc,1.1,1.6);obstruction(cx,zc,1.0,1.5);
    curMat=3;
    block(cx,1.2,zc,1.0,1.1,1.5,o.wall);
    block(cx,.2,zc,1.04,.2,1.54,'8d7f70');
    curMat=4;
    for(const dz of o.win){
      block(face-dir*.01,1.45,zc+dz,.04,.36,.34,'e9e3d6');
      glass(face-dir*.045,1.45,zc+dz,.03,.3,.28,'f6c37b');
      block(face-dir*.06,1.45,zc+dz,.02,.3,.02,'e9e3d6');block(face-dir*.06,1.45,zc+dz,.02,.02,.28,'e9e3d6');
      add(lights,'flat',face-dir*.9,.07,zc+dz,.75,1,.9,'ffc784',0,4);
    }
    block(face-dir*.02,.74,zc+o.door,.04,.64,.32,o.doorColor);
    block(face-dir*.2,.06,zc+o.door,.2,.06,.4,'b7aea0');
    curMat=0;
    for(const s of [-1,1])for(let r=0;r<5;r++){
      const x=cx+s*(1.0-r*.2);
      block(x,2.32+r*.2,zc,.24,.1,1.65,r%2?o.roof:o.roofLight);
      block(x,2.42+r*.2,zc,.22,.04,1.62,'eef0ec');
    }
    block(cx,3.38,zc,.2,.06,1.65,'f2f3ef');
  }
  function laneBeat(){                                  // 집 앞에서 멈춰 서면 카메라가 천천히 물러나 빈 골목을 보여 준다
    keys.clear();route=[];arrive=null;target=null;pullGoal=1;
    setTimeout(()=>say([L('','오늘 참 많이 웃었네.'),L('','그런데 헤어지고 나니 괜히 쓸쓸하다.'),
      L('','나이가 들수록 함께할 수 있는 사람도 하나둘 줄어들고...'),L('','이렇게 가끔 마음이 허전할 때가 있다.'),
      L('','(눈 내리는 골목을 가만히 바라보다, 문득 혼자 차박을 가보고 싶다는 생각이 들었다.)')],
      ()=>{pullGoal=0;visited.add('lane');changeRoom('home',3,3,Math.PI);}),1500);
  }
  function buildLane(){
    newRoom();
    curBounds={minX:-1.9,maxX:1.9,minZ:-10.75,maxZ:3.5};
    lamps=[0,60,0,0,60,0];
    curExtra={outdoor:true,persp:true,noAO:true};
    // 하늘: 지평선에서 위로 올라가며 복숭아빛 → 보랏빛
    curMat=9;
    const bands=26,top=[.36,.34,.52],mid=[.93,.63,.50],low=[.99,.80,.60];
    for(let i=0;i<bands;i++){
      const t=i/(bands-1),c=t<.35?low.map((v,j)=>v+(mid[j]-v)*(t/.35)):mid.map((v,j)=>v+(top[j]-v)*((t-.35)/.65));
      const hex=c.map(v=>Math.round(Math.min(1,Math.max(0,v))*255).toString(16).padStart(2,'0')).join('');
      add(terrain,'round',0,-3+i*1.9,-58,90,.97,.2,hex,0,2);
    }
    curMat=6;
    add(terrain,'round',0,-.12,-20,60,.08,60,'e6dfe0');
    flat(0,.012,-4.2,1.75,9,'d3c8c6');
    for(let i=0;i<2;i++)flat(i?.55:-.55,.02,-4.2,.1,9,'c3b6b6');         // 바퀴 자국
    for(let i=0;i<14;i++)flat((i%3-1)*.7,.022,2.5-i*.95,.22,.12,'cfc3c1');
    // 양옆 집들
    const L1={wall:'b9684f',roof:'515f67',roofLight:'5f6e75',win:[-.7,.8],door:.0,doorColor:'5b7a63'};
    const L2={wall:'d9c4a0',roof:'7a4f3f',roofLight:'8a5b49',win:[-.5,.7],door:1.0,doorColor:'a97f58'};
    const L3={wall:'a8805f',roof:'4f5a6a',roofLight:'5d6a7a',win:[-.8,.4],door:-.2,doorColor:'6d5a7a'};
    sideHouse(-3.7,-.4,-1,L1);sideHouse(3.7,-2.6,1,L2);sideHouse(-3.7,-4.6,-1,L2);
    sideHouse(3.7,-6.9,1,L3);sideHouse(-3.7,-8.8,-1,L3);
    // 낮은 눈 담장
    curMat=0;
    for(const x of [-2.2,2.2]){
      block(x,.3,-4.5,.12,.3,6.5,'a49885');block(x,.62,-4.5,.14,.06,6.55,'eef0ec');
      obstruction(x,-4.5,.2,13);
    }
    // 가로등: 노을 속에서 먼저 불이 켜진다
    for(const [x,z] of [[-1.75,-.8],[1.75,-3.2],[-1.75,-5.6],[1.75,-8.0]]){
      shade(x,z,.3,.3);obstruction(x,z,.2,.2);
      curMat=4;block(x,.9,z,.035,.9,.035,'5a4a40');block(x,1.84,z,.1,.04,.1,'5a4a40');
      add(props,'orb',x,1.96,z,.17,.17,.17,'ffd890',0,2);
      block(x,2.1,z,.14,.04,.14,'5a4a40');orb(x,2.15,z,.12,.05,.12,'eef0ec');
      add(lights,'flat',x,.07,z,1.7,1,1.7,'ffc784',0,4);
    }
    // 길 끝 소나무와 먼 숲
    pine(-2.9,-10.8,1.3);pine(2.9,-10.4,1.1);pine(-5.5,-5,1.4);pine(5.6,-9.6,1.5);pine(-5.8,-12,1.7);pine(6,-14,1.8);
    // 길 끝 집: 뾰족한 지붕의 붉은 벽돌집, 창이 따뜻하게 빛난다
    const sP=props.length,sS=shadows.length,sO=obstacles.length;
    house(0,{wall:'b9684f',roof:'515f67',roofLight:'5f6e75',frame:'e9e3d6',door:'4f7a5c',doorX:0,windows:[-.95,.95],trim:'8d5a46',chimney:true});
    reshape([sP,sS,sO],0,0,-3.3,-9.2,1.5);
    curMat=4;
    add(lights,'flat',0,.07,-10.9,1.8,1,1.0,'ffc784',0,4);
    flat(0,.03,-10.5,.6,.35,'6f6a58');
    places=[{id:'home',label:'우리 집',x:0,y:1.6,z:-11.0,px:0,pz:-10.6,range:1.4,touch:true,action:()=>laneBeat()}];
    finishRoom('lane');
  }

  /* ───────── 짐 싸기: 바닥을 거의 수직으로 내려다본다 ───────── */
  const packingLines={blanket:'밤에는 추울 테니까 따뜻한 담요도 챙겨야지.',thermos:'바다를 보면서 따뜻한 차를 마시면 참 좋겠다.',
    travelBook:'조용한 곳에서 천천히 읽어봐야겠다.',spareClothes:'추울 수도 있으니까 옷도 넉넉하게 챙겨야지.'};
  const packingLabels={blanket:'담요',thermos:'보온병',camera:'카메라',travelBook:'시집',spareClothes:'여벌의 옷'};
  const itemParts={       // 모양: [메시, dx,dy,dz, 반폭x,반높이,반폭z, 색, 재질]
    blanket:[['round',0,.06,0,.55,.06,.38,'a8707a',2],['round',-.3,.125,0,.015,.004,.36,'dcb3ac',2],['round',-.05,.125,0,.015,.004,.36,'dcb3ac',2],['round',.2,.125,0,.015,.004,.36,'dcb3ac',2],
      ['round',0,.125,-.15,.53,.004,.015,'dcb3ac',2],['round',0,.125,.12,.53,.004,.015,'dcb3ac',2]],
    thermos:[['round',0,.13,0,.28,.12,.12,'6f8f86',0],['round',.33,.13,0,.06,.1,.1,'cfc9bb',0],['round',-.05,.13,.121,.1,.03,.005,'e8e2d0',0]],
    camera:[['round',0,.1,0,.2,.1,.14,'3a3a3c',0],['round',0,.21,0,.17,.02,.1,'5e5e60',0],['orb',.0,.14,.15,.1,.1,.07,'2b2f33',0],['round',0,.04,.27,.3,.01,.01,'7a5a44',0]],
    travelBook:[['round',0,.04,0,.2,.04,.28,'5a6b4a',0],['round',.01,.09,0,.18,.02,.26,'ece3cf',0],['round',-.2,.045,0,.012,.045,.28,'46543a',0],['round',0,.1,.0,.08,.003,.015,'bda468',0]],
    spareClothes:[['round',0,.04,0,.4,.04,.3,'8d95a6',2],['round',0,.11,0,.38,.035,.28,'b8a58f',2],['round',0,.17,0,.36,.03,.26,'6e7d6a',2]]
  };
  const itemSpots={blanket:[-2.9,-.6],thermos:[-2.5,1.0],camera:[-1.3,1.15],travelBook:[3.4,-.5],spareClothes:[3.3,1.0]};
  const itemSlots={blanket:[.55,.12],thermos:[1.4,-.3],camera:[1.45,.38],travelBook:[.68,.66],spareClothes:[1.25,.72]};
  function buildPacking(){
    newRoom();
    curBounds={minX:-1,maxX:1,minZ:-1,maxZ:1};
    curExtra={noAO:true,cam:{pitch:78*Math.PI/180,lens:2.7,look:[0,0,.15]}};
    lamps=[-2.5,2.5,-2.0,2.5,2.5,-2.0];
    curMat=1;
    const wc=['b88f66','c29c72','b58b61','be9669','b28860'];
    for(let i=0;i<16;i++)flat(-5.4+i*.72,.01,0,.35,4.5,wc[i%5]);
    curMat=2;
    flat(.2,.02,.2,4.7,2.0,'8d7a76');flat(.2,.03,.2,4.55,1.88,'a89a93');
    add(lights,'flat',-1.7,.07,-1.3,1.5,1,1.9,'ffe2a6',0,3);
    // 열린 여행 가방
    curMat=0;
    const B={x:.9,z:.2};
    shade(B.x,B.z,1.3,.85);
    block(B.x,.12,B.z,1.3,.12,.85,'8a5a44');
    curMat=2;block(B.x,.25,B.z,1.2,.03,.75,'d9c6a8');curMat=0;
    block(B.x,.62,B.z-.88,1.3,.45,.05,'8a5a44');
    curMat=2;block(B.x,.6,B.z-.83,1.2,.4,.02,'d9c6a8');curMat=0;
    for(const dx of [-.9,.9])block(B.x+dx,.14,B.z+.86,.08,.1,.03,'6a4533');
    for(const [id,parts] of Object.entries(itemParts)){
      for(const [x0,z0,k,scope,y0] of [[...itemSpots[id],1,'loose',0],[B.x+itemSlots[id][0]-.9+.0,B.z+itemSlots[id][1]-.2,.72,'inbag',.28]]){
        const start=props.length;
        for(const [mesh,dx,dy,dz,a,b,c,color,mat] of parts){
          curMat=mat;add(props,mesh,x0+dx*k,y0+dy*k,z0+dz*k,a*k,b*k,c*k,color);
        }
        for(let i=start;i<props.length;i++)props[i][scope==='loose'?'loose':'inbag']=id;
        if(scope==='loose'){
          const s0=shadows.length;shade(x0,z0,.5,.34);
          for(let i=s0;i<shadows.length;i++)shadows[i].loose=id;
        }
      }
    }
    curMat=0;
    places=Object.keys(itemParts).map(id=>({id:'pack-'+id,label:packingLabels[id],x:itemSpots[id][0],y:.45,z:itemSpots[id][1],
      px:99,pz:99,always:true,itemId:id,action:()=>pack(id)}));
    finishRoom('packing');
  }
  function openPacking(){changeRoom('packing',0,0,0);}
  function leavePacking(){changeRoom('travel',-.7,1.9,0);}
  function pack(id){
    if(packed.has(id)||locked())return;
    packed.add(id);
    const next=()=>{if(packed.size>=5)finishPacking();};
    if(packingLines[id])say([L('나',packingLines[id])],next);else next();
  }
  function finishPacking(){
    say([L('나','오랜만에 떠나는 차박이네'),L('나','가서 힐링 좀 하고와야겠어'),L('','(다음 날 아침이 밝았다.)')],
      ()=>{visited.add('packed');changeRoom('morning',-.7,1.9,0);});
  }

  /* ───────── 집 앞: 아침, 눈 쌓인 담장 옆 픽업트럭 ───────── */
  function buildDriveway(){
    newRoom();
    curBounds={minX:-7.0,maxX:7.0,minZ:-3.2,maxZ:3.5};
    lamps=[0,60,0,0,60,0];
    curExtra={outdoor:true,grade:[1.08,1.05,.97]};
    curMat=0;
    add(terrain,'round',0,-.12,0,12,.08,8,'a9b8c2');
    curMat=6;
    flat(0,0,0,12,8,'f2f6f8');
    flat(0,.012,1.55,8.5,.95,'c9cdd0');                          // 길
    flat(4.6,.012,-.55,.55,1.55,'d6dbdd');                        // 현관 앞 길
    for(let i=0;i<9;i++)flat(-6.3+i*1.5,.02,1.55,.45,.05,'eef0f1');
    const hp=props.length;
    house(4.6,{wall:'b9684f',roof:'515f67',roofLight:'5f6e75',frame:'e9e3d6',door:'4f7a5c',doorX:0,windows:[-.95,.95],trim:'8d5a46',chimney:true});
    // 눈 덮인 담장
    curMat=0;
    for(const [x,w] of [[1.2,1.2],[-1.1,3.6]]){
      block(x,.3,-1.4,w,.3,.16,'a49885');block(x,.62,-1.4,w+.02,.06,.18,'eef0ec');obstruction(x,-1.4,w,.16);
    }
    // 트럭: 왼쪽을 보고 서 있다
    const T={x:-1.6,z:.55};
    shade(T.x,T.z,1.6,.8);obstruction(T.x,T.z,1.45,.66);
    curMat=0;
    const body='4f6f86',dark='2f3d49';
    block(T.x,.55,T.z,1.4,.28,.6,body);                            // 차체
    block(T.x-.98,.78,T.z,.4,.15,.56,body);                        // 보닛
    block(T.x-.3,1.1,T.z,.55,.3,.55,body);                         // 운전석
    for(const sd of [-1,1])glass(T.x-.3,1.14,T.z+sd*.56,.42,.22,.02,'b9d0dc');
    glass(T.x-.82,1.14,T.z,.02,.22,.46,'b9d0dc');
    block(T.x-.3,1.42,T.z,.56,.04,.56,'eef0ec');
    block(T.x+.72,.9,T.z+.58,.66,.18,.03,dark);block(T.x+.72,.9,T.z-.58,.66,.18,.03,dark);   // 짐칸 벽
    block(T.x+1.38,.9,T.z,.03,.18,.58,dark);
    block(T.x+.72,.78,T.z,.64,.04,.56,'39454f');
    block(T.x+.72,.95,T.z,.6,.05,.5,'eef0ec');                      // 짐칸에 쌓인 눈
    for(const sx of [-.9,.85])for(const sz of [-1,1]){orb(T.x+sx,.3,T.z+sz*.6,.3,.3,.12,'26262a');orb(T.x+sx,.3,T.z+sz*.66,.14,.14,.06,'9aa0a6');}
    for(const sz of [-1,1])orb(T.x-1.38,.78,T.z+sz*.36,.05,.07,.1,'ffe8b0');
    places=[
      {id:'houseDoor',label:'현관문',x:4.6,y:1.5,z:-2.4,px:4.6,pz:-1.95,range:1.3,touch:true,
        go:()=>visited.has('returned')?{room:'return',x:-3,z:3.0,angle:Math.PI}:{room:'trip',x:-3,z:3.0,angle:Math.PI}},
      {id:'truck',label:'픽업트럭',x:T.x,y:2.0,z:T.z,px:T.x,pz:T.z+1.3,range:1.9,gone:()=>visited.has('returned'),
        action:()=>changeRoom('cabin',0,0,0)}
    ];
    for(const [x,z,k] of [[-6.3,-2.2,1.1],[-4.2,-2.8,.9],[7.4,-.4,1.0],[7.5,2.9,1.1],[-7.5,2.7,1.0]])pine(x,z,k);
    finishRoom('driveway');
  }

  /* ───────── 트럭 운전석: 고정된 1인칭 원근 시점, 풍경이 흘러간다 ───────── */
  const drive={mode:0,D:0,v:0,done:false,arrived:false,back:false,scrollers:[],segs:[],sea:null,seaL:null};
  const DRIVE_TOWN=32,DRIVE_FIELD=80,DRIVE_END=150;
  // 길의 굽이: 방향각 h(s)를 종 모양 곡선의 합으로 정하고, 적분해 옆으로 얼마나 밀렸는지 lat(s)를 만든다
  const BENDS=[[12,.9,2.6],[22,-.9,2.6],[50,.5,6],[64,-.5,6],[84,-.55,7],[100,.55,7],[122,.7,6],[137,-1.0,5],[147,.3,3]];
  const LAT=[];
  (function(){let x=0;for(let i=0;i<=520;i++){const sv=i*.5;let h=0;for(const [c,a,w] of BENDS)h+=a*Math.exp(-(((sv-c)/w)**2));LAT.push([x,h]);x+=Math.sin(h)*.5;}})();
  const roadAt=(sv,k)=>{const f=Math.min(LAT.length-2,Math.max(0,sv)/.5),i=Math.floor(f),t=f-i;return LAT[i][k]+(LAT[i+1][k]-LAT[i][k])*t;};
  const latAt=sv=>roadAt(sv,0),headAt=sv=>roadAt(sv,1);
  const phaseAt=dv=>dv<DRIVE_TOWN?'town':dv<DRIVE_FIELD?'field':'coast';
  const phaseOf=dv=>drive.back?phaseAt(DRIVE_END-dv):phaseAt(dv);
  function buildCabin(){
    newRoom();
    curBounds={minX:-.01,maxX:.01,minZ:-.01,maxZ:.01};
    lamps=[0,60,0,0,60,0];
    curExtra={persp:true,noAO:true};
    drive.scrollers=[];drive.segs=[];drive.arrived=false;
    const scroller=(item,z0,kind='any',yawFollow=false)=>{item.z0=z0;item.kind=kind;item.bx=item.at[0];item.yawFollow=yawFollow;drive.scrollers.push(item);return item;};
    // 하늘
    curMat=9;
    const bands=26,top=[.55,.72,.88],mid=[.80,.88,.93],low=[.97,.95,.88];
    for(let i=0;i<bands;i++){
      const t=i/(bands-1),c=t<.3?low.map((v,j)=>v+(mid[j]-v)*(t/.3)):mid.map((v,j)=>v+(top[j]-v)*((t-.3)/.7));
      const hex=c.map(v=>Math.round(Math.min(1,Math.max(0,v))*255).toString(16).padStart(2,'0')).join('');
      add(terrain,'round',0,-3+i*1.9,-58,90,.97,.2,hex,0,2);
    }
    curMat=0;
    for(const [x,r] of [[-30,13],[28,15],[-10,9],[8,7]])add(terrain,'orb',x,-1.0,-58,r,r*.32,7,'aebcc8');
    // 바다: 앞쪽 수평선이 솟아오르고, 해안에 들어서면 왼쪽에도 펼쳐진다
    drive.sea=add(terrain,'round',0,-3.2,-52,40,.1,22,'6ea3b8');
    drive.seaL=add(terrain,'round',-26,-2.4,-22,20,.06,62,'6ea3b8');drive.seaL.bx=-26;
    curMat=6;
    add(terrain,'round',0,-1.02,-20,60,.1,60,'eef2f4');
    // 길: 짧은 조각을 이어 붙이고, 앞으로 갈수록 굽은 만큼 옆으로 밀고 돌린다
    curMat=0;
    for(let i=0;i<46;i++){
      const a=-4+i*1.6;
      const road=add(terrain,'flat',0,-.9,-a,1.75,1,.95,'8a8c91');
      const eL=add(terrain,'flat',-1.95,-.89,-a,.28,1,.95,'f4f7f8'),eR=add(terrain,'flat',1.95,-.89,-a,.28,1,.95,'f4f7f8');
      drive.segs.push({a,items:[[road,0],[eL,-1.95],[eR,1.95]]});
    }
    for(let i=0;i<10;i++)scroller(add(terrain,'flat',0,-.885,-60+i*6.4,.07,1,1.4,'e9dfb0'),-60+i*6.4,'any',true);
    for(const sd of [-1,1])for(let k=0;k<10;k++){                   // 도로 가장자리 말뚝: 속도감을 준다
      const z0=-60+k*6.4+(sd>0?3.2:0);
      scroller(add(props,'round',sd*2.15,.0,z0,.04,.35,.04,'d8d4cc'),z0);
      scroller(add(props,'round',sd*2.15,.36,z0,.045,.05,.045,'e08a4a'),z0);
    }
    // ① 마을: 골목 양옆의 집과 소나무
    const roofs=['515f67','7a4f3f','4f5a6a'],walls=['b9684f','d9c4a0','a8805f'];
    let n=0;
    for(const sd of [-1,1])for(let k=0;k<5;k++){
      const z0=-58+k*13+(sd>0?6:0),x=sd*(5.2+(k%2)*1.2),c=n++%3;
      scroller(add(props,'round',x,.6,z0,1.5,1.3,1.6,walls[c]),z0,'town');
      scroller(add(props,'round',x,1.95,z0,1.7,.14,1.8,roofs[c]),z0,'town');
      scroller(add(props,'round',x,2.18,z0,1.2,.14,1.7,roofs[c]),z0,'town');
      scroller(add(props,'round',x,2.4,z0,.7,.14,1.65,roofs[c]),z0,'town');
      scroller(add(props,'round',x,2.56,z0,.7,.05,1.6,'eef0ec'),z0,'town');
      scroller(add(props,'round',x+sd*.6,2.85,z0-.5,.12,.3,.12,'8d5a46'),z0,'town');
      scroller(add(props,'round',x-sd*1.5,1.0,z0,.03,.3,.3,'f6c37b',0,2),z0,'town');
    }
    const pine=(x,z0,kind,k=1)=>{
      scroller(add(props,'round',x,.3*k,z0,.07*k,.3*k,.07*k,'6f5039'),z0,kind);
      scroller(add(props,'orb',x,.9*k,z0,.7*k,.38*k,.7*k,'5f7a66'),z0,kind);
      scroller(add(props,'orb',x,1.45*k,z0,.5*k,.36*k,.5*k,'5f7a66'),z0,kind);
      scroller(add(props,'orb',x,1.95*k,z0,.3*k,.34*k,.3*k,'5f7a66'),z0,kind);
      scroller(add(props,'orb',x,1.2*k,z0,.68*k,.08*k,.68*k,'eef0ec'),z0,kind);
      scroller(add(props,'orb',x,1.72*k,z0,.46*k,.07*k,.46*k,'eef0ec'),z0,kind);
      scroller(add(props,'orb',x,2.2*k,z0,.22*k,.06*k,.22*k,'eef0ec'),z0,kind);
    };
    for(const sd of [-1,1])for(let k=0;k<5;k++)pine(sd*(3.0+(k%3)*.5),-58+k*13+(sd>0?3.4:0),'town');
    // ② 들판: 헐벗은 나무, 나무 울타리, 빨간 헛간
    for(const sd of [-1,1])for(let k=0;k<7;k++){
      const z0=-60+k*9.2+(sd>0?4.6:0),x=sd*(3.6+(k%3)*1.4);
      scroller(add(props,'round',x,.6,z0,.07,.6,.07,'5a4a40'),z0,'field');
      scroller(add(props,'orb',x,1.55,z0,.55,.3,.55,'8b7d70'),z0,'field');
      scroller(add(props,'orb',x-.2,1.78,z0,.32,.2,.32,'9a8d80'),z0,'field');
      scroller(add(props,'orb',x,1.8,z0,.5,.05,.5,'eef0ec'),z0,'field');
    }
    for(const sd of [-1,1])for(let k=0;k<20;k++){
      const z0=-62+k*3.2+(sd>0?1.6:0),x=sd*3.0;
      scroller(add(props,'round',x,.5,z0,.03,.03,1.6,'8a6a4c'),z0,'field');
      scroller(add(props,'round',x,.34,z0,.03,.03,1.6,'8a6a4c'),z0,'field');
      scroller(add(props,'round',x,.3,z0-1.5,.045,.32,.045,'6f5039'),z0,'field');
      scroller(add(props,'round',x,.66,z0,.04,.012,1.6,'eef0ec'),z0,'field');
    }
    for(const [x,z0] of [[-9,-40],[10,-8]]){
      scroller(add(props,'round',x,1.0,z0,1.7,1.0,2.1,'a8483f'),z0,'field');
      scroller(add(props,'round',x,2.1,z0,1.8,.16,2.2,'4f5a6a'),z0,'field');
      scroller(add(props,'round',x,2.32,z0,1.1,.16,2.1,'4f5a6a'),z0,'field');
      scroller(add(props,'round',x,2.45,z0,.9,.04,2.0,'eef0ec'),z0,'field');
      scroller(add(props,'round',x+(x<0?1:-1)*1.72,.8,z0,.04,.7,.7,'e9e3d6'),z0,'field');
    }
    // ③ 해안: 갯바위, 해안가 풀, 바람에 눕는 소나무와 하얀 물결
    for(const sd of [-1,1])for(let k=0;k<9;k++){
      const z0=-60+k*7.2+(sd>0?3.5:0),x=sd*(3.0+(k%4)*.9);
      scroller(add(props,'orb',x,.2,z0,.55,.28,.45,'8f98a0'),z0,'coast');
      scroller(add(props,'orb',x,.42,z0,.45,.08,.36,'eef0ec'),z0,'coast');
      for(let b=0;b<3;b++)scroller(add(props,'round',x+(b-1)*.18+1.1*sd,.18,z0+(b-1)*.1,.018,.2,.018,'c9b978'),z0,'coast');
    }
    for(const sd of [1])for(let k=0;k<5;k++)pine(sd*(4.4+(k%2)*.8),-56+k*13,'coast',.8);
    for(let k=0;k<16;k++){
      const z0=-60+k*4.1,x=-5-((k*7)%11);
      scroller(add(terrain,'flat',x,-.885,z0,.7+((k*3)%4)*.25,1,.05,'f6fafb'),z0,'coast');
    }
    // 운전석 실내
    curMat=0;
    const wx=-.35;
    block(0,.58,-1.0,1.3,.1,.32,'4a4038');                      // 계기판 선반
    orb(wx,.8,-.93,.26,.07,.1,'2b2623');block(wx,.72,-.95,.3,.07,.04,'2b2623');
    for(const dx of [-.1,.1])glass(wx+dx,.73,-.91,.05,.04,.02,'88a8a0');
    block(0,.6,-2.3,.8,.08,1.3,'4f6f86');
    for(const sd of [-1,1]){orb(sd*.72,.62,-1.9,.2,.1,.5,'4f6f86');orb(sd*.72,.66,-2.9,.2,.1,.5,'4f6f86');}                       // 보닛이 앞으로 길게
    block(0,.69,-2.3,.55,.012,.95,'e4eaed');                      // 보닛 위의 눈
    for(const sd of [-1,1]){
      block(sd*1.34,1.4,-1.05,.04,.75,.04,'3d352e');       // 앞기둥
      block(sd*1.46,.75,.1,.08,.45,1.2,'3d352e');                    // 문
    }
    block(0,2.17,-.65,1.3,.06,.5,'4a4038');                       // 천장
    block(0,1.72,-1.02,.27,.07,.03,'25221f');block(0,1.84,-1.02,.02,.1,.02,'25221f');  // 백미러
    block(.12,1.55,-.98,.004,.12,.004,'8a6648');orb(.12,1.4,-.98,.04,.04,.025,'c9605e');          // 걸린 작은 장식
    for(const sd of [-1,1])block(sd*1.5,1.0,-.95,.04,.12,.16,'25221f');                              // 옆 거울
    // 핸들
    const W={x:wx,y:1.0,z:-.72};
    for(let i=0;i<84;i++){const a=i/84*Math.PI*2;orb(W.x+Math.cos(a)*.27,W.y+Math.sin(a)*.27,W.z,.021,.021,.021,'2d2926');}
    block(W.x,W.y,W.z,.26,.012,.012,'2d2926');block(W.x,W.y-.13,W.z,.012,.12,.012,'2d2926');
    orb(W.x,W.y,W.z,.045,.045,.03,'4a4038');
    places=[{id:'wheel',label:'핸들',x:W.x,y:W.y+.35,z:W.z,px:0,pz:0,range:9,always:true,
      gone:()=>drive.mode>0,action:()=>startDrive()},
      {id:'doorOut',label:'운전석 문 열기',x:-1.4,y:1.05,z:-.1,px:0,pz:0,range:9,always:true,
      gone:()=>!drive.arrived,action:()=>changeRoom('campOutside',-2.6,1.0,0)}];
    finishRoom('cabin');
  }
  function startDrive(){
    if(drive.mode===0){drive.mode=1;updateHint();return;}
    faster();
  }
  function faster(){if(drive.mode===1){drive.mode=2;updateHint();}}
  function setCabinCam(){
    persp=true;
    const tan=Math.tan(26*Math.PI/180);lensY=tan;lensX=tan*16/9;
    const bump=Math.sin(drive.D*2.3)*.006*Math.min(1,drive.v/5);
    camera.eye=[-.35,1.32+bump,.35];
    const ahead=latAt(drive.D+14)-latAt(drive.D);               // 앞으로 굽은 만큼 시선도 따라 돈다
    camera.forward=normalize([ahead*.8,-1.4,-14]);
    camera.right=normalize(cross(camera.forward,[0,1,0]));
    camera.up=cross(camera.right,camera.forward);
  }
  function updateDrive(dt){
    const d=drive;
    if(d.mode>0&&!d.done){
      const want=d.mode===1?6:13,left=DRIVE_END-d.D;
      d.v+=(want-d.v)*Math.min(1,dt*1.4);
      d.D+=d.v*Math.min(1,Math.max(.1,left/16))*dt;
      if(left<.35){d.v=0;d.done=true;arriveCoast();}
    }
    const base=latAt(d.D);
    for(const it of d.scrollers){
      const raw=it.z0+d.D+62,g=Math.floor(raw/64);
      const z=(((raw%64)+64)%64)-62;
      it.at[2]=z;
      const sAt=d.D-z;                                          // 이 물체가 놓인 길 위의 위치
      it.at[0]=it.bx+latAt(sAt)-base;
      if(it.yawFollow)it.yaw=-headAt(sAt);
      const born=g<1?0:64*g-it.z0-62;                           // 이 물체가 먼 곳에서 새로 나타난 때의 주행 거리
      it.hide=it.kind!=='any'&&it.kind!==phaseOf(born);
    }
    for(const sg of d.segs){
      const sAt=d.D+sg.a,lat=latAt(sAt)-base,yaw=-headAt(sAt);
      for(const [it,ox] of sg.items){it.at[0]=lat+ox*Math.cos(yaw);it.at[2]=-sg.a+ox*Math.sin(yaw)*-1;it.yaw=yaw;}
    }
    const prog=d.back?DRIVE_END-d.D:d.D;                         // 돌아가는 길에는 바다가 점점 뒤로 멀어진다
    const t=Math.min(1,Math.max(0,(prog-DRIVE_FIELD+6)/26));
    d.sea.at[1]=-3.2+2.195*t;d.sea.at[2]=-52+Math.max(0,prog-DRIVE_FIELD)*.5;
    d.seaL.at[1]=-2.4+1.435*t;d.seaL.at[0]=d.seaL.bx+latAt(d.D+25)-base;
  }
  function startReturn(){
    Object.assign(drive,{mode:0,D:0,v:0,done:false,arrived:false,back:true});
    changeRoom('cabin',0,0,0);
  }
  function arriveHome(){
    say([L('','(집 앞에 도착했다.)')],()=>{visited.add('returned');changeRoom('driveway',-1.6,1.9,0);});
  }
  function arriveCoast(){
    if(drive.back){arriveHome();return;}
    say([L('나','여기가 좋겠다.')],()=>{drive.arrived=true;updateHint();});
  }

  /* ───────── 차박: 바닷가, 트렁크, 하루가 저무는 바다 ───────── */
  const camp={L:0,t:0,rate:1,clock:null,lerp:null,busy:false,teaDone:false,pour:null,ramen:null,bites:0,lid:0,done:false,
    mug:null,tea:null,stream:null,thermos:[],ramenParts:[],noodles:null,lidItem:null,steam:[],coast:{}};
  const clamp01=v=>Math.min(1,Math.max(0,v));
  const FRAMES=[   // 빛의 단계: 0 한낮 · .5 노을 · 1 밤 · 1.62 새벽 · 2 아침
    {L:0,top:[.55,.72,.88],mid:[.80,.88,.93],low:[.97,.95,.88],sea:[.43,.64,.72],grade:[1.05,1.03,.98],night:0},
    {L:.5,top:[.42,.36,.58],mid:[.93,.58,.45],low:[1,.78,.45],sea:[.72,.52,.55],grade:[1.22,.92,.74],night:0},
    {L:1,top:[.03,.06,.14],mid:[.07,.12,.25],low:[.14,.22,.38],sea:[.08,.15,.26],grade:[.46,.56,.82],night:1},
    {L:1.62,top:[.34,.42,.62],mid:[.90,.65,.58],low:[.99,.84,.62],sea:[.55,.58,.68],grade:[1.0,.93,.9],night:.2},
    {L:2,top:[.55,.72,.88],mid:[.80,.88,.93],low:[.97,.95,.88],sea:[.43,.64,.72],grade:[1.05,1.03,.98],night:0}
  ];
  function lightAt(L){
    let i=0;while(i<FRAMES.length-2&&L>FRAMES[i+1].L)i++;
    const a=FRAMES[i],b=FRAMES[i+1],t=clamp01((L-a.L)/(b.L-a.L));
    const mix=(x,y)=>x.map((v,j)=>v+(y[j]-v)*t);
    return {top:mix(a.top,b.top),mid:mix(a.mid,b.mid),low:mix(a.low,b.low),sea:mix(a.sea,b.sea),grade:mix(a.grade,b.grade),night:a.night+(b.night-a.night)*t};
  }
  function coastWorld(name){
    const c={sky:[],stars:[],waves:[],lamp:[]};
    const G=name==='seat'?-.75:0;                      // 트럭 짐칸은 땅보다 높다
    curMat=9;
    for(let i=0;i<28;i++){const it=add(terrain,'round',0,-3+i*1.9,-58,90,.97,.2,'ffffff',0,2);it.t=i/27;c.sky.push(it);}
    curMat=0;
    c.sun=add(terrain,'orb',14,20,-56,4,4,.3,'fff2c4',0,2);
    c.moon=add(terrain,'orb',-16,17,-56,2.2,2.2,.3,'f4f2e0',0,2);
    for(let i=0;i<80;i++){const it=add(terrain,'orb',-44+((i*37)%88),7+((i*53)%26),-57,.11,.11,.05,'ffffff',0,2);it.hide=true;c.stars.push(it);}
    for(const [x,r] of [[-34,14],[30,16],[-12,9],[16,8]])add(terrain,'orb',x,-.9+G,-58,r,r*.3,7,'aebcc8');
    // 모래와 눈, 바다
    add(terrain,'round',0,-.1+G,-1,34,.1,9,'cdbfa3');
    curMat=6;add(terrain,'round',0,-.1+G,20,34,.1,12,'eef2f4');
    for(const [x,z,w,d] of [[-5,2.6,2.4,1.1],[6,3.5,3.0,1.2],[-9,-3,1.6,1.8],[3.4,-4.6,2.2,1.2],[-2.5,-6,1.5,.9],[10,-1,1.8,2.2],[-12,3,2.5,1.6]])add(terrain,'flat',x,.01+G,z,w,1,d,'f3f6f7');
    curMat=0;
    c.sea=add(terrain,'round',0,-.3+G,-46,45,.1,36,'6ea3b8');
    add(terrain,'flat',0,-.195+G,-9.6,45,1,.35,'f7fbfc');
    c.moonPath=[];for(let k=0;k<9;k++){const it=add(terrain,'flat',-8-k*.15,-.19+G,-10-k*4.5,.5+k*.18,1,.1,'dbe3f5',0,2);it.hide=true;it.k=k;c.moonPath.push(it);}
    for(let k=0;k<22;k++){const it=add(terrain,'flat',-30+((k*19)%61),-.19+G,-20,1.4+(k%4)*.5,1,.05,'f4fafb');it.z0=-12-((k*11)%48);c.waves.push(it);}
    // 왼쪽 절벽과 바위
    for(const [x,z,w,h,d] of [[-13,-17,4,1.0,4.5],[-11,-16,3,2.0,3.2],[-9.5,-15,2,2.8,2.0]]){
      block(x,h/2-.05+G,z,w,h/2+.4,d,'b09a78');block(x,h+.35+G,z,w*.9,.12,d*.9,'eef0ec');
    }
    for(const [x,z,r] of [[7,-6,.9],[9.5,-9,1.3],[-5.5,-8,.7]]){orb(x,-.1+G,z,r,r*.55,r*.8,'8f98a0');orb(x,r*.4+G,z,r*.7,.12,r*.55,'eef0ec');}
    return c;
  }
  // 트럭 모델: 왼쪽에 짐칸이 있는 옆모습 (f=-1)
  function truckModel(T,k,f){
    const b=(dx,y,dz,a,h,d,col)=>block(T.x+f*dx*k,y*k,T.z+dz*k,a*k,h*k,d*k,col);
    const body='4f6f86',dark='2f3d49';
    b(0,.55,0,1.4,.28,.6,body);b(-.98,.78,0,.4,.15,.56,body);b(-.3,1.1,0,.55,.3,.55,body);
    for(const sd of [-1,1])glass(T.x+f*(-.3)*k,1.14*k,T.z+sd*.56*k,.42*k,.22*k,.02*k,'b9d0dc');
    glass(T.x+f*(-.82)*k,1.14*k,T.z,.02*k,.22*k,.46*k,'b9d0dc');
    b(-.3,1.42,0,.56,.04,.56,'eef0ec');
    b(.72,.9,.58,.66,.18,.03,dark);b(.72,.9,-.58,.66,.18,.03,dark);b(1.38,.9,0,.03,.18,.58,dark);
    b(.72,.78,0,.64,.04,.56,'39454f');b(.72,.95,0,.6,.05,.5,'eef0ec');
    for(const sx of [-.9,.85])for(const sz of [-1,1]){orb(T.x+f*sx*k,.3*k,T.z+sz*.6*k,.3*k,.3*k,.12*k,'26262a');orb(T.x+f*sx*k,.3*k,T.z+sz*.66*k,.14*k,.14*k,.06*k,'9aa0a6');}
    for(const sz of [-1,1])orb(T.x+f*(-1.38)*k,.78*k,T.z+sz*.36*k,.05*k,.07*k,.1*k,'ffe8b0');
  }
  function buildCampOutside(){
    newRoom();
    curBounds={minX:-2.75,maxX:-2.45,minZ:.85,maxZ:1.15};
    lamps=[0,60,0,0,60,0];
    curExtra={persp:true,noAO:true};
    camp.coast.outside=coastWorld('outside');
    curMat=0;
    const T={x:0,z:0};
    shade(T.x,T.z,2.6,1.2);
    truckModel(T,1.35,-1);                       // 코는 오른쪽, 짐칸(트렁크)은 왼쪽 끝
    places=[{id:'tailgate',label:'트렁크 열기',x:-1.85,y:1.6,z:0,px:-2.6,pz:1.0,range:9,always:true,action:()=>changeRoom('campSeat',0,0,0)}];
    finishRoom('campOutside');
  }
  function buildCampSeat(){
    newRoom();
    curBounds={minX:-.01,maxX:.01,minZ:-.01,maxZ:.01};
    lamps=[0,60,0,0,60,0];
    curExtra={persp:true,noAO:true};
    const c=camp.coast.seat=coastWorld('seat');
    // 짐칸 안쪽: 합판 벽, 천장, 커튼, 열린 뒷문틀 (넓게)
    curMat=4;
    block(0,-.08,0,1.8,.08,1.9,'5a4a3a');
    for(const sd of [-1,1]){block(sd*1.8,.55,0,.06,.55,1.9,'b08a58');block(sd*1.78,1.5,-.6,.05,.5,.3,'7d7468');block(sd*1.78,1.5,.2,.05,.5,.3,'7d7468');}
    block(0,2.15,0,1.85,.05,1.9,'b08a58');
    for(const sd of [-1,1])block(sd*1.5,1.1,-1.86,.07,1.1,.07,'e9e3d6');
    block(0,2.1,-1.86,1.57,.08,.07,'e9e3d6');
    block(0,-.15,-2.15,1.5,.03,.28,'3b4650');
    // 담요
    curMat=2;
    flat(-.1,.03,-.55,1.1,1.2,'a8707a');
    for(let i=-5;i<=5;i++)flat(-.1+i*.22,.035,-.55,.012,1.18,'dcb3ac');
    for(let i=-5;i<=5;i++)flat(-.1,.035,-.55+i*.21,1.08,.012,'dcb3ac');
    // 오른쪽 선반: 보온병, 찻잔, 펼친 시집
    curMat=4;
    block(1.0,.4,-.65,.72,.03,.52,'b08560');block(1.6,.2,-.65,.03,.2,.03,'7a5a40');block(.4,.2,-.65,.03,.2,.03,'7a5a40');
    curMat=0;
    const mug={x:.55,z:-.42};
    block(mug.x,.5,mug.z,.07,.07,.07,'e8e2cf');block(mug.x+.09,.5,mug.z,.015,.04,.03,'e8e2cf');
    camp.tea=add(props,'orb',mug.x,.53,mug.z,.06,.012,.06,'8a4b2a');camp.tea.hide=true;camp.tea.base=.53;
    camp.thermos=[];
    for(let i=0;i<17;i++){const cap=i>=14,r=cap?.05:.056;const it=add(props,'orb',.88,.5,-.55,r,r,r,cap?'cfc9bb':(i>=6&&i<=8)?'86a89d':'6f8f86');it.s=i/16*.30;camp.thermos.push(it);}
    placeThermos(0,0);
        camp.stream=add(props,'round',.7,.65,-.5,.006,.1,.006,'b8742f');camp.stream.hide=true;camp.drops=[];for(let i=0;i<5;i++){const d=add(props,'orb',.56,.6,mug.z,.01,.012,.01,'c98a45');d.hide=true;camp.drops.push(d);}
    curMat=0;
    block(.95,.44,-.98,.2,.012,.14,'ece3cf');block(.7,.44,-.98,.2,.012,.14,'ece3cf');block(.83,.43,-.98,.012,.01,.14,'a89a80');
    for(let r=0;r<4;r++){block(.95,.452,-1.04+r*.045,.15,.002,.004,'8d8678');block(.7,.452,-1.04+r*.045,.15,.002,.004,'8d8678');}
    // 담요 위의 컵라면(처음엔 숨김): 원통형 컵, 라벨, 가는 면발, 건더기, 젓가락
    const R={x:-.28,z:-.22};
    camp.ramenParts=[];camp.strands=[];camp.chops=[];camp.liftStr=[];
    const rp=(m,dx,y,dz,a,b2,c2,col,kind=0)=>{const it=add(props,m,R.x+dx,y,R.z+dz,a,b2,c2,col,0,kind);it.hide=true;camp.ramenParts.push(it);return it;};
    const cupCol=['f1eee4','c9423a','c9423a','c9423a','f3e6b8','c9423a','c9423a','f0c23e','f1eee4'];
    for(let i=0;i<17;i++){const r=.068+i*.0022,cc=cupCol[Math.min(8,Math.floor(i/2))];rp('orb',0,.03+i*.0165,0,r,.026,r,cc);}
    rp('round',0,.16,.093,.045,.012,.004,'fff3d0');
    rp('orb',0,.305,0,.112,.012,.112,'ece7d8');
    camp.broth=rp('round',0,.298,0,.094,.004,.094,'b4631f');
    camp.lidParts=[rp('orb',0,.318,0,.108,.008,.108,'d9d3c3'),rp('orb',0,.327,0,.03,.004,.03,'c9423a')];
    camp.flap=rp('round',0,.35,-.105,.1,.05,.006,'d9d3c3');
    const nc=['f0d27a','e8c25a','f4dc8c','e3b94e'];
    for(let i=0;i<18;i++){
      const a=i*2.4,rr=(i%5)*.017+.01;
      const n=rp('orb',Math.cos(a)*rr,.312+(i%3)*.007,Math.sin(a)*rr,.06,.008,.008,nc[i%4]);n.yaw=i*1.1;camp.strands.push(n);
    }
    rp('orb',.03,.335,.02,.012,.01,.012,'4f9a45');rp('orb',-.04,.335,-.02,.012,.01,.012,'4f9a45');rp('orb',.0,.338,.04,.012,.01,.012,'e07a3a');rp('orb',-.02,.34,.0,.016,.012,.016,'f3e9c9');
    camp.veg=camp.ramenParts.slice(-4);
    for(const sd of [-1,1]){const c=rp('round',sd*.018,.33,.02,.005,.005,.12,'b08560');c.yaw=sd*.12;camp.chops.push(c);}
    for(let i=0;i<5;i++){const it=rp('orb',0,.4,0,.005,.055,.005,i%2?'f0d27a':'e8c25a');camp.liftStr.push(it);}
    camp.steam=[];
    for(let i=0;i<5;i++){const it=add(props,'orb',R.x,.4,R.z,.03,.03,.03,'f0f2f2');it.hide=true;it.kind2=i;camp.steam.push(it);}
    for(let i=0;i<4;i++){const it=add(props,'orb',mug.x,.6,mug.z,.025,.025,.025,'f0f2f2');it.hide=true;it.kind2=i+5;camp.steam.push(it);}
    // 처음부터 놓여 있는 돌들: 쌓을 자리의 밑돌, 옆에 흩어진 돌
    camp.stoneLoose=[];camp.stoneN=0;camp.stoneDone=false;camp.stoneAnim=null;
    add(props,'orb',.15,.1,-1.2,.16,.06,.12,'8d9399');
    for(const [x,z,r] of [[-.55,-1.35,.05],[.95,-1.2,.04],[.75,-1.45,.06],[-.8,-1.2,.04]])add(props,'orb',x,.04+r*.3,z,r,r*.55,r*.8,'9aa0a6');
    for(const [x,z,a,b2,c2,ty] of [[-.4,-1.15,.12,.05,.1,.21],[-.65,-1.25,.09,.045,.07,.305],[-.2,-1.3,.06,.04,.05,.39]]){
      const st=add(props,'orb',x,.04+b2,z,a,b2,c2,'a1a7ad');st.home=[x,.04+b2,z];st.goal=[.15,ty,-1.2];camp.stoneLoose.push(st);
    }
    // 밤의 랜턴
    curMat=0;
    add(props,'orb',-1.2,1.75,-.35,.07,.09,.07,'ffd890',0,2).lantern=true;
    const glow=add(lights,'flat',-.35,.05,-.5,1.2,1,1.2,'ffc784',0,4);glow.night=true;glow.hide=true;c.lamp.push(glow);
    places=[
      {id:'stones',label:'돌 쌓기',x:-.1,y:.4,z:-1.2,px:0,pz:0,range:9,always:true,gone:()=>!camp.stonePhase||camp.stoneDone||camp.busy,action:()=>stackStones()},
      {id:'thermos',label:'보온병',x:.88,y:.95,z:-.55,px:0,pz:0,range:9,always:true,gone:()=>camp.teaDone||camp.busy,action:()=>pourTea()},
      {id:'ramen',label:'컵라면',x:R.x,y:.5,z:R.z,px:0,pz:0,range:9,always:true,gone:()=>!camp.ramen||camp.busy||camp.done,action:()=>handleRamen()}
    ];
    finishRoom('campSeat');
  }
  function campCam(){
    persp=true;
    const tan=Math.tan((room==='campSeat'?34:28)*Math.PI/180);lensY=tan;lensX=tan*16/9;
    if(WISH){const asp=canvas.width/canvas.height;lensX=tan*(asp<1?1.02:16/9);lensY=lensX/asp;}   // 세로 화면: 가로 시야를 유지하고 세로를 늘린다
    if(room==='campSeat'){
      camera.eye=WISH?[.05,.8,.3]:[0,.8,.75];camera.forward=normalize(WISH?[-.02,-.34,-1]:[0,-.1,-1]);
    }else{
      camera.eye=[1.6,2.15,7.4];camera.forward=normalize([-.32,-.17,-1]);
    }
    camera.right=normalize(cross(camera.forward,[0,1,0]));
    camera.up=cross(camera.right,camera.forward);
  }
  function updateCamp(dt){
    camp.t+=dt;
    if(camp.clock){
      if(!camp.pause){camp.clock.t+=dt*camp.rate;camp.L=Math.min(1,camp.clock.t/14.6);}
      if(!camp.stoneOffered&&camp.clock.t>=6.6){
        camp.stoneOffered=true;camp.pause=true;camp.busy=true;$('#fast').hidden=true;
        say([{title:'',text:'(돌을 쌓아 소원을 빌어보자)'}],()=>{camp.busy=false;camp.stonePhase=true;updateHint();});
      }
      if(camp.clock&&camp.clock.t>=14.6){camp.clock=null;camp.L=1;camp.nightIdle=true;if(WISH){setTimeout(()=>{$('#wishEnd').hidden=false;},1800);}else{const f=$('#fast');f.textContent='눈을 감고 잠들기';f.hidden=false;}updateHint();}
    }
    if(camp.lerp){
      camp.lerp.t+=dt;const k=clamp01(camp.lerp.t/camp.lerp.dur);
      camp.L=camp.lerp.from+(camp.lerp.to-camp.lerp.from)*(k*k*(3-2*k));
      if(k>=1)camp.lerp=null;
    }
    const L=room==='campOutside'?0:camp.L,c=room==='campOutside'?camp.coast.outside:camp.coast.seat;
    const lt=lightAt(L);
    for(const it of c.sky){
      const col=it.t<.3?lt.low.map((v,j)=>v+(lt.mid[j]-v)*(it.t/.3)):lt.mid.map((v,j)=>v+(lt.top[j]-v)*((it.t-.3)/.7));
      it.color=col;
    }
    c.sea.color=lt.sea;
    grade.splice(0,3,...lt.grade);fog.splice(0,4,...lt.low,.012);
    // 해와 달, 별
    const sunH=L<=1?(L<.5?20-34*L:3-(L-.5)*22):(L<1.62?-8:-8+(L-1.62)*60),sunX=L<=1?14-14*L:14;
    c.sun.at[0]=sunX;c.sun.at[1]=Math.max(-12,sunH);
    const warm=clamp01(1-Math.abs(L-.5)*3);
    c.sun.color=[1,.95-warm*.3,.77-warm*.45];c.sun.size=[4+warm*1.6,4+warm*1.6,.3];
    c.sun.hide=c.sun.at[1]<-4;
    const night=lt.night;
    c.moon.hide=night<.5;for(const st of c.stars)st.hide=night<.5;
    for(const g of c.lamp)g.hide=night<.3;
    for(const m of c.moonPath){m.hide=night<.5;m.size=[.5+m.k*.18+Math.sin(camp.t*1.6+m.k)*.15,1,.08+Math.sin(camp.t*2.1+m.k*2)*.03];}
    c.stars.forEach((st,i)=>{if(night>=.5){const f=.75+.25*Math.sin(camp.t*1.3+i*1.7);st.size=[.11*f,.11*f,.05];}});
    for(const it of props)if(it.lantern)it.hide=night<.3;
    // 파도: 먼바다에서 해안으로 천천히 밀려온다
    for(const w of c.waves){const z=-60+((((w.z0+60)+camp.t*1.1)%50)+50)%50;w.at[2]=z;}
    // 돌 쌓기
    if(camp.stoneAnim){
      const a=camp.stoneAnim;a.t+=dt;const u=clamp01(a.t/1.6),st=camp.stoneLoose[a.i];
      const ez=x=>x*x*(3-2*x),h=st.home,g=st.goal;
      if(u<.25){const k=ez(u/.25);st.at[0]=h[0];st.at[2]=h[2];st.at[1]=h[1]+.16*k;}
      else if(u<.75){const k=ez((u-.25)/.5);st.at[0]=h[0]+(g[0]-h[0])*k;st.at[2]=h[2]+(g[2]-h[2])*k;st.at[1]=h[1]+.16+(g[1]+.07-h[1]-.16)*k;}
      else{const k=ez((u-.75)/.25);st.at[0]=g[0];st.at[2]=g[2];st.at[1]=g[1]+.07*(1-k);}
      st.yaw=u>.9?Math.sin((u-.9)*60)*.05*(1-u)*10:0;
      if(u>=1){
        st.at[0]=g[0];st.at[1]=g[1];st.at[2]=g[2];st.yaw=0;
        camp.stoneAnim=null;
        if(a.i>=2){
          setTimeout(()=>openWish(),600);
        }else camp.busy=false;
      }
    }
    // 차 따르기
    if(camp.pour){
      const q=camp.pour;q.t+=dt;const u=q.t/2.8;
      const ease=x=>x*x*(3-2*x);
      const lift=ease(u<.2?u/.2:u>.9?(1-u)/.1:1);
      const tilt=ease(u<.18?0:u<.4?(u-.18)/.22:u<.8?1:u<.95?(.95-u)/.15:0);
      placeThermos(lift,tilt);
      const spout=camp.thermos[16],pouring=u>.42&&u<.8;
      camp.stream.hide=!pouring;
      if(pouring){
        const top=spout.at[1]-.02,bot=.56+.04*clamp01((u-.42)/.35),sx=spout.at[0]-.03;
        camp.stream.at[0]=sx;camp.stream.at[1]=(top+bot)/2;camp.stream.at[2]=-.42;camp.stream.size=[.005+Math.sin(q.t*30)*.001,(top-bot)/2,.005];
        camp.drops.forEach((d,i)=>{const ph=(q.t*3.4+i/5)%1;d.hide=false;d.at[0]=sx+Math.sin(ph*6.28+i)*.02*ph;d.at[1]=bot+.03+ph*.05;d.at[2]=-.42;});
      }else camp.drops.forEach(d=>d.hide=true);
      camp.tea.hide=u<.46;
      camp.tea.at[1]=.5+.05*clamp01((u-.46)/.34);
      if(u>=1){
        camp.pour=null;camp.tea.at[1]=camp.tea.base;placeThermos(0,0);
        camp.stream.hide=true;camp.drops.forEach(d=>d.hide=true);
        camp.busy=false;camp.teaDone=true;afterTea();
      }
    }
    // 김
    const tw=camp.t;
    for(const st of camp.steam){
      const isMug=st.kind2>=5,vis=isMug?(camp.teaDone&&!camp.done||camp.pour&&false):(camp.ramen&&camp.lid>.5&&camp.bites<4);
      st.hide=!vis;if(!vis)continue;
      const ph=((tw*.35+st.kind2*.19)%1);
      const bx=isMug?.55:-.28,bz=isMug?-.42:-.22,by=isMug?.58:.36;
      st.at[0]=bx+Math.sin(tw*1.3+st.kind2)*.025;st.at[1]=by+ph*.28;st.at[2]=bz;
      const sz=.02+ph*.03;st.size=[sz,sz,sz];
    }
    if(camp.ramen){
      const open=camp.lid>.5,hideN=[0,5,10,15,18][camp.bites];
      for(const it of camp.ramenParts)it.hide=false;
      for(const it of camp.lidParts)it.hide=open;
      camp.flap.hide=!open;camp.broth.hide=!open;
      camp.strands.forEach((n,i)=>{n.hide=!open||i<hideN;});
      for(const v of camp.veg)v.hide=!open||camp.bites>=2;
      for(const c of camp.chops)c.hide=!open;
      for(const l of camp.liftStr)l.hide=true;
      // 한 입: 젓가락이 면발을 집어 올려 앞쪽(입)으로 가져간다
      const b=camp.bite;
      if(b){
        b.t+=dt;const u=b.t/1.2;
        const out=clamp01((u-.1)/.45),back=clamp01((u-.6)/.35);
        const lx=-.28+.03*out,ly=.34+.2*Math.sin(Math.min(1,u/.6)*Math.PI/2)*(1-back*.7),lz=-.22+.4*out*(1-back);
        if(u<.95)camp.liftStr.forEach((l,i)=>{l.hide=false;l.at[0]=lx+(i-2)*.008;l.at[1]=ly-.05-(i%2)*.012;l.at[2]=lz+(i-2)*.004;});
        camp.chops.forEach((c,i)=>{c.at[1]=ly+.03;c.at[2]=lz-.05;c.at[0]=lx+(i?.012:-.012);});
        if(u>=1){camp.bite=null;camp.chops.forEach((c,i)=>{c.at[0]=-.28+(i?.018:-.018);c.at[1]=.33;c.at[2]=-.22+.02;});}
      }
    }
  }
  function placeThermos(lift,tilt){
    const th=tilt*110*Math.PI/180,bx=.88-.03*lift,by=.49+.35*lift,bz=-.55+.13*lift;
    for(const it of camp.thermos){it.at[0]=bx-it.s*Math.sin(th);it.at[1]=by+it.s*Math.cos(th);it.at[2]=bz;}
  }

  /* ───────── 소원 빌기 사이트: 차박 장면의 노을 + 돌 쌓기만 따로 연다 ───────── */
  function startWish(){
    mode='play';playing=true;waiting=false;$('#guide').hidden=true;$('#veil').hidden=true;
    useRoom('campSeat');
    // 해가 저물기 전(낮)부터 시작해서, 노을 때 시간이 멈추면 돌 쌓기가 시작된다(기존 차박 장면의 흐름 그대로)
    Object.assign(camp,{clock:{t:0},rate:.85,pause:false,stoneOffered:false,teaDone:true,done:true,ramen:false,busy:false});
    camp.L=0;
    $('#fast').hidden=true;
    // 대사가 떠 있을 땐 화면 어디를 눌러도 다음으로 넘어간다(그 터치로 돌이 같이 쌓이지는 않는다)
    addEventListener('pointerdown',e=>{
      if($('#moment').hidden||e.target.closest('#moment'))return;
      e.stopPropagation();e.preventDefault();advance();
    },true);
    canvas.addEventListener('pointerdown',e=>{
      if(room==='campSeat'&&camp.stonePhase&&!camp.busy&&!camp.stoneDone&&!camp.wishOpen&&$('#moment').hidden){e.preventDefault();stackStones();updateHint();}
    });
  }
  async function sendWish(text){
    if(!WISH_ENDPOINT||!text)return true;
    try{await fetch(WISH_ENDPOINT,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({wish:text.slice(0,100)})});return true;}
    catch(e){return false;}
  }
  function openWish(){
    camp.wishOpen=true;const box=$('#wish');box.hidden=false;const inp=$('#wishText');inp.value='';setTimeout(()=>inp.focus(),50);
  }
  async function submitWish(){
    const text=$('#wishText').value.trim();
    if(WISH){
      if(!text){$('#wishText').focus();return;}
      const btn=$('#wishOk');btn.disabled=true;
      const ok=$('#wishHp').value?true:await sendWish(text);
      btn.disabled=false;
      if(!ok){$('#wishNote').textContent='보내지 못했어요. 잠시 뒤 다시 눌러 주세요.';return;}
    }
    $('#wish').hidden=true;$('#wishText').blur();camp.wishOpen=false;
    camp.wishText=WISH?'':text;                           // 소원은 화면에 남기지 않는다
    const done=()=>{camp.busy=false;camp.stoneDone=true;camp.stonePhase=false;camp.pause=false;
      if(camp.clock&&!WISH){const f=$('#fast');f.textContent='4배속 ▶▶';f.hidden=false;}updateHint();};
    if(WISH){camp.wishText='';$('#wishText').value='';$('#blessing').hidden=false;done();return;}      // 소원을 보내자마자 아래 대사로      // 터치 없이 바로 해가 저문다
    say([text?{title:'나',text}:{title:'',text:'(말없이 마음속으로 소원을 빌었다.)'}],done);
  }
  function stackStones(){
    if(camp.busy||camp.stoneAnim||camp.stoneDone)return;
    camp.busy=true;camp.stoneAnim={i:camp.stoneN++,t:0};
  }
  function pourTea(){
    if(camp.busy||camp.teaDone)return;
    camp.busy=true;camp.pour={t:0};updateHint();
  }
  function afterTea(){
    say([L('나','이렇게 멀리나와 힐링하니 쓸쓸한 마음이 덮이는 것 같아. 우리 남편도 쓸쓸할텐데 다음엔 손주랑 가족들이랑 다 같이 와야겠다.'),
      L('나','바다를 보고 있으니까 컵라면이 당기네...'),L('나','이런 데서 먹는 라면이 또 그렇게 맛있는데.')],
      ()=>{camp.ramen=true;camp.lid=0;updateHint();});
  }
  function handleRamen(){
    if(camp.busy||!camp.ramen||camp.done||camp.bite)return;
    if(camp.lid<.5){camp.lid=1;updateHint();return;}
    camp.bites++;camp.bite={t:0};
    if(camp.bites>=4){
      camp.done=true;updateHint();
      say([L('나','아이고, 맛있다. 별것 아닌데 이런 게 참 좋네.')],()=>startOvernight());
    }else updateHint();
  }
  function startOvernight(){
    camp.busy=true;
    say([L('','(바다를 바라보는 사이 해가 기운다.)')],()=>{
      camp.clock={t:0};camp.rate=1;$('#fast').textContent='4배속 ▶▶';$('#fast').hidden=false;camp.busy=false;updateHint();
    });
  }
  function nightFalls(){
    camp.busy=true;updateHint();
    $('#fade').style.opacity=1;
    setTimeout(()=>{
      camp.L=1.62;
      $('#fade').style.opacity=0;
      camp.lerp={from:1.62,to:2,t:0,dur:2.2};
      setTimeout(()=>{
        say([L('나','아이고, 잘 잤다.'),L('나','아침 바다도 참 좋네.')],()=>{
          say([L('나','슬슬 집에 돌아가야겠네.'),L('나','오랜만에 기분 전환 제대로 했다.')],()=>startReturn());
        });
      },2400);
    },1300);
  }

  /* ───────── 주방: 손주가 좋아하는 음식을 식탁으로 ───────── */
  const kitchen={dishes:[],served:0,anim:null};
  const DISH_SPECS=[
    {id:'galbi',name:'갈비찜',cx:-.95,tx:-.8,tz:.45,parts:[['round',0,0,0,.34,.02,.26,'f4f1e8'],['orb',-.1,.07,0,.12,.07,.1,'7a3b22'],['orb',.08,.07,.04,.11,.065,.09,'8b4527'],['orb',0,.1,-.06,.09,.06,.08,'6e331d'],['orb',.15,.06,-.08,.04,.03,.04,'e07a3a'],['orb',-.16,.06,.07,.04,.03,.04,'e07a3a']]},
    {id:'japchae',name:'잡채',cx:-.3,tx:0,tz:.45,parts:[['round',0,0,0,.3,.02,.24,'f4f1e8'],['orb',0,.07,0,.2,.07,.16,'8a6a4a'],['orb',-.07,.12,0,.03,.02,.03,'4f9a45'],['orb',.06,.12,.03,.03,.02,.03,'e07a3a'],['orb',0,.13,-.05,.03,.02,.03,'c9423a'],['orb',.1,.1,-.04,.03,.02,.03,'4f9a45']]},
    {id:'jeon',name:'전',cx:.35,tx:.8,tz:.45,parts:[['round',0,0,0,.3,.02,.24,'f4f1e8'],['orb',-.1,.04,0,.11,.025,.1,'e0b24a'],['orb',.1,.05,.02,.11,.025,.1,'d9a640'],['orb',0,.075,-.05,.1,.025,.09,'e8bd55']]},
    {id:'fruit',name:'과일',cx:1.0,tx:0,tz:.85,parts:[['orb',0,.03,0,.24,.05,.2,'cfd8dd'],['orb',-.08,.1,0,.07,.07,.07,'c9423a'],['orb',.08,.1,.02,.07,.07,.07,'e0873a'],['orb',0,.12,-.07,.06,.06,.06,'e9d36a']]}
  ];
  function buildKitchen(){
    newRoom();
    buildShell([]);
    lamps=[-1.0,2.0,-3.2,1.0,2.0,-3.2];
    curMat=4;
    // 조리대와 윗장
    shade(0,-2.7,2.8,.6);obstruction(0,-2.7,2.7,.5);
    block(0,.5,-2.95,2.7,.5,.42,'c9a77a');
    block(0,1.02,-2.9,2.75,.04,.5,'e6dccb');
    block(0,2.2,-3.35,2.7,.45,.28,'ba956f');
    for(let x=-2.2;x<=2.3;x+=1.1)block(x,2.2,-3.06,.01,.42,.01,'8d6f4f');
    block(-2.2,1.06,-2.9,.34,.03,.26,'aeb7bd');                       // 싱크
    block(2.0,1.2,-3.0,.2,.2,.14,'dcd5c4');
    // 식탁과 의자
    shade(0,.65,1.6,.95);obstruction(0,.65,1.5,.85);
    block(0,.78,.65,1.5,.05,.85,'a8794f');
    for(const sx of [-1,1])for(const sz of [-1,1])block(sx*1.35,.38,.65+sz*.7,.05,.38,.05,'7a5638');
    curMat=0;
    for(const [x,z,back] of [[-.55,-.7,-1],[.55,-.7,-1],[-.55,2.0,1],[.55,2.0,1]]){
      block(x,.45,z,.28,.04,.28,'8a5a3a');for(const dx of [-.22,.22])for(const dz of [-.22,.22])block(x+dx,.22,z+dz,.03,.22,.03,'6d482f');
      block(x,.8,z+back*.26,.28,.28,.03,'8a5a3a');
    }
    add(lights,'flat',-.4,.07,.4,1.6,1,1.6,'ffe2a6',0,3);
    // 접시들: 처음엔 조리대 위
    kitchen.dishes=[];kitchen.served=0;kitchen.anim=null;
    for(const d of DISH_SPECS){
      const items=d.parts.map(([m,dx,dy,dz,a,b,c,col])=>{const it=add(props,m,d.cx+dx,1.07+dy,-2.85+dz,a,b,c,col);it.off=[dx,dy,dz];return it;});
      kitchen.dishes.push({spec:d,items,done:false});
    }
    places=DISH_SPECS.map((d,i)=>({id:'dish_'+d.id,label:d.name,x:d.cx,y:1.5,z:-2.85,px:d.cx,pz:-1.85,range:1.3,gone:()=>kitchen.dishes[i].done||!!kitchen.anim,action:()=>serveDish(i)}));
    curExtra={grade:[1.04,1.02,.97]};
    finishRoom('kitchen');
  }
  function serveDish(i){
    if(kitchen.anim)return;
    kitchen.anim={i,t:0};
  }
  function updateKitchen(dt){
    const a=kitchen.anim;if(!a)return;
    a.t+=dt;const u=clamp01(a.t/.9),e=u*u*(3-2*u),d=kitchen.dishes[a.i],sp=d.spec;
    for(const it of d.items){
      it.at[0]=sp.cx+(sp.tx-sp.cx)*e+it.off[0];
      it.at[2]=-2.85+(sp.tz+2.85)*e+it.off[2];
      it.at[1]=1.07+(.85-1.07)*e+it.off[1]+.3*Math.sin(u*Math.PI);
    }
    if(u>=1){
      kitchen.anim=null;d.done=true;kitchen.served++;updateHint();
      const n=kitchen.served;
      if(n===1)say([L('나','이건 우리 손주가 좋아하는 건데.')]);
      else if(n===2)say([L('나','사위들도 많이 먹고 갔으면 좋겠네.')]);
      else if(n===4)say([L('나','오랜만에 다 같이 밥 먹을 생각을 하니까 좋다.'),L('나','이제 슬슬 올 때가 됐는데...')],()=>changeRoom('wait',3,3,Math.PI));
    }
  }
  /* 기다림: 초침과 TV 소리, 그리고 초인종 */
  let actx=null;
  function tones(list){
    try{
      actx=actx||new (window.AudioContext||window.webkitAudioContext)();
      const t0=actx.currentTime;
      for(const [f,at,dur,vol] of list){
        const o=actx.createOscillator(),g=actx.createGain();o.type='sine';o.frequency.value=f;
        g.gain.setValueAtTime(0,t0+at);g.gain.linearRampToValueAtTime(vol,t0+at+.01);g.gain.exponentialRampToValueAtTime(.0001,t0+at+dur);
        o.connect(g);g.connect(actx.destination);o.start(t0+at);o.stop(t0+at+dur+.05);
      }
    }catch(e){}
  }
  function waitForBell(){
    visited.add('waiting');updateHint();
    tones(Array.from({length:20},(_,i)=>[i%2===0?1420:1190,i*.245,.045,.029]));
    setTimeout(()=>{
      if(room!=='wait')return;
      tones([[659,0,.63,.13],[523,.38,.78,.12]]);
      setTimeout(()=>say([L('','(초인종이 울렸다. 문을 열어 손주들을 맞이하자.)')],()=>{visited.add('bell');updateHint();}),700);
    },5200);
  }
  function welcomeFamily(){
    visited.add('welcomed');
    changeRoom('threshold',0,0,0);

  }

  /* ───────── 식사: 가족의 얼굴은 화면 밖, 옷과 손과 밥상 ───────── */
  /* 가족 장면은 모두 고정된 1인칭 시점: 얼굴은 화면 밖, 옷과 손과 밥상 (family-storyboard 참고) */
  const FP=new Set(['threshold','embrace','dining','farewell']);
  // 원작 게임 코드(source/legacy)가 그린 픽셀 아트를 그대로 렌더한 이미지
  const fpArt=$('#fpArt'),fpc=fpArt.getContext('2d');fpc.imageSmoothingEnabled=false;
  const FPIMG={};for(const n of ['threshold','embrace0','embrace1','dining','lane']){const im=new Image();im.src='family/'+n+'.png';FPIMG[n]=im;}
  let fpT=0;const fpFlakes=Array.from({length:46},(_,i)=>({x:(i*97)%480,y:(i*53)%270,s:8+(i*7)%14}));
  function drawFp(dt){
    fpT+=dt;const g=fpc;g.clearRect(0,0,480,270);g.globalAlpha=1;
    const sheet=(im,f,cols)=>{if(im.complete&&im.naturalWidth)g.drawImage(im,(f%cols)*480,Math.floor(f/cols)*270,480,270,0,0,480,270);};
    if(room==='threshold'){if(FPIMG.threshold.complete)g.drawImage(FPIMG.threshold,0,0);}
    else if(room==='embrace'){
      if(FPIMG.embrace0.complete)g.drawImage(FPIMG.embrace0,0,0);
      g.globalAlpha=Math.min(1,fpT/.9);if(FPIMG.embrace1.complete)g.drawImage(FPIMG.embrace1,0,0);g.globalAlpha=1;
    }
    else if(room==='dining')sheet(FPIMG.dining,Math.floor(dine.t*4)%28,7);
    else if(room==='farewell'){
      sheet(FPIMG.lane,Math.min(63,Math.floor(fw.el/150)),8);
      g.fillStyle='#f4f6fb';
      for(const fl of fpFlakes){fl.y+=fl.s*dt;fl.x+=Math.sin(fl.y*.08+fl.s)*.15;if(fl.y>270){fl.y=0;}g.globalAlpha=.55;g.fillRect(Math.round(fl.x),Math.round(fl.y),1,1);}
      g.globalAlpha=1;
    }
  }
  const FAB=[{dark:'835951',body:'b38362',lit:'d1a47b',trim:'dbc18f',skin:'c5987b'},
             {dark:'606958',body:'89917a',lit:'afb097',trim:'d3c5a1',skin:'c79276'},
             {dark:'4a5f66',body:'6f8386',lit:'95a2a0',trim:'b2b6a4',skin:'b98569'},
             {dark:'664a3d',body:'997054',lit:'bb936d',trim:'d1bc92',skin:'bc8c71'}];
  const FSTYLE=['knit','coat','zip','knit'];
  const HAIR=[['4a3426',1],['2a2523',0],['3a2f2a',1],['5a4638',0]];   // [머리색, 긴 머리?]
  function torso(x,z,fi,k,spoon=false){                    // 목에서 아래만: 머리는 만들지 않는다
    const f=FAB[fi],st=FSTYLE[fi],n0=props.length;
    curMat=2;
    // 몸통: 허리쪽이 조금 좁고, 어깨는 비스듬히 내려온다
    block(x,.78*k,z,.25*k,.2*k,.13*k,f.dark);
    block(x,1.0*k,z,.27*k,.2*k,.14*k,f.body);
    orb(x,1.2*k,z,.27*k,.09*k,.13*k,f.body);
    for(const sd of [-1,1]){
      orb(x+sd*.25*k,1.2*k,z,.1*k,.055*k,.11*k,f.body);        // 내려앉은 어깨
      orb(x+sd*.31*k,1.04*k,z+.01,.055*k,.21*k,.07*k,f.body);   // 윗팔
      orb(x+sd*.325*k,.8*k,z+.03,.05*k,.17*k,.06*k,f.dark);     // 아랫팔
      orb(x+sd*.33*k,.65*k,z+.04,.052*k,.02*k,.062*k,f.trim);   // 소매 끝
      orb(x+sd*.33*k,.59*k,z+.05,.04*k,.045*k,.04*k,f.skin);    // 손
    }
    orb(x-.15*k,1.24*k,z+.06*k,.09*k,.03*k,.05*k,f.lit);         // 어깨에 닿는 빛
    // 목과 깃
    orb(x,1.38*k,z,.05*k,.07*k,.045*k,f.skin);
    if(st==='coat'){
      orb(x,1.3*k,z,.13*k,.035*k,.09*k,f.trim);
      for(const sd of [-1,1])block(x+sd*.07*k,1.2*k,z+.14*k,.025*k,.1*k,.008,'b9ab8a');
      for(let i=0;i<3;i++)orb(x+.02*k,1.0*k-i*.1*k,z+.145*k,.02*k,.02*k,.01,'dfcfab');
      for(const sd of [-1,1])block(x+sd*.14*k,.84*k,z+.142*k,.06*k,.04*k,.006,f.dark);   // 주머니
    }else if(st==='zip'){
      orb(x,1.33*k,z,.1*k,.06*k,.08*k,f.lit);                      // 세운 깃
      block(x,1.05*k,z+.143*k,.008*k,.32*k,.006,f.trim);
      block(x,1.22*k,z+.15*k,.02*k,.03*k,.008,f.trim);
      for(const sd of [-1,1])block(x+sd*.17*k,.82*k,z+.142*k,.05*k,.01,.006,f.dark);
    }else{
      orb(x,1.31*k,z,.1*k,.03*k,.08*k,f.trim);                    // 둥근 목선
      for(let i=0;i<9;i+=2)block(x,.7*k+i*.07*k,z+.136*k,.25*k,.004,.004,f.lit);   // 뜨개 코 줄무늬
      block(x,1.0*k,z+.145*k,.012*k,.28*k,.006,f.dark);
      for(let i=0;i<4;i++)orb(x,.74*k+i*.1*k,z+.15*k,.016*k,.016*k,.008,f.trim);
    }
    // 얼굴: 단순한 눈·볼·입만
    const [hc,long]=HAIR[fi],hy=1.55*k;
    curMat=0;
    orb(x,hy,z+.005,.1*k,.115*k,.1*k,f.skin);
    orb(x,hy+.05*k,z-.012,.108*k,.09*k,.108*k,hc);                  // 머리카락
    orb(x,hy+.1*k,z+.03*k,.095*k,.025*k,.05*k,hc);                  // 앞머리
    if(long)for(const sd of [-1,1])orb(x+sd*.098*k,hy-.07*k,z-.01,.03*k,.14*k,.07*k,hc);
    for(const sd of [-1,1]){
      orb(x+sd*.04*k,hy+.0*k,z+.094*k,.014*k,.018*k,.01,'2b2220');
      orb(x+sd*.065*k,hy-.03*k,z+.085*k,.022*k,.014*k,.008,'d98f80');
    }
    orb(x,hy-.012*k,z+.1*k,.012*k,.012*k,.008,f.lit);
    orb(x,hy-.05*k,z+.094*k,.022*k,.008*k,.008,'a85a52');
    return props.slice(n0);
  }

  /* ───────── Wora식 인물: worawork.vercel.app의 Player.glb 비율·색을 분석해 만든 둥근 머리 캐릭터 ─────────
     머리가 키의 절반, 가운데 가르마 보울컷, 동그란 안경, 까만 타원 눈, 작은 코, 발그레한 볼, 윤곽선 */
  function chibi(x,z,o){
    const k=o.k||1,H=1.5*k,n0=props.length,y0=o.y0||0;
    const sk=o.skin||'e8a477',hc=o.hair||'2a1b15',top=o.top||'d8cfc2',bot=o.bot||'2a2a45',shoe=o.shoe||'d9d2c8';
    const Y=v=>y0+v*H/1.5;                                   // 1.5m 기준 높이를 이 사람의 키로
    const S=v=>v*H/1.5;
    const ob=(px,py,pz,a,b,c,col)=>orb(x+S(px),Y(py),z+S(pz),S(a),S(b),S(c),col);
    const bl=(px,py,pz,a,b,c,col)=>block(x+S(px),Y(py),z+S(pz),S(a),S(b),S(c),col);
    curMat=2;
    if(!o.seated){
      for(const sd of [-1,1]){
        ob(sd*.075,.15,0,.06,.15,.065,bot);                  // 다리(바지)
        ob(sd*.075,.045,.03,.075,.045,.11,shoe);             // 신발
      }
      ob(0,.28,0,.17,.1,.12,bot);                            // 엉덩이·허벅지
    }
    ob(0,.5,0,.185,.2,.125,top);                             // 몸통(스웨터)
    ob(0,.36,.0,.19,.04,.13,o.trim||top);                    // 밑단
    ob(0,.7,.0,.12,.04,.09,o.trim||top);                     // 목선
    for(const sd of [-1,1]){
      ob(sd*.215,.6,0,.05,.075,.06,top);                     // 어깨
      ob(sd*.235,.47,.02,.045,.15,.055,top);                 // 소매
      ob(sd*.235,.33,.04,.042,.035,.05,o.trim||top);         // 소맷단
      ob(sd*.235,.27,.05,.045,.045,.045,sk);                 // 손
    }
    curMat=0;
    ob(0,.745,0,.06,.05,.055,sk);                            // 목
    // 머리
    ob(0,1.0,0,.255,.255,.235,sk);                           // 얼굴
    for(const sd of [-1,1]){ob(sd*.285,.93,0,.055,.07,.045,sk);ob(sd*.285,.935,.01,.03,.04,.02,'d98a62');}   // 귀
    // 머리카락: 뒤통수+윗머리+앞머리(가운데 가르마, 눈썹 위까지)
    ob(0,1.12,-.03,.29,.26,.26,hc);
    for(const sd of [-1,1]){
      ob(sd*.125,1.16,.12,.14,.08,.13,hc);                   // 가르마 양쪽 앞머리
      ob(sd*.25,1.0,.0,.05,.16,.2,hc);                       // 옆머리
    }
    if(o.hairKind==='long'){
      for(const sd of [-1,1]){ob(sd*.27,.82,-.03,.07,.27,.17,hc);}
      ob(0,.8,-.17,.25,.27,.1,hc);
    }else if(o.hairKind==='pony'){
      ob(.1,1.0,-.28,.06,.06,.06,'d9768a');ob(.1,.88,-.3,.06,.15,.06,hc);ob(.13,.76,-.3,.05,.08,.05,hc);
    }else if(o.hairKind==='bob'){
      for(const sd of [-1,1])ob(sd*.26,.9,.0,.06,.13,.19,hc);
    }
    // 눈·눈썹·코·볼·입
    for(const sd of [-1,1]){
      ob(sd*.095,.965,.222,.03,.047,.016,'1c1110');
      ob(sd*.088,.985,.236,.009,.012,.008,'ffffff');
      ob(sd*.1,1.065,.2,.055,.012,.018,hc);
      ob(sd*.165,.87,.2,.048,.03,.016,'e58a6c');
    }
    ob(0,.915,.245,.026,.022,.022,'e09468');
    for(let i=-3;i<=3;i++)ob(i*.016,.835-Math.abs(i)*.003*(i<0?-1:1)*0+(i*i)*.0017,.215,.01,.008,.01,'a8564a');
    if(o.glasses){
      for(const sd of [-1,1])for(let i=0;i<64;i++){const a=i/64*6.2832;ob(sd*.095+Math.cos(a)*.08,.965+Math.sin(a)*.08,.238,.0058,.0058,.0058,'4a2c1c');}
      ob(0,.97,.24,.02,.008,.01,'4a2c1c');
    }
    const items=props.slice(n0);items.forEach(it=>{it.out=true;});
    return items;
  }
  function fpBackdrop(top,low){                           // 문밖의 저녁 하늘과 눈 쌓인 땅
    curMat=9;
    for(let i=0;i<8;i++){const t=i/7,c=top.map((v,j)=>Math.round((v+(low[j]-v)*t)*255).toString(16).padStart(2,'0')).join('');
      add(terrain,'round',0,-.5+i*1.0,-8,14,.55,.2,c,0,2);}
    curMat=6;add(terrain,'round',0,-.12,-4.5,14,.1,4.5,'dfe7ee');curMat=0;
  }
  function buildThreshold(){
    newRoom();curBounds={minX:-.01,maxX:.01,minZ:-.01,maxZ:.01};
    lamps=[-1.2,2.3,.8,1.2,2.3,.8];curExtra={persp:true,noAO:true};
    fpBackdrop([.14,.17,.30],[.55,.50,.50]);
    curMat=4;
    add(terrain,'round',0,-.08,0,3.2,.05,1.6,'6f5039');
    for(const sd of [-1,1]){block(sd*1.7,1.3,-.2,.14,1.3,.16,'78634f');block(sd*1.55,1.3,-.1,.05,1.3,.1,'a98767');}
    block(0,2.7,-.2,1.85,.14,.16,'78634f');
    for(let i=0;i<5;i++)block(-1.4+i*.7,.01,.35,.34,.01,.5,i%2?'8a746c':'a08b78');
    // 문턱 앞에 선 세 사람
    fw.group=[chibi(-.95,-1.2,{k:1.02,top:'6f7a62',trim:'8c9680',bot:'34383c',hair:'211a17',glasses:true}),
              chibi(.0,-.85,{k:.78,top:'c98a5f',trim:'e0c9a0',bot:'3b3a52',hair:'231710',glasses:true}),
              chibi(.95,-1.2,{k:.98,top:'6a8794',trim:'a7b8b4',bot:'3a3d4a',hair:'2b1d17',hairKind:'long'})];
    add(lights,'flat',0,.03,-1.2,1.6,1,1.0,'ffd890',0,4);
    places=[];
    curExtra={persp:true,noAO:true,enter:()=>{
      fpT=0;fw.group[1].forEach(it=>{it.at[2]=it.base?it.base[2]:it.at[2];});
      say([L('손주','할머니! 보고 싶었어!'),L('나','아이고, 우리 강아지! 그새 또 컸네?'),L('나','얼마 전까지만 해도 할머니가 안고 다녔는데...')],()=>changeRoom('embrace',0,0,0));}};
    finishRoom('threshold');
  }
  function buildEmbrace(){
    newRoom();curBounds={minX:-.01,maxX:.01,minZ:-.01,maxZ:.01};
    lamps=[-1.2,2.3,.8,1.2,2.3,.8];curExtra={persp:true,noAO:true};
    curMat=3;
    add(terrain,'round',0,1.4,-1.6,3.5,2.0,.1,'d2b48a');                    // 현관 벽의 회반죽
    add(terrain,'round',-1.9,1.4,-1.0,.3,2.0,.7,'77634e');add(terrain,'round',1.9,1.4,-1.0,.3,2.0,.7,'746754');
    curMat=2;
    // 안겨 오는 손주: 가까이서 활짝 웃는 얼굴과 나를 향해 뻗은 두 팔
    chibi(0,-1.15,{k:1.55,y0:-.62,top:'c98a5f',trim:'e0c9a0',bot:'3b3a52',hair:'231710',glasses:true});
    curMat=2;
    for(const sd of [-1,1]){orb(sd*.62,.28,-.55,.11,.11,.6,'c98a5f');orb(sd*.5,.22,.0,.1,.09,.1,'e8a477');}
    places=[];
    curExtra={persp:true,noAO:true,enter:()=>{
      fpT=0;if(visited.has('mealDone'))say([L('손주','할머니, 다음에 또 올게!'),L('나','그래. 할머니는 언제든 좋으니까 또 와.'),L('','(손주가 가까이 다가와 안긴다.)'),
        L('손주','할머니 사랑해!'),L('나','할머니도 많이 사랑해.')],()=>changeRoom('farewell',0,0,0));
      else say([L('','(손주가 가까이 다가와 안긴다.)'),L('나','이제 할머니보다 더 크겠다.')],()=>changeRoom('dining',0,0,0));}};
    finishRoom('embrace');
  }
  const dine={hands:[],t:0};
  function buildDining(){
    newRoom();
    buildShell([]);
    lamps=[-1.0,2.0,-1.2,1.0,2.0,-1.2];
    curMat=4;
    block(0,.5,-2.95,2.7,.5,.42,'c9a77a');block(0,1.02,-2.9,2.75,.04,.5,'e6dccb');block(0,2.2,-3.35,2.7,.45,.28,'ba956f');
    block(0,.78,.65,1.7,.05,1.0,'a8794f');block(0,.805,.65,1.6,.005,.92,'efe6d2');
    for(const sx of [-1,1])for(const sz of [-1,1])block(sx*1.55,.38,.65+sz*.85,.05,.38,.05,'7a5638');
    curMat=0;
    for(const d of DISH_SPECS)for(const [m,dx,dy,dz,a,b,c,col] of d.parts)add(props,m,d.tx*1.05+dx,.86+dy,d.tz+.1+dz,a*1.1,b*1.1,c*1.1,col);
    for(const [kind,x,z] of [['kimchi',.9,.9],['greens',-.9,.95]]){add(props,'orb',x,.87,z,.1,.04,.1,'f4f1e8');add(props,'orb',x,.91,z,.07,.04,.07,kind==='kimchi'?'c9423a':'5f9a4a');}
    for(const [x,z] of [[-.55,-.25],[.55,-.25],[-1.2,.45],[1.2,.45],[-1.2,1.0],[1.2,1.0]]){
      add(props,'orb',x,.86,z,.1,.05,.1,'f4f1e8');add(props,'orb',x,.9,z,.08,.04,.08,'fbfaf4');
    }
    // 둘러앉은 가족: 목 아래만 (건너편과 양옆)
    chibi(-.55,-.85,{k:.9,seated:true,y0:.42,top:'e3b5a0',trim:'f3dfd2',hair:'2b1d17',hairKind:'pony'});
    chibi(.55,-.85,{k:.9,seated:true,y0:.42,top:'c98a5f',trim:'e0c9a0',hair:'231710',glasses:true});
    chibi(-1.55,.1,{k:1.0,seated:true,y0:.42,top:'6f7a62',trim:'8c9680',hair:'211a17',glasses:true});
    chibi(1.55,.1,{k:1.0,seated:true,y0:.42,top:'6a8794',trim:'a7b8b4',hair:'2b1d17',hairKind:'long'});
    // 숟가락을 든 손
    dine.hands=[];
    for(const [x,z,k] of [[-.55,-.85,.8],[.55,-.85,.74]]){
      const h=orb(x+.12,.98,z+.28,.055,.055,.055,FAB[2].skin);const sp=block(x+.12,1.04,z+.28,.012,.07,.012,'cfd3d6');dine.hands.push([h,sp,x]);
    }
    // 내 손: 아래쪽에 소매와 젓가락
    for(const sd of [-1,1]){block(sd*.42,.9,1.5,.07,.05,.22,'5f684a');orb(sd*.4,.88,1.25,.06,.05,.06,'e0b894');}
    block(.38,.88,1.1,.006,.006,.22,'b08560');block(.42,.88,1.1,.006,.006,.22,'b08560');
    add(lights,'flat',0,.9,.5,1.8,1,1.0,'ffe2a6',0,3);
    places=[{id:'meal',label:'식탁에서 함께 먹기',x:0,y:1.15,z:.2,px:0,pz:0,range:9,always:true,gone:()=>visited.has('mealDone'),action:()=>haveMeal()}];
    curExtra={persp:true,noAO:true,grade:[1.0,.96,.9]};
    finishRoom('dining');
  }
  function fpCam(){
    persp=true;
    let eye,fwd,fov=26;
    if(room==='threshold'){eye=[0,.8,.75];fwd=[0,-.03,-1];fov=30;}
    else if(room==='embrace'){eye=[0,.9,.3];fwd=[0,-.05,-1];fov=34;}
    else if(room==='dining'){eye=[0,1.35,2.6];fwd=[0,-.3,-1];fov=28;}
    else {eye=[.2,1.55,3.4];fwd=[0,-.05,-1];fov=30;}
    const tan=Math.tan(fov*Math.PI/180);lensY=tan;lensX=tan*16/9;
    camera.eye=eye;camera.forward=normalize(fwd);
    camera.right=normalize(cross(camera.forward,[0,1,0]));camera.up=cross(camera.right,camera.forward);
  }
  function updateDining(dt){
    dine.t+=dt;
    dine.hands.forEach(([h,sp,x],i)=>{const b=Math.max(0,Math.sin(dine.t*2.2+i*1.7));h.at[1]=.98+.14*b;sp.at[1]=1.04+.14*b;});
  }
  function haveMeal(){
    visited.add('mealDone');
    say([L('손주','할머니, 이거 진짜 맛있어!'),L('나','그래? 많이 먹어. 더 줄까?'),
      L('','(오랜만에 집 안이 시끌벅적하다.)'),L('','(예전에는 매일 이랬는데.)')],()=>changeRoom('embrace',0,0,0));
  }

  /* ───────── 작별: 눈 내리는 저녁 골목, 멀어지는 차 ───────── */
  const fw={el:0,t:0,phase:0,car:[],flakes:[],ang:0,cx:1.7,cz:-2.4,empty:0,said:false,group:[]};
  function buildFarewell(){
    newRoom();
    curBounds={minX:-.01,maxX:.01,minZ:-.01,maxZ:.01};
    lamps=[-2.4,2.6,-6,2.4,2.6,-12];
    curExtra={persp:true,noAO:true};
    curMat=9;
    for(let i=0;i<14;i++){const t=i/13,c=[.04+.12*(1-t)*.0+.10*(1-t),.06+.14*(1-t),.14+.18*(1-t)].map(v=>Math.round(Math.min(1,v)*255).toString(16).padStart(2,'0')).join('');
      add(terrain,'round',0,-3+i*3.6,-58,90,1.9,.2,c,0,2);}
    curMat=6;
    add(terrain,'round',0,-.1,-20,40,.1,40,'dfe7ee');
    curMat=0;
    add(terrain,'flat',0,-.0,-20,2.4,1,26,'bcc4cc');
    add(terrain,'flat',9,-.0,-16.5,10,1,2.2,'bcc4cc');                       // 옆 골목
    const wallC=['b9684f','d9c4a0','a8805f','9aa6a0'],roofC=['515f67','7a4f3f','4f5a6a'];
    for(const sd of [-1,1])for(let k=0;k<6;k++){
      const z=-3-k*7;if(sd>0&&z<-12&&z>-21)continue;
      const x=sd*5.0,c=(k+(sd>0?1:0))%4;
      block(x,1.1,z,1.7,1.1,1.8,wallC[c]);block(x,2.3,z,1.85,.16,1.95,roofC[c%3]);block(x,2.5,z,1.3,.14,1.8,roofC[c%3]);block(x,2.66,z,1.3,.05,1.75,'eef0ec');
      for(const dz of [-.8,.6])add(props,'flat',x-sd*1.72,1.3,z+dz,.02,.3,.3,'f6c37b',0,2);
      add(lights,'flat',x-sd*3.0,.02,z,1.2,1,1.3,'ffd890',0,4);
    }
    for(const sd of [-1,1])for(let k=0;k<4;k++){
      const z=-4-k*6.5,x=sd*2.6;
      block(x,1.2,z,.04,1.2,.04,'3a3d42');block(x-sd*.12,2.45,z,.14,.03,.03,'3a3d42');
      add(props,'orb',x-sd*.22,2.38,z,.1,.08,.1,'ffe2a0',0,2);
      add(lights,'flat',x-sd*.22,.02,z,1.5,1,1.5,'ffd890',0,4);
    }
    // 눈
    fw.flakes=[];
    for(let i=0;i<90;i++){const f=add(props,'orb',-7+((i*37)%140)/10,.2+((i*53)%50)/10,-1.5-((i*29)%240)/10,.025,.025,.025,'ffffff',0,2);f.sp=.5+((i*7)%10)/14;fw.flakes.push(f);}
    // 차
    fw.car=[];
    const part=(m,dx,dy,dz,a,b,c,col,kind=0)=>{const it=add(props,m,fw.cx+dx,dy,fw.cz+dz,a,b,c,col,0,kind);fw.car.push({it,off:[dx,dy,dz]});return it;};
    part('round',0,.38,0,.55,.2,1.1,'b9c4cf');part('round',0,.72,.15,.48,.18,.6,'9fb0be');
    part('round',0,.78,-.18,.42,.1,.02,'2c3640');part('round',0,.78,.52,.42,.1,.02,'2c3640');
    for(const sx of [-1,1])for(const sz of [-1,1])part('orb',sx*.55,.22,sz*.68,.2,.2,.1,'202226');
    for(const sx of [-1,1]){part('orb',sx*.38,.42,1.1,.1,.06,.03,'ff4a3a',0,2);part('orb',sx*.38,.42,-1.1,.1,.06,.03,'fff0c0',0,2);}
    fw.t=0;fw.phase=0;fw.said=false;fw.ang=0;fw.empty=0;
    places=[];
    curExtra={persp:true,noAO:true,enter:()=>{fw.t=0;fw.phase=0;fw.empty=0;fw.el=0;fw.ang=0;fw.cx=1.7;fw.cz=-2.4;say([L('나','조심해서 가라...')],()=>{fw.phase=1;fw.t=0;});}};
    finishRoom('farewell');
  }
  function updateFarewell(dt){
    const f=fw;
    for(const fl of f.flakes){fl.at[1]-=fl.sp*dt;fl.at[0]+=Math.sin(fl.at[1]*2+fl.sp*5)*dt*.12;if(fl.at[1]<0)fl.at[1]=5;}   // 눈
    if(f.phase>=1){                                       // 차: 2초 서 있다가 7.6초 동안 골목 끝으로 멀어진다
      const u=clamp((f.el-2000)/7600,0,1),e=u*u*(3-2*u);
      f.cz=-2.4-e*26;f.cx=1.7-e*1.1;
      for(const c of f.car){c.it.at[0]=f.cx+c.off[0];c.it.at[2]=f.cz+c.off[2];}
    }
    if(f.phase>=1&&f.phase<3){f.el+=dt*1000;if(f.el>=9600){f.phase=3;f.t=0;}}      // 원작의 차 움직임: 2초 정차 뒤 7.6초 동안 멀어진다
    else if(f.phase===3){
      f.t+=dt;
      if(f.t>5&&!f.said){f.said=true;say([L('','하루만 자고가지.. 아쉬워라.. 이제 집으로 들어가자....')],()=>changeRoom('quiet',-3,3,Math.PI));}   // 빈 골목을 5초
    }
  }

  /* ───────── 플레이어, 이동 ───────── */
  const SEAT={x:2.35,z:-1.8},STAND={x:1.3,z:-1.75};
  const player={x:SEAT.x,z:SEAT.z,angle:-Math.PI/2,pace:0,stride:0};
  const visited=new Set(),keys=new Set();
  let route=[],arrive=null,target=null;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let bounds={minX:-4.62,maxX:4.62,minZ:-3.22,maxZ:3.5};
  function valid(x,z){
    if(x<bounds.minX||x>bounds.maxX||z<bounds.minZ||z>bounds.maxZ)return false;
    return !obstacles.some(b=>Math.abs(x-b.x)<b.w+.28&&Math.abs(z-b.z)<b.d+.28);
  }
  function walkingRoute(x,z){
    const cell=.25,columns=Math.ceil((bounds.maxX-bounds.minX)/cell)+1,rows=Math.ceil((bounds.maxZ-bounds.minZ)/cell)+1;
    const index=(x,z)=>clamp(Math.round((z-bounds.minZ)/cell),0,rows-1)*columns+
      clamp(Math.round((x-bounds.minX)/cell),0,columns-1);
    const point=i=>[bounds.minX+i%columns*cell,bounds.minZ+Math.floor(i/columns)*cell];
    const start=index(player.x,player.z),end=index(x,z),previous=new Int32Array(columns*rows).fill(-2);
    previous[start]=-1;
    const queue=[start];
    let closest=start,metric=Infinity;
    for(let q=0;q<queue.length;q++){
      const i=queue[q],p=point(i),d=Math.hypot(p[0]-x,p[1]-z);
      if(d<metric){closest=i;metric=d;}
      if(i===end)break;
      const cx=i%columns,cz=Math.floor(i/columns);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const nx=cx+dx,nz=cz+dz;
        if(nx<0||nx>=columns||nz<0||nz>=rows)continue;
        const ni=nz*columns+nx;
        if(previous[ni]!==-2||!valid(...point(ni)))continue;
        if(dx&&dz&&(!valid(...point(cz*columns+nx))||!valid(...point(nz*columns+cx))))continue;
        previous[ni]=i;queue.push(ni);
      }
    }
    const path=[];
    while(previous[closest]!==-1){
      path.unshift(point(closest));closest=previous[closest];
    }
    const finish=path.at(-1)??[player.x,player.z];
    if(valid(x,z)&&Math.hypot(finish[0]-x,finish[1]-z)<cell*1.2)path.push([x,z]);
    return path;
  }
  function go(x,z,onArrival=null){
    route=walkingRoute(x,z);
    target=route.at(-1)??null;
    arrive=onArrival;
    if(!route.length){arrive?.();arrive=null;}
  }

  /* ───────── 대화창 ───────── */
  let pages=[],pageAt=0,afterClose=null;
  const talking=()=>!$('#moment').hidden;
  function showPage(){
    const page=pages[pageAt];
    $('#moment-title').textContent=page.title;
    $('#moment-copy').textContent=page.text;
    $('#more').hidden=pageAt>=pages.length-1;
    $('#again').hidden=!page.restart;
    $('#moment').hidden=false;
  }
  function say(list,done=null){
    pages=list;pageAt=0;afterClose=done;
    keys.clear();route=[];arrive=null;target=null;
    showPage();updateHint();
  }
  function closeMoment(){
    $('#moment').hidden=true;
    const done=afterClose;afterClose=null;
    done?.();
    updateHint();canvas.focus();
  }
  function advance(){
    if(!talking())return;
    if(pageAt<pages.length-1){pageAt++;showPage();}
    else closeMoment();
  }
  function look(place){
    if(place.door)doorShown=true;
    const g=typeof place.go==='function'?place.go():place.go;
    if(g){changeRoom(g.room,g.x,g.z,g.angle);return;}
    if(place.action){place.action();return;}
    const list=typeof place.pages==='function'?place.pages():place.pages;
    say(list,()=>visited.add(place.id));
  }
  /* 방 전환: 검게 어두워졌다가 다른 방이 밝아진다 */
  const grade=[1,1,1],fog=[0,0,0,0];
  let aoOn=true;
  let room='bedroom',busy=false,outfit=null,outdoor=false,sitting=false,dusk=0,duskGo=false,touchLock=true;
  function useRoom(name){
    const r=rooms[name];
    ({terrain,props,shadows,obstacles,lights,places,windows}=r);
    lamps=r.lamps;room=name;bounds=r.bounds;outdoor=!!r.outdoor;
    aoOn=!r.noAO;
    if(name==='lane'){grade.splice(0,3,1.08,.94,.88);fog.splice(0,4,.95,.72,.60,.028);}
    else if(name==='threshold'||name==='embrace'||name==='dining'){persp=true;grade.splice(0,3,1.0,.97,.93);fog.splice(0,4,0,0,0,0);}
    else if(name==='farewell'){persp=true;grade.splice(0,3,.78,.84,1.0);fog.splice(0,4,.09,.12,.2,.014);}
    else if(name==='campSeat'||name==='campOutside'){persp=true;}
    else if(name==='cabin'){persp=true;grade.splice(0,3,1.05,1.03,.98);fog.splice(0,4,.86,.90,.93,.024);}
    else{persp=false;setOrtho(r.cam);grade.splice(0,3,...(r.grade||[1,1,1]));fog.splice(0,4,0,0,0,0);}
    pull=0;pullGoal=0;
    const label={bedroom:'침실',living:'거실',street:'골목',cafe:'카페',lane:'귀갓길',home:'거실',travel:'침실',packing:'여행 짐',morning:'침실',trip:'거실',driveway:'집 앞',cabin:'트럭 안',campOutside:'바닷가',campSeat:'차박',back:'침실',kitchen:'주방',wait:'거실','return':'거실',dining:'식사',farewell:'골목',quiet:'거실',threshold:'현관',embrace:'현관'}[name];
    document.querySelector('h1').textContent=label;
    document.title='설렘이 머무는 곳 · '+label+' 실험판';
    for(const [n,rr] of Object.entries(rooms))for(const p of rr.places)p.button.hidden=n!==name;
    updateHint();
  }
  function changeRoom(name,x,z,angle){
    busy=true;keys.clear();route=[];arrive=null;target=null;
    $('#fade').style.opacity=1;
    setTimeout(()=>{
      useRoom(name);player.x=x;player.z=z;player.angle=angle;player.pace=0;
      doorShown=true;touchLock=true;                  // 도착한 문 앞에서 곧바로 되돌아가지 않게
      $('#fade').style.opacity=0;
      setTimeout(()=>{busy=false;updateHint();rooms[name].enter?.();},450);
    },520);
  }
  const packed=new Set();
  const hiddenItem=it=>it.hide||(it.tag&&it.tag===outfit)||(it.loose&&packed.has(it.loose))||(it.inbag&&!packed.has(it.inbag));
  const locked=()=>talking()||busy||sitting||!$('#outfit').hidden||camp.wishOpen;
  /* 카페: 친구들 테이블에 앉고, 이야기하는 동안 창밖이 노을로 물든다 */
  function sitWithFriends(){
    busy=true;keys.clear();route=[];arrive=null;target=null;
    $('#fade').style.opacity=1;
    setTimeout(()=>{
      player.x=-3;player.z=-.35;player.angle=Math.PI;player.pace=0;sitting=true;
      $('#fade').style.opacity=0;
      setTimeout(()=>{
        busy=false;
        say([L('정희','어머, 여기야! 얼른 와.'),L('미숙','얼마 만이야. 얼굴 보니까 고등학교 때 생각난다.'),
          L('나','그러게. 오는 길에 첫눈도 보고, 너희 얼굴도 보니 참 좋다.'),L('정희','우리도 보고 싶었어. 이쪽에 앉아, 자리 맡아뒀어.')],startDusk);
      },450);
    },520);
  }
  function startDusk(){
    duskGo=true;
    say([L('','(이야기를 나누는 동안에도 눈은 계속 내리고, 창밖이 노을빛으로 물들어 간다.)'),
      L('나','너희랑 이야기하다 보면 시간이 가는 줄도 모르겠다.'),L('나','다음에 또 언제 만나려나...')],
      ()=>{sitting=false;player.z=.4;visited.add('friends');changeRoom('lane',0,2.8,Math.PI);});
  }
  const lerpHex=(a,b,t)=>rgb(a).map((v,i)=>v+(rgb(b)[i]-v)*t);
  function applyDusk(t){
    for(const item of props)if(item.sky)item.color=lerpHex(item.sky[0],item.sky[1],t);
    for(const item of lights)if(item.dusk)item.color=lerpHex(item.dusk[0],item.dusk[1],t);
    $('#game').style.setProperty('--dusk',t.toFixed(3));
  }

  /* 옷걸이: 옷을 눌러 보고 선택·보류 */
  const garmentArt={
    blouse:{body:'c09589',dark:'a4766f',trim:'eed1b4',hem:92,sleeve:30},
    cardigan:{body:'777d57',dark:'46523b',trim:'b3a477',hem:104,sleeve:62},
    coat:{body:'b49a75',dark:'947d5e',trim:'694f3c',hem:130,sleeve:70}
  };
  function drawGarment(canvas,kind){
    const g=garmentArt[kind],c=canvas.getContext('2d');
    c.clearRect(0,0,canvas.width,canvas.height);
    c.strokeStyle='#5c4a3c';c.lineWidth=3;c.lineCap='round';
    c.beginPath();c.moveTo(60,22);c.lineTo(60,14);c.arc(63,10,5,Math.PI,Math.PI*2.1,false);c.stroke();
    c.strokeStyle='#8a6648';c.beginPath();c.moveTo(22,40);c.lineTo(60,22);c.lineTo(98,40);c.stroke();
    c.fillStyle='#'+g.body;
    c.beginPath();c.moveTo(34,38);c.lineTo(60,28);c.lineTo(86,38);c.lineTo(g.hem>110?94:88,g.hem);c.lineTo(g.hem>110?26:32,g.hem);c.closePath();c.fill();
    c.fillStyle='#'+g.dark;
    c.beginPath();c.moveTo(34,38);c.lineTo(14,38+g.sleeve*.9);c.lineTo(26,44+g.sleeve*.9);c.lineTo(38,56);c.closePath();c.fill();
    c.beginPath();c.moveTo(86,38);c.lineTo(106,38+g.sleeve*.9);c.lineTo(94,44+g.sleeve*.9);c.lineTo(82,56);c.closePath();c.fill();
    c.fillStyle='#'+g.trim;
    if(kind==='blouse'){for(let i=0;i<14;i++){c.beginPath();c.arc(42+(i%4)*11+(Math.floor(i/4)%2)*5,50+Math.floor(i/4)*10,2.4,0,7);c.fill();}}
    else{
      c.lineWidth=2;c.strokeStyle='#'+g.dark;c.beginPath();c.moveTo(60,30);c.lineTo(60,g.hem);c.stroke();
      const n=kind==='coat'?4:5;
      c.fillStyle='#'+g.trim;for(let i=0;i<n;i++){c.beginPath();c.arc(65,50+i*(g.hem-56)/n,2.6,0,7);c.fill();}
      if(kind==='coat'){c.fillStyle='#'+g.dark;c.beginPath();c.moveTo(60,28);c.lineTo(44,40);c.lineTo(56,64);c.closePath();c.fill();c.beginPath();c.moveTo(60,28);c.lineTo(76,40);c.lineTo(64,64);c.closePath();c.fill();}
    }
  }
  let outfitPick=null;
  for(const button of document.querySelectorAll('.garment')){
    drawGarment(button.querySelector('canvas'),button.dataset.id);
    button.addEventListener('click',()=>{
      outfitPick=button.dataset.id;
      for(const b of document.querySelectorAll('.garment'))b.classList.toggle('on',b===button);
      $('#outfit-text').textContent=outfitThoughts[outfitPick];
      $('#outfit-note').hidden=false;
    });
  }
  function openOutfit(){
    keys.clear();route=[];arrive=null;target=null;
    outfitPick=null;$('#outfit-note').hidden=true;
    for(const b of document.querySelectorAll('.garment')){b.classList.remove('on');b.hidden=outfit===b.dataset.id;}
    $('#outfit').hidden=false;updateHint();
    document.querySelector('.garment:not([hidden])')?.focus();
  }
  function closeOutfit(){$('#outfit').hidden=true;updateHint();canvas.focus();}
  $('#outfit-close').addEventListener('click',closeOutfit);
  $('#outfit-hold').addEventListener('click',()=>{
    outfitPick=null;$('#outfit-note').hidden=true;
    for(const b of document.querySelectorAll('.garment'))b.classList.remove('on');
  });
  $('#outfit-pick').addEventListener('click',()=>{
    if(!outfitPick)return;
    outfit=outfitPick;$('#outfit').hidden=true;
    say([L('나','드디어 골랐네'),L('나','아직 만나지도 않았는데 벌써 기분이 좋다.')],()=>visited.add('outfit'));
  });
  function approach(place){
    if(!playing||locked())return;
    if(room==='packing'||room==='cabin'||room==='campSeat'||room==='campOutside'||FP.has(room)){look(place);return;}
    if(Math.hypot(player.x-place.px,player.z-place.pz)<(place.range??1.15))look(place);
    else go(place.px,place.pz,()=>look(place));
  }
  const nearPlace=()=>{
    let best=null,bestD=Infinity;
    for(const p of places){if(p.gone&&p.gone())continue;const d=Math.hypot(player.x-p.px,player.z-p.pz);if(d<(p.range??1.5)&&d<bestD){best=p;bestD=d;}}
    return best;
  };
  function updateHint(){
    const hint=$('#hint');
    if(WISH){const on=camp.stonePhase&&!camp.stoneDone&&!camp.busy&&!locked();hint.hidden=!on;hint.textContent='화면을 톡 눌러 돌을 하나씩 쌓아요';return;}
    if(!playing||locked()){hint.hidden=true;return;}
    hint.hidden=false;
    const coarse=matchMedia('(pointer: coarse)').matches;
    if(coarse)hint.textContent='바닥을 눌러 걷고, 이름이 뜬 사물을 눌러 살펴보세요.';
    else if(room==='threshold'||room==='embrace')hint.textContent='';
    else if(room==='dining')hint.textContent='식탁을 눌러 가족과 함께 저녁을 먹어요';
    else if(room==='farewell')hint.textContent='';
    else if(room==='quiet')hint.textContent='남편과 이야기해요';
    else if(room==='return')hint.textContent='방향키 · WASD 이동 · 오른쪽 아래 침실 문으로 들어가 쉬어요';
    else if(room==='back')hint.textContent='방향키 · WASD 이동 · 아래쪽 방문으로 나가 주방으로 가요';
    else if(room==='kitchen')hint.textContent='조리대의 음식을 눌러 식탁으로 옮겨요 ('+kitchen.served+'/4)';
    else if(room==='wait')hint.textContent=visited.has('bell')?'왼쪽 아래 현관문을 눌러 가족을 맞이해요':'거실에서 가족을 기다려요 · 남편과 이야기해도 좋아요';
    else if(room==='campOutside')hint.textContent='트럭 뒤쪽의 트렁크를 눌러 열어요';
    else if(room==='campSeat')hint.textContent=camp.wishOpen?'소원을 적고 빌기를 눌러요':camp.stonePhase&&!camp.stoneDone?'담요 끝의 돌을 눌러 하나씩 쌓아요':camp.nightIdle?'밤바다를 천천히 바라보세요 · 준비되면 오른쪽 아래 버튼으로 눈을 감아요':camp.clock?'바다를 바라보며 시간이 흐르기를 기다려요 · 오른쪽 아래 버튼으로 빨리 감기':camp.busy?'':camp.done?'':!camp.teaDone?'선반 위 보온병을 눌러 따뜻한 차를 따라요':camp.lid<.5?'담요 위의 컵라면 뚜껑을 눌러 열어요':'컵라면을 눌러 한 입 먹어요 ('+camp.bites+'/4)';
    else if(room==='cabin')hint.textContent=drive.arrived?'왼쪽 운전석 문을 눌러 내려요':drive.mode===0?(drive.back?'핸들을 눌러 집으로 돌아가요':'핸들을 눌러 출발해요'):drive.mode===1?'화면을 다시 누르면 더 빨라져요':'바다를 찾아 굽이길을 달려요';
    else if(room==='driveway')hint.textContent='방향키 · WASD 이동 · 눈 쌓인 담장 옆 픽업트럭에 가까이 가서 E 또는 눌러서 타요';
    else if(room==='trip')hint.textContent=visited.has('tripBye')?'방향키 · WASD 이동 · 왼쪽 아래 현관문으로 나가요':'방향키 · WASD 이동 · 가까이에서 E로 남편과 이야기해요';
    else if(room==='morning')hint.textContent='방향키 · WASD 이동 · 아래쪽 방문으로 거실에 나가요';
    else if(room==='home')hint.textContent=visited.has('tripTalk')?'방향키 · WASD 이동 · 오른쪽 아래 침실 문으로 들어가 여행 짐을 챙겨요':'방향키 · WASD 이동 · 가까이에서 E로 남편과 이야기해요';
    else if(room==='travel')hint.textContent=packed.size>=5?'방향키 · WASD 이동':'방향키 · WASD 이동 · 바닥의 여행 가방을 살펴봐요 (가방 가까이에서 E 또는 눌러서)';
    else if(room==='packing')hint.textContent='챙길 물건을 눌러 가방에 담아요 · Esc로 돌아가기';
    else if(room==='lane')hint.textContent='방향키 · WASD로 골목 끝 우리 집까지 걸어가요';
    else if(room==='street')hint.textContent='방향키 · WASD 이동 · 눈 내리는 골목을 따라 왼쪽 끝 카페까지 걸어가 볼까';
    else if(room==='cafe')hint.textContent='방향키 · WASD 이동 · 창가에 앉은 친구들의 테이블로 가볼까 (테이블을 누르거나 가까이에서 E)';
    else if(room==='living')hint.textContent=outfit?'방향키 · WASD 이동 · 가까이에서 E로 살펴보기 · 왼쪽 아래 현관문으로 나갈 수 있어요':'방향키 · WASD 이동 · 가까이에서 E 또는 눌러서 살펴보기 · 외출 준비를 해볼까';
    else if(visited.has('calendar')&&visited.has('plant'))hint.textContent='방향키 · WASD 이동 · 가까이에서 E로 살펴보기 · 아래쪽 방문으로 거실에 나갈 수 있어요';
    else hint.textContent='방향키 · WASD 이동 · 가까이에서 E 또는 눌러서 살펴보기 · 오늘의 약속을 확인해볼까';
  }

  /* ───────── 도입부 시간표 ───────── */
  const T={line1:[.6,2.9],line2:[3.3,5.5],open:5.9,sit:8.7,stand:10.1,play:11.0};
  let waiting=true;                                   // 안내 화면을 닫기 전에는 도입부가 시작되지 않는다
  let introT=0,mode='intro',playing=false,doorShown=false,eyesOpenedAt=null;
  const quick=WISH||/[?&#]play\b/.test(location.search+location.hash);
  function beginPlay(){
    mode='play';playing=true;
    player.x=STAND.x;player.z=STAND.z;player.angle=-Math.PI/2;
    $('#veil').hidden=true;
    say([{title:'나',text:'오늘 무슨 약속이 있었더라…'},{title:'나',text:'달력부터 한번 볼까.'}]);
  }
  function skipIntro(){if(mode==='intro'&&!waiting){introT=T.play;beginPlay();}}
  $('#veil').addEventListener('click',skipIntro);
  const jump=/[?&#]t=([\d.]+)/.exec(location.search+location.hash);   // 예: #t=9 로 도입부 중간 장면을 바로 연다
  if(jump)introT=Math.min(+jump[1],T.play-.05);
  if(quick||jump)waiting=false;
  if(!waiting)$('#guide').hidden=true;
  else setTimeout(()=>$('#start').focus(),0);
  $('#start').addEventListener('click',()=>{waiting=false;$('#guide').hidden=true;canvas.focus();});
  if(quick&&!WISH)beginPlay();

  /* ───────── 입력 ───────── */
  const controlKeys=new Set(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright']);
  // 한글 입력 상태에서도 되도록 글자가 아니라 키의 물리 위치(KeyE, KeyW…)로 읽는다
  const keyName=event=>/^Key[A-Z]$/.test(event.code||'')?event.code.slice(3).toLowerCase():event.key.toLowerCase();
  window.addEventListener('keydown',event=>{
    if(event.target&&event.target.id==='wishText'){if(event.key==='Enter'&&!event.isComposing){event.preventDefault();submitWish();}event.stopPropagation();return;}
    if($('#controls').open)return;
    const key=keyName(event);
    if(waiting)return;                                  // 안내 화면: 버튼이 Enter·Space를 처리한다
    if(busy)return;
    if(!$('#outfit').hidden){if(key==='escape')closeOutfit();return;}
    if(room==='packing'&&!talking()){if(key==='escape')leavePacking();return;}
    if(mode==='intro'){
      if(key==='enter'||key===' '||controlKeys.has(key)){event.preventDefault();skipIntro();}
      return;
    }
    if(talking()){
      if(key==='e'||key==='enter'||key===' '){event.preventDefault();if(!event.repeat)advance();}
      else if(key==='escape')closeMoment();
      else if(controlKeys.has(key))event.preventDefault();
      return;
    }
    if(controlKeys.has(key)){
      event.preventDefault();
      keys.add(key);route=[];arrive=null;target=null;
    }else if((key==='e'||key==='enter')&&!event.repeat){
      const nearby=nearPlace();
      if(nearby)look(nearby);
    }
  });
  window.addEventListener('keyup',event=>keys.delete(keyName(event)));
  window.addEventListener('blur',()=>keys.clear());
  $('#wishOk').addEventListener('click',submitWish);
  $('#wishAgain').addEventListener('click',()=>location.reload());
  $('#fast').addEventListener('click',()=>{if(camp.nightIdle){camp.nightIdle=false;$('#fast').hidden=true;nightFalls();}else{camp.rate=4;$('#fast').hidden=true;}});
  $('#help').addEventListener('click',()=>{keys.clear();$('#controls').showModal();});
  $('#dismiss').addEventListener('click',event=>{event.stopPropagation();closeMoment();});
  $('#moment').addEventListener('click',event=>{if(event.target.id!=='again')advance();});
  $('#again').addEventListener('click',()=>{location.hash='';location.reload();});

  /* ───────── 카메라: 높은 각도의 정면 직교 시점 ───────── */
  const PITCH=60*Math.PI/180;                        // 바닥 기준 60° 아래를 내려다봄, yaw 0
  let lensY=4.45,lensX=lensY*16/9,persp=false;
  const camera={eye:null,right:null,up:null,forward:null};
  let pull=0,pullGoal=0;
  function setOrtho(o={}){
    const pitch=o.pitch??PITCH;
    persp=false;lensY=o.lens??4.45;lensX=lensY*16/9;
    camera.forward=[0,-Math.sin(pitch),-Math.cos(pitch)];
    camera.right=normalize(cross(camera.forward,[0,1,0]));
    camera.up=cross(camera.right,camera.forward);
    const lookAt=o.look??[0,.8,-.35];
    camera.eye=lookAt.map((v,i)=>v-camera.forward[i]*30);
  }
  setOrtho();
  /* 귀갓길: 할머니 뒤쪽 낮은 곳에서 골목 끝을 바라보는 원근 시점 */
  function followCamera(){
    persp=true;
    const tan=Math.tan(40*Math.PI/360);lensY=tan;lensX=tan*16/9;
    const cx=player.x*.55;
    camera.eye=[cx,3.0+pull*3.4,player.z+6.8+pull*8];
    camera.forward=normalize(sub([cx*.4,.9+pull*.4,player.z-8-pull*3],camera.eye));
    camera.right=normalize(cross(camera.forward,[0,1,0]));
    camera.up=cross(camera.right,camera.forward);
  }
  function project(x,y,z){
    const p=sub([x,y,z],camera.eye);
    const w=persp?Math.max(dot(p,camera.forward),.05):1;
    return [.5+dot(p,camera.right)/(lensX*w)*.5,.5-dot(p,camera.up)/(lensY*w)*.5];
  }
  function floorPoint(nx,ny){                         // 화면 좌표(0~1) → 바닥 좌표, 직교라 광선이 평행
    const sx=nx*2-1,sy=1-ny*2;
    if(persp){
      const dir=camera.forward.map((v,i)=>v+camera.right[i]*sx*lensX+camera.up[i]*sy*lensY);
      const t=-camera.eye[1]/Math.min(dir[1],-.01);
      return [camera.eye[0]+dir[0]*t,camera.eye[2]+dir[2]*t];
    }
    const origin=camera.eye.map((v,i)=>v+camera.right[i]*sx*lensX+camera.up[i]*sy*lensY);
    const t=-origin[1]/camera.forward[1];
    return [origin[0]+camera.forward[0]*t,origin[2]+camera.forward[2]*t];
  }
  canvas.addEventListener('pointerup',event=>{
    if(event.button!==0||$('#controls').open||!playing||locked())return;
    const rect=canvas.getBoundingClientRect();
    const nx=(event.clientX-rect.left)/rect.width,ny=(event.clientY-rect.top)/rect.height;
    let best=null,bestD=.065;
    for(const place of places){
      const [sx,sy]=project(place.x,place.y-.2,place.z);
      const d=Math.hypot((sx-nx)*rect.width,(sy-ny)*rect.width)/rect.width;
      if(d<bestD){best=place;bestD=d;}
    }
    if(best){approach(best);return;}
    if(room==='cabin'){faster();return;}
    if(room==='packing'||room==='campSeat'||room==='campOutside'||FP.has(room))return;
    const [x,z]=floorPoint(nx,ny);
    go(x,z);
  });

  /* ───────── 그리기 ───────── */
  let boundMesh=null;
  // Wora식 윤곽선: 물체마다 법선 방향으로 살짝 부풀린 어두운 껍데기를 깊이 쓰기 없이 먼저 그린다
  let outlines=true;
  function drawShell(item){
    const sz=item.size,small=Math.min(sz[0],sz[1],sz[2]),big=Math.max(sz[0],sz[1],sz[2]);
    if(!item.out||item.kind!==0||item.mat===9||item.mesh==='flat'||big>4.2||small<.008)return;
    const c=item.color,t=Math.min(.03,.01+small*.12);
    if(item.mesh!==boundMesh){boundMesh=item.mesh;const {buffer}=buffers[boundMesh];gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.vertexAttribPointer(aPosition,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(aNormal,3,gl.FLOAT,false,24,12);}
    gl.uniform3fv(u.uAt,item.at);gl.uniform3fv(u.uSize,sz);
    gl.uniform3f(u.uColor,c[0]*.3+.02,c[1]*.27+.02,c[2]*.28+.03);gl.uniform2f(u.uTurn,Math.cos(item.yaw),Math.sin(item.yaw));
    gl.uniform1f(u.uKind,0);gl.uniform1f(u.uMat,0);gl.uniform1f(u.uThick,t);
    gl.enable(gl.CULL_FACE);gl.cullFace(gl.FRONT);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,buffers[item.mesh].count);gl.depthMask(true);gl.disable(gl.CULL_FACE);
    gl.uniform1f(u.uThick,0);
  }
  function draw(item){
    if(outlines)drawShell(item);
    if(item.mesh!==boundMesh){
      boundMesh=item.mesh;
      const {buffer}=buffers[boundMesh];
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.vertexAttribPointer(aPosition,3,gl.FLOAT,false,24,0);
      gl.vertexAttribPointer(aNormal,3,gl.FLOAT,false,24,12);
    }
    gl.uniform3fv(u.uAt,item.at);gl.uniform3fv(u.uSize,item.size);
    gl.uniform3fv(u.uColor,item.color);gl.uniform2f(u.uTurn,Math.cos(item.yaw),Math.sin(item.yaw));
    gl.uniform1f(u.uKind,item.kind);gl.uniform1f(u.uMat,item.mat||0);
    gl.drawArrays(gl.TRIANGLES,0,buffers[item.mesh].count);
  }

  // 누워 있는 자세(0단계)와 이불이 내려간 뒤(1단계 이상)의 이불
  function drawBlanket(stage){
    const parts=[];
    const B=(m,...a)=>{curMat=5;add(parts,m,...a);curMat=0;};
    const pink='d9a2a8',pinkLight='f1d7d9',rose='b8606f',leaf='9db58d';
    if(stage===0){
      B('round',bed.x,.8,-1.55,.98,.12,1.02,pink);
      B('round',bed.x,.76,-.55,1.0,.1,.06,pinkLight);
      B('round',bed.x,.84,-2.6,1.0,.09,.07,pinkLight);
      B('orb',bed.x,.92,-1.8,.62,.17,.8,'e0abb0');
      for(let r=0;r<6;r++)for(let c=0;c<4;c++){
        const x=bed.x-.62+c*.41+(r%2)*.2,z=-2.1+r*.28;
        B('orb',x,.99-Math.abs(x-bed.x)*.02,z,.045,.02,.045,'f6e3e3');
        B('orb',x+.07,.985,z+.07,.02,.012,.04,leaf,.6);
      }
    }else{
      B('round',bed.x+.15,.78,-.95,.88,.13,.36,pink);
      B('orb',bed.x+.1,.93,-1.0,.7,.17,.3,'e0abb0');
      B('round',bed.x+.15,.74,-.62,.9,.1,.05,pinkLight);
      for(let c=0;c<4;c++){
        B('orb',bed.x-.45+c*.32,1.0,-1.0+(c%2)*.1,.045,.02,.045,'f6e3e3');
        B('orb',bed.x-.45+c*.32+.07,1.0,-.93+(c%2)*.1,.02,.012,.04,leaf,.6);
      }
    }
    parts.forEach(draw);
  }
  function drawLying(time){
    const parts=[];
    const B=(m,...a)=>add(parts,m,...a);
    const breath=reduced.matches?0:Math.sin(time*1.6)*.012;
    const hx=bed.x,hz=-3.0,hy=1.1+breath;
    B('orb',hx,hy-.06,hz-.2,.36,.22,.33,'b4ab9d');            // 머리카락(뒤통수·옆)
    B('orb',hx-.2,hy,hz-.06,.14,.2,.24,'c3baab');
    B('orb',hx+.2,hy,hz-.06,.14,.2,.24,'a9a499');
    B('orb',hx,hy,hz,.3,.26,.32,'dfae8c');                     // 얼굴
    B('orb',hx,hy-.02,hz-.44,.2,.17,.19,'c3baab');             // 쪽머리
    B('orb',hx,hy+.2,hz-.16,.3,.1,.17,'bdb4a6');               // 이마 위 머리
    const open=eyesOpenedAt!==null;
    for(const s of [-1,1]){
      if(open){
        B('orb',hx+s*.12,hy+.26,hz+.03,.05,.03,.045,'503d3c');
        B('orb',hx+s*.12-.012,hy+.285,hz+.015,.015,.01,.012,'fae5cd');
      }else B('round',hx+s*.12,hy+.26,hz+.03,.07,.012,.014,'503d3c');
      B('orb',hx+s*.18,hy+.15,hz+.12,.08,.03,.05,'cd8b7f');
    }
    B('orb',hx,hy+.27,hz+.14,.06,.05,.07,'e8b28f');
    B('round',hx,hy+.18,hz+.26,.07,.015,.02,'a86865');
    B('orb',hx,.94,-2.62,.46,.16,.22,'a66f57');                 // 카디건 어깨
    B('orb',hx,.99,-2.66,.2,.06,.1,'64827b');                   // 목도리
    parts.forEach(draw);
    drawBlanket(0);
    const hands=[];
    for(const s of [-1,1])add(hands,'orb',hx+s*.34,1.02+breath,-2.18,.1,.07,.13,'d9a585');
    hands.forEach(draw);
  }

  // 서 있는 자세와 앉은 자세(침대 가장자리)는 같은 모델을 쓰고 다리만 바꾼다.
  function drawGrandmother(time,seated=false,who=player,colors=null){
    const parts=[];
    const a=who.angle,sin=Math.sin(a),cos=Math.cos(a);
    const pace=who.pace,swing=Math.sin(who.stride)*pace;
    const base=seated?.2:0;
    const oc=colors||OUTFIT_COLORS[outfit]||['a66f57','bb7d62','b27663','ad745e'];
    const lift=(seated||reduced.matches)?0:Math.abs(swing)*.089+Math.sin(time*2.5)*.013;
    function piece(mesh,x,y,z,w,h,d,c){
      const scale=.64;
      add(parts,mesh,who.x+(x*cos+z*sin)*scale,(y+base)*scale+lift,
        who.z+(-x*sin+z*cos)*scale,w*scale,h*scale,d*scale,c,a);
    }
    const ball=(...args)=>piece('orb',...args);
    const square=(...args)=>piece('round',...args);
    if(seated){
      for(const kind of [-1,1]){
        square(kind*.23,.98,.30,.20,.13,.38,'4e5355');          // 허벅지
        ball(kind*.23,.39,.64,.18,.59,.20,'4e5355');             // 종아리
        square(kind*.24,-.04,.70,.221,.09,.34,'55433b');
        square(kind*.24,-.12,.72,.225,.045,.348,'a69a85');
      }
    }else{
      for(const kind of [-1,1]){
        const step=kind*swing*.26;
        ball(kind*.23,.43,step,.19,.41,.23,'4e5355');
        square(kind*.24,.16+Math.max(0,step)*.30,step+.07,.221,.13,.34,'55433b');
        square(kind*.24,.077+Math.max(0,step)*.30,step+.10,.225,.045,.348,'a69a85');
      }
    }
    ball(0,1.002,-.03,.53,.51,.33,oc[0]);
    ball(0,1.41,-.02,.492,.65,.345,oc[1]);
    ball(0,1.10,.255,.429,.34,.149,oc[2]);
    square(0,1.22,.335,.035,.46,.025,'865e53');
    for(let i=0;i<3;i++)ball(.061,1.10+i*.17,.376,.039,.043,.028,'dfbc84');
    square(.26,1.13,.303,.12,.10,.039,'c79473');
    for(const side of [-1,1]){
      const handZ=seated?.12:-side*swing*.19;
      ball(side*.48,1.45,handZ-.02,.21,.415,.22,oc[3]);
      ball(side*.55,1.13,handZ+.05,.144,.17,.151,'d9a585');
    }
    ball(0,1.83,.015,.333,.20,.30,'64827b');
    square(.16,1.60,.28,.154,.29,.075,'64827b');
    square(.16,1.46,.31,.164,.043,.064,'a0a995');
    for(let i=0;i<2;i++)square(.16,1.55+i*.09,.349,.142,.016,.025,'cbbd96');
    ball(0,2.23,.01,.55,.54,.47,'c99376');
    ball(0,2.32,.083,.514,.52,.453,'dfae8c');
    ball(0,2.12,.27,.397,.31,.30,'e2b594');
    for(const side of [-1,1]){
      ball(side*.48,2.22,.057,.113,.171,.116,'cc977e');
      ball(side*.36,2.10,.40,.115,.067,.035,'cd8b7f');
    }
    ball(0,2.57,-.10,.573,.45,.48,'a5a098');
    ball(-.232,2.57,.255,.305,.29,.292,'c2b9aa');
    ball(.252,2.60,.205,.299,.267,.299,'a9a499');
    ball(-.12,2.76,-.40,.327,.29,.32,'b4ab9d');
    ball(-.148,2.87,-.42,.267,.195,.256,'c3baab');
    square(-.10,2.73,-.52,.151,.044,.21,'786957');
    for(const side of [-1,1]){
      const eye=side*.17;
      ball(eye,2.235,.498,.055,.067,.046,'503d3c');
      ball(eye-.016,2.256,.533,.017,.019,.012,'fae5cd');
      square(eye,2.34,.488,.067,.017,.024,'887267');
    }
    ball(0,2.157,.52,.080,.068,.093,'e8b28f');
    square(0,1.993,.501,.083,.021,.028,'a86865');
    ball(-.075,2.014,.506,.024,.032,.023,'a86865');
    ball(.075,2.014,.506,.024,.032,.023,'a86865');
    parts.forEach(draw);
  }

  /* 창밖 눈: 창유리 위 사각형 안에서만 내린다 */
  const snowCanvas=document.createElement('canvas');
  const snow=snowCanvas.getContext('2d');
  Object.assign(snowCanvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',
    pointerEvents:'none'});
  snowCanvas.setAttribute('aria-hidden','true');
  canvas.after(snowCanvas);
  const flakes=Array.from({length:46},(_,i)=>({
    x:(i*.6183%1),y:(i*.3912%1),speed:.07+(i%7)*.03,phase:i*.73,alpha:.45+i%5*.12,size:i%8===0?2:1
  }));
  const windowRects=()=>windows.map(w=>{
    const [x0,y0]=project(w.x-w.h,w.top,-3.56),[x1,y1]=project(w.x+w.h,w.bottom,-3.56);
    return {x:Math.round(x0*canvas.width),y:Math.round(y0*canvas.height),
      w:Math.round((x1-x0)*canvas.width),h:Math.round((y1-y0)*canvas.height)};
  });
  // 화면 크기와 기기 해상도에 맞춰 렌더 해상도를 정한다(최대 2560×1440).
  function resize(){
    const rect=canvas.getBoundingClientRect();
    const width=clamp(Math.round(rect.width*Math.min(devicePixelRatio||1,2)),480,2560);
    const height=WISH?clamp(Math.round(width*rect.height/Math.max(1,rect.width)),480,2560):Math.round(width*9/16);
    if(canvas.width===width&&canvas.height===height)return;
    canvas.width=snowCanvas.width=width;canvas.height=snowCanvas.height=height;
    gl.viewport(0,0,width,height);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  const bigFlakes=Array.from({length:150},(_,i)=>({x:(i*.6183)%1,y:(i*.3912)%1,speed:.05+(i%9)*.018,phase:i*.73,alpha:.35+i%6*.1,size:i%11===0?2.4:i%4===0?1.6:1}));
  function drawWeather(time){
    snow.clearRect(0,0,canvas.width,canvas.height);
    const px=canvas.width/480;
    if(outdoor){
      snow.fillStyle='#ffffff';
      for(const f of bigFlakes){
        snow.globalAlpha=f.alpha;
        const fx=(f.x+Math.sin(time*.7+f.phase)*.012+1)%1,fy=(f.y+time*f.speed)%1;
        snow.beginPath();snow.arc(fx*canvas.width,fy*canvas.height,f.size*px*.9,0,6.2832);snow.fill();
      }
      snow.globalAlpha=1;return;
    }
    snow.fillStyle='#ffffff';
    for(const r of windowRects()){
      snow.save();snow.beginPath();snow.rect(r.x,r.y,r.w,r.h);snow.clip();
      for(const f of flakes){
        snow.globalAlpha=f.alpha;
        const fx=(f.x+Math.sin(time*.8+f.phase)*.04+1)%1,fy=(f.y+time*f.speed)%1;
        snow.beginPath();snow.arc(r.x+fx*r.w,r.y+fy*r.h,f.size*px*.9,0,6.2832);snow.fill();
      }
      snow.restore();
    }
    snow.globalAlpha=1;
  }

  /* ───────── 프레임 루프 ───────── */
  const veil=$('#veil'),veilText=$('#veil-text'),veilSkip=$('#veil-skip');
  function updateVeil(t){
    let o=1;
    if(t>=T.open){
      if(t<T.open+.6)o=1-(t-T.open)/.6*.45;
      else if(t<T.open+1)o=.55+(t-T.open-.6)/.4*.35;
      else o=Math.max(0,.9-(t-T.open-1)/1.1*.9);
    }
    veil.style.opacity=o.toFixed(3);
    veil.style.pointerEvents=o>.05?'auto':'none';
    veil.style.background=`rgba(8,6,5,${o>0?1:0})`;
    let text='',ta=0;
    for(const [line,[a,b]] of [['어느새 70대가 된 당신.',T.line1],['오늘도 어김없이 아침이 찾아왔다.',T.line2]]){
      if(t>a&&t<b){text=line;ta=Math.min((t-a)/.6,(b-t)/.4,1);}
    }
    veilText.textContent=text;veilText.style.opacity=clamp(ta,0,1).toFixed(3);
    veilSkip.hidden=t>T.open||waiting;
  }
  const initial=performance.now();
  let previous=initial;
  function frame(now){
    const dt=Math.min(.065,(now-previous)/1000);
    const time=(now-initial)/1000;
    previous=now;
    let stage=2,standTween=1;
    if(mode==='intro'){
      if(!waiting)introT+=dt;
      stage=introT>=T.stand?2:introT>=T.sit?1:0;
      if(introT>=T.open&&eyesOpenedAt===null)eyesOpenedAt=introT;
      standTween=clamp((introT-T.stand)/.7,0,1);
      if(stage===1){player.x=SEAT.x;player.z=SEAT.z;}
      else if(stage===2){
        const e=standTween*standTween*(3-2*standTween);
        player.x=SEAT.x+(STAND.x-SEAT.x)*e;player.z=SEAT.z+(STAND.z-SEAT.z)*e;
      }
      updateVeil(introT);
      if(introT>=T.play)beginPlay();
    }else if(eyesOpenedAt===null)eyesOpenedAt=0;

    // 이동: 방향키·WASD 모두 화면 방향 기준
    const active=k=>keys.has(k[0])||keys.has(k[1]);
    const horiz=Number(active(['d','arrowright']))-Number(active(['a','arrowleft']));
    const vert=Number(active(['s','arrowdown']))-Number(active(['w','arrowup']));
    let dx=0,dz=0,steerLimit=Infinity;
    if(playing&&!locked()&&!$('#controls').open){
      if(horiz||vert){
        const direction=normalize([camera.right[0]*horiz-camera.forward[0]*vert,0,
          camera.right[2]*horiz-camera.forward[2]*vert]);
        dx=direction[0];dz=direction[2];
      }else if(route.length){
        let [x,z]=route[0],dist=Math.hypot(x-player.x,z-player.z);
        if(dist<.14){
          route.shift();
          if(!route.length){target=null;const action=arrive;arrive=null;action?.();}
          else{[x,z]=route[0];dist=Math.hypot(x-player.x,z-player.z);}
        }
        if(route.length&&dist>.001){dx=(x-player.x)/dist;dz=(z-player.z)/dist;steerLimit=dist;}
      }
    }
    if(playing){
      const speed=Math.min(2.4*dt,steerLimit);
      const px=player.x,pz=player.z;
      if(valid(player.x+dx*speed,player.z))player.x+=dx*speed;
      if(valid(player.x,player.z+dz*speed))player.z+=dz*speed;
      const moving=Math.hypot(player.x-px,player.z-pz)>.0001;
      if(moving){
        const wanted=Math.atan2(dx,dz);
        player.angle+=Math.atan2(Math.sin(wanted-player.angle),Math.cos(wanted-player.angle))*Math.min(1,dt*12);
        player.stride+=dt*9;
      }
      player.pace+=(Number(moving)-player.pace)*Math.min(1,dt*11);
      // 문 앞(문턱)에 닿으면 이번 실험판의 끝
      const inGap=places.find(p=>p.door&&player.z>3.38&&Math.abs(player.x-p.gx)<.8);
      if(inGap&&!doorShown&&!locked())look(inGap);
      if(player.z<2.8)doorShown=false;
      if(!places.some(p=>p.touch&&Math.hypot(player.x-p.px,player.z-p.pz)<1.7))touchLock=false;
      const touched=places.find(p=>p.touch&&Math.hypot(player.x-p.px,player.z-p.pz)<.45);
      if(touched&&!touchLock&&!locked()){touchLock=true;look(touched);}
      if(duskGo&&dusk<1){dusk=Math.min(1,dusk+dt/7);applyDusk(dusk);}
    }

    if(room==='cabin'){updateDrive(dt);setCabinCam();}
    if(room==='campSeat'||room==='campOutside'){updateCamp(dt);campCam();}
    if(room==='kitchen')updateKitchen(dt);
    const fpOn=FP.has(room);fpArt.hidden=true;                       // 원작 그림 오버레이는 쓰지 않는다(3D로 표현)
    if(fpOn){fpCam();if(room==='farewell')updateFarewell(dt);else if(room==='dining')updateDining(dt);}
    if(room==='lane'){
      pull+=(pullGoal-pull)*Math.min(1,dt*1.1);
      followCamera();
      const k=Math.min(1,Math.max(0,(2.8-player.z)/13));                 // 걸을수록 하늘이 깊어지고 푸르게 가라앉는다
      for(let i=0;i<3;i++){
        grade[i]=[1.08,.94,.88][i]+([.80,.84,1.0][i]-[1.08,.94,.88][i])*k;
        fog[i]=[.95,.72,.60][i]+([.58,.52,.70][i]-[.95,.72,.60][i])*k;
      }
    }
    gl.clearColor(.114,.086,.075,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(u.uPersp,persp?1:0);gl.uniform3fv(u.uGrade,grade);gl.uniform4fv(u.uFog,fog);gl.uniform1f(u.uAO,aoOn?1:0);
    gl.uniform3f(u.uLamp0,lamps[0],lamps[1],lamps[2]);gl.uniform3f(u.uLamp1,lamps[3],lamps[4],lamps[5]);gl.uniform3fv(u.uEye,camera.eye);gl.uniform3fv(u.uRight,camera.right);
    gl.uniform3fv(u.uUp,camera.up);gl.uniform3fv(u.uForward,camera.forward);gl.uniform2f(u.uLens,lensX,lensY);
    for(const item of terrain)if(!item.hide)draw(item);
    gl.depthMask(false);
    for(const item of shadows)if(!hiddenItem(item))draw(item);
    if((mode==='play'||stage>=1)&&room!=='packing'&&room!=='cabin'&&room!=='campSeat'&&!FP.has(room)){
      const sh=[];add(sh,'flat',player.x+.16,.06,player.z-.05,.6,1,.44,'2a1b16',0,4);draw(sh[0]);
    }
    gl.depthMask(true);
    for(const item of props)if(!hiddenItem(item))draw(item);
    if(target&&playing){
      const destination=[];
      add(destination,'orb',target[0],.06,target[1],.18+Math.sin(time*4)*.028,.032,.18,'f3dfab');
      draw(destination[0]);
    }
    if(mode==='intro'&&stage===0)drawLying(time);
    else{
      if(room==='bedroom'||room==='travel'||room==='morning'||room==='back')drawBlanket(mode==='intro'?1:2);
      for(const who of (rooms[room].people||[]))drawGrandmother(time,true,who,who.colors);
      if(room!=='packing'&&room!=='cabin'&&room!=='campSeat'&&!FP.has(room))drawGrandmother(time,(mode==='intro'&&stage===1)||sitting);
    }
    gl.depthMask(false);for(const item of lights)if(!item.hide)draw(item);gl.depthMask(true);
    drawWeather(reduced.matches?0:time);

    for(const place of places){
      const [x,y]=project(place.x,place.y,place.z);
      if(persp&&dot(sub([place.x,place.y,place.z],camera.eye),camera.forward)<.5){place.button.style.left='-50%';continue;}
      if(place.itemId)place.button.hidden=packed.has(place.itemId)||room!=='packing';
      if(place.gone)place.button.hidden=place.gone();
      const near=!!place.always||playing&&!locked()&&Math.hypot(player.x-place.px,player.z-place.pz)<(place.range??1.5);
      place.button.style.left=x*100+'%';place.button.style.top=y*100+'%';
      place.button.classList.toggle('near',near);
    }
    requestAnimationFrame(frame);
  }
  buildBedroom();
  buildLiving();
  buildLiving('home');
  buildStreet();
  buildCafe();
  buildLane();
  buildBedroom('travel');
  buildBedroom('morning');
  buildLiving('trip');
  buildDriveway();
  buildCabin();
  buildCampOutside();
  buildCampSeat();
  buildKitchen();
  buildLiving('wait');
  buildLiving('return');
  buildThreshold();
  buildEmbrace();
  buildDining();
  buildFarewell();
  buildLiving('quiet');
  buildBedroom('back');
  buildPacking();
  useRoom('bedroom');
  const scene=/[?&#]scene=(living|street|cafe|lane|home|travel|packing|morning|trip|driveway|cabin|campOutside|campSeat|back|kitchen|wait|return|dining|farewell|quiet|threshold|embrace)/.exec(location.search+location.hash);   // 예: #play&scene=lane
  if(WISH){startWish();}
  else if(scene&&quick){
    useRoom(scene[1]);
    const at={living:[3,3,Math.PI],street:[5.3,-1.45,0],cafe:[0,3,Math.PI],lane:[0,2.8,Math.PI],home:[3,3,Math.PI],travel:[0,3,Math.PI],packing:[0,0,0],morning:[0,3,Math.PI],trip:[3,3,Math.PI],driveway:[4.6,-1.45,0],cabin:[0,0,0],campOutside:[-2.6,1.0,0],campSeat:[0,0,0],back:[-.7,1.9,0],kitchen:[0,2.6,Math.PI],wait:[3,3,Math.PI],return:[-3,3,Math.PI],dining:[0,0,0],farewell:[0,0,0],quiet:[-3,3,Math.PI],threshold:[0,0,0],embrace:[0,0,0]}[scene[1]];
    Object.assign(player,{x:at[0],z:at[1],angle:at[2]});
    if(scene[1]==='living'||scene[1]==='lane')outfit=outfit||'cardigan';
  }
  requestAnimationFrame(frame);
  // 개발 편의: 콘솔에서 상태를 확인할 수 있게 둔다.
  window.bedroom={player,visited,get places(){return places;},get obstacles(){return obstacles;},get drive(){return drive;},get camp(){return camp;},get bounds(){return bounds;},get room(){return room;},get outfit(){return outfit;},get mode(){return mode;},go:changeRoom,startReturn};
}
