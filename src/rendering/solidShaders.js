// The lathe is centred, Y up, front +Z. The ceramic response uses a right-
// handed frame in millimetres with Z up, front -Y and zero at the support.
export const solidVertex = `
  in float wareInside;
  uniform float bottom;
  out vec3 pointMM;
  out vec3 surfaceNormal;
  in float wareSectionMM;
  out float sectionMM;
  out float insideWeight;
  vec3 upright(vec3 p) { return vec3(p.x, -p.z, p.y); }

  void main() {
    pointMM = upright(position) - vec3(0., 0., bottom);
    surfaceNormal = upright(transpose(mat3(viewMatrix)) * normalMatrix * normal);
    vec4 world = modelMatrix * vec4(position, 1.);
    sectionMM = wareSectionMM;
    insideWeight = wareInside;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// The material and the ground use the same key direction. The lathe
// remains fixed as the camera orbits. Light direction comes from the UI.
const lightSource = `
  uniform vec3 sizeMM;
  uniform float lighting;
  uniform vec2 lightRotation;
  uniform vec4 tone;
  vec2 keyRotation(float day) {
    float a = 2.16 * day;
    return mat2(cos(a), sin(a), -sin(a), cos(a)) * lightRotation;
  }
`;

// Solid computes display sRGB, including its soft shoulder.
// Both the screen and the lens consume that result without an OutputPass.
export const solidFragment = `
  in vec3 pointMM;
  in vec3 surfaceNormal;
  in float insideWeight;
  in float sectionMM;
  out vec4 frag;
  uniform float cavity;
  uniform float exposure;
  uniform float grain;
  uniform vec2 particleParams;
  uniform float finish;
  uniform vec3 tint;
  uniform vec2 grade;
  uniform float wheelAmount;
  ${lightSource}

// A soft noise field in 3D keeps the texture attached across the lathe seam.
float corner(ivec3 cell) {
    uvec3 q=uvec3(cell);
    uint u=(q.x*1597334677u)^(q.y*3812015801u)^(q.z*2798796415u);
    u=(u^(u>>16u))*2246822519u;
    u=(u^(u>>13u))*3266489917u;
    return float(u^(u>>16u))*(2./4294967296.)-1.;
}
// Candidate centres, ranks and size variation are independent of the controls.
// q and px are in cells. Only the angular chart has a nonzero period.
float clayPopulation(vec2 q, float period, float px, int seed, float size, float density) {
    vec2 base=floor(q), local=fract(q);
    float aa=clamp(.53*px,.001,.70);
    int reach=(max(.325*size,aa)+aa<1.12)?1:2;
    float sum=0.;
    for(int j=-reach;j<=reach;++j) for(int i=-reach;i<=reach;++i) {
        vec2 off=vec2(i,j), id=base+off;
        if(period>0.) id.x=mod(id.x,period);
        ivec3 key=ivec3(ivec2(id),seed);
        float rank=.5+.5*corner(key);
        if(density<30. && rank>=density/30.) continue;
        vec2 jitter=vec2(corner(key+ivec3(0,0,1)),corner(key+ivec3(0,0,2)));
        vec2 delta=local-off-.5-.36*jitter;
        float radius=.25*size*(1.+.30*corner(key+ivec3(0,0,3)));
        float edge=max(radius,aa);
        float area=1.-smoothstep(edge-aa,edge+aa,length(delta));
        area*=min(1.,radius*radius/(aa*aa));
        // Light and dark inclusions with a slight bias towards pores.
        float mineral=corner(key+ivec3(0,0,4));
        sum+=area*(.92*mineral-.08);
    }
    return sum*(1.-smoothstep(1.1,2.5,px));
}
float clayParticles(vec3 pos, vec3 normal, float arc, float maxRadius, float height,
                    vec3 dx, vec3 dy, float arcPixel, float size, float density) {
    float spacing=max(height,2.*maxRadius)/250.;
    float plane=smoothstep(.55,.84,abs(normal.z));
    float side=0., planar=0.;
    float r2=dot(pos.xy,pos.xy);
    if(plane<1. && r2>1e-8) {
        const float tau=6.28318530718;
        float period=max(5.,floor(tau*maxRadius/spacing+.5));
        float turn=atan(pos.y,pos.x)/tau+.5;
        vec2 q=vec2(turn*period,arc/spacing);
        // Derive the angular footprint analytically across the seam.
        vec2 grad=vec2(-pos.y,pos.x)*(period/tau)/r2;
        float px=max(arcPixel/spacing,length(vec2(dot(grad,dx.xy),dot(grad,dy.xy))));
        if(px<2.5) side=clayPopulation(q,period,px,781,size,density);
    }
    if(plane>0.) {
        float px=max(length(dx.xy),length(dy.xy))/spacing;
        if(px<2.5) planar=clayPopulation(pos.xy/spacing,0.,px,1031,size,density);
    }
    return mix(side,planar,plane);
}
float field(vec3 p, float cellMM, float footprint) {
    vec3 t=p/cellMM;
    ivec3 b=ivec3(floor(t));
    vec3 w=fract(t);
    w=w*w*(3.-2.*w);
    float v=mix(
        mix(mix(corner(b),corner(b+ivec3(1,0,0)),w.x),
            mix(corner(b+ivec3(0,1,0)),corner(b+ivec3(1,1,0)),w.x),w.y),
        mix(mix(corner(b+ivec3(0,0,1)),corner(b+ivec3(1,0,1)),w.x),
            mix(corner(b+ivec3(0,1,1)),corner(b+ivec3(1,1,1)),w.x),w.y),w.z);
    return v*(1.-smoothstep(.42,1.4,footprint/cellMM));
}
// Continuous slope variation along the actual meridian in mm.
// The bands respond to light, with no painted stripes.
float track(float s, float cell, float blur, int seed) {
    float x=s/cell;
    int i=int(floor(x));
    float a=corner(ivec3(i,seed,19)), b=corner(ivec3(i+1,seed,19));
    return mix(a,b,smoothstep(0.,1.,fract(x)))*
           (1.-smoothstep(.32,1.26,blur/cell));
}
vec3 throwLines(vec3 n, vec3 pos, float height, float s, float blur, float strength) {
    if (strength<=0.) return n;
    float radius=length(pos.xy);
    vec2 dir=pos.xy/max(radius,.001);
    vec3 tangent=vec3(-n.z*dir,dot(n.xy,dir));
    float gate=smoothstep(.8,3.,radius)*smoothstep(.3,2.3,height-pos.z)*
               smoothstep(1.,5.,pos.z);
    float drift=.37*dir.x*sin(s*.136)+.24*dir.y*cos(s*.088);
    float u=s+drift+.32*track(s,5.6,blur,31);
    float wide=track(u,2.35,blur,3);
    float narrow=track(u+.31,.77,blur,5);
    float fine=track(u-.03,.285,blur,7);
    float pressure=.77+.37*track(u,9.7,blur,23);
    float slope=pressure*(.237*wide+.101*narrow+.064*fine);
    return normalize(n+strength*gate*slope*tangent);
}

