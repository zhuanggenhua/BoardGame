#version 330 core
// Filter once in plate coordinates, before camera motion and lighting.
uniform sampler2D source;
in vec2 st;
out vec4 outColor;
void main(){
  vec2 pixel=1./vec2(textureSize(source,0));
  vec3 center=texture(source,st).rgb;
  vec3 sum=vec3(0.);
  float total=0.;
  for(int y=-4;y<=4;y++) for(int x=-4;x<=4;x++){
    vec2 offset=vec2(x,y);
    vec3 sampleColor=texture(source,st+offset*pixel).rgb;
    vec3 delta=sampleColor-center;
    float weight=exp(-dot(offset,offset)/6.-dot(delta,delta)/.025);
    sum+=weight*sampleColor;
    total+=weight;
  }
  outColor=vec4(sum/total,1.);
}
