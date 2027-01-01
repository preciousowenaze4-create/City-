/**
 * Pure discovery & state helpers for GLB built-in animated body swap / kit parts.
 * Works generically for any vehicle GLB following either:
 *   1. Slot_* / Upgrade_* / Stock_* / Preview_* (e.g. Dodge_Challenger_Hellcat_2015.glb)
 *   2. SWAP_<SLOT>_<IDX>_<Label> + WIDEBODY_PARTS (e.g. BMW_M2_Competition_2018.glb)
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

  // Generic discovery for SWAP_<GROUP>_<INDEX>_<Label> + WIDEBODY_PARTS GLBs
  // (e.g. BMW_M2_Competition_2018.glb and future uploaded cars using SWAP_* naming)
  const hasWidebodyParts = uniqueNodes.some((n) => /^WIDEBODY_PARTS$/i.test(n));
  if (hasWidebodyParts && !slots.some((s) => s.id === 'widebody' || s.id === 'fenders')) {
    const wbNode = uniqueNodes.find((n) => /^WIDEBODY_PARTS$/i.test(n))!;
    const stockAnim = uniqueAnims.find((a) => /^Preview_Body_Stock$/i.test(a));
    const wideAnim = uniqueAnims.find((a) => /^Preview_Body_Widebody$/i.test(a));
    slots.push({
      id: 'widebody',
      label: 'Widebody Kit',
      shortLabel: 'WIDEBODY',
      defaultOptionId: 'stock',
      options: [
        {
          id: 'stock',
          label: 'Stock Body',
          shortLabel: 'STOCK',
          showNodes: [],
          hideNodes: [wbNode],
          ...(stockAnim ? { animationName: stockAnim } : {}),
        },
        {
          id: 'widebody',
          label: 'Widebody Kit',
          shortLabel: 'WIDEBODY',
          showNodes: [wbNode],
          hideNodes: [],
          ...(wideAnim ? { animationName: wideAnim } : {}),
        },
      ],
    });
  }

  const SWAP_GROUP_META: Record<
    string,
    {
      slotId: string;
      label: string;
      shortLabel: string;
      previewPrefix: string;
      altPreviewPrefixes?: readonly string[];
      order: number;
    }
  > = {
    FRONT: {
      slotId: 'front_bumper',
      label: 'Front Bumper',
      shortLabel: 'F.BUMPER',
      previewPrefix: 'Preview_Front_',
      altPreviewPrefixes: ['Preview_FrontEnd_'],
      order: 1,
    },
    REAR: {
      slotId: 'rear_bumper',
      label: 'Rear Bumper',
      shortLabel: 'R.BUMPER',
      previewPrefix: 'Preview_Rear_',
      altPreviewPrefixes: ['Preview_RearEnd_'],
      order: 2,
    },
    SKIRTS: { slotId: 'side_skirts', label: 'Side Skirts', shortLabel: 'SKIRTS', previewPrefix: 'Preview_Skirts_', order: 3 },
    SIDE: { slotId: 'side_skirts', label: 'Side Skirts', shortLabel: 'SKIRTS', previewPrefix: 'Preview_Skirts_', order: 3 },
    WING: { slotId: 'spoiler', label: 'Rear Spoiler', shortLabel: 'SPOILER', previewPrefix: 'Preview_Spoiler_', order: 4 },
    SPOILER: { slotId: 'spoiler', label: 'Rear Spoiler', shortLabel: 'SPOILER', previewPrefix: 'Preview_Spoiler_', order: 4 },
    COVERS: { slotId: 'light_covers', label: 'Light Covers', shortLabel: 'COVERS', previewPrefix: 'Preview_Covers_', order: 5 },
    HOOD: { slotId: 'hood', label: 'Bonnet / Hood', shortLabel: 'HOOD', previewPrefix: 'Preview_Hood_', order: 6 },
    CORNERS: { slotId: 'fenders', label: 'Fenders / Arch', shortLabel: 'FENDERS', previewPrefix: 'Preview_Corners_', order: 7 },
    EXHAUST: { slotId: 'exhaust', label: 'Exhaust Tips', shortLabel: 'EXHAUST', previewPrefix: 'Preview_Exhaust_', order: 8 },
    ROOF: { slotId: 'roof', label: 'Roof Gear', shortLabel: 'ROOF', previewPrefix: 'Preview_Roof_', order: 9 },
  };

  interface ParsedSwapNode {
    nodeName: string;
    groupKey: string;
    index: number;
    rawLabel: string;
  }
  const swapByGroup = new Map<string, ParsedSwapNode[]>();
  for (const nodeName of uniqueNodes) {
    const m = /^SWAP_([A-Z0-9]+)_(\d+)_(.+)$/i.exec(nodeName);
    if (!m) continue;
    const groupKey = m[1].toUpperCase();
    const index = Number.parseInt(m[2], 10);
    const rawLabel = m[3];
    const arr = swapByGroup.get(groupKey) ?? [];
    arr.push({ nodeName, groupKey, index, rawLabel });
    swapByGroup.set(groupKey, arr);
  }

  const formatSwapLabel = (raw: string): string =>
    raw
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/\bM\s+Quad\b/i, 'M Quad')
      .replace(/\bGT\s*3\b/i, 'GT3')
      .replace(/\s+/g, ' ')
      .trim();

  const sortedGroups = Array.from(swapByGroup.entries()).sort(([ka], [kb]) => {
    const oa = SWAP_GROUP_META[ka]?.order ?? 99;
    const ob = SWAP_GROUP_META[kb]?.order ?? 99;
    return oa - ob || ka.localeCompare(kb);
  });

  for (const [groupKey, items] of sortedGroups) {
    items.sort((a, b) => a.index - b.index || a.nodeName.localeCompare(b.nodeName));
    const meta = SWAP_GROUP_META[groupKey] ?? {
      slotId: groupKey.toLowerCase(),
      label: formatSwapLabel(groupKey),
      shortLabel: groupKey.slice(0, 10),
      previewPrefix: `Preview_${groupKey}_`,
      order: 99,
    };
    if (slots.some((s) => s.id === meta.slotId)) continue;

    const allNodesInSlot = items.map((it) => it.nodeName);
    const stockItem =
      items.find((it) => it.index === 0 || /^(normal|stock)$/i.test(it.rawLabel)) ?? null;
    const upgradeItems = items.filter((it) => it !== stockItem);
    if (upgradeItems.length === 0) continue;

    const previewPrefixes = [meta.previewPrefix, ...(meta.altPreviewPrefixes ?? [])];
    const findPreviewAnim = (suffix: string) => {
      const target = suffix.toLowerCase();
      return uniqueAnims.find((a) => {
        const lower = a.toLowerCase();
        return previewPrefixes.some((p) => lower === `${p.toLowerCase()}${target}`);
      });
    };

    const stockAnim = stockItem ? findPreviewAnim('Stock') : undefined;
    const stockOption: BuiltInBodyKitOption = {
      id: 'stock',
      label: `Stock ${meta.label}`,
      shortLabel: 'STOCK',
      showNodes: stockItem ? [stockItem.nodeName] : [],
      hideNodes: upgradeItems.map((u) => u.nodeName),
      ...(stockAnim ? { animationName: stockAnim } : {}),
    };

    const upgradeOptions: BuiltInBodyKitOption[] = upgradeItems.map((it) => {
      const label = formatSwapLabel(it.rawLabel);
      const id = it.rawLabel
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const animName = findPreviewAnim(it.rawLabel);
      return {
        id,
        label,
        shortLabel: label.slice(0, 10).toUpperCase(),
        showNodes: [it.nodeName],
        hideNodes: allNodesInSlot.filter((n) => n !== it.nodeName),
        ...(animName ? { animationName: animName } : {}),
      };
    });

    slots.push({
      id: meta.slotId,
      label: meta.label,
      shortLabel: meta.shortLabel,
      defaultOptionId: 'stock',
      options: [stockOption, ...upgradeOptions],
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

/**
 * Static catalog matching ALL 8 built-in body swap slots & 32 upgrade parts inside
 * `/models/vehicles/bmw_m2_competition_2018.glb` (`BMW_M2_Competition_2018 (1).glb`).
 */
