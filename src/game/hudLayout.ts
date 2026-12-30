export type MobileControlVariant =
  | 'portrait-ultra'
  | 'portrait-compact'
  | 'portrait'
  | 'landscape-compact'
  | 'landscape'
  | 'landscape-tablet';

export interface CircleButtonPlacement {
  size: number;
  right: number;
  bottom: number;
}

export interface MobileControlLayoutSpec {
  variant: MobileControlVariant;
  isLandscape: boolean;
  showBagInCluster: boolean;
  containerW: number;
  containerH: number;
  joystickBase: number;
  joystickKnob: number;
  joystickMaxRadius: number;
  labelTextClass: string;
  skillLabelMaxWidthClass: string;
  iconTextClass: string;
  utilityIconTextClass: string;
  attackIconTextClass: string;
  attackLabelTextClass: string;
  bagIconClass: string;
  buttons: {
    attack: CircleButtonPlacement;
    q: CircleButtonPlacement;
    e: CircleButtonPlacement;
    c: CircleButtonPlacement;
    v: CircleButtonPlacement;
    dash: CircleButtonPlacement;
    potion: CircleButtonPlacement;
    bag: CircleButtonPlacement | null;
  };
}

export interface MobileLayoutInput {
  isPortrait: boolean;
  viewportW: number;
  viewportH: number;
}

