import Phaser from 'phaser';
import { Client, Room } from '@colyseus/sdk';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/gameConfig';
import { getWebSocketUrl } from '../utils/serverUrl';

const PHASE_LABELS: Record<string, string> = {
  waiting: 'Ожидание игроков (лобби)',
  item_reveal: 'Показ лота раунда',
  betting: 'Приём скрытых ставок',
  result: 'Раскрытие ставок и итог аукциона',
  item_action: 'Выбор цели победителем',
  resolution: 'Применение эффекта предмета',
  game_over: 'Партия окончена'
};

const ITEM_IDS = [
  'fork', 'trident', 'coral', 'legend_trident',
  'shell_1', 'shell_2', 'shell_3',
  'potion', 'white_pearl', 'black_pearl'
];

const SNAIL_KEYS = ['snail_left', 'snail_top', 'snail_right'];

// Позиции улиток: боковые подняты выше и сдвинуты к столу
const SNAIL_POS = [
  { x: GAME_WIDTH * 0.22, y: GAME_HEIGHT * 0.60 }, // left — выше, ближе к столу
  { x: GAME_WIDTH * 0.50, y: GAME_HEIGHT * 0.34 }, // top — за столом
  { x: GAME_WIDTH * 0.78, y: GAME_HEIGHT * 0.60 }  // right — выше, ближе к столу
];
const SNAIL_SIZE_SIDE = 260; // боковые — ОДИНАКОВЫЙ размер
const SNAIL_SIZE_TOP = 210;  // верхняя — чуть меньше

interface PlayerUI {
  seat: Phaser.GameObjects.GameObject;
  nameText: Phaser.GameObjects.Text;
  hearts: Phaser.GameObjects.Image[];
  soulIcon: Phaser.GameObjects.Image;
  soulsText: Phaser.GameObjects.Text;
  armorIcon: Phaser.GameObjects.Image;
  armorText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  deadOverlay?: Phaser.GameObjects.Text;
}

const PLAYER_SLOTS = [0, 1, 2, 3];

export class GameScene extends Phaser.Scene {
  private client!: Client;
  private room!: Room;
  private playerName = 'Игрок';
  private playerObjects: PlayerUI[] = [];
  private lastPhase = '';
  private prevHp: Record<string, number> = {};

  private overlayHeal?: Phaser.GameObjects.Image;
  private overlayDamage?: Phaser.GameObjects.Image;

  private roundText!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;

  private itemImage!: Phaser.GameObjects.Image;
  private itemNameText!: Phaser.GameObjects.Text;
  private itemDescText!: Phaser.GameObjects.Text;
  private itemPierceBadge!: Phaser.GameObjects.Text;
  private itemTargetHint!: Phaser.GameObjects.Text;

  private readyButton!: Phaser.GameObjects.Text;
  private betPanel!: Phaser.GameObjects.Container;
  private betInputText!: Phaser.GameObjects.Text;
  private betErrorMsg!: Phaser.GameObjects.Text;
  private currentBet = 0;

  private targetPanel!: Phaser.GameObjects.Container;
  private targetWaitingText!: Phaser.GameObjects.Text;
  private targetTimerText!: Phaser.GameObjects.Text;
  private targetTimer?: Phaser.Time.TimerEvent;
  private targetSeconds = 0;

  private gameOverPanel!: Phaser.GameObjects.Container;
  private gameOverTitle!: Phaser.GameObjects.Text;
  private gameOverSubtitle!: Phaser.GameObjects.Text;

  private logText!: Phaser.GameObjects.Text;
  private logMessages: string[] = [];

  constructor() { super('GameScene'); }

  create() {
    const data = this.scene.settings.data as { room?: Room; playerName?: string } | undefined;
    this.playerName = data?.playerName || 'Игрок';

    // Фон + стол
    this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'bg')
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setDepth(-10);
    this.add.image(GAME_WIDTH / 2, GAME_HEIGHT * 0.60, 'table')
      .setDisplaySize(600, 360).setDepth(-5);

