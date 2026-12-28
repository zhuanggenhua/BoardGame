#version 330 core
uniform sampler2D art;
uniform float s;
uniform int scene;
in vec2 st;
out vec4 outColor;
const vec2 aspect=vec2(1.777778,1.);
const vec3 fire=vec3(1.,.51,.16);
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float stone(vec2 p){
  vec2 u=fract(p);p=floor(p);u=u*u*(3.-2.*u);
  return mix(mix(hash(p),hash(p+vec2(1,0)),u.x),mix(hash(p+vec2(0,1)),hash(p+1.),u.x),u.y);
}
float glow(vec2 uv,float x,float y,float k){return exp(-k*length((uv-vec2(x,y))*aspect));}
float ring(float d,float r,float w){return 1.-smoothstep(w,w+.002,abs(d-r));}
float lantern(){return .85+.09*sin(12.*s)+.06*sin(21.*s+.4)+.053*sin(37.*s);}
// View ray against a swinging bronze amulet. Its image plane continues past the rim.
vec3 relic(vec2 p){
  float far=smoothstep(.35,4.2,s), turn=1.25*exp(-1.15*s)*cos(s*3.3);
  vec3 right=vec3(cos(turn),0.,-sin(turn)), n=vec3(sin(turn),0.,cos(turn));
  vec3 ray=vec3(p,1.25);
  vec3 center=vec3(.18*sin(3.2*s)*exp(-1.35*s),.075*(1.-far),mix(3.9,1.18,far)-.025*s);
  vec3 h=ray*dot(n,center)/dot(n,ray)-center;
  vec2 q=vec2(dot(h,right),h.y);
  float r=length(q),a=atan(q.y,q.x), rough=stone(q*420.);
  vec2 uv=q/(2.28*aspect)+vec2(.402,.36+.07*far);
  vec3 memory=texture(art,uv).rgb;
  float blaze=glow(uv,.402,.317,8.)*(.14+.07*sin(s*2.));
  memory+=fire*(blaze+.09*stone(uv*19.+vec2(.29*s,0.))*max(0.,uv.y-.5));
  if(r<1.)return memory*(.68+.32*smoothstep(.0,1.65,s));
  if(r>1.18)return vec3(.018,.021,.035)+.16*fire*exp(-8.*(r-1.18));
  vec3 rimNormal=normalize(-n+(.65*sin(110.*r)+.12*rough)*(right*cos(a)+vec3(0.,sin(a),0.)));
  vec3 light=normalize(vec3(-.68+.27*s,-.55,-.94));
  float shine=pow(max(0.,dot(rimNormal,normalize(light-normalize(ray)))),22.);
  float cuts=ring(r,1.028,.004)+ring(r,1.154,.006)+ring(r,1.09+.032*cos(48.*a),.008);
  return vec3(.89,.56,.217)*(.19+.42*max(0.,dot(rimNormal,light))+.17*rough-.29*cuts)+vec3(1.,.86,.6)*shine;
}
vec3 door(vec2 p,vec3 inside){
  float open=.016+1.14*pow(smoothstep(.08,3.88,s),1.65);
  vec2 q=vec2(abs(p.x)-open,p.y);
  if(q.x<0.)return inside*(.42+.58*smoothstep(0.,.17,-q.x))+fire*.38*exp(q.x*50.);
  float grit=.35+stone(q*14.)*.18+stone(q*3.)*.12;
  float bevel=1.-smoothstep(.008,.055,q.x);
  float light=exp(-3.*length(q-vec2(.02,.25*sin(s))));
  float trim=ring(q.x,.074,.004)+ring(q.x,.22,.004);
  vec2 tile=vec2(q.x-.145,mod(q.y+.075,.15)-.075);
  trim+=ring(length(tile),.043,.003)+ring(abs(tile.x)+abs(tile.y),.058,.003);
  vec3 slab=vec3(.14,.18,.205)*grit+fire*light*(grit*.49+bevel*.33);
  return slab+fire*(trim*(.14+.45*light)+.64*exp(-125.*q.x));
}
void main(){
  vec2 p=(st-.5)*aspect;
  vec3 c;
  if(scene==2){
    c=relic(p);
    float burn=smoothstep(7.18,8.,s);
    c+=vec3(1.,.76,.49)*burn*(2.-length(p));
  }else{
    float hit=scene==4?exp(-s*4.):smoothstep(4.15,4.29,s)*exp(-max(0.,s-4.3)*3.);
    vec2 shake=hit*.019*vec2(sin(66.*s),cos(42.*s));
    vec2 uv;
    if(scene==0)uv=.5+p/aspect*(.993-.039*s)+vec2(.005,-.025)*s/6.;
    else if(scene==1)uv=.5+p/aspect*(.97-.041*s)-vec2(0.,.019)*s;
    else if(scene==3)uv=vec2(.5,.5-.019*s)+p/aspect*(.98-.037*s)+shake;
    else uv=vec2(.5+.098*(1.-exp(-s*2.)),.5-.016*s)+p/aspect*(.95-.155*(1.-exp(-2.5*s))-.009*s)+shake;
    c=texture(art,uv).rgb;
    if(scene==0){
      float beam=exp(-10.*abs(uv.x-.18-.49*uv.y-.04*sin(s)));
      c+=vec3(.25,.44,.68)*beam*(.32-.23*uv.y);
      c+=fire*lantern()*(.47*glow(uv,.517,.58,19.)+.65*smoothstep(1.8,5.5,s)*exp(-124.*abs(uv.x-.505)-4.*abs(uv.y-.28)));
      c*=.57+.35*smoothstep(0.,2.,s);
      c+=fire*smoothstep(4.79,5.6,s)*exp(-2.8*length(p));
    }else if(scene==1){
      c+=fire*.57*lantern()*(glow(uv,.157,.536,13.)+glow(uv,.846,.536,13.));
      c+=vec3(.29,.87,.82)*smoothstep(3.5,5.59,s)*glow(uv,.5,.385,8.);
      c=door(p,c);
    }else if(scene==3){
      float awake=smoothstep(1.7,3.8,s);
      c*=mix(vec3(.58,.49,.45),vec3(.99,.94,.87),awake);
      float crack=abs(uv.x-.50-.042*(stone(vec2(uv.y*20.,4.))-.5)-.016*(stone(vec2(uv.y*80.,1.))-.5));
      c+=fire*smoothstep(1.-uv.y,1.04-uv.y,s*.19)*exp(-490.*crack)*(.69+.3*lantern());
      // Twin apertures open from the sculpted lids at the beat of the oath.
      vec2 eye=vec2(abs(uv.x-.499)-.137,uv.y-.37);
      float lid=max(0.,1.-pow(abs(eye.x)/.083,2.));
      float lift=smoothstep(3.93,4.32,s);
      float edge=abs(eye.y+.012*lift+.009*sin(eye.x*48.));
      float slit=lid*(.004+.032*lift);
      c+=fire*awake*(.4+lift)*(exp(-edge*43.)*lid+1.6*(1.-smoothstep(slit,slit+.004,edge))*smoothstep(0.,.16,lid));
      c+=.43*fire*hit;
      c*=1.-smoothstep(5.55,5.95,s);
    }else{
      c+=fire*(hit+.55*lantern()*(glow(uv,.613,.294,29.)+glow(uv,.714,.262,29.)));
      c*=1.-smoothstep(3.52,4.97,s);
    }
  }
  c*=1.-.36*smoothstep(.28,1.05,length(p));
  outColor=vec4(c,1.);
}
