#version 330 core
out vec2 st;
void main(){
    st=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(st*2.-1.,0.,1.);
}
