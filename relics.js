/* ============================================================
   《海里捞》—— 文物与杂物 SVG 素材库
   ------------------------------------------------------------
   这里用代码画出三件文物的风格化插画（带渐变、高光、质感，
   不是扁平简笔画）。三件文物按关卡顺序：
     第1关 青瓷小碗（青釉刻花小碗）
     第2关 安提凯希拉青年铜像（简化人像轮廓）
     第3关 乌鲁布伦沉船双耳陶罐

   注意：所有渐变都要用唯一 id（uid 参数），
   因为同一页面上会同时出现多份文物图形（拼图碎片等），
   渐变 id 重复会导致串色。
   ============================================================ */

// 三个文物绘制函数，按关卡下标对应
const RELIC_BUILDERS = [
  buildRelicBowl,     // 第 1 关：青瓷小碗
  buildRelicStatue,   // 第 2 关：青铜青年铜像
  buildRelicAmphora,  // 第 3 关：双耳陶罐
];

// 取某关文物的 SVG 内容（viewBox 固定为 0 0 320 240）
function relicSVG(levelIndex, uid) {
  return RELIC_BUILDERS[levelIndex](uid);
}

/* ---------------- 文物图片素材支持（新玩法） ----------------
   规则：同一件文物有两张图——
     play    关卡玩法中的文物图（来自「深海背包」文件夹）
     display 展示环节卡片与文物图鉴的图（来自「文物图鉴」文件夹）
   图片按 320×240 坐标系嵌入（等比缩放居中，不变形），
   因此拼图碎片、幽灵轮廓等原有裁剪逻辑对图片同样适用；
   没有提供图片的关卡自动回退到代码绘制的插画。 */
function relicImagePath(levelIndex, kind) {
  const imgs = LEVELS[levelIndex] && LEVELS[levelIndex].relic.images;
  return imgs ? (imgs[kind] || null) : null;
}
// 拼图画布尺寸：与 play 图片宽高比一致（config 的 shardCanvas），
// 无图关卡默认 320×240。画布与图片同比例，所有碎片都有内容、无透明空片。
function relicCanvas(levelIndex) {
  const c = LEVELS[levelIndex] && LEVELS[levelIndex].shardCanvas;
  return c || { w: 320, h: 240 };
}
// 生成文物图形内容：有图片素材用图片（按画布 W×H 绘制，默认 320×240），
// 没有则回退代码绘制的插画。
function relicContent(levelIndex, uid, kind, W, H) {
  W = W || 320; H = H || 240;
  const path = relicImagePath(levelIndex, kind);
  if (path) {
    return '<image href="' + path + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="xMidYMid meet"/>';
  }
  return relicSVG(levelIndex, uid);
}

/* ---------------- 第 1 关：青瓷小碗 ---------------- */
function buildRelicBowl(uid) {
  return `
  <defs>
    <radialGradient id="${uid}-glaze" cx="38%" cy="28%" r="85%">
      <stop offset="0%" stop-color="#b9e5d0"/>
      <stop offset="45%" stop-color="#7fbfa4"/>
      <stop offset="100%" stop-color="#3f6d58"/>
    </radialGradient>
    <linearGradient id="${uid}-inner" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2c5745"/>
      <stop offset="100%" stop-color="#4c7763"/>
    </linearGradient>
  </defs>
  <!-- 碗身 -->
  <path d="M 58 78 C 58 152 106 198 160 198 C 214 198 262 152 262 78 Z"
        fill="url(#${uid}-glaze)" stroke="#35604f" stroke-width="2.5"/>
  <!-- 碗口内侧壁 -->
  <path d="M 58 78 C 58 106 104 124 160 124 C 216 124 262 106 262 78 C 262 50 216 32 160 32 C 104 32 58 50 58 78 Z"
        fill="url(#${uid}-inner)"/>
  <!-- 口沿高光 -->
  <ellipse cx="160" cy="78" rx="102" ry="26" fill="none" stroke="#e2f4ea" stroke-width="3" opacity="0.95"/>
  <path d="M 72 78 C 72 98 112 118 160 118" fill="none" stroke="#f0fff6" stroke-width="2.4" opacity="0.5"/>
  <!-- 圈足 -->
  <path d="M 136 196 L 184 196 L 178 214 L 142 214 Z" fill="#3a6a57"/>
  <ellipse cx="160" cy="214" rx="20" ry="6.5" fill="#28503f"/>
  <!-- 刻花莲瓣纹（简笔） -->
  <g stroke="#2a5743" stroke-width="1.8" fill="none" opacity="0.6" stroke-linecap="round">
    <path d="M 160 102 C 138 114 128 136 130 160"/>
    <path d="M 160 102 C 182 114 192 136 190 160"/>
    <path d="M 126 98 C 114 116 110 138 114 156"/>
    <path d="M 194 98 C 206 116 210 138 206 156"/>
  </g>
  <!-- 釉面高光 -->
  <path d="M 92 112 C 84 142 96 172 128 188" stroke="#ffffff" stroke-width="10"
        stroke-linecap="round" opacity="0.26" fill="none"/>
  <!-- 开片裂纹 -->
  <g stroke="#28503f" stroke-width="1.1" fill="none" opacity="0.5" stroke-linecap="round">
    <path d="M 122 96 l 7 13 l -5 15 l 9 17"/>
    <path d="M 198 100 l -6 12 l 5 14"/>
    <path d="M 168 40 l 4 12 l -3 10"/>
  </g>
  <!-- 釉面小斑点 -->
  <g fill="#dff2e6" opacity="0.3">
    <circle cx="100" cy="130" r="2.2"/><circle cx="112" cy="152" r="1.6"/>
    <circle cx="222" cy="140" r="2"/><circle cx="236" cy="118" r="1.4"/>
    <circle cx="146" cy="180" r="1.4"/>
  </g>`;
}

