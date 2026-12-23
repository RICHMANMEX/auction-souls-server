import Phaser from 'phaser';
import { Client, Room } from '@colyseus/sdk';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/gameConfig';
import { getServerBase, getWebSocketUrl } from '../utils/serverUrl';

interface RoomInfo {
  roomId: string;
  code: string;
  host: string;
  players: number;
  maxClients: number;
  public: boolean;
  name?: string;
}

export class LobbyScene extends Phaser.Scene {
  private client!: Client;
  private currentRoom?: Room;
  private playerName = 'Женя';

  private bgSelect!: Phaser.GameObjects.Image;
  private bgCode!: Phaser.GameObjects.Image;
  private bgLobby!: Phaser.GameObjects.Image;

  private selectObjs: Phaser.GameObjects.GameObject[] = [];
  private codeObjs: Phaser.GameObjects.GameObject[] = [];
  private lobbyObjs: Phaser.GameObjects.GameObject[] = [];

  private roomsList!: Phaser.GameObjects.Container;
  private selectedRoomId?: string;
  private codeStatus!: Phaser.GameObjects.Text;
  private playersList!: Phaser.GameObjects.Container;
  private lobbyStatus!: Phaser.GameObjects.Text;
  private lobbyCodeText!: Phaser.GameObjects.Text;

  private refreshTimer?: Phaser.Time.TimerEvent;

  constructor() { super('LobbyScene'); }

