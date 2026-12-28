#version 330 core
uniform float s;
uniform int scene;
out vec4 tint;
float rand(float n){return fract(sin(n*62.917)*4247.421);}
void main(){
  float id=float(gl_VertexID)+float(scene)*3000.;
  float r=rand(id+.35), a=6.28318*rand(id+.98), d=rand(id+7.);
  float flash=scene==4?s:scene==3?max(s-4.2,0.):0.;
  float wind=scene==2?.29:scene==0?.06:.12;
  vec3 pos=vec3(rand(id),rand(id+9.),rand(id+2.))*2.-1.;
  pos.x+=s*wind+.04*sin(a+s*3.);
  pos.y+=s*(scene==2?-.14:.048)*(.5+r)+.08*sin(s*1.8+a);
  pos.xy=mod(pos.xy+1.,2.)-1.;
  float z=.18+fract(pos.z-.12*s-.27*flash)*1.6;
  if(scene==4 || (scene==3 && flash>0.)){
    pos.xy+=vec2(cos(a),sin(a))*min(flash,1.)*(.15+d);
  }
  float light=scene==0?1.-smoothstep(.0,1.,abs(pos.x+.45-pos.y*.65)):1.;
  float power=smoothstep(.05,.42,z)*(1.-smoothstep(1.5,1.78,z));
  gl_Position=vec4(pos.xy/z,0.,1.);
  gl_PointSize=2.*clamp((2.6+pow(d,6.)*4.)/z,2.5,23.);
  vec3 hue=scene==0?vec3(.7,.82,1.):vec3(1.,.59,.20);
  float fade=scene==4?1.-smoothstep(3.55,4.98,s):1.;
  tint=vec4(hue,fade*light*power*(.12+.045*sin(a+s*3.))*(.3+.7*r)*min(z,1.)*(scene==2?1.45:.86));
}