export const BMW_M2_COMPETITION_BODY_KIT_CATALOG: BuiltInBodyKitCatalog =
  discoverBuiltInBodyKitsFromNodeNames(
    [
      'WIDEBODY_PARTS',
      'SWAP_FRONT_0_Normal',
      'SWAP_FRONT_1_OriginalKit',
      'SWAP_FRONT_2_Street',
      'SWAP_FRONT_3_Predator',
      'SWAP_FRONT_4_Track',
      'SWAP_FRONT_5_GT',
      'SWAP_FRONT_6_Demon',
      'SWAP_REAR_0_Normal',
      'SWAP_REAR_1_OriginalDiffuser',
      'SWAP_REAR_2_Street',
      'SWAP_REAR_3_Sport',
      'SWAP_REAR_4_Aero',
      'SWAP_REAR_5_Race',
      'SWAP_REAR_6_Demon',
      'SWAP_SKIRTS_0_Normal',
      'SWAP_SKIRTS_1_Aero',
      'SWAP_SKIRTS_2_Race',
      'SWAP_SKIRTS_3_Winglet',
      'SWAP_WING_0_Normal',
      'SWAP_WING_1_OriginalGT',
      'SWAP_WING_2_Ducktail',
      'SWAP_WING_3_BigDucktail',
      'SWAP_WING_4_SwanNeck',
      'SWAP_WING_5_DoubleDeck',
      'SWAP_WING_6_GT3Racing',
      'SWAP_WING_7_CarbonLip',
      'SWAP_HOOD_0_Normal',
      'SWAP_HOOD_1_PowerBulge',
      'SWAP_HOOD_2_TwinHump',
      'SWAP_HOOD_3_CarbonRace',
      'SWAP_EXHAUST_0_Normal',
      'SWAP_EXHAUST_1_MQuad',
      'SWAP_EXHAUST_2_CarbonBig',
      'SWAP_EXHAUST_3_TitanQuad',
      'SWAP_EXHAUST_4_OvalGT',
      'SWAP_EXHAUST_5_SquareRace',
      'SWAP_ROOF_0_Normal',
      'SWAP_ROOF_1_RoofBox',
    ],
    [],
  )!;

