import type { WeatherMode } from './buildAtmosphere';

export interface VoiceCaption {
  speaker: string;
  text: string;
}

/**
 * Ambient speech/voices disabled: only genuine vehicle sound is emitted.
 */
export class AmbientVoicesEngine {
  constructor(_onCaption: (caption: VoiceCaption | null) => void) {}

  public isEnabled(): boolean {
    return false;
  }

  public setEnabled(_next: boolean): void {}

  public updateEnvironment(_camX: number, _camZ: number, _weather: WeatherMode): void {}

  public dispose(): void {}
}
