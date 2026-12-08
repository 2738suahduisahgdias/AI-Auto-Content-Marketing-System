# 2026-11-16：普通参考图接入 Kimi 视觉分析

## 范围

- 原创与对标共用的 `StyleLibrary`、普通参考图片、风格导入 Agent 和后续风格提示。
- 不重复创建视觉 Agent，不重复上传原图，不修改旧项目或风格 ZIP。

## 实际变更

1. 新增 `POST /api/tasks/:id/style-reference-analysis`，普通 PNG/JPG/JPEG/WebP 单张图片可调用与 ZIP 相同的 `style_import_agent`。
2. Kimi CLI 逐张读取真实图片并结合当前文字要求，返回视觉、写作、禁忌、配色、字体和运动建议；结果在弹窗中可编辑。
3. 保存后记录 `visualAnalyzedFileId`，视觉证据进入 `customStyles` 与 `effectPrompt`，供分镜编导和 Remotion 代码 Agent 使用。
4. 非图片、其他项目文件和超过 20MB 的图片不能分析；失败不覆盖当前文字或项目。
5. ZIP 导入共用同一分析函数，原流程不变。

## 真实验证

- 原创隔离项目 `20261116-001` 上传真实参考图 #5，Kimi 在约 19 秒内返回结果。
- 返回内容准确识别深蓝背景、白色线框、青色路径和“上方问题到下方答案”的纵向构图，并给出排版与运动建议；静帧没有冒充原作者运动事实。
- 保存后 `visualAnalyzedFileId=5`，`customStyles` 和 `effectPrompt` 均包含实际分析结果；证据 `evidence/style-reference.png` 和 `evidence/style-reference-analysis.json`。
- 后端风格测试 6 项通过，覆盖普通图片复用 Agent、非图片拒绝、ZIP 兼容和写作规则。
- 全量后端 446 项通过、1 项跳过；全量前端 45 个文件、138 项通过，生产构建通过。
- 8765 已更新；未重新打包 DMG。

## 未验证与边界

- 已验证分析结果进入后续提示，但尚未使用这张图片对应的风格再生成新分镜或新单镜，不能提前宣称最终画面效果。
- 对标共用接口和界面已接入，但未单独执行对标的普通图片分析。
- 全量 `app.py` 仍有既有 Ruff 风格问题，未做无关批量修复；本次功能测试和格式检查通过。
- 未重新打包安装版，未验证其他硬件或公开发布。
