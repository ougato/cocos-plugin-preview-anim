"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Frames_1 = require("../shared/Frames");
const Players_1 = require("./Players");
const PreviewDefine_1 = require("../shared/PreviewDefine");
class Session {
    /**
     * 一个编辑器场景持有一个索引，结构变化时只增删对应子树
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.Host} host 场景进程环境
     * @returns {PreviewTypes.Session} 可重复释放的预览会话
     */
    static start(cc, host) {
        const { director, Director, Node } = cc;
        const { Engine, Animation, SceneFacadeManager } = host.cce;
        const events = Node.EventType;
        const hasTimelineEvents = typeof Animation?.removeListener === "function" && typeof Animation.on === "function";
        const nodes = new Map();
        const populated = new Set();
        const candidates = new Set();
        const animations = new Set();
        const players = new Map();
        const samples = new Array();
        const pending = new Set();
        const subscriptions = new Map();
        const controlled = new Map();
        let sequences;
        let wake = null;
        let deadline = 0;
        let realtime = 0;
        let scene = null;
        let repaintQueued = false;
        let delta = 0;
        let previous = 0;
        let closed = false;
        let queued = false;
        let rebuildClips = false;
        /**
         * 隔离单个组件故障并保留编辑器诊断
         * @param {unknown} error 引擎抛出的错误
         */
        function report(error) {
            console.warn("[preview-anim]", error);
        }
        /**
         * 撤销运行态并释放独立采样资源
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function release(component) {
            subscriptions.get(component)?.();
            subscriptions.delete(component);
            const player = players.get(component);
            if (!player) {
                return;
            }
            players.delete(component);
            if (!player.sequence || player.material) {
                realtime--;
            }
            for (const sprite of player.sprites || []) {
                const remaining = (controlled.get(sprite) ?? 1) - 1;
                if (remaining) {
                    controlled.set(sprite, remaining);
                }
                else {
                    controlled.delete(sprite);
                    if (candidates.has(sprite)) {
                        pending.add(sprite);
                    }
                }
            }
            if (!players.size) {
                deadline = 0;
            }
            if (!players.size && wake !== null) {
                host.clearTimeout(wake);
                wake = null;
            }
            disposePlayer(player, component);
        }
        /**
         * 释放播放器持有的引擎对象，允许无效组件归还独立采样资源
         * @param {PreviewTypes.Player} player 当前播放器
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function disposePlayer(player, component) {
            try {
                if (player.restore || cc.isValid(component, true)) {
                    player.dispose?.();
                }
            }
            catch (error) {
                report(error);
            }
        }
        /**
         * 按采样的逆序还原重叠轨道
         */
        function restore() {
            while (samples.length) {
                const player = samples.pop();
                try {
                    player?.restore?.();
                }
                catch (error) {
                    report(error);
                }
            }
        }
        /**
         * 让出原生时间轴和非编辑场景
         * @returns {boolean} 当前是否允许播放
         */
        function canPlay() {
            if (!scene
                || host.document.hidden
                || Animation?.curEditRootNodeUuid) {
                return false;
            }
            const mode = SceneFacadeManager?.queryMode?.();
            return !mode
                || mode === PreviewDefine_1.PreviewDefine.Mode.GENERAL
                || mode === PreviewDefine_1.PreviewDefine.Mode.PREFAB;
        }
        /**
         * 在绘制前读取一次帧时间
         */
        function beforeDraw() {
            if (!players.size
                || director.getScene() !== scene
                || !canPlay()) {
                return;
            }
            if (samples.length) {
                restore();
            }
            const now = host.performance.now();
            const elapsed = previous ? Math.min(now - previous, PreviewDefine_1.PreviewDefine.MAX_DELTA_MS) : 0;
            delta = elapsed / PreviewDefine_1.PreviewDefine.SECOND_MS;
            previous = now;
            players.forEach(draw);
        }
        /**
         * 只推进已索引且可见的目标
         * @param {PreviewTypes.Player} player 组件播放器
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function draw(player, component) {
            if (!cc.isValid(component, true)
                || !component.enabled
                || !component.node.activeInHierarchy) {
                release(component);
                return;
            }
            try {
                if (player.restore) {
                    samples.push(player);
                }
                player.draw?.(delta);
            }
            catch (error) {
                restore();
                release(component);
                report(error);
            }
        }
        /**
         * 跟随编辑器帧时钟，避免跳帧导致粒子和 cc_time 慢放
         * 完成同步还原后预约下一次绘制
         */
        function afterDraw() {
            restore();
            if (players.size && !realtime) {
                if (wake !== null || !canPlay()) {
                    return;
                }
                const now = host.performance.now();
                if (!deadline || now - deadline > PreviewDefine_1.PreviewDefine.MAX_DELTA_MS) {
                    deadline = now;
                }
                while (deadline <= now) {
                    deadline += PreviewDefine_1.PreviewDefine.SECOND_MS / PreviewDefine_1.PreviewDefine.FRAME_RATE;
                }
                wake = host.setTimeout(() => {
                    wake = null;
                    requestDraw();
                }, Math.ceil(deadline - now));
            }
            else {
                requestDraw();
            }
        }
        /**
         * 合并本轮唤醒，等待编辑器完成当前帧
         */
        function requestDraw() {
            if (closed
                || repaintQueued
                || !players.size) {
                return;
            }
            repaintQueued = true;
            queueMicrotask(repaint);
        }
        /**
         * 重查有效期，避免卸载或切场后继续重绘
         */
        function repaint() {
            repaintQueued = false;
            if (closed
                || !players.size
                || scene !== director.getScene()
                || !canPlay()) {
                previous = 0;
                return;
            }
            Engine.repaintInEditMode();
        }
        /**
         * 用当前检查器配置重建单个播放器
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function refresh(component) {
            const isActive = cc.isValid(component, true)
                && component.enabled
                && component.node.activeInHierarchy;
            const sub = subscriptions.get(component);
            if (isActive
                && sub
                && !sub.stopped
                && !controlled.has(component)
                && cc.Sprite
                && component instanceof cc.Sprite
                && sub.origin === component.spriteFrame
                && sub.material === component.customMaterial) {
                return;
            }
            release(component);
            if (!isActive) {
                return;
            }
            try {
                const player = Players_1.default.createPlayer(cc, component);
                if (player) {
                    realtime++;
                    players.set(component, player);
                    for (const sprite of player.sprites || []) {
                        controlled.set(sprite, (controlled.get(sprite) || 0) + 1);
                        if (subscriptions.has(sprite)) {
                            pending.add(sprite);
                        }
                    }
                }
                if (cc.Sprite
                    && typeof host.Editor?.Message?.request === "function"
                    && cc.SpriteFrame
                    && cc.UITransform
                    && typeof cc.assetManager?.loadAny === "function"
                    && component instanceof cc.Sprite
                    && !controlled.has(component)
                    && component.spriteFrame?.uuid
                    && Frames_1.default.parseName(component.spriteFrame.name)) {
                    sequences ?? (sequences = new Frames_1.default(cc, host));
                    const cancel = sequences.watch(component, (frames) => {
                        if (closed
                            || subscriptions.get(component) !== cancel
                            || controlled.has(component)) {
                            return;
                        }
                        const sequence = Frames_1.default.framePlayer(cc, component, frames);
                        sequence.material = !!player;
                        players.set(component, sequence);
                        requestDraw();
                    });
                    cancel.material = component.customMaterial;
                    subscriptions.set(component, cancel);
                }
            }
            catch (error) {
                report(error);
            }
        }
        /**
         * 合并场景结构与属性变更
         */
        function flush() {
            queued = false;
            if (closed) {
                return;
            }
            if (!canPlay()) {
                subscriptions.forEach((_, component) => release(component));
                players.forEach((_, component) => release(component));
            }
            else {
                if (rebuildClips && cc.Animation) {
                    for (const component of animations) {
                        pending.add(component);
                    }
                }
                if (animations.size) {
                    for (const component of pending) {
                        if (animations.has(component)) {
                            refresh(component);
                        }
                    }
                }
                for (const component of pending) {
                    if (!animations.size || !animations.has(component)) {
                        refresh(component);
                    }
                }
            }
            pending.clear();
            rebuildClips = false;
            if (!players.size) {
                previous = 0;
            }
            else {
                requestDraw();
            }
        }
        /**
         * 同一轮节点事件只安排一次索引更新
         */
        function schedule() {
            if (queued || closed) {
                return;
            }
            queued = true;
            queueMicrotask(flush);
        }
        /**
         * 登记候选组件，处理先加组件后选择资源的情况
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function add(component) {
            if (component.constructor === cc.UITransform || component.constructor === cc.UIOpacity) {
                rebuildClips = true;
                schedule();
            }
            const isAnimation = cc.Animation && component instanceof cc.Animation;
            const isRenderer = cc.Renderer && component instanceof cc.Renderer;
            if (!isAnimation && !isRenderer) {
                return;
            }
            if ((cc.Sprite
                && component instanceof cc.Sprite)
                || component.constructor === cc.Label) {
                rebuildClips = true;
            }
            if (isAnimation) {
                animations.add(component);
            }
            candidates.add(component);
            pending.add(component);
            schedule();
        }
        /**
         * 在组件脱离节点时解除引用
         * @param {PreviewTypes.Component} component 引擎组件
         */
        function remove(component) {
            animations.delete(component);
            candidates.delete(component);
            pending.delete(component);
            release(component);
            rebuildClips = true;
            schedule();
        }
        /**
         * 检查器修改时仅刷新相关节点
         * @param {PreviewTypes.SceneNode} node 变更节点
         * @param {PreviewTypes.Change} data 编辑器属性变更信息
         */
        function changed(node, data) {
            if (samples.length || closed) {
                return;
            }
            if (data
                && data.type !== PreviewDefine_1.PreviewDefine.PROPERTY_CHANGE
                && !data.propPath?.startsWith(PreviewDefine_1.PreviewDefine.COMPONENT_PATH)) {
                return;
            }
            // 变换由绘制时直接采样，移动和旋转节点不需要重建动画
            if (data?.propPath
                && PreviewDefine_1.PreviewDefine.TRANSFORM_PATH.test(data.propPath)) {
                return;
            }
            const target = node && nodes.get(node.uuid);
            if (target) {
                if (data?.propPath === PreviewDefine_1.PreviewDefine.NODE_NAME) {
                    rebuildClips = true;
                }
                for (const component of target.components) {
                    if (candidates.has(component)) {
                        pending.add(component);
                    }
                }
            }
            else {
                for (const component of candidates) {
                    pending.add(component);
                }
            }
            schedule();
        }
        /**
         * 父节点显隐时同步整棵子树的活动状态
         * @param {PreviewTypes.SceneNode} this 接收事件的节点
         */
        function activity() {
            this.walk((node) => {
                for (const component of node.components) {
                    if (candidates.has(component)) {
                        pending.add(component);
                    }
                }
            });
            schedule();
        }
        /**
         * 空叶节点只监听新增事件，有内容后再跟踪移除和显隐
         * @param {PreviewTypes.SceneNode} node 所属节点
         */
        function watchContent(node) {
            if (populated.has(node)) {
                return;
            }
            populated.add(node);
            node.on(events.CHILD_REMOVED, detach);
            node.on(events.COMPONENT_REMOVED, remove);
            node.on(events.ACTIVE_IN_HIERARCHY_CHANGED, activity, node);
        }
        /**
         * 首次加入子节点时补齐父节点监听并登记新子树
         * @param {PreviewTypes.SceneNode} this 接收事件的节点
         * @param {PreviewTypes.SceneNode} child 刚加入的子节点
         */
        function childAdded(child) {
            watchContent(this);
            visit(child);
        }
        /**
         * 首次挂载组件时补齐节点监听并登记新组件
         * @param {PreviewTypes.SceneNode} this 接收事件的节点
         * @param {PreviewTypes.Component} component 新增组件
         */
        function componentAdded(component) {
            watchContent(this);
            add(component);
        }
        /**
         * 订阅新子树并跳过编辑器辅助节点
         * @param {PreviewTypes.SceneNode} node 变更节点
         */
        function visit(node) {
            if (nodes.has(node.uuid)
                || node === host.cce.foregroundNode
                || node === host.cce.backgroundNode) {
                return;
            }
            nodes.set(node.uuid, node);
            node.on(events.CHILD_ADDED, childAdded, node);
            node.on(events.COMPONENT_ADDED, componentAdded, node);
            if (node.components.length || node.children.length) {
                watchContent(node);
            }
            for (const component of node.components) {
                add(component);
            }
            for (const child of node.children) {
                visit(child);
            }
            if (animations.size) {
                rebuildClips = true;
                schedule();
            }
        }
        /**
         * 移除单个节点上本会话注册的监听
         * @param {PreviewTypes.SceneNode} node 变更节点
         */
        function unbind(node) {
            node.off(events.CHILD_ADDED, childAdded, node);
            node.off(events.COMPONENT_ADDED, componentAdded, node);
            if (!populated.delete(node)) {
                return;
            }
            node.off(events.CHILD_REMOVED, detach);
            node.off(events.COMPONENT_REMOVED, remove);
            node.off(events.ACTIVE_IN_HIERARCHY_CHANGED, activity, node);
        }
        /**
         * 释放从当前场景移走的子树
         * @param {PreviewTypes.SceneNode} node 变更节点
         */
        function detach(node) {
            if (!nodes.delete(node.uuid)) {
                return;
            }
            unbind(node);
            for (const component of node.components) {
                remove(component);
            }
            for (const child of node.children) {
                detach(child);
            }
            rebuildClips = true;
            schedule();
        }
        /**
         * 释放旧场景的采样器及监听
         */
        function reset() {
            previous = 0;
            restore();
            nodes.forEach(unbind);
            nodes.clear();
            // 整场退出时无需逐个更新控制关系或重新调度关联精灵
            if (wake !== null) {
                host.clearTimeout(wake);
                wake = null;
            }
            deadline = 0;
            realtime = 0;
            players.forEach(disposePlayer);
            players.clear();
            pending.clear();
            subscriptions.forEach((cancel) => cancel());
            subscriptions.clear();
            controlled.clear();
            sequences?.close();
            sequences = undefined;
            animations.clear();
            candidates.clear();
            scene = null;
        }
        /**
         * 同时处理首次启用、重新加载和切换场景
         */
        function ready() {
            const next = director.getScene();
            if (scene !== next) {
                reset();
                scene = next;
                if (scene) {
                    visit(scene);
                }
            }
            else {
                changed();
            }
        }
        /**
         * 时间轴或编辑模式切换后重新核对候选组件
         */
        function resume() {
            changed();
        }
        const session = {
            /**
             * 处理主进程合并的资源变更
             * @param {PreviewTypes.Batch} batch 资源标识与路径列表
             */
            assetsChanged(batch) {
                if (!sequences || closed) {
                    return;
                }
                const affected = sequences.invalidate(batch);
                for (const [component, cancel] of subscriptions) {
                    if (!affected(cancel)) {
                        continue;
                    }
                    release(component);
                    pending.add(component);
                }
                if (pending.size) {
                    schedule();
                }
            },
            /**
             * 释放会话并使晚到的微任务失效
             */
            dispose() {
                if (closed) {
                    return;
                }
                closed = true;
                host.cce.Node.removeListener(PreviewDefine_1.PreviewDefine.NODE_CHANGE, changed);
                host.cce.Scene.removeListener(PreviewDefine_1.PreviewDefine.MODE_CHANGE, resume);
                host.cce.Scene.removeListener(PreviewDefine_1.PreviewDefine.SCENE_OPEN, ready);
                if (hasTimelineEvents) {
                    Animation.removeListener?.(PreviewDefine_1.PreviewDefine.CLIP_CHANGE, resume);
                }
                host.cce.Scene.removeListener(PreviewDefine_1.PreviewDefine.SCENE_RELOAD, ready);
                host.document.removeEventListener(PreviewDefine_1.PreviewDefine.VISIBILITY_CHANGE, changed);
                director.off(Director.EVENT_BEFORE_SCENE_LAUNCH, reset);
                director.off(Director.EVENT_AFTER_SCENE_LAUNCH, ready);
                director.off(Director.EVENT_BEFORE_DRAW, beforeDraw);
                director.off(Director.EVENT_AFTER_DRAW, afterDraw);
                if (Director.EVENT_END_FRAME) {
                    director.off(Director.EVENT_END_FRAME, restore);
                }
                reset();
            },
        };
        try {
            host.cce.Node.on(PreviewDefine_1.PreviewDefine.NODE_CHANGE, changed);
            host.cce.Scene.on(PreviewDefine_1.PreviewDefine.MODE_CHANGE, resume);
            host.cce.Scene.on(PreviewDefine_1.PreviewDefine.SCENE_OPEN, ready);
            if (hasTimelineEvents) {
                Animation.on?.(PreviewDefine_1.PreviewDefine.CLIP_CHANGE, resume);
            }
            host.cce.Scene.on(PreviewDefine_1.PreviewDefine.SCENE_RELOAD, ready);
            host.document.addEventListener(PreviewDefine_1.PreviewDefine.VISIBILITY_CHANGE, changed);
            director.on(Director.EVENT_BEFORE_SCENE_LAUNCH, reset);
            director.on(Director.EVENT_AFTER_SCENE_LAUNCH, ready);
            director.on(Director.EVENT_BEFORE_DRAW, beforeDraw);
            director.on(Director.EVENT_AFTER_DRAW, afterDraw);
            if (Director.EVENT_END_FRAME) {
                director.on(Director.EVENT_END_FRAME, restore);
            }
            ready();
            return session;
        }
        catch (error) {
            session.dispose();
            throw error;
        }
    }
}
exports.default = Session;
