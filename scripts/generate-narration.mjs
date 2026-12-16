#!/usr/bin/env node
/**
 * 莉莉兰 · 梦幻儿童乐园 — 语音旁白生成
 *
 * 使用小米 MiMo TTS (mimo-v2.5-tts) 生成儿童友好的旁白音频。
 * Key 从参考工程 /Users/xueshan/workspace/honglou-graph/.env.mimo 读取。
 *
 * 用法:
 *   node scripts/generate-narration.mjs            # 补全缺失的音频
 *   node scripts/generate-narration.mjs --force     # 全部重新生成
 *   node scripts/generate-narration.mjs --dry-run   # 只列出计划
 *   node scripts/generate-narration.mjs --only intro_hop  # 只生成一条
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT_DIR = join(ROOT, 'public', 'audio', 'narration');
const KEY_FILE = process.env.MIMO_KEY_FILE || '/Users/xueshan/workspace/honglou-graph/.env.mimo';

const BASE_URL = 'https://api.xiaomimimo.com/v1';
const MODEL = 'mimo-v2.5-tts';
const NARRATION_VOICE = '茉莉';
const MAX_RETRIES = 3;

// ─── 旁白内容清单 ────────────────────────────────────────────────────────────

const NARRATION_INSTRUCTION =
  '亲切活泼的儿童节目旁白，像幼儿园老师给孩子讲游戏规则。语速稍慢但自然，吐字特别清晰，' +
  '语气温暖有鼓励感，句号处轻快停顿，不要拖腔。';

const CHARACTER_INSTRUCTION =
  '可爱的小虫虫角色在说话，像幼儿园小朋友的好朋友。语速自然，语气活泼亲切，' +
  '吐字清晰，像在跟身边的小朋友分享小秘密。';

/** 每个小虫虫对应一个音色 */
const VOICE_MAP = {
  ladybug: '苏打',
  bee: '白桦',
  firefly: '苏打',
  worm: '白桦',
  snail: '茉莉',
  butterfly: '茉莉',
};

const GAMES = [
  { id: 'hop', title: '露珠跳跳', character: '点点', bug: 'ladybug',
    howTo: '点一下屏幕，点点就会跳到发光的荷叶上。顺便收集亮晶晶的露珠吧！' },
  { id: 'rhythm', title: '花蜜节拍', character: '甜甜', bug: 'bee',
    howTo: '花瓣落到花心时，点一下对应颜色的小花。跟着节拍，越点越闪亮！' },
  { id: 'puzzle', title: '彩窗拼图', character: '美美', bug: 'butterfly',
    howTo: '拖动彩色玻璃碎片，放进相同形状的虚影里。靠近就会自动吸住哦！' },
  { id: 'draw', title: '彩虹涂鸦', character: '粉宝', bug: 'worm',
    howTo: '用手指或鼠标画画。试试彩虹笔、星星印章和泡泡笔，想画多久都可以！' },
  { id: 'hunt', title: '萤火寻宝', character: '闪闪', bug: 'firefly',
    howTo: '拖动画面转一转，点亮藏起来的萤火虫。找齐所有萤火虫，大灯笼就会发光！' },
  { id: 'build', title: '树屋工坊', character: '卷卷', bug: 'snail',
    howTo: '先选一件小家具，再点树上的光圈。滑梯、灯笼、花朵……树屋由你决定！' },
];

const BUG_LINES = {
  ladybug: [
    '点点把露珠当镜子照，今天的自己也亮晶晶！',
    '一跳一跳，荷叶会接住我的。你要不要也来试试？',
    '听说远处的莲池里，藏着好多晨光露珠呢。',
  ],
  bee: [
    '嗡嗡嗡～我闻到甜甜的花蜜啦！',
    '节拍响起来的时候，我的翅膀就停不下来。',
    '悄悄告诉你，跟着花瓣掉下来的节奏点头，会更容易哦。',
  ],
  firefly: [
    '嘘，我的屁股会发光，晚上可以给你带路！',
    '月亮升起来以后，花园里会多出好多小星星。',
    '找东西的秘诀是：慢慢地转个圈，让眼睛休息一下。',
  ],
  worm: [
    '扭一扭，画一画，彩虹就从土里长出来啦。',
    '画得不像也没关系，那是只有你能画出来的花。',
    '我最喜欢看颜色混在一起，会变出新的颜色哦！',
  ],
  snail: [
    '慢慢来，才不会错过路边的小花。',
    '我的壳里装着一整个小小的天空，你信不信？',
    '树屋要搭得稳稳的，先从最喜欢的房间开始吧。',
  ],
  butterfly: [
    '我的翅膀上有月光，摸一摸会闪哦。',
    '把碎片拼回原来的样子，蝴蝶就会醒过来。',
    '每一块颜色都有自己的位置，就像每个小朋友一样。',
  ],
};

function buildManifest() {
  const items = [];
  // 标题欢迎
  items.push({
    id: 'title_welcome',
    text: '欢迎来到莉莉兰梦幻儿童乐园！',
    voice: NARRATION_VOICE,
    instruction: NARRATION_INSTRUCTION,
  });
  // 每个小游戏的引导
  for (const g of GAMES) {
    items.push({
      id: `intro_${g.id}`,
      text: g.howTo,
      voice: NARRATION_VOICE,
      instruction: NARRATION_INSTRUCTION,
    });
    items.push({
      id: `title_${g.id}`,
      text: `和${g.character}一起玩${g.title}！`,
      voice: VOICE_MAP[g.bug],
      instruction: CHARACTER_INSTRUCTION,
    });
  }
  // 小虫虫对话
  for (const [bug, lines] of Object.entries(BUG_LINES)) {
    lines.forEach((text, i) => {
      items.push({
        id: `bug_${bug}_${i}`,
        text,
        voice: VOICE_MAP[bug],
        instruction: CHARACTER_INSTRUCTION,
      });
    });
  }
  // 结果鼓励
  items.push({ id: 'result_3', text: '太棒啦！星星都亮晶晶的！', voice: NARRATION_VOICE, instruction: NARRATION_INSTRUCTION });
  items.push({ id: 'result_2', text: '玩得真好！再来一次会更闪哦！', voice: NARRATION_VOICE, instruction: NARRATION_INSTRUCTION });
  items.push({ id: 'result_1', text: '完成啦！你真棒！', voice: NARRATION_VOICE, instruction: NARRATION_INSTRUCTION });
  // 通用引导
  items.push({ id: 'again', text: '再玩一次吧！', voice: NARRATION_VOICE, instruction: NARRATION_INSTRUCTION });
  return items;
}

