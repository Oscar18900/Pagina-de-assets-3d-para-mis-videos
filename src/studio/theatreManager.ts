import { getProject, types, type IProject, type ISheet, type ISheetObject } from '@theatre/core';
import studio from '@theatre/studio';
import { fetchTheatreState, saveTheatreState } from './apiClient';

export interface TheatreControlValues {
  normalizedTime: number;
  speed: number;
  intensity: number;
  fov: number;
}

type ValuesCallback = (values: TheatreControlValues) => void;

class TheatreManager {
  private initialized = false;
  private uiVisible = false;
  private activeAssetId: string | null = null;
  private project: IProject | null = null;
  private sheet: ISheet | null = null;
  private controlObj: ISheetObject<{
    normalizedTime: typeof types.number extends (...args: infer _A) => infer R ? R : never;
    speed: typeof types.number extends (...args: infer _A) => infer R ? R : never;
    intensity: typeof types.number extends (...args: infer _A) => infer R ? R : never;
    fov: typeof types.number extends (...args: infer _A) => infer R ? R : never;
  }> | null = null;
  private unsubscribe: (() => void) | null = null;

  public ensureInitialized(): void {
    if (this.initialized) return;
    try {
      studio.initialize();
      studio.ui.hide();
      this.initialized = true;
      this.uiVisible = false;
    } catch (err) {
      console.warn('Theatre.js studio.initialize aviso:', err);
    }
  }

  public isUiVisible(): boolean {
    return this.uiVisible;
  }

  public setUiVisible(visible: boolean): void {
    this.ensureInitialized();
    this.uiVisible = visible;
    if (visible) {
      studio.ui.restore();
    } else {
      studio.ui.hide();
    }
  }

  public toggleUi(): boolean {
    this.setUiVisible(!this.uiVisible);
    return this.uiVisible;
  }

  public async attachToAsset(
    assetId: string,
    defaults: TheatreControlValues,
    onChange: ValuesCallback
  ): Promise<void> {
    this.ensureInitialized();
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }

    this.activeAssetId = assetId;
    const savedState = await fetchTheatreState(assetId).catch(() => null);
    const projectName = `Estudio_${assetId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    this.project = savedState
      ? getProject(projectName, { state: savedState })
      : getProject(projectName);

    this.sheet = this.project.sheet('Timeline');
    // reconfigure: al reabrir el mismo asset los valores por defecto (p. ej. el FOV) pueden cambiar.
    this.controlObj = this.sheet.object(
      'EstudioControles',
      {
        normalizedTime: types.number(defaults.normalizedTime, { range: [0, 1], nudgeMultiplier: 0.01 }),
        speed: types.number(defaults.speed, { range: [0.1, 3], nudgeMultiplier: 0.1 }),
        intensity: types.number(defaults.intensity, { range: [0, 2], nudgeMultiplier: 0.05 }),
        fov: types.number(defaults.fov, { range: [18, 85], nudgeMultiplier: 1 }),
      },
      { reconfigure: true }
    );

    this.unsubscribe = this.controlObj.onValuesChange((vals) => {
      onChange({
        normalizedTime: vals.normalizedTime,
        speed: vals.speed,
        intensity: vals.intensity,
        fov: vals.fov,
      });
    });
  }

  public setSequenceTime(seconds: number): void {
    if (this.sheet) {
      this.sheet.sequence.position = seconds;
    }
  }

  public async saveCurrentState(): Promise<boolean> {
    if (!this.activeAssetId || !this.project) return false;
    this.ensureInitialized();
    const projectName = `Estudio_${this.activeAssetId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const state = studio.createContentOfSaveFile(projectName);
    await saveTheatreState(this.activeAssetId, state);
    return true;
  }

  public detach(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.setUiVisible(false);
  }
}

export const theatreManager = new TheatreManager();
