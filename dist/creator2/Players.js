"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const PreviewDefine_1 = require("../shared/PreviewDefine");
const Shader_1 = require("../shared/Shader");
const Clip_1 = require("./Clip");
class Players {
    /**
     * 仅接管有资源和有效动作的编辑态组件
     * @param {LegacyTypes.Engine} engine 场景引擎
     * @param {LegacyTypes.Host} host 已加载的骨骼模块
     * @param {LegacyTypes.Component} component 候选组件
     * @returns {LegacyTypes.Player | null} 当前组件的专用播放器
     */
    static create(engine, host, component) {
        if (engine.Animation && component instanceof engine.Animation) {
            return Clip_1.default.create(engine, component);
        }
        if (host.skeleton && component instanceof host.skeleton) {
            return Players.spine(component);
        }
        if (host.display && component instanceof host.display) {
            return Players.dragon(component);
        }
        if (engine.ParticleSystem && component instanceof engine.ParticleSystem) {
            return Players.particle(component);
        }
        return null;
    }
    /**
     * 只检查当前通道使用的着色程序，不实例化材质
     * @param {LegacyTypes.Component} component 渲染组件
     * @returns {boolean} 是否使用时间参数
     */
    static usesTime(component) {
        for (const material of component._materials ?? []) {
            const shaders = material?.effectAsset?.shaders;
            if (!shaders) {
                continue;
            }
            for (const pass of material.effect?.passes ?? []) {
                const shader = shaders.find((item) => item.name === pass._programName);
                if (shader && Shader_1.default.usesTimeUniform(shader)) {
                    return true;
                }
            }
        }
        return false;
    }
    /**
     * 旧版编辑器跳过常规更新，直接推进已绑定的实时动作
     * @param {LegacyTypes.Skeleton} skeleton 骨骼组件
     * @returns {LegacyTypes.Player | null} 可恢复的默认轨道播放器
     */
    static spine(skeleton) {
        if (!skeleton.skeletonData
            || !skeleton.animation
            || typeof skeleton._updateRealtime !== "function") {
            return null;
        }
        const track = skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK);
        if (!track) {
            return null;
        }
        const time = track.trackTime;
        return {
            matches: () => skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK) === track,
            /**
             * 仅在采样期间开启循环
             * @param {number} dt 帧间隔，单位秒
             */
            draw(dt) {
                if (skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK) !== track) {
                    return;
                }
                const loop = track.loop;
                try {
                    track.loop = true;
                    skeleton._updateRealtime(dt);
                    skeleton.setVertsDirty();
                }
                finally {
                    track.loop = loop;
                }
            },
            /**
             * 保留用户在检查器切换的新动作
             */
            dispose() {
                if (skeleton.getCurrent(PreviewDefine_1.PreviewDefine.SPINE_TRACK) === track) {
                    track.trackTime = time;
                    skeleton._updateRealtime(0);
                    skeleton.setVertsDirty();
                }
            },
        };
    }
    /**
     * 仅推进目标龙骨，避免驱动全局时钟
     * @param {LegacyTypes.Display} display 龙骨组件
     * @returns {LegacyTypes.Player | null} 已选择动作的播放器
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
            matches: () => display.armature() === armature && display.animationName === name,
            /**
             * 按原速推进单个骨架
             * @param {number} dt 帧间隔，单位秒
             */
            draw(dt) {
                if (display.armature() !== armature || display.animationName !== name) {
                    return;
                }
                const speed = animation.timeScale;
                try {
                    animation.timeScale = PreviewDefine_1.PreviewDefine.NORMAL_SPEED;
                    armature.advanceTime(dt);
                    display.setVertsDirty();
                }
                finally {
                    animation.timeScale = speed;
                }
            },
            /**
             * 仅还原仍由预览持有的动作
             */
            dispose() {
                if (display.armature() === armature && animation.lastAnimationState === state) {
                    animation.gotoAndStopByTime(name, 0);
                    armature.advanceTime(0);
                    display.setVertsDirty();
                }
            },
        };
    }
    /**
     * 原生选中预览期间让渡粒子控制
     * @param {LegacyTypes.Particle} system 粒子组件
     * @returns {LegacyTypes.Player | null} 仅在未被宿主推进时补充采样的播放器
     */
    static particle(system) {
        if (!system.file && !system.spriteFrame) {
            return null;
        }
        const simulation = system._simulator;
        const file = system.file;
        const texture = system.spriteFrame;
        const wasActive = simulation.active;
        let elapsed = simulation.elapsed;
        let owned = false;
        return {
            matches: () => system.file === file && system.spriteFrame === texture,
            /**
             * 避免同一帧与编辑器重复推进
             * @param {number} dt 帧间隔，单位秒
             */
            draw(dt) {
                if (simulation.elapsed !== elapsed
                    || (system.preview && system._focused)) {
                    elapsed = simulation.elapsed;
                    return;
                }
                if (simulation.finished
                    || (!simulation.active && !system.particleCount)) {
                    system.resetSystem();
                }
                owned = true;
                system.lateUpdate(dt);
                elapsed = simulation.elapsed;
            },
            /**
             * 归还原生粒子预览
             */
            dispose() {
                if (!owned
                    || (system.preview && system._focused)) {
                    return;
                }
                system.resetSystem();
                if (!wasActive) {
                    system.stopSystem();
                }
            },
        };
    }
}
exports.default = Players;
