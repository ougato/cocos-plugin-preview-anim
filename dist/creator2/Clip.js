"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const PreviewDefine_1 = require("../shared/PreviewDefine");
const LegacyDefine_1 = require("./LegacyDefine");
class Clip {
    /**
     * 仅编译视觉属性，跳过事件、激活轨道与业务组件
     * @param {LegacyTypes.Engine} engine 编辑器引擎
     * @param {LegacyTypes.Animation} animation 目标动画组件
     * @returns {LegacyTypes.Player | null} 可恢复的曲线播放器，无有效曲线时返回空值
     */
    static create(engine, animation) {
        const clip = animation.defaultClip;
        if (!clip
            || !Number.isFinite(clip.duration)
            || clip.duration <= 0
            || !Clip.isRecord(clip.curveData)
            || typeof clip.createPropCurve !== "function") {
            return null;
        }
        const bindings = [];
        const sprites = [];
        /**
         * 按节点采集安全属性和被片段控制的精灵
         * @param {LegacyTypes.Node} node 轨道对应节点
         * @param {unknown} data 反序列化的曲线数据
         */
        function collect(node, data) {
            if (!clip || !Clip.isRecord(data)) {
                return;
            }
            if (Clip.isRecord(data.props)) {
                for (const [property, frames] of Object.entries(data.props)) {
                    if (LegacyDefine_1.LegacyDefine.VISUAL.has(property)
                        && property in node
                        && Clip.validKeys(engine, property, frames)) {
                        bindings.push({
                            target: node,
                            property: property,
                            curve: clip.createPropCurve(node, property, frames),
                        });
                    }
                }
            }
            if (!engine.Sprite || !Clip.isRecord(data.comps)) {
                return;
            }
            const tracks = data.comps[LegacyDefine_1.LegacyDefine.SPRITE];
            const property = PreviewDefine_1.PreviewDefine.Property.SPRITE_FRAME;
            const frames = Clip.isRecord(tracks) ? tracks[property] : undefined;
            const sprite = node.getComponent(engine.Sprite);
            if (sprite && Clip.validKeys(engine, property, frames)) {
                bindings.push({
                    target: sprite,
                    property: property,
                    curve: clip.createPropCurve(sprite, property, frames),
                    sprite: sprite,
                });
                sprites.push(sprite);
            }
        }
        const dataSource = clip.curveData;
        const root = animation.node;
        collect(root, clip.curveData);
        if (Clip.isRecord(clip.curveData.paths)) {
            for (const [path, data] of Object.entries(clip.curveData.paths)) {
                let node = root;
                for (const name of path.split("/")) {
                    node = node?.getChildByName(name) ?? null;
                }
                if (node) {
                    collect(node, data);
                }
            }
        }
        if (!bindings.length) {
            return null;
        }
        let time = 0;
        let sampled = 0;
        return {
            matches: () => animation.defaultClip === clip && clip.curveData === dataSource,
            sprites: sprites,
            /**
             * 同步采样所有视觉通道
             * @param {number} dt 帧间隔，单位秒
             */
            draw(dt) {
                time = (time + dt) % clip.duration;
                for (const binding of bindings) {
                    if (!engine.isValid(binding.target, true)) {
                        break;
                    }
                    const value = Reflect.get(binding.target, binding.property);
                    binding.value = value;
                    if (value
                        && !binding.sprite
                        && typeof value === "object"
                        && "clone" in value
                        && typeof value.clone === "function") {
                        binding.value = value.clone();
                    }
                    sampled++;
                    if (binding.sprite && engine.Sprite) {
                        binding.mode = binding.sprite.sizeMode;
                        binding.size = binding.sprite.node.getContentSize();
                        binding.sprite.sizeMode = engine.Sprite.SizeMode.CUSTOM;
                    }
                    binding.curve.sample(time, time / clip.duration);
                }
            },
            /**
             * 逆序还原重叠属性，保留检查器最新编辑值
             */
            restore() {
                while (sampled) {
                    const binding = bindings[--sampled];
                    if (!engine.isValid(binding.target, true)) {
                        continue;
                    }
                    Reflect.set(binding.target, binding.property, binding.value);
                    if (binding.sprite
                        && binding.mode !== undefined
                        && binding.size) {
                        binding.sprite.sizeMode = binding.mode;
                        binding.sprite.node.setContentSize(binding.size);
                    }
                }
            },
        };
    }
    /**
     * 拒绝缺失时间、乱序或类型错误的关键帧，避免写入非法编辑值
     * @param {LegacyTypes.Engine} engine 当前引擎
     * @param {string} property 目标属性
     * @param {unknown} frames 轨道关键帧
     * @returns {frames is unknown[]} 是否可安全构建曲线
     */
    static validKeys(engine, property, frames) {
        if (!Array.isArray(frames) || !frames.length) {
            return false;
        }
        let previous = -1;
        for (const key of frames) {
            if (!Clip.isRecord(key)
                || typeof key.frame !== "number"
                || !Number.isFinite(key.frame)
                || key.frame < 0
                || key.frame <= previous) {
                return false;
            }
            previous = key.frame;
            const value = key.value;
            if (property === PreviewDefine_1.PreviewDefine.Property.SPRITE_FRAME) {
                if (value !== null
                    && (!engine.SpriteFrame || !(value instanceof engine.SpriteFrame))) {
                    return false;
                }
            }
            else if (property === "position" || property === "color") {
                const fields = property === "position" ? ["x", "y"] : ["r", "g", "b", "a"];
                if (!Clip.isRecord(value) || !fields.every((field) => Number.isFinite(value[field]))) {
                    return false;
                }
            }
            else if (!Number.isFinite(value)) {
                return false;
            }
        }
        return true;
    }
    /**
     * 校验片段中的属性映射
     * @param {unknown} value 待检查的曲线数据
     * @returns {value is Record<string, unknown>} 是否为非数组对象
     */
    static isRecord(value) {
        return !!value
            && typeof value === "object"
            && !Array.isArray(value);
    }
}
exports.default = Clip;