// ─── Key 管理 ────────────────────────────────────────────────────────────────

function loadKeys() {
  if (!existsSync(KEY_FILE)) {
    console.error(`找不到 Key 文件: ${KEY_FILE}`);
    process.exit(1);
  }
  const raw = readFileSync(KEY_FILE, 'utf-8');
  const keys = [...new Set(
    (raw.match(/\b(?:sk|tp)-[A-Za-z0-9]{20,}/g) || [])
  )];
  if (!keys.length) {
    console.error('Key 文件中没有找到有效的 sk-/tp- Key');
    process.exit(1);
  }
  return keys;
}

// ─── TTS 调用 ────────────────────────────────────────────────────────────────

async function ttsGenerate(text, key, voice, instruction) {
  const payload = JSON.stringify({
    model: MODEL,
    modalities: ['text', 'audio'],
    audio: { voice, format: 'mp3' },
    messages: [
      { role: 'user', content: instruction },
      { role: 'assistant', content: text },
    ],
  });
  const baseUrl = key.startsWith('tp-')
    ? 'https://token-plan-cn.xiaomimimo.com/v1'
    : BASE_URL;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: payload,
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        if (res.status === 401 || res.status === 402 || res.status === 403) {
          throw { fatal: true, message: `HTTP ${res.status}: ${detail}` };
        }
        if (attempt < MAX_RETRIES && (res.status === 429 || res.status >= 500)) {
          await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
          continue;
        }
        throw new Error(`HTTP ${res.status}: ${detail}`);
      }
      const body = await res.json();
      if (body.error) throw new Error(String(body.error).slice(0, 200));
      const b64 = body.choices?.[0]?.message?.audio?.data;
      if (!b64) throw new Error('响应中没有 audio.data');
      return Buffer.from(b64, 'base64');
    } catch (e) {
      if (e.fatal) throw e;
      if (e.name === 'TimeoutError' || e.name === 'AbortError') {
        if (attempt < MAX_RETRIES) { await new Promise(r => setTimeout(r, 2000)); continue; }
      }
      if (attempt === MAX_RETRIES) throw e;
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw new Error('unreachable');
}

// ─── 主流程 ─────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const dryRun = args.includes('--dry-run');
  const onlyIdx = args.indexOf('--only');
  const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

  mkdirSync(OUT_DIR, { recursive: true });
  const keys = loadKeys();
  console.log(`找到 ${keys.length} 个 Key，输出目录: ${OUT_DIR.replace(ROOT + '/', '')}`);

  const items = buildManifest().filter(it => !only || it.id === only);
  if (!items.length) { console.log('没有匹配的项目'); return; }

  if (dryRun) {
    for (const it of items) {
      const exists = existsSync(join(OUT_DIR, `${it.id}.mp3`));
      console.log(`${exists && !force ? '✓ 已有' : '  待生成'}  ${it.id}  [${it.voice}]  ${it.text.slice(0, 30)}…`);
    }
    return;
  }

  let keyIdx = 0;
  let ok = 0, fail = 0, skip = 0;
  const failures = [];

  for (const item of items) {
    const outPath = join(OUT_DIR, `${item.id}.mp3`);
    if (!force && existsSync(outPath)) {
      skip++;
      continue;
    }

    const key = keys[keyIdx % keys.length];
    process.stdout.write(`  ${item.id} [${item.voice}] … `);

    try {
      const audio = await ttsGenerate(item.text, key, item.voice, item.instruction);
      writeFileSync(outPath, audio);
      console.log(`✓ ${(audio.length / 1024).toFixed(0)}KB`);
      ok++;
    } catch (e) {
      if (e.fatal) {
        console.log(`✗ Key 不可用，切换下一个`);
        keyIdx++;
        if (keyIdx >= keys.length) {
          console.error(`\n所有 Key 都不可用: ${e.message}`);
          process.exit(1);
        }
        // 用新 Key 重试当前条目
        try {
          const newKey = keys[keyIdx % keys.length];
          const audio = await ttsGenerate(item.text, newKey, item.voice, item.instruction);
          writeFileSync(outPath, audio);
          console.log(`  ✓ (新Key) ${(audio.length / 1024).toFixed(0)}KB`);
          ok++;
          continue;
        } catch (e2) {
          console.log(`  ✗ ${String(e2.message).slice(0, 80)}`);
          fail++;
          failures.push([item.id, String(e2.message).slice(0, 100)]);
        }
      } else {
        console.log(`✗ ${String(e.message || e).slice(0, 80)}`);
        fail++;
        failures.push([item.id, String(e.message || e).slice(0, 100)]);
      }
    }
  }

  console.log(`\n完成: ✓${ok} 跳过${skip} ✗${fail}  共${items.length}条`);
  if (failures.length) {
    console.log('失败:');
    for (const [id, err] of failures) console.log(`  - ${id}: ${err}`);
    process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
