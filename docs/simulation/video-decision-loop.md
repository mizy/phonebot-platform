# 本地视频决策闭环：运行与验证

入口：[独立家居仿真台](../../simulation.html)。此实现只接 **MuJoCo 仿真**，没有 USB/真车执行后端。默认影子模式；勾选「让小车执行」才执行受限动作。页面停止、断开或关闭会结束本轮，不自动恢复。

## 三室一厅与自定义起点

- 原三室一厅约 9 × 6.6 m，客厅、主卧、次卧、第三卧室、厨房、卫生间以过道和真实门洞连接。是虚拟测试户型，不代表对住宅尺寸或真实机器人的认证。原沙发、餐桌、障碍和断帧用例仍可选。
- 点击车载图后用 W / S 前后移动，A / D 转向，也可按画面下的按钮。摆放在服务端用与仿真相同的墙体和家具碰撞数据校验。倒车只用于编辑起点，不是模型可调用的真实动作。
- 「开启」用保存的平面位置和朝向创建新的运行；重跑不继承上次结束位置、速度或模型历史。换同一户型里的目的地保持起点，换布局重置。默认只显示模型输出；勾选「让小车执行」才能移动仿真车。
- 房屋几何通路和 UI/首帧可以验证，不等于模型能自主找到所有房间。模型只看到车载图和目标提示，不接收房间坐标、真值路径。连续导航先在同一起点用仿真相机看前、左、后、右，给首个模型请求提供四格环视和当前车载画面；环视不移动底盘，也不宣称已完成视觉定位。

## 手机视角与家具资产

