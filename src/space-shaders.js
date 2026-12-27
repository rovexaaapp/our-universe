import { atmosphereHeight, opticalLimits, opticalSize, scaleHeights } from './atmosphere';

export const worldVertex = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 worldPosition;
  varying vec3 localPosition;
  varying vec3 worldNormal;
  varying vec3 worldEast;
  void main(){
    surfaceUv = uv;
    localPosition = position;
    worldPosition = (modelMatrix * vec4(position, 1.)).xyz;
    worldNormal = normalize((vec4(normalMatrix * normal, 0.) * viewMatrix).xyz);
    float longitude = uv.x * 6.283185307;
    worldEast = normalize(mat3(modelMatrix) * vec3(sin(longitude), 0., cos(longitude)));
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.);
  }
`;

const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const light = /* glsl */ `
  uniform vec3 sunDirection;
  varying vec3 worldPosition;
  varying vec3 worldNormal;
  varying vec2 surfaceUv;
`;

const atmosphere = /* glsl */ `
  uniform sampler2D opticalMap;
  uniform vec3 center;
  uniform vec3 bodyAxis;
  uniform vec3 rayleigh;
  uniform vec3 mie;
  uniform float radius;
  uniform float flattening;
  const float atmosRadius = ${(1 + atmosphereHeight).toFixed(4)};
  const vec2 heightScale = vec2(${scaleHeights.join(',')});
  const vec2 depthLimit = vec2(${opticalLimits.join(',')});

  vec3 sphereSpace(vec3 relative){
    return relative + bodyAxis * dot(relative, bodyAxis) * (1. / flattening - 1.);
  }
  vec2 intersectSphere(vec3 origin, vec3 ray, float r){
    float along = dot(origin,ray);
    vec3 perpendicular = origin - ray * along;
    float discriminant = r*r - dot(perpendicular,perpendicular);
    if(discriminant < 0.) return vec2(1.,-1.);
    float spread = sqrt(discriminant);
    return vec2(-along-spread,-along+spread);
  }
  vec2 opticalDepth(vec3 point, vec3 ray){
    float distance = max(length(point),1.);
    float cosine = clamp(dot(point,ray) / distance,-1.,1.);
    vec2 parameter = vec2(.5 + .5 * sign(cosine) * sqrt(abs(cosine)), sqrt(clamp((distance - 1.) / (atmosRadius-1.),0.,1.)));
    vec2 size = vec2(${opticalSize.map(n=>n.toFixed(1)).join(',')});
    vec2 depth = texture2D(opticalMap, (parameter * (size-1.) + .5) / size).rg;
    return depth * depth * depthLimit;
  }
  vec3 extinction(vec2 depth){
    return exp(-rayleigh * depth.x - mie * depth.y);
  }
