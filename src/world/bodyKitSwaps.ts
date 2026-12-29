/**
 * Pure discovery & state helpers for GLB built-in animated body swap / kit parts.
 * Works generically for any vehicle GLB following the Slot_* / Upgrade_* / Stock_* / Preview_*
 * convention (such as the Dodge Challenger SRT Hellcat `hellcat_upgradable_v2.glb`),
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
    slotId: 'front_bumper',
    label: 'Front Bumper',
    shortLabel: 'F.BUMPER',
    slotNodePattern: /^Slot_FrontBumper$/i,
    stockHidePatterns: [/^Stock_fbump$/i],
    upgrades: [
      {
        optionId: 'aggressive',
        label: 'Aggressive Bumper',
        shortLabel: 'SRT AGGR',
        nodePattern: /^Upgrade_FrontBumper_Aggressive$/i,
        animationPattern: /^Preview_FrontBumper$/i,
      },
    ],
  },
  {
    slotId: 'rear_bumper',
    label: 'Rear Bumper',
    shortLabel: 'R.BUMPER',
    slotNodePattern: /^Slot_RearBumper$/i,
    stockHidePatterns: [/^Stock_rbump$/i],
    upgrades: [
      {
        optionId: 'aggressive',
        label: 'Aggressive Diffuser',
        shortLabel: 'DIFFUSER',
        nodePattern: /^Upgrade_RearBumper_Aggressive$/i,
        animationPattern: /^Preview_RearBumper$/i,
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
    slotId: 'side_skirts',
    label: 'Side Skirts',
    shortLabel: 'SKIRTS',
    slotNodePattern: /^Slot_SideSkirts$/i,
    stockHidePatterns: [],
    upgrades: [
      {
        optionId: 'wide',
        label: 'Wide Aero Skirts',
        shortLabel: 'WIDE',
        nodePattern: /^Upgrade_SideSkirts_Wide$/i,
        animationPattern: /^Preview_SideSkirts$/i,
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
        optionId: 'ducktail',
        label: 'Ducktail Lip',
        shortLabel: 'DUCKTAIL',
        nodePattern: /^Upgrade_Spoiler_Ducktail$/i,
        animationPattern: /^Preview_Spoiler_Ducktail$/i,
      },
      {
        optionId: 'gt_wing',
        label: 'GT Wing',
        shortLabel: 'GT WING',
        nodePattern: /^Upgrade_Spoiler_GTWing$/i,
        animationPattern: /^Preview_Spoiler_GTWing$/i,
      },
    ],
  },
  {
    slotId: 'hood',
    label: 'Hood',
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
    label: 'Roof Light Bar',
    shortLabel: 'ROOF BAR',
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
    if (!/^Upgrade_/i.test(nodeName) || matchedUpgradeNodes.has(nodeName)) continue;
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
    // Prefer the most dramatic last option (e.g. GT Wing for spoiler) in Full Kit preset
    const nonStock = slot.options.filter((o) => o.id !== 'stock');
    fullKitSelections[slot.id] = nonStock[nonStock.length - 1]?.id ?? 'stock';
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
 * Static catalog matching the exact built-in animated body swaps inside
 * `/models/vehicles/dodge_challenger_srt_hellcat.glb` (`hellcat_upgradable_v2.glb`).
 */
export const DODGE_HELLCAT_BODY_KIT_CATALOG: BuiltInBodyKitCatalog =
  discoverBuiltInBodyKitsFromNodeNames(
    [
      'Slot_FrontBumper',
      'Slot_RearBumper',
      'Slot_FenderFlares',
      'Slot_SideSkirts',
      'Slot_Spoiler',
      'Slot_Hood',
      'Slot_Face',
      'Slot_Roof',
      'Stock_fbump',
      'Stock_rbump',
      'Stock_fF_R',
      'Stock_fF_L',
      'Stock_fR_R',
      'Stock_fR_L',
      'Stock_hood',
      'Upgrade_FrontBumper_Aggressive',
      'Upgrade_RearBumper_Aggressive',
      'Upgrade_WideFenders',
      'Upgrade_SideSkirts_Wide',
      'Upgrade_Spoiler_Ducktail',
      'Upgrade_Spoiler_GTWing',
      'Upgrade_Hood_PowerBulge',
      'Upgrade_Headlight_Brows',
      'Upgrade_Roof_LightBar',
    ],
    [
      'Preview_FrontBumper',
      'Preview_RearBumper',
      'Preview_WideFenders',
      'Preview_SideSkirts',
      'Preview_Spoiler_Ducktail',
      'Preview_Spoiler_GTWing',
      'Preview_Hood_PowerBulge',
      'Preview_Headlight_Brows',
      'Preview_Roof_LightBar',
      'Preview_FullKit',
      'Preview_Stock',
    ],
  )!;
