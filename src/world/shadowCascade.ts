import * as THREE from 'three';

// Cascaded sun shadows (2-4 cascades) patched into Three.js directional light loop.
// Adapted from web-engine shadowCascade.js: when shadow-casting directional lights 1..N-1
// have black color (0x000000) and match light 0 direction, light 0 blends across cascades
// smoothly at box edges without requiring per-material shader edits.

const MAX_CASCADES = 4;

const ORIG =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';

let installed: boolean | null = null;
let installedMax = 0;
let installedText = '';

function twoCascadeText(): string {
  const near = ORIG.replace(/\[ i \]/g, '[ 0 ]');
  const far = ORIG.replace(/\[ i \]/g, '[ 1 ]').replace(
    /directionalLightShadow\./g,
    'rcFarS.',
  );

  return `
    #if ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )
    if ( dot( directionalLights[ 1 ].color, vec3( 1.0 ) ) <= 0.0 && dot( directionalLights[ 1 ].direction, directionalLight.direction ) > 0.9999 ) {
      vec3 rcN = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
      vec3 rcF = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
      vec2 rcE = abs( rcN.xy - 0.5 );
      float rcW = ( rcN.z > 1.0 ) ? 1.0 : smoothstep( 0.39, 0.47, max( rcE.x, rcE.y ) );
      float rcS = 1.0;
      if ( receiveShadow ) {
        DirectionalLightShadow rcFarS = directionalLightShadows[ 1 ];
        float rcSN = 1.0, rcSF = 1.0;
        if ( rcW < 1.0 ) rcSN = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
        if ( rcW > 0.0 ) {
          rcSF = getShadow( directionalShadowMap[ 1 ], rcFarS.shadowMapSize, rcFarS.shadowIntensity, rcFarS.shadowBias, rcFarS.shadowRadius, vDirectionalShadowCoord[ 1 ] );
          vec2 rcEF = abs( rcF.xy - 0.5 );
          rcSF = mix( rcSF, 1.0, smoothstep( 0.43, 0.495, max( rcEF.x, rcEF.y ) ) );
        }
        rcS = mix( rcSN, rcSF, rcW );
      }
      directLight.color *= rcS;
    } else {
      ${near}
    }
    #elif ( UNROLLED_LOOP_INDEX == 1 )
    if ( dot( directLight.color, vec3( 1.0 ) ) > 0.0 ) {
      DirectionalLightShadow rcFarS = directionalLightShadows[ 1 ];
      ${far}
    }
    #else
    ${ORIG}
    #endif`;
}

export function installCascadeShadowChunk(maxCascades = 2): boolean {
  const want = Math.max(2, Math.min(MAX_CASCADES, Math.round(maxCascades) || 2));
  if (installed === false) return false;
  if (installed === true && want <= installedMax) return true;

  const chunk = THREE.ShaderChunk;
  const text = twoCascadeText();
  if (installed === null) {
    if (!chunk.lights_fragment_begin.includes(ORIG)) {
      installed = false;
      return false;
    }
    chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(ORIG, text);
  } else {
    if (!chunk.lights_fragment_begin.includes(installedText)) {
      return false;
    }
    chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(
      installedText,
      () => text,
    );
  }
  installed = true;
  installedMax = want;
  installedText = text;
  return true;
}
