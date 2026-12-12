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
  private onCaption: (caption: VoiceCaption | null) => void;

  constructor(onCaption: (caption: VoiceCaption | null) => void) {
    this.onCaption = onCaption;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public isEnabled(): boolean {
    return false;
  }

  public setEnabled(_next: boolean): void {
    this.enabled = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.onCaption(null);
  }

  public updateEnvironment(_camX: number, _camZ: number, _weather: WeatherMode): void {
    // Completely silent
  }

  public dispose(): void {
    this.setEnabled(false);
  }
}
