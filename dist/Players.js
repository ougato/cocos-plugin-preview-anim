"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Clip_1 = require("./Clip");
class Players {
    /**
     * 从当前项目启用的引擎模块中选择播放器
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.Component} component 已启用的场景组件
     * @returns {PreviewTypes.Player | null} 预览控制或仅需重绘的材质标记
     */
    static createPlayer(cc, component) {
        let player;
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
        if (!effect?.shaders) {
            return false;
        }
        return (material?.passes?.some((pass) => {
            const shader = effect.shaders.find((item) => item.name === pass.program);
            if (!shader) {
                return false;
            }
            const cached = Players._effects.get(shader);
            if (cached !== undefined) {
                return cached;
            }
            const program = shader.glsl3 || shader.glsl1 || shader.glsl4;
            const dynamic = [program?.vert, program?.frag].some((source) => !!source && /\bcc_time\b/.test(source.replace(/\bvec4\s+cc_time\s*;/g, "")));
            Players._effects.set(shader, dynamic);
            return dynamic;
        }) || false);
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
            || !skeleton.getCurrent(0)) {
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
        const state = animation.play(name, 0);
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
                    animation.timeScale = 1;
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
        const active = system.active;
        if (!active) {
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
                if (!active) {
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
        const track = skeleton.getCurrent(0);
        if (!track) {
            return;
        }
        const paused = skeleton.paused;
        const speed = skeleton.timeScale;
        const loop = track.loop;
        if (loop
            && !paused
            && speed === 1) {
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
            if (speed !== 1) {
                skeleton.timeScale = 1;
            }
            skeleton.updateAnimation(dt);
        }
        finally {
            if (paused) {
                skeleton.paused = true;
            }
            if (speed !== 1) {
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
        if (skeleton.animation !== this._name || !skeleton.getCurrent(0)) {
            return;
        }
        if (skeleton.defaultAnimation !== this._name) {
            skeleton.clearAnimation(0);
        }
        else {
            skeleton.setAnimation(0, skeleton.animation, skeleton.loop);
        }
    }
}
