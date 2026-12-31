import { useEffect, useRef, useState } from 'react';
import { ArmorShopModal } from './components/ArmorShopModal';
import { AuthModal } from './components/AuthModal';
import { AwakeningModal } from './components/AwakeningModal';
import { BestiaryModal } from './components/BestiaryModal';
import { BlacksmithModal } from './components/BlacksmithModal';
import { ChangelogModal } from './components/ChangelogModal';
import { ClientDownloadModal } from './components/ClientDownloadModal';
import { ClientUpdateModal } from './components/ClientUpdateModal';
import { DailyCheckInModal } from './components/DailyCheckInModal';
import { DungeonModal } from './components/DungeonModal';
import { HUD } from './components/HUD';
import { InventoryModal } from './components/InventoryModal';
import { MainMenu } from './components/MainMenu';
import { PauseModal } from './components/PauseModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { QuestModal } from './components/QuestModal';
import { RoomLobbyModal } from './components/RoomLobbyModal';
import { SaveSlotModal } from './components/SaveSlotModal';
import { SettingsModal } from './components/SettingsModal';
import { ShopModal } from './components/ShopModal';
import { SocialModal } from './components/SocialModal';
import { TalentModal } from './components/TalentModal';
import { TradeModal } from './components/TradeModal';
import { UpgradeModal } from './components/UpgradeModal';
import { WorldMapModal } from './components/WorldMapModal';
import { GameEngine } from './engine/GameEngine';
import { TILE } from './engine/world';
import { subscribeAuth } from './firebase';
import {
  checkForNativeClientUpdate,
  type VersionManifest,
} from './services/appUpdate';
import {
  isCapacitorNativeShell,
  isNativeClientShell,
} from './services/platform';
import {
  CLASS_DEFS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_SETTINGS,
  expNeeded,
  getTimeOfDay,
  resolveWeatherForWorldAndTime,
} from './game/rules';
import type {
  AccountData,
  AuthUserInfo,
  ClassId,
  GameSettings,
  HudSnapshot,
  PartyState,
  PlayMode,
  SaveSlotId,
  SyncStatus,
  TalentId,
  TradeSession,
  WeatherKind,
} from './game/types';
import { useMobileControls } from './hooks/useMobileControls';
import { usePwaUpdate } from './hooks/usePwaUpdate';
import {
  getOrCreateOnlineDeviceUid,
  loadAndMergeCloudAccount,
  loadLocalAccount,
  loadOnlineRoomProfile,
  saveAccountSyncForUnload,
  saveLocalAccount,
  saveOnlineRoomProfile,
  syncAccountToCloud,
} from './services/cloudSave';
import {
  createEphemeralPlayerId,
  peerRoomClient,
  type PeerRoomRole,
  type RoomPlayerPayload,
} from './services/peerRoom';
import { configurePwaUpdateHandlers } from './services/pwaRegister';

type MenuSubModal = 'none' | 'slots' | 'room' | 'talents' | 'bestiary' | 'auth' | 'settings';

const GUEST_USER: AuthUserInfo = {
  uid: 'guest',
  email: null,
  displayName: '流浪冒险者',
  photoURL: null,
  emailVerified: false,
  isGuest: true,
};

