# PhoneBot 回放记录 v1

控制台只读 JSON 轨迹，不连接机器人，也不执行 Webots。可以直接打开仓库根目录 `index.html`，选内置演示或导入本地记录；导入和备注只保存在当前浏览器，没有上传。真实验收仍需提供原始 Webots 日志与可复现配置。尚未实现 Webots 导出器。

- 文件顶层：`schema: "phonebot.run/v1"`、唯一 `id`、`title`、`scenario`（SIM-01…06）、`source: "webots"`、`profile`、`frames`、`events`。内置记录用 `source: "demo"`，永远不是验收证据。
- `config` 记录 `webotsVersion`、`revision`、`stepMs`、`seed`；缺信息时可以回放，但不进入验收判定。记录单位为秒、米、弧度。右手世界坐标，X 向前、Y 向左、正偏航逆时针。直行/转向自动判定只适用 `profile: "nominal"`；其他工况记录测量值。
- 每帧 `t,x,y,yaw,v,w` 必填；首帧 `t=0`，后续严格递增。可选 `enabled`（驱动许可）、`gap`（轮廓距障碍最短距离）、`contact`、`tip`。缺某项证据不会自动推断安全。
- 事件是 `{t,type,label}`。使用 `last_heartbeat`、`drive_disabled`、`reconnected`、`stationary_command`、`obstacle_trigger` 标记相应时刻。停稳由帧计算，不接受外部直接宣称停车。断联用帧确认撤销驱动，并且要求重连后至少 0.5 s 的未使能观测与无移动；事件时间只用于定位，其本身不能证明已停机。
- `turnRad` 可选；SIM-02 需给 +π/2 或 −π/2 指明左/右。SIM-05/06 首版由工程师审查坡向、翻倒、急停优先及协议拒绝证据，不由一个按钮冒充自动验收。
- 轨迹导入后可用列表、速度和事件定位回放。导出的 JSON 可用于迁移记录，备注留在浏览器本地。试验归档时单独保存原始日志。

最小格式（两帧只足以回放，不能证明停稳）：

```json
{
  "schema": "phonebot.run/v1",
  "id": "webots-001",
  "title": "直行 1 米",
  "scenario": "SIM-01",
  "source": "webots",
  "profile": "nominal",
  "config": {"webotsVersion":"R20XXx","revision":"example","stepMs":16,"seed":11},
  "frames": [
    {"t":0,"x":0,"y":0,"yaw":0,"v":0,"w":0},
    {"t":0.016,"x":0.001,"y":0,"yaw":0,"v":0.1,"w":0}
  ],
  "events": []
}
```
