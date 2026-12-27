import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';

const width = 128;
const height = 64;
const limit = 0.032;
export const scaleHeights = [0.0021, 0.00072];
export const opticalLimits = [0.18, 0.12];

// Bake optical distance to space. The angle axis is concentrated around grazing rays,
// where a small change in sun angle makes a large difference to extinction.
export function buildOpticalDepth() {
  const data = new Uint8Array(width * height * 4);
  const samples = 48;
  for (let y = 0; y < height; y++) {
    const radial = 1 + limit * (y / (height - 1)) ** 2;
    for (let x = 0; x < width; x++) {
      const parameter = x / (width - 1) * 2 - 1;
      const cosine = Math.sign(parameter) * parameter ** 2;
      const along = radial * cosine;
      const impact = radial ** 2 - along ** 2;
      const exit = -along + Math.sqrt((1 + limit) ** 2 - impact);
      const blocked = along < 0 && impact < 1;
      let rayleigh = 0;
      let mie = 0;
      if (!blocked) {
        for (let i = 0; i < samples; i++) {
          const distance = exit * (i + 0.5) / samples;
          const altitude = Math.max(0, Math.sqrt(impact + (along + distance) ** 2) - 1);
          rayleigh += Math.exp(-altitude / scaleHeights[0]);
          mie += Math.exp(-altitude / scaleHeights[1]);
        }
      }
      const offset = (y * width + x) * 4;
      data[offset] = blocked ? 255 : encode(rayleigh, exit, samples, opticalLimits[0]);
      data[offset + 1] = blocked ? 255 : encode(mie, exit, samples, opticalLimits[1]);
      data[offset + 3] = 255;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function encode(sum, length, samples, peak) {
  return Math.round(255 * Math.sqrt(Math.min(1, sum * length / (samples * peak))));
}

export const atmosphereHeight = limit;
export const opticalSize = [width, height];
