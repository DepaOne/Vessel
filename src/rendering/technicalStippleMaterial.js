import * as THREE from 'three';
import { getTechnicalStippleScale } from './technicalStippleScale';

// Object-space frequencies change on resize even when the shader and all
// postprocessing targets remain attached to the same viewport.
export function updateStippleScale(uniforms, { height, diameter }, dotSize) {
  const sampling = getTechnicalStippleScale(height, diameter, dotSize);
  uniforms.uSpacing.value = sampling.spacing;
  uniforms.uColumns.value = Math.max(4, Math.round(Math.PI * diameter / sampling.spacing));
  uniforms.uDotSize.value = sampling.dotSize;
}

// Surface marks on the proven opaque, unlit diagnostic path. Positions and ranks
// belong to the object, not the screen or frame; lighting only selects marks.
export function createTechnicalStippleMaterial({
  height, diameter, dotSize = 0.8, density = 4, contrast = 1, shadingStrength = 1
}) {
  const scale = { uSpacing: {}, uColumns: {}, uDotSize: {} };
  updateStippleScale(scale, { height, diameter }, dotSize);
  return new THREE.ShaderMaterial({
    name: 'Technical pen-and-ink stipple',
    side: THREE.DoubleSide,
    transparent: false,
    uniforms: {
      ...scale,
      uFillColor: { value: new THREE.Color(0xffffff) },
      uStippleColor: { value: new THREE.Color(0x000000) },
      uUniformDensity: { value: THREE.MathUtils.clamp(density / 30, 0, 1) },
      uContrast: { value: THREE.MathUtils.clamp(contrast, 0, 1) },
      uShadingStrength: { value: Math.max(0, shadingStrength) },
      // Fixed virtual light above/front-left, in the same object frame as normals.
      uLightDirection: { value: new THREE.Vector3(-0.6, 0.8, 1).normalize() }
    },
    vertexShader: `
      varying vec3 vObjectPosition;
      varying vec3 vObjectNormal;
      void main() {
        vObjectPosition = position;
        vObjectNormal = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uSpacing;
      uniform float uColumns;
      uniform float uDotSize;
      uniform float uUniformDensity;
      uniform float uContrast;
      uniform vec3 uFillColor;
      uniform vec3 uStippleColor;
      uniform float uShadingStrength;
      uniform vec3 uLightDirection;
      varying vec3 vObjectPosition;
      varying vec3 vObjectNormal;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      void main() {
        // Use the actual interpolated geometric normal, including inner walls
        // and profile curvature. Do not flip it according to the camera.
        vec3 n = normalize(vObjectNormal);
        float illumination = max(0.0, dot(n, uLightDirection));
        float shadow = pow(1.0 - illumination, 1.8);
        float directionalDensity = clamp(uShadingStrength * shadow * 0.65, 0.0, 1.0);

        float angle = atan(vObjectPosition.x, vObjectPosition.z);
        vec2 chart = vec2(angle * uColumns / 6.28318530718,
                          vObjectPosition.y / uSpacing);
        bool planar = abs(n.y) > 0.8;
        if (planar) chart = vObjectPosition.xz / uSpacing;
        vec2 cell = floor(chart);
        vec2 local = fract(chart);
        float marks = 0.0;
        for (int x = -1; x <= 1; x++) {
          for (int y = -1; y <= 1; y++) {
            vec2 offset = vec2(float(x), float(y));
            vec2 seed = cell + offset;
            // Wrap candidate identities at the cylindrical seam.
            if (!planar) seed.x = mod(seed.x, uColumns);
            else seed += vec2(81.7, 219.3);
            vec2 centre = 0.15 + 0.7 * vec2(hash(seed), hash(seed + 17.1));
            float uniformRank = hash(seed + 43.7);
            float shadingRank = hash(seed + 91.3);
            float uniformMark = uniformRank < uUniformDensity ? 1.0 : 0.0;
            float directionalMark = shadingRank < directionalDensity ? 1.0 : 0.0;
            float enabled = max(uniformMark, directionalMark);
            float radius = 0.5 * uDotSize / uSpacing * mix(0.7, 1.3, hash(seed + 123.9));
            float distanceToDot = length(offset + centre - local);
            // Derivatives are evaluated for every candidate, not inside its
            // visibility branch. Only mark boundaries receive antialiasing.
            float aa = max(fwidth(distanceToDot), 0.0001);
            float coverage = 1.0 - smoothstep(radius - aa, radius + aa, distanceToDot);
            marks = max(marks, enabled * coverage);
          }
        }
        // Illumination never colours the paper. All tonal structure is marks.
        gl_FragColor = vec4(mix(uFillColor, uStippleColor, uContrast * marks), 1.0);
        // The existing OutputPass performs output colour conversion once.
      }
    `
  });
}