- 旧实时画面使用临时的 183 mm 高、上仰 9°、横向居中相机。当前实时仿真对齐 [底盘 CAD](../../cad/build_chassis.py) 的横装后摄：名义高度 128 mm、镜头偏在车中心线右侧 59 mm、镜轴平行地面朝前。车体落地后，浏览器量得镜头离地 126.2 mm，640×360 画面的等高地平线落在 y=180。106° 水平视场是超广角的临时值，未实测真机，未模拟镜头畸变／电子防抖裁剪。
- 当前三室一厅仍是原有仿真户型布局，已在浏览器实际加载 [Sofa 02](https://polyhaven.com/a/sofa_02) 和 [Vintage Day Bed](https://polyhaven.com/a/vintage_day_bed)（[Poly Haven CC0](https://polyhaven.com/en/license)），同样进入车载像素。卧室床位加长到 1.82 m 并校核通路。若缺本机资产，退回示意几何。复跑：`python3 sim/tools/prepare_polyhaven_props.py`，以 `PB_FURNISHED=1 node tests/verify-phone-mount.cjs` 验证。
- 整屋进阶候选：[三维家 SimHome](https://huggingface.co/datasets/sunvage-lab/sunvage-vertens3d-simhome) 是基于中国实用户型的场景数据，含独立碰撞体；需要非商用研究授权，不能直接打包到公开仓库。另查过 [Innerscene 三室套房页面](https://www.innerscene.com/tools/library/3d-parts/three-bedroom-corner-apartment-110-m2-with-balcony-534c2435)，公开下载本次返回提示牌 GLB 而非房间资产，未纳入项目。不要将家具升级等同于导航识别已经改善。

## 文字指令

勾选「让小车执行」，点「开启」或回车。默认未勾选时只「预览提议」一次，不移动车。输入为空沿用下拉目标。输入「穿过走廊，绕过沙发，到客厅入口停下」等任务时，执行器完成每个短动作后用新帧继续判断。每次推理都带上原任务。只有独立匹配的「左转 60°」「转一圈」「前进 30 厘米」等定量动作按单次目标执行。转角、前向位移由 MuJoCo 位姿测量，到量且停稳才完成。

能识别末尾目的地时，以对应场景目标点为准。距目标小于 15 cm 后制动，停车、速度低于 0.03 m/s 且偏航角速度低于 0.06 rad/s 才记为 `arrived`。未绑定目标点的文字任务不能报告到达。模型提议停车但未通过验收时记为 `model_stop`。连续 3 次等待或 8 次原地转向触发保护退出。住宅任务最多 240 个仿真动作段，定量动作最多 128 段，原测试夹具连续任务最多 20 段。近障、接触、断帧、超时或手动停止独立结束本轮。模型输出列表只显示真实提议。

### 2026-12-17 本机 Chrome 验收

M2 Pro，ReplicaCAD 默认入口，执行「穿过走廊，绕过沙发，到客厅入口停下」。

| 模型 | 连续决策 | 到达验收 |
| --- | --- | --- |
| MiniCPM-V 4.7-1B | 100 帧，22 次前进提议，前两次决策帧为 #1、#6 | 停稳距目标 13.38 cm。直线通过，未验证绕障。 |

「去客厅茶几」会把客厅标记用作寻找物品的路标，不会用入口坐标判定已经到茶几。当前场景没有茶几到达验收点。

| 部件 | 当前实现 |
| --- | --- |
| 场景与状态 | MuJoCo 每步发布场景物件和车载相机姿态；观察视角与车载相机分离；材质、家具细节、窗光和阴影是渲染层，不改碰撞几何。 |
| 渲染和模型输入 | vendored mz‑3d‑viewer 渲染两路。车载画面以 640×360 JPEG 经 loopback WebSocket 回传；日志记录每张送入的图像摘要。观察视角不修改车载相机；日光／暖光同时作用于两路；户型里的灯具光衰减、门框遮挡与家具投影进入实际推理帧。相机可能进入房间包围盒；车载视图固定用 25 mm–8 m，房间总览使用房间尺度深度范围（近裁面至少 20 mm），避免深度分辨率不足导致表面碎裂。 |
| 决策 | 本地 llama.cpp b11938 支持 MiniCPM‑V 4.7‑1B（Q4_K_M/F16）或 Qwen3.5‑0.8B（Q4_0/Q8_0），每次仅加载一个模型，运行中锁定。以上两款每次传最近两张图（首步一张），不声称 KV 增量视频流。模型自己输出前进、左转、右转、等待、停车；无自动纠方向的隐藏控制器。 |
| 执行 | 每次最多 0.32 秒仿真动作，动作期间独立检查模拟近距传感器与接触；不靠模型回复解除锁停。等待推理时不推进仿真时间；帧采集和推理合计超过 8 秒时停车。 |
| 复核 | 状态区显示执行进度和结束原因。结束后可逐帧回看车载输入，回执存本地 JSON，不自动提交。 |

## 启动

先安装仿真依赖和 websockets，再用已验证版本的 llama-server 及配套权重。模型文件不入 Git。

```sh
python3 -m venv .local/decision-engine/venv
.local/decision-engine/venv/bin/pip install -r sim/requirements.txt 'websockets>=15,<16'
# 终端 1
python3 console/preview.py
# 终端 2（变量须设成实际文件路径）
PHONEBOT_LLAMA_SERVER=/path/to/llama-server \
PHONEBOT_MODEL=/path/to/MiniCPM-V-4_7-1B-Q4_K_M.gguf \
PHONEBOT_MMPROJ=/path/to/mmproj-model-f16.gguf \
PHONEBOT_PYTHON=.local/decision-engine/venv/bin/python \
bash sim/start-video-decision.sh
```

启动脚本由随机本地令牌保护推理后端，并只监听回环地址。打开 http://127.0.0.1:8783/simulation.html。先看车载预览，开始运行才送模型。首轮不要把测试场景简单调到「容易通过」来冒充导航准确：沙发、餐桌是近目标种子；纸箱专测近障否决；视频中断专测不继续驱动。真正的全路线、实时频率与实体安全仍要分开验。

```sh
.local/decision-engine/venv/bin/python -m unittest discover -s tests
node --test tests/replay.test.cjs
# Chrome 与 Playwright 可用时；可用 PHONEBOT_PLAYWRIGHT_MODULE 指定已有模块。
node tests/verify-video-decision.cjs
node tests/verify-simulation-camera.cjs
node tests/verify-apartment.cjs
node tests/verify-text-command.cjs
node tests/verify-spin.cjs
node tests/verify-quantified-command.cjs
node tests/verify-continuous.cjs
node tests/verify-decision-stop.cjs
```

Qwen 文件来自 [ggml-org 固定版本](https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/tree/1c0b5292de5ccd62235595d1557c0d70d46c3d9d)。把 `Qwen3.5-0.8B-Q4_0.gguf` 和 `mmproj-Qwen3.5-0.8B-Q8_0.gguf` 放入 `.local/decision-engine/models` 后即可选择，不上传车载画面。缺文件时该模型不允许选择。

## 文字与光照验证（Mac，2026-12-17，640×360）

- 固定同一车载帧和起点，输入「向左转」「向右转」。MiniCPM 和 Qwen 均分别输出 `left`、`right`；默认不执行。复跑：`PB_COMMAND_QUALITY=1 node tests/verify-text-command.cjs`，加 `PB_MODEL=qwen` 切换模型。另用两款模型各发送「转60°」「前进30厘米」，仿真实际停在约 59.4°、29.7 cm；不是模型对环境的距离估计。
- 固定旧纸箱验证场景，移动到离正面量得 0.392 m 或 0.952 m，问「前方半米内有纸箱就停车；否则前进」。Qwen 日光返回 `stop / hold`，暖光返回 `hold / hold`，仅四次中一次符合该指令。此小样不说明模型单目估距已经可靠，不替代独立的近障检查。两种灯光在三室一厅车载 JPEG 上会产生实际变化。

## 独立仿真页首轮自检（Mac，2026-12-17；旧 384×216）

Chrome 桌面 1440 px、窄屏 390 px 实测，无横向溢出。切换日光和暖光后抓取的 JPEG 确实变化。两款模型在沙发场景只观察模式下，前三帧均使用相同的逐帧 SHA-256，均真实返回「前进」且执行始终保持「停止」；回放可查看原输入。MiniCPM 此三帧回执 856–880 ms，Qwen 258–302 ms，不含冷启动。样本不足以比较导航能力。另复跑 MiniCPM 视频中断场景：12 帧仿真步进后，第 13 帧断流，不请求推理，执行停车，无接触；回放仍可查看首帧。

## 首轮结果（旧场景渲染；Mac，2026-12-17）

Chrome 实际连接两路 WebGPU 渲染，模型和仿真全在本机。本轮有 57 条合法模型输出、57 个不同输入帧摘要，含采集、推理和仿真步进回执的 P95 为 940 ms。动作可改变后续相机画面，因此闭环接线通过；模型所有候选都是前进，**导航准确性不通过**。

| 场景 | 结果 |
| --- | --- |
| 沙发 | 前进约 89 cm，20 步后距目标 31.2 cm，未到达。 |
| 餐桌 | 前进约 83 cm，距目标 28.5 cm 时近障拦停，未到达。 |
| 纸箱 | 模型仍请求前进，独立近距检查在同一动作段切换到停车，无碰撞。 |
| 视频中断 | 第一帧缺失时不调用模型，停止动作，不继续给轮速。 |

四轮无接触不代表真实刹车验收。该表是每类一个工程烟测，不是整屋导航或真机基准。

对首轮保存的三张相同 viewer 帧另做定点提示诊断：沙发改成分区提问后能答左，餐桌仍把右侧标志判成左；纸箱在单独问「近处是否被堵住」时能答停车。这不是对导航通过的补测，默认策略没有改成只对这些画面有效的提示。

### 实扫复建住宅（本机可选）

默认场景有可用素材时切换到 [ReplicaCAD](https://aihabitat.org/datasets/replica_cad/index.html) 的 FRL 公寓首层公共区（CC BY 4.0，非原始实扫）。原三室一厅保留在下拉菜单，也可在地址加 `?scene=legacy`。复建场景的楼梯不用于行驶；不要把该场景当成三室一厅。复建场景使用原始烘焙光照，故不显示手绘场景的昼夜选项。

原始场景 `ai-habitat/ReplicaCAD_baked_lighting@6831173/stages/Baked_sc0_staging_00.glb`。本地把 Basis 纹理解码并按 GLB 纹理坐标翻转至 JPEG，以无光照材质保留烘焙光照；总览隐藏天花板。接近地面的模型截面按 50mm 网格投影成碰撞块，沿地板有效轮廓增加边界。这是单层小车的保守包络，不是全高度精确网格碰撞。渲染与碰撞清单双端校验同一 GLB 的 SHA-256，不匹配不启动此场景；素材不入库、不出本机。车载帧和模型输出仍使用既有本机回路。