export function computeMobileControlLayout({
  isPortrait,
  viewportW,
  viewportH,
}: MobileLayoutInput): MobileControlLayoutSpec {
  if (isPortrait) {
    if (viewportW < 360) {
      return {
        variant: 'portrait-ultra',
        isLandscape: false,
        showBagInCluster: true,
        containerW: 186,
        containerH: 170,
        joystickBase: 88,
        joystickKnob: 36,
        joystickMaxRadius: 30,
        labelTextClass: 'text-[7px]',
        skillLabelMaxWidthClass: 'max-w-[32px]',
        iconTextClass: 'text-sm',
        utilityIconTextClass: 'text-xs',
        attackIconTextClass: 'text-lg',
        attackLabelTextClass: 'text-[9px]',
        bagIconClass: 'w-3 h-3',
        buttons: {
          bag: { size: 36, right: 0, bottom: 134 },
          dash: { size: 36, right: 44, bottom: 134 },
          q: { size: 40, right: 88, bottom: 124 },
          e: { size: 40, right: 134, bottom: 104 },
          c: { size: 40, right: 138, bottom: 58 },
          v: { size: 42, right: 104, bottom: 6 },
          potion: { size: 38, right: 60, bottom: 0 },
          attack: { size: 56, right: 0, bottom: 4 },
        },
      };
    }

    if (viewportW < 440) {
      return {
        variant: 'portrait-compact',
        isLandscape: false,
        showBagInCluster: true,
        containerW: 214,
        containerH: 196,
        joystickBase: 102,
        joystickKnob: 42,
        joystickMaxRadius: 35,
        labelTextClass: 'text-[8px]',
        skillLabelMaxWidthClass: 'max-w-[40px]',
        iconTextClass: 'text-base',
        utilityIconTextClass: 'text-sm',
        attackIconTextClass: 'text-xl',
        attackLabelTextClass: 'text-[10px]',
        bagIconClass: 'w-3.5 h-3.5',
        buttons: {
          bag: { size: 40, right: 2, bottom: 156 },
          dash: { size: 42, right: 52, bottom: 154 },
          q: { size: 46, right: 104, bottom: 142 },
          e: { size: 46, right: 156, bottom: 116 },
          c: { size: 46, right: 160, bottom: 62 },
          v: { size: 48, right: 120, bottom: 8 },
          potion: { size: 42, right: 70, bottom: 0 },
          attack: { size: 64, right: 0, bottom: 6 },
        },
      };
    }

    return {
      variant: 'portrait',
      isLandscape: false,
      showBagInCluster: true,
      containerW: 244,
      containerH: 218,
      joystickBase: 124,
      joystickKnob: 50,
      joystickMaxRadius: 44,
      labelTextClass: 'text-[8.5px]',
      skillLabelMaxWidthClass: 'max-w-[44px]',
      iconTextClass: 'text-lg',
      utilityIconTextClass: 'text-base',
      attackIconTextClass: 'text-2xl',
      attackLabelTextClass: 'text-[11px]',
      bagIconClass: 'w-4 h-4',
      buttons: {
        bag: { size: 44, right: 4, bottom: 174 },
        dash: { size: 46, right: 58, bottom: 172 },
        q: { size: 52, right: 116, bottom: 160 },
        e: { size: 52, right: 174, bottom: 130 },
        c: { size: 52, right: 180, bottom: 68 },
        v: { size: 54, right: 136, bottom: 10 },
        potion: { size: 48, right: 82, bottom: 0 },
        attack: { size: 74, right: 0, bottom: 8 },
      },
    };
  }

  // Landscape MOBA (Honor of Kings) arc: Attack bottom-right, Q-E-C inner arc around Attack, V outer-upper, Dash & Potion clean bottom row; Bag lives below Top-Right Map/Time
  if (viewportW >= 960 && viewportH >= 540) {
    return {
      variant: 'landscape-tablet',
      isLandscape: true,
      showBagInCluster: false,
      containerW: 300,
      containerH: 174,
      joystickBase: 126,
      joystickKnob: 52,
      joystickMaxRadius: 44,
      labelTextClass: 'text-[10px]',
      skillLabelMaxWidthClass: 'max-w-[52px]',
      iconTextClass: 'text-xl',
      utilityIconTextClass: 'text-base',
      attackIconTextClass: 'text-[28px]',
      attackLabelTextClass: 'text-xs',
      bagIconClass: 'w-4 h-4',
      buttons: {
        attack: { size: 82, right: 2, bottom: 2 },
        q: { size: 60, right: 100, bottom: 4 },
        e: { size: 60, right: 82, bottom: 82 },
        c: { size: 60, right: 6, bottom: 104 },
        v: { size: 62, right: 162, bottom: 80 },
        dash: { size: 50, right: 174, bottom: 4 },
        potion: { size: 50, right: 242, bottom: 4 },
        bag: null,
      },
    };
  }

  if (viewportW >= 720 && viewportH >= 380) {
    return {
      variant: 'landscape',
      isLandscape: true,
      showBagInCluster: false,
      containerW: 274,
      containerH: 158,
      joystickBase: 112,
      joystickKnob: 46,
      joystickMaxRadius: 39,
      labelTextClass: 'text-[9.5px]',
      skillLabelMaxWidthClass: 'max-w-[48px]',
      iconTextClass: 'text-xl',
      utilityIconTextClass: 'text-base',
      attackIconTextClass: 'text-2xl',
      attackLabelTextClass: 'text-[11px]',
      bagIconClass: 'w-4 h-4',
      buttons: {
        attack: { size: 76, right: 2, bottom: 2 },
        q: { size: 54, right: 92, bottom: 4 },
        e: { size: 54, right: 76, bottom: 74 },
        c: { size: 54, right: 6, bottom: 94 },
        v: { size: 58, right: 148, bottom: 72 },
        dash: { size: 48, right: 160, bottom: 4 },
        potion: { size: 46, right: 222, bottom: 4 },
        bag: null,
      },
    };
  }

  return {
    variant: 'landscape-compact',
    isLandscape: true,
    showBagInCluster: false,
    containerW: 248,
    containerH: 144,
    joystickBase: 100,
    joystickKnob: 42,
    joystickMaxRadius: 35,
    labelTextClass: 'text-[9px]',
    skillLabelMaxWidthClass: 'max-w-[42px]',
    iconTextClass: 'text-lg',
    utilityIconTextClass: 'text-sm',
    attackIconTextClass: 'text-xl',
    attackLabelTextClass: 'text-[10px]',
    bagIconClass: 'w-3.5 h-3.5',
    buttons: {
      attack: { size: 68, right: 2, bottom: 2 },
      q: { size: 50, right: 82, bottom: 4 },
      e: { size: 50, right: 68, bottom: 68 },
      c: { size: 50, right: 4, bottom: 86 },
      v: { size: 52, right: 134, bottom: 66 },
      dash: { size: 44, right: 144, bottom: 4 },
      potion: { size: 44, right: 200, bottom: 4 },
      bag: null,
    },
  };
}
