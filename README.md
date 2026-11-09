# chinese-puzzle-3d
3D 中国传统益智解谜游戏（鲁班锁 / 孔明锁 / 九连环），Three.js

当前是 **PRODUCT-76：六根鲁班锁品质样张**（在 PRODUCT-74 可玩原型上提升画质、动效和声音；玩法、数据格式不变）。

## 运行

需要 Node 18+。

```bash
npm install
npm run dev        # 本地开发 http://localhost:5173
npm test           # 单元测试（Vitest）
npm run build      # 产出 dist/（tsc 类型检查 + vite build）
npm run preview    # 预览 dist/ http://localhost:4173
```

玩法：按住一根木条沿轴拖动（一次走整格），被挡住会回弹。手指移动按抓取点的 3D 位置换算成格数（考虑透视）：超过上一格 0.65 格才走下一格，往回拖也一样，拖动中木条会往空着的下一格轻微探出作为预览；拖空白处旋转视角，滚轮 / 双指缩放。双指手势只缩放不旋转：第二根手指落下时，会撤销第一根手指已经造成的转动，所有手指抬起前都不能旋转。
只有钥匙那根（A，实心的）能先抽出来；全部拆开后出现「解开了」。「重置」会把木条和镜头一起复位。

## 架构

```
src/
  core/            纯 TypeScript 体素逻辑，不依赖 three.js
    puzzle.ts      createState / canMove / applyMove / isSolved / resetState
    types.ts       数据类型（PuzzleDef、PieceDef、MoveDef）
  data/
    puzzles/luban6.json   六根鲁班锁数据：零件体素、木色、起始偏移、已知拆解顺序
    loadPuzzle.ts         读取 + 轻量校验
  render/
    scene.ts       渲染器 / 镜头 / 灯光 / 地面；先用平面几何 + 纯色出首帧，再懒加载 upgrade
    upgrade.ts     （懒加载）烘焙圆角网格、CC0 木纹贴图、按档位的环境光、木头材质
    meshes.ts      读取 public/meshes/<id>.bin（meshopt 压缩），按体素哈希匹配，不匹配就退回运行时直角几何
    woodMaterial.ts 三平面映射木头材质：侧面顺纹（沿长轴）、端面用端面纹理；法线 + 粗糙度打包贴图；烘焙 AO
    contactShadow.ts 接触阴影（只在有东西动时重画）
    post.ts        （懒加载，仅中 / 高档）GTAO、Bloom、景深、SMAA
    finale.ts      解开时的火花粒子 + 光脉冲
    pieceGeometry.ts 运行时直角几何（首帧 + 数据被改动时的兜底）
  anim/easing.ts   缓动曲线（纯函数，有单测）
  audio/           WebAudio 合成木头碰撞声（每种 2–3 个变体随机播放），每次播放都记日志
tools/
  bake-meshes.mjs  从 JSON 烘焙圆角网格（npm run bake；dev / build 前自动跑，数据没变就跳过）
  prepare-textures.py 生成 public/tex/ 下的贴图（一次性，产物已提交）
  input/dragMath.ts 纯函数：手指位移 → 格数（带 0.65 迟滞）、射线到轴线的最近点
  input/drag.ts    Pointer Events（鼠标 + 触屏）：选中木条 → 选屏幕上最贴近拖动方向的世界轴 → 整格移动
  game.ts          把逻辑状态和画面连起来：平滑移动、回弹、拆下的木条飞出淡出、解开后的分解展示
  quality.ts       画质分档 low / mid / high + 自动检测
  ui/overlay.ts    步数、已拆数、重置、设置面板（画质、声音）、「解开了」横幅
tests/
  luban6.test.ts   数据 / 规则 / 拆解顺序 / BFS 可解性测试
  bfs.ts           仅测试用的广度优先搜索（不打进产品包）
```

规则（`src/core/puzzle.ts`）：

- 每个零件 = 一组整数体素 + 整数偏移。
- 零件沿 ±X/±Y/±Z 走一格，前提是走完后的体素不跟任何其他（未拆下的）零件重叠。
- 某个零件的包围盒跟剩下零件的包围盒不再相交，就算「拆下」，之后不再参与碰撞；只剩最后一根时它也算拆下。
- 全部拆下 = `isSolved`。

