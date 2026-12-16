"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LegacyDefine = void 0;
var LegacyDefine;
(function (LegacyDefine) {
    // 旧版节点精灵组件类型
    LegacyDefine.SPRITE = "cc.Sprite";
    // 材质时间参数
    LegacyDefine.TIME = "cc_time";
    // 节点加入编辑场景
    LegacyDefine.ATTACH = "node-attach-to-scene";
    // 节点离开编辑场景
    LegacyDefine.DETACH = "node-detach-from-scene";
    // 组件激活
    LegacyDefine.ENABLE = "component-enabled";
    // 组件停用
    LegacyDefine.DISABLE = "component-disabled";
    // 节点层级激活状态变更
    LegacyDefine.ACTIVE = "active-in-hierarchy-changed";
    // 图片类型
    LegacyDefine.TEXTURE = "texture";
    // 编辑器面板关闭
    LegacyDefine.UNLOAD = "unload";
    // 编辑器内部节点
    LegacyDefine.INTERNAL = /^Editor Scene (?:Background|Foreground)$/;
    // 动画片段资源
    LegacyDefine.CLIP = /\.anim$/i;
    // 可独立识别的文件扩展名
    LegacyDefine.FILE = /\.[a-z0-9]+$/i;
    // 独立图片子资源路径
    LegacyDefine.OWNER = /\.(?:png|plist)\//i;
    // 允许绘制阶段临时覆盖的节点属性
    LegacyDefine.VISUAL = new Set([
        "position", "x", "y", "z", "angle", "rotation", "rotationX", "rotationY",
        "scale", "scaleX", "scaleY", "scaleZ", "color", "opacity", "width", "height",
    ]);
    // 只监听编辑器实际发送的属性和时间轴变更
    LegacyDefine.CHANGES = [
        "scene:set-property",
        "scene:reset-property",
        "scene:node-component-added",
        "scene:node-component-removed",
        "scene:node-component-pasted",
        "scene:node-component-updated",
        "scene:animation-record-changed",
        "scene:animation-state-changed",
        "scene:animation-clip-changed",
        "scene:prefab-mode-changed",
        "scene:undo",
        "scene:redo",
    ];
    // 帧索引仅在资源库变化后失效
    LegacyDefine.ASSETS = [
        "asset-db:assets-created",
        "asset-db:assets-moved",
        "asset-db:assets-deleted",
        "asset-db:asset-changed",
    ];
})(LegacyDefine || (exports.LegacyDefine = LegacyDefine = {}));
