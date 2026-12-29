// All mesh colors are paints in display space. A sky fill, warm key, and tinted
// shadows keep the cut-paper contours readable against a bright cloud layer.
export const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec4 normalAO;
layout(location=2) in vec4 paint;
layout(location=3) in mat4 world;
layout(location=7) in vec4 tint;
uniform mat4 camera;
uniform mat4 light;
uniform highp int season;
out vec4 color;
out vec4 normal;
out vec4 shadow;
out float distant;
out vec3 pos;

vec3 biome(vec3 c) {
  if (season == 1) return c;
  float mask = smoothstep(.032, .13, c.g - max(c.r, c.b));
  if (season == 2) return mix(c, mix(vec3(c.r*.39+.03,c.g,.58*c.g),vec3(.978,.861,.563),smoothstep(.562,.697,c.r)), mask);
  if (season == 3) return mix(c, vec3(.55+c.g*.52, c.r*.91+.15, c.b*.8+.03), mask);
  return mix(c, vec3(.64*c.r+.189,c.g*.756,.481+c.r*.564), mask);
}
void main() {
  vec4 p = world * vec4(position, 1.);
  gl_Position = camera*p;
  pos = p.xyz;
  vec3 n = normalize(transpose(inverse(mat3(world)))*normalAO.xyz);
  normal = vec4(n, normalAO.w);
  color = vec4((tint.a < 0. ? biome(paint.rgb) : paint.rgb)*tint.rgb, paint.a);
  if (tint.a == -3.) color.a = .19;
  if (tint.a == -2. && paint.g>paint.r+.1) color.rgb = vec3(.38+paint.g*.76, .072+paint.r*.91, .33+paint.b*.57);
  shadow = light*p*.5+.5;
  distant = max(0., tint.a);
}`

export const fragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec4 color;
in vec4 normal;
in vec4 shadow;
in float distant;
in vec3 pos;
uniform vec3 sun;
uniform vec3 eye;
uniform sampler2DShadow shadowMap;
uniform highp int season;
out vec4 result;

float shade(vec3 p, float incidence) {
  if (distant>.0 || p.x<.002 || p.x>.998 || p.y<.002 || p.y>.998) return 1.;
  float bias = max(.00018, .00054*(1.-incidence));
  vec2 pixel = 1.62/vec2(textureSize(shadowMap, 0));
  float value = 0.;
  for(int i=-1;i<=1;++i) for(int j=-1;j<=1;++j) {
    value += texture(shadowMap, vec3(p.xy+vec2(float(i),float(j))*pixel, p.z-bias));
  }
  return value/9.;
}
void main() {
  vec3 N=normalize(normal.xyz);
  float fresnel = pow(1.-clamp(dot(eye,N),.0,1.),3.);
  float incidence = max(0.,dot(N,sun));
  float lit = shade(shadow.xyz, incidence);
  vec3 base = color.rgb;
  if(abs(pos.y)<.001 && N.y>.97 && distant==0.) {
    float noise = sin(pos.x*6.3+.67*sin(pos.z*12.1))*sin(pos.z*4.+pos.x*.67);
    float strip = sin(pos.x*2.74+sin(pos.z*3.)+.57*noise);
    float warm = smoothstep(-.91,.41,strip+noise*.21);
    base *= mix(vec3(.806,.957,1.012), vec3(1.02,1.,.914),warm);
    base *= .98+.025*sin(pos.x*2.731+pos.z*2.44);
  }
  vec3 sky = mix(vec3(.55,.455,.525),vec3(.785,.834,.962), N.y*.5+.5);
  vec3 sunColor = vec3(.353,.291,.177);
  if (season==3) sky += vec3(.035,-.014,.012);
  if (season==4) {
    sky *= vec3(.79,.815,1.02);
    sunColor=vec3(.34,.37,.48);
  }
  vec3 diffuse = base*(sky + sunColor*incidence*lit);
  diffuse += vec3(.021,.064,.101) * (1.-incidence*lit) * (.5+base.b*.45);
  diffuse += vec3(.116,.149,.16) * fresnel * max(.06, .4+N.y*.7);
  diffuse *= normal.w;
  float spec = pow(max(0.,dot(normalize(sun+eye),N)),23.) * lit;
  diffuse += spec * (.037+base*.051);
  diffuse = mix(diffuse, base*1.13, color.a);
  diffuse = (diffuse-.5)*1.029+.498;
  if(distant>.0) diffuse=mix(diffuse,season==4 ? vec3(.27,.36,.69) : vec3(.65,.869,1.),distant);
  result=vec4(diffuse,1.);
}`

export const depthVS = `#version 300 es
layout(location=0) in vec3 position;
layout(location=3) in mat4 world;
uniform mat4 light;
void main(){ gl_Position = light*world*vec4(position,1.); }`

export const depthFS = `#version 300 es
precision mediump float;
void main() {}`

export const discVS = `#version 300 es
layout(location=0) in vec4 center;
layout(location=1) in vec4 tint;
uniform mat4 camera;
uniform vec2 metric;
out vec2 uv;
out vec4 color;
void main(){
  vec2 corner = vec2((gl_VertexID == 0 || gl_VertexID == 2) ? -1.:1.,gl_VertexID<2 ? -1.:1.);
  uv = corner;
  color = tint;
  if (center.w < 0.) {
    gl_Position = camera * vec4(center.xyz + vec3(corner.x,0.,corner.y)*abs(center.w),1.);
  } else {
    gl_Position = camera*vec4(center.xyz,1.);
    gl_Position.xy += corner * center.w * metric;
  }
}`

export const discFS = `#version 300 es
precision mediump float;
in vec2 uv;
in vec4 color;
out vec4 result;
void main(){
  float t = max(0., 1.-dot(uv,uv));
  result = vec4(color.rgb, color.a * t * t);
}`
