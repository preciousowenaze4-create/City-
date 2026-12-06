import type { WeatherMode } from './buildAtmosphere';
import { describeCameraContext } from './worldLayout';

export interface VoiceCaption {
  speaker: string;
  text: string;
}

const ZONE_TOPICS: Record<string, string[]> = {
  'City 1': [
    'Welcome back to City 1. The main avenues and glass towers are packed today.',
    'Check out the new London skyscraper standing tall on the City 1 block.',
    'Head northwest if you want to enter straight onto classic 1992 Spa.',
  ],
  'City 2': [
    'City 2 Eastside is buzzing around the plaza and skyscrapers.',
    'Seattle Circuit sits cleanly in the southeast pocket right off City 2.',
    'Take the east bridge whenever you feel like cruising out to Blue Island.',
  ],
  'City 3': [
    'City 3 north side is lively with commuters and stadium visitors.',
    'From here you can head straight north into Nürburgring GP or the Expansion Zone.',
  ],
  'State 4': [
    'State 4 boulevards stay wide and clean all the way down to the Race Arena.',
    'Both Spa 2022 and Shanghai connect directly off the State 4 crossways.',
  ],
  'City 1 Garage': [
    'Check the suspension bolts and tire pressure before we pull the next ride onto the lift.',
    'Keep those spare tires stacked by the bay door, a crew is bringing a custom build soon.',
  ],
  'City 2 Garage': [
    'We just finished tuning the exhaust on the last ride, bay two is wide open now.',
    'Make sure the air hose reel locks back properly so nobody trips in the yard.',
  ],
  'City 3 Garage': [
    'Fresh brake pads just arrived from downtown, ready for anyone touring the north circuits.',
  ],
  'State 4 Garage': [
    'South bay alignment rack is calibrated and ready for your custom rides.',
  ],
  'Filling Station': [
    'Pump three is ready, unleaded and super ninety-three are stocked for the whole weekend.',
    'People complain about fuel prices, then still floor it down the expressway.',
    'Long shifts at the station make you appreciate a calm evening breeze.',
  ],
  'Football Stadium': [
    'What a match! Fans have been cheering non-stop since kickoff.',
    'The floodlights over the pitch shine miles across the whole north district.',
  ],
  'PlayStation Hub': [
    'Everyone is huddled around the big screens for tonight’s tournament.',
    'Nothing beats chilling at the lounge after exploring every city block.',
  ],
  'Race Arena': [
    'The asphalt oval and pit lane are clean and ready for high-speed runs.',
    'Nothing beats the roar of engines echoing across State 4.',
  ],
  'Seattle Circuit': [
    'Seattle Circuit winds neatly through the City 2 district with full road collision.',
    'Notice how cleanly the circuit curbs tie into the eastside avenues.',
  ],
  'Spa-Francorchamps (1992)': [
    'Classic 1992 Spa connects directly into the northwest pocket of City 1.',
    'Keep a smooth line through the bus stop chicane and long fast bends.',
  ],
  'Suzuka Circuit (2001)': [
    'S-curves at Suzuka flow like nowhere else when you carry momentum smoothly.',
    'Tire barriers and roadside greenery patch every entry gate cleanly.',
  ],
  'Nürburgring GP (2016)': [
    'Turn one at Nürburgring GP has plenty of width for late braking and clean exits.',
    'Every curb and barrier links smoothly into the north expressway.',
  ],
  'Shanghai Circuit (2018)': [
    'That tightening spiral right out of Shanghai turn one tests front-end balance like nothing else.',
    'The east connector feeds cleanly into the main highway corridor.',
  ],
  'Spa-Francorchamps (2022)': [
    'Look at the elevation sweeping up through Eau Rouge and Raidillon.',
    'Smooth asphalt tie-roads join the 2022 Spa complex straight back to City 1 and State 4.',
  ],
  'Expansion Zone': [
    'Over one kilometer of clean flat tarmac completely open and ready for your next uploads.',
    'Drop new circuits, houses, or custom models right here anytime.',
  ],
  'Blue Island': [
    'Look at how clear the turquoise water gets right past the bridge.',
    'I moved out to the island so I could hear the ocean breeze every evening.',
    'Life slows down out here under the palms, no rush at all.',
  ],
  'Rainy Village': [
    'Typical rainy evening in the village, smells like wet earth and pine.',
    'Keep your umbrella close if you are walking past the wooden fences.',
  ],
  'Grand Highway': [
    'That elevated overpass makes crossing between all four cities and circuits effortless.',
    'Every tie-road connects smoothly into the main highway corridor.',
  ],
};

const GENERAL_LIFE_LINES: string[] = [
  'Sometimes you just have to slow down and notice how far you have come.',
  'Good health, loyal friends, and peaceful sleep are worth more than gold.',
  'Everybody is fighting their own quiet battle, so a little kindness goes a long way.',
  'Work hard in silence and let what you build speak for itself.',
  'Crazy how a single conversation with a stranger can brighten your whole day.',
];

export class AmbientVoicesEngine {
  private enabled = false;
  private audioCtx: AudioContext | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private timerId = 0;
  private lastZone = 'City 1';
  private lastWeather: WeatherMode = 'clear';
  private usedLines = new Set<string>();
  private speakerCount = 0;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private onCaption: (caption: VoiceCaption | null) => void;

