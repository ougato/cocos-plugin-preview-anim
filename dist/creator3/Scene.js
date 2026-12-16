"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.methods = void 0;
exports.load = load;
exports.unload = unload;
const Session_1 = require("./Session");
const PreviewDefine_1 = require("../shared/PreviewDefine");
// 当前编辑器场景的预览会话
let session;
/**
 * 释放旧会话并检查当前场景的可用能力
 */
function load() {
    unload();
    if (typeof cce === "undefined"
        || typeof cce?.Engine?.repaintInEditMode !== "function"
        || typeof cce.Node?.on !== "function"
        || typeof cce.Node.removeListener !== "function"
        || typeof cce.Scene?.on !== "function"
        || typeof cce.Scene.removeListener !== "function"
        || typeof document === "undefined"
        || !document) {
        console.warn("[preview-anim] 当前编辑器未提供场景重绘或事件接口");
        return;
    }
    const cc = require("cc");
    if (typeof cc?.director?.getScene !== "function"
        || typeof cc.director.on !== "function"
        || typeof cc.director.off !== "function"
        || typeof cc.isValid !== "function"
        || typeof document.addEventListener !== "function"
        || typeof document.removeEventListener !== "function"
        || !cc.Director?.EVENT_BEFORE_SCENE_LAUNCH
        || !cc.Director.EVENT_AFTER_SCENE_LAUNCH
        || !cc.Node?.EventType
        || !cc.Director?.EVENT_BEFORE_DRAW
        || !cc.Director.EVENT_AFTER_DRAW) {
        console.warn("[preview-anim] 缺少场景绘制通知，已停用预览");
        return;
    }
    if (typeof Editor === "undefined" || typeof Editor?.Message?.request !== "function") {
        console.warn("[preview-anim] 资源查询不可用，已跳过序列帧自动识别");
    }
    session = Session_1.default.start(cc, {
        cce: cce,
        Editor: typeof Editor === "undefined" ? undefined : Editor,
        document: document,
        performance: performance,
        setTimeout: (callback, delay) => Number(setTimeout(callback, delay)),
        clearTimeout: (timer) => clearTimeout(timer),
    });
}
/**
 * 停止场景采样并解除监听
 */
function unload() {
    const previous = session;
    session = undefined;
    previous?.dispose();
}
/**
 * 校验收到的资源标识和项目路径
 * @param {unknown} batch 资源标识与路径列表
 * @returns {batch is PreviewTypes.Batch} 是否为合法的资源变更列表
 */
function isBatch(batch) {
    if (!Array.isArray(batch)) {
        return false;
    }
    // 稀疏数组的空项也必须校验，避免解构不存在的资源记录
    for (const item of batch) {
        if (!Array.isArray(item)
            || item.length !== PreviewDefine_1.PreviewDefine.CHANGE_FIELDS
            || typeof item[0] !== "string"
            || !item[0]
            || typeof item[1] !== "string"
            || !item[1].startsWith(PreviewDefine_1.PreviewDefine.ROOT)) {
            return false;
        }
    }
    return true;
}
exports.methods = {
    /**
     * 处理主进程合并的资源变更
     * @param {unknown} batch 资源标识与路径列表
     * @returns {boolean} 当前会话是否接受本批变更
     */
    assetsChanged(batch) {
        if (!session || !isBatch(batch)) {
            return false;
        }
        session.assetsChanged(batch);
        return true;
    },
};