/* ---------------- 第 2 关：安提凯希拉青年铜像（简化轮廓） ---------------- */
function buildRelicStatue(uid) {
  return `
  <defs>
    <linearGradient id="${uid}-bronze" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0%" stop-color="#cda063"/>
      <stop offset="45%" stop-color="#8f6a40"/>
      <stop offset="100%" stop-color="#543a22"/>
    </linearGradient>
    <linearGradient id="${uid}-plinth" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7d6850"/>
      <stop offset="100%" stop-color="#4a3a2c"/>
    </linearGradient>
  </defs>
  <!-- 底座 -->
  <path d="M 98 200 L 222 200 L 214 218 L 106 218 Z" fill="url(#${uid}-plinth)" stroke="#3c2e20" stroke-width="2"/>
  <path d="M 98 200 L 222 200" stroke="#9b8568" stroke-width="2.5"/>
  <!-- 左腿（承重腿） -->
  <path d="M 140 158 C 137 176 139 188 143 200 L 156 200 C 153 188 153 176 155 160 Z" fill="url(#${uid}-bronze)"/>
  <!-- 右腿（微屈） -->
  <path d="M 181 158 C 178 178 176 190 172 200 L 158 200 C 163 188 166 174 168 158 Z" fill="url(#${uid}-bronze)"/>
  <!-- 躯干 -->
  <path d="M 132 72 C 123 96 123 126 132 154 L 188 154 C 197 126 197 96 188 72 Z" fill="url(#${uid}-bronze)"/>
  <!-- 颈部 -->
  <path d="M 150 54 L 170 54 L 168 76 L 152 76 Z" fill="url(#${uid}-bronze)"/>
  <!-- 头部 -->
  <circle cx="160" cy="38" r="17" fill="url(#${uid}-bronze)"/>
  <!-- 左臂垂放 -->
  <path d="M 134 82 C 122 98 122 120 130 140 L 142 141 C 136 120 136 100 146 84 Z" fill="url(#${uid}-bronze)"/>
  <!-- 右臂前伸 -->
  <path d="M 186 80 C 206 84 220 88 232 96 L 226 106 C 212 98 198 94 186 92 Z" fill="url(#${uid}-bronze)"/>
  <!-- 右手中所托之物（学界推测为苹果） -->
  <circle cx="245" cy="100" r="11" fill="#7a5a38" stroke="#543a22" stroke-width="1.6"/>
  <!-- 海底铜锈斑（绿色斑块） -->
  <g fill="#5f8f7d" opacity="0.55">
    <path d="M 148 98 q 16 -9 26 4 q -17 7 -26 -4"/>
    <ellipse cx="168" cy="150" rx="10" ry="16"/>
    <ellipse cx="146" cy="180" rx="7" ry="13"/>
    <ellipse cx="181" cy="40" rx="6" ry="5"/>
    <circle cx="127" cy="120" r="4"/>
  </g>
  <!-- 裂纹 -->
  <g stroke="#332416" stroke-width="1.1" fill="none" opacity="0.6" stroke-linecap="round">
    <path d="M 176 76 l 6 10 l -4 12 l 7 14 l -3 10"/>
    <path d="M 140 130 l 8 6 l -3 12"/>
    <path d="M 155 158 l -4 12"/>
  </g>
  <!-- 高光 -->
  <path d="M 138 84 C 130 108 130 128 136 148" stroke="#ecd3a4" stroke-width="5"
        stroke-linecap="round" opacity="0.3" fill="none"/>
  <circle cx="156" cy="32" r="5" fill="#ecd3a4" opacity="0.4"/>`;
}

