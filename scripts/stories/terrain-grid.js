import { Color, ShaderMaterial } from 'three'

// Rows increase towards the south. Each horizontal step is one metre.
export function terrainGrid(n, elevation) {
  const cells = n * n
  const xyz = new Float32Array(cells * 3)
  const triangles = new Uint32Array(6 * (n - 1) ** 2)
  let offset = 0
  for (let i = 0; i < cells; i++) {
    const col = i % n,
      row = Math.floor(i / n)
    xyz.set([col + 0.5, elevation(i), row + 0.5], i * 3)
    if (col + 1 < n && row + 1 < n) {
      triangles.set([i, i + n, i + 1, i + 1, i + n, i + n + 1], offset)
      offset += 6
    }
  }
  return { positions: xyz, indices: triangles }
}

// Contours follow the measured elevations. Screen derivatives keep the strokes
// readable as the terrain rotates and zooms. No contour texture is upscaled.
export function contourMaterial(host, signal, redraw, datum, minor, major) {
  const material = new ShaderMaterial({
    vertexColors: true,
    uniforms: {
      paper: { value: new Color() },
      ink: { value: new Color() },
      ratio: { value: 1 },
      datum: { value: datum },
      minor: { value: minor },
      major: { value: major },
      amount: { value: 1 },
    },
    vertexShader: `varying vec3 point; varying vec3 rgb;
    void main(){point=position;rgb=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec3 point; varying vec3 rgb; uniform vec3 paper; uniform vec3 ink;
    uniform float datum,minor,major,ratio,amount;
    float contour(float z,float interval,float width){
      float d=abs(fract(z/interval+0.5)-0.5)*interval/max(fwidth(z),0.0001);
      return 1.0-smoothstep(width*ratio-0.5,width*ratio+0.5,d);
    }
    void main(){
      vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
      float slope=clamp(0.5+dot(normal,vec3(-0.65,0.0,-0.6)),0.0,1.0);
      float h=point.y+datum;
      float lines=max(0.74*contour(h,minor,0.68),contour(h,major,1.18));
      vec3 shade=mix(paper,ink,0.09+0.21*slope+0.7*lines);
      gl_FragColor=vec4(mix(rgb,shade,amount),1.0);
    }`,
  })
  function theme() {
    const css = getComputedStyle(host)
    for (const key of ['paper', 'ink'])
      material.uniforms[key].value
        .setStyle(css.getPropertyValue('--' + (key === 'paper' ? 'map-panel' : 'ink')).trim())
        .convertLinearToSRGB()
  }
  theme()
  const observer = new MutationObserver(() => {
    theme()
    redraw()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect()
      material.dispose()
    },
    { once: true },
  )
  return material
}
