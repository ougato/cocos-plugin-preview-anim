[![Version](https://img.shields.io/github/v/tag/ougato/cocos-plugin-preview-anim?label=version&sort=semver)](https://github.com/ougato/cocos-plugin-preview-anim/tags)
[![License](https://img.shields.io/github/license/ougato/cocos-plugin-preview-anim)](LICENSE)
[![Cocos Creator](https://img.shields.io/badge/Cocos_Creator-2.4%20%7C%203.8-007ACC)](#版本支持)
[![Stars](https://img.shields.io/github/stars/ougato/cocos-plugin-preview-anim)](https://github.com/ougato/cocos-plugin-preview-anim/stargazers)
[![Forks](https://img.shields.io/github/forks/ougato/cocos-plugin-preview-anim)](https://github.com/ougato/cocos-plugin-preview-anim/forks)
[![Issues](https://img.shields.io/github/issues/ougato/cocos-plugin-preview-anim)](https://github.com/ougato/cocos-plugin-preview-anim/issues)

# 动画预览

## 功能简介

在 Cocos Creator 中编辑场景或预制体时，插件会在场景视图中自动预览动画、粒子和动态材质效果。无需运行游戏，即可检查动画节奏、特效位置和整体画面表现

## 功能预览

| AnimationClip | Spine |
| :---: | :---: |
| ![AnimationClip](https://raw.githubusercontent.com/ougato/cocos-plugin-preview-anim/refs/heads/assets/gifs/clip.gif) | ![Spine](https://raw.githubusercontent.com/ougato/cocos-plugin-preview-anim/refs/heads/assets/gifs/spine.gif) |

| DragonBones | Sprite Frame Animation | ParticleSystem2D |
| :---: | :---: | :---: |
| ![DragonBones](https://raw.githubusercontent.com/ougato/cocos-plugin-preview-anim/refs/heads/assets/gifs/dragon-bones.gif) | ![Sprite Frame Animation](https://raw.githubusercontent.com/ougato/cocos-plugin-preview-anim/refs/heads/assets/gifs/sprite-frame.gif) | ![ParticleSystem2D](https://raw.githubusercontent.com/ougato/cocos-plugin-preview-anim/refs/heads/assets/gifs/particle-system-2d.gif) |

## 支持范围

### 版本支持

- 2.4.13
- 2.4.14
- 2.4.15
- 3.8.0
- 3.8.1
- 3.8.2
- 3.8.3
- 3.8.4
- 3.8.5
- 3.8.6
- 3.8.7
- 3.8.8

### 支持类型

| 类型 | 可预览的效果 |
| --- | --- |
| AnimationClip | 移动、旋转、缩放、变色、透明度变化和序列帧 |
| Spine | 骨骼的默认动作 |
| DragonBones | 当前骨架选中的动作 |
| Sprite Frame Animation | 连续编号的 PNG 或图集子帧 |
| ParticleSystem / ParticleSystem2D | 火花、烟雾等粒子效果 |
| Shader | 随时间变化的流光、闪烁等材质效果 |

## 安装步骤

在 Git 项目根目录执行对应版本的命令

- Creator 2.4

    ```sh
    git submodule add -b master https://github.com/ougato/cocos-plugin-preview-anim.git packages/preview-anim
    ```

- Creator 3.8

    ```sh
    git submodule add -b master https://github.com/ougato/cocos-plugin-preview-anim.git extensions/preview-anim
    ```

> **安装完成后，重启 Cocos Creator 界面**

## 版本管理

### Creator 2.4

- 更新到最新稳定版

    ```sh
    git submodule update --remote -- packages/preview-anim
    ```

- 切换到指定版本，将 `TAG` 替换为版本标签

    ```sh
    git -C packages/preview-anim fetch --tags
    git -C packages/preview-anim switch --detach TAG
    ```

- 拉取项目后，同步团队锁定的版本

    ```sh
    git submodule update --init -- packages/preview-anim
    ```

### Creator 3.8

- 更新到最新稳定版

    ```sh
    git submodule update --remote -- extensions/preview-anim
    ```

- 切换到指定版本，将 `TAG` 替换为版本标签

    ```sh
    git -C extensions/preview-anim fetch --tags
    git -C extensions/preview-anim switch --detach TAG
    ```

- 拉取项目后，同步团队锁定的版本

    ```sh
    git submodule update --init -- extensions/preview-anim
    ```

## 使用方法

1. 打开场景或预制体，选中目标节点，确保节点及其父节点可见
2. 在属性检查器中启用对应组件，按下方步骤配置资源
3. 在场景视图中查看预览效果

### AnimationClip

1. 在动画控制的根节点上添加或选中 `Animation` 组件
2. 将动画剪辑拖到 `Default Clip`，场景视图会循环播放该剪辑
3. 要预览其他剪辑，替换 `Default Clip` 中的资源

### Spine

1. 将 Spine 骨骼资源拖到 `Skeleton` 组件的 `Skeleton Data`
2. 在 `Animation` 中选择默认动作，例如 `idle`，骨骼会循环播放该动作
3. Creator 3.8.0 至 3.8.4 使用实时模式 `REALTIME`

### DragonBones

1. 在 `ArmatureDisplay` 组件中，将骨架数据拖到 `Dragon Asset`，将配套图集拖到 `Dragon Atlas Asset`
2. 在 `Armature` 中选择骨架，再从 `Animation` 中选择动作，场景视图会循环播放该动作

### Sprite Frame Animation

1. 将 3 至 120 张原始尺寸相同的 PNG 放在同一文件夹，或使用同一图集中的子帧
2. 使用相同前缀和连续编号，例如 `hero_run_01.png` 到 `hero_run_12.png`。自定义动作名建议放在 `frames` 文件夹中
3. 将任意一帧拖到 `Sprite` 组件的 `Sprite Frame`，插件从该帧开始按每秒 12 帧循环播放

    - 例如拖入第 5 帧，播放顺序为 `05 → 06 → … → 12 → 01 → … → 04`，随后回到第 5 帧

    - 如需调整速度或顺序，在 AnimationClip 的 `Sprite Frame` 轨道中设置关键帧，再按上方 AnimationClip 步骤预览

### ParticleSystem / ParticleSystem2D

1. 在 Creator 2.4 添加 `ParticleSystem`，在 3.8 添加 `ParticleSystem2D`
2. 将粒子配置文件拖到 `File`，或在自定义模式下设置粒子贴图
3. 在场景视图中观察粒子发射效果。单次发射结束后，最后一个粒子消失时会自动重播

### Shader

1. 选择使用 `cc_time` 控制动画的材质，例如流光材质
2. 选中 `Sprite`，将材质拖到 2.4 的 `Materials` 首个槽位或 3.8 的 `Custom Material`

## 验证步骤

1. 打开带有默认动画的预制体，确认动画循环播放
2. 隐藏动画节点的父节点，确认动画暂停
3. 重新显示父节点，确认动画恢复播放

## 常见问题

- 动画没有播放时，检查父节点是否可见、组件是否启用、骨骼是否已选择动作
- AnimationClip 只预览视觉效果，不触发帧事件或业务脚本

## 授权说明

[MIT 许可证](LICENSE)