/* ---------------- 第 3 关：乌鲁布伦沉船双耳陶罐 ---------------- */
function buildRelicAmphora(uid) {
  return `
  <defs>
    <linearGradient id="${uid}-clay" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#d3a06b"/>
      <stop offset="50%" stop-color="#b97f4d"/>
      <stop offset="100%" stop-color="#8a5430"/>
    </linearGradient>
    <linearGradient id="${uid}-clayv" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c08a55"/>
      <stop offset="100%" stop-color="#96603a"/>
    </linearGradient>
  </defs>
  <!-- 口沿 -->
  <path d="M 126 24 L 194 24 L 188 42 L 132 42 Z" fill="#a2683c" stroke="#6f4526" stroke-width="2"/>
  <!-- 瓶颈 -->
  <path d="M 132 42 C 138 56 141 68 145 84 L 175 84 C 179 68 182 56 188 42 Z" fill="url(#${uid}-clayv)"/>
  <!-- 罐身 -->
  <path d="M 145 84 C 114 102 104 142 108 180 C 111 210 128 220 160 220 C 192 220 209 210 212 180 C 216 142 206 102 175 84 Z"
        fill="url(#${uid}-clay)" stroke="#6f4526" stroke-width="2.5"/>
  <!-- 双耳 -->
  <path d="M 147 86 C 120 90 110 106 114 126 C 118 112 130 102 150 98 Z"
        fill="#b97f4d" stroke="#6f4526" stroke-width="2"/>
  <path d="M 173 86 C 200 90 210 106 206 126 C 202 112 190 102 170 98 Z"
        fill="#b97f4d" stroke="#6f4526" stroke-width="2"/>
  <!-- 轮制纹路 -->
  <g stroke="#8a5430" stroke-width="1.6" fill="none" opacity="0.55">
    <path d="M 121 120 C 141 128 179 128 199 120"/>
    <path d="M 115 150 C 139 158 181 158 205 150"/>
    <path d="M 113 180 C 139 188 181 188 207 180"/>
  </g>
  <!-- 海底附着物（钙化斑块） -->
  <g fill="#d8d2c2" opacity="0.85">
    <path d="M 116 194 q 16 -11 31 -2 q -19 11 -31 2"/>
    <path d="M 174 202 q 19 -9 31 0 q -17 9 -31 0"/>
    <circle cx="132" cy="174" r="5"/><circle cx="193" cy="162" r="4"/>
    <circle cx="150" cy="212" r="3.4"/>
  </g>
  <!-- 高光 -->
  <path d="M 118 100 C 108 140 110 180 122 208" stroke="#f2d9b0" stroke-width="8"
        stroke-linecap="round" opacity="0.32" fill="none"/>`;
}

/* ============================================================
   捕捞环节的杂物插画（小尺寸，viewBox 0 0 48 48）
   ============================================================ */
const DEBRIS_BUILDERS = {
  '旧铜钱': buildDebrisCoin,
  '石块': buildDebrisStone,
  '碎贝壳': buildDebrisShell,
  '海蚌': buildDebrisClam,
  '锈蚀金属残片': buildDebrisMetal,
  '海草': buildDebrisWeed,
  '贝壳': buildDebrisShell,
  '陶片': buildDebrisShard,
  '石质碎块': buildDebrisStone,
};

function debrisSVG(name, uid) {
  const f = DEBRIS_BUILDERS[name] || buildDebrisStone;
  return `<svg viewBox="0 0 48 48" class="debris-svg">${f(uid)}</svg>`;
}