/**
 * Static catalog matching ALL 7 built-in body swap slots & 40 parts/options inside
 * `BMW_X6_M_Competition_2020 (1).glb`.
 */
export const BMW_X6_M_COMPETITION_BODY_KIT_CATALOG: BuiltInBodyKitCatalog =
  discoverBuiltInBodyKitsFromNodeNames(
    [
      'SWAP_FRONT_0_Normal',
      'SWAP_FRONT_1_Predator',
      'SWAP_FRONT_2_Shark',
      'SWAP_FRONT_3_TrackAttack',
      'SWAP_FRONT_4_Demon',
      'SWAP_REAR_0_Normal',
      'SWAP_REAR_1_Street',
      'SWAP_REAR_2_Aero',
      'SWAP_REAR_3_Race',
      'SWAP_REAR_4_WideDiffuser',
      'SWAP_REAR_5_Demon',
      'SWAP_WING_0_Normal',
      'SWAP_WING_1_Ducktail',
      'SWAP_WING_2_BigDucktail',
      'SWAP_WING_3_GTWing',
      'SWAP_WING_4_SwanNeck',
      'SWAP_WING_5_DoubleDeck',
      'SWAP_COVERS_0_Normal',
      'SWAP_COVERS_1_Louvres',
      'SWAP_COVERS_2_SmokedBars',
      'SWAP_COVERS_3_LEDLine',
      'SWAP_HOOD_0_Normal',
      'SWAP_HOOD_1_PowerBulge',
      'SWAP_HOOD_2_TwinHump',
      'SWAP_HOOD_3_Vented',
      'SWAP_HOOD_4_CowlScoop',
      'SWAP_HOOD_5_CarbonRace',
      'SWAP_HOOD_6_Demon',
      'SWAP_HOOD_7_SharkFin',
      'SWAP_HOOD_8_Venom',
      'SWAP_CORNERS_0_Normal',
      'SWAP_CORNERS_1_SportArch',
      'SWAP_CORNERS_2_WideBody',
      'SWAP_CORNERS_3_WideVented',
      'SWAP_EXHAUST_0_Normal',
      'SWAP_EXHAUST_1_BigBore',
      'SWAP_EXHAUST_2_CarbonBig',
      'SWAP_EXHAUST_3_TitanQuad',
      'SWAP_EXHAUST_4_OvalGT',
      'SWAP_EXHAUST_5_SquareRace',
    ],
    [
      'Preview_FrontEnd_Stock',
      'Preview_FrontEnd_Predator',
      'Preview_FrontEnd_Shark',
      'Preview_FrontEnd_TrackAttack',
      'Preview_FrontEnd_Demon',
      'Preview_RearEnd_Stock',
      'Preview_RearEnd_Street',
      'Preview_RearEnd_Aero',
      'Preview_RearEnd_Race',
      'Preview_RearEnd_WideDiffuser',
      'Preview_RearEnd_Demon',
      'Preview_Spoiler_Stock',
      'Preview_Spoiler_Ducktail',
      'Preview_Spoiler_BigDucktail',
      'Preview_Spoiler_GTWing',
      'Preview_Spoiler_SwanNeck',
      'Preview_Spoiler_DoubleDeck',
      'Preview_Covers_Stock',
      'Preview_Covers_Louvres',
      'Preview_Covers_SmokedBars',
      'Preview_Covers_LEDLine',
      'Preview_Hood_Stock',
      'Preview_Hood_PowerBulge',
      'Preview_Hood_TwinHump',
      'Preview_Hood_Vented',
      'Preview_Hood_CowlScoop',
      'Preview_Hood_CarbonRace',
      'Preview_Hood_Demon',
      'Preview_Hood_SharkFin',
      'Preview_Hood_Venom',
      'Preview_Corners_Stock',
      'Preview_Corners_SportArch',
      'Preview_Corners_WideBody',
      'Preview_Corners_WideVented',
      'Preview_Exhaust_Stock',
      'Preview_Exhaust_BigBore',
      'Preview_Exhaust_CarbonBig',
      'Preview_Exhaust_TitanQuad',
      'Preview_Exhaust_OvalGT',
      'Preview_Exhaust_SquareRace',
    ],
  )!;

