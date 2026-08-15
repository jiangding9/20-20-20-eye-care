# 20-20-20 护眼助手

一个简洁、离线运行的 Chrome Manifest V3 扩展：累计活动用眼 20 分钟后，提醒用户看向 6 米外 20 秒。

## Chrome Web Store

[从 Chrome Web Store 安装 20-20-20 护眼助手](https://chromewebstore.google.com/detail/20-20-20-%E6%8A%A4%E7%9C%BC%E5%8A%A9%E6%89%8B/hgjimfpjhlmjmcodnalmokpedpnacbnd)

## 功能

- 每累计活动用眼 20 分钟发出系统通知
- 约 1 分钟无操作后停止累计，回来后继续
- 20 秒眺望倒计时休息页
- 通知中支持立即休息或 5 分钟后再提醒
- 可暂停助手、重置本轮计时、调整用眼间隔
- 可选“强提醒”，到点自动打开休息页
- 不读取网页、不联网，设置和计时仅保存在本机

## 本地安装测试

1. 打开 `chrome://extensions/`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本项目的 `extension` 文件夹。
5. 将扩展固定到工具栏，点击图标即可查看计时。

测试提醒时，可在设置中临时把“用眼间隔”改成 1 分钟；测试完成后改回 20 分钟。

## 文件说明

- `extension/`：可加载的扩展源文件
- `20-20-20-eye-care-v1.0.0.zip`：Chrome Web Store 上传包
- `store-assets/`：商店促销图素材
- `assets/icon-master.svg`：图标矢量源稿
- `STORE-LISTING.md`：商店文案、权限说明和上架填写清单
- `PRIVACY-POLICY.md`：可发布到公开网址的隐私政策

## 验证记录

- Manifest V3 JSON 解析通过
- 全部 JavaScript 文件经 `node --check` 检查通过
- 临时 Chromium 配置成功加载后台 service worker
- 上传 ZIP 解压复核通过，`manifest.json` 位于根目录且资源完整

本扩展是一般性休息提醒工具，不构成医疗建议、诊断或治疗。

## 源码使用说明

本仓库公开源码用于透明度说明、安全审查和学习参考，但未授予开源许可。

除适用法律或 GitHub 服务条款明确允许的情形外，未经版权所有者书面许可，不得使用、复制、修改、分发、再许可或用于商业用途。

Copyright (c) 2026. All rights reserved.
