# 松风市

松风市是一座可交互的 3D 城市。全图约 6.19 平方公里，设有 21 个功能分区。老城、新城区和外围种植、养殖区共用市政财政、公共设施和交通网络。农用地约 124 公顷，林地、公园、采掘作业面和待规划地块也有明确边界。开局有 500 名常住居民，此后人口随城内出生和死亡变化，居民独立搜索自己的行动。

## 快速开始

使用 Node.js 22.12 或更新版本，以及支持 WebGL 2 的浏览器。

```sh
git clone https://github.com/boyisterry/little_town.git
cd little_town
npm ci
npm run dev
```

在浏览器打开终端显示的地址。拖拽可旋转镜头，右键拖拽可平移。将鼠标指向想看的位置，再滚动滚轮即可拉近，触屏上用双指缩放。近景的画面短边约 8 米，可以查看居民和建筑细节。点击「回到全景」可复位。地图上的「用地」开关显示分区边界。点击「北原种植带」「西南农牧带」或直接点击田地和牧场，可以查面积、排岗、产出和最近一次发运。

```sh
npm run build:offline
```

双击生成的 `dist/songfeng-town.html` 即可离线运行。开发地址和离线页面分别使用各自的浏览器本地存档。

## 可观察的系统

| 查看位置 | 可以看到什么 |
| --- | --- |
| 居民档案 | 当前行动、交谈、情绪和关系图谱。决策树显示可行与已访问方案、概率达到 1% 的安排及其影响因素。记录包括就医和陪诊、成长、学习、用工和家庭变化。 |
| 城市运行 → 城市系统 → 分区规划 | 查看有面积的用地分区、保护区和预留地，以及按当前路网计算的货运距离。 |
| 城市运行 → 设施、规划与财政 | 查看学校、医院、市场、厂区和港口的在岗人员、容量、检修与供给。市政账本记录工资、税费、交易和工程拨款。 |
| 城市运行 → 供给与治安 | 食材和密封即食餐的生产、签收与家庭用餐，衣物、日用品、建材、备件和医药的生产及签收。水电页面显示最近实供、达到基础用量的居民及剩余供给。 |
| 城市运行 → 突发事件 | 天气、交通事故和水电故障会改变路径、班次、救助和交谈。可以查看现场居民的对话，也可发起事件演练。 |
| 人口报告 | 封闭人口的出生、死亡和自然增减、年龄分布、实测生育率与全球基准、家庭与托育、最近 100 份死亡报告及长期推演。 |

城镇布局、居民决策、人口概率来源和模型接入见[模拟手册](docs/simulation.md)。供需、就业、建造、财政和故障恢复的核查方法见[世界规则审计](docs/simulation.md#审计怎么运行)。

## 测试与无头运行

```sh
npm test
npm run build
npm run preview
```

测试涵盖规划边界、跨河路网、居民决策、家庭照护、就业、工程、财政及物资与水电供应。用 `node scripts/audit-city.mjs 14573 5` 无头推演五年，汇总实际供给、税款、工资债权、工程、抢修和人口变化。用 `node scripts/audit-resident-choices.mjs 14573 47903` 核对开局完整候选及分组概率。审计结果输出到终端，游玩进度由浏览器保存。

下面的示例按指定开镇种子推演 365 天，最后汇总人口、镇库余额与用工结果。按日推演一次最多运行 50 个模拟年，每次最多推进 42 天。普通模式下的道路、会面与活动按分钟演算。

```sh
node --input-type=module <<'NODE'
import { createSimulation } from './src/simulation.js'

const town = createSimulation(14573)
const days = 365
town.command('era-begin', days)
for (let elapsed = 0; elapsed < days; elapsed += 42) {
  town.command('era-step', Math.min(42, days - elapsed))
}
town.command('era-end')

console.log({
  population: town.state.residents.length,
  treasury: town.state.urban.budget,
  labor: town.state.urban.labor.totals,
})
NODE
```

成长参数的对照实验可用 `node scripts/calibrate-development.mjs` 运行，结果以 JSON 输出。

## 代码结构

| 路径 | 职责 |
| --- | --- |
| [src/main.js](src/main.js)、[src/scene.js](src/scene.js) | 浏览器界面、Three.js 场景、镜头与角色显示 |
| [src/simulation.js](src/simulation.js)、[src/world-data.js](src/world-data.js) | 模拟入口、分钟和日结算、地图、设施与交通 |
| [src/city-planning.js](src/city-planning.js)、[src/watershed.js](src/watershed.js)、[src/emergency-housing.js](src/emergency-housing.js) | 分区用地、流域结算与火灾安置 |
| [src/resident-search.js](src/resident-search.js)、[src/decision-library.js](src/decision-library.js) | 居民独立的蒙特卡洛树搜索与共享行动库 |
| [src/population.js](src/population.js)、[src/resident-development.js](src/resident-development.js)、[src/career-market.js](src/career-market.js) | 人口演变、家庭经历、求职、签约和离岗 |
| [src/fertility.js](src/fertility.js)、[src/population-policy.js](src/population-policy.js) | 全球生育基准、实测统计、托育、家庭决策和补助 |
| [src/town-systems.js](src/town-systems.js)、[src/town-finance.js](src/town-finance.js) | 设施、突发事件、规划、工资和财政 |
| [src/food-chain.js](src/food-chain.js)、[src/urban-industry.js](src/urban-industry.js)、[src/utility-network.js](src/utility-network.js) | 餐桌与工业供应链、货运、水电网络 |
| [src/model-runtime.js](src/model-runtime.js)、[src/save-town.js](src/save-town.js) | 居民模型适配与浏览器存档 |
| [tests/](tests/)、[scripts/](scripts/) | Node 测试、无头规则与决策审计、离线打包和成长对照实验 |
