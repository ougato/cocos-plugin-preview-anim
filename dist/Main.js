"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.messages = void 0;
exports.load = load;
exports.unload = unload;
const PreviewDefine_1 = require("./shared/PreviewDefine");
// 当前主进程监听的清理入口
let dispose;
/**
 * 通知旧版场景面板启动预览，首次打开时面板可能尚未创建
 * @param {boolean} required 面板已就绪时报告通信异常
 */
function startScene(required) {
    Editor.Scene?.callSceneScript(PreviewDefine_1.PreviewDefine.NAME, PreviewDefine_1.PreviewDefine.START, (error) => {
        if (error && required) {
            console.warn("[preview-anim]", error);
        }
    });
}
exports.messages = {
    /**
     * 在旧版场景面板初始化后补发启动消息
     */
    [PreviewDefine_1.PreviewDefine.SCENE_READY]() {
        if (dispose && PreviewDefine_1.PreviewDefine.LEGACY_VERSIONS.includes(Editor.versions?.CocosCreator ?? "")) {
            startScene(true);
        }
    },
};
/**
 * 启用资源广播，重复加载时沿用原监听
 */
function load() {
    if (dispose) {
        return;
    }
    if (typeof Editor !== "undefined" && Editor?.versions?.CocosCreator?.startsWith("2.")) {
        if (!PreviewDefine_1.PreviewDefine.LEGACY_VERSIONS.includes(Editor.versions.CocosCreator)) {
            return;
        }
        if (typeof Editor.Scene?.callSceneScript !== "function") {
            console.warn("[preview-anim] 场景面板通信接口不可用");
            return;
        }
        // 重载中的面板已注销场景脚本，停用通知由仍存活的会话接收
        dispose = () => Editor.Ipc?.sendToAll(PreviewDefine_1.PreviewDefine.STOP);
        try {
            startScene(false);
        }
        catch (error) {
            dispose = undefined;
            throw error;
        }
        return;
    }
    if (typeof Editor === "undefined"
        || typeof Editor?.Message?.addBroadcastListener !== "function"
        || typeof Editor.Message.removeBroadcastListener !== "function"
        || typeof Editor.Message.request !== "function") {
        console.warn("[preview-anim] 资源广播不可用，已跳过序列帧变更监听");
        return;
    }
    const messages = Editor.Message;
    const changes = new Map();
    const registered = [];
    let timer;
    let isActive = true;
    /**
     * 合并同一资源的多次通知并发送到场景进程
     * @returns {Promise<void>} 发送结束或记录调用错误后完成
     */
    async function flush() {
        timer = undefined;
        if (!isActive || !changes.size) {
            return;
        }
        const batch = Array.from(changes);
        changes.clear();
        try {
            await messages.request(PreviewDefine_1.PreviewDefine.SCENE_CHANNEL, PreviewDefine_1.PreviewDefine.SCENE_REQUEST, {
                name: PreviewDefine_1.PreviewDefine.NAME,
                method: PreviewDefine_1.PreviewDefine.ASSET_METHOD,
                args: [batch],
            });
        }
        catch (error) {
            if (isActive) {
                console.warn("[preview-anim]", error);
            }
        }
    }
    /**
     * 筛选项目内的序列帧和目录变更
     * @param {unknown} uuid 主资源或帧标识
     * @param {unknown} info 资源元数据
     */
    function changed(uuid, info) {
        if (!isActive
            || typeof uuid !== "string"
            || !uuid
            || !info
            || typeof info !== "object"
            || !("url" in info)
            || typeof info.url !== "string"
            || !info.url.startsWith(PreviewDefine_1.PreviewDefine.ROOT)) {
            return;
        }
        if ("isDirectory" in info && info.isDirectory === true) {
            changes.set(uuid, info.url.replace(/\/?$/, "/"));
        }
        else if (PreviewDefine_1.PreviewDefine.FRAME_SOURCE.test(info.url)) {
            changes.set(uuid, info.url);
        }
        else {
            return;
        }
        timer ?? (timer = setTimeout(flush, PreviewDefine_1.PreviewDefine.ASSET_DELAY_MS));
    }
    dispose = () => {
        isActive = false;
        clearTimeout(timer);
        changes.clear();
        for (const event of registered) {
            messages.removeBroadcastListener(event, changed);
        }
    };
    try {
        for (const event of PreviewDefine_1.PreviewDefine.EVENTS) {
            messages.addBroadcastListener(event, changed);
            registered.push(event);
        }
    }
    catch (error) {
        unload();
        throw error;
    }
}
/**
 * 停止监听并取消未送出的批次
 */
function unload() {
    const stop = dispose;
    dispose = undefined;
    stop?.();
}
