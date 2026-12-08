# 松风镇

松风镇是一座在浏览器中运行的可交互 3D 小镇。开镇有 500 名居民，此后人口随镇内出生和死亡变化。居民独立搜索各自的行动，在同一座镇里上学、工作、照护家人、交友和经历人生变化。供水、供电、生产、运输、消费和财政通过实际库存、班次与账本相互影响。

## 快速开始

使用 Node.js 22.12 或更新版本，以及支持 WebGL 2 的浏览器。

```sh
git clone https://github.com/boyisterry/little_town.git
cd little_town
npm ci
npm run dev
```

在浏览器打开终端显示的地址。拖拽可旋转镜头，右键拖拽可平移，滚轮可缩放。点击居民、街区或设施打开详情。

```sh
npm run build:offline
```

双击生成的 `dist/songfeng-town.html` 即可离线运行。开发地址和离线页面分别使用各自的浏览器本地存档。

## 可观察的系统

| 查看位置 | 可以看到什么 |
| --- | --- |
| 居民档案 | 当前行动、交谈、情绪和关系图谱。决策树显示候选概率、影响因素和触发者。人生记录展示成长、照护、学习、用工和家庭变化。 |
| 城镇运行 → 设施、城市系统 | 医院、学校、托育、餐饮、市场、工业与港口。设施详情显示实际在岗人员、容量、检修、库存，以及所接线路的服务范围和供给。 |
| 城镇运行 → 工程、规划与财政 | 工程勘查、审议、出资、工人、用料和验收。账本显示工资、税费、交易和工程拨款。用工规则显示岗位、投递、审核、录用和交接。 |
| 城镇运行 → 供给与治安 | 食材从农场经加工、冷链和市场进入家庭或餐厅。衣物、日用品、建材、备件和医药可以查生产与签收。水电缺口会影响相应设施和居民。 |
| 城镇运行 → 突发事件 | 天气、交通事故和水电故障会改变路径、班次、救助和交谈。可以查看现场居民的对话，也可发起事件演练。 |
| 人口报告 | 封闭人口的出生、死亡和自然增减、年龄分布、实测生育率与全球基准、家庭与托育、最近 100 份死亡报告及长期推演。 |

城镇布局、居民决策、人口概率来源和模型接入见[模拟手册](docs/simulation.md)。长期运行仍会出现关键岗位和物资供应中断，详见[运行验证与已知限制](docs/simulation.md#运行验证与已知限制)。

## 测试与无头运行

```sh
npm test
npm run build
npm run preview
```

测试涵盖居民决策、家庭照护、招聘和转岗、工程、财政及物资与水电供应。生产构建写入 `dist/`，`npm run preview` 可在本地预览。临时推演记录和存档可放入已忽略的 `output/`。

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
| [src/resident-search.js](src/resident-search.js)、[src/decision-library.js](src/decision-library.js) | 居民独立的蒙特卡洛树搜索与共享行动库 |
| [src/population.js](src/population.js)、[src/resident-development.js](src/resident-development.js)、[src/career-market.js](src/career-market.js) | 人口演变、家庭经历、求职、签约和离岗 |
| [src/fertility.js](src/fertility.js)、[src/population-policy.js](src/population-policy.js) | 全球生育基准、实测统计、托育、家庭决策和补助 |
| [src/town-systems.js](src/town-systems.js)、[src/town-finance.js](src/town-finance.js) | 设施、突发事件、规划、工资和财政 |
| [src/food-chain.js](src/food-chain.js)、[src/urban-industry.js](src/urban-industry.js)、[src/utility-network.js](src/utility-network.js) | 餐桌与工业供应链、货运、水电网络 |
| [src/model-runtime.js](src/model-runtime.js)、[src/save-town.js](src/save-town.js) | 居民模型适配与浏览器存档 |
| [tests/](tests/)、[scripts/](scripts/) | Node 测试、离线打包和成长对照实验 |