vec3 body(float id) {
    // Midtone targets in display sRGB. Preserve the stored input colour.
    if(id<.5)return vec3(185,181,173);
    if(id<1.5)return vec3(136,65,48);
    if(id<2.5)return vec3(49,48,46);
    if(id<3.5)return vec3(184,176,162);
    if(id<4.5)return vec3(173,110,83);
    vec3 c=clamp(tint.rgb,0.,1.);
    float y=dot(c,vec3(.26,.65,.09));
    return vec3(32.,31.,29.) + 156.*mix(vec3(y),c,.76);
}
// Soft roll-off preserves separation in pale clays without a white glint.
vec3 shoulder(vec3 c) {
    vec3 x=max(c-200.,vec3(0.));
    return min(c,vec3(200.))+32.*x/(32.+x);
}
float wrapCos(float d,float softness) {
    return .5*(d+sqrt(d*d+softness));
}
void main() {
    vec3 P = pointMM;
    vec3 dx = dFdx(P), dy = dFdy(P);
    float footprint = max(length(dx), length(dy));
    float stepMM = length(vec2(dFdx(sectionMM), dFdy(sectionMM)));
    float day = float(lighting == 1.), gallery = float(lighting == 2.);
    vec2 keyAngle = keyRotation(day);
    float ca = keyAngle.x, sa = keyAngle.y;
    float r = sizeMM.x, h = sizeMM.y, foot = sizeMM.z;
    float contact = step(.001, foot);
    vec3 normal = gl_FrontFacing ? surfaceNormal : -surfaceNormal;
    vec3 n = normal * inversesqrt(max(dot(normal, normal), 1.e-12));
    vec3 pigment=body(finish);
    float value=dot(pigment,vec3(.26,.65,.09))/255.;
    // Grain stays fine throughout. All bands are below 0.3 mm.
    float g=clamp(grain,0.,10.);
    vec3 p=mat3(.80,.60,0.,-.48,.64,.60,.36,-.48,.80)*P;
    float tooth=0.;
    if(g>0.) {
        float fine=field(p+13.41,.115,footprint);
        float mid=field(p.zxy+4.11,.186,footprint);
        float bodyGrain=field(p.yzx+2.13,.267,footprint);
        float strength=min(g,1.25)+.68*max(0.,g-1.25);
        tooth=(.083*fine+.065*mid+.038*bodyGrain)*strength;
    }
    if(g>3.) {
        // Keep the full earlier response. Only compress extreme new values.
        float excess=max(abs(tooth)-.5,0.);
        tooth=sign(tooth)*(min(.5,abs(tooth))+.42*tanh(excess/.42));
    }
    float inclusion=0.;
    if(g>0. && particleParams.y>0. && sectionMM>=0.) {
        float marks=clayParticles(P,n,sectionMM,r,h,dx,dy,stepMM,
                                  clamp(particleParams.x,.05,4.),min(30.,particleParams.y));
        inclusion=.38*tanh(.94*min(g/3.,1.8)*marks);
    }
    vec3 litNormal=throwLines(n,P,h,sectionMM,stepMM,sectionMM < 0. ? 0. : wheelAmount);

    float up=max(0.,n.z),inner=clamp(insideWeight,0.,1.);
    vec3 L=normalize(vec3(-.77*ca+.55*sa,-.55*ca-.77*sa,.81-.34*day));
    float spread=.13-.084*day-.096*gallery;
    float width=spread+.47*max(tone.w,0.)+spread*.996*min(tone.w,0.);
    float key=wrapCos(dot(L,litNormal),width)*(wrapCos(1.,spread)/wrapCos(1.,width));
    float floorMask=exp(-max(0.,P.z)/max(1.,min(h*.08,1.8+.13*max(r-foot,0.))));
    float sky=exp(-1.23*max(0.,h-P.z)*cavity/r);
    float v=clamp(P.z/h,0.,1.);
    float source=.142+(.671+.247*v)*key+.405*up+.051*exp(-max(P.z,0.)/45.);
    source=mix(source,.207+.68*key+.45*up,day);
    source=mix(source,.067+.97*key+.27*up,gallery);
    float inside=(.127+.12*value+.65*key+.12*up)*(.3+.7*sky)+.015;
    float light=mix(source,inside,inner);
    light*=1.-.805*floorMask*contact*(1.-inner);
    light*=exp2(exposure);
    float change=log2(max(.018,light)/.49);
    float illum=tanh(.66*change);
    float shade=smoothstep(.015,.97,-illum);
    float bright=smoothstep(.015,.97,illum);
    illum+=.43*tone.y*shade-.47*grade.x*bright;
    illum*=tone.x;
    float over=max(abs(illum)-1.,0.);
    illum=clamp(illum,-1.,1.)+sign(illum)*over/(1.+1.95*over);
    float contrast=mix(.57,.215,smoothstep(.13,.76,value));
    vec3 col=pigment*(1.+contrast*illum);
    col+=vec3(2.,1.,-.5)*illum;
    col+=vec3(1.,.86,.65)*6.5*up*(1.-inner);
    col-=vec3(18.,17.,16.)*floorMask*(1.-inner)*contact*value;
    col*=vec3(1.,1.,1.)+day*vec3(-.019,.002,.025)+gallery*vec3(.017,-.009,-.025);
    col*=(1.+tooth)*(1.+inclusion);
    vec3 neutral=vec3(dot(col,vec3(.26,.65,.09)));
    col=mix(neutral,col,grade.y);
    vec3 resolved=clamp(shoulder(col)/255.,0.,1.);
    vec3 veil=vec3(.84,.833,.814)+day*vec3(-.018,0.,.022);
    float amount=clamp(tone.z,0.,1.);
    frag=vec4(mix(resolved,veil,amount),1.);
}
`;

export const groundVertex = `
  out vec2 floorMM;
  void main() {
    vec4 world = modelMatrix * vec4(position,1.);
    floorMM = vec2(world.x,-world.z);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const groundFragment = `
  in vec2 floorMM;
  out vec4 frag;
  uniform vec3 paper;
  uniform float elevation;
  ${lightSource}
  void main() {
    float r = sizeMM.x, foot = sizeMM.z;
    if (foot <= .001 || elevation <= 0.) discard;
    float day = float(lighting == 1.);
    vec2 key = keyRotation(day);
    float t = max(.08, sin(elevation));
    // Unproject the study's foreshortened footprint onto Ware's real
    // standing plane. Let the perspective camera handle orbit and tilt.
    vec2 shift = mat2(.8, .6, -.6, .8) * key;
    float reach = .21 * r * (1. + .7 * day);
    vec2 size = vec2(1.33, min(1.4, .143 / t + .59)) * r * (1. + .085 * tone.w);
    float d = length((floorMM - reach * shift) / size);
    float e = length(floorMM / vec2(foot * 1.42, foot * 1.29 + min(.4 / t, .13 * foot)));
    float outer = (.146 + .05 * day) * (1. - smoothstep(0., 1., d)) * (1. - .31 * tone.w);
    float contact = .54 * (1. - smoothstep(.49, 1., e));
    float dark = (1. - (1. - outer) * (1. - contact)) * (1. - tone.z);
    if (dark < .001) discard;
    frag = vec4(paper * (1. - dark), 1.);
  }
`;
