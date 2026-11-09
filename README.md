# chinese-puzzle-3d
3D 中国传统益智解谜游戏（鲁班锁 / 孔明锁 / 九连环），Three.js

当前是 **PRODUCT-74：六根鲁班锁可玩原型**（只验证手感，不是最终画质）。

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
  render/          three.js：按体素合并成每根一个几何体（只出外表面）、程序化木纹贴图、灯光、OrbitControls
  input/dragMath.ts 纯函数：手指位移 → 格数（带 0.65 迟滞）、射线到轴线的最近点
  input/drag.ts    Pointer Events（鼠标 + 触屏）：选中木条 → 选屏幕上最贴近拖动方向的世界轴 → 整格移动
  game.ts          把逻辑状态和画面连起来：平滑移动、回弹、拆下的木条飞出淡出、解开后的分解展示
  quality.ts       画质分档 high / low
  ui/overlay.ts    步数、已拆数、重置按钮、「解开了」横幅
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
- `tone`：木色。
- `offset`：起始偏移。
- `solution`：已知的拆解顺序，每一步走一格，测试会逐步回放校验。
- `key`：钥匙零件 id，测试会检查起始状态只有它能动、它最先被拆下。

改完保存，`npm run dev` 下刷新页面场景就变了，不用改代码。改完记得跑 `npm test`：如果改坏了（重叠、拆不开、解法步骤不合法），测试会直接指出第几步。

当前数据是一把真实的六根鲁班锁（2×2×6 木条，三对互相垂直），用搜索找出、再用 BFS 校验：起始状态只有实心钥匙 A 能动；先抽出 A（6 步），其余 5 根还要 9 步才全部拆开，一共 15 步。BFS 从起始状态出发最短 13 步可解（边抽钥匙边动别的根）。

## 画质分档

URL 参数 `?q=low` / `?q=high`，不写就自动：手机（UA 或粗指针）或 CPU 核数 ≤ 4 用 low，否则 high。右下角能看到当前档位并切换。

| | high | low |
|---|---|---|
| 抗锯齿 | 开 | 关 |
| 阴影 | 开（1024 阴影贴图 + 地面接触阴影） | 关 |
| 像素比上限 | 2 | 1 |
| 木纹贴图 | 512² | 256² |

## 测帧率 / 首屏

- 页面加 `?fps=1`，左下角显示实时帧率；`window.__game.fps` 也能读。
- Chrome DevTools：Toggle device toolbar 选一款中端手机 → Performance 面板 CPU 选 4x slowdown → Network 选 Slow 4G 并勾 Disable cache → 打开 `?q=low&fps=1`，拖动木条和旋转视角看帧率。
- 自动化：`npm run build && npm run preview`，另一个终端 `npm i --no-save playwright-core && CHROME=/path/to/chrome OUT=/tmp node scripts/smoke.mjs`，会输出首屏时间、拖动时的平均帧率 / p95 帧时间，并截图。

- 拖动距离检查：`node scripts/dragcheck.mjs` 用鼠标和触屏把钥匙 A 分别拖 3.0 / 1.4 / 0.6 / 0.7 格，以及拖 3 格再退回 1 格，输出实际走的格数（应为 3 / 1 / 0 / 1 / 1）。
- 双指缩放检查：`node scripts/pinch.mjs` 会输出捏合前后镜头的方位角 / 俯仰角（应不变）和距离（应变化）；包括第一根手指先按在木条上的情况（木条不能动、步数不变）。

调试钩子（给自动化测试用）：`window.__game.applyMove('A', 'x', 1)`、`playSolution()`、`reset()`、`state`、`camera()`、`lastDrag`。
