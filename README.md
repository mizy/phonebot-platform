# PhoneBot Platform

用旧 Android 手机做模块化机器人的唯一智能主控。先在 MuJoCo 验证差速底盘，再评估 USB 执行模块和六自由度机械臂；不为了加功能而增加通用计算板。

**当前状态：3D 相机闭环试跑，尚未完成 G1 或授权采购。** 已有物理模拟、相机策略和只读回放；没有 Android 应用、固件、原理图或可采购物料。文档内的验收值是首轮仿真建议，不是实物性能。

| 从哪里开始 | 内容 |
| --- | --- |
| [整车 3D 装配](index.html#chassis-assembly) · [装配说明](cad/README.md) | 总装、爆炸图，电机与轮轴、手机固定和线束走向 |
| [3D 双画面回放](index.html#camera-loop) · [相机闭环复跑](docs/simulation/camera-loop.md) | 真实物理模拟视频：车载输入、外部观察、动作和安全结果 |
| [仿真控制台](index.html) · [回放格式](docs/simulation/replay-format.md) | 本地导入、看轨迹、事件、逐项验收；演示不算实测 |
| [端侧视觉 LLM 实测](index.html#vlm-benchmark) · [复跑方法](docs/simulation/on-device-vlm.md) | 5 款 3B 以下模型在同批合成画面上的当场判断 |
| [家居小模型与反射层](docs/simulation/home-navigation.md) | 双目标工具调用、故障拦停、家居 3D 双视角回放 |
| [首页准备清单](index.html#build-checklist) | 现场资料、最小物料、软件和动手前的验收 |
| [项目章程](PROJECT_CHARTER.md) · [工作交接](DOT_HANDOFF.md) | 范围、决策权、工作节奏 |
| [独立家居仿真](simulation.html) · [运行方法](docs/simulation/video-decision-loop.md) | ReplicaCAD 公寓与三室一厅、WASD 起点、车载帧和 MuJoCo 步进 |
| [视频决策引擎](docs/architecture/video-decision-engine.md) · [首页架构](index.html#software) | MiniCPM 和 Qwen 根据近期车载帧提出动作，独立安全门授权执行 |
| [系统架构](docs/architecture/system-overview.md) · [设计原则](docs/architecture/design-principles.md) | 手机、USB、执行板和动力边界 |
| [仿真规格](docs/simulation/simulation-plan.md) · [验收标准](docs/simulation/acceptance-criteria.md) | 空载差速底盘、断联停车、扩展预留 |
| [nano-agent 工具和相机帧契约](docs/protocol/nano-agent.md) | 任务白名单、每次模型请求的必带图像及本机边界 |
| [USB 协议草案](docs/protocol/usb-protocol-draft.md) | 模块发现、速度指令、反馈和失效行为 |
| [硬件路线](docs/hardware/hardware-roadmap.md) · [供电研究](docs/hardware/power-architecture.md) | OTG 与 PD 兼容验证、采购前检查 |
| [里程碑](docs/roadmap.md) · [风险](docs/risks.md) · [参与规范](CONTRIBUTING.md) | 门禁、未决项和验证证据 |

首个后续交付：在负责人审核 G0 后，用一台无机械臂的虚拟底盘跑通直行、转向、障碍停车和失联停车，并提交可复跑数据。不以采购来验证原本能在仿真中发现的问题。

项目导览集中在 `index.html`，需要实时模型与 3D 渲染的家居仿真独立用 `simulation.html`。运行 `python3 console/preview.py` 后打开 [Mac 本机预览](http://127.0.0.1:8783/index.html)，在同页切换总览、准备、装配、软件、仿真和验收。无需联网；直接双击文件只支持离线轨迹工作区。自动判定回归：`node --test tests/replay.test.cjs`。3D 回放请先生成本机数据，并通过预览服务打开。尚未发布托管站或接入 Webots 导出器。
