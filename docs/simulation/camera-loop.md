# 3D 相机闭环：采购前先找出失控条件

[本机双画面回放](http://127.0.0.1:8783/index.html#camera-loop)同时显示车载输入、外部场景，时间条和事件共用同一时刻。外部画面、路线真值、障碍距离和碰撞只做评分，**不喂给控制器**。录像是实际物理仿真渲染，不是手写轨迹演示。

## 这一版到底在测什么

本机 Webots R2025a 暂无法启动内部通信服务。先用 **MuJoCo 4.1.0** 做可跑的局部闭环，不改目标 Webots 的项目决策。模型有质量、重力、摩擦、碰撞、两轮关节和车载相机。固定相机每 64 ms 给控制器一帧 192 × 144 RGB。轻量、可解释的像素分类器以合成材质色训练，只识别蓝色引导和红色障碍；控制策略利用这些输出选动作。不是通用识别模型、没有人行导航或避障绕行。

动作接口是 `forward`、`reverse`、`left`、`right`、`stop`。左/右带角速度，可原地转也可弧线走；前进、倒车和转速均有限幅。当前只有前摄，**自主控制器不倒车**。倒车由有明确边界的空场脚本单独验证；实车走这条能力前需后向感知和独立停止条件。视频缺失或无法识别引导时锁止，不能靠下一帧自动解锁。USB/PD、Android 后台和实体急停尚未验证。

## 本轮矩阵

- 正例：连续弯与红障碍；弱光且起点横向偏移；低抓地。要求前进超过 2 m、横偏峰值 ≤ 11 cm、无碰撞/翻倒、识别红障碍且停稳余隙 ≥ 10 cm。这些是本试验的临时门槛，不替代 G1 所有门槛。
- 故障：行进中将视频输入置空；要求 128 ms 内撤销驱动，之后累计路程 ≤ 9 cm，最终保持静止。在 16 ms 和 8 ms 记录步长复跑（对应 2 ms / 1 ms 物理子步）。
- 基本动作：独立于 AI 的空场脚本，分别要求前进 > 15 cm、倒车 > 7 cm、左右各转过正确方向且超过 25°、最终持续停稳。它不替代名义工况 1 m / 90° 精度验收。
- 反例：同一个相机模型，红障碍换为无标记灰障碍。必须作为失败或待解决场景保留，不能用红色路标通过证明识别通用障碍。
- 真实部署前仍需通过无标记障碍、逆光/阴影、视频卡帧与延迟、真实地面摩擦/执行端保护和 G4 台架等。此版**不构成电机采购批准**。

## 复跑

使用 Python 3.12、FFmpeg。运行 `python3.12 -m venv .local/sim-env`，再由该环境 `pip install -r sim/requirements.txt`。所需 Python 包仅供本地模拟，不是 Android 运行时。运行示例：

```bash
P=.local/sim-env/bin/python
for case in nominal primitives dim low-grip video-loss unmarked; do
  "$P" sim/run_camera_course.py "$case" ".local/camera-v1/$case-16" --revision camera-course-v1
done
"$P" sim/run_camera_course.py video-loss .local/camera-v1/video-loss-8 --step 8 --revision camera-course-v1
python3 console/preview.py
```

这些命令要求新输出目录；保留旧数据时换路径。相机回放页自动读取上面六个固定名字与 8 ms 对照，原始日志、相机帧和视频留在 .local，不上传、不入库。公开仓库只含实现、测试和[运行摘要](camera-loop-results.json)。引擎文档：[MuJoCo Python bindings](https://mujoco.readthedocs.io/en/stable/python.html)。
