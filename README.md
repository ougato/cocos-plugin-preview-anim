# preview-anim

## 功能简介

在 Creator 中编辑场景或预制体时，直接查看动画、粒子和材质效果，无需运行游戏或挂载脚本

## 版本支持

- 3.8.0
- 3.8.1
- 3.8.2
- 3.8.3
- 3.8.4
- 3.8.5
- 3.8.6
- 3.8.7
- 3.8.8

## 安装步骤

在已使用 Git 的 Creator 项目根目录执行

```sh
git submodule add -b master https://github.com/ougato/cocos-plugin-preview-anim.git extensions/preview-anim
```

打开项目，在扩展管理器中启用「动画预览」

已登记插件的项目，首次检出后执行

```sh
git submodule update --init -- extensions/preview-anim
```

## 版本管理

更新到最新稳定版

```sh
git submodule update --remote -- extensions/preview-anim
```

切换到指定版本，例如 `v1.1.2`

```sh
git -C extensions/preview-anim fetch --tags
git -C extensions/preview-anim switch --detach v1.1.2
```

重载插件并验证效果，在项目仓库提交子模块指针，团队成员执行上一节的初始化命令即可同步

## 使用方法

打开场景或预制体，启用组件并显示节点，符合条件的动画会自动循环播放

| 支持类型 | 怎么预览 |
| --- | --- |
| AnimationClip | 将动画拖到 Default Clip 即可预览 |
| Spine | 把骨骼资源拖到 Skeleton，选中要播放的动作 |
| DragonBones | 在 ArmatureDisplay 中选好骨架，再选择要播放的动作 |
| 序列帧 | 把任意一帧拖到 Sprite，动画就从这一帧开始播放，每秒 12 帧 |
| 二维粒子 | 给 ParticleSystem2D 设置粒子文件或贴图，粒子效果播完会自动重播 |
| Shader | 如果材质用 `cc_time` 控制动画，就能直接看到流光、闪烁等效果 |

序列帧支持同一文件夹里的 PNG 或同一图集里的图片。准备 3 至 120 张原始尺寸相同的图片，用同一动作名连续编号，如 `hero_run_01.png` 到 `hero_run_12.png`

想调整播放速度或顺序，可在 AnimationClip 的 SpriteFrame 轨道中设置，预览会按你的设置播放

## 验证步骤

打开带有默认动画的预制体，确认动画循环播放，隐藏父节点后暂停，重新显示后恢复

## 常见问题

- 动画没有播放时，检查父节点是否可见、组件是否启用、骨骼是否已选择动作
- AnimationClip 只预览视觉效果，不触发帧事件或业务脚本
