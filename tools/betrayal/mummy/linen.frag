#version 330 core
in vec2 weave;
in float brightness;
in float depth;
uniform float s;
out vec4 outColor;
float grain(float u){return fract(sin(floor(u)*12.614)*1273.172);}
void main(){
  float a=weave.x,b=weave.y;
  float edge=abs(b)+.15*grain(260.*a)+.05*sin(158.*a);
  if(edge>.98+.13*grain(b*80.) || a>.97+.03*grain(b*25.)) discard;
  float warp=.5+.21*grain(b*42.)+.18*grain(a*600.)+.14*sin(12.*a+b*3.);
  float fade=smoothstep(.0,.34,s)*(1.-smoothstep(1.28,2.38,s));
  vec3 dust=vec3(.93,.76,.56)*warp*brightness;
  outColor=vec4(dust+.08*vec3(1.,.54,.21)*smoothstep(.63,1.,edge),fade*(1.-smoothstep(1.,1.24,depth)));
}
