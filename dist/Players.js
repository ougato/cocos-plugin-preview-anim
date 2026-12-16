"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Clip_1 = require("./Clip");
const PreviewDefine_1 = require("./PreviewDefine");
class Players {
    /**
     * 从当前项目启用的引擎模块中选择播放器
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.Component} component 已启用的场景组件
     * @returns {PreviewTypes.Player | null} 预览控制或仅需重绘的材质标记
     */
    static createPlayer(cc, component) {
        let player = null;
        if (cc.Animation && component instanceof cc.Animation) {
            player = Clip_1.default.createClip(cc, component);
        }
        if (cc.sp?.Skeleton && component instanceof cc.sp.Skeleton) {
            player = Players.spine(component);
        }
        if (cc.dragonBones?.ArmatureDisplay && component instanceof cc.dragonBones.ArmatureDisplay) {
            player = Players.dragon(component);
        }
        if (cc.ParticleSystem2D && component instanceof cc.ParticleSystem2D) {
            player = Players.particles(component);
        }
        if (player) {
            return player;
        }
        if (component.sharedMaterials?.some(Players.usesTime)
            || (cc.UIRenderer
                && component instanceof cc.UIRenderer
                && Players.usesTime(component.customMaterial))) {
            return {};
        }
        return null;
    }
    /**
     * 仅在材质实际使用全局时间时持续请求重绘
     * @param {PreviewTypes.Material | null | undefined} material 共享材质
     * @returns {boolean} 是否读取引擎时间
     */
    static usesTime(material) {
        const effect = material?.effectAsset;
        if (!effect?.shaders || !material?.passes) {
            return false;
        }
        for (const pass of material.passes) {
            const shader = effect.shaders.find((item) => item.name === pass.program);
            if (shader && Players.usesTimeUniform(shader)) {
                return true;
            }
        }
        return false;
    }
    /**
     * 忽略引擎注入的声明，缓存实际读取时间变量的判断结果
     * @param {PreviewTypes.Shader} shader 当前渲染通道的着色器
     * @returns {boolean} 顶点或片元程序是否读取时间变量
     */
    static usesTimeUniform(shader) {
        const cached = Players._effects.get(shader);
        if (cached !== undefined) {
            return cached;
        }
        const program = shader.glsl3 || shader.glsl1 || shader.glsl4;
        const isDynamic = [program?.vert, program?.frag].some((source) => !!source && PreviewDefine_1.PreviewDefine.TIME_USAGE.test(source.replace(PreviewDefine_1.PreviewDefine.TIME_DECLARATION, "")));
        Players._effects.set(shader, isDynamic);
        return isDynamic;
    }
    /**
     * 只在推进骨架的同步调用内覆盖暂停与循环状态
     * @param {PreviewTypes.Skeleton} skeleton Spine 组件
     * @returns {PreviewTypes.Player | null} 当前动作的播放器
     */
    static spine(skeleton) {
        if (!skeleton.skeletonData
            || !skeleton.defaultAnimation
            || skeleton.defaultAnimation !== skeleton.animation
            || !skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK)) {
            return null;
        }
        return new SpinePlayer(skeleton);
    }
    /**
     * 只推进当前龙骨实例，避免多次驱动共享时钟
     * @param {PreviewTypes.Display} display 龙骨组件
     * @returns {PreviewTypes.Player | null} 当前骨架的播放器
     */
    static dragon(display) {
        const armature = display.armature();
        const name = display.animationName;
        if (!armature
            || !name
            || !armature.animation.hasAnimation(name)) {
            return null;
        }
        const animation = armature.animation;
        const state = animation.play(name, PreviewDefine_1.PreviewDefine.LOOP_FOREVER);
        return {
            /**
             * 推进单个骨架并保留组件配置
             * @param {number} dt 本次绘制经过的秒数
             */
            draw(dt) {
                if (armature !== display.armature() || name !== display.animationName) {
                    return;
                }
                const speed = animation.timeScale;
                try {
                    animation.timeScale = PreviewDefine_1.PreviewDefine.NORMAL_SPEED;
                    armature.advanceTime(dt);
                    display.markForUpdateRenderData();
                }
                finally {
                    animation.timeScale = speed;
                }
            },
            /**
             * 还原当前组件的编辑状态
             */
            dispose() {
                if (display.armature() === armature && animation.lastAnimationState === state) {
                    animation.gotoAndStopByTime(name, 0);
                    armature.advanceTime(0);
                    display.markForUpdateRenderData();
                }
            },
        };
    }
    /**
     * 编辑器已有粒子步进，只负责首次启动和发射结束后的重启
     * @param {PreviewTypes.Particle} system 粒子组件
     * @returns {PreviewTypes.Player | null} 粒子重启控制
     */
    static particles(system) {
        if (!system.file && !system.spriteFrame) {
            return null;
        }
        const wasActive = system.active;
        if (!wasActive) {
            system.resetSystem();
        }
        return {
            /**
             * 等待最后一个粒子消失
             */
            draw() {
                if (!system.active && !system.particleCount) {
                    system.resetSystem();
                }
            },
            /**
             * 还原当前组件的编辑状态
             */
            dispose() {
                system.resetSystem();
                if (!wasActive) {
                    system.stopSystem();
                }
            },
        };
    }
}
// 着色程序销毁后允许缓存随之回收
Players._effects = new WeakMap();
exports.default = Players;
class SpinePlayer {
    /**
     * 记录需要还原的动作，所有骨架共用原型方法
     * @param {PreviewTypes.Skeleton} skeleton 当前骨架
     */
    constructor(skeleton) {
        this._skeleton = skeleton;
        this._name = skeleton.animation;
    }
    /**
     * 推进单个骨架并保留组件配置
     * @param {number} dt 本次绘制经过的秒数
     */
    draw(dt) {
        const skeleton = this._skeleton;
        const track = skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK);
        if (!track) {
            return;
        }
        const paused = skeleton.paused;
        const speed = skeleton.timeScale;
        const loop = track.loop;
        if (loop
            && !paused
            && speed === PreviewDefine_1.PreviewDefine.NORMAL_SPEED) {
            skeleton.updateAnimation(dt);
            return;
        }
        try {
            if (!loop) {
                track.loop = true;
            }
            if (paused) {
                skeleton.paused = false;
            }
            if (speed !== PreviewDefine_1.PreviewDefine.NORMAL_SPEED) {
                skeleton.timeScale = PreviewDefine_1.PreviewDefine.NORMAL_SPEED;
            }
            skeleton.updateAnimation(dt);
        }
        finally {
            if (paused) {
                skeleton.paused = true;
            }
            if (speed !== PreviewDefine_1.PreviewDefine.NORMAL_SPEED) {
                skeleton.timeScale = speed;
            }
            if (!loop) {
                track.loop = false;
            }
        }
    }
    /**
     * 还原当前组件的编辑状态
     */
    dispose() {
        const skeleton = this._skeleton;
        if (skeleton.animation !== this._name || !skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK)) {
            return;
        }
        if (skeleton.defaultAnimation !== this._name) {
            skeleton.clearAnimation(PreviewDefine_1.PreviewDefine.SPINE_TRACK);
        }
        else {
            skeleton.setAnimation(PreviewDefine_1.PreviewDefine.SPINE_TRACK, skeleton.animation, skeleton.loop);
        }
    }
}