  constructor(onCaption: (caption: VoiceCaption | null) => void) {
    this.onCaption = onCaption;
    this.refreshVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', this.refreshVoices);
    }
  }

  private refreshVoices = (): void => {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis
      .getVoices()
      .filter((v) => v.lang.startsWith('en'));
    this.cachedVoices = voices.sort((a, b) => {
      const score = (v: SpeechSynthesisVoice) =>
        /Natural|Samantha|Daniel|Google|Aaron|Karen|Rishi|Moira/i.test(v.name) ? 1 : 0;
      return score(b) - score(a);
    });
  };

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.initAudioBed();
      this.scheduleNextSpeech(400);
    } else {
      window.clearTimeout(this.timerId);
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (this.noiseGain && this.audioCtx) {
        this.noiseGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.15);
      }
      this.onCaption(null);
    }
  }

  public updateEnvironment(camX: number, camZ: number, weather: WeatherMode): void {
    const nextZone = describeCameraContext(camX, camZ);
    if (nextZone === this.lastZone && weather === this.lastWeather) {
      return;
    }
    this.lastZone = nextZone;
    this.lastWeather = weather;

    if (!this.enabled || !this.audioCtx || !this.noiseGain || !this.noiseFilter) {
      return;
    }

    const inRain = weather === 'rainy' || this.lastZone === 'Rainy Village';
    const nearOcean = this.lastZone === 'Blue Island';
    const targetGain = inRain ? 0.045 : nearOcean ? 0.028 : 0.012;
    const targetFreq = inRain ? 2100 : nearOcean ? 520 : 750;

    const t = this.audioCtx.currentTime;
    this.noiseGain.gain.setTargetAtTime(targetGain, t, 0.4);
    this.noiseFilter.frequency.setTargetAtTime(targetFreq, t, 0.4);
  }

  private initAudioBed(): void {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!this.audioCtx) {
        this.audioCtx = new Ctx();
        const bufferSize = this.audioCtx.sampleRate * 2;
        const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          data[i] = (b0 + b1) * 0.5;
        }
        const src = this.audioCtx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        this.noiseFilter = this.audioCtx.createBiquadFilter();
        this.noiseFilter.type = 'lowpass';
        this.noiseFilter.frequency.value = 750;

        this.noiseGain = this.audioCtx.createGain();
        this.noiseGain.gain.value = 0.012;

        src.connect(this.noiseFilter);
        this.noiseFilter.connect(this.noiseGain);
        this.noiseGain.connect(this.audioCtx.destination);
        src.start();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
    } catch {
      // Ignore audio context errors if blocked
    }
  }

  private pickLine(): string {
    const zonePool = ZONE_TOPICS[this.lastZone] ?? [];
    const weatherExtra =
      this.lastWeather === 'rainy' || this.lastZone === 'Rainy Village'
        ? [
            'Good thing the drainage holds up when the rain pours like this.',
            'Watch your step on the wet pavement, steady drives win every time.',
          ]
        : [];
    const combined = [...zonePool, ...weatherExtra, ...GENERAL_LIFE_LINES];
    const fresh = combined.filter((line) => !this.usedLines.has(line));
    const pool = fresh.length > 0 ? fresh : combined;
    if (fresh.length === 0) this.usedLines.clear();

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.usedLines.add(chosen);
    return chosen;
  }

  private scheduleNextSpeech(delayMs: number): void {
    window.clearTimeout(this.timerId);
    if (!this.enabled) return;

    this.timerId = window.setTimeout(() => {
      if (!this.enabled) return;
      this.speakLine();
    }, delayMs);
  }

  private speakLine(): void {
    const text = this.pickLine();
    this.speakerCount += 1;
    const isFemale = this.speakerCount % 2 === 0;
    const speakerLabel = `${this.lastZone} · Citizen #${((this.speakerCount * 17) % 89) + 10}`;
    this.onCaption({ speaker: speakerLabel, text });

    if (!('speechSynthesis' in window)) {
      this.scheduleNextSpeech(6500);
      return;
    }

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking) {
        this.scheduleNextSpeech(3500);
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      if (this.cachedVoices.length === 0) {
        this.refreshVoices();
      }
      if (this.cachedVoices.length > 0) {
        utter.voice =
          this.cachedVoices[
            this.speakerCount % Math.min(this.cachedVoices.length, 6)
          ];
      }
      utter.rate = 0.96 + (this.speakerCount % 3) * 0.04;
      utter.pitch = isFemale ? 1.08 : 0.9;
      utter.volume = 0.85;

      utter.onend = () => {
        if (this.enabled) {
          window.setTimeout(() => this.onCaption(null), 1600);
          this.scheduleNextSpeech(2400 + Math.random() * 2200);
        }
      };
      utter.onerror = () => {
        if (this.enabled) {
          this.scheduleNextSpeech(5500);
        }
      };

      synth.speak(utter);
    } catch {
      this.scheduleNextSpeech(6000);
    }
  }

  public dispose(): void {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.removeEventListener('voiceschanged', this.refreshVoices);
    }
    this.setEnabled(false);
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
