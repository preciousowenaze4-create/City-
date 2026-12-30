/**
 * Pure discovery & state helpers for GLB built-in animated body swap / kit parts.
 * Works generically for any vehicle GLB following the Slot_* / Upgrade_* / Stock_* / Preview_*
 * convention (such as the Dodge Challenger SRT Hellcat `Dodge_Challenger_Hellcat_2015.glb`),
 * while returning null for cars without built-in body swap nodes.
 */

export interface BuiltInBodyKitOption {
  id: string;
  label: string;
  shortLabel: string;
  showNodes: readonly string[];
  hideNodes: readonly string[];
  animationName?: string;
}

export interface BuiltInBodyKitSlot {
  id: string;
  label: string;
  shortLabel: string;
  slotNodeName?: string;
  defaultOptionId: string;
  options: readonly BuiltInBodyKitOption[];
}

export interface BuiltInBodyKitPreset {
  id: string;
  label: string;
  selections: Record<string, string>;
  animationName?: string;
}

export interface BuiltInBodyKitCatalog {
  slots: readonly BuiltInBodyKitSlot[];
  presets: readonly BuiltInBodyKitPreset[];
}

interface KnownSlotSpec {
  slotId: string;
  label: string;
  shortLabel: string;
  slotNodePattern: RegExp;
  stockHidePatterns: readonly RegExp[];
  upgrades: ReadonlyArray<{
    optionId: string;
    label: string;
    shortLabel: string;
    nodePattern: RegExp;
    animationPattern?: RegExp;
  }>;
}

