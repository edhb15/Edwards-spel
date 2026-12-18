// The look of the picture, done inside the shaders the game already runs (no extra pictures in memory and
// no extra passes, so it costs next to nothing on a phone):
// - tone mapping with a colour grade: a little more contrast and colour, cool shadows and warm highlights
// - cloud shadows that drift slowly over the city (they lean with the sun, and move along with its path
//   across the sky, the one clock that every shader can see)
// - a soft shade where walls, cars and people meet the ground (ambient occlusion, made up from the height)
// - no endlessly bright highlights: a glint of the sun on the sea could get so bright that the glow (bloom)
//   on the high setting washed out the whole screen
// Call setupLook() before anything is drawn.
import * as THREE from '../lib/three.min.js';

const GRADE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
	vec3 c = NeutralToneMapping( color );
	// a little more colour
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = max( mix( vec3( l ), c, 1.13 ), 0.0 );
	// more contrast: a gentle S-curve in display space
	vec3 p = pow( c, vec3( 0.4545 ) );
	p = mix( p, p * p * ( 3.0 - 2.0 * p ), 0.22 );
	// cool shadows, warm highlights
	float pl = dot( p, vec3( 0.2126, 0.7152, 0.0722 ) );
	p *= mix( vec3( 0.965, 0.99, 1.05 ), vec3( 1.035, 1.0, 0.95 ), smoothstep( 0.12, 0.8, pl ) );
	return clamp( pow( max( p, 0.0 ), vec3( 2.2 ) ), 0.0, 1.0 );
}`;

const CLOUDS = /* glsl */ `
float pbHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float pbNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( pbHash( i ), pbHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( pbHash( i + vec2( 0.0, 1.0 ) ), pbHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
// how much of the sunlight gets through the clouds at this point (view-space position and light direction)
float pbCloud( vec3 viewPos, vec3 lightDir, vec3 lightCol ) {
	mat3 iv = transpose( mat3( viewMatrix ) );
	vec3 wp = iv * viewPos + cameraPosition;
	vec3 ld = iv * lightDir;
	// up to the clouds along the light, so the shadows lean with the sun
	vec2 q = wp.xz + ld.xz / max( ld.y, 0.2 ) * ( 260.0 - wp.y );
	float drift = atan( ld.z, ld.x ) * 2400.0;
	q = ( q + vec2( drift, drift * 0.4 ) ) / 210.0;
	float n = pbNoise( q ) * 0.62 + pbNoise( q * 2.4 + 7.3 ) * 0.38;
	float shade = smoothstep( 0.52, 0.7, n );
	// only by day, with a sun high enough
	float sun = smoothstep( 1.2, 3.5, dot( lightCol, vec3( 0.3333 ) ) ) * smoothstep( 0.08, 0.3, ld.y );
	return 1.0 - shade * 0.55 * sun;
}`;

// shade near the ground on upright surfaces (walls, kerbs, cars, legs): only the soft light from the sky
const CONTACT = /* glsl */ `
#ifdef STANDARD
{
	mat3 pbIv = transpose( mat3( viewMatrix ) );
	vec3 pbWp = pbIv * geometryPosition + cameraPosition;
	float pbUp = abs( ( pbIv * geometryNormal ).y );
	float pbH = pbWp.y - 0.15;
	float pbAo = mix( 0.5, 1.0, smoothstep( -0.05, 1.5, pbH ) ) ;
	pbAo = mix( 1.0, pbAo, ( 1.0 - pbUp ) * step( pbH, 3.0 ) * step( -1.0, pbH ) );
	reflectedLight.indirectDiffuse *= pbAo;
	reflectedLight.indirectSpecular *= mix( 1.0, pbAo, 0.6 );
}
#endif`;

export function setupLook({ clouds = true, contact = true } = {}) {
	const C = THREE.ShaderChunk;
	const patch = (name, from, to) => {
		const s = C[name];
		if (typeof s !== 'string' || !s.includes(from)) {
			console.warn('look: could not patch', name);
			return false;
		}
		C[name] = s.replace(from, to);
		return true;
	};
	patch('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', GRADE);
	patch('opaque_fragment', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'gl_FragColor = vec4( min( outgoingLight, vec3( 48.0 ) ), diffuseColor.a );');
	if (clouds) {
		const begin = C.lights_fragment_begin;
		const at = begin.indexOf('NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
		const call = at < 0 ? -1 : begin.indexOf('RE_Direct( directLight', at);
		if (call > 0 && typeof C.lights_pars_begin === 'string') {
			C.lights_pars_begin += CLOUDS;
			C.lights_fragment_begin = begin.slice(0, call) + 'directLight.color *= pbCloud( geometryPosition, directLight.direction, directLight.color );\n\t\t' + begin.slice(call);
		} else console.warn('look: no cloud shadows');
	}
	if (contact && typeof C.aomap_fragment === 'string') C.aomap_fragment += CONTACT;
}
