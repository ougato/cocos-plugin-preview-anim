"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const PreviewDefine_1 = require("./PreviewDefine");
class Clip {
    /**
     * 构建仅含视觉曲线的采样器，帧事件和嵌入播放器不参与预览
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.Animation} component 动画组件
     * @returns {PreviewTypes.Player | null} 一次绘制的采样与还原操作
     */
    static createClip(cc, component) {
        const clip = component.defaultClip;
        if (!clip
            || !cc.AnimationClip
            || !(clip.duration > 0)) {
            return null;
        }
        const bindings = [];
        let curves;
        let motion;
        let mirror;
        const transformsByNode = new Map();
        try {
            for (const track of clip.tracks) {
                const binding = Clip.resolveTrack(cc, component.node, track);
                if (!binding) {
                    continue;
                }
                if (binding.target instanceof cc.Node) {
                    mirror ?? (mirror = new cc.Node());
                    motion ?? (motion = new cc.AnimationClip());
                    let copy = mirror;
                    for (let i = 0; i < track.path.length && track.path.isHierarchyAt(i); i++) {
                        for (const name of track.path.parseHierarchyAt(i).split("/")) {
                            if (!name) {
                                continue;
                            }
                            let child = copy.getChildByName(name);
                            if (!child) {
                                child = new cc.Node(name);
                                copy.addChild(child);
                            }
                            copy = child;
                        }
                    }
                    let transform = transformsByNode.get(binding.target);
                    if (!transform) {
                        transform = {
                            target: binding.target,
                            copy: copy,
                            bits: 0,
                            position: new cc.Vec3(),
                            rotation: new cc.Quat(),
                            scale: new cc.Vec3(),
                        };
                        transformsByNode.set(binding.target, transform);
                    }
                    const bit = cc.Node.TransformBit;
                    transform.bits |=
                        binding.key === "position"
                            ? bit.POSITION
                            : binding.key === "scale"
                                ? bit.SCALE
                                : bit.ROTATION;
                    motion.addTrack(track);
                    continue;
                }
                bindings.push(binding);
                curves ?? (curves = new cc.AnimationClip());
                curves.addTrack(track);
            }
        }
        catch (error) {
            disposeAssets();
            throw error;
        }
        const transforms = Array.from(transformsByNode.values());
        /**
         * 仅销毁预览创建的节点和曲线容器
         */
        function disposeAssets() {
            mirror?.destroy();
            motion?.destroy();
            curves?.destroy();
        }
        if (!bindings.length && !transforms.length) {
            disposeAssets();
            return null;
        }
        const bit = cc.Node.TransformBit;
        let movement;
        let evaluator;
        try {
            if (motion && mirror) {
                movement = motion.createEvaluator({
                    target: mirror,
                });
            }
            if (curves) {
                evaluator = curves.createEvaluator({
                    target: component.node,
                });
            }
        }
        catch (error) {
            movement?.destroy?.();
            disposeAssets();
            throw error;
        }
        let time = 0;
        let sampled = false;
        return {
            sprites: bindings.flatMap((binding) => binding.sprite ? [binding.sprite] : []),
            /**
             * 记录用户的最新编辑值后采样视觉曲线
             * @param {number} dt 本次绘制经过的秒数
             */
            draw(dt) {
                for (const t of transforms) {
                    if (!cc.isValid(t.target, true)) {
                        return;
                    }
                    // 旋转轨道需要同步引擎的欧拉角缓存，其他轨道只复制参与采样的向量
                    if (t.bits & bit.ROTATION) {
                        t.position.set(t.target.position);
                        t.rotation.set(t.target.rotation);
                        t.scale.set(t.target.scale);
                        t.copy.setRTS(t.rotation, t.position, t.scale);
                        continue;
                    }
                    if (t.bits & bit.POSITION) {
                        t.position.set(t.target.position);
                        t.copy.position.set(t.position);
                    }
                    if (t.bits & bit.SCALE) {
                        t.scale.set(t.target.scale);
                        t.copy.scale.set(t.scale);
                    }
                }
                for (const b of bindings) {
                    if (!cc.isValid(b.target, true)) {
                        return;
                    }
                    const current = Reflect.get(b.target, b.key);
                    if (!b.sprite
                        && b.value
                        && typeof b.value === "object"
                        && "set" in b.value
                        && typeof b.value.set === "function") {
                        b.value.set(current);
                    }
                    else {
                        b.value = current;
                    }
                    if (b.size
                        && b.originalSize
                        && b.sprite) {
                        b.originalSize.set(b.size.contentSize);
                        b.mode = b.sprite.sizeMode;
                    }
                }
                time = (time + dt) % clip.duration;
                sampled = true;
                movement?.evaluate(time);
                // 只使绘制矩阵失效，避免触发编辑器变换广播和撤销记录
                for (const t of transforms) {
                    if (t.bits & bit.POSITION) {
                        t.target.position.set(t.copy.position);
                    }
                    if (t.bits & bit.ROTATION) {
                        t.target.rotation.set(t.copy.rotation);
                    }
                    if (t.bits & bit.SCALE) {
                        t.target.scale.set(t.copy.scale);
                    }
                    t.target.invalidateChildren(t.bits);
                }
                for (const b of bindings) {
                    if (b.sprite && b.custom !== undefined) {
                        b.sprite.sizeMode = b.custom;
                    }
                }
                evaluator?.evaluate(time);
            },
            /**
             * 在当前帧内还原所有临时绘制属性
             */
            restore() {
                if (!sampled) {
                    return;
                }
                sampled = false;
                for (const t of transforms) {
                    if (!cc.isValid(t.target, true)) {
                        continue;
                    }
                    if (t.bits & bit.POSITION) {
                        t.target.position.set(t.position);
                    }
                    if (t.bits & bit.ROTATION) {
                        t.target.rotation.set(t.rotation);
                    }
                    if (t.bits & bit.SCALE) {
                        t.target.scale.set(t.scale);
                    }
                    t.target.invalidateChildren(t.bits);
                }
                for (let i = bindings.length - 1; i >= 0; i--) {
                    const b = bindings[i];
                    if (!cc.isValid(b.target, true)) {
                        continue;
                    }
                    Reflect.set(b.target, b.key, b.value);
                    if (b.size
                        && b.originalSize
                        && b.sprite) {
                        if (b.mode !== undefined) {
                            b.sprite.sizeMode = b.mode;
                        }
                        b.size.setContentSize(b.originalSize);
                    }
                }
            },
            /**
             * 结束采样并释放本次绑定
             */
            dispose() {
                this.restore?.();
                evaluator?.destroy?.();
                movement?.destroy?.();
                disposeAssets();
            },
        };
    }
    /**
     * 只接受内置视觉属性，排除脚本、激活状态和自定义代理
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.SceneNode} root 动画根节点
     * @param {PreviewTypes.Track} track 曲线轨道
     * @returns {Binding | null} 可以同步还原的目标属性
     */
    static resolveTrack(cc, root, track) {
        const path = track.path;
        if (!path || track.proxy) {
            return null;
        }
        let node = root;
        let index = 0;
        while (index < path.length && path.isHierarchyAt(index)) {
            const name = path.parseHierarchyAt(index++);
            if (name) {
                const child = node.getChildByPath(name);
                if (!child) {
                    return null;
                }
                node = child;
            }
        }
        let target = node;
        if (index < path.length && path.isComponentAt(index)) {
            const type = cc.js.getClassByName(path.parseComponentAt(index++));
            if (!type
                || (![cc.UIOpacity, cc.Sprite, cc.Label, cc.UITransform].includes(type)
                    && !(cc.Sprite
                        && type.prototype instanceof cc.Sprite))) {
                return null;
            }
            target = node.getComponent(type);
        }
        if (!target
            || index >= path.length
            || !path.isPropertyAt(index)) {
            return null;
        }
        const key = path.parsePropertyAt(index++);
        if (index < path.length
            && (index + 1 !== path.length
                || !path.isPropertyAt(index)
                || !PreviewDefine_1.PreviewDefine.CHANNELS.has(path.parsePropertyAt(index)))) {
            return null;
        }
        const valid = target instanceof cc.Node
            ? PreviewDefine_1.PreviewDefine.TRANSFORMS.has(key)
            : target.constructor === cc.UIOpacity
                ? key === "opacity"
                : target.constructor === cc.UITransform
                    ? key === "contentSize" || key === "anchorPoint"
                    : key === "color" || (key === "spriteFrame" && cc.Sprite && target instanceof cc.Sprite);
        if (!valid) {
            return null;
        }
        // 对序列帧同时保留尺寸，Sprite 切帧可能自动调整 UITransform
        if (target instanceof cc.Node) {
            return { target: target, key: key };
        }
        if (cc.Sprite
            && target instanceof cc.Sprite
            && key === "spriteFrame") {
            const size = cc.UITransform ? node.getComponent(cc.UITransform) : null;
            if (!size) {
                return null;
            }
            return {
                target: target,
                key: key,
                sprite: target,
                size: size,
                originalSize: size.contentSize.clone(),
                mode: target.sizeMode,
                custom: cc.Sprite.SizeMode.CUSTOM,
            };
        }
        const value = Reflect.get(target, key);
        if (typeof value === "number") {
            return { target: target, key: key, value: value };
        }
        if (!value
            || typeof value !== "object"
            || !("clone" in value)
            || typeof value.clone !== "function") {
            return null;
        }
        const copy = value.clone();
        if (!copy
            || typeof copy !== "object"
            || !("set" in copy)
            || typeof copy.set !== "function") {
            return null;
        }
        return { target: target, key: key, value: copy };
    }
}
exports.default = Clip;