  create() {
    const data = this.scene.settings.data as { playerName?: string } | undefined;
    this.playerName = data?.playerName || 'Женя';

    this.client = new Client(getWebSocketUrl());

    // === ТРИ ФОНА (заголовки "Выбор комнаты"/"Вход в комнату"/"Лобби" уже на них) ===
    this.bgSelect = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'select_bg')
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setVisible(false);
    this.bgCode = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'code_bg')
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setVisible(false);
    this.bgLobby = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'lobby_bg')
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setVisible(false);

    this.buildSelectScreen();
    this.buildCodeScreen();
    this.buildLobbyScreen();

    this.showScreen('select');
  }

  // ================= ЭКРАН 1: ВЫБОР КОМНАТЫ =================
  private buildSelectScreen() {
    const objs: Phaser.GameObjects.GameObject[] = [];
    const frameY = GAME_HEIGHT / 2 - 20;
    const hasFrame = this.textures.exists('frame_rooms');

    if (hasFrame) {
      // Рамка Ильи УЖЕ содержит "Доступные комнаты" и "Игроки" — свои НЕ добавляем
      objs.push(this.add.image(GAME_WIDTH / 2, frameY, 'frame_rooms').setDisplaySize(720, 420));
    } else {
      // Заглушка без рамки — рисуем рамку и заголовки сами
      objs.push(this.add.rectangle(GAME_WIDTH / 2, frameY, 720, 420, 0x1a2a2a, 0.9).setStrokeStyle(3, 0x3a5a5a));
      objs.push(this.add.text(GAME_WIDTH / 2 - 180, frameY - 180, 'Доступные комнаты', {
        fontSize: '26px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
      }).setOrigin(0.5, 0));
      objs.push(this.add.text(GAME_WIDTH / 2 + 220, frameY - 180, 'Игроки', {
        fontSize: '20px', color: '#aaaaaa', fontFamily: 'Georgia, serif'
      }).setOrigin(0.5, 0));
    }

    this.roomsList = this.add.container(GAME_WIDTH / 2, frameY + 20);
    objs.push(this.roomsList);
    this.refreshRooms();
    this.refreshTimer = this.time.addEvent({ delay: 4000, loop: true, callback: () => this.refreshRooms() });

    // КНОПКИ ПОДНЯТЫ — теперь влезают в экран
    const row1Y = GAME_HEIGHT - 130;
    const row2Y = GAME_HEIGHT - 55;
    objs.push(this.makeButton(GAME_WIDTH / 2 - 150, row1Y, 'btn_enter_code', 'Ввести код', () => this.showScreen('code')));
    objs.push(this.makeButton(GAME_WIDTH / 2 + 150, row1Y, 'btn_join', 'Войти в комнату', () => this.joinSelectedRoom()));
    objs.push(this.makeButton(GAME_WIDTH / 2 - 150, row2Y, 'btn_join', 'Создать открытую', () => this.createRoom(true)));
    objs.push(this.makeButton(GAME_WIDTH / 2 + 150, row2Y, 'btn_join', 'Создать приватную', () => this.createRoom(false)));

    objs.push(this.makeBackArrow(60, 60, () => this.scene.start('MainMenuScene')));
    this.selectObjs = objs;
  }

  // ================= ЭКРАН 2: ВВОД КОДА =================
  private buildCodeScreen() {
    const objs: Phaser.GameObjects.GameObject[] = [];
    const hasFrame = this.textures.exists('frame_code');

    if (hasFrame) {
      // Рамка содержит "Код комнаты" — свой НЕ добавляем
      objs.push(this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'frame_code').setDisplaySize(520, 320));
    } else {
      objs.push(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 520, 320, 0x1a2a2a, 0.9).setStrokeStyle(3, 0x3a5a5a));
      objs.push(this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 100, 'Код комнаты', {
        fontSize: '28px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
      }).setOrigin(0.5));
    }

    objs.push(this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 20, 'Нажмите кнопку ниже', {
      fontSize: '18px', color: '#888888', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5));

    objs.push(this.makeButton(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 60, 'btn_confirm', 'Подтвердить', () => this.promptAndJoin()));

    this.codeStatus = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 130, '', {
      fontSize: '16px', color: '#ffcc66', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5);
    objs.push(this.codeStatus);

    objs.push(this.makeBackArrow(60, 60, () => this.showScreen('select')));
    this.codeObjs = objs;
  }

  // ================= ЭКРАН 3: ЛОББИ =================
  private buildLobbyScreen() {
    const objs: Phaser.GameObjects.GameObject[] = [];
    const frameY = GAME_HEIGHT / 2 - 20;
    const hasFrame = this.textures.exists('frame_players');

    if (hasFrame) {
      // Рамка содержит "Игроки" — свой НЕ добавляем
      objs.push(this.add.image(GAME_WIDTH / 2, frameY, 'frame_players').setDisplaySize(720, 420));
    } else {
      objs.push(this.add.rectangle(GAME_WIDTH / 2, frameY, 720, 420, 0x1a2a2a, 0.9).setStrokeStyle(3, 0x3a5a5a));
      objs.push(this.add.text(GAME_WIDTH / 2 - 200, frameY - 180, 'Игроки', {
        fontSize: '28px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
      }).setOrigin(0.5, 0));
    }

    this.lobbyStatus = this.add.text(GAME_WIDTH / 2 + 220, frameY - 180, '◆◆◆◇ 0/4', {
      fontSize: '22px', color: '#88ccaa', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5, 0);
    objs.push(this.lobbyStatus);

    this.lobbyCodeText = this.add.text(GAME_WIDTH / 2, frameY - 140, '', {
      fontSize: '22px', color: '#ffcc66', fontFamily: 'Georgia, serif', fontStyle: 'bold'
    }).setOrigin(0.5);
    objs.push(this.lobbyCodeText);

    this.playersList = this.add.container(GAME_WIDTH / 2, frameY + 20);
    objs.push(this.playersList);

    objs.push(this.makeButton(GAME_WIDTH / 2, GAME_HEIGHT - 90, 'btn_play', 'Играть', () => this.startGame()));
    objs.push(this.makeBackArrow(60, 60, () => this.leaveRoom()));
    this.lobbyObjs = objs;
  }

  // ================= КНОПКИ =================
  private makeButton(x: number, y: number, textureKey: string, label: string, cb: () => void): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);
    const hasTexture = this.textures.exists(textureKey);

    if (hasTexture) {
      container.add(this.add.image(0, 0, textureKey).setDisplaySize(220, 60));
    } else {
      container.add(this.add.rectangle(0, 0, 220, 60, 0x2a3a3a, 0.95).setStrokeStyle(2, 0x557777));
    }

    const txt = this.add.text(0, 0, label, {
      fontSize: '20px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5);
    container.add(txt);

    container.setSize(220, 60);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerover', () => { txt.setStyle({ color: '#ffffff' }); container.setScale(1.05); });
    container.on('pointerout', () => { txt.setStyle({ color: '#e8e8e8' }); container.setScale(1); });
    container.on('pointerdown', () => cb());
    return container;
  }

  private makeBackArrow(x: number, y: number, cb: () => void): Phaser.GameObjects.Text {
    const arrow = this.add.text(x, y, '←', { fontSize: '48px', color: '#88aaaa' })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });
    arrow.on('pointerover', () => arrow.setStyle({ color: '#ffffff' }));
    arrow.on('pointerout', () => arrow.setStyle({ color: '#88aaaa' }));
    arrow.on('pointerdown', () => cb());
    return arrow;
  }

  // ================= ПЕРЕКЛЮЧЕНИЕ =================
  private showScreen(name: 'select' | 'code' | 'lobby') {
    this.bgSelect.setVisible(name === 'select');
    this.bgCode.setVisible(name === 'code');
    this.bgLobby.setVisible(name === 'lobby');
    this.selectObjs.forEach(o => o.setVisible(name === 'select'));
    this.codeObjs.forEach(o => o.setVisible(name === 'code'));
    this.lobbyObjs.forEach(o => o.setVisible(name === 'lobby'));
    if (this.codeStatus) this.codeStatus.setText('');
    if (name === 'lobby') this.refreshLobbyPlayers();
  }

  // ================= СОЗДАНИЕ КОМНАТ =================
  private async createRoom(isPublic: boolean) {
    try {
      const room = await this.client.create('game', { name: this.playerName, isPublic });
      this.currentRoom = room;
      room.onStateChange(() => { if (this.bgLobby.visible) this.refreshLobbyPlayers(); });
      this.showScreen('lobby');
    } catch (e: any) {
      this.codeStatus.setText('❌ ' + (e.message || 'ошибка'));
      this.codeStatus.setColor('#ff6666');
    }
  }

  // ================= СПИСОК КОМНАТ =================
  private async refreshRooms() {
    try {
      const res = await fetch(`${getServerBase()}/api/rooms`);
      const data = await res.json();
      const rooms: RoomInfo[] = data.rooms || [];
      this.roomsList.removeAll(true);

      if (rooms.length === 0) {
        this.roomsList.add(this.add.text(0, 0, 'Нет открытых комнат', {
          fontSize: '20px', color: '#888888', fontFamily: 'Georgia, serif', fontStyle: 'italic'
        }).setOrigin(0.5));
        return;
      }

      rooms.forEach((r, i) => {
        const y = i * 70 - 100;
        const row = this.add.container(0, y);
        if (this.textures.exists('row_slot')) {
          row.add(this.add.image(0, 0, 'row_slot').setDisplaySize(640, 60));
        } else {
          row.add(this.add.rectangle(0, 0, 640, 60, 0x1a2a2a, 0.8).setStrokeStyle(1, 0x3a5a5a));
        }
        row.add(this.add.text(-290, 0, String(i + 1).padStart(2, '0'), {
          fontSize: '18px', color: '#88aaaa', fontFamily: 'Georgia, serif'
        }).setOrigin(0.5));
        row.add(this.add.text(-150, 0, r.name || r.host || 'Комната', {
          fontSize: '22px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
        }).setOrigin(0, 0.5));
        row.add(this.add.text(200, 0, `${r.players}/${r.maxClients}`, {
          fontSize: '20px', color: '#aaaaaa', fontFamily: 'Georgia, serif'
        }).setOrigin(0.5, 0.5));
        const indicator = this.add.circle(280, 0, 8, 0x000000, 0).setStrokeStyle(2, 0x88aaaa);
        row.add(indicator);
        row.setSize(640, 60);
        row.setInteractive({ useHandCursor: true });
        row.on('pointerdown', () => {
          this.selectedRoomId = r.roomId;
          indicator.setFillStyle(0x88ccaa);
        });
        this.roomsList.add(row);
      });
    } catch (e) { /* игнор */ }
  }

  private async joinSelectedRoom() {
    if (!this.selectedRoomId) {
      this.codeStatus.setText('Выберите комнату из списка');
      this.codeStatus.setColor('#ff6666');
      return;
    }
    try {
      const room = await this.client.joinById(this.selectedRoomId, { name: this.playerName });
      this.currentRoom = room;
      room.onStateChange(() => { if (this.bgLobby.visible) this.refreshLobbyPlayers(); });
      this.showScreen('lobby');
    } catch (e: any) {
      this.codeStatus.setText('❌ ' + (e.message || 'ошибка'));
      this.codeStatus.setColor('#ff6666');
    }
  }

  // ================= ВВОД КОДА =================
  private async promptAndJoin() {
    const code = (window.prompt('Введите код комнаты:', '') || '').trim().toUpperCase();
    if (!code) {
      this.codeStatus.setText('Код не введён');
      this.codeStatus.setColor('#ff6666');
      return;
    }
    this.codeStatus.setText('Ищу комнату...');
    this.codeStatus.setColor('#ffcc66');
    try {
      const res = await fetch(`${getServerBase()}/api/rooms/by-code/${code}`);
      const data = await res.json();
      if (!res.ok) {
        this.codeStatus.setText('❌ ' + (data.error || 'не найдено'));
        this.codeStatus.setColor('#ff6666');
        return;
      }
      const room = await this.client.joinById(data.roomId, { name: this.playerName, code });
      this.currentRoom = room;
      room.onStateChange(() => { if (this.bgLobby.visible) this.refreshLobbyPlayers(); });
      this.showScreen('lobby');
    } catch (e: any) {
      this.codeStatus.setText('❌ ' + (e.message || 'ошибка'));
      this.codeStatus.setColor('#ff6666');
    }
  }

  // ================= ЛОББИ =================
  private refreshLobbyPlayers() {
    if (!this.currentRoom) return;
    const state = this.currentRoom.state as any;

    if (this.lobbyCodeText) {
      if (state.roomCode) {
        this.lobbyCodeText.setText(`Код комнаты: ${state.roomCode}`);
      } else {
        this.lobbyCodeText.setText('Открытая комната — заходит любой');
      }
    }

    const players: any[] = [];
    state.players?.forEach((p: any, sid: string) => { players.push({ sid, ...p }); });

    if (players.length === 0) {
      players.push({ sid: this.currentRoom.sessionId, name: this.playerName, isHost: true, ready: false });
    }

    this.playersList.removeAll(true);
    const maxClients = state.maxClients || 4;
    const filled = players.length;
    this.lobbyStatus.setText(`${'◆'.repeat(filled)}${'◇'.repeat(maxClients - filled)}  ${filled}/${maxClients}`);

    for (let i = 0; i < maxClients; i++) {
      const y = i * 70 - 100;
      const row = this.add.container(0, y);
      const isOccupied = i < players.length;
      const slotTexture = isOccupied ? 'row_slot' : 'row_slot_empty';
      if (this.textures.exists(slotTexture)) {
        row.add(this.add.image(0, 0, slotTexture).setDisplaySize(640, 60));
      } else {
        row.add(this.add.rectangle(0, 0, 640, 60, 0x1a2a2a, 0.8).setStrokeStyle(1, 0x3a5a5a));
      }

      if (isOccupied) {
        const p = players[i];
        // ИСПРАВЛЕНО: создатель = первый в списке (или серверный isHost), НЕ "я"
        const isHost = p.isHost === true || i === 0;
        row.add(this.add.text(-290, 0, String(i + 1).padStart(2, '0'), {
          fontSize: '18px', color: '#88aaaa', fontFamily: 'Georgia, serif'
        }).setOrigin(0.5));
        row.add(this.add.text(-200, 0, p.name || 'Игрок', {
          fontSize: '24px', color: '#e8e8e8', fontFamily: 'Georgia, serif'
        }).setOrigin(0, 0.5));
        row.add(this.add.text(280, 0, isHost ? '♛ Создатель' : 'Игрок', {
          fontSize: '20px', color: isHost ? '#ffcc66' : '#aaaaaa', fontFamily: 'Georgia, serif'
        }).setOrigin(1, 0.5));
      } else {
        row.add(this.add.text(-290, 0, String(i + 1).padStart(2, '0'), {
          fontSize: '18px', color: '#556666', fontFamily: 'Georgia, serif'
        }).setOrigin(0.5));
        row.add(this.add.text(-200, 0, 'Свободное место', {
          fontSize: '22px', color: '#667777', fontFamily: 'Georgia, serif', fontStyle: 'italic'
        }).setOrigin(0, 0.5));
        row.add(this.add.text(280, 0, '—', { fontSize: '20px', color: '#556666' }).setOrigin(1, 0.5));
      }
      this.playersList.add(row);
    }
  }

  private startGame() {
    if (!this.currentRoom) return;
    this.currentRoom.send('ready', { value: true });
    this.scene.start('GameScene', { room: this.currentRoom, playerName: this.playerName });
  }

  private leaveRoom() {
    if (this.currentRoom) { this.currentRoom.leave(false); this.currentRoom = undefined; }
    this.showScreen('select');
  }
}