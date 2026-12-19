import type * as THREE from 'three';
import { FOGATA_LIGHT_INTENSITY } from '../models/fogataPrehistorica';
import type { AnimationAssetDefinition } from '../types';

/**
 * Parpadeo del fuego en bucle perfecto: todas las frecuencias son múltiplos enteros
 * del ciclo, así el cuadro final empata con el primero.
 */
const fogataLlamasAnimation: AnimationAssetDefinition = {
  id: 'fogata-llamas',
  name: 'Llamas de la Fogata',
  description: 'Llamas que suben, bajan y se inclinan; brasas que laten y luz que parpadea.',
  targetModelId: 'fogata-prehistorica',
  defaultDurationSec: 2,
  controls: [
    {
      key: 'fireIntensity',
      label: 'Intensidad del fuego',
      type: 'number',
      defaultValue: 1,
      min: 0,
      max: 2,
      step: 0.1,
    },
  ],
  update(rig, normalizedTime, options = {}) {
    const t = ((normalizedTime % 1) + 1) % 1;
    const p = t * Math.PI * 2;
    const intensity = typeof options.fireIntensity === 'number' ? options.fireIntensity : 1;

    for (let i = 0; i < 5; i++) {
      const flame = rig[`flame_${i}`];
      if (!flame) continue;
      const k = 3 + i; // frecuencias enteras distintas por llama
      const o = i * 1.7;
      const grow = 1 + 0.2 * Math.sin(p * k + o) + 0.08 * Math.sin(p * (k * 2 + 1) + o * 2);
      const sy = Math.max(0.05, grow * (0.55 + 0.45 * intensity));
      const sxz = 1 - 0.1 * Math.sin(p * k + o + 0.8);
      flame.scale.set(sxz, sy, sxz);
      flame.rotation.z = 0.12 * Math.sin(p * (k - 1) + o);
      flame.rotation.x = 0.1 * Math.cos(p * (k + 1) + o * 0.5);
      flame.rotation.y = p * (i % 2 === 0 ? 1 : -1);
    }

    const embers = rig.emberPivot;
    if (embers) {
      const pulse = 1 + 0.05 * Math.sin(p * 4);
      embers.scale.set(pulse, 1, pulse);
    }

    const light = rig.fireLight as THREE.PointLight | undefined;
    if (light && 'intensity' in light) {
      const flicker = 1 + 0.12 * Math.sin(p * 5) + 0.07 * Math.sin(p * 11 + 1.3) + 0.04 * Math.sin(p * 23 + 0.4);
      light.intensity = FOGATA_LIGHT_INTENSITY * intensity * flicker;
      light.position.x = 0.03 * Math.sin(p * 7);
      light.position.z = 0.03 * Math.cos(p * 6);
      light.position.y = 0.75 + 0.04 * Math.sin(p * 9);
    }
  },
};

export default fogataLlamasAnimation;
