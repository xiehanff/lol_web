import { SoundEngine } from './audio';
import { HudManager } from './hud';
import { InputController } from './input';
import { NetworkClient } from './network';
import { GameRenderer } from './renderer';
import './style.css';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const audio = new SoundEngine();
const renderer = new GameRenderer(canvas, audio);
const defaultWsUrl = NetworkClient.getDefaultUrl();

let input!: InputController;
let hud!: HudManager;

const net = new NetworkClient({
  onStatus: (status) => {
    hud.setConnectionStatus(status);
  },
  onPing: (ms) => {
    hud.setPing(ms);
  },
  onMessage: (msg) => {
    if (msg.type === 'welcome') {
      renderer.localPlayerId = msg.playerId;
      renderer.map = msg.mapConfig;
      hud.onWelcome(
        msg.playerId,
        msg.assignedColor,
        msg.availableColors,
        msg.lobbyPlayers,
        msg.usedColorIds
      );
      return;
    }
    if (msg.type === 'lobby_update') {
      hud.onLobbyUpdate(msg.players, msg.usedColorIds);
      return;
    }
    if (msg.type === 'joined') {
      renderer.localPlayerId = msg.playerId;
      renderer.localTeam = msg.team;
      input.inGame = true;
      hud.enterGame();
      return;
    }
    if (msg.type === 'kill_feed') {
      hud.addKillFeed(msg);
      return;
    }
    if (msg.type === 'snapshot') {
      renderer.onSnapshot(msg);
      const me = renderer.getLocalPlayer();
      hud.updateGameHud(msg, me);
    }
  },
});

input = new InputController(canvas, net, renderer, {
  onToggleScoreboard: (visible) => hud.setScoreboardVisible(visible),
  onCameraLockChange: (locked) => hud.setCamLocked(locked),
});

hud = new HudManager(hudRoot, defaultWsUrl, {
  onConnectUrl: (url) => net.connect(url),
  onSelectColor: (colorId) => net.send({ type: 'change_color', colorId }),
  onJoin: (data) => net.send({ type: 'join', ...data }),
  onSkillClick: (skill) => input.triggerSkill(skill),
  onLevelUp: (skill) => net.send({ type: 'level_up', skill }),
  onHoverSkillRange: (skill) => {
    renderer.hoveredSkill = skill;
  },
  onToggleMute: () => {
    audio.muted = !audio.muted;
    hud.setMuted(audio.muted);
  },
  onToggleCamLock: () => {
    renderer.camLocked = !renderer.camLocked;
    hud.setCamLocked(renderer.camLocked);
  },
  onRematch: () => net.send({ type: 'rematch' }),
});

renderer.resize();
window.addEventListener('resize', () => renderer.resize());

net.connect(defaultWsUrl);

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  renderer.render(dt, input.keysDown);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