const INITIAL_HUD: HudSnapshot = {
  started: false,
  paused: false,
  playMode: 'singleplayer',
  activeSlot: 'slot1',
  worldId: 'world1',
  worldName: '晨曦大陆',
  worldLevel: 1,
  breakthroughTier: 0,
  realmName: '凡胎初境',
  levelCap: 10,
  atLevelCap: false,
  worldDifficulty: 1,
  inWater: false,
  inSafeZone: true,
  classId: 'novice',
  awakened: false,
  hp: 105,
  maxHp: 105,
  shieldHp: 0,
  mp: 50,
  maxMp: 50,
  level: 1,
  exp: 0,
  expNeeded: expNeeded(1),
  atk: 8.5,
  def: 2.5,
  critChance: 10,
  critDmgMult: 1.75,
  critDisabled: false,
  attackSpeed: 100,
  mpRegen: 4.5,
  speed: 164,
  lifeOnKill: 0,
  gold: 0,
  potions: 2,
  potionCap: 5,
  kills: 0,
  soulStones: 0,
  cdBasic: 0,
  cdSkills: [0, 0, 0, 0],
  cdQ: 0,
  cdE: 0,
  cdC: 0,
  cdV: 0,
  skillLevels: [1, 1, 1, 1],
  cdDash: 0,
  cdPot: 0,
  dungeonFloor: null,
  dungeonMobsRemaining: 0,
  dungeonCleared: false,
  highestDungeonFloor: 0,
  boss: null,
  timeOfDay: getTimeOfDay(0),
  weather: resolveWeatherForWorldAndTime('world1', 0),
  comboCount: 0,
  comboTimerRatio: 0,
  nearInteract: null,
  nearSignpost: null,
  muted: false,
  showFps: DEFAULT_SETTINGS.showFps,
  fps: null,
  frameMs: null,
  graphicsPreset: DEFAULT_SETTINGS.graphicsPreset,
  rayTracingEnabled: DEFAULT_SETTINGS.rayTracingEnabled,
  portalWindowMode: DEFAULT_SETTINGS.portalWindowMode,
  targetPriority: DEFAULT_SETTINGS.targetPriority,
  autoAimEnabled: DEFAULT_SETTINGS.autoAimEnabled,
  keybindings: { ...DEFAULT_KEYBINDINGS },
  shopOpen: false,
  questOpen: false,
  inventoryOpen: false,
  talentOpen: false,
  bestiaryOpen: false,
  awakeningOpen: false,
  armorerOpen: false,
  blacksmithOpen: false,
  upgraderOpen: false,
  worldMapOpen: false,
  dungeonOpen: false,
  socialOpen: false,
  checkInOpen: false,
  dailyCheckIns: {},
  canClaimDailyCheckIn: false,
  shopPrices: {},
  armorStock: [],
  equipped: { weapon: null, armor: null, accessory: null },
  inventory: [],
  materials: {},
  skillBooks: [],
  activeQuest: null,
  completedQuestCount: 0,
  logs: [],
  toastMsg: null,
  hasSave: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const hitFlashRef = useRef<HTMLDivElement | null>(null);
  const hitFlashTimerRef = useRef<number | null>(null);

  const [playMode, setPlayMode] = useState<PlayMode>('singleplayer');
  const playModeRef = useRef<PlayMode>('singleplayer');

  const [user, setUser] = useState<AuthUserInfo>(GUEST_USER);
  const userRef = useRef<AuthUserInfo>(GUEST_USER);
  const [account, setAccount] = useState<AccountData>(() =>
    loadLocalAccount(GUEST_USER.uid, GUEST_USER.displayName, 'singleplayer')
  );
  const accountRef = useRef<AccountData>(account);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const cloudSyncSeqRef = useRef<number>(0);
  const [menuModal, setMenuModal] = useState<MenuSubModal>('none');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [bootError, setBootError] = useState<string | null>(null);

  // PeerJS Room multiplayer reactive state (isolated encrypted single profile)
  const onlineDeviceUidRef = useRef<string>(getOrCreateOnlineDeviceUid());
  const [roomConnected, setRoomConnected] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomRole, setRoomRole] = useState<PeerRoomRole>(null);
  const [roomMembers, setRoomMembers] = useState<RoomPlayerPayload[]>([]);
  const [roomParty, setRoomParty] = useState<PartyState | null>(null);
  const [activeTrade, setActiveTrade] = useState<TradeSession | null>(null);
  const activeTradeIdRef = useRef<string | null>(null);
  const [pendingTradeInvite, setPendingTradeInvite] = useState<{
    tradeId: string;
    fromUid: string;
    fromName: string;
  } | null>(null);
  const [onlineBanner, setOnlineBanner] = useState<{ level: 'ok' | 'warn'; text: string } | null>(null);
  const onlineBannerTimerRef = useRef<number | null>(null);

  // Cross-platform client download, changelog & native-only update check state
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<VersionManifest | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckFeedback, setUpdateCheckFeedback] = useState<string | null>(null);
  const dismissedUpdateVersionRef = useRef<string | null>(null);
  const lastUpdateCheckAtRef = useRef<number>(0);

  const pwaUpdate = usePwaUpdate();
  const hudStartedRef = useRef<boolean>(false);

  const {
    isCompactViewport,
    isPortrait,
    viewportW,
    viewportH,
    touchMode,
    setTouchMode,
    showTouchControls,
  } = useMobileControls();

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  useEffect(() => {
    playModeRef.current = playMode;
  }, [playMode]);

  const showOnlineNotice = (level: 'ok' | 'warn', text: string) => {
    setOnlineBanner({ level, text });
    if (onlineBannerTimerRef.current !== null) {
      window.clearTimeout(onlineBannerTimerRef.current);
    }
    onlineBannerTimerRef.current = window.setTimeout(() => {
      setOnlineBanner(null);
    }, 2800);
  };

  const syncSingleplayerCloud = async (
    targetAccount: AccountData,
    targetUser: AuthUserInfo,
    notifyOnError = false
  ): Promise<SyncStatus> => {
    const seq = ++cloudSyncSeqRef.current;
    setSyncStatus('syncing');
    try {
      const nextStatus = await syncAccountToCloud(targetAccount, targetUser);
      if (cloudSyncSeqRef.current === seq && playModeRef.current === 'singleplayer') {
        setSyncStatus(nextStatus);
      }
      if (notifyOnError && nextStatus === 'error') {
        showOnlineNotice('warn', '云端同步未完成，当前进度已安全保存在本地');
      }
      return nextStatus;
    } catch (error) {
      console.warn('[CloudSync] 云端存档同步异常，已安全回退为本地保护模式:', error);
      if (cloudSyncSeqRef.current === seq && playModeRef.current === 'singleplayer') {
        setSyncStatus('error');
      }
      if (notifyOnError) {
        showOnlineNotice('warn', '云端同步异常，当前进度已安全保存在本地');
      }
      return 'error';
    }
  };

  // Mount Canvas 2D GameEngine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const initialAcc = loadLocalAccount(GUEST_USER.uid, GUEST_USER.displayName, 'singleplayer');
      const engine = new GameEngine(canvas, {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onAccountChange: (nextAccount, shouldCloudSync) => {
          accountRef.current = nextAccount;
          setAccount(nextAccount);
          const isOnline = nextAccount.mode === 'online' || playModeRef.current === 'online';
          if (isOnline) {
            const curUser = userRef.current;
            const onlineUid = curUser.isGuest ? onlineDeviceUidRef.current : curUser.uid;
            const onlineAcc: AccountData = { ...nextAccount, uid: onlineUid, mode: 'online' };
            // Synchronously write pending recovery snapshot first in case browser closes mid-encryption
            saveAccountSyncForUnload(onlineAcc);
            void saveOnlineRoomProfile(onlineAcc)
              .then((res) => {
                if (playModeRef.current === 'online') {
                  setSyncStatus(res.status);
                }
              })
              .catch((error) => {
                console.warn('[CloudSync] 联机加密档案自动保存异常，已保留本地恢复快照:', error);
                if (playModeRef.current === 'online') {
                  setSyncStatus('error');
                }
              });
            return;
          }

          saveAccountSyncForUnload({ ...nextAccount, mode: 'singleplayer' });
          const curUser = userRef.current;
          if (shouldCloudSync && !curUser.isGuest) {
            void syncSingleplayerCloud(nextAccount, curUser, false);
          }
        },
        onHitFlash: (color, opacity) => {
          const el = hitFlashRef.current;
          if (!el) return;
          el.style.background = color;
          el.style.opacity = String(opacity);
          if (hitFlashTimerRef.current !== null) {
            window.clearTimeout(hitFlashTimerRef.current);
          }
          hitFlashTimerRef.current = window.setTimeout(() => {
            if (hitFlashRef.current) hitFlashRef.current.style.opacity = '0';
          }, 90);
        },
      });

      engineRef.current = engine;
      if (threeMountRef.current) {
        engine.setThreeMount(threeMountRef.current);
      }
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';
      const qClass = params.get('class') as ClassId | null;
      const startClass: ClassId = qClass && qClass in CLASS_DEFS ? qClass : 'novice';
      engine.mount(initialAcc, autostart ? startClass : undefined);
      const qTod = params.get('tod');
      if (autostart && qTod !== null) {
        const todNum = Number(qTod);
        if (Number.isFinite(todNum)) {
          engine.setCycleProgress(todNum);
        }
      }
      const qWeather = params.get('weather') as WeatherKind | null;
      if (autostart && qWeather) {
        engine.setWeatherOverride(qWeather);
      }

      return () => {
        if (hitFlashTimerRef.current !== null) {
          window.clearTimeout(hitFlashTimerRef.current);
        }
        if (onlineBannerTimerRef.current !== null) {
          window.clearTimeout(onlineBannerTimerRef.current);
        }
        engine.destroy();
        engineRef.current = null;
      };
    } catch (err) {
      setBootError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Sync hud.started to ref and register safe PWA save-preserving reload hooks
  useEffect(() => {
    hudStartedRef.current = hud.started;
  }, [hud.started]);

  useEffect(() => {
    return configurePwaUpdateHandlers({
      onBeforeReload: () => {
        const engine = engineRef.current;
        if (engine && hudStartedRef.current) {
          engine.saveCurrentSlot(true, false);
          return;
        }
        const curMode = playModeRef.current;
        const curUser = userRef.current;
        const resolvedUid =
          curMode === 'online'
            ? curUser.isGuest
              ? onlineDeviceUidRef.current
              : curUser.uid
            : accountRef.current.uid;
        saveAccountSyncForUnload({
          ...accountRef.current,
          uid: resolvedUid,
          mode: curMode,
        });
      },
      canAutoReload: () => !hudStartedRef.current,
    });
  }, []);

  // Emergency synchronous flush on unexpected tab close, refresh, or mobile backgrounding
  useEffect(() => {
    const flushOnUnload = () => {
      const engine = engineRef.current;
      if (engine && hud.started) {
        engine.saveCurrentSlot(true, false);
        return;
      }
      const curMode = playModeRef.current;
      const curUser = userRef.current;
      const resolvedUid =
        curMode === 'online'
          ? curUser.isGuest
            ? onlineDeviceUidRef.current
            : curUser.uid
          : accountRef.current.uid;
      saveAccountSyncForUnload({
        ...accountRef.current,
        uid: resolvedUid,
        mode: curMode,
      });
    };
    window.addEventListener('pagehide', flushOnUnload);
    window.addEventListener('beforeunload', flushOnUnload);
    return () => {
      window.removeEventListener('pagehide', flushOnUnload);
      window.removeEventListener('beforeunload', flushOnUnload);
    };
  }, [hud.started]);

  // 严格边界：仅在原生客户端外壳（Windows EXE / Linux / Android APK）启动与切回前台时检测版本更新；
  // 普通浏览器网页端与 PWA 绝不触发客户端更新提示弹窗。
  useEffect(() => {
    if (!isNativeClientShell()) return;

    let active = true;
    let capHandle: { remove: () => Promise<void> } | null = null;

    const runCheck = async (force = false) => {
      if (!active) return;
      const now = Date.now();
      if (!force && now - lastUpdateCheckAtRef.current < 60_000) return;
      lastUpdateCheckAtRef.current = now;

      const manifest = await checkForNativeClientUpdate();
      if (!active || !manifest) return;
      if (dismissedUpdateVersionRef.current === manifest.version) return;
      setAvailableUpdate(manifest);
    };

    const startupTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 1200);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCheck(false);
      }
    };
    const onFocus = () => {
      void runCheck(false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    if (isCapacitorNativeShell()) {
      void import('@capacitor/app')
        .then(async ({ App: CapApp }) => {
          if (!active) return;
          const handle = await CapApp.addListener('appStateChange', ({ isActive }) => {
            if (isActive) {
              void runCheck(false);
            }
          });
          if (!active) {
            void handle.remove();
          } else {
            capHandle = handle;
          }
        })
        .catch(() => {
          // Ignore outside Capacitor Android runtime
        });
    }

    return () => {
      active = false;
      window.clearTimeout(startupTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      if (capHandle) {
        void capHandle.remove();
      }
    };
  }, []);

  // Subscribe to Firebase Authentication state
  useEffect(() => {
    let active = true;
    const unsub = subscribeAuth(async (fbUser) => {
      if (!active) return;
      const nextUser: AuthUserInfo = fbUser
        ? {
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName || fbUser.email?.split('@')[0] || '冒险者',
            photoURL: fbUser.photoURL,
            emailVerified: fbUser.emailVerified,
            isGuest: false,
          }
        : GUEST_USER;

      userRef.current = nextUser;
      setUser(nextUser);

      if (playModeRef.current === 'online') {
        // Keep active ephemeral room session completely untouched
        return;
      }

      if (!nextUser.isGuest) {
        const seq = ++cloudSyncSeqRef.current;
        setSyncStatus('syncing');
        try {
          const { account: merged, status } = await loadAndMergeCloudAccount(nextUser);
          if (!active || playModeRef.current !== 'singleplayer') return;
          setAccount(merged);
          if (cloudSyncSeqRef.current === seq) {
            setSyncStatus(status);
          }
          engineRef.current?.setPlayMode('singleplayer');
          engineRef.current?.setAccount(merged);
          engineRef.current?.setIdentity(merged.uid, merged.displayName);
        } catch (error) {
          console.warn('[CloudSync] 登录后云端存档读取异常，已自动回退本地存档:', error);
          if (!active || playModeRef.current !== 'singleplayer') return;
          const fallbackAcc = loadLocalAccount(nextUser.uid, nextUser.displayName, 'singleplayer');
          setAccount(fallbackAcc);
          if (cloudSyncSeqRef.current === seq) {
            setSyncStatus('error');
          }
          engineRef.current?.setPlayMode('singleplayer');
          engineRef.current?.setAccount(fallbackAcc);
          engineRef.current?.setIdentity(fallbackAcc.uid, fallbackAcc.displayName);
          showOnlineNotice('warn', '云端存档读取受限，已切换为本地离线存档继续游玩');
        }
      } else {
        cloudSyncSeqRef.current += 1;
        const guestAcc = loadLocalAccount(GUEST_USER.uid, GUEST_USER.displayName, 'singleplayer');
        setAccount(guestAcc);
        setSyncStatus('local');
        engineRef.current?.setPlayMode('singleplayer');
        engineRef.current?.setAccount(guestAcc);
        engineRef.current?.setIdentity(guestAcc.uid, guestAcc.displayName);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Subscribe to PeerJS Room Events
  useEffect(() => {
    const unsub = peerRoomClient.onEvent((ev) => {
      if (ev.type === 'connected') {
        setRoomConnected(ev.connected);
        setRoomRole(ev.role);
        setRoomCode(ev.roomCode);
      } else if (ev.type === 'members') {
        setRoomMembers(ev.members);
        engineRef.current?.setRoomMembers(ev.members);
      } else if (ev.type === 'party') {
        setRoomParty(ev.party);
        engineRef.current?.setMultiplayerState({ party: ev.party });
      } else if (ev.type === 'dungeon_enter') {
        engineRef.current?.joinLeaderDungeonFloor(ev.floor, ev.fromName);
        showOnlineNotice('ok', `🗼 队友【${ev.fromName}】开启了试炼之塔 ${ev.floor}F，已自动同步传送！`);
      } else if (ev.type === 'party_exp') {
        engineRef.current?.receivePartyExp(ev.exp, ev.fromName);
      } else if (ev.type === 'party_heal') {
        engineRef.current?.receivePartyHeal(ev.healHp, ev.shieldHp, ev.fromName);
      } else if (ev.type === 'party_quest_progress') {
        engineRef.current?.receivePartyQuestProgress(ev);
      } else if (ev.type === 'world_entities') {
        engineRef.current?.receiveWorldEntities(ev);
      } else if (ev.type === 'world_sync_req') {
        engineRef.current?.receiveWorldSyncRequest(ev.mapKey);
      } else if (ev.type === 'entity_hit') {
        engineRef.current?.receiveEntityHit(ev);
      } else if (ev.type === 'entity_damage') {
        engineRef.current?.receiveEntityDamage(ev);
      } else if (ev.type === 'world_action') {
        engineRef.current?.receiveWorldAction(ev);
      } else if (ev.type === 'player_vfx') {
        engineRef.current?.receivePlayerVfx(ev);
      } else if (ev.type === 'world_kill') {
        engineRef.current?.receiveWorldKill(ev);
      } else if (ev.type === 'trade_invite') {
        setPendingTradeInvite({
          tradeId: ev.tradeId,
          fromUid: ev.fromUid,
          fromName: ev.fromName,
        });
        showOnlineNotice('ok', `🤝 收到来自【${ev.fromName}】的面对面交易邀请`);
      } else if (ev.type === 'trade_state') {
        if (ev.trade.status === 'active') {
          const isNewSession = activeTradeIdRef.current !== ev.trade.id;
          activeTradeIdRef.current = ev.trade.id;
          setPendingTradeInvite(null);
          setActiveTrade(ev.trade);
          if (isNewSession) {
            engineRef.current?.closeAllModals();
            engineRef.current?.setTradeModalOpen(true);
          }
        } else {
          setPendingTradeInvite((prev) => (prev?.tradeId === ev.trade.id ? null : prev));
          if (activeTradeIdRef.current === ev.trade.id) {
            activeTradeIdRef.current = null;
            setActiveTrade(null);
            engineRef.current?.setTradeModalOpen(false);
          }
          if (ev.trade.status === 'cancelled') {
            showOnlineNotice('warn', '面对面交易已取消');
          }
        }
      } else if (ev.type === 'trade_executed') {
        engineRef.current?.applyExecutedTrade(ev.give, ev.receive, ev.peerName);
        activeTradeIdRef.current = null;
        setPendingTradeInvite(null);
        setActiveTrade(null);
        engineRef.current?.setTradeModalOpen(false);
      } else if (ev.type === 'room_closed') {
        setRoomConnected(false);
        setRoomRole(null);
        setRoomCode(null);
        setRoomMembers([]);
        setRoomParty(null);
        activeTradeIdRef.current = null;
        setActiveTrade(null);
        setPendingTradeInvite(null);
        engineRef.current?.setTradeModalOpen(false);
        engineRef.current?.setMultiplayerState({ party: null });
        engineRef.current?.setRoomMembers([]);
        engineRef.current?.returnToMainMenu();
        showOnlineNotice('warn', ev.reason);
      } else if (ev.type === 'left') {
        setRoomConnected(false);
        setRoomRole(null);
        setRoomCode(null);
        setRoomMembers([]);
        setRoomParty(null);
        activeTradeIdRef.current = null;
        setActiveTrade(null);
        setPendingTradeInvite(null);
        engineRef.current?.setTradeModalOpen(false);
        engineRef.current?.setMultiplayerState({ party: null });
        engineRef.current?.setRoomMembers([]);
      } else if (ev.type === 'notice') {
        showOnlineNotice(ev.level, ev.text);
      }
    });

    return () => {
      unsub();
      peerRoomClient.leaveRoom(true);
    };
  }, []);

  // Keep minimap canvas synced whenever gameplay HUD mounts, unmounts, or changes layout mode
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setMinimapCanvas(hud.started ? minimapRef.current : null);
    }
  }, [hud.started, showTouchControls, isPortrait, isCompactViewport]);

  // Pause background demo tour rendering when a main menu sub-modal covers the viewport
  useEffect(() => {
    engineRef.current?.setMenuModalPaused(!hud.started && menuModal !== 'none');
  }, [hud.started, menuModal]);

  // Sync mobile touch UI active state so GameEngine expands NPC proximity/tap tolerance cleanly
  useEffect(() => {
    engineRef.current?.setTouchUiActive(showTouchControls);
  }, [showTouchControls]);

  const handlePlayModeChange = async (nextMode: PlayMode) => {
    if (nextMode === playModeRef.current || hud.started) return;
    playModeRef.current = nextMode;
    setPlayMode(nextMode);
    setMenuModal('none');

    if (nextMode !== 'online') {
      peerRoomClient.leaveRoom(true);
      setRoomConnected(false);
      setRoomRole(null);
      setRoomCode(null);
      setRoomMembers([]);
      setRoomParty(null);
    }

    const curUser = userRef.current;
    if (nextMode === 'online') {
      cloudSyncSeqRef.current += 1;
      const onlineUid = curUser.isGuest ? onlineDeviceUidRef.current : curUser.uid;
      try {
        const loaded = await loadOnlineRoomProfile(onlineUid, curUser.displayName);
        if (playModeRef.current !== 'online') return;
        setAccount(loaded.account);
        setSyncStatus(loaded.status);
        engineRef.current?.setPlayMode('online');
        engineRef.current?.setAccount(loaded.account);
        engineRef.current?.setIdentity(loaded.account.uid, loaded.account.displayName);
      } catch (error) {
        console.warn('[CloudSync] 联机档案加载异常，已创建安全离线配置:', error);
        if (playModeRef.current !== 'online') return;
        setSyncStatus('error');
        showOnlineNotice('warn', '联机档案读取异常，已启用本地安全模式');
      }
    } else {
      let spAcc: AccountData;
      let spStatus: SyncStatus = 'local';
      const seq = ++cloudSyncSeqRef.current;
      if (curUser.isGuest) {
        spAcc = loadLocalAccount(GUEST_USER.uid, GUEST_USER.displayName, 'singleplayer');
      } else {
        setSyncStatus('syncing');
        try {
          const res = await loadAndMergeCloudAccount(curUser);
          spAcc = res.account;
          spStatus = res.status;
        } catch (error) {
          console.warn('[CloudSync] 切换单机模式拉取云端存档失败，已回退本地存档:', error);
          spAcc = loadLocalAccount(curUser.uid, curUser.displayName, 'singleplayer');
          spStatus = 'error';
          showOnlineNotice('warn', '云端存档同步异常，已安全切换为本地离线存档');
        }
      }
      if (playModeRef.current !== 'singleplayer') return;
      setAccount(spAcc);
      if (cloudSyncSeqRef.current === seq) {
        setSyncStatus(spStatus);
      }
      engineRef.current?.setPlayMode('singleplayer');
      engineRef.current?.setAccount(spAcc);
      engineRef.current?.setIdentity(spAcc.uid, spAcc.displayName);
    }
  };

  const handleCreateRoom = async (params: {
    playerName: string;
    password: string;
  }) => {
    const curUser = userRef.current;
    const onlineUid = curUser.isGuest ? onlineDeviceUidRef.current : curUser.uid;
    const loaded = await loadOnlineRoomProfile(onlineUid, params.playerName);
    const existingSlot = loaded.account.slots.slot1;
    const startClass: ClassId = existingSlot?.classId ?? 'novice';
    const cls = CLASS_DEFS[startClass] ?? CLASS_DEFS.novice;
    const sessionUid = createEphemeralPlayerId();
    const spawnX = existingSlot?.player?.x ?? 105 * TILE + TILE / 2;
    const spawnY = existingSlot?.player?.y ?? 105 * TILE + TILE / 2;

    const initialPayload: RoomPlayerPayload = {
      id: sessionUid,
      name: params.playerName,
      classType: startClass,
      worldId: existingSlot?.worldId === 'dungeon' ? 'grand_city' : (existingSlot?.worldId ?? 'world1'),
      dungeonFloor: null,
      level: existingSlot?.level ?? 1,
      x: spawnX,
      y: spawnY,
      facingAng: Math.PI / 2,
      hp: existingSlot?.player?.hp ?? cls.baseHp,
      maxHp: existingSlot?.player?.baseMaxHp ?? cls.baseHp,
      isAttacking: false,
    };

    const res = await peerRoomClient.createRoom({
      password: params.password,
      player: initialPayload,
    });
    if (!res.ok || !res.roomCode) {
      return { ok: false, error: res.error || '创建房间失败' };
    }

    const roomAcc: AccountData = {
      ...loaded.account,
      uid: onlineUid,
      displayName: params.playerName,
      mode: 'online',
    };
    playModeRef.current = 'online';
    setPlayMode('online');
    setAccount(roomAcc);
    setMenuModal('none');
    setRoomParty(null);

    engineRef.current?.setPlayMode('online');
    engineRef.current?.setAccount(roomAcc);
    engineRef.current?.setIdentity(sessionUid, params.playerName);
    if (existingSlot && engineRef.current?.loadGameFromSlot('slot1')) {
      showOnlineNotice(
        'ok',
        `房间 ${res.roomCode} 创建成功！已读取 Lv.${existingSlot.level} ${cls.name} 联机档案`
      );
    } else {
      engineRef.current?.startNewGame('novice', 'slot1');
      showOnlineNotice(
        'ok',
        `房间 ${res.roomCode} 创建成功！已创建【见习旅者】唯一联机角色`
      );
    }
    engineRef.current?.setRoomMembers(peerRoomClient.getMembers());
    engineRef.current?.syncOnlineWorldStateAfterRoomJoin();
    return { ok: true, roomCode: res.roomCode };
  };

  const handleJoinRoom = async (params: {
    playerName: string;
    roomCode: string;
    password: string;
  }) => {
    const curUser = userRef.current;
    const onlineUid = curUser.isGuest ? onlineDeviceUidRef.current : curUser.uid;
    const loaded = await loadOnlineRoomProfile(onlineUid, params.playerName);
    const existingSlot = loaded.account.slots.slot1;
    const startClass: ClassId = existingSlot?.classId ?? 'novice';
    const cls = CLASS_DEFS[startClass] ?? CLASS_DEFS.novice;
    const sessionUid = createEphemeralPlayerId();
    const spawnX = existingSlot?.player?.x ?? 105 * TILE + TILE / 2;
    const spawnY = existingSlot?.player?.y ?? 105 * TILE + TILE / 2;

    const initialPayload: RoomPlayerPayload = {
      id: sessionUid,
      name: params.playerName,
      classType: startClass,
      worldId: existingSlot?.worldId === 'dungeon' ? 'grand_city' : (existingSlot?.worldId ?? 'world1'),
      dungeonFloor: null,
      level: existingSlot?.level ?? 1,
      x: spawnX,
      y: spawnY,
      facingAng: Math.PI / 2,
      hp: existingSlot?.player?.hp ?? cls.baseHp,
      maxHp: existingSlot?.player?.baseMaxHp ?? cls.baseHp,
      isAttacking: false,
    };

    const res = await peerRoomClient.joinRoom({
      roomCode: params.roomCode,
      password: params.password,
      player: initialPayload,
    });
    if (!res.ok) {
      return { ok: false, error: res.error || '加入房间失败' };
    }

    const assignedId = peerRoomClient.getSelfId() || sessionUid;
    const roomAcc: AccountData = {
      ...loaded.account,
      uid: onlineUid,
      displayName: params.playerName,
      mode: 'online',
    };
    playModeRef.current = 'online';
    setPlayMode('online');
    setAccount(roomAcc);
    setMenuModal('none');
    setRoomParty(res.party ?? null);

    engineRef.current?.setPlayMode('online');
    engineRef.current?.setAccount(roomAcc);
    engineRef.current?.setIdentity(assignedId, params.playerName);
    if (existingSlot && engineRef.current?.loadGameFromSlot('slot1')) {
      showOnlineNotice(
        'ok',
        `已加入房间 ${res.roomCode}，同步载入 Lv.${existingSlot.level} ${cls.name}`
      );
    } else {
      engineRef.current?.startNewGame('novice', 'slot1');
      showOnlineNotice('ok', `已加入房间 ${res.roomCode}，已开启【见习旅者】联机档案`);
    }
    engineRef.current?.setMultiplayerState({ party: res.party ?? null });
    engineRef.current?.setRoomMembers(res.members ?? peerRoomClient.getMembers());
    engineRef.current?.syncOnlineWorldStateAfterRoomJoin();
    return { ok: true, roomCode: res.roomCode };
  };

  const handleLeaveRoomAndReturn = () => {
    setMenuModal('none');
    activeTradeIdRef.current = null;
    setActiveTrade(null);
    setPendingTradeInvite(null);
    engineRef.current?.setTradeModalOpen(false);
    engineRef.current?.returnToMainMenu();
    peerRoomClient.leaveRoom();
    setRoomConnected(false);
    setRoomRole(null);
    setRoomCode(null);
    setRoomMembers([]);
    setRoomParty(null);
  };

  const handleStartNewSlot = (slotId: SaveSlotId, classId: ClassId) => {
    if (playModeRef.current === 'online') {
      setMenuModal('room');
      return;
    }
    setMenuModal('none');
    engineRef.current?.setPlayMode('singleplayer');
    engineRef.current?.setIdentity(account.uid, account.displayName);
    engineRef.current?.startNewGame(classId, slotId);
  };

  const handleLoadSlot = (slotId: SaveSlotId) => {
    if (playModeRef.current === 'online') {
      setMenuModal('room');
      return;
    }
    engineRef.current?.setPlayMode('singleplayer');
    engineRef.current?.setIdentity(account.uid, account.displayName);
    const ok = engineRef.current?.loadGameFromSlot(slotId);
    if (ok) {
      setMenuModal('none');
    }
  };

  const handleDeleteSlot = (slotId: SaveSlotId) => {
    if (playModeRef.current === 'online') return;
    engineRef.current?.deleteSlot(slotId);
  };

  const handleUpgradeTalent = (talentId: TalentId) => {
    engineRef.current?.upgradeTalent(talentId);
  };

  const handleSettingsChange = (next: GameSettings) => {
    engineRef.current?.updateSettings(next);
  };

  const handleForceSync = async () => {
    if (playModeRef.current === 'online') return;
    const latest = engineRef.current?.getAccount() ?? account;
    if (userRef.current.isGuest) return;
    await syncSingleplayerCloud(latest, userRef.current, true);
  };

  const handleSaveAndSyncInPause = async () => {
    engineRef.current?.saveCurrentSlot(false, true);
    const latest = engineRef.current?.getAccount();
    if (!latest) return;
    if (playModeRef.current === 'online') {
      const curUser = userRef.current;
      const onlineUid = curUser.isGuest ? onlineDeviceUidRef.current : curUser.uid;
      try {
        const res = await saveOnlineRoomProfile({ ...latest, uid: onlineUid, mode: 'online' });
        if (playModeRef.current === 'online') {
          setSyncStatus(res.status);
        }
      } catch (error) {
        console.warn('[CloudSync] 暂停保存联机加密档案异常，已保留恢复快照:', error);
        if (playModeRef.current === 'online') {
          setSyncStatus('error');
        }
        showOnlineNotice('warn', '联机档案加密保存异常，已写入本地恢复快照');
      }
      return;
    }
    if (!userRef.current.isGuest) {
      await syncSingleplayerCloud(latest, userRef.current, true);
    }
  };

  const handleManualUpdateCheck = async () => {
    if (!isNativeClientShell()) return;
    setCheckingUpdate(true);
    setUpdateCheckFeedback(null);
    const manifest = await checkForNativeClientUpdate();
    setCheckingUpdate(false);
    if (manifest) {
      dismissedUpdateVersionRef.current = null;
      setAvailableUpdate(manifest);
      setUpdateCheckFeedback(`发现新版本 ${manifest.tag}！`);
    } else {
      setUpdateCheckFeedback('当前已是最新版本（离线时已自动跳过网络检测）。');
    }
  };

  const modalCoveringScreen =
    hud.shopOpen ||
    hud.questOpen ||
    hud.inventoryOpen ||
    hud.talentOpen ||
    hud.bestiaryOpen ||
    hud.awakeningOpen ||
    hud.armorerOpen ||
    hud.blacksmithOpen ||
    hud.upgraderOpen ||
    hud.worldMapOpen ||
    hud.dungeonOpen ||
    hud.socialOpen ||
    hud.checkInOpen ||
    Boolean(activeTrade);

  const androidBackStateRef = useRef({
    started: hud.started,
    paused: hud.paused,
    modalCoveringScreen,
    menuModal,
    activeTradeId: activeTrade?.id ?? null,
    pendingTradeInviteId: pendingTradeInvite?.tradeId ?? null,
    downloadOpen,
    changelogOpen,
    availableUpdateVersion: availableUpdate?.version ?? null,
  });
  androidBackStateRef.current = {
    started: hud.started,
    paused: hud.paused,
    modalCoveringScreen,
    menuModal,
    activeTradeId: activeTrade?.id ?? null,
    pendingTradeInviteId: pendingTradeInvite?.tradeId ?? null,
    downloadOpen,
    changelogOpen,
    availableUpdateVersion: availableUpdate?.version ?? null,
  };

  // Intercept Capacitor Android hardware/gesture Back button to close modals or pause gameplay before exiting
  useEffect(() => {
    if (!isCapacitorNativeShell()) return;
    let active = true;
    let backHandle: { remove: () => Promise<void> } | null = null;

    void import('@capacitor/app')
      .then(async ({ App: CapApp }) => {
        if (!active) return;
        const handle = await CapApp.addListener('backButton', () => {
          const s = androidBackStateRef.current;
          if (s.availableUpdateVersion) {
            dismissedUpdateVersionRef.current = s.availableUpdateVersion;
            setAvailableUpdate(null);
            return;
          }
          if (s.changelogOpen) {
            setChangelogOpen(false);
            return;
          }
          if (s.downloadOpen) {
            setDownloadOpen(false);
            return;
          }
          if (s.started) {
            if (s.activeTradeId) {
              peerRoomClient.cancelTrade(s.activeTradeId);
              activeTradeIdRef.current = null;
              setActiveTrade(null);
              engineRef.current?.setTradeModalOpen(false);
              return;
            }
            if (s.modalCoveringScreen) {
              engineRef.current?.closeAllModals();
              return;
            }
            if (s.pendingTradeInviteId) {
              peerRoomClient.declineTrade(s.pendingTradeInviteId);
              setPendingTradeInvite(null);
              return;
            }
            if (s.paused) {
              engineRef.current?.setPaused(false);
              return;
            }
            engineRef.current?.setPaused(true);
            return;
          }
          if (s.menuModal !== 'none') {
            setMenuModal('none');
            return;
          }
          void CapApp.exitApp();
        });
        if (!active) {
          void handle.remove();
        } else {
          backHandle = handle;
        }
      })
      .catch(() => {
        // Ignore outside Capacitor runtime
      });

    return () => {
      active = false;
      if (backHandle) {
        void backHandle.remove();
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070b10]">
      <div
        ref={threeMountRef}
        data-testid="three-stage-mount"
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none"
      />
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="relative z-[1] block w-full h-full cursor-crosshair"
      />

      {/* Main Menu Lobby over live Canvas world */}
      {!hud.started && (
        <>
          <MainMenu
            account={account}
            user={user}
            syncStatus={syncStatus}
            playMode={playMode}
            onlineConnected={roomConnected}
            subModalOpen={menuModal !== 'none' || downloadOpen || changelogOpen || Boolean(availableUpdate)}
            onPlayModeChange={(m) => {
              void handlePlayModeChange(m);
            }}
            onOpenSaveSlots={() =>
              setMenuModal(playMode === 'online' ? 'room' : 'slots')
            }
            onOpenTalents={() => setMenuModal('talents')}
            onOpenBestiary={() => setMenuModal('bestiary')}
            onOpenAuth={() => setMenuModal('auth')}
            onOpenSettings={() => {
              setUpdateCheckFeedback(null);
              setMenuModal('settings');
            }}
            onOpenDownload={() => setDownloadOpen(true)}
            onOpenChangelog={() => setChangelogOpen(true)}
          />

          {menuModal === 'slots' && (
            <SaveSlotModal
              account={account}
              playMode={playMode}
              onLoadSlot={handleLoadSlot}
              onStartNewSlot={handleStartNewSlot}
              onDeleteSlot={handleDeleteSlot}
              onClose={() => setMenuModal('none')}
            />
          )}

          {menuModal === 'room' && (
            <RoomLobbyModal
              defaultName={account.displayName}
              existingSlot={account.slots.slot1}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              onClose={() => setMenuModal('none')}
            />
          )}

          {menuModal === 'talents' && (
            <TalentModal
              account={account}
              onUpgrade={handleUpgradeTalent}
              onClose={() => setMenuModal('none')}
            />
          )}

          {menuModal === 'bestiary' && (
            <BestiaryModal
              account={account}
              onClose={() => setMenuModal('none')}
            />
          )}

          {menuModal === 'auth' && (
            <AuthModal
              user={user}
              account={account}
              syncStatus={syncStatus}
              onForceSync={handleForceSync}
              onClose={() => setMenuModal('none')}
            />
          )}

          {menuModal === 'settings' && (
            <SettingsModal
              settings={account.settings}
              touchMode={touchMode}
              onTouchModeChange={setTouchMode}
              onChange={handleSettingsChange}
              onOpenDownload={() => setDownloadOpen(true)}
              onOpenChangelog={() => setChangelogOpen(true)}
              onCheckUpdate={() => void handleManualUpdateCheck()}
              checkingUpdate={checkingUpdate}
              updateCheckFeedback={updateCheckFeedback}
              onClose={() => setMenuModal('none')}
            />
          )}
        </>
      )}

      {/* Active Gameplay HUD + Mobile Virtual Joystick & Action Buttons */}
      {hud.started && (
        <HUD
          hud={hud}
          minimapRef={minimapRef}
          showTouchControls={showTouchControls}
          isCompactViewport={isCompactViewport}
          isPortrait={isPortrait}
          viewportW={viewportW}
          viewportH={viewportH}
          tradeOpen={Boolean(activeTrade)}
          onlineConnected={roomConnected}
          partyCount={roomParty ? roomParty.members.length : roomMembers.length}
          inParty={Boolean(roomParty && roomParty.members.length > 0)}
          roomCode={roomCode}
          roomRole={roomRole}
          onTriggerSkill={(slot, source) => engineRef.current?.triggerSkill(slot, source)}
          onJoystickVector={(x, y) => engineRef.current?.setJoystickVector(x, y)}
          onVirtualAttackHold={(held) => engineRef.current?.setVirtualAttackHold(held)}
          onToggleInventory={() => engineRef.current?.toggleInventory()}
          onOpenWorldMap={() => engineRef.current?.toggleWorldMap(true)}
          onOpenDungeon={() => engineRef.current?.openDungeonModal(true)}
          onEnterDungeonFloor={(floor) => engineRef.current?.enterDungeonFloor(floor)}
          onExitDungeon={() => engineRef.current?.exitDungeon()}
          onOpenSocial={() => engineRef.current?.openSocialModal(true)}
          onOpenCheckIn={() => engineRef.current?.openCheckInModal(true)}
          onInteract={() => engineRef.current?.interact()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onManualSave={() => engineRef.current?.saveCurrentSlot(false, true)}
          onOpenPause={() => engineRef.current?.setPaused(true)}
        />
      )}

      {/* In-Game Modals */}
      {hud.started && hud.shopOpen && (
        <ShopModal
          gold={hud.gold}
          prices={hud.shopPrices}
          onBuy={(item) => engineRef.current?.buyShopItem(item)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.questOpen && (
        <QuestModal
          worldId={hud.worldId}
          breakthroughTier={hud.breakthroughTier}
          level={hud.level}
          levelCap={hud.levelCap}
          atLevelCap={hud.atLevelCap}
          activeQuest={hud.activeQuest}
          completedQuestCount={hud.completedQuestCount}
          onAcceptQuest={(id) => engineRef.current?.acceptQuest(id)}
          onClaimReward={() => engineRef.current?.claimQuestReward()}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.inventoryOpen && (
        <InventoryModal
          hud={hud}
          onEquip={(id) => engineRef.current?.equipItem(id)}
          onUnequip={(slot) => engineRef.current?.unequipSlot(slot)}
          onSell={(id) => engineRef.current?.sellItem(id)}
          onSellJunk={(maxRarity) => engineRef.current?.sellJunkGearItems(maxRarity)}
          onAutoEquip={() => engineRef.current?.autoEquipBest()}
          onUseSkillBook={(bookId) => engineRef.current?.useSkillBook(bookId)}
          onSellSkillBook={(bookId) => engineRef.current?.sellSkillBook(bookId)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.awakeningOpen && (
        <AwakeningModal
          classId={hud.classId}
          awakened={hud.awakened}
          level={hud.level}
          kills={hud.kills}
          soulStones={hud.soulStones}
          onAwaken={(cid) => engineRef.current?.awakenClass(cid)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.armorerOpen && (
        <ArmorShopModal
          gold={hud.gold}
          classId={hud.classId}
          stock={hud.armorStock}
          onBuy={(id) => engineRef.current?.buyArmorShopItem(id)}
          onRefresh={() => engineRef.current?.refreshArmorStock(false)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.blacksmithOpen && (
        <BlacksmithModal
          gold={hud.gold}
          classId={hud.classId}
          materials={hud.materials}
          onCraft={(rid) => engineRef.current?.craftRecipe(rid)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.upgraderOpen && (
        <UpgradeModal
          gold={hud.gold}
          equipped={hud.equipped}
          inventory={hud.inventory}
          materials={hud.materials}
          onUpgrade={(id, src) => engineRef.current?.upgradeGear(id, src)}
          onUpgradeBatch={(id, src, steps) =>
            engineRef.current?.upgradeGearBatchAction(id, src, steps)
          }
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.talentOpen && (
        <TalentModal
          account={account}
          onUpgrade={handleUpgradeTalent}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.bestiaryOpen && (
        <BestiaryModal
          account={account}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.worldMapOpen && engineRef.current && (
        <WorldMapModal
          snapshot={engineRef.current.getWorldMapState()}
          worldLevel={hud.worldLevel}
          worldDifficulty={hud.worldDifficulty}
          inSafeZone={hud.inSafeZone}
          playMode={playMode}
          onSwitchWorld={(target) => engineRef.current?.switchWorld(target)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.dungeonOpen && (
        <DungeonModal
          playMode={playMode}
          party={roomParty}
          roomMemberCount={roomMembers.length}
          currentFloor={hud.dungeonFloor}
          highestFloor={hud.highestDungeonFloor}
          playerLevel={hud.level}
          inDungeon={hud.worldId === 'dungeon'}
          dungeonCleared={hud.dungeonCleared}
          onEnterFloor={(floor) => engineRef.current?.enterDungeonFloor(floor)}
          onExitDungeon={() => engineRef.current?.exitDungeon()}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.socialOpen && (
        <SocialModal
          playMode={playMode}
          selfUid={peerRoomClient.getSelfId() || account.uid}
          connected={roomConnected}
          roomCode={roomCode}
          roomRole={roomRole}
          roomMembers={roomMembers}
          party={roomParty}
          inDungeon={hud.worldId === 'dungeon'}
          dungeonFloor={hud.dungeonFloor}
          onCreateParty={() => peerRoomClient.createParty(35)}
          onJoinParty={() => peerRoomClient.joinParty()}
          onLeaveParty={() => peerRoomClient.leaveParty()}
          onSetExpShare={(ratio) => peerRoomClient.setPartyExpShare(ratio)}
          onRequestTrade={(targetUid) => peerRoomClient.requestTrade(targetUid)}
          onOpenDungeon={() => engineRef.current?.openDungeonModal(true)}
          onLeaveRoom={handleLeaveRoomAndReturn}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && activeTrade && engineRef.current && (
        <TradeModal
          trade={activeTrade}
          selfUid={peerRoomClient.getSelfId() || account.uid}
          inventoryPool={engineRef.current.getTradeInventoryPool()}
          onUpdateOffer={(partial) => peerRoomClient.updateTradeOffer(activeTrade.id, partial)}
          onToggleLock={() => peerRoomClient.toggleTradeLock(activeTrade.id)}
          onConfirm={() => peerRoomClient.confirmTrade(activeTrade.id)}
          onCancel={() => {
            peerRoomClient.cancelTrade(activeTrade.id);
            activeTradeIdRef.current = null;
            setActiveTrade(null);
            engineRef.current?.setTradeModalOpen(false);
          }}
        />
      )}

      {hud.started && pendingTradeInvite && !activeTrade && (
        <div
          data-testid="trade-invite-card"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-sm rounded-xl border-2 border-amber-400/75 bg-[#101927]/96 px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-amber-200 truncate">
              🤝 交易邀请 · {pendingTradeInvite.fromName}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              请求与你开启面对面安全交易
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="accept-trade-invite-btn"
              onClick={() => {
                peerRoomClient.acceptTrade(pendingTradeInvite.tradeId);
                setPendingTradeInvite(null);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
            >
              接受
            </button>
            <button
              type="button"
              data-testid="decline-trade-invite-btn"
              onClick={() => {
                peerRoomClient.declineTrade(pendingTradeInvite.tradeId);
                setPendingTradeInvite(null);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              婉拒
            </button>
          </div>
        </div>
      )}

      {hud.started && hud.playMode === 'singleplayer' && hud.checkInOpen && (
        <DailyCheckInModal
          playMode={playMode}
          worldId={hud.worldId}
          dailyCheckIns={hud.dailyCheckIns}
          potions={hud.potions}
          potionCap={hud.potionCap}
          playerLevel={hud.level}
          expForNextLevel={hud.expNeeded}
          onClaim={() => engineRef.current?.claimDailyCheckIn()}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}

      {hud.started && hud.paused && !modalCoveringScreen && (
        <PauseModal
          syncStatus={syncStatus}
          playMode={playMode}
          roomCode={roomCode}
          settings={account.settings}
          touchMode={touchMode}
          onTouchModeChange={setTouchMode}
          onSettingsChange={handleSettingsChange}
          onOpenDownload={() => setDownloadOpen(true)}
          onOpenChangelog={() => setChangelogOpen(true)}
          onCheckUpdate={() => void handleManualUpdateCheck()}
          checkingUpdate={checkingUpdate}
          updateCheckFeedback={updateCheckFeedback}
          onResume={() => engineRef.current?.setPaused(false)}
          onSaveAndSync={handleSaveAndSyncInPause}
          onOpenTalents={() => engineRef.current?.openTalentModal(true)}
          onOpenBestiary={() => engineRef.current?.openBestiaryModal(true)}
          onReturnToMenu={handleLeaveRoomAndReturn}
        />
      )}

      {/* Room Event Notice Toast */}
      {onlineBanner && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 w-[92vw] max-w-md pointer-events-none">
          <div
            data-testid="online-banner"
            className={`pointer-events-auto px-4 py-2 rounded-xl border text-xs font-bold shadow-xl ${
              onlineBanner.level === 'warn'
                ? 'bg-rose-950/95 border-rose-400/70 text-rose-100'
                : 'bg-cyan-950/95 border-cyan-400/70 text-cyan-100'
            }`}
          >
            {onlineBanner.text}
          </div>
        </div>
      )}

      <div
        ref={hitFlashRef}
        className="fixed inset-0 pointer-events-none opacity-0 transition-opacity duration-200 z-20"
      />

      {downloadOpen && (
        <ClientDownloadModal
          onOpenChangelog={() => setChangelogOpen(true)}
          onClose={() => setDownloadOpen(false)}
        />
      )}

      {changelogOpen && (
        <ChangelogModal onClose={() => setChangelogOpen(false)} />
      )}

      {availableUpdate && isNativeClientShell() && (
        <ClientUpdateModal
          manifest={availableUpdate}
          onOpenHistory={() => setChangelogOpen(true)}
          onDismiss={() => {
            dismissedUpdateVersionRef.current = availableUpdate.version;
            setAvailableUpdate(null);
          }}
        />
      )}

      {!isNativeClientShell() && pwaUpdate.needReload && !pwaUpdate.bannerDismissed && (
        <div
          data-testid="pwa-update-ready-banner"
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[68] w-[92vw] max-w-md rounded-xl border border-emerald-400/65 bg-[#0c1a1c]/96 px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2.5"
        >
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-emerald-200 truncate">
              ✨ 发现新版资源已就绪{pwaUpdate.remoteVersion ? ` (v${pwaUpdate.remoteVersion})` : ''}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              当前进度已安全保存，重启即可切换至最新版本
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="pwa-banner-apply-btn"
              onClick={pwaUpdate.applyUpdateNow}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black cursor-pointer"
            >
              立即更新
            </button>
            <button
              type="button"
              data-testid="pwa-banner-dismiss-btn"
              onClick={pwaUpdate.dismissUpdateBanner}
              className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              稍后
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />

      {bootError && (
        <div className="fixed left-0 right-0 bottom-0 z-50 bg-red-950/95 text-red-200 font-mono text-xs p-3">
          运行错误: {bootError}
        </div>
      )}
    </div>
  );
}