const KNOWN_SLOT_SPECS: readonly KnownSlotSpec[] = [
  {
    slotId: 'hood',
    label: 'Bonnet / Hood',
    shortLabel: 'HOOD',
    slotNodePattern: /^Slot_Hood$/i,
    stockHidePatterns: [/^Stock_hood$/i],
    upgrades: [
      {
        optionId: 'power_bulge',
        label: 'Power Bulge Hood',
        shortLabel: 'BULGE',
        nodePattern: /^Upgrade_Hood_PowerBulge$/i,
        animationPattern: /^Preview_Hood_PowerBulge$/i,
      },
      {
        optionId: 'vented',
        label: 'Vented Hood',
        shortLabel: 'VENTED',
        nodePattern: /^Upgrade_Hood_Vented$/i,
      },
      {
        optionId: 'demon_air_grabber',
        label: 'Demon Air Grabber',
        shortLabel: 'AIR GRAB',
        nodePattern: /^Upgrade_Hood_DemonAirGrabber$/i,
      },
    ],
  },
  {
    slotId: 'front_bumper',
    label: 'Front Bumper',
    shortLabel: 'F.BUMPER',
    slotNodePattern: /^Slot_Front(End|Bumper)$/i,
    stockHidePatterns: [/^Stock_fbump$/i],
    upgrades: [
      {
        optionId: 'street',
        label: 'Street Front End',
        shortLabel: 'STREET F',
        nodePattern: /^Upgrade_FrontEnd_Street$/i,
      },
      {
        optionId: 'aggressive',
        label: 'Aggressive Front End',
        shortLabel: 'SRT AGGR',
        nodePattern: /^Upgrade_Front(End|Bumper)_Aggressive$/i,
        animationPattern: /^Preview_FrontBumper$/i,
      },
      {
        optionId: 'track',
        label: 'Track Front End',
        shortLabel: 'TRACK F',
        nodePattern: /^Upgrade_FrontEnd_Track$/i,
      },
      {
        optionId: 'demon',
        label: 'Demon Front End',
        shortLabel: 'DEMON F',
        nodePattern: /^Upgrade_FrontEnd_Demon$/i,
      },
    ],
  },
  {
    slotId: 'rear_bumper',
    label: 'Rear Bumper',
    shortLabel: 'R.BUMPER',
    slotNodePattern: /^Slot_Rear(End|Bumper)$/i,
    stockHidePatterns: [/^Stock_rbump$/i],
    upgrades: [
      {
        optionId: 'street',
        label: 'Street Rear End',
        shortLabel: 'STREET R',
        nodePattern: /^Upgrade_RearEnd_Street$/i,
      },
      {
        optionId: 'aggressive',
        label: 'Aggressive Diffuser',
        shortLabel: 'DIFFUSER',
        nodePattern: /^Upgrade_Rear(End|Bumper)_Aggressive$/i,
        animationPattern: /^Preview_RearBumper$/i,
      },
      {
        optionId: 'track',
        label: 'Track Rear End',
        shortLabel: 'TRACK R',
        nodePattern: /^Upgrade_RearEnd_Track$/i,
      },
      {
        optionId: 'demon',
        label: 'Demon Rear End',
        shortLabel: 'DEMON R',
        nodePattern: /^Upgrade_RearEnd_Demon$/i,
      },
    ],
  },
  {
    slotId: 'spoiler',
    label: 'Rear Spoiler',
    shortLabel: 'SPOILER',
    slotNodePattern: /^Slot_Spoiler$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'carbon_lip',
        label: 'Carbon Lip Spoiler',
        shortLabel: 'LIP',
        nodePattern: /^Upgrade_Spoiler_CarbonLip$/i,
      },
      {
        optionId: 'ducktail',
        label: 'Ducktail Lip',
        shortLabel: 'DUCKTAIL',
        nodePattern: /^Upgrade_Spoiler_Ducktail$/i,
        animationPattern: /^Preview_Spoiler_Ducktail$/i,
      },
      {
        optionId: 'dual_element',
        label: 'Dual Element Wing',
        shortLabel: 'DUAL WING',
        nodePattern: /^Upgrade_Spoiler_DualElement$/i,
      },
      {
        optionId: 'gt_wing',
        label: 'GT Wing',
        shortLabel: 'GT WING',
        nodePattern: /^Upgrade_Spoiler_GTWing$/i,
        animationPattern: /^Preview_Spoiler_GTWing$/i,
      },
      {
        optionId: 'gt3_big_wing',
        label: 'GT3 Big Wing',
        shortLabel: 'GT3 WING',
        nodePattern: /^Upgrade_Spoiler_GT3_BigWing$/i,
      },
    ],
  },
  {
    slotId: 'exhaust',
    label: 'Exhaust Tips',
    shortLabel: 'EXHAUST',
    slotNodePattern: /^Slot_Exhaust$/i,
    stockHidePatterns: [/^Stock_exhaust$/i],
    upgrades: [
      {
        optionId: 'big_bore',
        label: 'Big Bore Exhaust',
        shortLabel: 'BIG BORE',
        nodePattern: /^Upgrade_Exhaust_BigBore$/i,
      },
      {
        optionId: 'dual_oval',
        label: 'Dual Oval Exhaust',
        shortLabel: 'DUAL OVAL',
        nodePattern: /^Upgrade_Exhaust_DualOval$/i,
      },
      {
        optionId: 'quad_round',
        label: 'Quad Round Exhaust',
        shortLabel: 'QUAD TIP',
        nodePattern: /^Upgrade_Exhaust_QuadRound$/i,
      },
      {
        optionId: 'demon_six_tip',
        label: 'Demon 6-Tip Exhaust',
        shortLabel: 'DEMON 6X',
        nodePattern: /^Upgrade_Exhaust_Demon_SixTip$/i,
      },
    ],
  },
  {
    slotId: 'fenders',
    label: 'Wide Fenders',
    shortLabel: 'FENDERS',
    slotNodePattern: /^Slot_FenderFlares$/i,
    stockHidePatterns: [/^Stock_fF_R$/i, /^Stock_fF_L$/i, /^Stock_fR_R$/i, /^Stock_fR_L$/i],
    upgrades: [
      {
        optionId: 'widebody',
        label: 'Widebody Flares',
        shortLabel: 'WIDEBODY',
        nodePattern: /^Upgrade_WideFenders$/i,
        animationPattern: /^Preview_WideFenders$/i,
      },
    ],
  },
  {
    slotId: 'fender_vents',
    label: 'Fender Vents',
    shortLabel: 'VENTS',
    slotNodePattern: /^Slot_FenderVents$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'vents',
        label: 'Aero Fender Vents',
        shortLabel: 'VENTS',
        nodePattern: /^Upgrade_FenderVents$/i,
      },
    ],
  },
  {
    slotId: 'side_skirts',
    label: 'Side Skirts',
    shortLabel: 'SKIRTS',
    slotNodePattern: /^Slot_SideSkirts$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'wide',
        label: 'Wide Aero Skirts',
        shortLabel: 'SKIRTS',
        nodePattern: /^Upgrade_SideSkirts_Wide$/i,
        animationPattern: /^Preview_SideSkirts$/i,
      },
    ],
  },
  {
    slotId: 'face',
    label: 'Headlight Brows',
    shortLabel: 'BROWS',
    slotNodePattern: /^Slot_Face$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'brows',
        label: 'Angry Headlight Brows',
        shortLabel: 'BROWS',
        nodePattern: /^Upgrade_Headlight_Brows$/i,
        animationPattern: /^Preview_Headlight_Brows$/i,
      },
    ],
  },
  {
    slotId: 'roof',
    label: 'Roof Gear',
    shortLabel: 'ROOF',
    slotNodePattern: /^Slot_Roof$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'light_bar',
        label: 'LED Roof Light Bar',
        shortLabel: 'LIGHTBAR',
        nodePattern: /^Upgrade_Roof_LightBar$/i,
        animationPattern: /^Preview_Roof_LightBar$/i,
      },
      {
        optionId: 'race_scoop',
        label: 'Roof Race Scoop',
        shortLabel: 'SCOOP',
        nodePattern: /^Upgrade_Roof_RaceScoop$/i,
      },
      {
        optionId: 'rack',
        label: 'Roof Rack',
        shortLabel: 'RACK',
        nodePattern: /^Upgrade_Roof_Rack$/i,
      },
      {
        optionId: 'cargo_paint',
        label: 'Cargo Box (Paint)',
        shortLabel: 'BOX PAINT',
        nodePattern: /^Upgrade_Roof_CargoBox_Paint$/i,
      },
      {
        optionId: 'cargo_red',
        label: 'Cargo Box (Red)',
        shortLabel: 'BOX RED',
        nodePattern: /^Upgrade_Roof_CargoBox_Red$/i,
      },
      {
        optionId: 'cargo_blue',
        label: 'Cargo Box (Blue)',
        shortLabel: 'BOX BLUE',
        nodePattern: /^Upgrade_Roof_CargoBox_Blue$/i,
      },
      {
        optionId: 'cargo_orange',
        label: 'Cargo Box (Orange)',
        shortLabel: 'BOX ORG',
        nodePattern: /^Upgrade_Roof_CargoBox_Orange$/i,
      },
    ],
  },
];

