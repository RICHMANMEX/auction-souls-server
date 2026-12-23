import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/gameConfig';

export class MainMenuScene extends Phaser.Scene {
  constructor() {
    super('MainMenuScene');
  }

  create() {
    this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'menu_bg')
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT);

    // ПЯТНО УБРАНО — на новом фоне Ильи таблички "Настройки" уже нет

    // Подзаголовок
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 130, 'Тайные ставки. Блеф. Последняя душа.', {
      fontSize: '22px', color: '#dddddd', fontFamily: 'Georgia, serif'
    }).setOrigin(0.5).setDepth(2);

    // Кнопка ПО ЦЕНТРУ
    const btn = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 80, '[ НАЧАТЬ ИГРУ ]', {
      fontSize: '24px', color: '#ffffff', backgroundColor: '#1a2530',
      padding: { x: 24, y: 12 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setDepth(10);

    btn.on('pointerover', () => btn.setStyle({ color: '#c9a961', backgroundColor: '#2a3540' }));
    btn.on('pointerout', () => btn.setStyle({ color: '#ffffff', backgroundColor: '#1a2530' }));
    btn.on('pointerdown', () => {
      const name = window.prompt('Введите ваше имя:', 'Женя');
      if (name !== null) {
        this.scene.start('LobbyScene', { playerName: name.trim() || 'Женя' });
      }
    });
  }
}