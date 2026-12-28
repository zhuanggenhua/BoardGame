#version 330 core
in vec4 tint;
out vec4 outColor;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  outColor=vec4(tint.rgb,tint.a*pow(max(0.,1.-dot(p,p)),2.));
}
