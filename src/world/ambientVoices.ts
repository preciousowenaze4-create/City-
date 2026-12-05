import type { WeatherMode } from './buildAtmosphere';
import { describeCameraContext } from './worldLayout';

export interface VoiceCaption {
  speaker: string;
  text: string;
}

const ZONE_TOPICS: Record<string, string[]> = {
  'City 1': [
    'Morning traffic looks clear along the main boulevard today.',
    'You know, building something solid takes patience, step by step.',
    'I am heading down to the central garage right after this coffee.',
    'Nothing beats a quiet walk before the whole city wakes up.',
    'Rent went up again downtown, so everyone is hustling twice as hard.',
  ],
  'City 1 Garage': [
    'Check the suspension bolts and tire pressure before we pull the next car onto the lift.',
    'Honestly, working with your hands all day teaches you real discipline.',
    'Keep those spare tires stacked by the bay door, a crew is bringing a drift build soon.',
    'My brother says good mechanics are harder to find than fast drivers.',
    'Once this engine cools down, we will flush the oil and test the brakes.',
  ],
  'City 2 Garage': [
    'We just finished tuning the exhaust on the last ride, bay two is wide open now.',
    'Make sure the air hose reel locks back properly so nobody trips in the yard.',
    'Life is funny, one day you are broke fixing rusty rims, next year you own the shop.',
  ],
  'City 3 Garage': [
    'Bring the hydraulic jack over here, let us check the alignment.',
    'Everyone near the stadium wants their car shining before tonight.',
  ],
  'State 4 Garage': [
    'State 4 drivers push their tires to the limit on that circuit, we stay busy all week.',
    'Grab the torque wrench off the red chest and double check every lug nut.',
  ],
  'Filling Station': [
    'Pump three is ready, unleaded and super ninety-three are stocked for the whole weekend.',
    'People complain about fuel prices, then still floor it down the expressway.',
    'Long shifts at the station make you appreciate a calm evening breeze.',
    'Tell the delivery truck to pull around the back apron near the drums.',
  ],
  'Football Stadium': [
    'Did you see that goal in the second half yesterday? The whole stand shook.',
    'Fresh paint on the touchlines, the pitch is looking sharp for tonight.',
    'Football brings every neighborhood together no matter how tough the week was.',
  ],
  'PlayStation Hub': [
    'Wait until you try the racing rig inside, the force feedback feels crazy.',
    'We are running a weekend FIFA tournament in booth four if you want in.',
    'After work, an hour with friends on PlayStation clears away all the stress.',
  ],
  'Race Arena': [
    'Listen to those wide lanes, once cars hit the skidpad nobody leaves early.',
    'Respect the apex kerbs and keep your line smooth through the back straight.',
    'This Raid Circuit is huge, plenty of room for tandem drifts.',
  ],
  'Seattle Circuit': [
    'Watch those downtown railway crossings and uphill jumps along the Seattle waterfront.',
    'Every corner of Seattle Circuit has crisp paved asphalt and real street barriers.',
    'Once we roll a car onto that waterfront straightaway, you can really test the suspension.',
  ],
  'Blue Island': [
    'Look at how clear the turquoise water gets right past the bridge.',
    'I moved out to the island so I could hear the ocean breeze every evening.',
    'Life slows down out here under the palms, no rush at all.',
  ],
  'Rainy Village': [
    'When the rainy season starts, the earth smells fresh and the crops grow fast.',
    'Walk carefully near the puddles, the red mud gets slick after a heavy shower.',
    'Out here in the village everyone knows their neighbor and looks out for each other.',
    'Nothing sounds calmer than rain tapping on the tin roof while you rest.',
  ],
  'City 2': [
    'Crossing the bridge to Blue Island at sunset is my favorite view in town.',
    'Big city lights look incredible once the sun drops behind the towers.',
  ],
  'City 3': [
    'Northside is growing fast, new houses and families moving in every month.',
    'Let us walk past the stadium after dinner if the weather holds up.',
  ],
  'State 4': [
    'State 4 has the widest avenues and straightest drag strips in the region.',
    'Take time to enjoy where you are at, even while chasing bigger goals.',
  ],
  'Grand Highway': [
    'That new elevated overpass makes driving from City 1 to City 2 effortless.',
    'Take a deep breath, stay focused, and keep moving forward in life.',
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
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!this.audioCtx) {
        this.audioCtx = new Ctx();
        // Gentle filtered ambient wind/rain/surf bed (no harsh oscillator buzz)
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
      this.lastWeather === 'rainy'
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
