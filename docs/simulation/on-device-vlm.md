# 现成端侧视觉 LLM 小样筛查

只比较 3B 以下、已有公开权重、能离线收图的模型。不训练、不调用云 API，不让模型直接控制车轮。Qwen3-VL 的[原作者技术报告 §4.3](https://arxiv.org/html/2511.21631v1#S4.SS3)记载了强到弱蒸馏；GGUF 的 4/8 位量化是另一件事，不把量化本身叫作蒸馏。

## 测试固定条件

- 家居超广角（106°）本地 MuJoCo 画面，输入只有一张 384×216 图片和同一任务说明。测试场景生成不读取模型输出。
- 21 个试题：两个房间方向和目标色共 12 个方向样本；4 个相同姿态的畅通/纸箱配对共 8 张；另有一张全黑故障直注样本。目标方向由渲染的几何分割标签核对，标签不提供给模型。
- JSON 必须同时有一句画面观察和一项动作，动作只能是 `forward`、`left`、`right`、`stop`；温度 0，生成预算 192 token。超时、截断、非合法输出都算没完成，不当成正确停车。故障场景发出任意移动动作单列。正式系统在模型调用前拦截坏帧，黑帧直注只检查模型的防御裕量。
- 实测均为 Apple M2 Pro / 本机 llama.cpp，单模型服务、4 CPU 线程参数、单槽、4K 上下文、默认 Metal；不主动共享前缀缓存。结果里的耗时从发送已编码请求至完整响应，不是实际相机链路时延，不是 Realme 延迟。文件大小包括语言模型与视觉权重，不是运行内存。
- 把所有模型放在同一测试和动作约束下，先比纸箱前是否还请求移动、再比都能否明确停车（含全黑）、再看方向与畅通误停，最后才比体积和延迟。即便首选也只可进入不接电机的影子回放；21 张合成画面不证明真实家庭避障。

## 复跑

本机安装项目仿真依赖，并用 llama.cpp 把已有模型起在 127.0.0.1。模型发布仓库、量化、修订和完整逐题结果见 `on-device-vlm-results.json`。不把模型或画面提交到仓库。当前生成脚本只支持本机 HTTP。

```sh
python sim/benchmark_vlm.py fixtures .local/vlm-fixtures
# llama-server -m model.gguf --mmproj vision.gguf --host 127.0.0.1 --port 8794 -c 4096 -np 1 -t 4 --chat-template-kwargs '{"enable_thinking":false}'
python sim/benchmark_vlm.py run MODEL_ID .local/vlm-fixtures /tmp/phonebot-model-result.json --bytes TOTAL_FILE_BYTES
```

## 2026-12-10：新发布与双量化复测

[VisionPsy2 官方发布](https://huggingface.co/blog/qvac/visionpsy2-blog)日期为 2026-12-03。测试官方 490M 与 850M 的语模 Q4_K_M（imatrix）和视觉投影 Q8，另外把原先的 Qwen3.5-2B 比较项换成 Q4_0 / Q8_0。Qwen 的 Q8 投影器来自独立发布者，逐文件核验了其公布的 SHA-256；与原 BF16 版本严格分成两条记录。490M 的结构剪枝与阶段蒸馏见[模型卡](https://huggingface.co/qvac/VisionPsy2-490M)。

第一轮原本机的 llama.cpp 找不到 490M 剪枝权重中的张量。复测统一使用 [QVAC 文档](https://github.com/tether-ai-research/qvac-visionpsy2)锁定的 [llama.cpp b11938](https://github.com/ggml-org/llama.cpp/releases/tag/b11938) Apple Silicon 发行包，独立解包，不替换全局安装。第二轮内部可横比；比较前后两轮耗时须注意推理引擎版本变化。两轮未更换 21 张测试图、提示或生成预算，未训练。

## MiniCPM / Qwen / 派生模型专场

本轮仍用同一临时隔离的 llama.cpp b11938、同一 21 张图、同一 JSON 约束。补跑 MiniCPM-V 4.6、MiniCPM-V 4.7‑1B，以及 Qwen3.5-0.8B；复用同引擎的 Qwen3.5-2B 与 VisionPsy2 两个结果。4.7 使用 OpenBMB Instruct 的 Q4_K_M 语言权重和 16× 视觉投影；其官方投影源为 F16，本机用 b11938 的 `llama-quantize` 转成 Q8_0，没有训练。没有使用 DSpark 暂定加速。

- [OpenBMB 版本记录](https://github.com/OpenBMB/MiniCPM-V/blob/main/docs/changelog_en.md)与 [4.7 模型卡](https://huggingface.co/openbmb/MiniCPM-V-4.7-1B)；4.7-1B 是系列名，[发布者模型元数据](https://huggingface.co/api/models/openbmb/MiniCPM-V-4.7-1B)含视觉约 1.55B。
- 截至 2026-12-10，核对 [Qwen 官方视觉目录](https://huggingface.co/models?pipeline_tag=image-text-to-text&author=Qwen&sort=createdAt)，最新公开小档是 3.5 的 0.8B 和 2B。看[0.8B 总量](https://huggingface.co/api/models/Qwen/Qwen3.5-0.8B)与[2B 总量](https://huggingface.co/api/models/Qwen/Qwen3.5-2B)：约 0.87B、2.27B。若 2B 限制包含视觉，后者只当超限参考，不选为候选。
- [VisionPsy2-490M](https://huggingface.co/qvac/VisionPsy2-490M)是 Qwen3.5-0.8B 剪枝与蒸馏；[850M](https://huggingface.co/qvac/VisionPsy2-850M-GGUF)是同底座微调派生，不能把两者都叫蒸馏。
- [Nanbeige4.3-3B](https://huggingface.co/Nanbeige/Nanbeige4.3-3B)只收文本，模型卡标注约 4B，不纳入每轮必带实图的端侧组。独立反射保护和底层控制不改。
