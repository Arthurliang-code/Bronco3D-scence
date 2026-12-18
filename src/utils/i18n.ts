import type {
  BiomeTarget,
  CameraPresetId,
  DadaoDamperModeId,
  DadaoModeId,
  DadaoPowertrainId,
  DriveMode,
  GoatModeId,
  PhotoAspect,
  TimePresetId,
  VehicleId,
} from '../types/scene';

export type Locale = 'zh' | 'en';

const LOCALE_STORAGE_KEY = 'jmc_offroad_locale';

export function detectDefaultLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === 'zh' || saved === 'en') {
        return saved;
      }
    } catch {
      // Ignore storage access errors in restricted/private browser modes
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    if (navigator.language.toLowerCase().startsWith('zh')) {
      return 'zh';
    }
  }
  return 'en';
}

export function persistLocale(locale: Locale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export interface GuideShortcutItem {
  keys: string[];
  action: string;
  note?: string;
}

export interface GuideModeRow {
  badge: string;
  name: string;
  color: string;
  cruise: string;
  manual: string;
  traits: string;
}

export interface GuideRecipe {
  title: string;
  tag: string;
  steps: string[];
}

export interface I18nDict {
  app: {
    canvasAriaLabel: string;
    webglUnavailableTitle: string;
    webglUnavailableFallback: string;
  };
  brand: {
    title: string;
    vehicleSubtitle: Record<VehicleId, string>;
    vehicleButton: Record<VehicleId, { full: string; compact: string }>;
    vehicleSwitcherAria: string;
  };
  localeToggle: {
    switchToTitle: string;
    ariaLabel: string;
  };
  biomes: {
    label: Record<BiomeTarget, string>;
    short: Record<BiomeTarget, string>;
    ambientName: Record<BiomeTarget, string>;
    weightPrefix: Record<BiomeTarget, string>;
    selectorAria: string;
    transferringTo: (biomeName: string) => string;
    transferTo: (biomeName: string) => string;
    spaceHint: string;
    calmWeather: string;
  };
  time: {
    preset: Record<TimePresetId, string>;
    sliderAria: string;
    presetsAria: string;
    presetTitle: (label: string, formatted: string) => string;
    cycleHint: string;
  };
  hints: {
    manualVirtual: string;
    manualKeyboard: string;
    cockpit: string;
    orbit: string;
    keyDrive: string;
    keyDrift: string;
    keyHorn: string;
  };
  telemetry: {
    ariaLabel: string;
    speedUnit: string;
    pitchLabel: string;
    pitchTitle: string;
    rollLabel: string;
    rollTitle: string;
    crawlBadge: string;
    tankTurnBadge: string;
    campDeployed: Record<VehicleId, string>;
    impacts: Record<string, string>;
    impactFallback: string;
  };
  tabs: {
    ariaLabel: string;
    drive: string;
    vehicle: string;
    time: string;
    configurator: string;
    environment: string;
    vehicleCompact: string;
    timeCompact: string;
  };
  configurator: {
    panelAria: string;
    openInConfigurator: string;
    licensePlateLabel: string;
    licensePlatePlaceholder: string;
    categories: {
      paint: string;
      powertrain: string;
      chassis: string;
      bodyKit: string;
      offroadHardware: string;
      wheels: string;
    };
    options: {
      broncoHardtop: string;
      broncoOpenTop: string;
      broncoDoorsOn: string;
      broncoDoorsOff: string;
      broncoWinchOn: string;
      broncoWinchOff: string;
      broncoRoofGearOn: string;
      broncoRoofGearOff: string;
      dadaoDiesel25t: string;
      dadaoGas23t: string;
      dadaoDamperComfort: string;
      dadaoDamperOverland: string;
      dadaoDamperExtreme: string;
      dadaoSportRack: string;
      dadaoMobox: string;
      dadaoTailgateClosed: string;
      dadaoTailgateOpen: string;
      dadaoSnorkelOn: string;
      dadaoSnorkelOff: string;
      tire32At: string;
      tire35Mt: string;
      rimFactoryAlloy: string;
      rimBeadlock: string;
    };
    lockReasons: {
      incompatibleVehicle: string;
      requiresHardtop: string;
      willStowCamp: string;
      lockedByDadaoCamp: string;
    };
    actions: {
      shareConfig: string;
      shareCopied: string;
      shareFailed: string;
      shareTitle: string;
      exportCard: string;
      exportSaved: string;
      exportTitle: string;
      resetDefault: string;
      resetTitle: string;
      testDrive: string;
      testDrivePreparing: string;
      testDriveLaunching: string;
      testDriveCancel: string;
      testDriveTitle: string;
    };
    card: {
      shareHint: string;
      paintTag: string;
      roofTag: string;
      doorsTag: string;
      winchTag: string;
      rackTag: string;
      powertrainTag: string;
      damperTag: string;
      bedTag: string;
      tailgateTag: string;
      snorkelTag: string;
      tireTag: string;
      rimTag: string;
    };
  };
  drive: {
    modeAria: string;
    mode: Record<DriveMode, string>;
    coreGroupLabel: string;
    systemGroupLabel: string;
    inputLabel: string;
    inputAria: string;
    inputKeys: string;
    inputPad: string;
    inputToggleTitle: string;
    goatLabel: string;
    goatAria: string;
    goatModes: Record<GoatModeId, { label: string; badge: string }>;
    atsLabel: string;
    atsAria: string;
    dadaoModes: Record<DadaoModeId, { label: string; badge: string }>;
    crawlLabel: string;
    crawlTitle: string;
    tankTurnLabel: string;
    tankTurnTitle: string;
    hornLabel: string;
    hornTitle: string;
    hornAria: string;
  };
  garage: {
    paintLabel: string;
    paintAria: string;
    selectPaintAria: (name: string) => string;
    paintNames: Record<string, string>;
    broncoRoof: { on: string; off: string; titleOn: string; titleOff: string };
    broncoDoors: { on: string; off: string; titleOn: string; titleOff: string };
    dadaoPowertrain: {
      label: string;
      aria: string;
      options: Record<DadaoPowertrainId, { full: string; compact: string }>;
    };
    dadaoDamper: {
      label: string;
      aria: string;
      options: Record<DadaoDamperModeId, string>;
    };
    dadaoKitLabel: string;
    dadaoMobox: { on: string; off: string; titleOn: string; titleOff: string };
    dadaoTailgate: { on: string; off: string; titleOn: string; titleOff: string };
    dadaoSnorkel: { on: string; off: string; titleOn: string; titleOff: string };
    plateLabel: string;
    plateAria: string;
  };
  cameras: {
    ariaLabel: string;
    preset: Record<CameraPresetId, string>;
  };
  toggles: {
    showControls: string;
    hideControls: string;
    cruise: string;
    parked: string;
    camp: string;
    weather: string;
    lights: string;
    sound: string;
    muteAudioAria: string;
    enableAudioAria: string;
    photo: string;
    photoTitle: string;
    guide: string;
    guideTitle: string;
    guideAria: string;
  };
  dock: {
    openWorkbench: string;
    openWorkbenchCompact: string;
    collapseWorkbench: string;
    expandSheet: string;
    quickControls: string;
  };
  photo: {
    showBar: string;
    resume: string;
    freeze: string;
    fovLabel: string;
    fovAria: string;
    aspectAria: string;
    aspect: Record<PhotoAspect, string>;
    hideUi: string;
    hideUiTitle: string;
    hideUiAria: string;
    savedPng: string;
    capturePng: string;
    exitTitle: string;
    exitAria: string;
  };
  touch: {
    touchStickHint: string;
    stickAria: string;
    driftLabel: string;
    driftSub: string;
    driftAria: string;
    hornLabel: string;
    hornSub: string;
    hornAria: string;
    hornTitle: string;
    brakeLabel: string;
    brakeSub: string;
    brakeAria: string;
    gasLabel: string;
    gasSub: string;
    gasAria: string;
  };
  guide: {
    title: string;
    subtitle: string;
    closeAria: string;
    closeTitle: string;
    tabsAria: string;
    tabs: {
      quickstart: string;
      shortcuts: string;
      offroad: string;
      recipes: string;
    };
    quickstart: {
      biomesTitle: string;
      biomesBodyPrefix: string;
      biomesBodyMid: string;
      biomesBodySuffix: string;
      biomesOrbitNote: string;
      vehiclesTitle: string;
      vehiclesBullets: [string, string, string];
      vehiclesPaintNote: string;
      vehiclesDadaoNote: string;
      cameraTitle: string;
      cameraBodyPrefix: string;
      cameraBodyMid: string;
      cameraBodySuffix: string;
      audioTitle: string;
      audioBodyPrefix: string;
      audioBodySuffix: string;
      audioTelemetryNote: string;
    };
    shortcuts: {
      plateBannerPrefix: string;
      plateBannerHighlight: string;
      plateBannerSuffix: string;
      items: GuideShortcutItem[];
    };
    offroad: {
      broncoTableTitle: string;
      dadaoTableTitle: string;
      colMode: string;
      colCruise: string;
      colManual: string;
      colTraits: string;
      goatRows: GuideModeRow[];
      dadaoRows: GuideModeRow[];
      dadaoAssistTitle: string;
      crawlDesc: string;
      tankTurnDesc: string;
      dadaoFactoryTitle: string;
      dadaoFactoryPowertrain: string;
      dadaoFactoryDamper: string;
      dadaoFactoryKit: string;
      manualCollisionTitle: string;
      manualCollisionBody: string;
      manualTouchNote: string;
      campTitle: string;
      campBroncoDesc: string;
      campDadaoDesc: string;
      campRoofNote: string;
    };
    recipes: GuideRecipe[];
    footerPress: string;
    footerOr: string;
    footerOpen: string;
    footerClose: string;
    footerManual: string;
  };
}

export const I18N: Record<Locale, I18nDict> = {
  zh: {
    app: {
      canvasAriaLabel: '江铃越野体验 3D 交互场景 — 江铃福特烈马与江铃大道敢探者',
      webglUnavailableTitle: '3D 视口不可用',
      webglUnavailableFallback: '当前浏览器环境暂不支持 WebGL。',
    },
    brand: {
      title: 'JMC OFFROAD EXPERIENCE · 江铃越野体验',
      vehicleSubtitle: {
        bronco: '江铃福特烈马 Bronco',
        dadao: '江铃大道 敢探者',
      },
      vehicleButton: {
        bronco: { full: '烈马 Bronco', compact: '烈马' },
        dadao: { full: '大道 敢探者', compact: '大道' },
      },
      vehicleSwitcherAria: '车型切换',
    },
    localeToggle: {
      switchToTitle: 'Switch to English',
      ariaLabel: '切换语言（当前：中文）',
    },
    biomes: {
      label: { desert: '沙漠', forest: '森林', snow: '雪地' },
      short: { desert: '沙漠', forest: '森林', snow: '雪地' },
      ambientName: { desert: '莫哈韦沙漠', forest: '常绿森林', snow: '高山雪原' },
      weightPrefix: { desert: '沙', forest: '林', snow: '雪' },
      selectorAria: '地形场景切换',
      transferringTo: (name) => `正在切换至${name}…`,
      transferTo: (name) => `切换至${name}`,
      spaceHint: 'Space 循环切换',
      calmWeather: '晴朗',
    },
    time: {
      preset: { dawn: '黎明', day: '白天', sunset: '日落', night: '夜晚' },
      sliderAria: '24 小时昼夜时间',
      presetsAria: '时段预设',
      presetTitle: (label, formatted) => `${label} (${formatted}) · 按 T 循环切换`,
      cycleHint: '按 T 快速切换时段',
    },
    hints: {
      manualVirtual: '拖动摇杆驾驶',
      manualKeyboard: 'WASD / 方向键驾驶',
      cockpit: '驾驶员视角',
      orbit: '拖拽旋转视角',
      keyDrive: '驾驶',
      keyDrift: '漂移',
      keyHorn: '鸣笛',
    },
    telemetry: {
      ariaLabel: '车辆遥测仪表',
      speedUnit: 'KM/H',
      pitchLabel: '俯仰',
      pitchTitle: '俯仰角 Pitch',
      rollLabel: '侧倾',
      rollTitle: '侧倾角 Roll',
      crawlBadge: '蠕行',
      tankTurnBadge: '掉头',
      campDeployed: {
        bronco: '车顶露营营地已展开',
        dadao: '大道魔盒露营已展开',
      },
      impacts: {
        rock: '岩石撞击',
        tree: '树木剐蹭',
        cactus: '仙人掌碰撞',
        mesa: '岩壁撞击',
        brush: '灌木擦挂',
      },
      impactFallback: '障碍碰撞',
    },
    tabs: {
      ariaLabel: '控制分类',
      drive: '驾驶',
      vehicle: '车辆配置',
      time: '昼夜时间',
      configurator: '选配',
      environment: '环境',
      vehicleCompact: '车辆',
      timeCompact: '昼夜',
    },
    configurator: {
      panelAria: '车辆官方选配器',
      openInConfigurator: '选配与分享',
      licensePlateLabel: '定制车牌',
      licensePlatePlaceholder: '最多 8 位字符',
      categories: {
        paint: '外观漆面',
        powertrain: '动力总成',
        chassis: '氮气减振',
        bodyKit: '车身与货箱',
        offroadHardware: '越野套件',
        wheels: '轮毂轮胎',
      },
      options: {
        broncoHardtop: '模块化硬顶',
        broncoOpenTop: '拆硬顶敞篷',
        broncoDoorsOn: '原厂前车门',
        broncoDoorsOff: '拆前车门',
        broncoWinchOn: '原厂前绞盘',
        broncoWinchOff: '无绞盘',
        broncoRoofGearOn: '车顶架+射灯',
        broncoRoofGearOff: '素顶外观',
        dadaoDiesel25t: '2.5T柴油 510N·m',
        dadaoGas23t: '2.3T汽油 450N·m',
        dadaoDamperComfort: '城市舒适',
        dadaoDamperOverland: '全地形穿越',
        dadaoDamperExtreme: '极限越野升高',
        dadaoSportRack: '原厂龙门架',
        dadaoMobox: '大道魔盒货箱',
        dadaoTailgateClosed: '尾门闭合',
        dadaoTailgateOpen: '尾门抽屉+220V',
        dadaoSnorkelOn: '高位涉水喉',
        dadaoSnorkelOff: '拆除涉水喉',
        tire32At: '32" 全地形 AT 胎',
        tire35Mt: '35" 泥地越野 MT 胎',
        rimFactoryAlloy: '原厂切削合金轮毂',
        rimBeadlock: '竞技防脱 Beadlock 轮毂',
      },
      lockReasons: {
        incompatibleVehicle: '当前车型不支持此选配',
        requiresHardtop: '需先装回模块化硬顶',
        willStowCamp: '切换将自动收起车顶露营',
        lockedByDadaoCamp: '露营模式已锁定，请先收起露营',
      },
      actions: {
        shareConfig: '分享配置',
        shareCopied: '已复制链接',
        shareFailed: '请手动复制',
        shareTitle: '复制当前配置分享链接',
        exportCard: '配置卡片',
        exportSaved: '已导出卡片',
        exportTitle: '导出 16:9 车辆配置卡片 PNG',
        resetDefault: '恢复默认',
        resetTitle: '恢复当前车型出厂默认选配',
        testDrive: '一键试驾',
        testDrivePreparing: '整备合体中…',
        testDriveLaunching: '切入追尾驾驶…',
        testDriveCancel: '取消试驾',
        testDriveTitle: '自动收起展开部件、切换追尾机位并启动巡航试驾',
      },
      card: {
        shareHint: '打开分享链接即可 3D 还原同款配置',
        paintTag: '漆面',
        roofTag: '车顶',
        doorsTag: '车门',
        winchTag: '绞盘',
        rackTag: '车顶架',
        powertrainTag: '动力',
        damperTag: '减振',
        bedTag: '货箱',
        tailgateTag: '尾门',
        snorkelTag: '涉水喉',
        tireTag: '轮胎',
        rimTag: '轮毂',
      },
    },
    drive: {
      modeAria: '驾驶模式',
      mode: {
        autopilot: '自动巡航',
        manual: '手动驾驶',
      },
      coreGroupLabel: '基础操控',
      systemGroupLabel: '车型专属越野系统',
      inputLabel: '操控',
      inputAria: '驾驶操控方式',
      inputKeys: '键鼠',
      inputPad: '摇杆',
      inputToggleTitle: '切换 键鼠 / 摇杆 (V)',
      goatLabel: '烈马 G.O.A.T.',
      goatAria: '烈马 G.O.A.T. 全地形模式',
      goatModes: {
        normal: { label: '标准', badge: '标准' },
        baja: { label: '巴哈', badge: '巴哈' },
        mud: { label: '泥地', badge: '泥地' },
        rock: { label: '岩石', badge: '岩石' },
      },
      atsLabel: '大道 ATS',
      atsAria: '大道 ATS 全地形驾驶模式',
      dadaoModes: {
        eco: { label: '经济', badge: '经济' },
        sport: { label: '运动', badge: '运动' },
        snow: { label: '雪地', badge: '雪地' },
        mud: { label: '泥地', badge: '泥地' },
        sand: { label: '沙地', badge: '沙地' },
        rock: { label: '岩石', badge: '岩石' },
      },
      crawlLabel: '蠕行',
      crawlTitle: '蠕行模式：低速恒定自动越野爬坡，开启将收起露营',
      tankTurnLabel: '坦克掉头',
      tankTurnTitle: '坦克掉头：低速转向锁止内侧后轮，大幅缩小转弯半径',
      hornLabel: '鸣笛',
      hornTitle: '江铃双音越野喇叭 (B)',
      hornAria: '鸣响江铃越野喇叭',
    },
    garage: {
      paintLabel: '车漆',
      paintAria: '车身漆面选择',
      selectPaintAria: (name) => `选择${name}车漆`,
      paintNames: {
        'cyber-orange': '赛博橙',
        'eruption-green': '岩浆绿',
        'area-51': '51区蓝灰',
        'cactus-gray': '仙人掌灰',
        'race-red': '竞速红',
        'pearl-white': '珠光白',
        'silver-sand-black': '银砂黑',
        'quicksand-brown': '流沙棕',
        'yujing-gray': '宇境灰',
        'amber-yellow': '琥珀黄',
        'shining-silver': '闪耀银',
        'mica-green': '云母绿',
      },
      broncoRoof: {
        on: '已拆顶',
        off: '拆硬顶',
        titleOn: '装回模块化硬顶',
        titleOff: '拆卸硬顶（敞篷模式）',
      },
      broncoDoors: {
        on: '已拆门',
        off: '拆车门',
        titleOn: '装回前车门',
        titleOff: '拆卸前车门（敞篷越野）',
      },
      dadaoPowertrain: {
        label: '动力',
        aria: '大道原厂动力总成',
        options: {
          'diesel-25t': { full: '2.5T柴油 510N·m', compact: '2.5T柴油' },
          'gas-23t': { full: '2.3T汽油 450N·m', compact: '2.3T汽油' },
        },
      },
      dadaoDamper: {
        label: 'K-Man 氮气减振',
        aria: 'K-Man 氮气减振预设',
        options: {
          comfort: '舒适',
          overland: '穿越',
          extreme: '极限升高',
        },
      },
      dadaoKitLabel: '原厂拓展套件',
      dadaoMobox: {
        on: '大道魔盒',
        off: '龙门架',
        titleOn: '换回原厂龙门架开放货箱',
        titleOff: '加装大道魔盒模块化封闭货箱',
      },
      dadaoTailgate: {
        on: '抽屉已开',
        off: '尾门抽屉',
        titleOn: '收起尾门抽屉与 220V 电源',
        titleOff: '平放尾门、滑出抽屉并点亮 220V 电源',
      },
      dadaoSnorkel: {
        on: '高位涉水喉',
        off: '涉水喉已拆',
        titleOn: '拆卸原厂高位涉水喉（对比）',
        titleOff: '装回原厂高位涉水喉（900mm 涉水深度）',
      },
      plateLabel: '车牌',
      plateAria: '自定义车尾车牌',
    },
    cameras: {
      ariaLabel: '机位预设',
      preset: {
        hero: '主视角',
        chase: '追尾',
        profile: '侧面',
        aerial: '航拍',
        cockpit: '驾驶舱',
        wheel: '悬架',
      },
    },
    toggles: {
      showControls: '展开控制栏',
      hideControls: '收起控制栏',
      cruise: '巡航',
      parked: '驻车',
      camp: '露营',
      weather: '天气',
      lights: '灯光',
      sound: '音效',
      muteAudioAria: '关闭环境音效',
      enableAudioAria: '开启环境音效',
      photo: '摄影',
      photoTitle: '进入摄影模式 (C)',
      guide: '指南',
      guideTitle: '操作指南 (? 或 F1)',
      guideAria: '打开操作指南',
    },
    dock: {
      openWorkbench: '选配与控制',
      openWorkbenchCompact: '选配 / 控制',
      collapseWorkbench: '收起面板',
      expandSheet: '展开控制',
      quickControls: '快捷机位与环境',
    },
    photo: {
      showBar: '显示摄影栏',
      resume: '继续',
      freeze: '冻结',
      fovLabel: 'FOV',
      fovAria: '镜头视角 FOV',
      aspectAria: '画面比例',
      aspect: { full: '全屏', '16:9': '16:9', '21:9': '21:9' },
      hideUi: '隐藏界面',
      hideUiTitle: '隐藏摄影栏 (H)',
      hideUiAria: '隐藏摄影栏',
      savedPng: '已保存',
      capturePng: '保存 PNG',
      exitTitle: '退出摄影模式 (Esc)',
      exitAria: '退出摄影模式',
    },
    touch: {
      touchStickHint: '拖动摇杆驾驶',
      stickAria: '虚拟摇杆 — 左右转向，上推油门，下拉刹车或倒车',
      driftLabel: '漂移',
      driftSub: 'DRIFT',
      driftAria: '手刹漂移（按住）',
      hornLabel: '鸣笛',
      hornSub: 'HORN',
      hornAria: '鸣响江铃越野喇叭',
      hornTitle: '江铃双音越野喇叭 (B)',
      brakeLabel: '刹车',
      brakeSub: 'BRAKE',
      brakeAria: '刹车与倒车（按住）',
      gasLabel: '油门',
      gasSub: 'GAS',
      gasAria: '油门加速（按住）',
    },
    guide: {
      title: 'JMC OFFROAD · 操作指南',
      subtitle:
        '烈马 G.O.A.T. ↔ 大道 ATS 全地形 / 蠕行 / 坦克掉头 · 沙漠/森林/雪地 · 魔盒露营与碰撞物理',
      closeAria: '关闭操作指南',
      closeTitle: '关闭 (Esc)',
      tabsAria: '指南章节',
      tabs: {
        quickstart: '快速上手',
        shortcuts: '快捷键',
        offroad: '越野与露营',
        recipes: '精选组合',
      },
      quickstart: {
        biomesTitle: '地形场景切换（沙漠 / 森林 / 雪地）',
        biomesBodyPrefix: '右侧工作台「环境」页（手机竖屏为底部折叠面板）中的',
        biomesBodyMid: '三段地形按钮是唯一入口，点击即直达莫哈韦沙漠、常绿森林或高山雪原，目标地形立即高亮；按',
        biomesBodySuffix: '可依次循环三生态。切换过程中地形胶囊底边会亮起进度光条，完成后自动隐去。',
        biomesOrbitNote: '除「驾驶舱」外，均支持鼠标左键拖拽旋转、滚轮缩放镜头。',
        vehiclesTitle: '双车无缝切换：烈马 ↔ 大道敢探者',
        vehiclesBullets: [
          '右侧工作台「选配」页顶部的「车型切换」是唯一入口：烈马 Bronco / 大道 敢探者，位姿与车速无缝延续',
          '江铃福特烈马：专属 G.O.A.T. 四模式 + 拆硬顶 / 拆车门敞篷越野',
          '江铃大道 敢探者：专属 ATS 六模式 + 蠕行 + 坦克掉头',
        ],
        vehiclesPaintNote: '「选配」页只展示当前车型：烈马 5 色官方漆 / 大道 7 色原厂官方漆（珠光白 · 银砂黑 · 流沙棕 · 宇境灰 · 琥珀黄 · 闪耀银 · 云母绿），并可选装轮毂轮胎与定制车牌（最多 8 位）。',
        vehiclesDadaoNote:
          '大道「选配」页还可切换 蓝焰 MAX 2.5T 柴油 / 2.3T 汽油 动力、K-Man 氮气减振（舒适 / 穿越 / 极限升高）以及 大道魔盒、尾门抽屉、高位涉水喉 原厂拓展套件。',
        cameraTitle: '6 大机位与电影摄影模式',
        cameraBodyPrefix: '底部悬浮机位与快捷开关条提供 主视角 · 追尾 · 侧面 · 航拍 · 驾驶舱 · 悬架 六大机位；点击快捷条中的',
        cameraBodyMid: '或按',
        cameraBodySuffix: '进入摄影模式，支持定格画面、24°–72° FOV 变焦与 全屏 / 16:9 / 21:9 PNG 导出。',
        audioTitle: '音效、遥测与物理碰撞反馈',
        audioBodyPrefix: '点击底部悬浮快捷开关条中的「音效」解锁引擎、风雪与篝火声；按',
        audioBodySuffix: '随时鸣响江铃双音越野喇叭。',
        audioTelemetryNote:
          '右上遥测显示车速、俯仰/侧倾角及当前车型专属模式（烈马 G.O.A.T. / 大道 ATS + 蠕行 + 掉头 + 动力）；擦碰岩石、树木、仙人掌、灌木时会弹出中文碰撞强度条与粒子冲击波。',
      },
      shortcuts: {
        plateBannerPrefix: '在「',
        plateBannerHighlight: '选配 → 定制车牌',
        plateBannerSuffix: '」输入自定义车牌时，单键快捷键会自动暂停响应，避免误触。',
        items: [
          {
            keys: ['Space'],
            action: '沙漠 → 森林 → 雪地 三生态循环',
            note: '也可在右侧工作台「环境」页点击地形按钮直达目标地形',
          },
          {
            keys: ['W', 'A', 'S', 'D'],
            action: '手动驾驶（油门 / 转向 / 刹车倒车）',
            note: '同时支持方向键；需在「手动驾驶」模式下操控',
          },
          {
            keys: ['Shift'],
            action: '手刹漂移 / 甩尾制动',
            note: '手动模式下配合 W + A/D 漂移，单按制动',
          },
          {
            keys: ['W'],
            action: '自动巡航下开关天气特效',
            note: '切入手动驾驶后 W 键变为油门，不再切换天气',
          },
          {
            keys: ['V'],
            action: '切换 键鼠 / 虚拟摇杆 操控',
            note: '平板与触屏设备默认启用虚拟摇杆',
          },
          {
            keys: ['E'],
            action: '随时开关风沙 / 雨雾 / 降雪天气',
            note: '自动巡航与手动模式下均有效',
          },
          {
            keys: ['P'],
            action: '切换 巡航 / 驻车',
            note: '摄影模式下改为 冻结 / 继续',
          },
          {
            keys: ['H'],
            action: '收起 / 展开右侧工作台（手机竖屏为底部折叠面板）',
            note: '摄影模式下改为隐藏 / 显示摄影栏',
          },
          {
            keys: ['L'],
            action: '开关大灯与车顶射灯 / 220V 露营灯',
            note: '夜间、森林与暴雪中光柱效果更明显',
          },
          {
            keys: ['B'],
            action: '鸣响江铃双音越野喇叭',
            note: '无需先开启音效即可直接鸣笛',
          },
          {
            keys: ['C'],
            action: '进入 / 退出摄影模式',
            note: '支持画面冻结、FOV 调节与宽银幕 PNG 导出',
          },
          {
            keys: ['T'],
            action: '循环切换昼夜时段',
            note: '黎明 (06:12) → 白天 (14:12) → 日落 (18:12) → 夜晚 (22:30)',
          },
          {
            keys: ['?', 'F1'],
            action: '打开 / 关闭本操作指南',
            note: '按 Esc 优先关闭弹窗或退出摄影模式',
          },
        ],
      },
      offroad: {
        broncoTableTitle: '江铃福特烈马 Bronco · 专属 G.O.A.T. 四种越野模式',
        dadaoTableTitle: '江铃大道 敢探者 · 专属 ATS 六种全地形模式',
        colMode: '模式',
        colCruise: '巡航',
        colManual: '手动极速',
        colTraits: '悬架、牵引力与扬尘特性',
        goatRows: [
          {
            badge: '标准',
            name: 'Normal',
            color: '#e88a3a',
            cruise: '23 km/h',
            manual: '49 km/h',
            traits: '均衡悬架与自然扬尘，日常全地形巡航',
          },
          {
            badge: '巴哈',
            name: 'Baja',
            color: '#f59e0b',
            cruise: '41 km/h',
            manual: '76 km/h',
            traits: '长行程高频避震 + 2.2x 沙尘尾流 + 高亢声浪',
          },
          {
            badge: '泥地',
            name: 'Mud',
            color: '#b38353',
            cruise: '19 km/h',
            manual: '41 km/h',
            traits: '高轮轴交叉 + 深色甩泥粒子 + 泥泞强牵引',
          },
          {
            badge: '岩石',
            name: 'Rock',
            color: '#6eb5a0',
            cruise: '9 km/h',
            manual: '24 km/h',
            traits: '1.9x 极限慢爬行程与 1.68x 轮轴交叉，低尘高扭',
          },
        ],
        dadaoRows: [
          {
            badge: '经济',
            name: 'Eco',
            color: '#34d399',
            cruise: '21 km/h',
            manual: '44 km/h',
            traits: '平顺节油标定，低扬尘公路与轻越野巡航',
          },
          {
            badge: '运动',
            name: 'Sport',
            color: '#ef4444',
            cruise: '38 km/h',
            manual: '74 km/h',
            traits: '紧致支撑与灵敏油门响应，高速冲刺操控',
          },
          {
            badge: '雪地',
            name: 'Snow',
            color: '#60a5fa',
            cruise: '17 km/h',
            manual: '37 km/h',
            traits: '温和扭矩抑制打滑，冰霜雪雾低滑移行驶',
          },
          {
            badge: '泥地',
            name: 'Mud',
            color: '#b38353',
            cruise: '18 km/h',
            manual: '40 km/h',
            traits: '高行程轮轴交叉与强力排泥，泥地脱困调校',
          },
          {
            badge: '沙地',
            name: 'Sand',
            color: '#f59e0b',
            cruise: '42 km/h',
            manual: '78 km/h',
            traits: '高转冲沙输出 + 2.35x 浓烈沙雾，沙漠疾驰',
          },
          {
            badge: '岩石',
            name: 'Rock',
            color: '#6eb5a0',
            cruise: '9 km/h',
            manual: '23 km/h',
            traits: '1.95x 极限行程与 1.74x 交叉，低速攀岩控扭',
          },
        ],
        dadaoAssistTitle: '大道 敢探者 专属越野黑科技',
        crawlDesc:
          '蠕行模式 (Crawl Control)：开启后自动以极低恒速稳定翻越沙丘与碎石，自动退出露营状态，并在遥测栏亮起「蠕行」徽标。',
        tankTurnDesc:
          '坦克掉头 (Tank Turn)：低速手动转向时锁止内侧后轮作为支点，大幅缩小转弯半径实现原地小圈掉头，遥测栏显示「掉头」徽标。',
        dadaoFactoryTitle: '江铃大道 敢探者 · 原厂动力与底盘配置',
        dadaoFactoryPowertrain:
          '动力：蓝焰 MAX 2.5T 柴油（157kW / 510N·m，低扭更猛、声浪更低沉）与 2.3T 汽油（190kW / 450N·m，高速更轻快）均匹配 ZF 8AT。',
        dadaoFactoryDamper:
          'K-Man 8 段氮气减振：舒适 / 穿越 / 极限升高 三档预设，分别对应城市公路、全地形穿越与极限越野升高。',
        dadaoFactoryKit:
          '原厂拓展套件：大道魔盒模块化封闭货箱（可换回龙门架开放货箱）、尾门抽屉 + 220V 电源、高位涉水喉（900mm 涉水深度）。',
        manualCollisionTitle: '手动越野与物理碰撞系统',
        manualCollisionBody:
          '在「驾驶 → 手动驾驶」下用 WASD / 方向键自由冲出主道探索沙丘、密林与雪原。撞击岩石、树木、仙人掌、岩壁或灌木时，将触发车身弹性反弹、碎屑粒子、碰撞音效及右上中文碰撞强度提示。',
        manualTouchNote:
          '触屏/平板：切至「驾驶 → 摇杆」（或按 V）即可唤出左侧虚拟摇杆与右侧 油门 / 刹车 / 漂移 / 鸣笛 触控踏板。',
        campTitle: '露营模式 · 大道魔盒 Mobox 与 220V 供电',
        campBroncoDesc:
          '江铃福特烈马：点击「露营」展开车顶帐篷、侧边天幕与石圈篝火，状态条提示「车顶露营营地已展开」。',
        campDadaoDesc:
          '江铃大道 敢探者：可在「选配」页独立切换 大道魔盒 / 龙门架 与 尾门抽屉；点击「露营」联动开启货箱帐篷、220V 外放电泛光灯与雪地/林间营火。',
        campRoofNote:
          '提示：烈马开启露营时会自动装回硬顶；大道开启「蠕行」时会自动收起露营恢复行驶。',
      },
      recipes: [
        {
          title: '大道魔盒高山雪原露营',
          tag: '大道敢探者',
          steps: [
            '切换至「大道 敢探者」，在「环境」页选择「雪地」地形与「日落」或「夜晚」时段',
            '在「选配」页加装 大道魔盒、打开 尾门抽屉，车漆选 闪耀银 或 流沙棕',
            '在底部悬浮快捷条点击「露营」并开启「天气」「灯光」「音效」，切「主视角」欣赏风雪与 220V 营地灯光',
          ],
        },
        {
          title: '大道沙地冲沙 + 坦克掉头',
          tag: 'ATS 全地形',
          steps: [
            '保持「大道 敢探者」与「沙漠」地形，切至「手动驾驶」与「追尾」机位',
            'ATS 模式选「沙地」冲上沙丘，随后开启「坦克掉头」在沙脊低速完成极限小半径转向',
            '爬越岩石障碍时可开启「蠕行」体验低速恒定控速，注意右上「岩石撞击」反馈',
          ],
        },
        {
          title: '烈马敞篷巴哈沙丘漂移',
          tag: 'G.O.A.T. 越野',
          steps: [
            '切换至「烈马 Bronco」+「沙漠」地形，在「选配」页选 赛博橙 并开启「拆硬顶」+「拆车门」',
            '驾驶模式切「手动驾驶」，G.O.A.T. 选「巴哈」，开启「音效」听高亢声浪',
            '按 W 冲上沙丘，配合 Shift + A/D 拉起手刹漂移，感受漫天沙雾与障碍碰撞物理',
          ],
        },
        {
          title: '黄金日落 21:9 电影大片',
          tag: '摄影出片',
          steps: [
            '在「环境」页点击「森林」或「雪地」，在地形过渡瞬间按下底部悬浮快捷条「摄影」(C)',
            '在「环境」页将时间调至「日落 (18:12)」，在「选配」页定制车牌并开启「灯光」',
            '按 P 冻结动作 → 调 FOV 至 32°、比例选 21:9 → 点击「保存 PNG」导出高清大片',
          ],
        },
      ],
      footerPress: '随时按',
      footerOr: '或',
      footerOpen: '唤出指南 ·',
      footerClose: '关闭',
      footerManual: '完整手册见项目根目录 USER_GUIDE.md',
    },
  },
  en: {
    app: {
      canvasAriaLabel: 'Interactive 3D JMC Offroad Experience — Ford Bronco and Dadao',
      webglUnavailableTitle: '3D Viewport Unavailable',
      webglUnavailableFallback: 'WebGL is unavailable in this browser context.',
    },
    brand: {
      title: 'JMC OFFROAD EXPERIENCE',
      vehicleSubtitle: {
        bronco: 'Ford Bronco',
        dadao: 'JMC Dadao Explorer',
      },
      vehicleButton: {
        bronco: { full: 'Ford Bronco', compact: 'Bronco' },
        dadao: { full: 'JMC Dadao', compact: 'Dadao' },
      },
      vehicleSwitcherAria: 'Vehicle switcher',
    },
    localeToggle: {
      switchToTitle: '切换为中文',
      ariaLabel: 'Switch language (current: English)',
    },
    biomes: {
      label: { desert: 'Desert', forest: 'Forest', snow: 'Snow' },
      short: { desert: 'Desert', forest: 'Forest', snow: 'Snow' },
      ambientName: {
        desert: 'Mojave Desert',
        forest: 'Evergreen Forest',
        snow: 'Alpine Snow',
      },
      weightPrefix: { desert: 'D', forest: 'F', snow: 'S' },
      selectorAria: 'Terrain selector',
      transferringTo: (name) => `Transferring to ${name}…`,
      transferTo: (name) => `Transfer to ${name}`,
      spaceHint: 'Space cycles',
      calmWeather: 'Calm',
    },
    time: {
      preset: { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' },
      sliderAria: 'Time of day (24-hour cycle)',
      presetsAria: 'Time of day presets',
      presetTitle: (label, formatted) => `${label} (${formatted}) · Press T to cycle`,
      cycleHint: 'Press T to cycle',
    },
    hints: {
      manualVirtual: 'Virtual stick to drive',
      manualKeyboard: 'WASD / Arrows to drive',
      cockpit: 'Driver POV',
      orbit: 'Drag to orbit',
      keyDrive: 'Drive',
      keyDrift: 'Drift',
      keyHorn: 'Horn',
    },
    telemetry: {
      ariaLabel: 'Vehicle telemetry',
      speedUnit: 'KM/H',
      pitchLabel: 'P',
      pitchTitle: 'Pitch angle',
      rollLabel: 'R',
      rollTitle: 'Roll angle',
      crawlBadge: 'CRAWL',
      tankTurnBadge: 'TANK',
      campDeployed: {
        bronco: 'Overland Camp Deployed',
        dadao: 'Dadao Mobox Camp Deployed',
      },
      impacts: {
        rock: 'ROCK IMPACT',
        tree: 'TREE BRUSH',
        cactus: 'CACTUS HIT',
        mesa: 'MESA HIT',
        brush: 'BRUSH HIT',
      },
      impactFallback: 'OBSTACLE HIT',
    },
    tabs: {
      ariaLabel: 'Control categories',
      drive: 'Drive',
      vehicle: 'Vehicle',
      time: 'Time',
      configurator: 'Build',
      environment: 'World',
      vehicleCompact: 'Truck',
      timeCompact: 'Time',
    },
    configurator: {
      panelAria: 'Vehicle configurator',
      openInConfigurator: 'Build & Share',
      licensePlateLabel: 'License Plate',
      licensePlatePlaceholder: 'Up to 8 chars',
      categories: {
        paint: 'Exterior Paint',
        powertrain: 'Powertrain',
        chassis: 'Dampers',
        bodyKit: 'Body & Bed',
        offroadHardware: 'Off-Road Gear',
        wheels: 'Wheels & Tires',
      },
      options: {
        broncoHardtop: 'Modular Hardtop',
        broncoOpenTop: 'Open-Air Top',
        broncoDoorsOn: 'Doors Mounted',
        broncoDoorsOff: 'Doors Removed',
        broncoWinchOn: 'Front Winch',
        broncoWinchOff: 'No Winch',
        broncoRoofGearOn: 'Roof Rack & Bar',
        broncoRoofGearOff: 'Clean Roof',
        dadaoDiesel25t: '2.5T Diesel 510N·m',
        dadaoGas23t: '2.3T Gas 450N·m',
        dadaoDamperComfort: 'Comfort',
        dadaoDamperOverland: 'Overland',
        dadaoDamperExtreme: 'Extreme Lift',
        dadaoSportRack: 'Factory Roll Bar',
        dadaoMobox: 'Dadao Mobox',
        dadaoTailgateClosed: 'Tailgate Closed',
        dadaoTailgateOpen: 'Drawers + 220V',
        dadaoSnorkelOn: 'Raised Snorkel',
        dadaoSnorkelOff: 'Snorkel Removed',
        tire32At: '32" All-Terrain A/T',
        tire35Mt: '35" Mud-Terrain M/T',
        rimFactoryAlloy: 'Factory Alloy Rim',
        rimBeadlock: 'Beadlock Off-Road Rim',
      },
      lockReasons: {
        incompatibleVehicle: 'Unavailable for this vehicle',
        requiresHardtop: 'Requires modular hardtop',
        willStowCamp: 'Will automatically stow rooftop camp',
        lockedByDadaoCamp: 'Locked while Camp Mode is active',
      },
      actions: {
        shareConfig: 'Share Build',
        shareCopied: 'Link Copied',
        shareFailed: 'Copy Manually',
        shareTitle: 'Copy shareable build link',
        exportCard: 'Spec Card',
        exportSaved: 'Card Saved',
        exportTitle: 'Export 16:9 vehicle spec card PNG',
        resetDefault: 'Reset',
        resetTitle: 'Reset active vehicle to factory defaults',
        testDrive: 'Test Drive',
        testDrivePreparing: 'Preparing…',
        testDriveLaunching: 'Launching…',
        testDriveCancel: 'Cancel',
        testDriveTitle: 'Stow deployables, switch to chase view, and launch cruise',
      },
      card: {
        shareHint: 'Open shared link to restore this 3D build',
        paintTag: 'Paint',
        roofTag: 'Roof',
        doorsTag: 'Doors',
        winchTag: 'Winch',
        rackTag: 'Rack',
        powertrainTag: 'Powertrain',
        damperTag: 'Dampers',
        bedTag: 'Cargo Bed',
        tailgateTag: 'Tailgate',
        snorkelTag: 'Snorkel',
        tireTag: 'Tires',
        rimTag: 'Rims',
      },
    },
    drive: {
      modeAria: 'Drive mode',
      mode: {
        autopilot: 'Autopilot',
        manual: 'Manual',
      },
      coreGroupLabel: 'Core Driving',
      systemGroupLabel: 'Vehicle-Exclusive Off-Road System',
      inputLabel: 'Input',
      inputAria: 'Driving input',
      inputKeys: 'Keys',
      inputPad: 'Pad',
      inputToggleTitle: 'Toggle Keys / Pad (V)',
      goatLabel: 'Bronco G.O.A.T.',
      goatAria: 'Bronco G.O.A.T. terrain mode',
      goatModes: {
        normal: { label: 'Normal', badge: 'NORM' },
        baja: { label: 'Baja', badge: 'BAJA' },
        mud: { label: 'Mud', badge: 'MUD' },
        rock: { label: 'Rock', badge: 'ROCK' },
      },
      atsLabel: 'Dadao ATS',
      atsAria: 'JMC Dadao ATS All-Terrain System mode',
      dadaoModes: {
        eco: { label: 'Eco', badge: 'ECO' },
        sport: { label: 'Sport', badge: 'SPRT' },
        snow: { label: 'Snow', badge: 'SNOW' },
        mud: { label: 'Mud', badge: 'MUD' },
        sand: { label: 'Sand', badge: 'SAND' },
        rock: { label: 'Rock', badge: 'ROCK' },
      },
      crawlLabel: 'Crawl',
      crawlTitle: 'Crawl Control: steady low-speed autonomous off-road crawl',
      tankTurnLabel: 'Tank Turn',
      tankTurnTitle: 'Tank Turn: inner rear wheel pivot assist for tight turns',
      hornLabel: 'Horn',
      hornTitle: 'JMC Dual-Tone Horn (B)',
      hornAria: 'Sound JMC offroad horn',
    },
    garage: {
      paintLabel: 'Paint',
      paintAria: 'Body paint finish',
      selectPaintAria: (name) => `Select ${name} paint`,
      paintNames: {
        'cyber-orange': 'Cyber Orange',
        'eruption-green': 'Eruption Green',
        'area-51': 'Area 51',
        'cactus-gray': 'Cactus Gray',
        'race-red': 'Race Red',
        'pearl-white': 'Pearl White',
        'silver-sand-black': 'Silver Sand Black',
        'quicksand-brown': 'Quicksand Brown',
        'yujing-gray': 'Yujing Gray',
        'amber-yellow': 'Amber Yellow',
        'shining-silver': 'Shining Silver',
        'mica-green': 'Mica Green',
      },
      broncoRoof: {
        on: 'Roof Off',
        off: 'Roof',
        titleOn: 'Re-attach modular hardtop roof',
        titleOff: 'Remove hardtop roof (Open-Air)',
      },
      broncoDoors: {
        on: 'Doors Off',
        off: 'Doors',
        titleOn: 'Re-attach front doors',
        titleOff: 'Remove front doors (Open-Air)',
      },
      dadaoPowertrain: {
        label: 'Powertrain',
        aria: 'Dadao factory powertrain',
        options: {
          'diesel-25t': { full: '2.5T Diesel 510 N·m', compact: '2.5T Diesel' },
          'gas-23t': { full: '2.3T Gas 450 N·m', compact: '2.3T Gas' },
        },
      },
      dadaoDamper: {
        label: 'K-Man Nitrogen Dampers',
        aria: 'K-Man nitrogen damper preset',
        options: {
          comfort: 'Comfort',
          overland: 'Overland',
          extreme: 'Extreme Lift',
        },
      },
      dadaoKitLabel: 'Factory Kit',
      dadaoMobox: {
        on: 'Dadao Mobox',
        off: 'Roll Bar',
        titleOn: 'Switch back to the factory roll-bar open bed',
        titleOff: 'Fit the modular Dadao Mobox enclosed bed',
      },
      dadaoTailgate: {
        on: 'Drawers Out',
        off: 'Tailgate Drawers',
        titleOn: 'Stow tailgate drawers and 220V bed power',
        titleOff: 'Fold down tailgate, slide out drawers, light 220V power',
      },
      dadaoSnorkel: {
        on: 'Raised Snorkel',
        off: 'Snorkel Off',
        titleOn: 'Remove factory raised snorkel (compare)',
        titleOff: 'Refit factory raised snorkel (900 mm wading depth)',
      },
      plateLabel: 'Plate',
      plateAria: 'Custom rear license plate text',
    },
    cameras: {
      ariaLabel: 'Camera angle',
      preset: {
        hero: 'Hero 3/4',
        chase: 'Chase',
        profile: 'Profile',
        aerial: 'Aerial',
        cockpit: 'Cockpit',
        wheel: 'Wheel',
      },
    },
    toggles: {
      showControls: 'Show Controls',
      hideControls: 'Hide Controls',
      cruise: 'Cruise',
      parked: 'Parked',
      camp: 'Camp',
      weather: 'Weather',
      lights: 'Lights',
      sound: 'Sound',
      muteAudioAria: 'Mute ambient sound',
      enableAudioAria: 'Enable ambient sound',
      photo: 'Photo',
      photoTitle: 'Enter Photo Mode (C)',
      guide: 'Guide',
      guideTitle: 'Quick Guide (? or F1)',
      guideAria: 'Open Quick Guide',
    },
    dock: {
      openWorkbench: 'Build & Controls',
      openWorkbenchCompact: 'Controls',
      collapseWorkbench: 'Collapse',
      expandSheet: 'Open',
      quickControls: 'Camera & Quick Controls',
    },
    photo: {
      showBar: 'Show Photo Bar',
      resume: 'Resume',
      freeze: 'Freeze',
      fovLabel: 'FOV',
      fovAria: 'Camera field of view',
      aspectAria: 'Photo aspect ratio',
      aspect: { full: 'Full', '16:9': '16:9', '21:9': '21:9' },
      hideUi: 'Hide UI',
      hideUiTitle: 'Hide photo bar (H)',
      hideUiAria: 'Hide photo bar',
      savedPng: 'Saved PNG',
      capturePng: 'Capture PNG',
      exitTitle: 'Exit Photo Mode (Esc)',
      exitAria: 'Exit Photo Mode',
    },
    touch: {
      touchStickHint: 'Touch stick to drive',
      stickAria: 'Virtual joystick — drag left or right to steer, up to accelerate, down to brake or reverse',
      driftLabel: 'DRIFT',
      driftSub: '',
      driftAria: 'Handbrake drift (hold)',
      hornLabel: 'HORN',
      hornSub: '',
      hornAria: 'Sound JMC offroad horn',
      hornTitle: 'JMC Dual-Tone Horn (B)',
      brakeLabel: 'BRAKE',
      brakeSub: '',
      brakeAria: 'Brake, then reverse (hold)',
      gasLabel: 'GAS',
      gasSub: '',
      gasAria: 'Gas (hold to accelerate)',
    },
    guide: {
      title: 'JMC OFFROAD · QUICK GUIDE',
      subtitle:
        'Bronco G.O.A.T. ↔ Dadao ATS / Crawl / Tank Turn · Desert / Forest / Snow · Mobox Camp & Collision Physics',
      closeAria: 'Close Quick Guide',
      closeTitle: 'Close (Esc)',
      tabsAria: 'Guide sections',
      tabs: {
        quickstart: 'Quick Start',
        shortcuts: 'Shortcuts',
        offroad: 'Off-Road & Camp',
        recipes: 'Scene Recipes',
      },
      quickstart: {
        biomesTitle: 'Terrain Selector (Desert / Forest / Snow)',
        biomesBodyPrefix: 'The three terrain buttons in the World tab of the right-side workbench (a bottom collapsible sheet on portrait phones) are the',
        biomesBodyMid: 'single entry point: tap one to morph straight to Mojave Desert, Evergreen Forest, or Alpine Snow with the destination highlighted instantly; press',
        biomesBodySuffix: 'to cycle all three. A glowing progress line under the terrain pill tracks the morph and fades out when it completes.',
        biomesOrbitNote: 'Drag to orbit and scroll to zoom in every camera preset except Cockpit.',
        vehiclesTitle: 'Seamless Swap: Ford Bronco ↔ JMC Dadao',
        vehiclesBullets: [
          'The Vehicle selector at the top of the Build tab is the single entry point: Ford Bronco / JMC Dadao without losing speed or pose',
          'Ford Bronco: exclusive 4-mode G.O.A.T. dial + modular Roof Off / Doors Off open-air kit',
          'JMC Dadao Explorer: exclusive 6-mode ATS + Crawl Control + Tank Turn',
        ],
        vehiclesPaintNote: 'The Build tab only shows the active truck: 5 Bronco finishes or the 7 official JMC Dadao paints (Pearl White · Silver Sand Black · Quicksand Brown · Yujing Gray · Amber Yellow · Shining Silver · Mica Green), plus wheels & tires and a custom license plate (up to 8 chars).',
        vehiclesDadaoNote:
          'On the Dadao Build tab you can also pick the 2.5T Diesel / 2.3T Gas powertrain, K-Man nitrogen dampers (Comfort / Overland / Extreme Lift), and the Dadao Mobox, tailgate drawers, and raised snorkel factory kit.',
        cameraTitle: '6 Camera Presets & Photo Mode',
        cameraBodyPrefix: 'Switch Hero 3/4 · Chase · Profile · Aerial · Cockpit · Wheel on the floating bottom camera & quick-toggle bar; tap Photo in the quick bar',
        cameraBodyMid: 'or press',
        cameraBodySuffix: 'for Photo Mode with Freeze, 24°–72° FOV, and Full / 16:9 / 21:9 PNG export.',
        audioTitle: 'Audio, Telemetry & Collision Physics',
        audioBodyPrefix: 'Toggle Sound in the floating bottom quick-toggle bar to unlock synthesized engine, wind/snow, and campfire audio; press',
        audioBodySuffix: 'anytime for the JMC dual-tone horn.',
        audioTelemetryNote:
          'Top-right telemetry tracks speed, Pitch/Roll, and vehicle-specific drive modes (Bronco G.O.A.T. / Dadao ATS + Crawl + Tank Turn + powertrain). Hitting rocks, trees, cacti, or brush triggers collision physics, debris bursts, and an impact meter.',
      },
      shortcuts: {
        plateBannerPrefix: 'Single-key shortcuts pause automatically while typing in ',
        plateBannerHighlight: 'Build → License Plate',
        plateBannerSuffix: ' so editing your license plate never triggers scene actions.',
        items: [
          {
            keys: ['Space'],
            action: 'Cycle Desert → Forest → Snow biomes',
            note: 'Or tap any terrain button in the World tab to morph directly',
          },
          {
            keys: ['W', 'A', 'S', 'D'],
            action: 'Manual driving (gas / steer / brake & reverse)',
            note: 'Arrow keys also work while in Manual mode',
          },
          {
            keys: ['Shift'],
            action: 'Handbrake drift / slide',
            note: 'Hold with W + A/D in Manual mode to kick out the tail',
          },
          {
            keys: ['W'],
            action: 'Toggle weather in Autopilot',
            note: 'In Manual mode W switches to forward throttle',
          },
          {
            keys: ['V'],
            action: 'Toggle Keyboard / Virtual Pad input',
            note: 'Tablets default to Pad; also toggleable under Drive',
          },
          {
            keys: ['E'],
            action: 'Toggle weather effects anytime',
            note: 'Works in both Autopilot and Manual modes',
          },
          {
            keys: ['P'],
            action: 'Toggle Cruise / Parked',
            note: 'Toggles Freeze / Resume inside Photo Mode',
          },
          {
            keys: ['H'],
            action: 'Collapse / expand the right-side workbench (bottom sheet on portrait phones)',
            note: 'Hides or shows the floating toolbar in Photo Mode',
          },
          {
            keys: ['L'],
            action: 'Toggle headlights, roof light bar & floodlights',
            note: 'Most dramatic at night, in Forest, or during Snowfall',
          },
          {
            keys: ['B'],
            action: 'Sound JMC dual-tone off-road horn',
            note: 'Works immediately even when ambient Sound is muted',
          },
          {
            keys: ['C'],
            action: 'Enter / exit Photo Mode',
            note: 'Includes action freeze, FOV zoom, and PNG export',
          },
          {
            keys: ['T'],
            action: 'Cycle time-of-day presets',
            note: 'Dawn (06:12) → Day (14:12) → Sunset (18:12) → Night (22:30)',
          },
          {
            keys: ['?', 'F1'],
            action: 'Open / close this Quick Guide',
            note: 'Esc closes the guide first, or exits Photo Mode',
          },
        ],
      },
      offroad: {
        broncoTableTitle: 'Ford Bronco · Exclusive G.O.A.T. 4 Terrain Modes',
        dadaoTableTitle: 'JMC Dadao Explorer · Exclusive ATS 6 All-Terrain Modes',
        colMode: 'Mode',
        colCruise: 'Cruise',
        colManual: 'Manual Top',
        colTraits: 'Suspension, Traction & Plume Profile',
        goatRows: [
          {
            badge: 'NORM',
            name: 'Normal',
            color: '#e88a3a',
            cruise: '23 km/h',
            manual: '49 km/h',
            traits: 'Balanced suspension and natural dust for everyday overland cruising',
          },
          {
            badge: 'BAJA',
            name: 'Baja',
            color: '#f59e0b',
            cruise: '41 km/h',
            manual: '76 km/h',
            traits: 'Long-travel high-frequency damping + 2.2x sand plumes + V6 roar',
          },
          {
            badge: 'MUD',
            name: 'Mud',
            color: '#b38353',
            cruise: '19 km/h',
            manual: '41 km/h',
            traits: 'Deep axle articulation + dark mud spray + heavy rolling resistance',
          },
          {
            badge: 'ROCK',
            name: 'Rock',
            color: '#6eb5a0',
            cruise: '9 km/h',
            manual: '24 km/h',
            traits: '1.9x slow-crawl travel & 1.68x articulation with low dust',
          },
        ],
        dadaoRows: [
          {
            badge: 'ECO',
            name: 'Eco',
            color: '#34d399',
            cruise: '21 km/h',
            manual: '44 km/h',
            traits: 'Smooth efficiency calibration with minimal dust on trails',
          },
          {
            badge: 'SPRT',
            name: 'Sport',
            color: '#ef4444',
            cruise: '38 km/h',
            manual: '74 km/h',
            traits: 'Tight body control and brisk throttle response for fast runs',
          },
          {
            badge: 'SNOW',
            name: 'Snow',
            color: '#60a5fa',
            cruise: '17 km/h',
            manual: '37 km/h',
            traits: 'Gentle torque delivery reducing wheelspin across alpine snow',
          },
          {
            badge: 'MUD',
            name: 'Mud',
            color: '#b38353',
            cruise: '18 km/h',
            manual: '40 km/h',
            traits: 'High articulation & aggressive mud clearing for rutted tracks',
          },
          {
            badge: 'SAND',
            name: 'Sand',
            color: '#f59e0b',
            cruise: '42 km/h',
            manual: '78 km/h',
            traits: 'Peak dune momentum with 2.35x desert sand rooster tails',
          },
          {
            badge: 'ROCK',
            name: 'Rock',
            color: '#6eb5a0',
            cruise: '9 km/h',
            manual: '23 km/h',
            traits: '1.95x crawl travel & 1.74x articulation for technical climbs',
          },
        ],
        dadaoAssistTitle: 'JMC Dadao Off-Road Assists',
        crawlDesc:
          'Crawl Control: maintains steady ultra-low autonomous speed over dunes and rocks, exits Camp automatically, and illuminates the CRAWL telemetry badge.',
        tankTurnDesc:
          'Tank Turn: locks the inner rear wheel during low-speed steering to pivot tightly in narrow clearings, showing the TANK telemetry badge.',
        dadaoFactoryTitle: 'JMC Dadao Explorer · Factory Powertrain & Chassis',
        dadaoFactoryPowertrain:
          'Powertrain: 2.5T diesel (157 kW / 510 N·m, stronger low-end shove and a deeper note) or 2.3T gasoline (190 kW / 450 N·m, brisker at speed), both paired with the ZF 8AT.',
        dadaoFactoryDamper:
          'K-Man 8-stage nitrogen dampers: Comfort / Overland / Extreme Lift presets for city roads, all-terrain travel, and maximum off-road ride height.',
        dadaoFactoryKit:
          'Factory kit: modular Dadao Mobox enclosed bed (swap back to the roll-bar open bed), tailgate drawers with 220V bed power, and the raised snorkel (900 mm wading depth).',
        manualCollisionTitle: 'Manual Driving & Obstacle Collision Physics',
        manualCollisionBody:
          'Select Drive → Manual and use WASD / Arrow keys to venture off-trail across dunes, forest ridges, and snowfields. Contact with rocks, trees, cacti, mesas, or brush triggers bounce response, burst VFX, collision audio, and a live impact meter.',
        manualTouchNote:
          'Touch & Tablet: switch to Drive → Pad (or press V) for the left analog stick and right GAS / BRAKE / DRIFT / HORN controls.',
        campTitle: 'Camp Mode · Dadao Mobox & 220V Floodlight',
        campBroncoDesc:
          'Ford Bronco: Camp deploys the rooftop tent, awning, and stone campfire ring (Overland Camp Deployed).',
        campDadaoDesc:
          'JMC Dadao Explorer: switch Mobox / Roll Bar and Tailgate drawers independently in the Build tab, or hit Camp for the bed-top tent, 220V external power floodlight, and campfire.',
        campRoofNote:
          'Note: Bronco Camp automatically re-attaches the hardtop roof; enabling Dadao Crawl Control automatically stows Camp to resume driving.',
      },
      recipes: [
        {
          title: 'Alpine Snow Mobox Camp',
          tag: 'JMC Dadao',
          steps: [
            'Switch to JMC Dadao, then pick the Snow terrain and Sunset or Night time in the World tab',
            'In the Build tab fit the Dadao Mobox, open the Tailgate drawers, and pick Shining Silver or Quicksand Brown paint',
            'Tap Camp on the floating bottom quick bar with Weather, Lights, and Sound on to view the 220V floodlight in snowfall',
          ],
        },
        {
          title: 'Dadao Sand Run + Tank Turn',
          tag: 'ATS System',
          steps: [
            'Stay on JMC Dadao in the Desert terrain, switch Drive to Manual, and pick Chase camera',
            'Select ATS Sand to blast across dunes, then toggle Tank Turn to pivot tightly at low speed',
            'Enable Crawl Control over boulders and watch the top-right collision & assist telemetry',
          ],
        },
        {
          title: 'Open-Air Bronco Baja Drift',
          tag: 'G.O.A.T. Drive',
          steps: [
            'Pick Bronco with the Desert terrain, select Cyber Orange, and toggle Roof Off + Doors Off in the Build tab',
            'Switch Drive to Manual + G.O.A.T. Baja and turn on Sound for the V6 exhaust note',
            'Charge up side dunes with W, then hold Shift + A/D to drift and kick up desert plumes',
          ],
        },
        {
          title: 'Golden Sunset 21:9 Cinema Shot',
          tag: 'Photo Mode',
          steps: [
            'Trigger a Desert / Forest / Snow terrain morph from the World tab and hit Photo (C) on the floating bottom quick bar mid-transition',
            'Set Time to Sunset (18:12) in the World tab, customize an 8-char License Plate in the Build tab, and turn on Lights',
            'Press P to freeze motion, set FOV to 32°, pick 21:9 framing, and click Capture PNG',
          ],
        },
      ],
      footerPress: 'Press',
      footerOr: 'or',
      footerOpen: 'anytime ·',
      footerClose: 'to close',
      footerManual: 'Full manual available in USER_GUIDE.md',
    },
  },
};

export function getMessages(locale: Locale): I18nDict {
  return I18N[locale];
}