动画只沿当前移动的那根轴插值，并且一步只在合法格之间插值；被挡住时只往反方向（而且只在反方向空着时）回弹，所以画面上不会穿模。

## 修改数据文件

`src/data/puzzles/luban6.json` 里每根木条是：

```json
{ "id": "A", "axis": "x", "tone": "#e2b47a", "offset": [0, 0, 0], "voxels": [[-3, -1, -2], ...] }
```

- `voxels`：这根木条占的格子，坐标是整数，一格 = `unit` 个世界单位。删几个格子就是开个榫口，加格子就是加长。
- `axis`：木条的长轴，只影响木纹方向。
- 圆角网格是按体素烘焙的：改了 `voxels` 后，`npm run dev` / `npm run build` 会自动重新烘焙（也可以手动 `npm run bake`）；如果没重新烘焙，被改动的那根会自动退回直角几何，照样能玩。
- `tone`：木色。
- `offset`：起始偏移。
- `solution`：已知的拆解顺序，每一步走一格，测试会逐步回放校验。
- `key`：钥匙零件 id，测试会检查起始状态只有它能动、它最先被拆下。

改完保存，`npm run dev` 下刷新页面场景就变了，不用改代码。改完记得跑 `npm test`：如果改坏了（重叠、拆不开、解法步骤不合法），测试会直接指出第几步。

当前数据是一把真实的六根鲁班锁（2×2×6 木条，三对互相垂直），用搜索找出、再用 BFS 校验：起始状态只有实心钥匙 A 能动；先抽出 A（6 步），其余 5 根还要 9 步才全部拆开，一共 15 步。BFS 从起始状态出发最短 13 步可解（边抽钥匙边动别的根）。

## 画质分档

URL 参数 `?q=low|mid|high` 或右上角 ⚙ 设置面板手动选（存在 localStorage，「自动」恢复检测）。自动检测：手机 / 平板（UA 或粗指针）或软件渲染 / 弱 GPU → 低；桌面 CPU 线程 < 8 → 中；否则高。

| | 低 low | 中 mid | 高 high |
|---|---|---|---|
| 圆角网格（烘焙，三角形 / 根） | 300（低模） | 2400 | 2400 |
| PBR 木纹（颜色 + 法线 + 粗糙度，侧面 + 端面） | 512² 侧面 + 256² 端面；只取主投影方向，每像素采样颜色 1 次 + 法线/粗糙度打包图 1 次 | 1k 侧面 + 512² 端面，三平面混合 | 同中档 |
| 材质 | Standard | Physical + 清漆 clearcoat | Physical + 清漆 clearcoat |
| 环境光（RoomEnvironment） | 9 系数球谐光照探针（只有漫反射） | PMREM（漫反射 + 反射） | PMREM |
| ACES 色调映射 | ✓ | ✓ | ✓ |
| 接触阴影（只在有东西动时重画） | 128²，等木条停下后才重画一次 | 512² | 512² |
| 烘焙 AO（榫口内角变暗） | ✓ | ✓ | ✓ |
| 实时软阴影 | — | 1024² PCF Soft | 2048² PCF Soft |
| 屏幕空间 AO（GTAO） | — | 半分辨率 | 全分辨率 |
| Bloom | — | 轻微 | 轻微 |
| 抗锯齿 | — | SMAA | SMAA |
| 景深 | — | — | ✓（轻微） |
| 像素比上限 | min(设备像素比, 1.5) | min(设备像素比, 2) | min(设备像素比, 2) |
| 全部动效 + 声音 | ✓ | ✓ | ✓ |

后期（GTAO / Bloom / 景深 / SMAA）单独打成一个包，低档不会下载。

网格解码用 meshoptimizer 的纯 JS 解码器（不用 WASM）：线上站点的 CSP（`script-src 'self'`，没有 `'wasm-unsafe-eval'`）会拦 WASM 编译。

## 动效与声音