`;

export const surfaceFragment = /* glsl */ `
  ${light}
  ${atmosphere}
  varying vec3 worldEast;
  uniform sampler2D surfaceMap;
  uniform sampler2D terrainMap;
  uniform sampler2D cloudMap;
  uniform sampler2D nightMap;
  uniform sampler2D ringMap;
  uniform float earth;
  uniform float nightView;
  uniform float sun;
  uniform float rings;
  uniform float relief;
  uniform float hasAir;
  uniform float gas;
  uniform float ready;
  uniform float cloudPhase;

  void main() {
    vec3 n = normalize(worldNormal);
    vec3 east = normalize(worldEast - n * dot(worldEast,n));
    vec3 north = cross(n,east);
    vec3 view = normalize(cameraPosition - worldPosition);
    vec3 albedo = texture2D(surfaceMap, surfaceUv).rgb;
    #ifdef EARTH
      albedo=mix(albedo,vec3(dot(albedo,vec3(.22,.69,.09))),.17);
    #endif
    #ifdef MARS
      albedo=mix(albedo,vec3(dot(albedo,vec3(.22,.69,.09))),.23)*vec3(.91,.96,1.04);
    #endif
    vec3 shadeNormal = n;
    #ifdef TERRAIN
      vec2 slopes = texture2D(terrainMap,surfaceUv).rg * 2. - 1.;
      shadeNormal = normalize(n + relief * (east * slopes.x + north * slopes.y));
    #endif
    if(gas > 0.){
      vec3 broaderAlbedo = texture2D(surfaceMap,surfaceUv,2.7).rgb;
      albedo = max(vec3(0.),albedo + (albedo-broaderAlbedo) * gas);
    }

    float facing = max(dot(n,view),0.);
    float elevation = dot(n,sunDirection);
    float day = smoothstep(-.036,.032,elevation);
    float diffuse = pow(max(dot(shadeNormal,sunDirection),0.), .83) * day;
    vec3 sunny = vec3(1.17,1.09,1.01);
    vec3 nightFill = vec3(.013,.020,.034);
    vec3 apparentSun = normalize(sphereSpace(sunDirection));
    vec3 normalizedPoint = sphereSpace(worldPosition - center) / radius;
    vec3 transmission = vec3(1.);
    if(hasAir > 0.){
      vec3 point = normalize(normalizedPoint);
      sunny *= extinction(opticalDepth(point,apparentSun));
      transmission = extinction(opticalDepth(point,normalize(sphereSpace(view))));
    }
    vec3 color = albedo * (nightFill + sunny * diffuse * mix(1.15,1.12,earth));

    if (rings > 0.) {
      vec3 relative = worldPosition - center;
      float angle = dot(sunDirection,bodyAxis);
      float distance = -dot(relative,bodyAxis) / (sign(angle) * max(abs(angle),.001) + 1e-6);
      float band = (length(relative + sunDirection * distance) / radius - 1.15) / 1.17;
      if (distance > 0. && band > 0. && band < 1.) {
        float opacity = texture2D(ringMap,vec2(band,.5)).a;
        color *= 1. - opacity * .81;
      }
      float ringShine = .021 * pow(max(0.,1. - abs(dot(n,bodyAxis))),5.);
      color += albedo * ringShine * vec3(.96,.84,.68);
    }

    #ifdef EARTH
      vec2 uv = vec2(surfaceUv.x + cloudPhase,surfaceUv.y);
      vec2 lightSlope = vec2(dot(sunDirection,east),dot(sunDirection,north));
      vec2 viewSlope = vec2(dot(view,east),dot(view,north));
      vec2 uvScale = vec2(.0015 / max(.25,length(n.xz)),.003);
      float cloudShadow = smoothstep(.11,.69,texture2D(cloudMap,uv + lightSlope * uvScale / max(.19,elevation)).r);
      float cloudSample = texture2D(cloudMap,uv + viewSlope * uvScale / max(.16,facing)).r;
      float cloud = 1. - exp(-smoothstep(.09,.83,cloudSample)*2.62);
      float cloudLight = mix(.48,1., smoothstep(.06,.68,cloudSample));
      color *= 1. - cloudShadow * .40 * day;
      vec3 cloudDaylight = mix(sunny,vec3(1.),.35) * diffuse * 1.23 * cloudLight;
      vec3 cloudColor = cloudDaylight + vec3(.013,.018,.028);
      color = mix(color,cloudColor,cloud);
      vec3 lamps = texture2D(nightMap,surfaceUv).rgb;
      float darkness = 1. - smoothstep(-.27,-.018,elevation);
      color += pow(lamps,vec3(.88)) * vec3(3.85,2.54,1.21) *
        (1.-cloud*.79) * darkness * mix(1.13,1.36,nightView);
      float ocean = smoothstep(.014,.13,albedo.b-albedo.r) * (1.-cloud);
      vec3 halfVector = normalize(sunDirection + view);
      float glint = pow(max(dot(n,halfVector),0.),86.);
      float fresnel = .023 + .18 * pow(1.-facing,5.);
      color += sunny * glint * ocean * fresnel * 2.4 * day;
    #endif

    color *= transmission;
    if(sun > 0.) color = albedo * mix(1.2,3.3,sqrt(facing)) * vec3(1.10,.79,.49);
    gl_FragColor = vec4(color * ready, 1.);
    ${output}
  }
