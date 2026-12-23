import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/gameConfig';

const ITEM_IDS = [
  'fork', 'trident', 'coral', 'legend_trident',
  'shell_1', 'shell_2', 'shell_3',
  'potion', 'white_pearl', 'black_pearl'
];
const SNAIL_KEYS = ['snail_left', 'snail_top', 'snail_right'];

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('PreloadScene');
  }

  create() {
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x101018);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'Загрузка...', {
      fontSize: '28px', color: '#c9a961'
    }).setOrigin(0.5);

    // Основные арты
    this.load.image('bg', '/assets/background.png');
    this.load.image('table', '/assets/table.png');
    this.load.image('menu_bg', '/assets/menu_bg.png');
    this.load.image('soul_icon', '/assets/soul.png');
    this.load.image('hp_icon', '/assets/hp.png');
    this.load.image('armor_icon', '/assets/items/shell_1.png');

    // Лобби — три фона
    this.load.image('lobby_bg', '/assets/lobby/lobby_bg.png');
    this.load.image('select_bg', '/assets/lobby/select_bg.png');
    this.load.image('code_bg', '/assets/lobby/code_bg.png');
    // Рамки
    this.load.image('frame_code', '/assets/lobby/frame_code.png');
    this.load.image('frame_rooms', '/assets/lobby/frame_rooms.png');
    this.load.image('frame_players', '/assets/lobby/frame_players.png');
    // Кнопки
    this.load.image('btn_confirm', '/assets/lobby/btn_confirm.png');
    this.load.image('btn_enter_code', '/assets/lobby/btn_enter_code.png');
    this.load.image('btn_join', '/assets/lobby/btn_join.png');
    this.load.image('btn_play', '/assets/lobby/btn_play.png');
    // Строки списка
    this.load.image('row_slot', '/assets/lobby/row_slot.png');
    this.load.image('row_slot_empty', '/assets/lobby/row_slot_empty.png');

    // Оверлеи хил / урон
    this.load.image('overlay_heal', '/assets/overlay_heal.png');
    this.load.image('overlay_damage', '/assets/overlay_damage.png');

    // Улитки
    SNAIL_KEYS.forEach((key) => this.load.image(key, `/assets/${key}.png`));

    // Предметы
    ITEM_IDS.forEach((id) => this.load.image(`item_${id}`, `/assets/items/${id}.png`));

    // Эффекты (спрайтшиты — поменяй frameWidth/frameHeight под реальный размер кадра)
    this.load.spritesheet('fx_damage', '/assets/effects/damage.png', {
      frameWidth: 96, frameHeight: 96
    });
    this.load.spritesheet('fx_base', '/assets/effects/base.png', {
      frameWidth: 96, frameHeight: 96
    });

    this.load.on('loaderror', (file: any) => console.warn('Не загрузилось:', file.key));
    this.load.on('complete', () => {
      this.ensurePlaceholders();
      this.scene.start('MainMenuScene');
    });
    this.load.start();
  }

  private ensurePlaceholders() {
    const keys = [
      'bg', 'table', 'menu_bg', 'soul_icon', 'hp_icon', 'armor_icon',
      'lobby_bg', 'select_bg', 'code_bg',
      'frame_code', 'frame_rooms', 'frame_players',
      'btn_confirm', 'btn_enter_code', 'btn_join', 'btn_play',
      'row_slot', 'row_slot_empty',
      'overlay_heal', 'overlay_damage',
      ...SNAIL_KEYS,
      ...ITEM_IDS.map((id) => `item_${id}`)
    ];
    keys.forEach((key) => {
      if (!this.textures.exists(key)) {
        const cv = this.textures.createCanvas(key, 64, 64);
        const ctx = cv.getContext();
        ctx.fillStyle = key.startsWith('item_') ? '#553311' : '#333344';
        ctx.fillRect(0, 0, 64, 64);
        cv.refresh();
      }
    });
    ['fx_damage', 'fx_base'].forEach((key) => {
      if (!this.textures.exists(key)) {
        const cv = this.textures.createCanvas(key, 96, 96);
        const ctx = cv.getContext();
        ctx.fillStyle = '#ff4444';
        ctx.fillRect(0, 0, 96, 96);
        cv.refresh();
      }
    });
  }
}