- 每一步是 0.16 s 的缓出（easeOutCubic）；钥匙 A 往空格移动时用带回弹的弹簧曲线（过冲约 15%，只在前面那格空着时才用，所以不会穿模），抽出那一下有轻微晃动。
- 被挡住：木条往反方向回弹（反方向空着时）+ 轻微屏幕震动；手机上 `navigator.vibrate(18)`。
- 解开：木条以慢动作分解、绕自身长轴轻转后回正，火花粒子 + 光脉冲（中 / 高档有 Bloom），镜头先拉远再慢慢推近并环绕。
- 声音全部用 WebAudio 现场合成（不是录音，没有版权问题）：落格「嗒」3 个变体、被挡「咚」2 个、抽出「啵」2 个，每次随机挑、不连续重复，并带轻微音高 / 音量抖动。设置里可关。`window.__game.soundLog` 记录每次播放；`npm run export-sounds` 把各个变体导出成 WAV。


## 第三方造型许可（PRODUCT-77 九根）

九根「小菠萝」体素与拆解序列改编自 [榫卯图志 / Chinese Joinery](https://chinesejoinery.com/zh/luban-lock/pineapple-small/)（兰木），源站写明 **许可 CC BY 4.0**（详见 `LICENSES.md` 引文）。游戏内 `#luban9` 界面底部有出处与许可证链接；本仓库做了体素/逐步解法转换与改编。

## 素材来源

见 `public/tex/SOURCES.md`。贴图：Poly Haven「Cherry Veneer」（CC0），端面纹理和声音由本仓库脚本生成（CC0）。

## 测帧率 / 首屏

- 页面加 `?fps=1`，左下角显示实时帧率；`window.__game.fps` 也能读。
- Chrome DevTools：Toggle device toolbar 选一款中端手机 → Performance 面板 CPU 选 4x slowdown → Network 选 Slow 4G 并勾 Disable cache → 打开 `?q=low&fps=1`，拖动木条和旋转视角看帧率。
- 自动化：`npm run build && npm run preview`，另一个终端 `npm i --no-save playwright-core && CHROME=/path/to/chrome OUT=/tmp node scripts/smoke.mjs`，会输出首屏时间、拖动时的平均帧率 / p95 帧时间，并截图。

- 拖动距离检查：`node scripts/dragcheck.mjs` 用鼠标和触屏把钥匙 A 分别拖 0.4 / 0.6 / 0.7 / 1.0 / 1.4 / 2.0 / 3.0 格，以及拖 3 格再退回 1 格，输出实际走的格数（应为 0 / 0 / 1 / 1 / 1 / 2 / 3 / 1），`allOk` 汇总。
- 双指缩放检查：`node scripts/pinch.mjs` 跑 8 种情况（第一根手指在空白处 / 木条上 × 张开 / 捏合 × 两种漂移距离），输出捏合前后镜头的方位角 / 俯仰角（应不变）和距离（应变化），木条不能动、步数不变，`allOk` 汇总。

调试钩子（给自动化测试用）：`window.__game.applyMove('A', 'x', 1)`、`playSolution()`、`reset()`、`state`、`camera()`、`lastDrag`、`stats`（首帧 / 完整画面就绪时间、每根三角形数）、`soundLog`、`piecePos(id)`、`finale`、`shakes`。

十二根「Altekruse / 十二柱」体素改编自 [榫卯图志 / Chinese Joinery](https://chinesejoinery.com/zh/luban-lock/twelve-piece/)（兰木），源站写明 **许可 CC BY 4.0**（详见 `LICENSES.md`）。游戏内 `#luban12` 界面底部有出处与许可证链接；拆解序列在该几何上搜索并逐步碰撞验证。

鸳鸯扣（`#yuanyangkou`）铁丝造型按 [不正常魔術方塊 鴛鴦扣](https://abnormalcube.blogspot.com/2021/12/puzzle-and-perplex-mandarin-duck.html) 照片描摹；线径/间隙/弯半径等均标 **ESTIMATE**（见 `src/yuanyangkou/geom.ts`）。解法依据抖音益智铁教程（左固定、右从下翻转 180°、上抽）。可复用模块 `src/ironring/`（API.md）。
