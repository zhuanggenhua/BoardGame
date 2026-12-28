#version 330 core
in vec2 st;
out vec4 color;
uniform sampler2D plate;
uniform float t;
uniform int shot, imageId;
uniform float seed;
float glow(vec2 p, vec2 at,float k){vec2 v=(p-at)*vec2(1.78,1);return exp(-k*dot(v,v));}
void main(){
 float u=smoothstep(-.15,1.12,t);
 float z=shot==0?.97-.12*u:shot==1?.83+.14*u:shot==2?.97-.18*u:shot==3?.92-.12*u:.94-.15*u;
 if(imageId==9||imageId==14)z=.78+.2*u;
 vec2 p=(st-.5)*z+.5;
 p+=vec2(.48*sin(seed*3.1+u*2.),.28*cos(seed+u*2.))*(1.-z);
 vec3 a=texture(plate,p).rgb;
 float flame=sin(31.*t+seed)*.035+.023*cos(57.*t)+.08*sin(6.*t);
 float warm=smoothstep(.03,.35,a.r-a.b);
 a*=.94+warm*flame;
 float ray=exp(-pow(abs(p.x-.34+.35*p.y-.48*u)*6.,2.));
 a+=vec3(.11,.17,.21)*ray*(.1+.55*a.b);
 if(imageId==3||imageId==15){
   vec2 eye=imageId==3?vec2(.39,.37):vec2(.47,.53);
   vec2 second=imageId==3?vec2(.60,.28):vec2(.54,.53);
   a+=vec3(1.,.48,.05)*smoothstep(.3,.79,t)*(.74+flame)*(glow(p,eye,1580.)+glow(p,second,1580.));
 }
 if(imageId==16) a+=vec3(.93,.15,.02)*smoothstep(.16,.84,u)*smoothstep(.08,.34,a.r-a.g);
 if(imageId==10||imageId==13){
    float power=smoothstep(.16,.99,u);
    a+=vec3(1.,.68,.28)*power*glow(p,imageId==10?vec2(.44,.46):vec2(.67,.32),4.);
 }
 if(imageId==5||imageId==17){
    float ring=length((p-vec2(.49,.45))*vec2(1.78,1.));
    a+=vec3(.3,.68,.8)*exp(-abs(ring-u*.87)*49.)*(1.-u)*.56;
 }
 if(imageId==11)a*=1.-.7*smoothstep(.35,.95,t);
 if(imageId==1||imageId==6) a*=1.-.77*exp(-abs(t-.72)*36.);
 a*=1.-.31*smoothstep(.18,.69,length(st-.5));
 if(shot==0)a*=smoothstep(0.,.15,t);
 if(shot==4)a*=1.-.91*smoothstep(.76,1.,t);
 color=vec4(a,1.);
}
