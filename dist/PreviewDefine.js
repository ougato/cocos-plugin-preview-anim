"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PreviewDefine = void 0;
var PreviewDefine;
(function (PreviewDefine) {
    // 资源事件合并窗口，单位毫秒
    PreviewDefine.ASSET_DELAY_MS = 200;
    // 序列帧每秒采样数
    PreviewDefine.FRAME_RATE = 12;
    // 自动识别的最少帧数
    PreviewDefine.MIN_FRAMES = 3;
    // 自动识别的最多帧数
    PreviewDefine.MAX_FRAMES = 120;
    // 场景内同时查询和加载的任务上限
    PreviewDefine.MAX_TASKS = 4;
    // 已消费的任务槽达到此数量后尝试压缩
    PreviewDefine.COMPACT_AFTER = 256;
    // 长帧截断时间，单位毫秒
    PreviewDefine.MAX_DELTA_MS = 250;
    // 每秒毫秒数
    PreviewDefine.SECOND_MS = 1000;
    // 扩展消息标识
    PreviewDefine.NAME = "preview-anim";
    // 项目资源根路径
    PreviewDefine.ROOT = "db://assets/";
    // 场景脚本方法
    PreviewDefine.ASSET_METHOD = "assetsChanged";
    // 资源数据库通道
    PreviewDefine.DATABASE = "asset-db";
    // 场景进程消息通道
    PreviewDefine.SCENE_CHANNEL = "scene";
    // 场景脚本调用命令
    PreviewDefine.SCENE_REQUEST = "execute-scene-script";
    // 检查器属性编辑通知
    PreviewDefine.PROPERTY_CHANGE = "set-property";
    // 组件属性路径前缀
    PreviewDefine.COMPONENT_PATH = "__comps__";
    // 编辑节点变更通知
    PreviewDefine.NODE_CHANGE = "change";
    // 场景编辑模式通知
    PreviewDefine.MODE_CHANGE = "mode-change";
    // 打开场景通知
    PreviewDefine.SCENE_OPEN = "open";
    // 场景重载通知
    PreviewDefine.SCENE_RELOAD = "reload";
    // 时间轴切换通知
    PreviewDefine.CLIP_CHANGE = "scene:animation-clip-change";
    // 页面显隐通知
    PreviewDefine.VISIBILITY_CHANGE = "visibilitychange";
    // 资源导入器名称
    PreviewDefine.FRAME_IMPORTER = "sprite-frame";
    // 序列帧目录
    PreviewDefine.DIRECTORY = /\/(?:frames?|frameAnim(?:ation)?|sequence|spriteSequence)\//i;
    // 可独立识别的动作后缀
    PreviewDefine.ACTION = /(?:^|[_. -])(?:idle|run|walk|attack|jump|fly|swim|dance|cast|hurt|die|down|move|explode|frame|anim)$/i;
    // 禁止自动播放的静态图片类型
    PreviewDefine.STATIC_NAME = /(?:^|[_. -])(?:icon|item|avatar|head|btn|button|quality|level|lv|reward|rank|badge|goods|star|portrait)(?:[_. -]|$)/i;
    // 主进程监听的资源事件
    PreviewDefine.EVENTS = [
        "asset-db:asset-add",
        "asset-db:asset-change",
        "asset-db:asset-delete",
    ];
    // 支持的局部变换
    PreviewDefine.TRANSFORMS = new Set([
        "position",
        "rotation",
        "eulerAngles",
        "scale",
        "angle",
    ]);
    // 支持的分量
    PreviewDefine.CHANNELS = new Set([
        "x",
        "y",
        "z",
        "w",
        "r",
        "g",
        "b",
        "a",
        "width",
        "height",
    ]);
    let Mode;
    (function (Mode) {
        // 普通场景
        Mode["GENERAL"] = "general";
        // 预制体
        Mode["PREFAB"] = "prefab";
    })(Mode = PreviewDefine.Mode || (PreviewDefine.Mode = {}));
    let Query;
    (function (Query) {
        // 查询主资源路径
        Query["URL"] = "query-url";
        // 查询图集详情
        Query["INFO"] = "query-asset-info";
        // 查询同目录图片
        Query["FILES"] = "query-assets";
    })(Query = PreviewDefine.Query || (PreviewDefine.Query = {}));
})(PreviewDefine || (exports.PreviewDefine = PreviewDefine = {}));