function prettifyNodeLabel(raw: string): string {
  return raw
    .replace(/^Upgrade_/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

/**
 * Discovers built-in body swap slots from a GLB's node & animation names.
 * Returns null when the vehicle does not contain any built-in Upgrade_* body swap nodes.
 */
export function discoverBuiltInBodyKitsFromNodeNames(
  nodeNames: readonly string[],
  animationNames: readonly string[] = [],
): BuiltInBodyKitCatalog | null {
  const uniqueNodes = Array.from(new Set(nodeNames.filter(Boolean)));
  const uniqueAnims = Array.from(new Set(animationNames.filter(Boolean)));

  const matchedUpgradeNodes = new Set<string>();
  const slots: BuiltInBodyKitSlot[] = [];

  for (const spec of KNOWN_SLOT_SPECS) {
    const slotNode = uniqueNodes.find((n) => spec.slotNodePattern.test(n));
    const stockNodes = uniqueNodes.filter((n) => spec.stockHidePatterns.some((p) => p.test(n)));
    const foundUpgrades: BuiltInBodyKitOption[] = [];
    const allUpgradeNodeNames: string[] = [];

    for (const up of spec.upgrades) {
      const nodeName = uniqueNodes.find((n) => up.nodePattern.test(n));
      if (!nodeName) continue;
      matchedUpgradeNodes.add(nodeName);
      allUpgradeNodeNames.push(nodeName);
      const animName = up.animationPattern
        ? uniqueAnims.find((a) => up.animationPattern!.test(a))
        : undefined;
      foundUpgrades.push({
        id: up.optionId,
        label: up.label,
        shortLabel: up.shortLabel,
        showNodes: [nodeName],
        hideNodes: stockNodes,
        ...(animName ? { animationName: animName } : {}),
      });
    }

    if (foundUpgrades.length === 0) continue;

    // Ensure mutually-exclusive upgrade options in the same slot hide sibling upgrades
    const finalizedUpgrades: BuiltInBodyKitOption[] = foundUpgrades.map((opt) => ({
      ...opt,
      hideNodes: Array.from(
        new Set([
          ...opt.hideNodes,
          ...allUpgradeNodeNames.filter((n) => !opt.showNodes.includes(n)),
        ]),
      ),
    }));

    const stockOption: BuiltInBodyKitOption = {
      id: 'stock',
      label: `Stock ${spec.label}`,
      shortLabel: 'STOCK',
      showNodes: stockNodes,
      hideNodes: allUpgradeNodeNames,
    };

    slots.push({
      id: spec.slotId,
      label: spec.label,
      shortLabel: spec.shortLabel,
      ...(slotNode ? { slotNodeName: slotNode } : {}),
      defaultOptionId: 'stock',
      options: [stockOption, ...finalizedUpgrades],
    });
  }

  // Fallback generic discovery for future uploaded GLBs using custom Upgrade_* node names
  for (const nodeName of uniqueNodes) {
    if (
      !/^Upgrade_/i.test(nodeName) ||
      matchedUpgradeNodes.has(nodeName) ||
      /^Upgrade_Exhaust_TinyTwin$/i.test(nodeName)
    ) {
      continue;
    }
    const pretty = prettifyNodeLabel(nodeName);
    const id = nodeName.replace(/^Upgrade_/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const animName = uniqueAnims.find((a) => a.toLowerCase().includes(id));
    slots.push({
      id,
      label: pretty,
      shortLabel: pretty.slice(0, 10).toUpperCase(),
      defaultOptionId: 'stock',
      options: [
        {
          id: 'stock',
          label: 'Stock',
          shortLabel: 'STOCK',
          showNodes: [],
          hideNodes: [nodeName],
        },
        {
          id: 'equipped',
          label: pretty,
          shortLabel: 'SWAP',
          showNodes: [nodeName],
          hideNodes: [],
          ...(animName ? { animationName: animName } : {}),
        },
      ],
    });
  }

  if (slots.length === 0) return null;

  const stockSelections: Record<string, string> = {};
  const fullKitSelections: Record<string, string> = {};
  for (const slot of slots) {
    stockSelections[slot.id] = 'stock';
    // Prefer a clean aggressive performance look (skip roof cargo boxes/rack in Full Kit preset)
    const nonStock = slot.options.filter(
      (o) => o.id !== 'stock' && !(slot.id === 'roof' && o.id.startsWith('cargo_')),
    );
    fullKitSelections[slot.id] =
      slot.id === 'roof' ? 'stock' : (nonStock[nonStock.length - 1]?.id ?? 'stock');
  }

  const stockAnim = uniqueAnims.find((a) => /^Preview_Stock$/i.test(a));
  const fullAnim = uniqueAnims.find((a) => /^Preview_FullKit$/i.test(a));

  const presets: BuiltInBodyKitPreset[] = [
    {
      id: 'stock',
      label: 'STOCK',
      selections: stockSelections,
      ...(stockAnim ? { animationName: stockAnim } : {}),
    },
    {
      id: 'full_kit',
      label: 'FULL KIT',
      selections: fullKitSelections,
      ...(fullAnim ? { animationName: fullAnim } : {}),
    },
  ];

  return { slots, presets };
}

/**
 * Computes exact show/hide node maps for a given selection dictionary.
 */
export function resolveBodyKitNodeStates(
  catalog: BuiltInBodyKitCatalog,
  selections?: Record<string, string> | null,
): { show: Set<string>; hide: Set<string> } {
  const show = new Set<string>();
  const hide = new Set<string>();

  for (const slot of catalog.slots) {
    const selectedId = selections?.[slot.id] || slot.defaultOptionId;
    const option =
      slot.options.find((o) => o.id === selectedId) ??
      slot.options.find((o) => o.id === slot.defaultOptionId) ??
      slot.options[0];
    if (!option) continue;

    for (const n of option.hideNodes) hide.add(n);
    for (const n of option.showNodes) {
      hide.delete(n);
      show.add(n);
    }
  }

  return { show, hide };
}

/**
 * Checks whether the active selections exactly match a preset (used for highlighting STOCK / FULL KIT).
 */
export function matchesBodyKitPreset(
  catalog: BuiltInBodyKitCatalog,
  preset: BuiltInBodyKitPreset,
  selections?: Record<string, string> | null,
): boolean {
  for (const slot of catalog.slots) {
    const actual = selections?.[slot.id] || slot.defaultOptionId;
    const expected = preset.selections[slot.id] || slot.defaultOptionId;
    if (actual !== expected) return false;
  }
  return true;
}

/**
 * Static catalog matching ALL 10 real built-in body swap slots & 31 upgrade parts inside
 * `/models/vehicles/dodge_challenger_hellcat_2015.glb` (`Dodge_Challenger_Hellcat_2015.glb`).
 */
export const DODGE_HELLCAT_BODY_KIT_CATALOG: BuiltInBodyKitCatalog =
  discoverBuiltInBodyKitsFromNodeNames(
    [
      'Slot_FrontEnd',
      'Slot_RearEnd',
      'Slot_Exhaust',
      'Slot_Hood',
      'Slot_Spoiler',
      'Slot_FenderFlares',
      'Slot_FenderVents',
      'Slot_SideSkirts',
      'Slot_Face',
      'Slot_Roof',
      'Stock_fbump',
      'Stock_rbump',
      'Stock_exhaust',
      'Stock_fF_R',
      'Stock_fF_L',
      'Stock_fR_R',
      'Stock_fR_L',
      'Stock_hood',
      'Upgrade_FrontEnd_Street',
      'Upgrade_FrontEnd_Aggressive',
      'Upgrade_FrontEnd_Track',
      'Upgrade_FrontEnd_Demon',
      'Upgrade_RearEnd_Street',
      'Upgrade_RearEnd_Aggressive',
      'Upgrade_RearEnd_Track',
      'Upgrade_RearEnd_Demon',
      'Upgrade_Exhaust_BigBore',
      'Upgrade_Exhaust_DualOval',
      'Upgrade_Exhaust_QuadRound',
      'Upgrade_Exhaust_Demon_SixTip',
      'Upgrade_Hood_PowerBulge',
      'Upgrade_Hood_Vented',
      'Upgrade_Hood_DemonAirGrabber',
      'Upgrade_Spoiler_CarbonLip',
      'Upgrade_Spoiler_Ducktail',
      'Upgrade_Spoiler_DualElement',
      'Upgrade_Spoiler_GTWing',
      'Upgrade_Spoiler_GT3_BigWing',
      'Upgrade_WideFenders',
      'Upgrade_FenderVents',
      'Upgrade_SideSkirts_Wide',
      'Upgrade_Headlight_Brows',
      'Upgrade_Roof_LightBar',
      'Upgrade_Roof_RaceScoop',
      'Upgrade_Roof_Rack',
      'Upgrade_Roof_CargoBox_Paint',
      'Upgrade_Roof_CargoBox_Red',
      'Upgrade_Roof_CargoBox_Blue',
      'Upgrade_Roof_CargoBox_Orange',
    ],
    [],
  )!;