`;

export const airFragment = /* glsl */ `
  ${light}
  ${atmosphere}
  uniform float brightness;
  uniform float corona;
  uniform vec3 coronaColor;

  void main(){
    vec3 origin = sphereSpace(cameraPosition-center) / radius;
    vec3 ray = normalize(sphereSpace(worldPosition-cameraPosition));
    vec3 sunlight = normalize(sphereSpace(sunDirection));
    if(corona > 0.){
      float impact = length(cross(origin,ray));
      if(impact < 1.) discard;
      float edge = exp(-(impact-1.) * 44.) * (1. - smoothstep(1.14,1.22,impact));
      gl_FragColor = vec4(coronaColor * edge * .75,1.);
    } else {
      vec2 air = intersectSphere(origin,ray,atmosRadius);
      vec2 surface = intersectSphere(origin,ray,1.);
      air.x = max(air.x,0.);
      if(surface.x > air.x && surface.x < surface.y) air.y = surface.x;
      if(air.y <= air.x) discard;
      float cosine = dot(ray,sunlight);
      float phaseRay = .059683 * (1. + cosine*cosine);
      float g = .79;
      float phaseMie = .0795775 * (1. - g*g) / pow(max(.001,1. + g*g - 2.*g*cosine),1.5);
      vec2 viewDepth = vec2(0.);
      vec3 scattering = vec3(0.);
      for(int i = 0; i < AIR_STEPS; i++){
        // Quadratic spacing resolves denser low air even on thin tangent silhouettes.
        float s0 = float(i) / float(AIR_STEPS);
        float s1 = float(i+1) / float(AIR_STEPS);
        float distance0 = air.x + (air.y-air.x) * (2.*s0-s0*s0);
        float distance1 = air.x + (air.y-air.x) * (2.*s1-s1*s1);
        float sampleDistance = (distance0 + distance1) * .5;
        vec3 point = origin + ray * sampleDistance;
        vec2 contribution = exp(-max(0.,length(point)-1.) / heightScale) * (distance1-distance0);
        vec2 sunGround = intersectSphere(point,sunlight,1.);
        if(sunGround.y <= 0. || sunGround.x > sunGround.y){
          vec3 transmittance = extinction(viewDepth + contribution*.5 + opticalDepth(point,sunlight));
          scattering += transmittance * (rayleigh * phaseRay * contribution.x + mie * phaseMie * contribution.y);
        }
        viewDepth += contribution;
      }
      gl_FragColor = vec4(scattering * brightness,1.);
    }
    ${output}
  }
`;

export const ringFragment = /* glsl */ `
  ${light}
  ${atmosphere}
  uniform sampler2D ringMap;
  varying vec3 localPosition;
  void main() {
    float ratio = length(localPosition) / radius;
    float radial = (ratio-1.15)/1.17;
    vec4 dust = texture2D(ringMap,vec2(radial,.5));
    vec3 point = sphereSpace(worldPosition-center) / radius;
    vec3 sunlight = normalize(sphereSpace(sunDirection));
    float entry = -dot(point,sunlight);
    float impact = length(cross(point,sunlight));
    float shadow = entry > 0. ? mix(.028,1.,smoothstep(.984,1.018,impact)) : 1.;
    vec3 view = normalize(cameraPosition-worldPosition);
    float emission = max(.16,abs(dot(bodyAxis,view)));
    float incidence = max(.08,abs(dot(bodyAxis,sunDirection)));
    float density = -log(max(1.-dust.a,.016));
    float opacity = (1.-exp(-density*.61/emission)) *
      smoothstep(0.,.012,radial) * (1.-smoothstep(.99,1.,radial));
    float backScatter = pow(max(dot(sunDirection,view),0.),8.);
    vec3 color = dust.rgb * vec3(1.38,1.22,1.05) *
      (.20 + 1.60 * incidence/(incidence+emission) + .13*backScatter) * shadow;
    gl_FragColor = vec4(color,opacity);
    ${output}
  }
`;

export const skyFragment = /* glsl */ `
  uniform sampler2D skyMap;
  uniform float gain;
  varying vec2 surfaceUv;
  void main(){
    vec3 photo = texture2D(skyMap, vec2(fract(surfaceUv.x+.18),surfaceUv.y)).rgb;
    vec3 color = pow(photo, vec3(1.05)) * vec3(.30,.36,.53) * gain;
    color += vec3(.0025,.0034,.0075);
    gl_FragColor = vec4(color,1.);
    ${output}
  }
`;

export const starVertex = /* glsl */ `
  attribute float magnitude;
  attribute vec3 tint;
  uniform float pixelRatio;
  varying vec3 hue;
  varying float strength;
  void main(){
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    gl_PointSize=(1. + 2.8*magnitude) * pixelRatio;
    hue=tint;
    strength=magnitude;
  }
`;

export const starFragment = /* glsl */ `
  varying vec3 hue;
  varying float strength;
  void main() {
    vec2 p=gl_PointCoord-.5;
    float radial=exp(-dot(p,p)*25.);
    float crossFlare=(exp(-abs(p.x)*65.-abs(p.y)*7.)+exp(-abs(p.y)*65.-abs(p.x)*7.))*.20;
    gl_FragColor=vec4(hue, (radial + crossFlare) * (.21 + strength*.66));
    ${output}
  }
`;