function buildDebrisCoin(uid) {
  return `
  <defs><radialGradient id="${uid}-c" cx="35%" cy="30%" r="80%">
    <stop offset="0%" stop-color="#d8b469"/><stop offset="100%" stop-color="#8a6a30"/>
  </radialGradient></defs>
  <circle cx="24" cy="24" r="16" fill="url(#${uid}-c)" stroke="#6f5323" stroke-width="2"/>
  <circle cx="24" cy="24" r="11.5" fill="none" stroke="#6f5323" stroke-width="1.2" opacity="0.8"/>
  <rect x="19.5" y="19.5" width="9" height="9" fill="#6f5323" opacity="0.9"/>`;
}

function buildDebrisStone(uid) {
  return `
  <defs><linearGradient id="${uid}-s" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#9aa7b2"/><stop offset="100%" stop-color="#5d6a75"/>
  </linearGradient></defs>
  <path d="M 10 30 C 8 22 12 14 20 11 C 26 8 34 10 39 16 C 43 22 42 30 37 36 C 30 43 17 41 12 36 Z"
        fill="url(#${uid}-s)" stroke="#46525c" stroke-width="2"/>
  <path d="M 16 28 L 24 18 L 33 26" fill="none" stroke="#dbe4ea" stroke-width="2" opacity="0.5"/>
  <circle cx="33" cy="14" r="2.4" fill="#c3ced7" opacity="0.7"/>`;
}

function buildDebrisShell(uid) {
  return `
  <defs><linearGradient id="${uid}-sh" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#ecd0b4"/><stop offset="100%" stop-color="#c69c7a"/>
  </linearGradient></defs>
  <path d="M 24 43 C 10 35 5 21 10 8 C 19 13 29 13 38 8 C 43 21 38 35 24 43 Z"
        fill="url(#${uid}-sh)" stroke="#a87f5e" stroke-width="2"/>
  <g stroke="#a87f5e" stroke-width="1.3" fill="none" opacity="0.8">
    <path d="M 24 43 L 24 10"/><path d="M 24 43 L 14 11"/><path d="M 24 43 L 34 11"/>
  </g>
  <circle cx="24" cy="43" r="2.6" fill="#8a6448"/>`;
}

function buildDebrisClam(uid) {
  return `
  <defs><linearGradient id="${uid}-cl" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#c9a184"/><stop offset="100%" stop-color="#97705a"/>
  </linearGradient></defs>
  <path d="M 24 40 C 8 38 4 26 10 15 C 18 21 30 21 38 15 C 44 26 40 38 24 40 Z"
        fill="url(#${uid}-cl)" stroke="#7c5945" stroke-width="2"/>
  <g stroke="#7c5945" stroke-width="1.2" fill="none" opacity="0.8">
    <path d="M 24 39 L 24 17"/><path d="M 24 39 L 13 19"/><path d="M 24 39 L 35 19"/>
  </g>`;
}

function buildDebrisMetal(uid) {
  return `
  <defs><linearGradient id="${uid}-m" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#8a6a4a"/><stop offset="100%" stop-color="#4e3822"/>
  </linearGradient></defs>
  <path d="M 12 10 L 30 6 L 41 18 L 36 32 L 20 40 L 8 26 Z"
        fill="url(#${uid}-m)" stroke="#3a2817" stroke-width="2"/>
  <path d="M 16 14 L 35 22" stroke="#b3926a" stroke-width="2" opacity="0.6"/>
  <circle cx="32" cy="28" r="4" fill="#b0562e" opacity="0.75"/>
  <circle cx="20" cy="34" r="3" fill="#b0562e" opacity="0.6"/>`;
}

function buildDebrisWeed(uid) {
  return `
  <g stroke="#4e8a5f" stroke-width="4" fill="none" stroke-linecap="round">
    <path d="M 18 42 C 14 32 22 26 16 12" stroke="#5f9f70"/>
    <path d="M 24 42 C 24 30 18 24 24 10"/>
    <path d="M 30 42 C 34 30 28 26 34 14" stroke="#5f9f70"/>
  </g>`;
}

function buildDebrisShard(uid) {
  return `
  <defs><linearGradient id="${uid}-p" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#c07d52"/><stop offset="100%" stop-color="#8a4f2c"/>
  </linearGradient></defs>
  <path d="M 14 10 L 36 14 L 40 32 L 24 42 L 10 28 Z"
        fill="url(#${uid}-p)" stroke="#6f3d1f" stroke-width="2"/>
  <path d="M 18 16 L 30 24 L 26 34" fill="none" stroke="#e3b48c" stroke-width="1.8" opacity="0.6"/>`;
}
