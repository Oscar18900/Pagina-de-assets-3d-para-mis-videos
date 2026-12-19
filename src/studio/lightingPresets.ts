import * as THREE from 'three';
import type { LightingPresetId } from '../assets/types';

export interface LightingPresetInfo {
  id: LightingPresetId;
  label: string;
  showFloor: boolean;
  hasFog: boolean;
  swatch: string;
}

export const LIGHTING_PRESETS: LightingPresetInfo[] = [
  {
    id: 'dark-studio',
    label: 'Estudio Oscuro',
    showFloor: true,
    hasFog: true,
    swatch: '#14171f',
  },
  {
    id: 'sunset',
    label: 'Atardecer',
    showFloor: true,
    hasFog: true,
    swatch: '#e07a5f',
  },
  {
    id: 'interior',
    label: 'Interior oscuro',
    showFloor: true,
    hasFog: true,
    swatch: '#3a2417',
  },
  {
    id: 'day',
    label: 'Día',
    showFloor: true,
    hasFog: true,
    swatch: '#9ed2f7',
  },
  {
    id: 'chroma-green',
    label: 'Chroma Verde',
    showFloor: false,
    hasFog: false,
    swatch: '#00FF00',
  },
  {
    id: 'chroma-blue',
    label: 'Chroma Azul',
    showFloor: false,
    hasFog: false,
    swatch: '#0000FF',
  },
  {
    id: 'transparent',
    label: 'Transparente (Alpha)',
    showFloor: false,
    hasFog: false,
    swatch: 'transparent',
  },
];

export interface StudioLightsRig {
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  studioFloor: THREE.Mesh;
  studioGrid: THREE.GridHelper;
}

export function applyLightingPreset(
  preset: LightingPresetId,
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  lights: StudioLightsRig,
  isSingleModelMode: boolean
): void {
  const showStudioFloor = isSingleModelMode;

  switch (preset) {
    case 'dark-studio': {
      const bg = new THREE.Color(0x111319);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0x111319, 0.025);
      renderer.setClearColor(bg, 1);
      lights.hemiLight.color.setHex(0xb8c7e0);
      lights.hemiLight.groundColor.setHex(0x1d2029);
      lights.hemiLight.intensity = 0.85;
      lights.keyLight.color.setHex(0xfff1dc);
      lights.keyLight.intensity = 2.0;
      lights.keyLight.position.set(5, 8, 5);
      lights.rimLight.color.setHex(0x6fa8ff);
      lights.rimLight.intensity = 1.1;
      lights.studioFloor.visible = showStudioFloor;
      lights.studioGrid.visible = showStudioFloor;
      break;
    }
    case 'sunset': {
      const bg = new THREE.Color(0x3a2634);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0x52313b, 0.022);
      renderer.setClearColor(bg, 1);
      lights.hemiLight.color.setHex(0xffb48a);
      lights.hemiLight.groundColor.setHex(0x2a1d30);
      lights.hemiLight.intensity = 0.95;
      lights.keyLight.color.setHex(0xff8c52);
      lights.keyLight.intensity = 2.4;
      lights.keyLight.position.set(-7, 4.5, 4);
      lights.rimLight.color.setHex(0x9b7ede);
      lights.rimLight.intensity = 0.9;
      lights.studioFloor.visible = showStudioFloor;
      lights.studioGrid.visible = showStudioFloor;
      break;
    }
    case 'interior': {
      // Casi sin luz ambiente: cuevas, interiores de noche. La escena aporta sus propias luces (fuego, ventanas...).
      const bg = new THREE.Color(0x07080b);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0x0a0c11, 0.035);
      renderer.setClearColor(bg, 1);
      lights.hemiLight.color.setHex(0x6d7f9c);
      lights.hemiLight.groundColor.setHex(0x1a120c);
      lights.hemiLight.intensity = 0.32;
      lights.keyLight.color.setHex(0xa9bddb);
      lights.keyLight.intensity = 0.25;
      lights.keyLight.position.set(6, 8, -4);
      lights.rimLight.color.setHex(0xffb27a);
      lights.rimLight.intensity = 0.12;
      lights.studioFloor.visible = showStudioFloor;
      lights.studioGrid.visible = showStudioFloor;
      break;
    }
    case 'day': {
      const bg = new THREE.Color(0xc5e1f5);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0xd5e8f7, 0.016);
      renderer.setClearColor(bg, 1);
      lights.hemiLight.color.setHex(0xffffff);
      lights.hemiLight.groundColor.setHex(0x6d7d8c);
      lights.hemiLight.intensity = 1.15;
      lights.keyLight.color.setHex(0xfffbe8);
      lights.keyLight.intensity = 2.2;
      lights.keyLight.position.set(6, 10, 6);
      lights.rimLight.color.setHex(0xa8d4ff);
      lights.rimLight.intensity = 0.65;
      lights.studioFloor.visible = showStudioFloor;
      lights.studioGrid.visible = showStudioFloor;
      break;
    }
    case 'chroma-green': {
      const green = new THREE.Color(0x00ff00);
      scene.background = green;
      scene.fog = null;
      renderer.setClearColor(green, 1);
      lights.hemiLight.color.setHex(0xffffff);
      lights.hemiLight.groundColor.setHex(0x444444);
      lights.hemiLight.intensity = 1.05;
      lights.keyLight.color.setHex(0xfff8ef);
      lights.keyLight.intensity = 1.9;
      lights.rimLight.intensity = 0.6;
      lights.studioFloor.visible = false;
      lights.studioGrid.visible = false;
      break;
    }
    case 'chroma-blue': {
      const blue = new THREE.Color(0x0000ff);
      scene.background = blue;
      scene.fog = null;
      renderer.setClearColor(blue, 1);
      lights.hemiLight.color.setHex(0xffffff);
      lights.hemiLight.groundColor.setHex(0x444444);
      lights.hemiLight.intensity = 1.05;
      lights.keyLight.color.setHex(0xfff8ef);
      lights.keyLight.intensity = 1.9;
      lights.rimLight.intensity = 0.6;
      lights.studioFloor.visible = false;
      lights.studioGrid.visible = false;
      break;
    }
    case 'transparent': {
      scene.background = null;
      scene.fog = null;
      renderer.setClearColor(0x000000, 0);
      lights.hemiLight.color.setHex(0xffffff);
      lights.hemiLight.groundColor.setHex(0x3a3f4a);
      lights.hemiLight.intensity = 1.05;
      lights.keyLight.color.setHex(0xfff6e5);
      lights.keyLight.intensity = 2.0;
      lights.rimLight.color.setHex(0x8ec5ff);
      lights.rimLight.intensity = 0.8;
      lights.studioFloor.visible = false;
      lights.studioGrid.visible = false;
      break;
    }
  }
}
