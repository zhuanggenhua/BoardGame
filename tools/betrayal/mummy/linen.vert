#version 330 core
uniform float s;
out vec2 weave;
out float brightness;
out float depth;
// Strips peel from the wrist under a traveling tension wave. Rotate the
// cross-section around the tangent so the fabric turns edge-on at each twist.
vec3 spine(float u,float lane,float t){
  float f=lane==0.?1.:-1.;
  float w=lane*3.1+u*11.-t*3.8;
  float reach=smoothstep(0.,.95,t);
  return vec3(-.25+u*(1.65*reach-1.2)+u*u*(.9+.25*sin(t*3.)),
              .08+u*f*(.58+.36*sin(w))-.11*u*t,
              1.23+u*(.26*cos(w*.82)-.79*reach));
}
void main(){
  int ix=gl_VertexID%514;
  float lane=float(gl_VertexID/514);
  float u=float(ix/2)/256.,v=float(ix%2)*2.-1.;
  float t=max(0.,s-.16*lane);
  vec3 pt=spine(u,lane,t);
  vec3 tangent=normalize(spine(u+.001,lane,t)-pt);
  vec3 cross1=normalize(cross(tangent,vec3(0.,0.,1.)));
  vec3 cross2=cross(tangent,cross1);
  float twist=u*12.-s*4.3+lane+.5*sin(19.*u-t*6.);
  vec3 side=cos(twist)*cross1+sin(twist)*cross2;
  vec3 normal=normalize(cross(tangent,side));
  float width=(.015+.024*u)*smoothstep(.0,.19,u);
  pt+=side*v*width;
  brightness=(.24+.59*abs(dot(normal,normalize(vec3(-.8,-.36,.14)))))*smoothstep(.0,.37,u);
  weave=vec2(u,v);depth=pt.z;
  gl_Position=vec4(pt.xy*vec2(1.125,2.),pt.z-.81,pt.z);
}
