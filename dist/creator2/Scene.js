"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.start = start;
exports.unload = unload;
const PreviewDefine_1 = require("../shared/PreviewDefine");
const LegacyDefine_1 = require("./LegacyDefine");
const Session_1 = require("./Session");
// 旧版场景脚本由主进程通过 IPC 显式启停
let dispose;
/**
 * 启动旧版编辑器场景预览
 * @param {LegacyTypes.Reply} event 场景消息响应
 */
function start(event) {
    if (dispose) {
        event.reply(null, true);
        return;
    }
    if (typeof cc === "undefined"
        || !PreviewDefine_1.PreviewDefine.LEGACY_VERSIONS.includes(cc.ENGINE_VERSION)
        || typeof cc.engine?.repaintInEditMode !== "function"
        || typeof Editor.IpcListener !== "function"
        || !window._Scene?.AnimUtils) {
        event.reply(new Error("场景预览接口不可用"), false);
        return;
    }
    try {
        const ipc = new Editor.IpcListener();
        dispose = Session_1.default.start(cc, {
            database: Editor.assetdb,
            skeleton: typeof sp === "undefined" ? undefined : sp.Skeleton,
            display: typeof dragonBones === "undefined" ? undefined : dragonBones.ArmatureDisplay,
            ipc: ipc,
            /**
             * 仅在原生时间轴录制或播放时让出控制权，普通节点选择不影响预览
             * @returns {boolean} 是否需要暂停自动预览
             */
            paused() {
                const timeline = window._Scene?.AnimUtils;
                return document.hidden
                    || !timeline
                    || !!timeline.STATE?.RECORD
                    || !!timeline.STATE?.PLAYING
                    || !!timeline.isPlaying?.();
            },
            /**
             * 管理页面显隐与退出通知
             * @param {() => void} callback 页面状态变化时重新评估预览
             * @returns {() => void} 移除当前会话的页面监听
             */
            listen(callback) {
                ipc.on(PreviewDefine_1.PreviewDefine.STOP, unload);
                document.addEventListener(PreviewDefine_1.PreviewDefine.VISIBILITY_CHANGE, callback);
                window.addEventListener(LegacyDefine_1.LegacyDefine.UNLOAD, unload);
                const remove = () => {
                    document.removeEventListener(PreviewDefine_1.PreviewDefine.VISIBILITY_CHANGE, callback);
                    window.removeEventListener(LegacyDefine_1.LegacyDefine.UNLOAD, unload);
                };
                return remove;
            },
        });
    }
    catch (error) {
        event.reply(error instanceof Error ? error : new Error(String(error)), false);
        return;
    }
    event.reply(null, true);
}
/**
 * 释放场景面板持有的全部预览资源
 */
function unload() {
    const close = dispose;
    dispose = undefined;
    close?.();
}