    // Анимации эффектов
    if (this.textures.exists('fx_damage')) {
      this.anims.create({
        key: 'fx_damage_anim',
        frames: this.anims.generateFrameNumbers('fx_damage', { start: 0, end: 5 }),
        frameRate: 12, repeat: 0
      });
    }
    if (this.textures.exists('fx_base')) {
      this.anims.create({
        key: 'fx_base_anim',
        frames: this.anims.generateFrameNumbers('fx_base', { start: 0, end: 5 }),
        frameRate: 12, repeat: 0
      });
    }

    // Оверлеи
    if (this.textures.exists('overlay_heal')) {
      this.overlayHeal = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'overlay_heal')
        .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0).setDepth(50).setVisible(false);
    }
    if (this.textures.exists('overlay_damage')) {
      this.overlayDamage = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'overlay_damage')
        .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0).setDepth(50).setVisible(false);
    }

    // Стрелка назад
    const back = this.add.text(GAME_WIDTH * 0.035, GAME_HEIGHT * 0.075, '←', {
      fontSize: '56px', color: '#88aaaa'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setDepth(50);
    back.on('pointerover', () => back.setStyle({ color: '#ffffff' }));
    back.on('pointerout', () => back.setStyle({ color: '#88aaaa' }));
    back.on('pointerdown', () => this.leaveToLobby());

    // Раунд и фаза
    this.roundText = this.add.text(120, 20, 'Раунд: —', { fontSize: '18px', color: '#ffffff' });
    this.phaseText = this.add.text(120, 50, 'Фаза: —', { fontSize: '18px', color: '#dddddd' });

    // Карточка лота — без рамки
    // Карточка лота — опущена ниже
    this.itemImage = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT * 0.42, `item_${ITEM_IDS[0]}`)
      .setDisplaySize(120, 120).setDepth(5).setVisible(false);
    this.itemNameText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.56, 'Лот: ???', {
      fontSize: '32px', color: '#c9a961', fontStyle: 'bold', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5).setDepth(5).setVisible(false);
    this.itemDescText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.62, '', {
      fontSize: '20px', color: '#ffffff', align: 'center', wordWrap: { width: 540 }, fontFamily: 'Georgia, serif'
    }).setOrigin(0.5).setDepth(5).setVisible(false);
    this.itemPierceBadge = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.68, '⚡ ПРОБИВАЕТ БРОНЮ', {
      fontSize: '18px', color: '#ff5555', fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(5).setVisible(false);
    this.itemTargetHint = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.72, '⚔ требует выбора цели', {
      fontSize: '18px', color: '#ffcc66'
    }).setOrigin(0.5).setDepth(5).setVisible(false);
    // Места игроков
    PLAYER_SLOTS.forEach((slot, index) => {
      const isMe = index === 0;
      let seat: Phaser.GameObjects.GameObject;
      let cx: number, cy: number;

      if (isMe) {
        seat = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT * 0.60, 1, 1, 0x000000, 0);
        cx = GAME_WIDTH / 2; cy = GAME_HEIGHT * 0.60;
        seat.setDepth(-8);
      } else {
        const p = SNAIL_POS[index - 1];
        const snailSize = index === 2 ? SNAIL_SIZE_TOP : SNAIL_SIZE_SIDE;
        seat = this.add.image(p.x, p.y, SNAIL_KEYS[index - 1]).setDisplaySize(snailSize, snailSize);
        cx = p.x; cy = p.y;
        // Верхняя (index 2) — ЗА столом, боковые (1,3) — ПЕРЕД столом
        seat.setDepth(index === 2 ? -7 : -2);
      }

      // Координаты HUD
      let soulX: number, soulY: number, heartsX0: number, heartsY: number, heartSize: number, heartStep: number;
      let nameX: number, nameY: number, statusY: number, nameSize: number, statusSize: number;
      let soulSize: number, soulTextSize: string;

      if (isMe) {
        soulX = GAME_WIDTH * 0.11; soulY = GAME_HEIGHT * 0.90;
        heartsX0 = GAME_WIDTH * 0.74; heartsY = GAME_HEIGHT * 0.90;
        heartSize = 40; heartStep = 46;
        soulSize = 44; soulTextSize = '34px';
        nameX = GAME_WIDTH / 2; nameY = GAME_HEIGHT * 0.80; statusY = GAME_HEIGHT * 0.85;
        nameSize = '26px'; statusSize = '20px';
      } else {
        // === HUD боковых улиток — ВЕСЬ над головой улитки ===
        heartSize = 34; heartStep = 42;
        heartsX0 = cx - 84;          // ряд сердечек по центру над улиткой
        heartsY = cy - 185;          // самый верх — над головой
        soulX = cx - 30;
        soulY = cy - 145;            // огоньки чуть ниже сердечек, но всё ещё над улиткой
        soulSize = 36; soulTextSize = '28px';
        nameX = cx; nameY = cy + 135; statusY = cy + 163;
        nameSize = '24px'; statusSize = '18px';
      }

      const nameText = this.add.text(nameX, nameY, '...', {
        fontSize: nameSize, color: '#ffffff', fontStyle: 'bold'
      }).setOrigin(0.5);

      const hearts: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < 5; i++) {
        const heart = this.add.image(heartsX0 + i * heartStep, heartsY, 'hp_icon')
          .setDisplaySize(heartSize, heartSize).setAlpha(0.25);
        hearts.push(heart);
      }

      const soulIcon = this.add.image(soulX, soulY, 'soul_icon').setDisplaySize(soulSize, soulSize);
      const soulsText = this.add.text(soulX + (isMe ? 32 : 28), soulY, '0', {
        fontSize: soulTextSize, color: '#c9a961', fontStyle: 'bold'
      }).setOrigin(0, 0.5);

      const armorIcon = this.add.image(soulX, soulY + (isMe ? 46 : 40), 'armor_icon')
        .setDisplaySize(isMe ? 36 : 32, isMe ? 36 : 32).setVisible(false);
      const armorText = this.add.text(soulX + (isMe ? 32 : 28), soulY + (isMe ? 46 : 40), '0', {
        fontSize: isMe ? '28px' : '24px', color: '#66ccff', fontStyle: 'bold'
      }).setOrigin(0, 0.5).setVisible(false);

      const statusText = this.add.text(nameX, statusY, '', {
        fontSize: statusSize, color: '#88ff88'
      }).setOrigin(0.5);

      this.playerObjects.push({ seat, nameText, hearts, soulIcon, soulsText, armorIcon, armorText, statusText });
    });

    // Кнопка готовности
    this.readyButton = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT * 0.70, '[ Я ГОТОВ ]', {
      fontSize: '24px', color: '#ffffff', backgroundColor: '#333333', padding: { x: 20, y: 10 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setDepth(10).setVisible(false);
    this.readyButton.on('pointerover', () => this.readyButton.setStyle({ color: '#c9a961' }));
    this.readyButton.on('pointerout', () => this.readyButton.setStyle({ color: '#ffffff' }));
    this.readyButton.on('pointerdown', () => this.toggleReady());

    // Панель ставок
    this.betPanel = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT - 70).setDepth(10);
    const betBg = this.add.rectangle(0, 0, 440, 70, 0x1c1c24, 0.92).setStrokeStyle(2, 0x666666);
    this.betPanel.add(this.add.text(-190, -10, 'Ваша ставка:', { fontSize: '18px', color: '#ffffff' }).setOrigin(0.5));
    const minusBtn = this.add.text(-110, -10, '[-]', { fontSize: '24px', color: '#ffffff' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this.betInputText = this.add.text(-60, -10, '0', { fontSize: '26px', color: '#c9a961', fontStyle: 'bold' }).setOrigin(0.5);
    const plusBtn = this.add.text(-10, -10, '[+]', { fontSize: '24px', color: '#ffffff' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    const submitBtn = this.add.text(120, -10, '[ СДЕЛАТЬ СТАВКУ ]', {
      fontSize: '16px', color: '#000000', backgroundColor: '#c9a961', padding: { x: 10, y: 6 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this.betErrorMsg = this.add.text(0, 22, '', { fontSize: '14px', color: '#ff5555' }).setOrigin(0.5);
    minusBtn.on('pointerdown', () => this.changeBet(-1));
    plusBtn.on('pointerdown', () => this.changeBet(1));
    submitBtn.on('pointerdown', () => this.submitBet());
    this.betPanel.add([betBg, minusBtn, this.betInputText, plusBtn, submitBtn, this.betErrorMsg]);
    this.betPanel.setVisible(false);

    // Панель выбора цели
    this.targetPanel = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT - 80).setDepth(10);
    this.targetPanel.setVisible(false);
    this.targetWaitingText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 110, '', {
      fontSize: '20px', color: '#c9a961', fontStyle: 'italic'
    }).setOrigin(0.5).setDepth(10).setVisible(false);
    this.targetTimerText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 40, '', {
      fontSize: '15px', color: '#999999'
    }).setOrigin(0.5).setDepth(10).setVisible(false);

    // Экран окончания партии
    this.gameOverPanel = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setDepth(100);
    const goBg = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.85);
    this.gameOverTitle = this.add.text(0, -70, '', { fontSize: '52px', color: '#c9a961', fontStyle: 'bold' }).setOrigin(0.5);
    this.gameOverSubtitle = this.add.text(0, -5, '', { fontSize: '24px', color: '#ffffff' }).setOrigin(0.5);
    const restartBtn = this.add.text(0, 80, '[ НОВАЯ ПАРТИЯ ]', {
      fontSize: '22px', color: '#000000', backgroundColor: '#c9a961', padding: { x: 20, y: 10 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    restartBtn.on('pointerover', () => restartBtn.setStyle({ backgroundColor: '#e6c278' }));
    restartBtn.on('pointerout', () => restartBtn.setStyle({ backgroundColor: '#c9a961' }));
    restartBtn.on('pointerdown', () => this.restartGame());
    this.gameOverPanel.add([goBg, this.gameOverTitle, this.gameOverSubtitle, restartBtn]);
    this.gameOverPanel.setVisible(false);

    // Журнал
    this.logText = this.add.text(120, 90, '', { fontSize: '13px', color: '#cccccc', fontFamily: 'monospace' });

    // Подключение
    if (data?.room) {
      this.room = data.room;
      this.attachRoom();
    } else {
      this.connectToServer();
    }
  }

  private async connectToServer() {
    try {
      this.client = new Client(getWebSocketUrl());
      this.room = await this.client.joinOrCreate('game', { name: this.playerName });
      this.attachRoom();
    } catch (e: any) {
      console.error('Ошибка подключения:', e);
      this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'Ошибка подключения к серверу!', {
        fontSize: '22px', color: '#ff5555', align: 'center'
      }).setOrigin(0.5).setDepth(200);
    }
  }

  private attachRoom() {
    this.addLog(`✓ Подключился! ID: ${this.room.sessionId}`);
    if ((this.room.state as any).roomCode) {
      this.addLog(`Код комнаты: ${(this.room.state as any).roomCode}`);
    }
    this.room.onStateChange(() => this.render());
    this.room.onMessage('event', (msg: any) => this.addLog(msg.text));
    this.room.onMessage('auction_result', (msg: any) => {
      const parts = Object.entries(msg.bets).map(([id, bet]) => {
        const p = this.room.state.players.get(id);
        return `${p ? p.name : id}: ${bet}`;
      });
      this.addLog(`🏆 Ставки раскрыты [${parts.join(', ')}]. Победитель: ${msg.winnerName} (${msg.winnerBet} душ)`);
    });
    this.room.onMessage('error', (msg: any) => {
      this.betErrorMsg.setText(msg.text);
      this.addLog(`❌ Ошибка: ${msg.text}`);
    });
    this.room.onLeave(() => this.addLog('✗ Соединение с комнатой закрыто.'));
  }

  private render() {
    if (!this.room) return;
    const state = this.room.state as any;
    const me = state.players?.get(this.room.sessionId);
    const phase: string = state.phase;

    this.roundText.setText(phase === 'waiting' ? 'Раунд: —' : `Раунд: ${state.round}`);
    let phaseLabel = `Фаза: ${PHASE_LABELS[phase] || phase}`;
    if (state.roomCode) phaseLabel += `  |  Код: ${state.roomCode}`;
    this.phaseText.setText(phaseLabel);

    const showItem = ['item_reveal', 'betting', 'result', 'item_action', 'resolution'].includes(phase);
    this.itemImage.setVisible(showItem);
    this.itemNameText.setVisible(showItem);
    this.itemDescText.setVisible(showItem);
    this.itemPierceBadge.setVisible(false);
    this.itemTargetHint.setVisible(false);

    if (showItem && state.itemId) {
      const key = `item_${state.itemId}`;
      if (this.textures.exists(key)) this.itemImage.setTexture(key).setDisplaySize(120, 120);
      this.itemNameText.setText(`Лот: ${state.itemName || '?'}`);
      this.itemDescText.setText(state.itemDesc || '');
      if (String(state.itemDesc || '').toLowerCase().includes('пробивает')) this.itemPierceBadge.setVisible(true);
      if (Boolean(state.itemNeedsTarget)) this.itemTargetHint.setVisible(true);
    }

    this.playerObjects.forEach((obj) => {
      obj.seat.setVisible(false);
      obj.seat.setAlpha(1);
      obj.nameText.setText('');
      obj.nameText.setStyle({ color: '#ffffff' });
      obj.hearts.forEach((h) => { h.setAlpha(0.25); h.setVisible(false); });
      obj.soulIcon.setVisible(false);
      obj.soulsText.setText('0');
      obj.soulsText.setVisible(false);
      obj.armorIcon.setVisible(false);
      obj.armorText.setVisible(false);
      obj.statusText.setText('');
      if (obj.deadOverlay) { obj.deadOverlay.destroy(); obj.deadOverlay = undefined; }
    });

    const allPlayers: Array<{ sessionId: string; player: any }> = [];
    state.players?.forEach((player: any, sessionId: string) => { allPlayers.push({ sessionId, player }); });

    const myIndex = allPlayers.findIndex(p => p.sessionId === this.room.sessionId);
    if (myIndex !== -1) {
      this.fillPlayerSlot(this.playerObjects[0], allPlayers[myIndex].player, allPlayers[myIndex].sessionId, phase, state, true);
    }
    const opponents = allPlayers
      .filter(p => p.sessionId !== this.room.sessionId)
      .sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    opponents.forEach((opp, idx) => {
      if (idx < 3) this.fillPlayerSlot(this.playerObjects[idx + 1], opp.player, opp.sessionId, phase, state, false);
    });

    this.readyButton.setVisible(phase === 'waiting');
    if (phase === 'waiting' && me) this.readyButton.setText(me.ready ? '[ НЕ ГОТОВ ]' : '[ Я ГОТОВ ]');

    this.betPanel.setVisible(phase === 'betting' || phase === 'result');
    if (phase === 'betting' && me && me.hasBet) this.betErrorMsg.setText('Скрытая ставка принята. Ожидание остальных...');
    else if (phase !== 'betting') this.betErrorMsg.setText('');

    if (phase !== this.lastPhase) {
      if (phase === 'betting') { this.currentBet = 0; this.betInputText.setText('0'); }
      if (phase === 'item_action') { this.buildTargetPanel(); this.startTargetTimer(); }
      else { this.clearTargetPanel(); this.stopTargetTimer(); }
      this.lastPhase = phase;
    }

    if (phase === 'game_over') this.showGameOver();
    else this.gameOverPanel.setVisible(false);
  }

  private fillPlayerSlot(obj: PlayerUI, player: any, sessionId: string, phase: string, state: any, isMe: boolean) {
    const objIndex = this.playerObjects.indexOf(obj);
    obj.seat.setVisible(objIndex !== 0);

    obj.nameText.setText(player.name || '???');
    obj.nameText.setVisible(true);

    const hp = Math.max(0, Math.min(5, player.hp || 0));
    obj.hearts.forEach((h, i) => { h.setAlpha(i < hp ? 1 : 0.25); h.setVisible(true); });

    obj.soulIcon.setVisible(true);
    obj.soulsText.setText(String(player.souls));
    obj.soulsText.setVisible(true);

    if (player.armor > 0) {
      obj.armorIcon.setVisible(true); obj.armorText.setVisible(true); obj.armorText.setText(String(player.armor));
    }

    const prev = this.prevHp[sessionId] ?? player.hp;
    if (player.hp < prev && player.alive) {
      this.showOverlay('damage');
      this.playEffect('fx_damage', 'fx_damage_anim', (obj.seat as any).x, (obj.seat as any).y);
    } else if (player.hp > prev && player.alive) {
      this.showOverlay('heal');
      this.playEffect('fx_base', 'fx_base_anim', (obj.seat as any).x, (obj.seat as any).y);
    }
    if (prev !== player.hp) this.prevHp[sessionId] = player.hp;

    if (phase === 'waiting') obj.statusText.setText(player.ready ? '✓ ГОТОВ' : 'не готов');
    else if (phase === 'betting') obj.statusText.setText(player.hasBet ? 'ставка сделана (скрыта)' : 'думает...');
    else if ((phase === 'result' || phase === 'resolution') && state.auctionWinnerId === sessionId) obj.statusText.setText('🏆 выиграл лот');
    else if (phase === 'item_action' && state.auctionWinnerId === sessionId) obj.statusText.setText('⚔ выбирает цель');

    if (player.alive === false) {
      obj.seat.setAlpha(0.35);
      obj.nameText.setStyle({ color: '#777777' });
      obj.statusText.setText('мёртв');
      obj.deadOverlay = this.add.text((obj.seat as any).x, (obj.seat as any).y, '✗', {
        fontSize: '70px', color: '#ff3333', fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(6);
    }
  }

  private showOverlay(type: 'heal' | 'damage') {
    const overlay = type === 'heal' ? this.overlayHeal : this.overlayDamage;
    if (!overlay) return;
    overlay.setVisible(true);
    overlay.setAlpha(0.7);
    this.tweens.add({ targets: overlay, alpha: 0, duration: 800, ease: 'Linear', onComplete: () => overlay.setVisible(false) });
  }

  private playEffect(textureKey: string, animKey: string, x: number, y: number) {
    if (!this.textures.exists(textureKey) || !this.anims.exists(animKey)) return;
    const fx = this.add.sprite(x, y, textureKey).setDepth(20).setDisplaySize(140, 140);
    fx.play(animKey);
    fx.once('animationcomplete', () => fx.destroy());
  }

  private buildTargetPanel() {
    if (!this.room) return;
    const state = this.room.state as any;
    this.clearTargetPanel();
    if (state.auctionWinnerId !== this.room.sessionId) {
      const winner = state.players?.get(state.auctionWinnerId);
      this.targetWaitingText.setText(`${winner ? winner.name : 'Победитель'} выбирает цель…`);
      this.targetWaitingText.setVisible(true);
      return;
    }
    const bg = this.add.rectangle(0, 0, 520, 110, 0x1c1c24, 0.95).setStrokeStyle(2, 0x8b0000);
    const title = this.add.text(0, -35, 'Выберите цель для предмета:', { fontSize: '18px', color: '#c9a961', fontStyle: 'bold' }).setOrigin(0.5);
    this.targetPanel.add([bg, title]);
    let btnX = -160;
    state.players?.forEach((player: any, sessionId: string) => {
      if (sessionId === this.room.sessionId) return;
      if (player.alive === false) return;
      const btn = this.add.text(btnX, 15, `[ ${player.name} ]`, {
        fontSize: '17px', color: '#ffffff', backgroundColor: '#8b0000', padding: { x: 10, y: 6 }
      }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#a80000' }));
      btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#8b0000' }));
      btn.on('pointerdown', () => this.chooseTarget(sessionId));
      this.targetPanel.add(btn);
      btnX += 160;
    });
    this.targetPanel.setVisible(true);
  }

  private clearTargetPanel() { this.targetPanel.removeAll(true); this.targetPanel.setVisible(false); this.targetWaitingText.setVisible(false); }

  private startTargetTimer() {
    this.stopTargetTimer();
    this.targetSeconds = 10;
    this.targetTimerText.setText(`Осталось: ${this.targetSeconds} с`);
    this.targetTimerText.setVisible(true);
    this.targetTimer = this.time.addEvent({
      delay: 1000, repeat: 9,
      callback: () => { this.targetSeconds--; this.targetTimerText.setText(`Осталось: ${this.targetSeconds} с`); }
    });
  }

  private stopTargetTimer() {
    if (this.targetTimer) { this.targetTimer.destroy(); this.targetTimer = undefined; }
    this.targetTimerText.setVisible(false);
  }

  private showGameOver() {
    if (!this.room) return;
    const state = this.room.state as any;
    if (state.gameWinnerId === this.room.sessionId) {
      this.gameOverTitle.setText('🏆 ВЫ ПОБЕДИЛИ!');
      this.gameOverSubtitle.setText('Ваша душа осталась последней.');
    } else if (state.gameWinnerId && state.gameWinnerId !== '') {
      const winner = state.players?.get(state.gameWinnerId);
      this.gameOverTitle.setText('Партия окончена');
      this.gameOverSubtitle.setText(`Победитель: ${winner ? winner.name : '???'}`);
    } else {
      this.gameOverTitle.setText('НИЧЬЯ');
      this.gameOverSubtitle.setText('Победителя нет.');
    }
    this.gameOverPanel.setVisible(true);
  }

  private toggleReady() { if (!this.room) return; const me = this.room.state.players?.get(this.room.sessionId); if (me) this.room.send('ready', { value: !me.ready }); }
  private changeBet(delta: number) {
    if (!this.room) return;
    const me = this.room.state.players?.get(this.room.sessionId);
    if (!me || me.hasBet) return;
    this.currentBet = Phaser.Math.Clamp(this.currentBet + delta, 0, me.souls);
    this.betInputText.setText(String(this.currentBet));
    this.betErrorMsg.setText('');
  }
  private submitBet() { if (!this.room) return; const me = this.room.state.players?.get(this.room.sessionId); if (!me || me.hasBet) return; this.room.send('bet', { amount: this.currentBet }); }
  private chooseTarget(targetId: string) { if (!this.room) return; this.room.send('choose_target', { targetId }); this.addLog('✓ Цель выбрана.'); this.clearTargetPanel(); this.stopTargetTimer(); }
  private restartGame() { if (!this.room) return; this.room.send('restart'); this.gameOverPanel.setVisible(false); this.scene.start('LobbyScene', { playerName: this.playerName }); }
  private leaveToLobby() { if (this.room) this.room.leave(false); this.scene.start('LobbyScene', { playerName: this.playerName }); }
  private addLog(text: string) { this.logMessages.unshift(text); if (this.logMessages.length > 10) this.logMessages.pop(); this.logText.setText(this.logMessages.join('\n')); }
}