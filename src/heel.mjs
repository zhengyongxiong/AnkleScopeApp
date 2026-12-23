// Stream the 86-solid R4 heel assembly plus cup (clear guard hidden for legibility).
// Small orthographic shader, no game engine or cloud viewer. Kinematics use Rx(p) Ry(r).
const vertex = `
attribute vec3 position;
attribute vec3 normal;
attribute vec3 color;
varying vec3 rgb;
varying vec3 n;
varying vec3 v;
varying float h;
uniform float group;
uniform vec2 angle;
uniform vec2 camera;
void main() {
  float p = -angle.y, r = angle.x;
  mat3 rx = mat3(1.,0.,0.,0.,cos(p),sin(p),0.,-sin(p),cos(p));
  mat3 ry = mat3(cos(r),0.,-sin(r),0.,1.,0.,sin(r),0.,cos(r));
  mat3 M = rx * ry;
  vec3 pivot=vec3(0.,0.,11.4);
  vec3 a=position/240., b=normal;
  if(group==1.){a=rx*(a-pivot)+pivot; b=rx*normal;}
  if(group==2.){a=M*(a-pivot)+pivot; b=M*normal;}
  if(group==3.||group==4.){
    float z0=(group==3.?4.8:11.93), z1=(group==3.?18.35:13.987827);
    float head=(group==3.?18.35:17.20);
    vec3 z=M[2];
    float dz=min(0.,(head-11.4-dot(a.xy,z.xy))/z.z+11.4-z1);
    a.z+=dz*clamp((a.z-z0)/(z1-z0),0.,1.);
  }
  float az=camera.x,el=camera.y;
  vec3 E=vec3(sin(az)*cos(el),-cos(az)*cos(el),sin(el));
  vec3 U=vec3(cos(az),sin(az),0.);
  vec3 V=cross(E,U);
  vec3 rel=a-vec3(0.,0.,33.);
  gl_Position=vec4(dot(rel,U)/66.,dot(rel,V)/44.,-dot(rel,E)/145.,1.);
  n=vec3(dot(b,U),dot(b,V),dot(b,E));
  rgb=color;
  v=rel;
  h=a.z;
}`;
const fragment = `
precision mediump float;
varying vec3 rgb;
varying vec3 n;
varying vec3 v;
varying float h;
void main() {
  vec3 N=normalize(n);
  float ndv=abs(N.z);
  vec3 key=normalize(vec3(-.64,.68,.55));
  vec3 L=normalize(vec3(1.,.75,.24));
  float bright=.48+.60*max(0.,dot(N,key))+.52*max(0.,dot(N,L))+.28*max(0.,N.y);
  float fres=pow(1.-min(1.,ndv),3.);
  float spec=pow(max(0.,dot(N,normalize(key+vec3(0.,0.,1.)))),18.);
  float rim=pow(max(0.,dot(N,normalize(vec3(.92,.38,.10)))),14.);
  vec3 c=rgb*bright+vec3(.85,.92,1.)*(.132*spec+.12*fres+.13*rim);
  if(rgb.r>rgb.b*1.7)c=rgb*(bright+.14)+.2*spec;
  if(h<4.) c*=.82;
  if(h>19. && h<24.) c*=.82;
  gl_FragColor=vec4(c,1.);
}`;
let mesh;
async function load() {
  if (!mesh)
    mesh = (async () => {
      const res = await fetch('/heel.bin');
      if (!res.ok) throw Error('mesh');
      const buf = await new Response(
        res.body.pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
      const list = [];
      for (let i = 0; i < buf.byteLength;) {
        const [id, vertices, indices] = new Uint32Array(buf, i, 3);
        i += 12;
        const data = new Uint8Array(buf, i, vertices * 12);
        i += data.length;
        const elements = new Uint16Array(buf, i, indices);
        i += elements.byteLength;
        list.push({ id, data, elements });
        i = (i + 3) & ~3;
      }
      return list;
    })().catch((e) => {
      mesh = null;
      throw e;
    });
  return mesh;
}
export async function mount(canvas) {
  if (!('DecompressionStream' in window)) return null;
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const shapes = await load();
  const program = gl.createProgram(),
    allocated = [];
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('link');
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const A = gl.getUniformLocation(program, 'angle'),
    G = gl.getUniformLocation(program, 'group'),
    C = gl.getUniformLocation(program, 'camera');
  const attrs = ['position', 'normal', 'color'].map((s) => gl.getAttribLocation(program, s));
  attrs.forEach((a) => gl.enableVertexAttribArray(a));
  const buffer = (type, array) => {
    const b = gl.createBuffer();
    allocated.push(b);
    gl.bindBuffer(type, b);
    gl.bufferData(type, array, gl.STATIC_DRAW);
    return b;
  };
  const groups = shapes.map((s) => ({
    id: s.id,
    v: buffer(gl.ARRAY_BUFFER, s.data),
    i: buffer(gl.ELEMENT_ARRAY_BUFFER, s.elements),
    n: s.elements.length,
  }));
  const rad = Math.PI / 180;
  return {
    draw(right = 0, front = 0) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(A, right * rad, front * rad);
      gl.uniform2f(C, 29 * rad, 6 * rad);
      for (const s of groups) {
        gl.uniform1f(G, s.id);
        gl.bindBuffer(gl.ARRAY_BUFFER, s.v);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.i);
        gl.vertexAttribPointer(attrs[0], 3, gl.SHORT, false, 12, 0);
        gl.vertexAttribPointer(attrs[1], 3, gl.BYTE, true, 12, 6);
        gl.vertexAttribPointer(attrs[2], 3, gl.UNSIGNED_BYTE, true, 12, 9);
        gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0);
      }
    },
    dispose() {
      allocated.forEach((b) => gl.deleteBuffer(b));
      gl.deleteProgram(program);
    },
  };
}
