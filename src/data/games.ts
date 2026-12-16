export type GameId = 'hop' | 'rhythm' | 'puzzle' | 'draw' | 'hunt' | 'build';

export interface GameMeta {
  id: GameId;
  title: string;
  character: string;
  bug: 'ladybug' | 'bee' | 'firefly' | 'worm' | 'snail' | 'butterfly';
  tagline: string;
  howTo: string;
  color: string;
  color2: string;
  /** Deeper accent pair that keeps white icon/text contrast at AA (>= 4.5:1). */
  deep: string;
  deep2: string;
  soft: string;
  icon: string;
  stickerName: string;
  stickerEmoji: string;
  station: [number, number, number];
  labelOffset?: number;
}

export const GAMES: GameMeta[] = [
  {
    id: 'hop',
    title: '露珠跳跳',
    character: '点点',
    bug: 'ladybug',
    tagline: '踩着荷叶，去追晨光里的露珠',
    howTo: '点一下屏幕，点点就会跳到发光的荷叶上。顺便收集亮晶晶的露珠吧！',
    color: '#ff7f9f',
    color2: '#ffb36b',
    deep: '#c93462',
    deep2: '#bd571f',
    soft: '#ffe3e8',
    icon: 'leaf',
    stickerName: '荷叶飞行家',
    stickerEmoji: '🍃',
    station: [-6.2, 0, 3.8],
  },
  {
    id: 'rhythm',
    title: '花蜜节拍',
    character: '甜甜',
    bug: 'bee',
    tagline: '和嗡嗡乐队一起，把花园唱亮',
    howTo: '花瓣落到花心时，点一下对应的花朵。跟着节拍，越点越闪亮！',
    color: '#ffb23f',
    color2: '#ff7f9f',
    deep: '#a56304',
    deep2: '#bd365f',
    soft: '#fff0cf',
    icon: 'music',
    stickerName: '花蜜小鼓手',
    stickerEmoji: '🎵',
    station: [6.2, 0, 3.8],
  },
  {
    id: 'puzzle',
    title: '彩窗拼图',
    character: '美美',
    bug: 'butterfly',
    tagline: '把月光碎片，拼成蝴蝶的梦',
    howTo: '拖动彩色玻璃碎片，放进相同形状的虚影里。靠近就会自动吸住哦！',
    color: '#b88cff',
    color2: '#ff9ed2',
    deep: '#623dc2',
    deep2: '#b23a88',
    soft: '#eee4ff',
    icon: 'puzzle',
    stickerName: '月光拼图师',
    stickerEmoji: '🦋',
    station: [-7.1, 0, -1.3],
  },
  {
    id: 'draw',
    title: '彩虹涂鸦',
    character: '粉宝',
    bug: 'worm',
    tagline: '用会发光的颜色，画出心里的花园',
    howTo: '用手指或鼠标画画。试试彩虹笔、星星印章和泡泡笔，想画多久都可以！',
    color: '#5fc9a5',
    color2: '#7fc8ff',
    deep: '#1b7c66',
    deep2: '#246eb4',
    soft: '#e0fbf0',
    icon: 'brush',
    stickerName: '彩虹小画家',
    stickerEmoji: '🎨',
    station: [7.1, 0, -1.3],
  },
  {
    id: 'hunt',
    title: '萤火寻宝',
    character: '闪闪',
    bug: 'firefly',
    tagline: '在月光花园里，寻找躲猫猫的萤火虫',
    howTo: '拖动画面转一转，点亮藏起来的萤火虫。找齐所有萤火虫，大灯笼就会发光！',
    color: '#5a7cf5',
    color2: '#7de0ff',
    deep: '#2d45ba',
    deep2: '#1477af',
    soft: '#e0e6ff',
    icon: 'lantern',
    stickerName: '月光寻宝家',
    stickerEmoji: '🏮',
    station: [-5.0, 0, -6.0],
  },
  {
    id: 'build',
    title: '树屋工坊',
    character: '卷卷',
    bug: 'snail',
    tagline: '一起搭一座会做梦的树屋',
    howTo: '先选一件小家具，再点树上的光圈。滑梯、灯笼、花朵……树屋由你决定！',
    color: '#f39a66',
    color2: '#ffd166',
    deep: '#ba4d25',
    deep2: '#9e6d0c',
    soft: '#ffead9',
    icon: 'treehouse',
    stickerName: '树屋建筑师',
    stickerEmoji: '🏡',
    station: [5.0, 0, -6.0],
  },
];

export const getGame = (id: GameId) => GAMES.find((g) => g.id === id)!;
