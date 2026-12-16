"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Frames_1 = require("../shared/Frames");
const PreviewDefine_1 = require("../shared/PreviewDefine");
const LegacyDefine_1 = require("./LegacyDefine");
const Players_1 = require("./Players");
const Sequence_1 = require("./Sequence");
class Session {
    /**
     * 每个场景面板只持有一组监听与重绘请求
     * @param {LegacyTypes.Engine} cc 当前旧版引擎
     * @param {LegacyTypes.Host} host 编辑器适配接口
     * @returns {() => void} 关闭场景会话的幂等函数
     */
    static start(cc, host) {
        const { engine, director, Director } = cc;
        const nodes = new Set();
        const candidates = new Set();
        const players = new Map();
        const samples = [];
        const subscriptions = new Map();
        const controlled = new Set();
        const device = cc.renderer?.device;
        const clock = new Float32Array(4);
        let original;
        let borrowed = false;
        let dynamic = false;
        let clockFailed = false;
        let rebuildClips = false;
        let pendingClips = false;
        let pendingFrames = false;
        let continuous = false;
        let closed = false;
        let queued = false;
        let requested = false;
        let previous = 0;
        let deadline = 0;
        let delta = 0;
        let wake;
        let rescan;
        let scene = null;
        let frames;
        let unlisten;
        /**
         * 记录单个组件异常，保留其余预览
         * @param {unknown} error 错误详情
         */
        function report(error) {
            console.warn("[preview-anim]", error);
        }
        /**
         * 判断当前编辑器状态是否允许预览
         * @returns {boolean} 是否仍在当前可见编辑场景
         */
        function allowed() {
            return !closed
                && !!scene
                && scene === director.getScene()
                && !engine.isPlaying
                && !host.paused();
        }
        /**
         * 在绘制结束或面板关闭时归还全局时间和所有属性
         */
        function restore() {
            if (borrowed && device) {
                borrowed = false;
                if (original) {
                    original.dirty = true;
                    device._uniforms[LegacyDefine_1.LegacyDefine.TIME] = original;
                }
                else {
                    delete device._uniforms[LegacyDefine_1.LegacyDefine.TIME];
                }
                original = undefined;
            }
            while (samples.length) {
                try {
                    samples.pop()?.restore?.();
                }
                catch (error) {
                    report(error);
                }
            }
        }
        /**
         * 只释放当前预览资源，不删除场景索引
         */
        function release() {
            restore();
            clearTimeout(wake);
            wake = undefined;
            previous = 0;
            deadline = 0;
            dynamic = false;
            continuous = false;
            for (const component of players.keys()) {
                removePlayer(component);
            }
            controlled.clear();
            cancelSequences();
        }
        /**
         * 只清除失效组件的播放器
         * @param {LegacyTypes.Component} component 当前组件
         */
        function removePlayer(component) {
            const player = players.get(component);
            players.delete(component);
            try {
                if (player && cc.isValid(component, true)) {
                    player.dispose?.();
                }
            }
            catch (error) {
                report(error);
            }
        }
        /**
         * 仅撤销序列订阅，保留其他播放器进度
         */
        function cancelSequences() {
            for (const [sprite, stop] of subscriptions) {
                removePlayer(sprite);
                stop();
            }
            subscriptions.clear();
        }
        /**
         * 判断当前是否有需要持续绘制的内容
         * @returns {boolean} 是否存在播放器或时间材质
         */
        function hasContent() {
            return players.size > 0 || dynamic;
        }
        /**
         * 合并同一轮触发的重绘
         */
        function repaint() {
            requested = false;
            if (allowed() && hasContent()) {
                engine.repaintInEditMode();
            }
        }
        /**
         * 仅在有动态内容时申请下一次绘制
         */
        function request() {
            if (!requested
                && !closed
                && hasContent()) {
                requested = true;
                queueMicrotask(repaint);
            }
        }
        /**
         * 异常播放器停止参与后续绘制
         * @param {LegacyTypes.Player} player 当前播放器
         * @param {LegacyTypes.Component} component 所属组件
         */
        function draw(player, component) {
            if (!cc.isValid(component, true)
                || !component.enabled
                || !component.node.activeInHierarchy) {
                schedule();
                return;
            }
            try {
                if (player.restore) {
                    samples.push(player);
                }
                player.draw?.(delta);
            }
            catch (error) {
                report(error);
                players.delete(component);
                if (player.restore) {
                    samples.pop();
                }
                try {
                    player.restore?.();
                    player.dispose?.();
                }
                catch (failure) {
                    report(failure);
                }
            }
        }
        /**
         * 不驱动游戏逻辑，只在提交绘制前临时应用采样
         */
        function before() {
            restore();
            if (!hasContent() || !allowed()) {
                previous = 0;
                return;
            }
            const now = performance.now();
            const elapsed = previous ? Math.min(now - previous, PreviewDefine_1.PreviewDefine.MAX_DELTA_MS) : 0;
            delta = elapsed / PreviewDefine_1.PreviewDefine.SECOND_MS;
            previous = now;
            if (dynamic && device) {
                original = device._uniforms[LegacyDefine_1.LegacyDefine.TIME];
                borrowed = true;
                clock[0] += delta;
                clock[1] = delta;
                clock[2]++;
                try {
                    delete device._uniforms[LegacyDefine_1.LegacyDefine.TIME];
                    device.setUniformDirectly(LegacyDefine_1.LegacyDefine.TIME, clock);
                }
                catch (error) {
                    restore();
                    clockFailed = true;
                    dynamic = false;
                    report(error);
                }
            }
            players.forEach(draw);
        }
        /**
         * 纯序列帧使用绝对截止时间，避免重绘间隔累积误差
         */
        function after() {
            restore();
            if (!hasContent() || !allowed()) {
                return;
            }
            if (continuous || dynamic) {
                request();
                return;
            }
            if (wake !== undefined) {
                return;
            }
            const now = performance.now();
            if (!deadline || now - deadline > PreviewDefine_1.PreviewDefine.MAX_DELTA_MS) {
                deadline = now;
            }
            while (deadline <= now) {
                deadline += PreviewDefine_1.PreviewDefine.SECOND_MS / PreviewDefine_1.PreviewDefine.FRAME_RATE;
            }
            wake = setTimeout(() => {
                wake = undefined;
                request();
            }, Math.ceil(deadline - now));
        }
        /**
         * 采集单个目标，片段绑定优先于文件名自动识别
         * @param {LegacyTypes.Component} component 活动组件
         */
        function add(component) {
            try {
                let player = players.get(component);
                if (cc.Sprite && component instanceof cc.Sprite) {
                    player = undefined;
                }
                else if (!player?.matches?.()
                    || (rebuildClips
                        && cc.Animation
                        && component instanceof cc.Animation)) {
                    removePlayer(component);
                    player = Players_1.default.create(cc, host, component) ?? undefined;
                }
                if (player) {
                    players.set(component, player);
                    continuous = true;
                    for (const sprite of player.sprites ?? []) {
                        controlled.add(sprite);
                    }
                }
                if (!dynamic
                    && !clockFailed
                    && device?._uniforms
                    && typeof device.setUniformDirectly === "function"
                    && Players_1.default.usesTime(component)) {
                    dynamic = true;
                }
            }
            catch (error) {
                report(error);
            }
        }
        /**
         * 合并结构变化，稳定绘制不扫描层级
         */
        function refresh() {
            queued = false;
            restore();
            if (!allowed()) {
                release();
                return;
            }
            controlled.clear();
            continuous = false;
            dynamic = false;
            for (const component of candidates) {
                if (!cc.isValid(component, true)
                    || !nodes.has(component.node)
                    || !component.node._components.includes(component)) {
                    candidates.delete(component);
                    removePlayer(component);
                }
                else if (component.enabled && component.node.activeInHierarchy) {
                    add(component);
                }
                else {
                    removePlayer(component);
                }
            }
            rebuildClips = false;
            for (const [sprite, stop] of subscriptions) {
                if (!candidates.has(sprite)
                    || !sprite.enabled
                    || !sprite.node.activeInHierarchy
                    || controlled.has(sprite)
                    || !Sequence_1.default.isCurrent(stop, sprite)) {
                    subscriptions.delete(sprite);
                    removePlayer(sprite);
                    stop();
                }
            }
            if (cc.Sprite
                && cc.SpriteFrame
                && host.database?.remote
                && cc.assetManager?.assets) {
                for (const component of candidates) {
                    if (!(component instanceof cc.Sprite)
                        || !cc.isValid(component, true)
                        || !component.enabled
                        || !component.node.activeInHierarchy
                        || subscriptions.has(component)
                        || controlled.has(component)
                        || !component.spriteFrame?._uuid
                        || !Frames_1.default.parseName(component.spriteFrame.name)) {
                        continue;
                    }
                    try {
                        frames ?? (frames = Sequence_1.default.create(cc, host.database));
                        const stop = Sequence_1.default.watch(frames, cc, component, (player) => {
                            players.set(component, player);
                            request();
                        });
                        subscriptions.set(component, stop);
                    }
                    catch (error) {
                        report(error);
                    }
                }
            }
            if (!hasContent()) {
                clearTimeout(wake);
                wake = undefined;
                deadline = 0;
                previous = 0;
            }
            request();
        }
        /**
         * 合并本轮编辑器通知
         */
        function schedule() {
            if (!closed && !queued) {
                queued = true;
                queueMicrotask(refresh);
            }
        }
        /**
         * 只登记可参与预览的组件
         * @param {LegacyTypes.Node} node 新进入场景的节点
         */
        function visit(node) {
            if (nodes.has(node) || LegacyDefine_1.LegacyDefine.INTERNAL.test(node.name)) {
                return;
            }
            rebuildClips = true;
            nodes.add(node);
            node.on(LegacyDefine_1.LegacyDefine.ACTIVE, schedule);
            for (const component of node._components) {
                if (isCandidate(component)) {
                    candidates.add(component);
                }
            }
            for (const child of node.children) {
                visit(child);
            }
        }
        /**
         * 新增子树独立建索引
         * @param {LegacyTypes.Node} node 子树根节点
         */
        function attach(node) {
            if (scene && !nodes.has(node)) {
                visit(node);
                schedule();
            }
        }
        /**
         * 移除离开场景的节点
         * @param {LegacyTypes.Node} node 已离开的节点
         */
        function detach(node) {
            if (!nodes.delete(node)) {
                return;
            }
            node.off(LegacyDefine_1.LegacyDefine.ACTIVE, schedule);
            rebuildClips = true;
            for (const child of node.children) {
                detach(child);
            }
            schedule();
        }
        /**
         * 按本次载入的模块识别可预览组件
         * @param {unknown} value 编辑器返回的实例
         * @returns {value is LegacyTypes.Component} 是否为动画或渲染组件
         */
        function isCandidate(value) {
            if (cc.Animation && value instanceof cc.Animation) {
                return true;
            }
            return !!cc.RenderComponent && value instanceof cc.RenderComponent;
        }
        /**
         * 组件启停通知只给出实例标识
         * @param {unknown} id 编辑器实例标识
         */
        function changed(id) {
            if (typeof id !== "string") {
                return;
            }
            const component = engine.getInstanceById(id);
            if (isCandidate(component) && nodes.has(component.node)) {
                candidates.add(component);
                rebuildClips = true;
                schedule();
            }
            else if (!component) {
                schedule();
            }
        }
        /**
         * 通过 IPC 传来的节点或组件标识补齐新组件，忽略位置拖动
         * @param {unknown} _event 编辑器 IPC 事件
         * @param {unknown} data 通知数据或节点标识
         */
        function edited(_event, data) {
            if (closed || samples.length) {
                return;
            }
            let id = data;
            if (data && typeof data === "object") {
                const path = "path" in data ? data.path : undefined;
                if (typeof path === "string" && PreviewDefine_1.PreviewDefine.TRANSFORM_PATH.test(path)) {
                    return;
                }
                if (path === "name" || path === "parent") {
                    rebuildClips = true;
                }
                id = "id" in data ? data.id : undefined;
            }
            if (typeof id === "string") {
                const target = engine.getInstanceById(id);
                if (isCandidate(target) && nodes.has(target.node)) {
                    candidates.add(target);
                }
                else if (target instanceof cc.Node && nodes.has(target)) {
                    for (const component of target._components) {
                        if (isCandidate(component)) {
                            candidates.add(component);
                        }
                    }
                }
            }
            schedule();
        }
        /**
         * 按资源路径合并失效范围，目录和未知通知保守重建
         * @param {unknown} _event 编辑器 IPC 事件
         * @param {unknown} data 单条资源信息或变更列表
         */
        function invalidate(_event, data) {
            const items = Array.isArray(data) ? data : [data];
            for (const item of items) {
                const info = item && typeof item === "object" ? item : undefined;
                const url = info && "url" in info ? info.url : item;
                if (typeof url !== "string"
                    || !LegacyDefine_1.LegacyDefine.FILE.test(url)
                    || (info && "oldUrl" in info)) {
                    pendingClips = true;
                    pendingFrames = true;
                    break;
                }
                pendingClips || (pendingClips = LegacyDefine_1.LegacyDefine.CLIP.test(url));
                pendingFrames || (pendingFrames = PreviewDefine_1.PreviewDefine.FRAME_SOURCE.test(url));
            }
            rescan ?? (rescan = setTimeout(() => {
                rescan = undefined;
                if (pendingFrames) {
                    cancelSequences();
                    frames?.close();
                    frames = undefined;
                }
                rebuildClips || (rebuildClips = pendingClips);
                pendingFrames = false;
                pendingClips = false;
                schedule();
            }, PreviewDefine_1.PreviewDefine.ASSET_DELAY_MS));
        }
        /**
         * 归还场景节点、组件和帧引用
         */
        function reset() {
            pendingClips = false;
            pendingFrames = false;
            clearTimeout(rescan);
            rescan = undefined;
            release();
            frames?.close();
            frames = undefined;
            for (const node of nodes) {
                node.off(LegacyDefine_1.LegacyDefine.ACTIVE, schedule);
            }
            nodes.clear();
            candidates.clear();
            scene = null;
        }
        /**
         * 初次加载或切场后绑定新场景
         */
        function ready() {
            reset();
            scene = director.getScene();
            if (scene) {
                visit(scene);
                schedule();
            }
        }
        /**
         * 解除进程监听，允许重复卸载与初始化失败回滚
         */
        function dispose() {
            if (closed) {
                return;
            }
            closed = true;
            director.off(Director.EVENT_BEFORE_DRAW, before);
            director.off(Director.EVENT_AFTER_DRAW, after);
            director.off(Director.EVENT_BEFORE_SCENE_LAUNCH, reset);
            director.off(Director.EVENT_AFTER_SCENE_LAUNCH, ready);
            engine.off(LegacyDefine_1.LegacyDefine.ATTACH, attach);
            engine.off(LegacyDefine_1.LegacyDefine.DETACH, detach);
            engine.off(LegacyDefine_1.LegacyDefine.ENABLE, changed);
            engine.off(LegacyDefine_1.LegacyDefine.DISABLE, changed);
            host.ipc.clear();
            unlisten?.();
            reset();
        }
        try {
            director.on(Director.EVENT_BEFORE_DRAW, before);
            director.on(Director.EVENT_AFTER_DRAW, after);
            director.on(Director.EVENT_BEFORE_SCENE_LAUNCH, reset);
            director.on(Director.EVENT_AFTER_SCENE_LAUNCH, ready);
            engine.on(LegacyDefine_1.LegacyDefine.ATTACH, attach);
            engine.on(LegacyDefine_1.LegacyDefine.DETACH, detach);
            engine.on(LegacyDefine_1.LegacyDefine.ENABLE, changed);
            engine.on(LegacyDefine_1.LegacyDefine.DISABLE, changed);
            for (const event of LegacyDefine_1.LegacyDefine.CHANGES) {
                host.ipc.on(event, edited);
            }
            for (const event of LegacyDefine_1.LegacyDefine.ASSETS) {
                host.ipc.on(event, invalidate);
            }
            unlisten = host.listen(schedule);
            ready();
            return dispose;
        }
        catch (error) {
            dispose();
            throw error;
        }
    }
}
exports.default = Session;
